/**
 * Briques communes aux templates editorial et brief : règles de prompt
 * partagées, sanitisation de la sortie du modèle, échappement HTML et Slack.
 *
 * Extraites telles quelles de `editorial.ts` : le texte des règles et le
 * comportement de chaque fonction sont inchangés, pour que l'editorial
 * produise exactement la même spec et le même HTML qu'avant l'arrivée du brief.
 */

import { JSON_ONLY_REMINDER, URLS_ONLY_RULE, languageRule } from "./rules";
import type { DeepDive, Edition, EditionItem, NumberHighlight, Pick as PickItem, SectionId } from "./types";

// ─────────────────────────────────────────────────────────────────────────
// Règles de prompt
// ─────────────────────────────────────────────────────────────────────────

/** Formules bannies, français (adapté de Growfin) et anglais. */
export const BANNED_PHRASES = [
  "la vraie question", "le vrai sujet", "le vrai enjeu",
  "pour contextualiser", "pour mettre en perspective",
  "le timing n'est pas anodin", "le timing est stratégique",
  "utile pour", "à surveiller", "on a déjà vu ce film", "c'est exactement",
  "the real question", "the real issue", "it's worth noting",
  "in today's fast-paced", "game-changer", "for context",
  "to put this in perspective", "worth watching", "we've seen this movie before",
];

/**
 * Socle de règles strictes commun aux templates à sections, dans l'ordre où
 * l'editorial les a toujours listées. Chaque template ajoute ensuite ses
 * règles propres à la suite.
 */
export function commonSectionRules(active: SectionId[], language: string): string[] {
  return [
    `Sections a produire, en plus de subject/preheader/intro/outro : ${active.join(", ")}. N'en ajoute aucune autre.`,
    "Chaque article n'est utilise qu'une seule fois dans toute l'edition, tous champs confondus.",
    "Chaque sujet (le meme evenement, la meme annonce) n'apparait qu'une seule fois dans toute l'edition, meme si plusieurs articles en parlent : garde la meilleure source.",
    "Ecarte les contenus promotionnels (reductions, offres, billets, contenus sponsorises, annonces d'intervenants ou de programme d'un evenement), sauf s'ils sont une vraie information pour ce profil.",
    "Orthographe soignee dans la langue de redaction, accents compris y compris sur les majuscules (en francais : É, À, Ç...), meme si ces instructions sont ecrites sans accents.",
    URLS_ONLY_RULE,
    "source doit etre l'editeur d'origine de l'article quand il est identifiable, jamais un agregateur.",
    "Aucun emoji, nulle part dans le contenu.",
    "N'utilise JAMAIS le tiret cadratin (caractere Unicode U+2014) : remplace-le par des virgules, deux-points ou parentheses.",
    "Formules interdites, zero occurrence, dans les deux langues : " +
      BANNED_PHRASES.map((p) => `« ${p} »`).join(", ") + ".",
    "Au maximum une fois dans toute l'edition une structure du type « ce n'est pas X, c'est Y » / « it's not X, it's Y ».",
    languageRule(language),
    JSON_ONLY_REMINDER,
  ];
}

export const RADAR_COUNT_RULE = "radar contient EXACTEMENT 3 items, classes du plus important au moins important.";
export const SIGNAL_COUNT_RULE = "signal contient 3 a 5 items courts.";
export const NUMBER_RULES = [
  "number DOIT venir d'un des articles fournis ci-dessous : n'invente jamais de chiffre.",
  "number est un fait qui dit quelque chose du marche, d'une entreprise ou d'une regle (montant leve, croissance, part de marche, emplois, amende...), jamais le prix d'une offre ou une reduction.",
];

