/**
 * Template brief : une lecture par profondeur. Le lecteur choisit combien de
 * temps il donne à l'édition : « En 1 minute » (une ligne illustrée par
 * sujet), « En 5 minutes » (une fiche par sujet au même gabarit, puis les
 * brèves et le chiffre), et « Qui paie quoi », la carte des flux d'argent de
 * la semaine quand les articles en décrivent.
 *
 * Générique : le titre vient de `design.title`, la couleur de
 * `design.accent`, les libellés de `briefLabelsFor` (fr/en). Comme pour les
 * autres templates, le modèle ne produit que du JSON ; tout le HTML est écrit
 * ici, en tables et styles en ligne, avec une palette sombre servie par
 * `prefers-color-scheme` et un empilement sous 480 px.
 */

import { accentTextOnDark, accentTextOnLight, mix } from "./color";
import { type BriefLabels, briefLabelsFor, labelsFor, normalizeLanguage, type Labels } from "./i18n";
import { parseMagnitude } from "./numbers";
import {
  NUMBER_RULES,
  RADAR_COUNT_RULE,
  EM_DASH,
  cleanTitle,
  commonSectionRules,
  deepSanitizeStrings,
  dropRepeatedSignals,
  esc,
  formatSpec,
  isHttpUrl,
  safeHref,
  safeImageSrc,
  sanitizeDeepDive,
  sanitizeItem,
  sanitizeNumber,
  sanitizePick,
  slackEscape,
  slackHref,
  str,
  strOpt,
} from "./shared";
import type {
  DeepDive,
  Edition,
  EditionItem,
  Flow,
  NumberHighlight,
  Pick as PickItem,
  RenderContext,
  SectionId,
  SlackPayload,
  SpecContext,
  Stage,
  Template,
} from "./types";

/** Les stades, du plus en amont au plus concret : l'ordre de l'échelle « Où on en est ». */
export const STAGES: Stage[] = ["announced", "prototype", "contract", "production"];

const MAX_FLOWS = 6;
const MAX_SUPPLIERS = 4;
const MAX_COMPARE = 4;
const MAX_SIDES = 3;

// ─────────────────────────────────────────────────────────────────────────
// Spec (prompt)
// ─────────────────────────────────────────────────────────────────────────

/** Sections actives : celles du design, moins deep_dive/pick sur Slack (comme l'editorial). */
function activeSections(ctx: SpecContext): SectionId[] {
  if (ctx.channel === "slack") {
    return ctx.design.sections.filter((s) => s !== "deep_dive" && s !== "pick");
  }
  return ctx.design.sections;
}

const STAGE_FIELDS =
  '      "oneliner": "UNE phrase reprise de cet item (resume ou takeaway), qui dit l\'essentiel en une ligne",\n' +
  '      "stage": "announced|prototype|contract|production",\n' +
  '      "stage_note": "quelques mots qui nuancent le stade, ex. orientation de depenses, sans contrat",\n';

function outputSpec(ctx: SpecContext): string {
  const active = activeSections(ctx);
  const has = (id: SectionId) => active.includes(id);

  let structure =
    "{\n" +
    '  "subject": "Objet de l\'email : 55 caracteres max, pas de date, la tension du meilleur sujet",\n' +
    '  "preheader": "90 caracteres max : annonce 2 AUTRES sujets de l\'edition, ne repete ni l\'objet ni l\'intro",\n' +
    '  "intro": "2 a 4 phrases, personnalisees pour le profil du destinataire : le mot de la semaine, affiche en fin d\'email",\n';

  if (has("radar")) {
    structure +=
      '  "radar": [\n' +
      "    {\n" +
      '      "tag": "categorie courte en minuscules",\n' +
      '      "title": "Titre editorialise",\n' +
      '      "summary": "2-3 phrases : le fait et son contexte. La premiere phrase, affichee en gras, se suffit a elle-meme",\n' +
      '      "takeaway": "1-2 phrases : ce que ca change POUR CE lecteur, vu son profil",\n' +
      STAGE_FIELDS +
      '      "url": "URL EXACTE copiee depuis les donnees",\n' +
      '      "source": "Nom de la source"\n' +
      "    }\n" +
      "  ],\n";
  }
  if (has("deep_dive")) {
    structure +=
      '  "deep_dive": {\n' +
      '    "tag": "categorie courte",\n' +
      '    "title": "Titre du sujet approfondi",\n' +
      '    "url": "URL EXACTE de l\'article principal",\n' +
      '    "source": "Nom de la source",\n' +
      STAGE_FIELDS.replace(/^ {2}/gm, "") +
      '    "parts": [{"heading": "Court intitule", "body": "Paragraphe"}],\n' +
      '    "sides": {"for": ["point court"], "against": ["point court"]},\n' +
      '    "takeaway": "1-2 phrases : ton arbitrage, ce que ca change pour ce lecteur",\n' +
      '    "in_short": "2-3 phrases de synthese finale"\n' +
      "  },\n";
  }
  if (has("signal")) {
    structure +=
      '  "signal": [\n' +
      "    {\n" +
      '      "tag": "categorie courte",\n' +
      '      "title": "Titre court",\n' +
      '      "summary": "1-2 phrases",\n' +
      STAGE_FIELDS +
      '      "url": "URL EXACTE",\n' +
      '      "source": "Nom de la source"\n' +
      "    }\n" +
      "  ],\n";
  }
  if (has("number")) {
    structure +=
      '  "number": {\n' +
      '    "value": "Nombre court, ex. 450 ou $53bn",\n' +
      '    "label": "Ce que ce nombre mesure",\n' +
      '    "context": "1-2 phrases",\n' +
      '    "url": "URL EXACTE de l\'article d\'ou vient ce nombre",\n' +
      '    "source": "Nom de la source"\n' +
      "  },\n";
  }
  if (has("flows")) {
    structure +=
      '  "flows": [\n' +
      "    {\n" +
      '      "buyer": "Qui paie ou commande",\n' +
      '      "buyer_role": "Precision courte sur l\'acheteur",\n' +
      '      "nature": "Ce qui est achete ou finance, en quelques mots",\n' +
      '      "amount": "Montant copie tel quel de l\'article, ou cle absente",\n' +
      '      "stage": "announced|prototype|contract|production",\n' +
      '      "suppliers": [{"name": "Fournisseur ou beneficiaire", "role": "son role en quelques mots"}],\n' +
      '      "compare": [{"label": "Repere", "value": "Montant"}],\n' +
      '      "url": "URL EXACTE de l\'article qui decrit ce flux",\n' +
      '      "source": "Nom de la source"\n' +
      "    }\n" +
      "  ],\n";
  }
  if (has("pick")) {
    structure +=
      '  "pick": {\n' +
      '    "title": "Titre de la lecture, du rapport ou de l\'outil",\n' +
      '    "kind": "article|rapport|outil|podcast|thread",\n' +
      '    "why": "1-2 phrases : pourquoi ca merite le temps du lecteur",\n' +
      '    "url": "URL EXACTE",\n' +
      '    "source": "Nom de la source"\n' +
      "  },\n";
  }
  structure += '  "outro": "1 phrase de cloture, ou chaine vide"\n}';

  const rules: string[] = commonSectionRules(active, ctx.language);
  if (has("radar")) rules.push(RADAR_COUNT_RULE);
  // Trois brèves seulement : chacune ajoute une ligne à l'étage « En 1 minute », qui doit rester court.
  if (has("signal")) rules.push("signal contient EXACTEMENT 3 items courts.");
  if (has("radar") || has("signal") || has("deep_dive")) {
    rules.push(
      "oneliner est UNE seule phrase de 25 mots au maximum, reprise du resume de l'item ou de sa premiere partie, jamais une phrase nouvelle : c'est la ligne de l'etage « En 1 minute ». Elle dit le fait, pas l'analyse : ne reprends jamais le takeaway ni un pari (« Mon pari », « Je pense que »)."
    );
    rules.push(
      "stage vaut exactement announced (annonce, intention, enveloppe non attribuee), prototype (prototype ou experimentation financee), contract (contrat ou accord-cadre signe) ou production (production ou deploiement en serie). En cas de doute, choisis le stade le moins avance. stage_note nuance ce stade en quelques mots."
    );
  }
  if (has("deep_dive")) {
    rules.push(
      "deep_dive.parts contient 2 ou 3 parties avec un intitule court chacune, pour un total de 150 a 250 mots. La premiere partie pose le fait, sa premiere phrase est affichee en gras."
    );
    rules.push(
      "deep_dive.sides est facultatif : 2 a 3 points courts pour (for) et 2 a 3 contre (against), seulement si le sujet se prete a un vrai debat, sinon omets la cle. Quand sides est rempli, l'email affiche la premiere partie, les deux colonnes et takeaway : mets ton arbitrage dans takeaway."
    );
  }
  if (has("number")) rules.push(...NUMBER_RULES);
  if (has("flows")) {
    rules.push(
      "flows recense TOUTES les relations acheteur vers fournisseur decrites dans les articles de l'edition (radar, deep_dive, signal, number) : contrat, accord-cadre, commande, prototype finance, enveloppe publique, levee de fonds aupres d'investisseurs. Vise 3 a 6 flux quand l'edition en contient autant ; tableau vide [] seulement si aucun article ne decrit qui paie qui. Le stade dit ou en est l'argent (une enveloppe non attribuee reste announced). N'invente jamais un acheteur, un fournisseur ni un montant."
    );
    rules.push(
      "flows[].nature tient en 2 a 6 mots (ex. « prototypes logiciels », « tenues et plaques »), sans parenthese explicative. flows[].amount est copie tel quel de l'article quand il y figure, sinon omets la cle. flows[].url est l'URL EXACTE de l'article qui decrit le flux. flows[].suppliers contient 1 a 4 entrees ; si l'article ne nomme aucun fournisseur, une seule entree qui le dit (ex. « fournisseurs non cites »)."
    );
    rules.push(
      "flows[].compare est facultatif : 1 a 3 reperes chiffres, seulement s'ils aident a saisir l'ordre de grandeur (le premier est le flux lui-meme). N'ecris jamais amount_verified ni verified : le code les calcule en relisant les articles."
    );
  }

  return formatSpec(structure, rules);
}

