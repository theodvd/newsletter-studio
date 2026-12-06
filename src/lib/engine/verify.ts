/**
 * Vérification des flux d'argent (« Qui paie quoi », template brief) contre
 * les articles réellement récupérés, après la validation et avant le rendu.
 *
 * Deux garde-fous, parce qu'un montant inventé dans une carte des flux est
 * l'erreur la plus coûteuse en crédibilité :
 * 1. un flux dont l'URL ne correspond à aucun article récupéré est retiré
 *    (même normalisation que `images.ts`, via `normalizeUrl`) ;
 * 2. `amount_verified` (et `verified` sur chaque comparaison) n'est vrai que
 *    si les nombres du montant figurent dans le titre ou le résumé de
 *    l'article cité. Sinon le rendu affiche « estimation de la rédaction ».
 *
 * S'applique à tous les templates, sans effet quand l'édition n'a pas de flux.
 */

import { numbersAppearIn } from "@/lib/templates/numbers";
import type { Edition, Flow } from "@/lib/templates/types";
import { normalizeUrl } from "./parse";
import type { Article } from "./types";

/**
 * Vérifie et filtre `edition.flows` en place. Les valeurs `amount_verified`
 * et `verified` éventuellement écrites par le modèle sont toujours écrasées :
 * elles ne viennent que d'ici.
 */
export function verifyFlows(edition: Edition, articles: Article[]): void {
  if (!edition.flows || edition.flows.length === 0) return;

  const byNorm = new Map(articles.map((a) => [a.url_norm, a]));

  const kept: Flow[] = [];
  for (const flow of edition.flows) {
    const norm = normalizeUrl(flow.url);
    const article = norm ? byNorm.get(norm) : undefined;
    if (!article) continue; // jamais un flux appuyé sur une URL que le modèle aurait inventée

    const haystack = `${article.title || ""}\n${article.summary || ""}`;
    if (flow.amount) flow.amount_verified = numbersAppearIn(flow.amount, haystack);
    else delete flow.amount_verified;
    for (const entry of flow.compare || []) entry.verified = numbersAppearIn(entry.value, haystack);
    kept.push(flow);
  }
  edition.flows = kept;
}
