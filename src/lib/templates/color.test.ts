import { describe, expect, it } from "vitest";
import { accentTextOnDark, accentTextOnLight, contrastRatio, fitContrast, mix } from "./color";

describe("mix", () => {
  it("mélange vers la cible selon le ratio", () => {
    expect(mix("#000000", "#FFFFFF", 0)).toBe("#000000");
    expect(mix("#000000", "#FFFFFF", 1)).toBe("#FFFFFF");
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
  });
});

describe("contrastRatio", () => {
  it("vaut 21 entre noir et blanc, 1 entre deux couleurs identiques", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#D9531E", "#D9531E")).toBeCloseTo(1, 5);
  });
});

describe("accentTextOnLight / accentTextOnDark", () => {
  it("assombrit un accent clair jusqu'à 4,5:1 sur blanc", () => {
    expect(contrastRatio("#D9531E", "#FFFFFF")).toBeLessThan(4.5);
    const fitted = accentTextOnLight("#D9531E");
    expect(contrastRatio(fitted, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(fitted).not.toBe("#000000");
  });

  it("laisse inchangé un accent déjà assez sombre", () => {
    expect(accentTextOnLight("#064E3B")).toBe("#064E3B");
  });

  it("éclaircit un accent sombre jusqu'à 4,5:1 sur fond sombre", () => {
    const fitted = accentTextOnDark("#064E3B", "#141516");
    expect(contrastRatio(fitted, "#141516")).toBeGreaterThanOrEqual(4.5);
  });

  it("atteint toujours le seuil, même pour un accent très pâle", () => {
    for (const accent of ["#FFFF00", "#FFFFFF", "#F0F0F0"]) {
      expect(contrastRatio(fitContrast(accent, "#FFFFFF", "#000000"), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    }
  });
});