/**
 * Longueur de sortie ATTENDUE par section, en tokens : la base de l'editorial,
 * plus les champs propres au brief (oneliner, stade) sur chaque item, un deep
 * dive plus court mais flanqué de ses deux colonnes, et la carte des flux.
 */
const EXPECTED_BASE = 900;
const EXPECTED_PER_SECTION: Record<SectionId, number> = {
  radar: 1700,
  deep_dive: 1300,
  signal: 1200,
  number: 250,
  pick: 300,
  flows: 1000,
};
const CEILING_MARGIN = 1.8;
const MIN_TOKENS = 4000;
const MAX_TOKENS = 12000;

/** Longueur de sortie attendue du brief pour un jeu de sections (utilisée par `pricing.ts`). */
export function expectedOutputTokensForBriefSections(sections: SectionId[]): number {
  return sections.reduce((sum, s) => sum + EXPECTED_PER_SECTION[s], EXPECTED_BASE);
}

function maxOutputTokens(ctx: SpecContext): number {
  const expected = expectedOutputTokensForBriefSections(activeSections(ctx));
  return Math.min(MAX_TOKENS, Math.max(MIN_TOKENS, Math.round(expected * CEILING_MARGIN)));
}

// ─────────────────────────────────────────────────────────────────────────
// Validation
// ─────────────────────────────────────────────────────────────────────────

// Demi-cadratin (U+2013), construit par code point comme le cadratin.
const EN_DASH = String.fromCharCode(0x2013);
const SPACED_EN_DASH = new RegExp("\\s+" + EN_DASH + "\\s+", "g");
const ANY_EN_DASH = new RegExp(EN_DASH, "g");
const ANY_EM_DASH = new RegExp(EM_DASH, "g");

/** Retire les demi-cadratins (U+2013) : entouré d'espaces, il devient une virgule ; collé (une plage d'années), un trait d'union. */
function stripEnDash(value: string): string {
  return value.replace(SPACED_EN_DASH, ", ").replace(ANY_EN_DASH, "-");
}

function deepStripEnDash(value: unknown): unknown {
  if (typeof value === "string") return stripEnDash(value);
  if (Array.isArray(value)) return value.map(deepStripEnDash);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = deepStripEnDash(v);
    return out;
  }
  return value;
}

function isStage(value: unknown): value is Stage {
  return typeof value === "string" && (STAGES as string[]).includes(value);
}

/** Petits mots suivis d'un point qui ne terminent pas une phrase. */
const ABBREVIATIONS = new Set(["m", "mm", "mme", "mlle", "dr", "st", "mr", "mrs", "ms", "vs", "cf", "ex", "p", "no", "inc", "jr", "sr"]);

/**
 * Coupe un texte après sa première phrase. Une fin de phrase est une
 * ponctuation forte suivie d'un espace puis d'une majuscule, d'un chiffre ou
 * d'un guillemet ; une initiale (« U.S. ») ou une abréviation courante ne
 * coupe pas.
 */
export function splitFirstSentence(text: string): [string, string] {
  const s = String(text ?? "").trim();
  const re = /([.!?…])(\s+)(?=[A-ZÀ-ÖØ-Þ0-9«"“(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const before = s.slice(0, m.index);
    const word = (before.match(/([A-Za-zÀ-ÖØ-öø-ÿ]+)$/) || [""])[0];
    if (m[1] === "." && (/^[A-Z]$/.test(word) || ABBREVIATIONS.has(word.toLowerCase()))) continue;
    return [s.slice(0, m.index + 1), s.slice(m.index + m[0].length)];
  }
  return [s, ""];
}

/** Ajoute oneliner, stage et stage_note à un item déjà sanitisé (repli du oneliner : première phrase du résumé). */
function withBriefFields<T extends EditionItem>(item: T, raw: Record<string, unknown>, fallbackText?: string): T {
  const oneliner = strOpt(raw, "oneliner") || (fallbackText ? splitFirstSentence(fallbackText)[0] : "");
  if (oneliner) item.oneliner = oneliner;
  if (isStage(raw.stage)) item.stage = raw.stage;
  const note = strOpt(raw, "stage_note");
  if (note) item.stage_note = note;
  return item;
}

function sanitizeBriefItem(raw: unknown): EditionItem | null {
  const base = sanitizeItem(raw);
  if (!base) return null;
  return withBriefFields(base, raw as Record<string, unknown>, base.summary);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.length > 0).slice(0, MAX_SIDES);
}

function sanitizeBriefDeepDive(raw: unknown): DeepDive {
  const deepDive = sanitizeDeepDive(raw);
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const takeaway = strOpt(o, "takeaway");
  if (takeaway) deepDive.takeaway = takeaway;
  withBriefFields(deepDive, o, deepDive.parts[0]?.body);
  const sides = o.sides && typeof o.sides === "object" ? (o.sides as Record<string, unknown>) : null;
  if (sides) {
    const pro = stringList(sides.for);
    const con = stringList(sides.against);
    if (pro.length > 0 && con.length > 0) deepDive.sides = { for: pro, against: con };
  }
  return deepDive;
}

/**
 * Un flux mal formé est écarté, jamais une erreur : une édition ne doit pas
 * échouer parce qu'une carte facultative est incomplète.
 */
export function sanitizeFlow(raw: unknown): Flow | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const buyer = strOpt(o, "buyer");
  const nature = strOpt(o, "nature");
  const url = str(o, "url");
  if (!buyer || !nature || !isStage(o.stage) || !isHttpUrl(url)) return null;

  const suppliers = (Array.isArray(o.suppliers) ? o.suppliers : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({ name: str(p, "name"), role: strOpt(p, "role") }))
    .filter((p) => p.name)
    .slice(0, MAX_SUPPLIERS)
    .map((p) => (p.role ? p : { name: p.name }));
  if (suppliers.length === 0) return null;

  const flow: Flow = { buyer, nature, stage: o.stage, suppliers, url };
  const buyerRole = strOpt(o, "buyer_role");
  if (buyerRole) flow.buyer_role = buyerRole;
  const amount = strOpt(o, "amount");
  if (amount) flow.amount = amount;
  if (typeof o.amount_verified === "boolean") flow.amount_verified = o.amount_verified;
  const source = strOpt(o, "source");
  if (source) flow.source = source;

  const compare = (Array.isArray(o.compare) ? o.compare : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => {
      const entry: { label: string; value: string; verified?: boolean } = { label: str(c, "label"), value: str(c, "value") };
      if (typeof c.verified === "boolean") entry.verified = c.verified;
      return entry;
    })
    .filter((c) => c.label && c.value)
    .slice(0, MAX_COMPARE);
  if (compare.length > 0) flow.compare = compare;

  return flow;
}

