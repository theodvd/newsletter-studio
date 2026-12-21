/**
 * Orchestration : produit et envoie une édition pour une veille.
 * Remplace l'enchaînement des 22 nœuds du workflow n8n « Veille Engine ».
 */

import { decryptSecret } from "@/lib/crypto";
import { safeFetchText } from "@/lib/tools/safe-fetch";
import { allItems, getTemplate, resolveDesign } from "@/lib/templates";
import { formatEditionDate } from "@/lib/templates/i18n";
import type { Design, Edition, RenderContext, SlackPayload, SpecContext, Template } from "@/lib/templates/types";
import { alertFailure } from "./alert";
import { loadConfig, loadHistory, logDelivery } from "./config";
import { enrichImages } from "./images";
import { generateDigestText, type GenerateOptions, type LlmCredentials, type LlmProvider, type LlmResult } from "./llm";
import { parseAndFilter, type FetchedSource } from "./parse";
import { buildPrompt, parseEditionWithMemory } from "./prompt";
import { canSendToList, sendBrevoCampaign, sendEmail, sendSlack, withUnsubscribeLink } from "./send";
import type { Article, RunOutcome, SourceFetchTarget, SubscriptionConfig } from "./types";
import { verifyFlows } from "./verify";

/** Au-delà, l'editorial et le brief (plus longs à générer) risquent le timeout par défaut. */
const EDITORIAL_TIMEOUT_MS = 240000;

/** Marge de sortie pour le champ `memory_update` (400 caractères demandés). */
const MEMORY_OUTPUT_TOKENS = 300;

/** Récupère toutes les sources en parallèle, à travers la garde anti-SSRF. */
async function fetchSources(config: SubscriptionConfig): Promise<FetchedSource[]> {
  const targets: SourceFetchTarget[] = (config.sources || [])
    .filter((s) => s.validation_status !== "invalid")
    .map((s) => ({
      fetchUrl: s.feed_url || s.url,
      sourceUrl: s.url,
      sourceTitle: s.title || s.url,
      sourceType: s.type || "rss",
    }));

  if (targets.length === 0) {
    throw new Error("Aucune source valide pour cette veille.");
  }

  return Promise.all(
    targets.map(async (target) => {
      const res = await safeFetchText(target.fetchUrl);
      return { target, body: res.ok ? res.text : "" };
    })
  );
}

/**
 * Clé du modèle pour cette veille.
 *
 * Le principe du BYOK : chaque utilisateur fournit sa clé, et elle ne sert
 * qu'à ses propres éditions.
 *
 * La clé de secours de l'hébergeur n'est PAS un filet général : elle ne
 * s'applique qu'aux comptes explicitement listés dans
 * `ENGINE_FALLBACK_USER_IDS`. Sans cette restriction, n'importe qui pourrait
 * brancher sa clé, activer sa veille, puis la retirer, et faire payer
 * l'hébergeur indéfiniment. Elle sert à la transition des veilles antérieures
 * au BYOK, et au développement.
 */
export function resolveCredentials(config: SubscriptionConfig): LlmCredentials | null {
  // Le modèle propre à la veille (réglé par l'opérateur) passe avant le modèle global.
  const model = config.model || process.env.ENGINE_MODEL || null;
  const effort = config.effort || null;
  const baseUrl = process.env.ENGINE_OPENAI_BASE_URL || null;

  const stored = config.profiles?.llm_key_encrypted;
  if (stored) {
    return {
      provider: (config.profiles?.llm_provider as LlmProvider) || "anthropic",
      apiKey: decryptSecret(stored),
      model,
      effort,
      baseUrl,
    };
  }

  const fallback = process.env.ENGINE_FALLBACK_API_KEY;
  if (!fallback) return null;

  const allowed = (process.env.ENGINE_FALLBACK_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!allowed.includes(config.user_id)) return null;

  return {
    provider: (process.env.ENGINE_FALLBACK_PROVIDER as LlmProvider) || "anthropic",
    apiKey: fallback,
    model,
    effort,
    baseUrl,
  };
}

export type RunOptions = {
  /** Ne rend et ne parse que : aucun envoi, aucune écriture en base. Pour l'aperçu. */
  dryRun?: boolean;
  /** Court-circuite `resolveCredentials` (aperçu payé par l'hébergeur, à venir). */
  credentials?: LlmCredentials;
  /**
   * Remplace le design enregistré, en aperçu uniquement : sert à montrer un
   * design avant de l'enregistrer. Ignoré hors `dryRun`, pour qu'un envoi
   * réel suive toujours ce qui est en base.
   */
  designOverride?: unknown;
};

/** Ce qu'il faut pour livrer une édition une fois la réponse du modèle obtenue. */
export type DeliveryContext = {
  config: SubscriptionConfig;
  design: Design;
  template: Template;
  specCtx: SpecContext;
  toList: boolean;
  /** Articles donnés au modèle : vérification des flux, images, historique. */
  articles: Article[];
};

