/**
 * Petits utilitaires de couleur pour les templates editorial et brief : dériver
 * un fond teinté de l'accent choisi (encadrés, callouts), décider quel texte
 * reste lisible dessus, et ajuster un accent pour qu'il serve de couleur de
 * texte avec un contraste suffisant, sans dépendre d'une palette figée.
 */

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function toHex(n: number): string {
  return Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");
}

/** Éclaircit `hex` en le mélangeant avec du blanc (`ratio` : proportion de blanc, 0 à 1). */
export function tint(hex: string, ratio: number): string {
  const [r, g, b] = parseHex(hex);
  const t = Math.min(1, Math.max(0, ratio));
  const mix = (c: number) => c + (255 - c) * t;
  return `#${toHex(mix(r))}${toHex(mix(g))}${toHex(mix(b))}`;
}

/** Luminance relative (WCAG) d'une couleur, pour juger du contraste d'un texte dessus. */
function relativeLuminance(hex: string): number {
  const channels = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Texte blanc ou encre foncée : celui des deux qui contraste le mieux sur `hex`. */
export function readableOn(hex: string): string {
  return relativeLuminance(hex) > 0.5 ? "#1C1917" : "#ffffff";
}

/** Mélange `hex` avec `target` (`ratio` : part de `target`, 0 à 1). Sortie en majuscules. */
export function mix(hex: string, target: string, ratio: number): string {
  const a = parseHex(hex);
  const b = parseHex(target);
  const t = Math.min(1, Math.max(0, ratio));
  return `#${a.map((c, i) => toHex(c + (b[i] - c) * t)).join("")}`.toUpperCase();
}

/** Rapport de contraste WCAG entre deux couleurs (de 1 à 21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Rapproche `hex` de `toward` (noir pour un fond clair, blanc pour un fond
 * sombre) par petits pas, jusqu'à atteindre `min` de contraste sur `bg`.
 * Une couleur déjà assez contrastée revient inchangée (en majuscules). Le
 * dernier pas vaut `toward` lui-même : le résultat respecte donc toujours le
 * seuil dès que `toward` le respecte.
 */
export function fitContrast(hex: string, bg: string, toward: string, min = 4.5): string {
  let out = mix(hex, toward, 0);
  for (let k = 0.02; contrastRatio(out, bg) < min && k <= 1.0001; k += 0.02) {
    out = mix(hex, toward, Math.min(1, k));
  }
  return out;
}

/** L'accent utilisé comme couleur de texte sur `bg` clair : assombri jusqu'à 4,5:1. */
export function accentTextOnLight(accent: string, bg = "#FFFFFF"): string {
  return fitContrast(accent, bg, "#000000");
}

/** L'accent utilisé comme couleur de texte sur `bg` sombre : éclairci jusqu'à 4,5:1. */
export function accentTextOnDark(accent: string, bg: string): string {
  return fitContrast(accent, bg, "#FFFFFF");
}