function validate(parsed: unknown, ctx: SpecContext): Edition {
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Réponse du modèle invalide : JSON racine attendu.");
  }
  const active = activeSections(ctx);
  const obj = parsed as Record<string, unknown>;

  // `flows` peut manquer ou être vide : une semaine sans flux d'argent est normale.
  const requiredKeys: string[] = ["subject", "intro", ...active.filter((s) => s !== "flows")];
  const missing = requiredKeys.filter((k) => obj[k] === undefined || obj[k] === null || obj[k] === "");
  if (missing.length > 0) {
    throw new Error("Sections manquantes dans le JSON : " + missing.join(", "));
  }

  const clean = deepStripEnDash(deepSanitizeStrings(obj)) as Record<string, unknown>;

  const edition: Edition = {
    subject: str(clean, "subject"),
    intro: str(clean, "intro"),
  };
  const preheader = strOpt(clean, "preheader");
  if (preheader) edition.preheader = preheader;

  if (active.includes("radar")) {
    const items = (Array.isArray(clean.radar) ? clean.radar : [])
      .map(sanitizeBriefItem)
      .filter((it): it is EditionItem => it !== null && isHttpUrl(it.url))
      .slice(0, 3);
    if (items.length === 0) throw new Error("radar : aucun item avec une URL http(s) valide.");
    edition.radar = items;
  }

  if (active.includes("signal")) {
    const items = (Array.isArray(clean.signal) ? clean.signal : [])
      .map(sanitizeBriefItem)
      .filter((it): it is EditionItem => it !== null && isHttpUrl(it.url))
      .slice(0, 5);
    if (items.length === 0) throw new Error("signal : aucun item avec une URL http(s) valide.");
    edition.signal = items;
  }

  if (active.includes("deep_dive")) edition.deep_dive = sanitizeBriefDeepDive(clean.deep_dive);
  if (active.includes("number")) edition.number = sanitizeNumber(clean.number);
  if (active.includes("pick")) edition.pick = sanitizePick(clean.pick);
  if (active.includes("flows")) {
    edition.flows = (Array.isArray(clean.flows) ? clean.flows : [])
      .map(sanitizeFlow)
      .filter((f): f is Flow => f !== null)
      .slice(0, MAX_FLOWS);
  }

  dropRepeatedSignals(edition);

  const outro = strOpt(clean, "outro");
  if (outro) edition.outro = outro;

  return edition;
}

// ─────────────────────────────────────────────────────────────────────────
// Palette (clair et sombre, reprise de la maquette validée)
// ─────────────────────────────────────────────────────────────────────────

type Palette = {
  client: string;
  page: string;
  ink: string;
  body: string;
  muted: string;
  line: string;
  rule: string;
  box: string;
  empty: string;
  bar: string;
  bar2: string;
  cardline: string;
  accent: string;
  atint: string;
  bullbg: string;
  bullline: string;
  atext: string;
  atextbox: string;
  atextbull: string;
  money: string;
};

/** Vert-bleu fixe de l'argent, distinct de n'importe quel accent, contrôlé en contraste sur chaque fond. */
const MONEY_LIGHT = "#0A6B6B";
const MONEY_DARK = "#55C2BA";

export function lightPalette(accent: string): Palette {
  const page = "#FFFFFF";
  const box = "#F3F4F5";
  const bullbg = mix(accent, page, 0.92);
  return {
    client: "#E9EAEC",
    page,
    ink: "#0D0E10",
    body: "#26282C",
    muted: "#5C6068",
    line: "#DADCE0",
    rule: "#0D0E10",
    box,
    empty: "#E3E5E8",
    bar: "#3A3D42",
    bar2: "#9EA3AA",
    cardline: "#CDD0D4",
    accent: accent.toUpperCase(),
    atint: mix(accent, page, 0.6),
    bullbg,
    bullline: mix(accent, page, 0.72),
    atext: accentTextOnLight(accent, page),
    atextbox: accentTextOnLight(accent, box),
    atextbull: accentTextOnLight(accent, bullbg),
    money: accentTextOnLight(MONEY_LIGHT, box),
  };
}

export function darkPalette(accent: string): Palette {
  const page = "#141516";
  const box = "#1D1E20";
  const accentDark = mix(accent, "#FFFFFF", 0.22);
  const bullbg = mix(accentDark, page, 0.86);
  return {
    client: "#000000",
    page,
    ink: "#EDEEE8",
    body: "#D1D3CE",
    muted: "#9DA1A6",
    line: "#2F3134",
    rule: "#C9CBC5",
    box,
    empty: "#2C2E31",
    bar: "#B9BBB6",
    bar2: "#5D6166",
    cardline: "#3A3C40",
    accent: accentDark,
    atint: mix(accentDark, page, 0.55),
    bullbg,
    bullline: mix(accentDark, page, 0.7),
    atext: accentTextOnDark(accentDark, page),
    atextbox: accentTextOnDark(accentDark, box),
    atextbull: accentTextOnDark(accentDark, bullbg),
    money: accentTextOnDark(MONEY_DARK, box),
  };
}

/**
 * Feuille de style : surcharge sombre par classes, puis empilement mobile.
 * Les clients qui l'ignorent (Gmail web pour le sombre, certaines apps pour
 * le mobile) gardent le rendu clair 600 px, lisible tel quel.
 */
