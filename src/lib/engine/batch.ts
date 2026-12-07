/**
 * Mode Batch : une édition à moitié prix, préparée à l'avance.
 *
 * L'API Message Batches d'Anthropic facture tous les tokens (réflexion
 * comprise) à 50 %, contre un résultat asynchrone : souvent moins d'une
 * heure, 24 h au plus. Une édition n'a pas besoin de réponse immédiate, donc :
 *
 *   1. `submitBatchEdition`, dès que l'envoi tombe dans les
 *      `ENGINE_BATCH_LEAD_MINUTES` à venir (180 par défaut) : sources, filtre,
 *      prompt, puis soumission. Le design et les articles sont gardés dans
 *      `batch_editions` (voir 0011) pour livrer la réponse plus tard.
 *   2. `collectBatchEdition`, à l'heure d'envoi : si le batch a fini, sa
 *      réponse est livrée comme une édition normale ; sinon il est annulé et
 *      l'édition part par l'appel direct (`runSubscription`), au plein tarif.
 *
 * Tout ce qui empêche le batch (fournisseur non Anthropic, pas de clé, pas
 * d'article frais, erreur de l'API) renvoie simplement l'envoi à l'appel
 * direct, sans delivery ni alerte : l'échec réel, s'il persiste, sera
 * signalé à l'heure d'envoi par le chemin habituel.
 */

import { createAdminClient } from "@/lib/supabase/server";
import { getTemplate, resolveDesign } from "@/lib/templates";
import type { SpecContext } from "@/lib/templates/types";
import { loadConfig } from "./config";
import { cancelAnthropicBatch, retrieveAnthropicBatch, submitAnthropicBatch, type BatchState } from "./llm";
import { deliverEdition, prepareEdition, resolveCredentials, runSubscription } from "./run";
import { canSendToList } from "./send";
import type { Article, RunOutcome, SubscriptionConfig } from "./types";

/** Avance par défaut : 3 h avant l'envoi, de quoi laisser finir presque tous les batchs. */
const DEFAULT_LEAD_MINUTES = 180;
/** Au-delà, les articles seraient trop vieux à l'envoi (et un batch expire à 24 h). */
const MAX_LEAD_MINUTES = 12 * 60;

/** Avance de soumission en minutes ; 0 coupe le mode Batch. */
export function batchLeadMinutes(raw: string | undefined = process.env.ENGINE_BATCH_LEAD_MINUTES): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_LEAD_MINUTES;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n), MAX_LEAD_MINUTES);
}

export type BatchStatus = "pending" | "submitted" | "sync" | "collected" | "fallback";

/** Ligne de `batch_editions`, sans sa charge (design, articles), lue à chaque tick. */
export type BatchRow = {
  id: string;
  subscription_id: string;
  occurrence: string;
  status: BatchStatus;
  batch_id: string | null;
};

/** Clé d'un envoi prévu : une veille, une heure d'envoi. */
export function batchKey(subscriptionId: string, occurrence: Date | string): string {
  return `${subscriptionId}@${new Date(occurrence).toISOString()}`;
}

/**
 * Envois prévus depuis `since`, indexés par `batchKey`. Null si la lecture
 * échoue (table absente, base injoignable) : le tick ne soumet alors aucun
 * batch et tout part par l'appel direct, comme avant ce mode.
 */
export async function loadBatchRows(since: Date): Promise<Map<string, BatchRow> | null> {
  const { data, error } = await createAdminClient()
    .from("batch_editions")
    .select("id, subscription_id, occurrence, status, batch_id")
    .gte("occurrence", since.toISOString())
    .order("occurrence", { ascending: false });
  if (error) {
    console.error(`[engine] batch : lecture de batch_editions impossible (${error.message}), appel direct pour tout.`);
    return null;
  }
  const rows = new Map<string, BatchRow>();
  for (const row of (data ?? []) as BatchRow[]) rows.set(batchKey(row.subscription_id, row.occurrence), row);
  return rows;
}

/** Réserve l'envoi ; null s'il l'est déjà (contrainte d'unicité) ou si la base refuse. */
async function claimBatch(subscriptionId: string, occurrence: Date): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("batch_editions")
    .insert({ subscription_id: subscriptionId, occurrence: occurrence.toISOString(), status: "pending" })
    .select("id")
    .single();
  if (error) {
    // 23505 : un autre tick a déjà réservé cet envoi, c'est le verrou attendu.
    if (error.code !== "23505") console.error(`[engine] batch : réservation impossible (${error.message}).`);
    return null;
  }
  return (data as { id: string }).id;
}

async function updateBatch(id: string, fields: Record<string, unknown>): Promise<boolean> {
  const { error } = await createAdminClient()
    .from("batch_editions")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error(`[engine] batch : mise à jour impossible (${error.message}).`);
  return !error;
}

