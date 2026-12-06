/**
 * Textes localisés des templates (français / anglais, repli sur l'anglais
 * pour toute autre langue) et formatage de la date d'édition.
 *
 * Le contenu de l'édition (ce que le modèle écrit) suit la langue de la
 * veille ; ces libellés couvrent uniquement l'habillage fixe autour
 * (en-têtes de section, sommaire, pied de page).
 */

import type { SectionId, Stage } from "./types";

export type Language = "fr" | "en";

/** Ramène n'importe quel code de langue à `fr` ou `en` (repli anglais). */
export function normalizeLanguage(language: string | null | undefined): Language {
  return String(language || "")
    .trim()
    .toLowerCase()
    .startsWith("fr")
    ? "fr"
    : "en";
}

type SectionLabel = { eyebrow: string; title: string };

export type Labels = {
  /** « Au sommaire ». */
  toc: string;
  /** Libellé de l'encadré de synthèse du deep dive. */
  inShort: string;
  /** Texte des liens vers l'article source. */
  readArticle: string;
  /** Ligne de pied de page. */
  footer: string;
  sections: Record<SectionId, SectionLabel>;
};

const LABELS: Record<Language, Labels> = {
  fr: {
    toc: "Au sommaire",
    inShort: "En clair",
    readArticle: "Lire l'article",
    footer: "Rédigé par Lia, Newsletter Studio",
    sections: {
      radar: { eyebrow: "Le Radar", title: "3 signaux à capter" },
      deep_dive: { eyebrow: "Le Deep Dive", title: "" },
      signal: { eyebrow: "Le Signal", title: "À retenir en 30 secondes" },
      number: { eyebrow: "Le Chiffre", title: "Le nombre de la semaine" },
      pick: { eyebrow: "La Reco", title: "À ne pas manquer" },
      flows: { eyebrow: "Qui paie quoi", title: "La carte des flux" },
    },
  },
  en: {
    toc: "In this issue",
    inShort: "In short",
    readArticle: "Read the article",
    footer: "Written by Lia, Newsletter Studio",
    sections: {
      radar: { eyebrow: "The Radar", title: "3 signals to catch" },
      deep_dive: { eyebrow: "Deep Dive", title: "" },
      signal: { eyebrow: "The Signal", title: "In 30 seconds" },
      number: { eyebrow: "The Number", title: "Number of the week" },
      pick: { eyebrow: "The Pick", title: "Worth your time" },
      flows: { eyebrow: "Who pays whom", title: "The money map" },
    },
  },
};

/** Libellés localisés à utiliser pour une veille écrite dans `language`. */
export function labelsFor(language: string | null | undefined): Labels {
  return LABELS[normalizeLanguage(language)];
}