function styleSheet(d: Palette, l: Palette): string {
  const dark = [
    `.nb-client{background:${d.client} !important}`,
    `.nb-page{background:${d.page} !important}`,
    `.nb-ink{color:${d.ink} !important}`,
    `.nb-body{color:${d.body} !important}`,
    `.nb-muted{color:${d.muted} !important}`,
    `.nb-atext{color:${d.atext} !important}`,
    `.nb-atextbox{color:${d.atextbox} !important}`,
    `.nb-atextbull{color:${d.atextbull} !important}`,
    `.nb-money{color:${d.money} !important}`,
    `.nb-box{background:${d.box} !important}`,
    `.nb-empty{background:${d.empty} !important}`,
    `.nb-accent-bg{background:${d.accent} !important}`,
    `.nb-atint-bg{background:${d.atint} !important}`,
    `.nb-bull-bg{background:${d.bullbg} !important}`,
    `.nb-bar-bg{background:${d.bar} !important}`,
    `.nb-bar2-bg{background:${d.bar2} !important}`,
    `.nb-money-bg{background:${d.money} !important}`,
    `.nb-bt-ink{border-top-color:${d.ink} !important}`,
    `.nb-bt-rule{border-top-color:${d.rule} !important}`,
    `.nb-bt-line{border-top-color:${d.line} !important}`,
    `.nb-bt-accent{border-top-color:${d.accent} !important}`,
    `.nb-bt-bullline{border-top-color:${d.bullline} !important}`,
    `.nb-bb-ink{border-bottom-color:${d.ink} !important}`,
    `.nb-bb-rule{border-bottom-color:${d.rule} !important}`,
    `.nb-bb-line{border-bottom-color:${d.line} !important}`,
    `.nb-br-page{border-right-color:${d.page} !important}`,
    `.nb-bl-page{border-left-color:${d.page} !important}`,
    `.nb-bl-money{border-left-color:${d.money} !important}`,
    `.nb-border-line{border-color:${d.line} !important}`,
    `.nb-border-card{border-color:${d.cardline} !important}`,
    `.nb-ul-accent{text-decoration-color:${d.accent} !important}`,
  ].join("");
  const phone = [
    ".nb-px{padding-left:20px !important;padding-right:20px !important}",
    ".nb-mast{font-size:44px !important}",
    ".nb-dek{font-size:23px !important}",
    ".nb-stage{font-size:32px !important}",
    ".nb-h3{font-size:23px !important}",
    ".nb-t1{font-size:17px !important}",
    ".nb-quote{font-size:18px !important}",
    ".nb-bodytxt{font-size:15px !important}",
    ".nb-bignum{font-size:92px !important}",
    ".nb-numcell{width:24px !important;font-size:22px !important}",
    ".nb-thumbcell{width:84px !important;padding-right:12px !important}",
    ".nb-thumb{width:84px !important;height:63px !important}",
    ".nb-stack{display:block !important;width:100% !important;box-sizing:border-box !important}",
    ".nb-side2{border-left:0 !important;margin-top:6px !important}",
    ".nb-desk{display:none !important}",
    ".nb-phone{display:table-row !important}",
    ".nb-fbuy{padding:12px 0 2px 0 !important;border-bottom:0 !important}",
    ".nb-fmid{padding:4px 0 6px 0 !important;text-align:left !important;border-bottom:0 !important}",
    ".nb-fmid p{display:inline-block !important;margin:0 8px 0 0 !important}",
    `.nb-fsup{padding:6px 0 10px 12px !important;border-left:3px solid ${l.money} !important}`,
    ".nb-arr-r{display:none !important}",
    ".nb-arr-d{display:inline !important}",
    ".nb-bars{padding:4px 0 14px 15px !important}",
  ].join("");
  return (
    ":root{color-scheme:light dark;supported-color-schemes:light dark}" +
    "a[x-apple-data-detectors]{color:inherit !important;text-decoration:none !important}" +
    `@media (prefers-color-scheme: dark){${dark}}` +
    `@media (max-width: 480px){${phone}}` +
    // Mobile ET sombre : le filet vert-bleu des fournisseurs passe à la teinte sombre.
    `@media (prefers-color-scheme: dark) and (max-width: 480px){.nb-fsup{border-left-color:${d.money} !important}}`
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Rendu email : briques
// ─────────────────────────────────────────────────────────────────────────

const WIDTH = 600;
const PAD = 48;
const CONTENT_WIDTH = WIDTH - PAD * 2; // 504

const FONT_SERIF = "'Newsreader',Georgia,'Times New Roman',serif";
const FONT_SANS = "'Public Sans',Arial,Helvetica,sans-serif";
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=Public+Sans:ital,wght@0,400;0,600;1,400&display=swap";

/** Texte de contenu : échappé, et jamais de tiret cadratin ni demi-cadratin dans le HTML. */
function t(s: unknown): string {
  return esc(typography(String(s ?? "").replace(ANY_EM_DASH, ",").replace(ANY_EN_DASH, "-")));
}

const NBSP = "\u00A0";

/**
 * Espaces insécables de la typographie française, sans effet sur un texte
 * anglais : avant « : ; ! ? » et « € % », après « « », dans les milliers
 * (« 3 500 »). Évite qu'un deux-points ou un symbole parte seul à la ligne.
 */
function typography(s: string): string {
  return s
    .replace(/ ([:;!?»€%])/g, NBSP + "$1")
    .replace(/« /g, "«" + NBSP)
    .replace(/(\d) (?=\d{3}(?!\d))/g, "$1" + NBSP);
}

/**
 * Texte courant : comme `t`, et les parenthèses explicatives (le glossaire
 * en ligne des éditions) passent en italique maigre, comme dans la maquette.
 * Dans un texte déjà en italique (`inItalic`), elles repassent en romain.
 */
function rich(s: unknown, inItalic = false): string {
  const style = inItalic ? "font-style:normal;" : "font-style:italic;font-weight:400;";
  return t(s).replace(/\(([^()]{1,240})\)/g, `<span style="${style}">($1)</span>`);
}

const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

type Ctx = {
  p: Palette;
  bl: BriefLabels;
  labels: Labels;
  showImages: boolean;
};

/** Ligne du tableau principal, avec la marge latérale (réduite sur mobile). */
function row(inner: string, top: number, bottom = 0): string {
  return `<tr><td class="nb-px" style="padding:${top}px ${PAD}px ${bottom}px ${PAD}px;">${inner}</td></tr>`;
}

/** Sur-titre en petites capitales, avec un complément discret facultatif. */
function eyebrow(
  c: Ctx,
  main: string,
  extra?: string,
  opts: { size?: number; color?: "atext" | "muted" | "ink" | "atextbox"; margin?: string; tracking?: string } = {}
): string {
  const color = opts.color ?? "atext";
  const value = color === "muted" ? c.p.muted : color === "ink" ? c.p.ink : color === "atextbox" ? c.p.atextbox : c.p.atext;
  return (
    `<p class="nb-${color}" style="margin:${opts.margin ?? "0"};font-family:${FONT_SANS};font-size:${opts.size ?? 11}px;line-height:1.4;font-weight:600;letter-spacing:${
      opts.tracking ?? "0.16em"
    };text-transform:uppercase;color:${value};">` +
    t(main) +
    (extra ? ` <span class="nb-muted" style="color:${c.p.muted};">· ${t(extra)}</span>` : "") +
    "</p>"
  );
}

/** Intertitre d'une fiche, précédé d'un carré de la couleur d'accent. */
function blockLabel(c: Ctx, label: string, extra?: string, margin = "16px 0 4px 0"): string {
  return (
    `<p class="nb-ink" style="margin:${margin};font-family:${FONT_SANS};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:${c.p.ink};">` +
    `<span class="nb-atext" style="color:${c.p.atext};">&#9632;</span> ${t(label)}` +
    (extra ? ` <span class="nb-muted" style="color:${c.p.muted};">· ${t(extra)}</span>` : "") +
    "</p>"
  );
}

function para(c: Ctx, text: string, opts: { size?: number; color?: "body" | "ink" | "muted"; bold?: boolean; margin?: string; cls?: string } = {}): string {
  const color = opts.color ?? "body";
  const value = color === "ink" ? c.p.ink : color === "muted" ? c.p.muted : c.p.body;
  return (
    `<p class="nb-${color}${opts.cls ? " " + opts.cls : ""}" style="margin:${opts.margin ?? "0"};font-family:${FONT_SANS};font-size:${opts.size ?? 16}px;line-height:1.5;` +
    `${opts.bold ? "font-weight:600;" : ""}color:${value};">${rich(text)}</p>`
  );
}

function quote(c: Ctx, text: string): string {
  return `<p class="nb-ink nb-quote" style="margin:0;font-family:${FONT_SERIF};font-size:20px;line-height:1.32;font-style:italic;color:${c.p.ink};">${rich(text, true)}</p>`;
}

function readLink(c: Ctx, url: string | undefined, source: string | undefined, label?: string): string {
  if (!isHttpUrl(url)) return "";
  return (
    `<p class="nb-muted" style="margin:12px 0 0 0;font-family:${FONT_SANS};font-size:13px;line-height:1.5;color:${c.p.muted};">` +
    `<a class="nb-ink nb-ul-accent" href="${safeHref(url)}" style="color:${c.p.ink};font-weight:600;text-decoration:underline;text-decoration-color:${c.p.accent};">${t(
      label ?? c.labels.readArticle
    )}</a>` +
    (source ? ` · ${t(source)}` : "") +
    "</p>"
  );
}

/** En-tête d'étage : filet épais, « Étage i sur n », titre, jauge de 3 carrés, sous-titre. */
function floorHeader(c: Ctx, id: string, index: number, total: number, title: string, sub: string, extra?: string): string {
  const squares = Array.from({ length: total }, (_, i) => {
    const on = i < index;
    const last = i === total - 1;
    return (
      `<td class="${on ? "nb-accent-bg" : "nb-empty"}${last ? "" : " nb-br-page"}" width="12" height="12" style="width:12px;height:12px;` +
      `background:${on ? c.p.accent : c.p.empty};${last ? "" : `border-right:4px solid ${c.p.page};`}font-size:1px;line-height:1px;">&nbsp;</td>`
    );
  }).join("");
  return (
    `<tr><td id="${id}" class="nb-px" style="padding:44px ${PAD}px 0 ${PAD}px;">` +
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr><td class="nb-bt-ink" style="border-top:3px solid ${c.p.ink};padding:12px 0 0 0;">` +
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>` +
    `<td style="vertical-align:bottom;">` +
    eyebrow(c, c.bl.floorOf(index, total), extra, { margin: "0 0 4px 0" }) +
    `<p class="nb-ink nb-stage" style="margin:0;font-family:${FONT_SERIF};font-size:38px;line-height:1.05;font-weight:500;letter-spacing:-0.02em;color:${c.p.ink};">${t(title)}</p>` +
    `</td>` +
    `<td align="right" style="vertical-align:bottom;text-align:right;width:${total * 16}px;padding:0 0 6px 0;">` +
    `<table ${TABLE} align="right" style="border-collapse:collapse;"><tr>${squares}</tr></table></td>` +
    `</tr></table>` +
    (sub ? para(c, sub, { size: 15, color: "muted", margin: "6px 0 0 0" }) : "") +
    `</td></tr></table></td></tr>`
  );
}

/** Échelle à 4 cases : celles avant le stade en teinte, la case atteinte en accent, la suite vide. */
function stageLadder(c: Ctx, stage: Stage | undefined, note: string | undefined, margin = "16px 0 8px 0"): string {
  if (!stage && !note) return "";
  let html = blockLabel(c, c.bl.whereItStands, undefined, margin);
  if (stage) {
    const reached = STAGES.indexOf(stage);
    const cells = STAGES.map((s, i) => {
      const cls = i < reached ? "nb-atint-bg" : i === reached ? "nb-accent-bg" : "nb-empty";
      const bg = i < reached ? c.p.atint : i === reached ? c.p.accent : c.p.empty;
      const last = i === STAGES.length - 1;
      return (
        `<td class="${cls}${last ? "" : " nb-br-page"}" width="25%" height="10" style="width:25%;height:10px;background:${bg};` +
        `${last ? "" : `border-right:3px solid ${c.p.page};`}font-size:1px;line-height:1px;">&nbsp;</td>`
      );
    }).join("");
    const names = STAGES.map((s, i) => {
      const on = i === reached;
      return (
        `<td class="${on ? "nb-atext" : "nb-muted"}" style="padding:5px 0 0 0;font-family:${FONT_SANS};font-size:10.5px;line-height:1.3;font-weight:600;` +
        `letter-spacing:0.06em;text-transform:uppercase;color:${on ? c.p.atext : c.p.muted};">${t(c.bl.stages[s])}</td>`
      );
    }).join("");
    html += `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;table-layout:fixed;"><tr>${cells}</tr><tr>${names}</tr></table>`;
  }
  if (note) html += para(c, note, { size: 15, margin: stage ? "8px 0 0 0" : "0" });
  return html;
}

function fullImage(c: Ctx, url: string | null | undefined, alt: string, source?: string): string {
  if (!c.showImages) return "";
  const src = safeImageSrc(url);
  if (!src) return "";
  return (
    `<img src="${src}" alt="${t(alt)}" width="${CONTENT_WIDTH}" style="display:block;width:100%;max-width:${CONTENT_WIDTH}px;height:auto;border:0;" />` +
    (source
      ? `<p class="nb-muted" style="margin:6px 0 0 0;font-family:${FONT_SANS};font-size:11px;line-height:1.3;color:${c.p.muted};">${t(c.bl.photo)} · ${t(source)}</p>`
      : "")
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Étage 1 : En 1 minute
// ─────────────────────────────────────────────────────────────────────────

/** Minuscule initiale après deux-points, sauf sigle ou nom propre en capitales (« PIB », « ETF »). */
function lowerFirst(s: string): string {
  const [a, b] = [s.charAt(0), s.charAt(1)];
  const upperThenLower = a !== a.toLowerCase() && b !== b.toUpperCase();
  return upperThenLower ? a.toLowerCase() + s.slice(1) : s;
}

type Line = { tag?: string; stage?: Stage; title: string; oneliner?: string; url?: string; image?: string | null };

function oneMinuteLines(edition: Edition, has: (s: SectionId) => boolean, bl: BriefLabels): Line[] {
  const lines: Line[] = [];
  const fromItem = (it: EditionItem, fallback?: string): Line => ({
    tag: it.tag,
    stage: it.stage,
    title: it.title,
    oneliner: it.oneliner || (fallback ? splitFirstSentence(fallback)[0] : undefined),
    url: it.url,
    image: it.image_url,
  });
  if (has("deep_dive") && edition.deep_dive) lines.push(fromItem(edition.deep_dive, edition.deep_dive.parts[0]?.body));
  if (has("radar")) for (const it of edition.radar ?? []) lines.push(fromItem(it, it.summary));
  if (has("number") && edition.number) {
    const n = edition.number;
    lines.push({
      tag: bl.numberTag,
      title: n.label ? `${n.value}${bl.colon}${lowerFirst(n.label)}` : n.value,
      oneliner: n.context ? splitFirstSentence(n.context)[0] : undefined,
      url: n.url,
    });
  }
  if (has("signal")) for (const it of edition.signal ?? []) lines.push(fromItem(it, it.summary));
  return lines;
}

function renderOneMinute(c: Ctx, lines: Line[], index: number, total: number): string {
  // Vignettes : grande taille si au moins une ligne a une image, sinon de
  // simples pastilles numérotées, plus compactes.
  const anyImage = c.showImages && lines.some((l) => !!safeImageSrc(l.image));
  let html = floorHeader(c, "etage-1", index, total, c.bl.floor1Title, c.bl.floor1Sub);
  lines.forEach((line, i) => {
    const n = i + 1;
    const src = c.showImages ? safeImageSrc(line.image) : null;
    let visual: string;
    if (src) {
      visual =
        `<td class="nb-numcell nb-atext" width="34" style="width:34px;vertical-align:top;padding:0;font-family:${FONT_SERIF};font-size:28px;line-height:1;font-weight:500;color:${c.p.atext};">${n}</td>` +
        `<td class="nb-thumbcell" width="120" style="width:120px;vertical-align:top;padding:2px 16px 0 0;">` +
        `<img class="nb-thumb" src="${src}" alt="${t(line.title)}" width="120" height="90" style="display:block;width:120px;height:90px;object-fit:cover;border:0;" /></td>`;
    } else {
      const w = anyImage ? 154 : 56;
      const h = anyImage ? 90 : 56;
      visual =
        `<td class="${anyImage ? "nb-thumbcell " : ""}" width="${w}" style="width:${w}px;vertical-align:top;padding:2px 16px 0 0;">` +
        `<table ${TABLE} width="${w}" style="width:${w}px;border-collapse:collapse;"><tr>` +
        `<td class="nb-bull-bg nb-atextbull${anyImage ? " nb-thumb" : ""}" width="${w}" height="${h}" align="center" valign="middle" style="width:${w}px;height:${h}px;background:${c.p.bullbg};` +
        `text-align:center;vertical-align:middle;font-family:${FONT_SERIF};font-size:${anyImage ? 34 : 26}px;line-height:1;font-weight:500;color:${c.p.atextbull};">${n}</td>` +
        `</tr></table></td>`;
    }
    const metaMain = line.tag || (line.stage ? c.bl.stages[line.stage] : "");
    const metaExtra = line.tag && line.stage ? c.bl.stages[line.stage] : undefined;
    const meta = metaMain ? eyebrow(c, metaMain, metaExtra, { margin: "0 0 3px 0", tracking: "0.12em" }) : "";
    const title = isHttpUrl(line.url)
      ? `<a class="nb-ink" href="${safeHref(line.url)}" style="color:${c.p.ink};text-decoration:none;">${t(line.title)}</a>`
      : t(line.title);
    const text =
      meta +
      `<p class="nb-ink nb-t1" style="margin:0 0 4px 0;font-family:${FONT_SERIF};font-size:20px;line-height:1.18;font-weight:500;color:${c.p.ink};">${title}</p>` +
      (line.oneliner ? para(c, line.oneliner, { size: 15 }) : "");
    const inner =
      `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>${visual}<td style="vertical-align:top;">${text}</td></tr></table>`;
    if (i === 0) {
      html += row(inner, 20);
    } else {
      html += row(
        `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr><td class="nb-bt-line" style="border-top:1px solid ${c.p.line};padding:14px 0 0 0;">${inner}</td></tr></table>`,
        14
      );
    }
  });
  html += row(
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>` +
      `<td class="nb-bt-ink nb-bb-ink nb-ink" align="center" style="border-top:1px solid ${c.p.ink};border-bottom:1px solid ${c.p.ink};padding:10px 0;text-align:center;` +
      `font-family:${FONT_SANS};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:${c.p.ink};">` +
      `${t(c.bl.floor1End)} <span class="nb-muted" style="color:${c.p.muted};">· ${t(c.bl.floor1EndMore)}</span></td></tr></table>`,
    14
  );
  return html;
}

// ─────────────────────────────────────────────────────────────────────────
// Étage 2 : En 5 minutes
// ─────────────────────────────────────────────────────────────────────────

/** Ouvre une fiche : la première colle à l'en-tête d'étage, les suivantes sont séparées par un filet. */
function ficheWrap(c: Ctx, inner: string, first: boolean): string {
  if (first) return row(inner, 26);
  return row(
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr><td class="nb-bt-line" style="border-top:1px solid ${c.p.line};padding:30px 0 0 0;">${inner}</td></tr></table>`,
    30
  );
}

function ficheTitle(c: Ctx, title: string, url: string): string {
  const inner = isHttpUrl(url)
    ? `<a class="nb-ink" href="${safeHref(url)}" style="color:${c.p.ink};text-decoration:none;">${t(title)}</a>`
    : t(title);
  return `<p class="nb-ink nb-h3" style="margin:0 0 12px 0;font-family:${FONT_SERIF};font-size:27px;line-height:1.14;font-weight:500;letter-spacing:-0.01em;color:${c.p.ink};">${inner}</p>`;
}

/** Première phrase en gras, puis le reste sous « Ce qui se passe ». */
function leadAndRest(c: Ctx, text: string | undefined): string {
  if (!text) return "";
  const [lead, rest] = splitFirstSentence(text);
  return (
    para(c, lead, { color: "ink", bold: true, cls: "nb-bodytxt" }) +
    (rest ? blockLabel(c, c.bl.whatHappens) + para(c, rest, { cls: "nb-bodytxt" }) : "")
  );
}

function renderRadarFiche(c: Ctx, item: EditionItem, n: number, first: boolean): string {
  const imageBlock = fullImage(c, item.image_url, item.title, item.source);
  const inner =
    imageBlock +
    eyebrow(c, `${c.bl.card} ${n}`, item.tag, { margin: imageBlock ? "16px 0 6px 0" : "0 0 6px 0" }) +
    ficheTitle(c, item.title, item.url) +
    leadAndRest(c, item.summary) +
    (item.takeaway ? blockLabel(c, c.bl.whyItMatters) + quote(c, item.takeaway) : "") +
    stageLadder(c, item.stage, item.stage_note) +
    readLink(c, item.url, item.source);
  return ficheWrap(c, inner, first);
}

function sidesTable(c: Ctx, sides: { for: string[]; against: string[] }): string {
  const column = (label: string, points: string[], pro: boolean): string => {
    const bg = pro ? c.p.bullbg : c.p.box;
    const lineColor = pro ? c.p.bullline : c.p.line;
    const items = points
      .map(
        (pt) =>
          `<p class="nb-ink ${pro ? "nb-bt-bullline" : "nb-bt-line"}" style="margin:0;padding:9px 0;border-top:1px solid ${lineColor};font-family:${FONT_SANS};font-size:15px;line-height:1.42;color:${c.p.ink};">${t(
            pt
          )}</p>`
      )
      .join("");
    const head =
      `<p class="${pro ? "nb-atextbull" : "nb-muted"}" style="margin:0 0 7px 0;font-family:${FONT_SANS};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:${
        pro ? c.p.atextbull : c.p.muted
      };">${t(label)}</p>`;
    return (
      `<td class="nb-stack ${pro ? "nb-bull-bg nb-bt-accent" : "nb-box nb-bt-ink nb-bl-page nb-side2"}" width="50%" style="width:50%;vertical-align:top;background:${bg};` +
      `border-top:3px solid ${pro ? c.p.accent : c.p.ink};${pro ? "" : `border-left:3px solid ${c.p.page};`}padding:9px 14px 4px 14px;">${head}${items}</td>`
    );
  };
  return (
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>` +
    column(c.bl.forLabel, sides.for, true) +
    column(c.bl.againstLabel, sides.against, false) +
    "</tr></table>"
  );
}

function inShortBox(c: Ctx, text: string): string {
  return (
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;margin:18px 0 0 0;"><tr>` +
    `<td class="nb-box nb-bt-accent" style="background:${c.p.box};border-top:2px solid ${c.p.accent};padding:18px 22px 20px 22px;">` +
    eyebrow(c, c.labels.inShort, undefined, { color: "atextbox", margin: "0 0 6px 0" }) +
    para(c, text, { color: "ink", cls: "nb-bodytxt" }) +
    "</td></tr></table>"
  );
}

function renderDeepDiveFiche(c: Ctx, dd: DeepDive, n: number, first: boolean): string {
  const imageBlock = fullImage(c, dd.image_url, dd.title, dd.source);
  const [firstPart, ...rest] = dd.parts;
  let body = leadAndRest(c, firstPart?.body);
  if (dd.sides) {
    body += blockLabel(c, c.bl.forAgainst, undefined, "16px 0 8px 0") + sidesTable(c, dd.sides);
  } else {
    for (const part of rest) {
      body += (part.heading ? blockLabel(c, part.heading) : `<div style="height:12px;line-height:12px;font-size:1px;">&nbsp;</div>`) + para(c, part.body, { size: 15 });
    }
  }
  const inner =
    imageBlock +
    eyebrow(c, `${c.bl.card} ${n} · ${c.labels.sections.deep_dive.eyebrow}`, dd.tag, { margin: imageBlock ? "16px 0 6px 0" : "0 0 6px 0" }) +
    ficheTitle(c, dd.title, dd.url) +
    body +
    (dd.takeaway ? blockLabel(c, c.bl.whyItMatters, undefined, "18px 0 4px 0") + quote(c, dd.takeaway) : "") +
    (dd.in_short ? inShortBox(c, dd.in_short) : "") +
    stageLadder(c, dd.stage, dd.stage_note, "18px 0 8px 0") +
    readLink(c, dd.url, dd.source);
  return ficheWrap(c, inner, first);
}

/** Titre de section secondaire (Signal, Chiffre) : filet fin, sur-titre, titre en sérif. */
function sectionHead(c: Ctx, eyebrowText: string, title?: string, extra?: string): string {
  return row(
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr><td class="nb-bt-rule" style="border-top:1px solid ${c.p.rule};padding:12px 0 0 0;">` +
      eyebrow(c, eyebrowText, extra, { size: 12, margin: title ? "0 0 4px 0" : "0" }) +
      (title
        ? `<p class="nb-ink" style="margin:0;font-family:${FONT_SERIF};font-size:28px;line-height:1.12;letter-spacing:-0.015em;color:${c.p.ink};">${t(title)}</p>`
        : "") +
      "</td></tr></table>",
    48
  );
}

function renderSignal(c: Ctx, items: EditionItem[]): string {
  const rows = items
    .map((it, i) => {
      const first = i === 0;
      const last = i === items.length - 1;
      const border = first ? "" : `border-top:1px solid ${c.p.line};`;
      const cls = first ? "" : "nb-bt-line ";
      const title = isHttpUrl(it.url)
        ? `<a class="nb-ink" href="${safeHref(it.url)}" style="color:${c.p.ink};font-weight:600;text-decoration:none;">${t(it.title)}</a>`
        : `<span style="font-weight:600;">${t(it.title)}</span>`;
      return (
        "<tr>" +
        `<td class="${cls}nb-atext" width="18" style="width:18px;vertical-align:top;padding:${first ? 4 : 20}px 0 0 0;${border}font-family:${FONT_SANS};font-size:12px;line-height:1;color:${c.p.atext};">&#9632;</td>` +
        `<td class="${cls}" style="vertical-align:top;padding:${first ? 0 : 16}px 0 ${last ? 0 : 16}px 0;${border}">` +
        `<p class="nb-ink" style="margin:0 0 4px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.4;color:${c.p.ink};">` +
        (it.tag
          ? `<span class="nb-atext" style="font-size:12px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${c.p.atext};">${t(it.tag)}</span> `
          : "") +
        `${title}</p>` +
        `<p class="nb-body" style="margin:0;font-family:${FONT_SANS};font-size:15px;line-height:1.5;color:${c.p.body};">${rich(it.summary ?? "")}` +
        (it.source
          ? ` <span class="nb-muted" style="font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${c.p.muted};white-space:nowrap;">${t(it.source)}</span>`
          : "") +
        "</p></td></tr>"
      );
    })
    .join("");
  return (
    sectionHead(c, c.labels.sections.signal.eyebrow, c.labels.sections.signal.title) +
    row(`<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;">${rows}</table>`, 16)
  );
}

function renderNumber(c: Ctx, n: NumberHighlight): string {
  return (
    sectionHead(c, c.labels.sections.number.eyebrow, undefined, c.labels.sections.number.title) +
    row(
      `<p class="nb-ink nb-bignum" style="margin:0;font-family:${FONT_SERIF};font-size:128px;line-height:1;font-weight:400;letter-spacing:-0.035em;color:${c.p.ink};">${t(n.value)}</p>` +
        (n.label
          ? `<p class="nb-ink" style="margin:10px 0 0 0;font-family:${FONT_SERIF};font-size:21px;line-height:1.3;color:${c.p.ink};">${rich(n.label)}</p>`
          : "") +
        (n.context ? para(c, n.context, { margin: "14px 0 0 0", cls: "nb-bodytxt" }) : "") +
        readLink(c, n.url, n.source),
      6
    )
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Étage 3 : Qui paie quoi
// ─────────────────────────────────────────────────────────────────────────

function estimateNote(c: Ctx): string {
  return `<span class="nb-muted" style="display:block;font-family:${FONT_SANS};font-size:11px;line-height:1.3;font-weight:400;font-style:italic;color:${c.p.muted};">${t(c.bl.estimate)}</span>`;
}

function compareBars(c: Ctx, compare: NonNullable<Flow["compare"]>): string {
  const values = compare.map((e) => parseMagnitude(e.value));
  const drawable = values.every((v) => v !== null && v > 0);
  const max = drawable ? Math.max(...(values as number[])) : 0;
  return compare
    .map((e, i) => {
      const isFirst = i === 0;
      const valueColor = isFirst ? c.p.money : c.p.ink;
      const unverified = e.verified !== true;
      const labelRow =
        `<tr><td style="padding:0 0 4px 0;"><table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>` +
        `<td class="nb-body" style="font-family:${FONT_SANS};font-size:13px;line-height:1.35;color:${c.p.body};">${t(e.label)}` +
        (unverified ? ` <span class="nb-muted" style="font-style:italic;color:${c.p.muted};">· ${t(c.bl.estimate)}</span>` : "") +
        `</td>` +
        `<td class="${isFirst ? "nb-money" : "nb-ink"}" align="right" style="text-align:right;font-family:${FONT_SANS};font-size:14px;line-height:1.35;font-weight:600;color:${valueColor};white-space:nowrap;">${t(
          e.value
        )}</td></tr></table></td></tr>`;
      if (!drawable) return labelRow;
      const pct = Math.max(2, Math.min(100, Math.round(((values[i] as number) / max) * 100)));
      const barCls = isFirst ? "nb-money-bg" : "nb-bar2-bg";
      const barBg = isFirst ? c.p.money : c.p.bar2;
      const bar =
        `<tr><td style="padding:0 0 ${i === compare.length - 1 ? 0 : 10}px 0;"><table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>` +
        `<td class="${barCls}" width="${pct}%" height="14" style="width:${pct}%;height:14px;background:${barBg};font-size:1px;line-height:1px;">&nbsp;</td>` +
        (pct < 100 ? `<td width="${100 - pct}%" height="14" style="width:${100 - pct}%;height:14px;font-size:1px;line-height:1px;">&nbsp;</td>` : "") +
        `</tr></table></td></tr>`;
      return labelRow + bar;
    })
    .join("");
}

function renderFlows(c: Ctx, flows: Flow[], index: number, total: number): string {
  const headCell = (label: string, width: string, align: string, color: string, cls: string, pad: string) =>
    `<td class="${cls} nb-bb-rule" width="${width}" style="width:${width};padding:${pad};border-bottom:1px solid ${c.p.rule};font-family:${FONT_SANS};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;text-align:${align};color:${color};">${t(
      label
    )}</td>`;
  const [ph1, ph2, ph3] = c.bl.mapPhoneHeader;
  let rows =
    `<tr class="nb-desk">` +
    headCell(c.bl.mapBuyer, "28%", "left", c.p.muted, "nb-muted", "0 8px 8px 0") +
    headCell(c.bl.mapMiddle, "30%", "center", c.p.money, "nb-money", "0 6px 8px 6px") +
    headCell(c.bl.mapSupplier, "42%", "left", c.p.muted, "nb-muted", "0 0 8px 8px") +
    "</tr>" +
    `<tr class="nb-phone" style="display:none;mso-hide:all;"><td colspan="3" class="nb-muted nb-bb-rule" style="padding:0 0 8px 0;border-bottom:1px solid ${c.p.rule};font-family:${FONT_SANS};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:${c.p.muted};">` +
    `${t(ph1)} <span class="nb-money" style="color:${c.p.money};">${t(ph2)}</span> ${t(ph3)}</td></tr>`;

  for (const flow of flows) {
    const hasBars = !!flow.compare?.length;
    const bb = hasBars ? "" : `border-bottom:1px solid ${c.p.line};`;
    const bbCls = hasBars ? "" : " nb-bb-line";
    const name = (s: string) =>
      `<p class="nb-ink" style="margin:0;font-family:${FONT_SANS};font-size:15px;line-height:1.3;font-weight:600;color:${c.p.ink};">${t(s)}</p>`;
    const role = (s: string) =>
      `<p class="nb-muted" style="margin:2px 0 0 0;font-family:${FONT_SANS};font-size:13px;line-height:1.35;color:${c.p.muted};">${t(s)}</p>`;

    const buyer = name(flow.buyer) + (flow.buyer_role ? role(flow.buyer_role) : "");

    const headline = flow.amount || flow.nature;
    const middle =
      `<p class="nb-money" style="margin:0;font-family:${FONT_SANS};font-size:15px;line-height:1.3;font-weight:600;color:${c.p.money};">` +
      `<span class="nb-arr-d" style="display:none;mso-hide:all;">&darr; </span>${t(headline)}<span class="nb-arr-r">&nbsp;&rarr;</span>` +
      (flow.amount && flow.amount_verified !== true ? estimateNote(c) : "") +
      "</p>" +
      (flow.amount
        ? `<p class="nb-muted" style="margin:2px 0 0 0;font-family:${FONT_SANS};font-size:13px;line-height:1.35;color:${c.p.muted};">${t(flow.nature)}</p>`
        : "") +
      `<p style="margin:5px 0 0 0;"><span class="nb-muted nb-border-line" style="display:inline-block;padding:1px 6px;border:1px solid ${c.p.line};font-family:${FONT_SANS};font-size:12px;line-height:1.35;color:${c.p.muted};">${t(
        c.bl.stages[flow.stage]
      )}</span></p>`;

    const suppliers =
      flow.suppliers.length === 1
        ? name(flow.suppliers[0].name) + (flow.suppliers[0].role ? role(flow.suppliers[0].role) : "")
        : flow.suppliers
            .map(
              (s, i) =>
                `<p class="nb-ink" style="margin:${i === 0 ? 0 : 3}px 0 0 0;font-family:${FONT_SANS};font-size:15px;line-height:1.3;font-weight:600;color:${c.p.ink};">${t(s.name)}` +
                (s.role ? ` <span class="nb-muted" style="font-size:13px;font-weight:400;color:${c.p.muted};">${t(s.role)}</span>` : "") +
                "</p>"
            )
            .join("");

    rows +=
      "<tr>" +
      `<td class="nb-stack nb-fbuy${bbCls}" width="28%" style="width:28%;vertical-align:top;padding:12px 8px 12px 0;${bb}">${buyer}</td>` +
      `<td class="nb-stack nb-fmid${bbCls}" width="30%" align="center" style="width:30%;vertical-align:top;text-align:center;padding:12px 6px;${bb}">${middle}</td>` +
      `<td class="nb-stack nb-fsup nb-bl-money${bbCls}" width="42%" style="width:42%;vertical-align:top;padding:12px 0 12px 8px;border-left:0 solid ${c.p.money};${bb}">${suppliers}</td>` +
      "</tr>";
    if (hasBars) {
      rows +=
        `<tr><td colspan="3" class="nb-bars nb-bb-line" style="padding:0 0 14px 0;border-bottom:1px solid ${c.p.line};">` +
        `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;">${compareBars(c, flow.compare as NonNullable<Flow["compare"]>)}</table></td></tr>`;
    }
  }

  return (
    floorHeader(c, "etage-3", index, total, c.bl.floor3Title, c.bl.floor3Sub, c.bl.floor1Title.toLowerCase()) +
    row(`<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;">${rows}</table>`, 18)
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Fin d'édition : Reco, piste, mot de la semaine, pied de page
// ─────────────────────────────────────────────────────────────────────────

function renderPick(c: Ctx, pick: PickItem): string {
  return row(
    eyebrow(c, c.labels.sections.pick.eyebrow, c.labels.sections.pick.title, { size: 12, margin: "0 0 12px 0" }) +
      `<table ${TABLE} width="100%" class="nb-border-card" style="width:100%;border-collapse:collapse;border:1px solid ${c.p.cardline};"><tr><td style="padding:22px 22px 22px 22px;">` +
      (pick.kind ? eyebrow(c, pick.kind, undefined, { margin: "0 0 6px 0" }) : "") +
      `<p class="nb-ink" style="margin:0 0 10px 0;font-family:${FONT_SERIF};font-size:24px;line-height:1.2;font-style:italic;color:${c.p.ink};">${t(pick.title)}</p>` +
      (pick.why ? para(c, pick.why, { cls: "nb-bodytxt" }) : "") +
      readLink(c, pick.url, pick.source) +
      "</td></tr></table>",
    48
  );
}

/**
 * Un outro qui s'ouvre sur un court libellé suivi de « : » (« Piste à
 * creuser : ... ») voit ce libellé mis en petites capitales d'accent, comme
 * dans la maquette. Le libellé vient du contenu, jamais du template.
 */
function splitOutroLead(outro: string): [string, string] {
  const m = outro.match(/^([^:.!?]{2,32}?)\s*:\s+([\s\S]+)$/);
  return m && m[1].trim().split(/\s+/).length <= 4 ? [m[1].trim(), m[2]] : ["", outro];
}

function renderOutro(c: Ctx, outro: string): string {
  const [lead, rest] = splitOutroLead(outro);
  const leadHtml = lead
    ? `<span class="nb-atext" style="font-family:${FONT_SANS};font-style:normal;font-size:11px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:${c.p.atext};">${t(lead)} :</span> `
    : "";
  return row(
    `<table ${TABLE} width="48" style="width:48px;border-collapse:collapse;"><tr><td class="nb-bt-accent" height="1" style="border-top:2px solid ${c.p.accent};font-size:1px;line-height:1px;height:1px;">&nbsp;</td></tr></table>` +
      `<p class="nb-ink nb-quote" style="margin:12px 0 0 0;font-family:${FONT_SERIF};font-size:20px;line-height:1.32;font-style:italic;color:${c.p.ink};">${leadHtml}${rich(rest, true)}</p>`,
    48
  );
}

function renderWordOfWeek(c: Ctx, intro: string): string {
  return row(eyebrow(c, c.bl.wordOfWeek, undefined, { color: "muted", margin: "0 0 10px 0" }) + para(c, intro, { cls: "nb-bodytxt" }), 48);
}

function renderFooter(c: Ctx): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const text = appUrl
    ? `<a class="nb-muted" href="${safeHref(appUrl)}" style="color:${c.p.muted};text-decoration:underline;">${t(c.labels.footer)}</a>`
    : t(c.labels.footer);
  return (
    `<tr><td class="nb-px" style="padding:40px ${PAD}px 40px ${PAD}px;">` +
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;"><tr>` +
    `<td class="nb-bt-ink nb-muted" style="border-top:4px double ${c.p.ink};padding:14px 0 0 0;font-family:${FONT_SANS};font-size:13px;line-height:1.6;color:${c.p.muted};">${text}</td>` +
    "</tr></table></td></tr>"
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Rendu email : assemblage
// ─────────────────────────────────────────────────────────────────────────

function renderHeader(c: Ctx, title: string, dateLabel: string, edition: Edition): string {
  return (
    `<tr><td class="nb-px" style="padding:40px ${PAD}px 26px ${PAD}px;">` +
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;">` +
    `<tr><td class="nb-ink nb-mast" style="font-family:${FONT_SERIF};font-size:58px;line-height:1;font-weight:500;letter-spacing:-0.025em;color:${c.p.ink};padding:0 0 14px 0;">${t(title)}</td></tr>` +
    `<tr><td class="nb-bt-ink nb-muted" style="border-top:4px double ${c.p.ink};padding:11px 0 0 0;font-family:${FONT_SANS};font-size:12px;line-height:1.4;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:${c.p.muted};">${t(
      dateLabel
    )}</td></tr>` +
    `<tr><td style="padding:16px 0 0 0;">` +
    `<p class="nb-ink nb-dek" style="margin:0 0 8px 0;font-family:${FONT_SERIF};font-size:27px;line-height:1.15;font-weight:400;letter-spacing:-0.01em;color:${c.p.ink};">${t(edition.subject)}</p>` +
    (edition.preheader ? para(c, edition.preheader, { size: 15, color: "muted" }) : "") +
    "</td></tr></table></td></tr>"
  );
}

type DepthRow = { anchor: string; label: string; sub: string; width: number; cls: string; color: string };

function renderDepthIndex(c: Ctx, rows: DepthRow[]): string {
  if (rows.length === 0) return "";
  const html = rows
    .map((r, i) => {
      const last = i === rows.length - 1;
      return (
        "<tr>" +
        `<td width="72" style="width:72px;vertical-align:top;padding:0 0 ${last ? 0 : 9}px 0;font-family:${FONT_SERIF};font-size:20px;line-height:1;font-weight:500;">` +
        `<a class="nb-ink" href="#${r.anchor}" style="color:${c.p.ink};text-decoration:none;">${t(r.label)}</a></td>` +
        `<td style="vertical-align:top;padding:0 0 ${last ? 0 : 9}px 0;">` +
        `<table ${TABLE} width="${r.width}%" style="width:${r.width}%;border-collapse:collapse;"><tr><td class="${r.cls}" height="7" style="height:7px;background:${r.color};font-size:1px;line-height:1px;">&nbsp;</td></tr></table>` +
        para(c, r.sub, { size: 13, color: "muted", margin: "4px 0 0 0" }) +
        "</td></tr>"
      );
    })
    .join("");
  return (
    `<tr><td class="nb-px" style="padding:0 ${PAD}px;">` +
    `<table ${TABLE} width="100%" class="nb-box" style="width:100%;border-collapse:collapse;background:${c.p.box};"><tr><td style="padding:16px 20px 14px 20px;">` +
    eyebrow(c, c.bl.depthTitle, undefined, { color: "atextbox", margin: "0 0 10px 0" }) +
    `<table ${TABLE} width="100%" style="width:100%;border-collapse:collapse;">${html}</table>` +
    "</td></tr></table></td></tr>"
  );
}

function renderEmail(ctx: RenderContext): string {
  const { edition, design, subscriptionName, dateLabel, language } = ctx;
  const p = lightPalette(design.accent);
  const d = darkPalette(design.accent);
  const c: Ctx = { p, bl: briefLabelsFor(language), labels: labelsFor(language), showImages: design.images };
  const title = cleanTitle(design.title || subscriptionName);
  const has = (s: SectionId) => design.sections.includes(s);

  // Contenu effectivement présent, section par section.
  const radar = has("radar") ? edition.radar ?? [] : [];
  const deep = has("deep_dive") ? edition.deep_dive : undefined;
  const signal = has("signal") ? edition.signal ?? [] : [];
  const number = has("number") ? edition.number : undefined;
  const flows = has("flows") ? edition.flows ?? [] : [];
  const pick = has("pick") ? edition.pick : undefined;

  const lines = oneMinuteLines(edition, has, c.bl);
  const cards = radar.length + (deep ? 1 : 0);
  const hasFloor2 = cards > 0 || signal.length > 0 || !!number;
  const floors: Array<"one" | "five" | "flows"> = [];
  if (lines.length > 0) floors.push("one");
  if (hasFloor2) floors.push("five");
  if (flows.length > 0) floors.push("flows");
  const total = floors.length;
  const indexOf = (f: "one" | "five" | "flows") => floors.indexOf(f) + 1;

  const depthRows: DepthRow[] = [];
  if (floors.includes("one")) {
    depthRows.push({ anchor: "etage-1", label: c.bl.oneMinute, sub: c.bl.depthLines(lines.length), width: 20, cls: "nb-accent-bg", color: p.accent });
  }
  if (floors.includes("five")) {
    depthRows.push({
      anchor: "etage-2",
      label: c.bl.fiveMinutes,
      sub: c.bl.depthDeep(cards, signal.length, !!number),
      width: 100,
      cls: "nb-bar-bg",
      color: p.bar,
    });
  }
  if (floors.includes("flows")) {
    depthRows.push({ anchor: "etage-3", label: c.bl.oneMinute, sub: c.bl.depthFlows, width: 20, cls: "nb-money-bg", color: p.money });
  }

  let body = renderHeader(c, title, dateLabel, edition) + renderDepthIndex(c, depthRows);

  if (floors.includes("one")) body += renderOneMinute(c, lines, indexOf("one"), total);

  if (floors.includes("five")) {
    body += floorHeader(
      c,
      "etage-2",
      indexOf("five"),
      total,
      c.bl.floor2Title,
      c.bl.floor2Sub({ cards, hasRadar: radar.length > 0, hasDeep: !!deep, hasSignal: signal.length > 0, hasNumber: !!number })
    );
    let n = 0;
    for (const item of radar) {
      n += 1;
      body += renderRadarFiche(c, item, n, n === 1);
    }
    if (deep) {
      n += 1;
      body += renderDeepDiveFiche(c, deep, n, n === 1);
    }
    if (signal.length > 0) body += renderSignal(c, signal);
    if (number) body += renderNumber(c, number);
  }

  if (floors.includes("flows")) body += renderFlows(c, flows, indexOf("flows"), total);
  if (pick) body += renderPick(c, pick);
  if (edition.outro) body += renderOutro(c, edition.outro);
  if (edition.intro) body += renderWordOfWeek(c, edition.intro);
  body += renderFooter(c);

  const preheaderText = edition.preheader || edition.intro || "";

  return (
    `<!DOCTYPE html><html lang="${normalizeLanguage(language)}"><head><meta charset="UTF-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1.0">` +
    `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">` +
    `<title>${t(edition.subject)}</title>` +
    `<link rel="stylesheet" href="${esc(FONTS_HREF)}">` +
    `<style>${styleSheet(d, p)}</style></head>` +
    `<body class="nb-client" style="margin:0;padding:0;background:${p.client};font-family:${FONT_SANS};">` +
    `<div style="display:none;max-height:0;overflow:hidden;font-size:0;line-height:0;opacity:0;mso-hide:all;">${t(preheaderText)}</div>` +
    // Même principe que l'editorial : table fluide plafonnée à 600 px, et
    // table conditionnelle `mso` pour Outlook qui ignore `max-width`.
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="nb-client" style="width:100%;background:${p.client};"><tr><td align="center" style="padding:24px 0 40px 0;">` +
    `<!--[if mso]><table role="presentation" width="${WIDTH}" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="nb-page" style="width:100%;max-width:${WIDTH}px;margin:0 auto;background:${p.page};border-collapse:collapse;">` +
    body +
    "</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>"
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Rendu Slack
// ─────────────────────────────────────────────────────────────────────────

/** Version compacte : l'étage « En 1 minute », puis « Qui paie quoi » en texte. */
function renderSlack(ctx: RenderContext): SlackPayload {
  const { edition, design, subscriptionName, dateLabel, language } = ctx;
  const bl = briefLabelsFor(language);
  const title = cleanTitle(design.title || subscriptionName);
  const has = (s: SectionId) => design.sections.includes(s);
  const blocks: unknown[] = [];

  blocks.push({
    type: "header",
    text: { type: "plain_text", text: String(edition.subject || title).substring(0, 150), emoji: false },
  });
  blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `${dateLabel} · ${title}` }] });

  const lines = oneMinuteLines(edition, has, bl);
  if (lines.length > 0) {
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*${slackEscape(bl.floor1Title)}*` } });
    lines.forEach((line, i) => {
      const meta = [line.tag, line.stage ? bl.stages[line.stage] : ""].filter(Boolean).join(" · ");
      let txt = `*${i + 1}.* ` + (isHttpUrl(line.url) ? `<${slackHref(line.url)}|${slackEscape(line.title)}>` : `*${slackEscape(line.title)}*`);
      if (meta) txt += `  _${slackEscape(meta)}_`;
      if (line.oneliner) txt += `\n${slackEscape(line.oneliner)}`;
      blocks.push({ type: "section", text: { type: "mrkdwn", text: txt.substring(0, 2900) } });
    });
  }

  const flows = has("flows") ? edition.flows ?? [] : [];
  if (flows.length > 0) {
    blocks.push({ type: "divider" });
    const text = flows
      .map((f) => {
        const what = f.amount
          ? `${slackEscape(f.amount)}${f.amount_verified === true ? "" : ` (${slackEscape(bl.estimate)})`}, ${slackEscape(f.nature)}`
          : slackEscape(f.nature);
        const to = f.suppliers.map((s) => slackEscape(s.name)).join(", ");
        return `• *${slackEscape(f.buyer)}* → ${what} → ${to}  _${slackEscape(bl.stages[f.stage])}_ <${slackHref(f.url)}|${slackEscape(f.source || "source")}>`;
      })
      .join("\n");
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*${slackEscape(bl.floor3Title)}*\n${text}`.substring(0, 2900) } });
  }

  return { text: edition.subject, blocks: blocks.slice(0, 50) };
}

export const briefTemplate: Template = {
  id: "brief",
  outputSpec,
  maxOutputTokens,
  validate,
  renderEmail,
  renderSlack,
};
