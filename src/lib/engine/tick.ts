/**
 * Un « tick » du moteur : repère les veilles dues et les exécute.
 * C'est l'unique point d'entrée planifié, appelé par /api/cron/tick.
 */

import { createAdminClient } from "@/lib/supabase/server";
import { batchKey, batchLeadMinutes, collectBatchEdition, loadBatchRows, submitBatchEdition, type BatchRow } from "./batch";
import { CATCH_UP_MINUTES, isDue, upcomingOccurrence } from "./due";
import { loadActiveSubscriptions } from "./config";
import { runSubscription } from "./run";
import { purgeOldFlags } from "@/lib/abuse/report";
import type { RunOutcome } from "./types";

/** Les tentatives des 7 derniers jours suffisent à décider de ce qui est dû. */
const ATTEMPT_WINDOW_DAYS = 7;

/**
 * Veilles en cours d'exécution dans ce processus.
 *
 * Une édition n'écrit sa `delivery` qu'à la fin. Si elle dure plus que
 * l'intervalle du cron (5 min, ce qui arrive avec un modèle qui réfléchit
 * longuement), le tick suivant la croirait encore due et en lancerait une
 * seconde : un doublon chez les lecteurs. Le moteur tourne dans un seul
 * conteneur, un verrou en mémoire suffit.
 */
const inFlight = new Set<string>();

/**
 * Dernière TENTATIVE d'envoi par veille, succès comme échec.
 *
 * On prend en compte les échecs volontairement : sinon une veille dont l'envoi
 * échoue serait relancée à chaque tick, ce qui consommerait la clé de
 * l'utilisateur en boucle. Une occurrence manquée se rattrape à la suivante.
 */
async function lastAttempts(): Promise<Map<string, Date>> {
  const db = createAdminClient();
  const since = new Date(Date.now() - ATTEMPT_WINDOW_DAYS * 86400000).toISOString();
  const { data, error } = await db
    .from("deliveries")
    .select("subscription_id, sent_at")
    .gte("sent_at", since)
    .order("sent_at", { ascending: false });

  if (error) throw new Error(`Lecture des envois récents impossible : ${error.message}`);

  const map = new Map<string, Date>();
  for (const row of data ?? []) {
    if (!map.has(row.subscription_id)) {
      map.set(row.subscription_id, new Date(row.sent_at));
    }
  }
  return map;
}

export type TickReport = {
  checked: number;
  due: number;
  /** Éditions soumises en mode Batch pendant ce tick (livrées à leur heure d'envoi). */
  submitted: number;
  outcomes: RunOutcome[];
};

/**
 * Éditions par lot du tick : les éditions editorial sont plus longues à
 * générer (deep dive compris), un enchaînement strictement séquentiel
 * risquerait de dépasser le budget de 280 s du cron sur un tick chargé.
 */
const TICK_CONCURRENCY = 3;

/**
 * Exécute `worker` sur chaque élément de `items`, au plus `limit` en même
 * temps, en renvoyant les résultats DANS L'ORDRE d'origine (contrairement à
 * `Promise.all` sur des promesses démarrées en rafale, ici le lancement est
 * étalé : au plus `limit` exécutions en vol à tout instant).
 */
async function mapWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function runNext(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  }

  const lanes = Array.from({ length: Math.min(limit, items.length) }, () => runNext());
  await Promise.all(lanes);
  return results;
}

/**
 * Exécute toutes les veilles dues, avec une concurrence limitée (voir `TICK_CONCURRENCY`).
 *
 * Mode Batch (voir `./batch`) : une veille dont l'envoi tombe dans les
 * `ENGINE_BATCH_LEAD_MINUTES` à venir est soumise en batch dès maintenant ;
 * à l'heure d'envoi, une veille due avec un batch soumis est relevée au lieu
 * d'être générée par l'appel direct.
 */
export async function runTick(now: Date = new Date()): Promise<TickReport> {
  const lead = batchLeadMinutes();
  const [subscriptions, attempts, batchRows] = await Promise.all([
    loadActiveSubscriptions(),
    lastAttempts(),
    lead > 0 ? loadBatchRows(new Date(now.getTime() - CATCH_UP_MINUTES * 60000)) : Promise.resolve(null),
  ]);

  type Job = { id: string; kind: "run" | "collect" | "submit"; run: () => Promise<RunOutcome> };
  const jobs: Job[] = [];
  for (const sub of subscriptions) {
    if (inFlight.has(sub.id)) {
      console.log(`[engine] ${sub.id} : édition déjà en cours, pas de relance.`);
      continue;
    }
    const { due, occurrence } = isDue({
      cron: sub.frequency_cron,
      now,
      lastSentAt: attempts.get(sub.id) ?? null,
    });
    if (due) {
      const row: BatchRow | undefined = occurrence ? batchRows?.get(batchKey(sub.id, occurrence)) : undefined;
      if (row?.status === "submitted") jobs.push({ id: sub.id, kind: "collect", run: () => collectBatchEdition(row, now) });
      else jobs.push({ id: sub.id, kind: "run", run: () => runSubscription(sub.id, now) });
      continue;
    }
    // Sans lecture de `batch_editions` (mode coupé ou table absente), aucune soumission.
    if (!batchRows) continue;
    const upcoming = upcomingOccurrence(sub.frequency_cron, now, lead);
    if (upcoming && !batchRows.has(batchKey(sub.id, upcoming))) {
      jobs.push({ id: sub.id, kind: "submit", run: () => submitBatchEdition(sub.id, upcoming, now) });
    }
  }

  // Entretien quotidien : purge des conversations signalées expirées. Une fois
  // par jour suffit, et le tick est le seul rendez-vous régulier du serveur.
  if (now.getUTCHours() === 3 && now.getUTCMinutes() < 5) {
    const purged = await purgeOldFlags();
    if (purged > 0) console.log(`[engine] purge : ${purged} conversation(s) signalée(s) expirée(s)`);
  }

  // Réservées tout de suite, avant toute attente : un tick concurrent qui
  // arriverait pendant la file d'attente de `mapWithConcurrency` les verra.
  for (const job of jobs) inFlight.add(job.id);

  const outcomes = await mapWithConcurrency(jobs, TICK_CONCURRENCY, async (job): Promise<RunOutcome> => {
    try {
      return await job.run();
    } catch (e) {
      // Filet de sécurité : ces fonctions ne doivent jamais lever, mais un tick
      // ne doit surtout pas s'arrêter sur une veille.
      return { subscriptionId: job.id, status: "error", reason: e instanceof Error ? e.message : "erreur inattendue" };
    } finally {
      inFlight.delete(job.id);
    }
  });

  return {
    checked: subscriptions.length,
    due: jobs.filter((j) => j.kind !== "submit").length,
    submitted: outcomes.filter((o) => o.status === "queued").length,
    outcomes,
  };
}
