import { describe, expect, it } from "vitest";
import { briefTemplate, expectedOutputTokensForBriefSections, splitFirstSentence } from "./brief";
import { sampleBriefEdition } from "./fixtures";
import type { Design, Edition, SpecContext } from "./types";

const FULL_SECTIONS: Design["sections"] = ["radar", "deep_dive", "signal", "number", "flows", "pick"];

function design(sections: Design["sections"] = FULL_SECTIONS, overrides: Partial<Design> = {}): Design {
  return { template: "brief", accent: "#D9531E", title: "Ma veille", sections, images: true, ...overrides };
}

function ctx(sections: Design["sections"] = FULL_SECTIONS, channel: SpecContext["channel"] = "email"): SpecContext {
  return { design: design(sections), channel, language: "fr" };
}

function flow(overrides: Record<string, unknown> = {}) {
  return {
    buyer: "Métropole",
    buyer_role: "réseau de bus",
    nature: "bus électriques",
    amount: "48 M€",
    stage: "contract",
    suppliers: [{ name: "Voltabus", role: "véhicules" }],
    url: "https://example.com/flux",
    source: "Source",
    ...overrides,
  };
}

function validJson() {
  return {
    subject: "Les villes passent à la commande",
    preheader: "Et deux autres sujets.",
    intro: "Le mot de la semaine, en quelques phrases.",
    radar: [
      {
        tag: "transport",
        title: "Sujet 1",
        summary: "Première phrase du sujet 1. Deuxième phrase.",
        takeaway: "Ce que ça change.",
        oneliner: "Deuxième phrase.",
        stage: "contract",
        stage_note: "marché notifié",
        url: "https://example.com/1",
        source: "Source 1",
      },
      { tag: "recharge", title: "Sujet 2", summary: "Résumé 2. Suite.", takeaway: "t", stage: "announced", url: "https://example.com/2", source: "S2" },
      { tag: "logistique", title: "Sujet 3", summary: "Résumé 3.", takeaway: "t", stage: "production", url: "https://example.com/3", source: "S3" },
    ],
    deep_dive: {
      tag: "énergie",
      title: "Sujet approfondi",
      url: "https://example.com/deep",
      source: "Source",
      stage: "prototype",
      parts: [
        { heading: "Le fait", body: "Le fait principal. Son contexte." },
        { heading: "La suite", body: "Ce qui reste à prouver." },
      ],
      sides: { for: ["Argument pour"], against: ["Argument contre"] },
      takeaway: "Mon arbitrage.",
      in_short: "En clair, voici ce qu'il faut retenir.",
    },
    signal: [
      { tag: "rail", title: "Signal 1", summary: "Résumé signal 1.", url: "https://example.com/s1", source: "Source" },
      { tag: "data", title: "Signal 2", summary: "Résumé signal 2.", url: "https://example.com/s2", source: "Source" },
    ],
    number: { value: "60", label: "bus commandés", context: "Un dixième du parc.", url: "https://example.com/number", source: "Source" },
    flows: [flow()],
    pick: { title: "Un rapport", kind: "rapport", why: "Pourquoi le lire.", url: "https://example.com/pick", source: "Source" },
    outro: "Piste à creuser : la maintenance prédictive.",
  };
}

function render(edition: Edition, d: Design = design(), language = "fr"): string {
  return briefTemplate.renderEmail({ edition, design: d, subscriptionName: "Veille", dateLabel: "Lundi 7 décembre 2026", language });
}

