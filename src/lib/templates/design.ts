/**
 * Résolution de la colonne `subscriptions.design` en un objet `Design` complet
 * et sûr. Cette fonction ne doit jamais lever : une valeur absente, malformée
 * ou d'un template inconnu retombe sur le rendu classic d'aujourd'hui, pour
 * qu'une ligne créée avant cette colonne (ou une donnée corrompue) continue de
 * produire exactement le digest qu'elle produisait déjà.
 */

import { runsPerWeek } from "@/lib/pricing";
import type { Design, SectionId, TemplateId } from "./types";

const DEFAULT_ACCENT = "#064E3B";
const ACCENT_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_TITLE_LENGTH = 60;

const KNOWN_SECTIONS = new Set<SectionId>(["radar", "deep_dive", "signal", "number", "pick", "flows"]);

/** Plus d'un envoi par semaine : format court, pensé pour être lu vite. */
const MULTI_RUN_SECTIONS: SectionId[] = ["radar", "signal", "number"];
/** Un envoi par semaine : format long, la place pour un deep dive et une reco. */
const WEEKLY_SECTIONS: SectionId[] = ["radar", "deep_dive", "signal", "number", "pick"];

/**
 * Brief : le deep dive et la carte des flux sont le cœur du format, même à
 * plusieurs envois par semaine (il se lit par profondeur, pas d'un bloc).
 */
const BRIEF_MULTI_RUN_SECTIONS: SectionId[] = ["radar", "deep_dive", "signal", "number", "flows"];
const BRIEF_WEEKLY_SECTIONS: SectionId[] = ["radar", "deep_dive", "signal", "number", "flows", "pick"];

function defaultSectionsFor(frequencyCron: string, template: TemplateId = "classic"): SectionId[] {
  const multi = runsPerWeek(frequencyCron) > 1;
  if (template === "brief") return multi ? BRIEF_MULTI_RUN_SECTIONS : BRIEF_WEEKLY_SECTIONS;
  return multi ? MULTI_RUN_SECTIONS : WEEKLY_SECTIONS;
}

function defaultDesign(frequencyCron: string): Design {
  return {
    template: "classic",
    accent: DEFAULT_ACCENT,
    title: null,
    sections: defaultSectionsFor(frequencyCron),
    images: true,
  };
}

function sanitizeAccent(value: unknown): string {
  return typeof value === "string" && ACCENT_RE.test(value) ? value : DEFAULT_ACCENT;
}

function sanitizeTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex -- on retire volontairement les caractères de contrôle
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_TITLE_LENGTH);
}

/**
 * `flows` n'a de sens que pour le brief : pour tout autre template, la
 * section est filtrée ici, sinon l'editorial la demanderait au modèle.
 */
function sanitizeSections(value: unknown, fallback: SectionId[], template: TemplateId): SectionId[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<SectionId>();
  const kept: SectionId[] = [];
  for (const raw of value) {
    if (typeof raw !== "string" || !KNOWN_SECTIONS.has(raw as SectionId)) continue;
    if (raw === "flows" && template !== "brief") continue;
    const id = raw as SectionId;
    if (seen.has(id)) continue;
    seen.add(id);
    kept.push(id);
  }
  return kept.length > 0 ? kept : fallback;
}

/**
 * Résout `subscriptions.design` en `Design` complet.
 *
 * `raw` peut être `null`/`undefined` (colonne absente, ou veille créée avant
 * ce step), une valeur qui n'est pas un objet, ou un objet dont le
 * `template` n'est ni `classic`, ni `editorial`, ni `brief` : dans ces trois cas, on
 * renvoie le design classic par défaut EN ENTIER, sans essayer de récupérer
 * un fragment de l'objet fourni, puisqu'un template inconnu signale une
 * donnée qu'on ne sait pas interpréter avec confiance.
 *
 * Si le template est reconnu, chaque champ est sanitisé indépendamment avec
 * son propre repli (voir `sanitizeAccent`, `sanitizeTitle`, `sanitizeSections`).
 */
export function resolveDesign(raw: unknown, frequencyCron: string): Design {
  if (raw === null || raw === undefined || typeof raw !== "object" || Array.isArray(raw)) {
    return defaultDesign(frequencyCron);
  }

  const obj = raw as Record<string, unknown>;
  const template: TemplateId | null =
    obj.template === "classic" || obj.template === "editorial" || obj.template === "brief" ? obj.template : null;
  if (!template) {
    return defaultDesign(frequencyCron);
  }

  const fallbackSections = defaultSectionsFor(frequencyCron, template);
  return {
    template,
    accent: sanitizeAccent(obj.accent),
    title: sanitizeTitle(obj.title),
    sections: sanitizeSections(obj.sections, fallbackSections, template),
    images: typeof obj.images === "boolean" ? obj.images : true,
  };
}

/**
 * Résout le design d'une veille EXISTANTE (ligne `subscriptions` déjà
 * chargée), pour les routes qui n'ont qu'un enregistrement sous la main
 * (aperçu, estimation de coût affichée dans l'UI) plutôt qu'une valeur brute
 * et une cadence séparées.
 *
 * Un brouillon sans `design` enregistré (`null`/`undefined` : créé avant
 * 0007_design.sql, ou colonne pas encore sélectionnée par une requête plus
 * ancienne) résout sur `editorial`, exactement le repli que le backfill de
 * 0007 applique déjà aux brouillons : personne n'a encore reçu son rendu, rien
 * n'empêche donc de lui donner le template par défaut d'aujourd'hui. Une
 * veille active ou en pause, elle, passe par `resolveDesign` sans ce repli :
 * `design` y est `NOT NULL` depuis 0007, et à défaut d'une valeur exploitable
 * elle doit garder le rendu classic qu'elle envoie déjà, jamais changer de
 * template dans son dos.
 */
export function resolveDesignForSubscription(sub: {
  design?: unknown;
  frequency_cron: string;
  status: string;
}): Design {
  const raw = sub.design === null || sub.design === undefined ? undefined : sub.design;
  if (raw === undefined && sub.status === "draft") {
    return resolveDesign({ template: "editorial" }, sub.frequency_cron);
  }
  return resolveDesign(raw, sub.frequency_cron);
}
