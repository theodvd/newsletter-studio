/**
 * Point d'entrée du module templates : résolution d'un `Template` par id, et
 * aplatissement d'une édition en liste d'articles cités (déduplication,
 * journalisation des envois).
 */

import { briefTemplate } from "./brief";
import { classicTemplate } from "./classic";
import { editorialTemplate } from "./editorial";
import type { Edition, Template, TemplateId } from "./types";

export { resolveDesign } from "./design";

/** Résout un identifiant de template en son implémentation. */
export function getTemplate(id: TemplateId): Template {
  if (id === "editorial") return editorialTemplate;
  if (id === "brief") return briefTemplate;
  return classicTemplate;
}

/**
 * Aplatit tous les articles cités dans une édition, tous templates et toutes
 * sections confondus. Sert à la fois pour la déduplication (marquer les
 * articles envoyés) et pour le journal de delivery.
 */
export function allItems(edition: Edition): Array<{ url: string; title: string }> {
  const out: Array<{ url: string; title: string }> = [];
  const push = (url: string | null | undefined, title: string | null | undefined) => {
    if (url) out.push({ url, title: title || "" });
  };

  for (const item of edition.items || []) push(item.url, item.title);
  for (const item of edition.radar || []) push(item.url, item.title);
  if (edition.deep_dive) push(edition.deep_dive.url, edition.deep_dive.title);
  for (const item of edition.signal || []) push(item.url, item.title);
  if (edition.number?.url) push(edition.number.url, edition.number.label);
  if (edition.pick) push(edition.pick.url, edition.pick.title);
  // Brief : un flux peut citer un article absent des autres sections. On ne
  // l'ajoute qu'une fois, pour qu'il soit lui aussi marqué comme envoyé.
  for (const flow of edition.flows || []) {
    if (flow.url && !out.some((it) => it.url === flow.url)) push(flow.url, flow.nature);
  }

  return out;
}