async function loadBatchPayload(id: string): Promise<{ design: unknown; articles: Article[] } | null> {
  const { data, error } = await createAdminClient()
    .from("batch_editions")
    .select("design, articles")
    .eq("id", id)
    .single();
  if (error || !data) return null;
  const row = data as { design: unknown; articles: Article[] | null };
  return Array.isArray(row.articles) ? { design: row.design, articles: row.articles } : null;
}

/**
 * Étape 1 : prépare l'édition prévue à `occurrence` et la soumet en batch.
 * Renvoie `queued` si le batch est parti, `skipped` sinon (l'envoi partira
 * alors par l'appel direct). N'écrit jamais de delivery et n'alerte jamais.
 */
export async function submitBatchEdition(subscriptionId: string, occurrence: Date, now: Date): Promise<RunOutcome> {
  const rowId = await claimBatch(subscriptionId, occurrence);
  if (!rowId) return { subscriptionId, status: "skipped", reason: "Envoi déjà réservé." };

  const direct = async (reason: string): Promise<RunOutcome> => {
    await updateBatch(rowId, { status: "sync", reason });
    return { subscriptionId, status: "skipped", reason: `Pas de batch (${reason}) : appel direct à l'heure d'envoi.` };
  };

  const prepared = await prepareEdition(subscriptionId, now, {}, occurrence);
  if (!prepared.ok) return direct(prepared.outcome.reason || "préparation impossible");
  if (prepared.credentials.provider !== "anthropic") return direct("fournisseur non Anthropic");

  let batchId: string;
  try {
    batchId = await submitAnthropicBatch(prepared.credentials, prepared.system, prepared.user, prepared.generateOptions);
  } catch (e) {
    return direct(e instanceof Error ? e.message : "soumission refusée");
  }

  const saved = await updateBatch(rowId, {
    status: "submitted",
    batch_id: batchId,
    design: prepared.design,
    articles: prepared.articles,
  });
  if (!saved) {
    // Sans la ligne, personne ne relèverait ce batch : on l'annule pour ne pas
    // payer une édition perdue, l'appel direct partira à l'heure d'envoi.
    await cancelAnthropicBatch(prepared.credentials, batchId).catch(() => {});
    return { subscriptionId, status: "skipped", reason: "Batch soumis mais non enregistré : annulé." };
  }

  console.log(`[engine] ${subscriptionId} : batch ${batchId} soumis pour l'envoi de ${occurrence.toISOString()}.`);
  return { subscriptionId, status: "queued" };
}

/**
 * Étape 2, à l'heure d'envoi : livre la réponse du batch, ou bascule sur
 * l'appel direct si le batch n'est pas utilisable (pas fini, en erreur,
 * expiré, ou contexte changé depuis la soumission).
 */
export async function collectBatchEdition(row: BatchRow, now: Date): Promise<RunOutcome> {
  const subscriptionId = row.subscription_id;
  const direct = async (reason: string): Promise<RunOutcome> => {
    await updateBatch(row.id, { status: "fallback", reason });
    console.log(`[engine] ${subscriptionId} : ${reason} Appel direct.`);
    return runSubscription(subscriptionId, now);
  };

  let config: SubscriptionConfig;
  try {
    config = await loadConfig(subscriptionId);
  } catch {
    return direct("Config illisible à la relève.");
  }
  const credentials = resolveCredentials(config);
  if (!row.batch_id || !credentials || credentials.provider !== "anthropic") {
    return direct("Clé Anthropic indisponible à la relève.");
  }

  let state: BatchState;
  try {
    state = await retrieveAnthropicBatch(credentials, row.batch_id);
  } catch (e) {
    state = { state: "failed", reason: e instanceof Error ? e.message : "relève impossible" };
  }
  if (state.state === "running") {
    await cancelAnthropicBatch(credentials, row.batch_id).catch(() => {});
    return direct("Batch pas terminé à l'heure d'envoi, annulé.");
  }
  if (state.state === "failed") return direct(`Batch inutilisable : ${state.reason.replace(/\.$/, "")}.`);

  const payload = await loadBatchPayload(row.id);
  if (!payload) return direct("Articles du batch introuvables.");

  // Même garde-fou que l'appel direct : la liste blanche a pu changer depuis
  // la soumission. L'appel direct refusera avant de rappeler le modèle.
  const toList = config.channel === "email" && config.brevo_list_id != null;
  if (toList && !canSendToList(config.user_id)) return direct("Envoi à une liste refusé.");

  const design = resolveDesign(payload.design, config.frequency_cron);
  const specCtx: SpecContext = { design, channel: config.channel, language: config.language || "fr" };
  const outcome = await deliverEdition(
    { config, design, template: getTemplate(design.template), specCtx, toList, articles: payload.articles },
    state.result,
    now
  );
  await updateBatch(row.id, { status: "collected", reason: outcome.status === "error" ? outcome.reason ?? null : null });
  return outcome;
}