/** Une édition prête à générer : contexte de livraison, clé et prompt. */
export type PreparedEdition = DeliveryContext & {
  ok: true;
  credentials: LlmCredentials;
  system: string;
  user: string;
  generateOptions: GenerateOptions;
};

/**
 * Préparation impossible. `report` : l'échec mérite une delivery en erreur et
 * une alerte (voir `settleFailure`) ; sinon c'est un simple saut, ou une
 * config illisible qu'on ne peut même pas attribuer.
 */
export type PrepareFailure = {
  ok: false;
  outcome: RunOutcome;
  report: boolean;
  config?: SubscriptionConfig;
};

/** Journalise l'échec d'une édition (hors aperçu) et alerte l'opérateur. */
export async function reportFailure(
  subscriptionId: string,
  config: SubscriptionConfig,
  reason: string,
  dryRun?: boolean
): Promise<RunOutcome> {
  if (!dryRun) {
    await logDelivery({ subscriptionId, status: "error", error: reason, edition: null, articles: [] });
    await alertFailure({ subscriptionId, name: config.name, reason });
  }
  return { subscriptionId, status: "error", reason };
}

/** Transforme un échec de préparation en résultat, en le signalant s'il le faut. */
export async function settleFailure(subscriptionId: string, failure: PrepareFailure, dryRun?: boolean): Promise<RunOutcome> {
  if (failure.report && failure.config) {
    return reportFailure(subscriptionId, failure.config, failure.outcome.reason || "erreur inconnue", dryRun);
  }
  return failure.outcome;
}

/**
 * Première moitié d'une édition : config, clé, sources, filtre, prompt.
 * N'écrit rien et n'alerte pas : c'est à l'appelant de décider (le mode Batch
 * prépare 3 h à l'avance et ne doit pas signaler un échec qui se rattrapera à
 * l'heure d'envoi).
 *
 * `editionDate` : la date écrite dans le prompt. C'est `now`, sauf en mode
 * Batch où l'édition est préparée avant son heure d'envoi.
 */
export async function prepareEdition(
  subscriptionId: string,
  now: Date,
  opts: RunOptions = {},
  editionDate: Date = now
): Promise<PreparedEdition | PrepareFailure> {
  let config: SubscriptionConfig;
  try {
    config = await loadConfig(subscriptionId);
  } catch (e) {
    return {
      ok: false,
      report: false,
      outcome: { subscriptionId, status: "error", reason: e instanceof Error ? e.message : "config illisible" },
    };
  }

  const failed = (reason: string): PrepareFailure => ({
    ok: false,
    report: true,
    config,
    outcome: { subscriptionId, status: "error", reason },
  });
  const skipped = (reason: string): PrepareFailure => ({
    ok: false,
    report: false,
    config,
    outcome: { subscriptionId, status: "skipped", reason },
  });

  // Envoi à une liste : vérifié AVANT tout appel au modèle, pour ne rien
  // dépenser sur une édition qui ne pourrait pas partir.
  const toList = config.channel === "email" && config.brevo_list_id != null;
  if (toList && !opts.dryRun && !canSendToList(config.user_id)) {
    return failed("Envoi à une liste refusé : ce compte n'est pas dans ENGINE_LIST_SEND_USER_IDS.");
  }

  // Des identifiants imposés (aperçu, script) gardent le modèle et l'effort de
  // la veille quand ils ne les fixent pas : l'aperçu doit ressembler à l'envoi.
  const credentials = opts.credentials
    ? {
        ...opts.credentials,
        model: opts.credentials.model ?? config.model ?? process.env.ENGINE_MODEL ?? null,
        effort: opts.credentials.effort ?? config.effort ?? null,
      }
    : resolveCredentials(config);
  if (!credentials) {
    // Sans clé, rien ne peut être produit. On n'écrit pas de delivery en
    // erreur à chaque tick : ce serait du bruit, pas une panne. Sauf pour une
    // liste : des lecteurs attendent l'édition, l'opérateur doit le savoir.
    const reason = "Aucune clé API configurée pour ce compte.";
    if (toList && !opts.dryRun) return failed(reason);
    return skipped(reason);
  }

  const language = config.language || "fr";
  const design = resolveDesign(
    opts.dryRun && opts.designOverride !== undefined ? opts.designOverride : config.design,
    config.frequency_cron
  );
  const template = getTemplate(design.template);
  const specCtx: SpecContext = { design, channel: config.channel, language };

  let fetched: FetchedSource[];
  try {
    fetched = await fetchSources(config);
  } catch (e) {
    return failed(e instanceof Error ? e.message : "récupération des sources impossible");
  }

  const { articles, lookback, cutoff } = parseAndFilter(
    fetched,
    config.delivered_items || [],
    config.frequency_cron,
    now
  );

  if (articles.length === 0) {
    // Pas d'article frais : on préfère ne rien envoyer plutôt que de recycler
    // du vieux contenu. Ce n'est pas une erreur.
    console.log(
      `[engine] ${subscriptionId} : aucun article frais (fenêtre ${lookback}h, seuil ${cutoff.toISOString()}).`
    );
    // Même exception que pour la clé : une newsletter à une liste qui ne part
    // pas est une panne pour ses lecteurs (et l'échec stoppe les relances du tick).
    if (toList && !opts.dryRun) return failed("Aucun article frais : édition non envoyée.");
    return skipped("Aucun article frais.");
  }

  const history = await loadHistory(subscriptionId);
  const { system, user } = buildPrompt(config, articles, editionDate, template, specCtx, history);

  return {
    ok: true,
    config,
    design,
    template,
    specCtx,
    toList,
    articles,
    credentials,
    system,
    user,
    generateOptions: {
      maxTokens: template.maxOutputTokens(specCtx) + MEMORY_OUTPUT_TOKENS,
      timeoutMs: design.template === "editorial" || design.template === "brief" ? EDITORIAL_TIMEOUT_MS : undefined,
    },
  };
}

