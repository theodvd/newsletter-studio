/**
 * Génère des aperçus statiques des templates à partir des éditions d'exemple
 * (`templates/fixtures.ts`) : aucun appel réseau, aucune clé API, aucune
 * lecture de base de données. Sert à valider visuellement le rendu (email +
 * Slack) sans dépendre d'une vraie exécution du moteur.
 *
 * Usage : npm run preview:email
 * Sortie : preview/*.html (email) et preview/*.slack.json (Block Kit).
 *
 * Rendre une édition JSON externe (par exemple une vraie édition transcrite,
 * gardée hors du dépôt) avec le template brief :
 *   npm run preview:email -- --edition ~/chemin/edition.json --template brief \
 *     --name mon-apercu [--accent "#D9531E"] [--title "Ma veille"] [--date "Lundi 7 décembre 2026"] [--lang fr]
 * Sortie : preview/<nom>.html et preview/<nom>.slack.json, et rien d'autre.
 */

import fs from "node:fs";
import path from "node:path";
import { briefTemplate } from "../src/lib/templates/brief";
import { classicTemplate } from "../src/lib/templates/classic";
import { editorialTemplate } from "../src/lib/templates/editorial";
import { sampleBriefEdition, sampleEdition } from "../src/lib/templates/fixtures";
import { formatEditionDate } from "../src/lib/templates/i18n";
import type { Language } from "../src/lib/templates/i18n";
import type { Design, Edition, RenderContext, SectionId, TemplateId } from "../src/lib/templates/types";

const OUT_DIR = path.resolve(__dirname, "../preview");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Date fixe : des aperçus reproductibles, pas de dépendance à l'horloge.
const NOW = new Date("2026-09-21T07:00:00Z");

const DAILY_SECTIONS: SectionId[] = ["radar", "signal", "number"];
const WEEKLY_SECTIONS: SectionId[] = ["radar", "deep_dive", "signal", "number", "pick"];

// ── Mode « édition externe » : --edition <chemin.json> ... ────────────────────

/** Lit `--cle valeur` dans les arguments de la ligne de commande. */
function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && i + 1 < process.argv.length ? process.argv[i + 1] : undefined;
}

const SECTION_ORDER: SectionId[] = ["radar", "deep_dive", "signal", "number", "flows", "pick"];

/**
 * Rend une édition JSON déjà rédigée, sans la revalider : elle vient de
 * l'opérateur (images et vérifications comprises), pas du modèle. Les
 * sections actives sont celles présentes dans le JSON.
 */
function renderExternalEdition(editionPath: string): void {
  const templateId = (argValue("template") || "brief") as TemplateId;
  const name = argValue("name");
  if (!name || !/^[\w.-]+$/.test(name)) {
    throw new Error("--name est requis (lettres, chiffres, tirets, points).");
  }
  const accent = argValue("accent") || "#064E3B";
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) throw new Error("--accent doit être au format #RRGGBB.");
  const language = (argValue("lang") || "fr") as Language;
  const edition = JSON.parse(fs.readFileSync(path.resolve(editionPath), "utf8")) as Edition;
  const sections = SECTION_ORDER.filter((s) => {
    const value = edition[s as keyof Edition];
    return Array.isArray(value) ? value.length > 0 : !!value;
  });
  const design: Design = { template: templateId, accent, title: argValue("title") || null, sections, images: true };
  const ctx: RenderContext = {
    edition,
    design,
    subscriptionName: argValue("title") || name,
    dateLabel: argValue("date") || formatEditionDate(new Date(), language),
    language,
  };
  const template = templateId === "brief" ? briefTemplate : templateId === "editorial" ? editorialTemplate : classicTemplate;
  write(name, template.renderEmail(ctx), template.renderSlack(ctx));
}

function write(name: string, html: string, slack: unknown): void {
  fs.writeFileSync(path.join(OUT_DIR, `${name}.html`), html, "utf8");
  fs.writeFileSync(path.join(OUT_DIR, `${name}.slack.json`), JSON.stringify(slack, null, 2), "utf8");
  console.log(`écrit : preview/${name}.html + preview/${name}.slack.json`);
}

function editorialContext(
  language: Language,
  sections: SectionId[],
  subscriptionName: string,
  edition: Edition
): RenderContext {
  const design: Design = { template: "editorial", accent: "#064E3B", title: null, sections, images: true };
  return { edition, design, subscriptionName, dateLabel: formatEditionDate(NOW, language), language };
}

const externalEdition = argValue("edition");
if (externalEdition) {
  renderExternalEdition(externalEdition);
  console.log("Terminé.");
  process.exit(0);
}

// ── Editorial, anglais, cadence quotidienne (sections courtes) ─────────────
{
  const edition = sampleEdition("en", DAILY_SECTIONS);
  const ctx = editorialContext("en", DAILY_SECTIONS, "Fintech Watch", edition);
  write("editorial-en-daily", editorialTemplate.renderEmail(ctx), editorialTemplate.renderSlack(ctx));
}

// ── Editorial, anglais, cadence hebdomadaire (format long) ──────────────────
{
  const edition = sampleEdition("en", WEEKLY_SECTIONS);
  const ctx = editorialContext("en", WEEKLY_SECTIONS, "Fintech Watch", edition);
  write("editorial-en-weekly", editorialTemplate.renderEmail(ctx), editorialTemplate.renderSlack(ctx));
}