/** Assemble le bloc « format de sortie + règles strictes » injecté dans le prompt. */
export function formatSpec(structure: string, rules: string[]): string {
  return (
    "## Format de sortie\n" +
    "Tu reponds avec un JSON valide, exactement cette structure :\n" +
    structure +
    "\n\n## Regles strictes\n" +
    rules.map((r, i) => `${i + 1}. ${r}`).join("\n")
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Validation
// ─────────────────────────────────────────────────────────────────────────

export function isHttpUrl(url: unknown): boolean {
  return /^https?:\/\//i.test(String(url ?? "").trim());
}

// Tiret cadratin (U+2014), construit par code point plutôt qu'écrit en clair
// dans le source : ce fichier doit rester exempt de ce caractère littéral.
export const EM_DASH = String.fromCharCode(0x2014);
const EM_DASH_PATTERN = new RegExp("\\s*" + EM_DASH + "\\s*", "g");

/**
 * Le titre d'en-tête vient du nom de la veille ou du design, c'est-à-dire de
 * l'utilisateur, pas du modèle : il échappe donc à `validate`. Même règle ici.
 */
export function cleanTitle(value: string): string {
  return value.trim().replace(EM_DASH_PATTERN, ", ");
}

/**
 * Trim + remplace tout tiret cadratin (U+2014, et les espaces autour) par ", ",
 * récursivement. Filet défensif : la spec l'interdit déjà au modèle, mais on
 * ne fait jamais confiance à une sortie de LLM pour une règle de style.
 */
export function deepSanitizeStrings(value: unknown): unknown {
  if (typeof value === "string") {
    return value.trim().replace(EM_DASH_PATTERN, ", ");
  }
  if (Array.isArray(value)) return value.map(deepSanitizeStrings);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = deepSanitizeStrings(v);
    return out;
  }
  return value;
}

export function str(o: Record<string, unknown>, key: string): string {
  return typeof o[key] === "string" ? (o[key] as string) : "";
}
export function strOpt(o: Record<string, unknown>, key: string): string | undefined {
  return typeof o[key] === "string" && (o[key] as string) ? (o[key] as string) : undefined;
}

export function sanitizeItem(raw: unknown): EditionItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return {
    tag: strOpt(o, "tag"),
    title: str(o, "title"),
    summary: strOpt(o, "summary"),
    takeaway: strOpt(o, "takeaway"),
    url: str(o, "url"),
    source: strOpt(o, "source"),
  };
}

export function sanitizeDeepDive(raw: unknown): DeepDive {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawParts = Array.isArray(o.parts) ? o.parts : [];
  const parts = rawParts
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({ heading: str(p, "heading"), body: str(p, "body") }))
    .filter((p) => p.body);
  if (parts.length === 0) {
    throw new Error("deep_dive : aucune partie valide (parts).");
  }
  return {
    tag: strOpt(o, "tag"),
    title: str(o, "title"),
    url: str(o, "url"),
    source: strOpt(o, "source"),
    parts,
    in_short: str(o, "in_short"),
  };
}

export function sanitizeNumber(raw: unknown): NumberHighlight {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    value: str(o, "value"),
    label: str(o, "label"),
    context: str(o, "context"),
    url: strOpt(o, "url"),
    source: strOpt(o, "source"),
  };
}

export function sanitizePick(raw: unknown): PickItem {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    title: str(o, "title"),
    kind: str(o, "kind"),
    why: str(o, "why"),
    url: str(o, "url"),
    source: strOpt(o, "source"),
  };
}

/** Clé de comparaison d'URL, volontairement simple : schéma, www, paramètres et slash final ignorés. */
export function urlKey(url: string | undefined): string {
  return String(url ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
}

/**
 * Retire du Signal toute brève dont l'article est déjà cité dans une autre
 * section. La spec l'interdit au modèle, mais la première édition réelle
 * (24/09) a quand même repris en Signal l'article du Chiffre : une règle de
 * prompt ne suffit pas, on l'applique ici. Le Signal est la section la moins
 * coûteuse à amputer, c'est donc lui qui cède.
 */
export function dropRepeatedSignals(edition: Edition): void {
  if (!edition.signal) return;
  const used = new Set(
    [
      ...(edition.radar ?? []).map((it) => it.url),
      edition.deep_dive?.url,
      edition.number?.url,
      edition.pick?.url,
    ]
      .map(urlKey)
      .filter(Boolean)
  );
  const kept = edition.signal.filter((it) => !used.has(urlKey(it.url)));
  if (kept.length > 0) edition.signal = kept;
  else delete edition.signal;
}

// ─────────────────────────────────────────────────────────────────────────
// Échappement
// ─────────────────────────────────────────────────────────────────────────

export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Les URLs viennent du modèle : on n'accepte que http(s) dans un href. */
export function safeHref(url: unknown): string {
  const s = String(url ?? "").trim();
  return /^https?:\/\//i.test(s) ? esc(s) : "#";
}

/** Les images ne sont acceptées qu'en https, jamais en http. */
export function safeImageSrc(url: unknown): string | null {
  const s = String(url ?? "").trim();
  return /^https:\/\//i.test(s) ? esc(s) : null;
}

export function slackEscape(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
export function slackHref(url: unknown): string {
  const s = String(url ?? "").trim();
  return isHttpUrl(s) ? slackEscape(s) : "#";
}
