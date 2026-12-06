/**
 * Lecture des nombres et montants écrits en toutes lettres dans un texte
 * (« 500 M£ », « 500 millions de livres », « £500m », « 1,4 milliard »,
 * « 200 000 »), ramenés à une valeur canonique comparable.
 *
 * Sert à deux endroits : `engine/verify.ts` (un montant du modèle figure-t-il
 * dans l'article cité ?) et le template brief (largeur des barres de
 * comparaison). Pas de dépendance, fonctions pures.
 */

/** Une suite de chiffres, avec séparateurs internes éventuels (espaces, espaces insécables, points, virgules). */
const NUMBER_TOKEN = /\d+(?:[   .,]\d+)*/g;

/**
 * Unité de grandeur juste après le nombre, avec un symbole monétaire
 * facultatif entre les deux (« 500 M€ », « 500 millions », « £500m »).
 * L'ordre des alternatives compte : les mots longs d'abord.
 */
const MAGNITUDE = /^\s*(?:[£$€]\s*)?(milliards?|milliers?|millions?|billions?|mds?|md|bn|mn|m|k)(?![a-zà-ÿ])/i;

function multiplierOf(unit: string): number {
  const u = unit.toLowerCase();
  if (u.startsWith("milliard") || u === "md" || u === "mds" || u === "bn" || u.startsWith("billion")) return 1e9;
  if (u.startsWith("million") || u === "mn" || u === "m") return 1e6;
  if (u.startsWith("millier") || u === "k") return 1e3;
  return 1;
}

/**
 * Interprétations possibles d'une suite de chiffres sans espace. Une seule
 * virgule ou un seul point suivi d'exactement 3 chiffres est ambigu
 * (« 1,400 » : mille quatre cents en anglais, un virgule quatre en français) :
 * on garde les deux lectures.
 */
function interpretCompact(token: string): number[] {
  const seps = token.match(/[.,]/g) || [];
  if (seps.length === 0) return [Number(token)];
  const groups = token.split(/[.,]/);
  if (seps.length === 1) {
    const decimal = Number(groups[0] + "." + groups[1]);
    if (groups[1].length === 3 && groups[0].length <= 3) return [Number(groups[0] + groups[1]), decimal];
    return [decimal];
  }
  // Plusieurs séparateurs : milliers si tous les groupes suivants font 3
  // chiffres, éventuellement suivis d'une partie décimale (« 1.234.567,8 »).
  const allSame = seps.every((s) => s === seps[0]);
  if (allSame && groups.slice(1).every((g) => g.length === 3)) return [Number(groups.join(""))];
  if (!allSame && groups.slice(1, -1).every((g) => g.length === 3)) {
    return [Number(groups.slice(0, -1).join("") + "." + groups[groups.length - 1])];
  }
  // Forme illisible : on se rabat sur le premier groupe, sans le perdre.
  return [Number(groups[0])];
}

/**
 * Découpe une suite contenant des espaces : les espaces sont des séparateurs
 * de milliers seulement si le premier groupe a 1 à 3 chiffres et les suivants
 * exactement 3 (« 200 000 »). Sinon ce sont des nombres distincts
 * (« en 2027 200 soldats »).
 */
function splitOnSpaces(token: string): string[] {
  const parts = token.split(/[   ]+/);
  if (parts.length === 1) return parts;
  const head = parts[0].replace(/[.,]\d*$/, "");
  const thousands =
    head.length >= 1 &&
    head.length <= 3 &&
    !/[.,]/.test(parts[0]) &&
    parts.slice(1, -1).every((p) => /^\d{3}$/.test(p)) &&
    /^\d{3}(?:[.,]\d+)?$/.test(parts[parts.length - 1]);
  return thousands ? [parts.join("")] : parts;
}

/** Arrondi stable pour comparer des flottants issus de lectures différentes. */
function canonicalKey(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

/**
 * Chaque nombre trouvé dans `text`, avec toutes ses lectures possibles, déjà
 * multipliées par l'unité qui le suit (« 500 M€ » donne 500 000 000).
 */
export function extractAmounts(text: string): number[][] {
  const out: number[][] = [];
  const source = String(text ?? "");
  NUMBER_TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = NUMBER_TOKEN.exec(source)) !== null) {
    const raw = match[0].replace(/[.,]$/, "");
    const after = source.slice(match.index + raw.length);
    const pieces = splitOnSpaces(raw);
    pieces.forEach((piece, i) => {
      const isLast = i === pieces.length - 1;
      const unit = isLast ? after.match(MAGNITUDE) : null;
      const factor = unit ? multiplierOf(unit[1]) : 1;
      const values = interpretCompact(piece)
        .filter((v) => Number.isFinite(v))
        .map((v) => v * factor);
      if (values.length > 0) out.push(values);
    });
  }
  return out;
}

/**
 * Vrai si `value` contient au moins un nombre et que CHACUN de ses nombres
 * figure dans `text`, unités comprises (« 500 M£ » est retrouvé dans
 * « 500 millions de livres », pas dans « 500 soldats »).
 */
export function numbersAppearIn(value: string, text: string): boolean {
  const wanted = extractAmounts(value);
  if (wanted.length === 0) return false;
  const available = new Set(extractAmounts(text).flat().map(canonicalKey));
  return wanted.every((readings) => readings.some((v) => available.has(canonicalKey(v))));
}

/** Première grandeur lisible de `value` (pour dimensionner une barre), ou null. */
export function parseMagnitude(value: string): number | null {
  const first = extractAmounts(value)[0];
  if (!first || first.length === 0) return null;
  return first[0];
}