// ── Editorial, français, cadence hebdomadaire ────────────────────────────────
{
  const edition = sampleEdition("fr", WEEKLY_SECTIONS);
  const ctx = editorialContext("fr", WEEKLY_SECTIONS, "Veille Fintech", edition);
  write("editorial-fr-weekly", editorialTemplate.renderEmail(ctx), editorialTemplate.renderSlack(ctx));
}

// ── Editorial, anglais, hebdomadaire, AVEC images sur les 3 sujets du radar ──
// Source stable et publique, uniquement pour l'aperçu (jamais en test réel).
{
  const edition = sampleEdition("en", WEEKLY_SECTIONS);
  const seeds = ["fintech-payments", "central-bank", "ai-support"];
  (edition.radar || []).forEach((item, i) => {
    item.image_url = `https://picsum.photos/seed/${seeds[i] || "news"}/1104/620`;
  });
  const ctx = editorialContext("en", WEEKLY_SECTIONS, "Fintech Watch", edition);
  write("editorial-en-weekly-images", editorialTemplate.renderEmail(ctx), editorialTemplate.renderSlack(ctx));
}

// ── Brief : lecture par profondeur, avec la carte des flux ───────────────────
const BRIEF_SECTIONS: SectionId[] = ["radar", "deep_dive", "signal", "number", "flows", "pick"];

function briefContext(language: Language, subscriptionName: string, edition: Edition, images = true): RenderContext {
  const design: Design = { template: "brief", accent: "#B4441B", title: null, sections: BRIEF_SECTIONS, images };
  return { edition, design, subscriptionName, dateLabel: formatEditionDate(NOW, language), language };
}

/** Images d'aperçu stables et publiques, jamais utilisées en test réel. */
function withPreviewImages(edition: Edition): Edition {
  const seeds = ["bus-depot", "charging", "cargo-bike", "battery", "rail", "city", "data"];
  let i = 0;
  const next = () => `https://picsum.photos/seed/${seeds[i++ % seeds.length]}/1008/620`;
  for (const item of edition.radar || []) item.image_url = next();
  if (edition.deep_dive) edition.deep_dive.image_url = next();
  for (const item of edition.signal || []) item.image_url = next();
  return edition;
}

{
  const ctx = briefContext("fr", "Veille Mobilité", withPreviewImages(sampleBriefEdition("fr", BRIEF_SECTIONS)));
  write("brief-fr-images", briefTemplate.renderEmail(ctx), briefTemplate.renderSlack(ctx));
}
{
  const ctx = briefContext("fr", "Veille Mobilité", sampleBriefEdition("fr", BRIEF_SECTIONS));
  write("brief-fr", briefTemplate.renderEmail(ctx), briefTemplate.renderSlack(ctx));
}
{
  const ctx = briefContext("en", "Mobility Watch", withPreviewImages(sampleBriefEdition("en", BRIEF_SECTIONS)));
  write("brief-en-images", briefTemplate.renderEmail(ctx), briefTemplate.renderSlack(ctx));
}
{
  const ctx = briefContext("en", "Mobility Watch", sampleBriefEdition("en", BRIEF_SECTIONS), false);
  write("brief-en-no-images", briefTemplate.renderEmail(ctx), briefTemplate.renderSlack(ctx));
}
{
  const ctx = briefContext("fr", "Veille Mobilité", sampleBriefEdition("fr", BRIEF_SECTIONS, { withFlows: false }));
  write("brief-fr-sans-flux", briefTemplate.renderEmail(ctx), briefTemplate.renderSlack(ctx));
}

// ── Classic, anglais : structure et rendu inchangés depuis avant les templates ──
{
  const design: Design = { template: "classic", accent: "#064E3B", title: null, sections: [], images: true };
  const edition: Edition = {
    subject: "Fed holds rates, OpenAI raises $6.6bn",
    intro: "A busy week between a record raise and monetary caution: here is what matters.",
    items: [
      {
        tag: "ai",
        title: "OpenAI closes a $6.6bn funding round",
        summary: "Valuation climbs to $157bn, led by Thrive Capital with notable participation from Microsoft.",
        takeaway: "For a fintech operator, this valuation resets expectations for future AI funding rounds.",
        url: "https://example.com/openai-raises-6-6bn",
        source: "TechCrunch",
      },
      {
        tag: "regulation",
        title: "The Fed holds rates, staying cautious",
        summary: "The committee cited inflation still too unstable to cut rates this quarter.",
        takeaway: "Financing conditions for fintech startups stay tight at least until the next meeting.",
        url: "https://example.com/fed-holds-rates-classic",
        source: "Reuters",
      },
    ],
    outro: "Have a good week, see you next Monday.",
  };
  const ctx: RenderContext = {
    edition,
    design,
    subscriptionName: "Fintech Watch",
    dateLabel: formatEditionDate(NOW, "en"),
    language: "en",
  };
  write("classic-en", classicTemplate.renderEmail(ctx), classicTemplate.renderSlack(ctx));
}

console.log("Terminé.");