describe("briefTemplate.validate", () => {
  it("accepte un JSON complet et garde les champs du brief", () => {
    const edition = briefTemplate.validate(validJson(), ctx());
    expect(edition.radar).toHaveLength(3);
    expect(edition.radar?.[0]).toMatchObject({ oneliner: "Deuxième phrase.", stage: "contract", stage_note: "marché notifié" });
    expect(edition.deep_dive?.sides).toEqual({ for: ["Argument pour"], against: ["Argument contre"] });
    expect(edition.deep_dive?.takeaway).toBe("Mon arbitrage.");
    expect(edition.flows).toHaveLength(1);
  });

  it("écarte un stage hors liste", () => {
    const json = validJson();
    json.radar[0].stage = "signé";
    const edition = briefTemplate.validate(json, ctx());
    expect(edition.radar?.[0].stage).toBeUndefined();
  });

  it("oneliner absent ou vide : première phrase du résumé", () => {
    const json = validJson();
    json.radar[0].oneliner = "";
    const edition = briefTemplate.validate(json, ctx());
    expect(edition.radar?.[0].oneliner).toBe("Première phrase du sujet 1.");
    expect(edition.radar?.[1].oneliner).toBe("Résumé 2.");
    expect(edition.deep_dive?.oneliner).toBe("Le fait principal.");
  });

  it("écarte sides si une des deux listes est vide, et plafonne chaque liste à 3", () => {
    const json = validJson();
    json.deep_dive.sides = { for: ["a"], against: [] };
    expect(briefTemplate.validate(json, ctx()).deep_dive?.sides).toBeUndefined();
    json.deep_dive.sides = { for: ["a", "b", "c", "d"], against: ["e"] };
    expect(briefTemplate.validate(json, ctx()).deep_dive?.sides?.for).toHaveLength(3);
  });

  it("écarte les flux mal formés sans jamais lever d'erreur", () => {
    // Flux volontairement hétérogènes : la validation reçoit du JSON non typé.
    const json: Record<string, unknown> = validJson();
    json.flows = [
      flow(),
      flow({ buyer: "" }),
      flow({ nature: undefined }),
      flow({ stage: "bientôt" }),
      flow({ suppliers: [] }),
      flow({ suppliers: [{ role: "sans nom" }] }),
      flow({ url: "javascript:alert(1)" }),
      "pas un objet",
      null,
    ];
    let edition: Edition | undefined;
    expect(() => (edition = briefTemplate.validate(json, ctx()))).not.toThrow();
    expect(edition?.flows).toHaveLength(1);
  });

  it("plafonne les flux à 6 et les fournisseurs à 4", () => {
    const json = validJson();
    json.flows = Array.from({ length: 9 }, (_, i) =>
      flow({ url: `https://example.com/f${i}`, suppliers: Array.from({ length: 6 }, (_, j) => ({ name: `F${j}` })) })
    );
    const edition = briefTemplate.validate(json, ctx());
    expect(edition.flows).toHaveLength(6);
    expect(edition.flows?.[0].suppliers).toHaveLength(4);
  });

  it("n'exige pas flows : clé absente, tableau vide", () => {
    const json = validJson();
    // @ts-expect-error non requis
    delete json.flows;
    expect(briefTemplate.validate(json, ctx()).flows).toEqual([]);
  });

  it("exige les autres sections actives", () => {
    const json = validJson();
    // @ts-expect-error test volontaire d'un JSON incomplet
    delete json.deep_dive;
    expect(() => briefTemplate.validate(json, ctx())).toThrow(/Sections manquantes.*deep_dive/);
  });

  it("retire tirets cadratins et demi-cadratins du contenu", () => {
    const emDash = String.fromCharCode(0x2014);
    const enDash = String.fromCharCode(0x2013);
    const json = validJson();
    json.intro = `Un test ${emDash} puis ${enDash} et 2027${enDash}2028.`;
    const edition = briefTemplate.validate(json, ctx());
    expect(edition.intro).toBe("Un test, puis, et 2027-2028.");
  });
});

describe("briefTemplate.maxOutputTokens", () => {
  it("ajoute la carte des flux à la base de l'editorial, dans les bornes 4000 à 12000", () => {
    expect(expectedOutputTokensForBriefSections(FULL_SECTIONS)).toBe(900 + 1700 + 1300 + 1200 + 250 + 1000 + 300);
    expect(briefTemplate.maxOutputTokens(ctx())).toBeLessThanOrEqual(12000);
    expect(briefTemplate.maxOutputTokens(ctx(["radar"]))).toBeGreaterThanOrEqual(4000);
  });
});

describe("briefTemplate.outputSpec", () => {
  it("décrit oneliner, stage, sides et flows, sans tiret cadratin", () => {
    const spec = briefTemplate.outputSpec(ctx());
    expect(spec).toContain('"oneliner"');
    expect(spec).toContain('"sides"');
    expect(spec).toContain('"flows"');
    expect(spec).toContain("150 a 250 mots");
    expect(spec).not.toContain(String.fromCharCode(0x2014));
  });

  it("garde l'étage « En 1 minute » court et pousse à recenser tous les flux", () => {
    const spec = briefTemplate.outputSpec(ctx());
    // Trois brèves, et des accroches qui disent le fait sans reprendre le pari.
    expect(spec).toContain("signal contient EXACTEMENT 3 items");
    expect(spec).toContain("25 mots au maximum");
    expect(spec).toContain("ne reprends jamais le takeaway");
    // Le premier dry-run réel n'avait produit qu'un flux sur une édition qui en contenait quatre.
    expect(spec).toContain("TOUTES les relations acheteur vers fournisseur");
    expect(spec).toContain("2 a 6 mots");
  });
});

describe("splitFirstSentence", () => {
  it("coupe après la première phrase, pas sur une initiale", () => {
    expect(splitFirstSentence("Le U.S. Army bouge. La suite.")).toEqual(["Le U.S. Army bouge.", "La suite."]);
    expect(splitFirstSentence("Une seule phrase")).toEqual(["Une seule phrase", ""]);
  });
});