/** Libellés propres au template brief (lecture par profondeur). */
export type BriefLabels = {
  depthTitle: string;
  oneMinute: string;
  fiveMinutes: string;
  /** Sous-titre de la ligne « 1 min » du bloc profondeur. */
  depthLines: (n: number) => string;
  /** Sous-titre de la ligne « 5 min » : fiches, brèves, chiffre présents. */
  depthDeep: (cards: number, briefs: number, hasNumber: boolean) => string;
  depthFlows: string;
  floorOf: (i: number, n: number) => string;
  floor1Title: string;
  floor1Sub: string;
  floor1End: string;
  floor1EndMore: string;
  floor2Title: string;
  floor2Sub: (o: { cards: number; hasRadar: boolean; hasDeep: boolean; hasSignal: boolean; hasNumber: boolean }) => string;
  floor3Title: string;
  floor3Sub: string;
  card: string;
  photo: string;
  whatHappens: string;
  whyItMatters: string;
  whereItStands: string;
  forAgainst: string;
  forLabel: string;
  againstLabel: string;
  stages: Record<Stage, string>;
  mapBuyer: string;
  mapMiddle: string;
  mapSupplier: string;
  mapPhoneHeader: [string, string, string];
  estimate: string;
  wordOfWeek: string;
  numberTag: string;
  /** Deux-points selon la typographie de la langue (« 60 : » en français, « 60: » en anglais). */
  colon: string;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

const BRIEF_LABELS: Record<Language, BriefLabels> = {
  fr: {
    depthTitle: "Choisis ta profondeur",
    oneMinute: "1 min",
    fiveMinutes: "5 min",
    depthLines: (n) => `L'essentiel en ${plural(n, "ligne", "lignes")}`,
    depthDeep: (cards, briefs, hasNumber) =>
      [
        cards ? plural(cards, "fiche", "fiches") : "",
        briefs ? plural(briefs, "brève", "brèves") : "",
        hasNumber ? "le chiffre" : "",
      ]
        .filter(Boolean)
        .join(", "),
    depthFlows: "Qui paie quoi : la carte des flux",
    floorOf: (i, n) => `Étage ${i} sur ${n}`,
    floor1Title: "En 1 minute",
    floor1Sub: "L'essentiel de l'édition. Tu peux t'arrêter là.",
    floor1End: "Fin de l'essentiel",
    floor1EndMore: "la suite pour creuser",
    floor2Title: "En 5 minutes",
    floor2Sub: ({ cards, hasRadar, hasDeep, hasSignal, hasNumber }) => {
      const what = hasRadar && hasDeep ? "Le Radar et le Deep Dive" : hasRadar ? "Le Radar" : hasDeep ? "Le Deep Dive" : "";
      const head = what ? `${what} en ${plural(cards, "fiche", "fiches")}` : "";
      const tail = [hasSignal ? "les brèves" : "", hasNumber ? "le chiffre" : ""].filter(Boolean).join(" et ");
      if (head && tail) return `${head}, puis ${tail}.`;
      if (head) return `${head}.`;
      return tail ? `${tail.charAt(0).toUpperCase()}${tail.slice(1)}.` : "";
    },
    floor3Title: "Qui paie quoi",
    floor3Sub: "Tous les flux de l'édition sur une carte : qui paie, combien, à qui, à quel stade.",
    card: "Fiche",
    photo: "photo",
    whatHappens: "Ce qui se passe",
    whyItMatters: "Pourquoi ça compte",
    whereItStands: "Où on en est",
    forAgainst: "Pour ou contre",
    forLabel: "Pour",
    againstLabel: "Contre",
    stages: { announced: "annonce", prototype: "prototype", contract: "contrat", production: "production" },
    mapBuyer: "Acheteur",
    mapMiddle: "Montant · stade",
    mapSupplier: "Fournisseur",
    mapPhoneHeader: ["Acheteur", "↓ montant · stade ↓", "fournisseur"],
    estimate: "estimation de la rédaction",
    wordOfWeek: "Le mot de la semaine",
    numberTag: "le chiffre",
    colon: " : ",
  },
  en: {
    depthTitle: "Pick your depth",
    oneMinute: "1 min",
    fiveMinutes: "5 min",
    depthLines: (n) => `The essentials in ${plural(n, "line", "lines")}`,
    depthDeep: (cards, briefs, hasNumber) =>
      [
        cards ? plural(cards, "story", "stories") : "",
        briefs ? plural(briefs, "short", "shorts") : "",
        hasNumber ? "the number" : "",
      ]
        .filter(Boolean)
        .join(", "),
    depthFlows: "Who pays whom: the money map",
    floorOf: (i, n) => `Level ${i} of ${n}`,
    floor1Title: "In 1 minute",
    floor1Sub: "The essentials of this issue. You can stop here.",
    floor1End: "End of the essentials",
    floor1EndMore: "read on to dig deeper",
    floor2Title: "In 5 minutes",
    floor2Sub: ({ cards, hasRadar, hasDeep, hasSignal, hasNumber }) => {
      const what = hasRadar && hasDeep ? "The Radar and the Deep Dive" : hasRadar ? "The Radar" : hasDeep ? "The Deep Dive" : "";
      const head = what ? `${what} in ${plural(cards, "story", "stories")}` : "";
      const tail = [hasSignal ? "the shorts" : "", hasNumber ? "the number" : ""].filter(Boolean).join(" and ");
      if (head && tail) return `${head}, then ${tail}.`;
      if (head) return `${head}.`;
      return tail ? `${tail.charAt(0).toUpperCase()}${tail.slice(1)}.` : "";
    },
    floor3Title: "Who pays whom",
    floor3Sub: "Every money flow in this issue on one map: who pays, how much, to whom, at what stage.",
    card: "Story",
    photo: "photo",
    whatHappens: "What's happening",
    whyItMatters: "Why it matters",
    whereItStands: "Where it stands",
    forAgainst: "For or against",
    forLabel: "For",
    againstLabel: "Against",
    stages: { announced: "announced", prototype: "prototype", contract: "contract", production: "production" },
    mapBuyer: "Buyer",
    mapMiddle: "Amount · stage",
    mapSupplier: "Supplier",
    mapPhoneHeader: ["Buyer", "↓ amount · stage ↓", "supplier"],
    estimate: "editorial estimate",
    wordOfWeek: "Word of the week",
    numberTag: "the number",
    colon: ": ",
  },
};

/** Libellés du template brief pour une veille écrite dans `language`. */
export function briefLabelsFor(language: string | null | undefined): BriefLabels {
  return BRIEF_LABELS[normalizeLanguage(language)];
}

/**
 * Date de l'édition, déjà formatée dans la langue de la veille.
 * fr : « lundi 21 septembre 2026 », première lettre mise en capitale.
 * en : « Monday, September 21, 2026 » (format natif Intl, déjà capitalisé).
 */
export function formatEditionDate(
  now: Date,
  language: string,
  timeZone: string = process.env.ENGINE_TIMEZONE || "Europe/Paris"
): string {
  const lang = normalizeLanguage(language);
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const formatted = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  if (lang !== "fr") return formatted;
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}
