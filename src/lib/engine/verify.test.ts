import { describe, expect, it } from "vitest";
import { numbersAppearIn } from "@/lib/templates/numbers";
import type { Edition, Flow } from "@/lib/templates/types";
import type { Article } from "./types";
import { verifyFlows } from "./verify";

function article(overrides: Partial<Article> = {}): Article {
  return {
    title: "Le Royaume-Uni débloque 500 millions de livres pour ses scale-up de défense",
    url: "https://www.example.com/uk-500m?utm_source=rss",
    url_norm: "https://example.com/uk-500m",
    title_key: null,
    summary: "Plus de 700 M€ d'accords-cadres, et 200 000 militaires d'active.",
    source: "Source",
    pubDate: "",
    dateConfidence: "undated",
    image_url: null,
    ...overrides,
  };
}

function flow(overrides: Partial<Flow> = {}): Flow {
  return {
    buyer: "Royaume-Uni",
    nature: "enveloppe",
    stage: "announced",
    suppliers: [{ name: "Scale-up" }],
    url: "https://example.com/uk-500m",
    ...overrides,
  };
}

function edition(flows: Flow[]): Edition {
  return { subject: "s", intro: "i", flows };
}

describe("verifyFlows", () => {
  it("vérifie un montant présent dans le résumé de l'article", () => {
    const e = edition([flow({ amount: "700 M€ max" })]);
    verifyFlows(e, [article()]);
    expect(e.flows?.[0].amount_verified).toBe(true);
  });

  it("marque non vérifié un montant absent de l'article", () => {
    const e = edition([flow({ amount: "≈ 575 M€" })]);
    verifyFlows(e, [article()]);
    expect(e.flows?.[0].amount_verified).toBe(false);
  });

  it("retrouve 500 M£ dans « 500 millions de livres »", () => {
    const e = edition([flow({ amount: "500 M£" })]);
    verifyFlows(e, [article()]);
    expect(e.flows?.[0].amount_verified).toBe(true);
  });

  it("écarte un flux dont l'URL ne correspond à aucun article récupéré", () => {
    const e = edition([flow({ url: "https://example.com/inventee" }), flow()]);
    verifyFlows(e, [article()]);
    expect(e.flows).toHaveLength(1);
    expect(e.flows?.[0].url).toBe("https://example.com/uk-500m");
  });

  it("normalise l'URL comme images.ts (www, paramètres de suivi)", () => {
    const e = edition([flow({ url: "https://www.example.com/uk-500m/?utm_campaign=x" })]);
    verifyFlows(e, [article()]);
    expect(e.flows).toHaveLength(1);
  });

  it("vérifie chaque comparaison, et écrase les valeurs écrites par le modèle", () => {
    const e = edition([
      flow({
        amount: "123 M€",
        amount_verified: true,
        compare: [
          { label: "L'enveloppe", value: "500 millions", verified: false },
          { label: "Une levée", value: "600 M€", verified: true },
        ],
      }),
    ]);
    verifyFlows(e, [article()]);
    expect(e.flows?.[0].amount_verified).toBe(false);
    expect(e.flows?.[0].compare?.map((c) => c.verified)).toEqual([true, false]);
  });

  it("sans montant, pas de amount_verified", () => {
    const e = edition([flow({ amount_verified: true })]);
    verifyFlows(e, [article()]);
    expect(e.flows?.[0].amount_verified).toBeUndefined();
  });

  it("sans flux, ne fait rien", () => {
    const e: Edition = { subject: "s", intro: "i" };
    verifyFlows(e, [article()]);
    expect(e.flows).toBeUndefined();
  });
});

describe("numbersAppearIn", () => {
  it("normalise espaces insécables, décimales et grandeurs", () => {
    expect(numbersAppearIn("200 000", "quelque 200 000 militaires")).toBe(true);
    expect(numbersAppearIn("1,4 Md€", "environ 1,4 milliard d'euros")).toBe(true);
    expect(numbersAppearIn("$1.4bn", "a 1.4 billion dollar deal")).toBe(true);
    expect(numbersAppearIn("£500m", "500 millions de livres")).toBe(true);
    expect(numbersAppearIn("2,1 %", "2,1 % du PIB")).toBe(true);
  });

  it("refuse un nombre sans la bonne grandeur, ou une valeur sans nombre", () => {
    expect(numbersAppearIn("500 M£", "500 soldats")).toBe(false);
    expect(numbersAppearIn("un lot de quelques millions", "quelques millions")).toBe(false);
  });
});