/**
 * Seconde moitié d'une édition : lecture de la réponse, vérification des
 * flux, images, rendu, puis envoi (ou aperçu) et journalisation.
 */
export async function deliverEdition(
  ctx: DeliveryContext,
  generated: LlmResult,
  now: Date,
  opts: Pick<RunOptions, "dryRun"> = {}
): Promise<RunOutcome> {
  const { config, design, template, specCtx, toList, articles } = ctx;
  const subscriptionId = config.id;
  const language = specCtx.language;
  const fail = (reason: string) => reportFailure(subscriptionId, config, reason, opts.dryRun);

  let edition: Edition;
  let memory: string | null;
  try {
    ({ edition, memory } = parseEditionWithMemory(generated.text, template, specCtx));
  } catch (e) {
    return fail(e instanceof Error ? e.message : "réponse du modèle invalide");
  }

  // Les flux d'argent (brief) ne gardent que ceux appuyés sur un article
  // récupéré, avec leurs montants vérifiés contre lui. Sans flux : sans effet.
  verifyFlows(edition, articles);

  await enrichImages(edition, articles, design);

  const dateLabel = formatEditionDate(now, language);
  const renderCtx: RenderContext = {
    edition,
    design,
    subscriptionName: config.name,
    dateLabel,
    language,
  };

  const itemsSent = allItems(edition).length;

  if (opts.dryRun) {
    // Aperçu : on rend les deux formats (utile pour l'aperçu indépendamment
    // du canal réel de la veille), mais on n'envoie et n'écrit rien.
    const html = template.renderEmail(renderCtx);
    const slack: SlackPayload = template.renderSlack(renderCtx);
    return {
      subscriptionId,
      status: "success",
      itemsSent,
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
      // `edition` (le JSON, pas seulement son rendu) : l'étape « preview » la
      // stocke pour pouvoir re-rendre gratuitement un futur changement de
      // design, sans rappeler le modèle.
      preview: { subject: edition.subject, html, slack, edition, memory },
    };
  }

  let sent;
  if (config.channel === "slack") {
    sent = await sendSlack(template.renderSlack(renderCtx), config.destination);
  } else if (toList) {
    sent = await sendBrevoCampaign({
      ownerUserId: config.user_id,
      listId: config.brevo_list_id as number,
      name: `${config.name} · ${dateLabel}`,
      subject: edition.subject,
      preheader: edition.preheader,
      html: withUnsubscribeLink(template.renderEmail(renderCtx), language),
      senderName: design.title || config.name,
    });
  } else {
    sent = await sendEmail({ subject: edition.subject, html: template.renderEmail(renderCtx) }, config.profiles?.email || "");
  }

  if (!sent.ok) {
    // L'édition est perdue, mais les articles NE sont PAS marqués envoyés :
    // ils repartiront à la prochaine édition réussie.
    return fail(sent.error);
  }

  await logDelivery({ subscriptionId, status: "success", error: null, edition, articles, memory });

  return {
    subscriptionId,
    status: "success",
    itemsSent,
    inputTokens: generated.inputTokens,
    outputTokens: generated.outputTokens,
  };
}

/**
 * Produit et envoie une édition, d'un seul tenant (appel direct au modèle).
 * Ne lève jamais : tout échec devient une `delivery` en erreur, visible par
 * l'utilisateur dans son historique, plutôt qu'une panne silencieuse.
 */
export async function runSubscription(
  subscriptionId: string,
  now: Date = new Date(),
  opts: RunOptions = {}
): Promise<RunOutcome> {
  const prepared = await prepareEdition(subscriptionId, now, opts);
  if (!prepared.ok) return settleFailure(subscriptionId, prepared, opts.dryRun);

  let generated: LlmResult;
  try {
    generated = await generateDigestText(prepared.credentials, prepared.system, prepared.user, prepared.generateOptions);
  } catch (e) {
    return reportFailure(subscriptionId, prepared.config, e instanceof Error ? e.message : "appel du modèle en échec", opts.dryRun);
  }

  return deliverEdition(prepared, generated, now, opts);
}