describe("briefTemplate.renderEmail", () => {
  const sample = () => sampleBriefEdition("fr", FULL_SECTIONS);

  it("rend les étages dans l'ordre de la maquette", () => {
    const html = render(sample());
    const order = [
      "Choisis ta profondeur",
      'id="etage-1"',
      "En 1 minute",
      'id="etage-2"',
      "Le Signal",
      "Le Chiffre",
      'id="etage-3"',
      ">Qui paie quoi</p>",
      "La Reco",
      "Le mot de la semaine",
      "Newsletter Studio",
    ];
    const positions = order.map((needle) => html.indexOf(needle));
    positions.forEach((pos, i) => expect(pos, order[i]).toBeGreaterThan(-1));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("ne rend pas une section absente du design", () => {
    const html = render(sample(), design(["radar", "deep_dive", "signal", "flows"]));
    expect(html).not.toContain("Le Chiffre");
    expect(html).not.toContain("La Reco");
    expect(html).toContain("4 fiches, 3 brèves");
    expect(html).not.toContain("le chiffre<");
  });

  it("sans flux : ni étage « Qui paie quoi » ni ligne dans le bloc profondeur, et 2 étages", () => {
    const html = render(sampleBriefEdition("fr", FULL_SECTIONS, { withFlows: false }));
    expect(html).not.toContain("Qui paie quoi");
    expect(html).not.toContain('id="etage-3"');
    expect(html).toContain("Étage 1 sur 2");
  });

  it("mentionne « estimation de la rédaction » pour un montant non vérifié, et pas pour un montant vérifié", () => {
    const edition: Edition = { subject: "s", intro: "i", flows: [{ ...flow(), stage: "contract", amount_verified: true }] as Edition["flows"] };
    expect(render(edition, design(["flows"]))).not.toContain("estimation de la rédaction");
    edition.flows![0].amount_verified = false;
    expect(render(edition, design(["flows"]))).toContain("estimation de la rédaction");
    delete edition.flows![0].amount_verified;
    expect(render(edition, design(["flows"]))).toContain("estimation de la rédaction");
  });

  it("marque aussi une comparaison non vérifiée, et dessine les barres en largeur %", () => {
    const edition: Edition = {
      subject: "s",
      intro: "i",
      flows: [
        {
          ...flow(),
          stage: "contract",
          amount_verified: true,
          compare: [
            { label: "Le flux", value: "50 M€", verified: true },
            { label: "Un repère", value: "100 M€" },
          ],
        },
      ] as Edition["flows"],
    };
    const html = render(edition, design(["flows"]));
    expect(html.match(/estimation de la rédaction/g)).toHaveLength(1);
    expect(html).toContain('width="50%"');
    expect(html).toContain('width="100%" height="14"');
  });

  it("images désactivées : aucune balise img", () => {
    const edition = sample();
    for (const it of edition.radar || []) it.image_url = "https://cdn.example.com/a.jpg";
    expect(render(edition)).toContain("<img");
    expect(render(edition, design(FULL_SECTIONS, { images: false }))).not.toContain("<img");
  });

  it("échappe un titre piégé", () => {
    const edition = sample();
    edition.radar![0].title = '<script>alert("x")</script>';
    const html = render(edition);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("ne contient aucun tiret cadratin ni demi-cadratin, même venu du nom de la veille", () => {
    const emDash = String.fromCharCode(0x2014);
    const enDash = String.fromCharCode(0x2013);
    const html = briefTemplate.renderEmail({
      edition: sample(),
      design: design(FULL_SECTIONS, { title: null }),
      subscriptionName: `Veille ${emDash} mobilité ${enDash} hebdo`,
      dateLabel: "Lundi",
      language: "fr",
    });
    expect(html).not.toContain(emDash);
    expect(html).not.toContain(enDash);
  });

  it("embarque la palette sombre, l'empilement mobile et les polices avec repli", () => {
    const html = render(sample());
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain("@media (prefers-color-scheme: dark)");
    expect(html).toContain("@media (max-width: 480px)");
    expect(html).toContain("fonts.googleapis.com");
    expect(html).toContain("Georgia");
    expect(html).not.toMatch(/display:\s*(flex|grid)|position:\s*absolute/);
  });

  it("rend les libellés en anglais", () => {
    const html = render(sampleBriefEdition("en", FULL_SECTIONS), design(), "en");
    expect(html).toContain("Pick your depth");
    expect(html).toContain("Who pays whom");
  });
});

describe("briefTemplate.renderSlack", () => {
  it("donne l'étage « En 1 minute » puis « Qui paie quoi » en texte", () => {
    const payload = briefTemplate.renderSlack({
      edition: sampleBriefEdition("fr", FULL_SECTIONS),
      design: design(),
      subscriptionName: "Veille",
      dateLabel: "Lundi",
      language: "fr",
    });
    const text = JSON.stringify(payload.blocks);
    expect(payload.text).toBe("Bus électriques : les villes passent du test à la commande");
    expect(text).toContain("En 1 minute");
    expect(text).toContain("Qui paie quoi");
    expect(text.indexOf("En 1 minute")).toBeLessThan(text.indexOf("Qui paie quoi"));
    expect(payload.blocks.length).toBeLessThanOrEqual(50);
  });

  it("sans flux, pas de bloc « Qui paie quoi »", () => {
    const payload = briefTemplate.renderSlack({
      edition: sampleBriefEdition("fr", FULL_SECTIONS, { withFlows: false }),
      design: design(),
      subscriptionName: "Veille",
      dateLabel: "Lundi",
      language: "fr",
    });
    expect(JSON.stringify(payload.blocks)).not.toContain("Qui paie quoi");
  });
});
