/**
 * Éditions d'exemple : aperçu visuel (`scripts/preview-email.ts`) et tests.
 * Contenu inventé mais plausible (thématique fintech/IA), URLs sur
 * `example.com`, jamais d'appel réseau ni de donnée réelle.
 */

import type { Language } from "./i18n";
import type { DeepDive, Edition, EditionItem, Flow, NumberHighlight, Pick as PickItem, SectionId } from "./types";

type EditorialPool = {
  subject: string;
  preheader: string;
  intro: string;
  radar: EditionItem[];
  deep_dive: DeepDive;
  signal: EditionItem[];
  number: NumberHighlight;
  pick: PickItem;
  outro: string;
};

function poolFr(): EditorialPool {
  return {
    subject: "Stripe muscle son offre de trésorerie pour les PME",
    preheader: "Aussi cette semaine : la BCE temporise, et Klarna prépare son introduction en bourse.",
    intro:
      "Cette semaine, l'infrastructure de paiement continue de grignoter le terrain des banques traditionnelles, pendant que les régulateurs avancent à pas comptés. Pour un profil comme le tien, ça change surtout la vitesse à laquelle tes concurrents peuvent lancer de nouveaux produits financiers. Voici les trois signaux à capter cette semaine.",
    radar: [
      {
        tag: "fintech",
        title: "Stripe lance un compte de trésorerie rémunéré pour les PME européennes",
        summary:
          "Le produit combine un compte multi-devises et un rendement quotidien sur les soldes non utilisés. Il cible en priorité les entreprises qui facturent déjà via Stripe.",
        takeaway:
          "Si ta stack de paiement repose sur Stripe, ce produit peut remplacer une partie de ta trésorerie bancaire classique sans intégration supplémentaire.",
        url: "https://example.com/stripe-tresorerie-pme",
        source: "The Fintech Times",
        image_url: null,
      },
      {
        tag: "regulation",
        title: "La BCE maintient ses taux directeurs, deuxième trimestre de suite",
        summary:
          "Le conseil des gouverneurs évoque une inflation encore trop instable pour desserrer sa politique monétaire, malgré la pression de plusieurs gouvernements de la zone euro.",
        takeaway:
          "Les conditions de financement restent tendues au moins jusqu'au prochain comité : à intégrer si un tour de table est prévu ce semestre.",
        url: "https://example.com/bce-taux-inchanges",
        source: "Les Echos",
        image_url: null,
      },
      {
        tag: "ia",
        title: "Klarna vise 90 % de support client automatisé d'ici la fin de l'année",
        summary:
          "L'entreprise suédoise détaille les gains obtenus depuis le déploiement de son agent conversationnel, tout en admettant avoir dû réembaucher une partie des équipes supprimées trop vite.",
        takeaway:
          "Un rappel utile avant de réduire une équipe support sur la promesse d'un agent IA : mesurer d'abord la qualité perçue, pas seulement le coût.",
        url: "https://example.com/klarna-support-ia",
        source: "Reuters",
        image_url: null,
      },
    ],
    deep_dive: {
      tag: "fintech",
      title: "Klarna vise enfin son introduction en bourse : ce que révèle son prospectus",
      url: "https://example.com/klarna-ipo-prospectus",
      source: "Financial Times",
      image_url: null,
      parts: [
        {
          heading: "Le calendrier",
          body: "Klarna a déposé une nouvelle version de son prospectus, avec une cotation visée avant la fin de l'année. L'entreprise avait déjà tenté sa chance en 2025, avant de reporter face à la volatilité des marchés.",
        },
        {
          heading: "Ce que montrent les chiffres",
          body: "Le volume de paiements traité progresse de 22 % sur un an, porté par l'Amérique du Nord. La rentabilité, elle, reste fragile : les provisions pour impayés augmentent plus vite que les revenus.",
        },
        {
          heading: "Pourquoi maintenant",
          body: "La fenêtre de marché pour les introductions en bourse fintech s'est rouverte ces derniers mois, avec plusieurs opérations bien accueillies. Klarna cherche à en profiter avant qu'elle ne se referme.",
        },
      ],
      in_short:
        "Klarna avance vers une cotation avant la fin de l'année, avec une croissance solide mais une rentabilité qui reste à démontrer aux investisseurs publics.",
    },
    signal: [
      {
        tag: "crypto",
        title: "Une banque régionale allemande teste le règlement en stablecoin pour ses clients entreprises",
        summary: "Le programme pilote reste limité à une dizaine de clients, mais marque une première pour une banque traditionnelle du pays.",
        url: "https://example.com/banque-allemande-stablecoin",
        source: "Handelsblatt",
        image_url: null,
      },
      {
        tag: "tech",
        title: "Un fonds souverain du Golfe augmente sa participation dans deux scale-ups fintech européennes",
        summary: "L'opération reste discrète, sans communiqué officiel des deux parties.",
        url: "https://example.com/fonds-golfe-participation",
        source: "Bloomberg",
        image_url: null,
      },
      {
        tag: "regulation",
        title: "Le régulateur britannique consulte sur l'usage de l'IA dans le scoring de crédit",
        summary: "Les réponses sont attendues avant la fin du trimestre.",
        url: "https://example.com/fca-consultation-ia-scoring",
        source: "FCA",
        image_url: null,
      },
    ],
    number: {
      value: "22 %",
      label: "croissance du volume de paiements Klarna sur un an",
      context: "Une progression tirée par l'Amérique du Nord, où l'entreprise cherche à compenser un marché européen plus mature.",
      url: "https://example.com/klarna-ipo-prospectus",
      source: "Financial Times",
    },
    pick: {
      title: "Payments 2026 : le rapport annuel sur les infrastructures de paiement",
      kind: "rapport",
      why: "Une synthèse dense mais claire sur l'état des rails de paiement dans le monde, utile pour situer où se joue la bataille de l'infrastructure.",
      url: "https://example.com/rapport-paiements-2026",
      source: "Banque des règlements internationaux",
    },
    outro: "Bonne semaine, et à bientôt pour la prochaine édition.",
  };
}

function poolEn(): EditorialPool {
  return {
    subject: "Stripe muscles up treasury for small businesses",
    preheader: "Also this week: the Fed holds steady, and Klarna files for its IPO.",
    intro:
      "This week, payment infrastructure keeps eating into traditional banks' territory, while regulators move at a cautious pace. For a profile like yours, this mostly changes how fast your competitors can ship new financial products. Here are the three signals worth catching this week.",
    radar: [
      {
        tag: "fintech",
        title: "Stripe launches an interest-bearing treasury account for small businesses",
        summary:
          "The product combines a multi-currency account with daily yield on idle balances. It primarily targets businesses that already invoice through Stripe.",
        takeaway:
          "If your payment stack already runs on Stripe, this product could replace part of your traditional banking treasury without extra integration work.",
        url: "https://example.com/stripe-treasury-smb",
        source: "The Fintech Times",
        image_url: null,
      },
      {
        tag: "regulation",
        title: "The Fed holds rates steady for a second straight quarter",
        summary:
          "The committee cited inflation still too unstable to ease policy, despite pressure from several member economies.",
        takeaway:
          "Financing conditions stay tight at least until the next meeting: worth factoring in if a raise is planned this half.",
        url: "https://example.com/fed-holds-rates",
        source: "Reuters",
        image_url: null,
      },
      {
        tag: "ai",
        title: "Klarna targets 90% automated customer support by year end",
        summary:
          "The Swedish company detailed gains from its conversational agent rollout, while admitting it had to rehire part of the team it cut too fast.",
        takeaway:
          "A useful reminder before cutting a support team on the promise of an AI agent: measure perceived quality first, not just cost.",
        url: "https://example.com/klarna-ai-support",
        source: "Reuters",
        image_url: null,
      },
    ],
    deep_dive: {
      tag: "fintech",
      title: "Klarna's IPO filing: what the prospectus actually shows",
      url: "https://example.com/klarna-ipo-prospectus-en",
      source: "Financial Times",
      image_url: null,
      parts: [
        {
          heading: "The timeline",
          body: "Klarna filed an updated prospectus, targeting a listing before year end. The company already tried once in 2025, before pulling back amid market volatility.",
        },
        {
          heading: "What the numbers show",
          body: "Payment volume grew 22% year over year, led by North America. Profitability stays fragile though: bad debt provisions are growing faster than revenue.",
        },
        {
          heading: "Why now",
          body: "The market window for fintech IPOs has reopened in recent months, with several well-received listings. Klarna is trying to catch that window before it closes.",
        },
      ],
      in_short:
        "Klarna is moving toward a listing before year end, with solid growth but profitability it still has to prove to public market investors.",
    },
    signal: [
      {
        tag: "crypto",
        title: "A German regional bank pilots stablecoin settlement for corporate clients",
        summary: "The pilot stays limited to a handful of clients, but marks a first for a traditional bank in the country.",
        url: "https://example.com/german-bank-stablecoin",
        source: "Handelsblatt",
        image_url: null,
      },
      {
        tag: "tech",
        title: "A Gulf sovereign fund increases its stake in two European fintech scale-ups",
        summary: "The deal stays quiet, with no official statement from either side.",
        url: "https://example.com/gulf-fund-stake",
        source: "Bloomberg",
        image_url: null,
      },
      {
        tag: "regulation",
        title: "UK regulator opens consultation on AI use in credit scoring",
        summary: "Responses are due before the end of the quarter.",
        url: "https://example.com/fca-ai-scoring-consultation",
        source: "FCA",
        image_url: null,
      },
    ],
    number: {
      value: "22%",
      label: "growth in Klarna's payment volume year over year",
      context: "A gain led by North America, where the company is trying to offset a more mature European market.",
      url: "https://example.com/klarna-ipo-prospectus-en",
      source: "Financial Times",
    },
    pick: {
      title: "Payments 2026: the annual report on global payment infrastructure",
      kind: "report",
      why: "A dense but clear overview of where payment rails stand worldwide, useful to place where the infrastructure battle really happens.",
      url: "https://example.com/payments-report-2026",
      source: "Bank for International Settlements",
    },
    outro: "Have a good week, see you in the next edition.",
  };
}

/** Édition d'exemple, générique et plausible, pour l'aperçu et les tests. */
export function sampleEdition(language: Language, sections: SectionId[]): Edition {
  return sampleFromPool(language === "fr" ? poolFr() : poolEn(), sections);
}

function sampleFromPool(pool: EditorialPool, sections: SectionId[]): Edition {
  const has = (id: SectionId) => sections.includes(id);

  const edition: Edition = {
    subject: pool.subject,
    preheader: pool.preheader,
    intro: pool.intro,
    outro: pool.outro,
  };
  if (has("radar")) edition.radar = pool.radar;
  if (has("deep_dive")) edition.deep_dive = pool.deep_dive;
  if (has("signal")) edition.signal = pool.signal;
  if (has("number")) edition.number = pool.number;
  if (has("pick")) edition.pick = pool.pick;
  return edition;
}

// ─────────────────────────────────────────────────────────────────────────
// Édition d'exemple du template brief : thème neutre (mobilité électrique),
// avec les champs propres au brief (oneliner, stade, pour et contre, flux).
// Entreprises fictives, URLs sur `example.com`.
// ─────────────────────────────────────────────────────────────────────────

type BriefPool = EditorialPool & { flows: Flow[] };

function briefPoolFr(): BriefPool {
  return {
    subject: "Bus électriques : les villes passent du test à la commande",
    preheader: "Aussi : Bruxelles veut des bornes rapides partout, et les vélos-cargos lèvent 25 M€.",
    intro:
      "Cette semaine, une métropole a commandé plus de bus électriques que toute sa région l'an dernier. Le signe que le marché sort de la phase pilote : pour qui vend des briques logicielles aux opérateurs, la fenêtre s'ouvre maintenant, pas dans trois ans.",
    radar: [
      {
        tag: "transport public",
        title: "Lille commande 60 bus électriques, maintenance des batteries comprise",
        summary:
          "La métropole a notifié un marché de 60 bus électriques livrables d'ici 2028. Le contrat inclut la maintenance des batteries sur huit ans, une première pour un réseau de cette taille.",
        takeaway:
          "La maintenance pèse presque autant que les véhicules : c'est là que se loge la marge des fournisseurs de supervision.",
        oneliner: "Le contrat inclut la maintenance des batteries sur huit ans, une première pour un réseau de cette taille.",
        stage: "contract",
        stage_note: "marché notifié, premières livraisons en 2027",
        url: "https://example.com/lille-bus-electriques",
        source: "La Voix du Nord",
        image_url: null,
      },
      {
        tag: "recharge",
        title: "Bruxelles veut une borne rapide tous les 60 km sur les grands axes",
        summary:
          "La Commission propose de financer un maillage de bornes rapides, avec un appel à projets au printemps. Le montant n'est pas encore arrêté.",
        takeaway:
          "Tant que l'enveloppe n'est pas votée, c'est une intention : les opérateurs de recharge vont surtout se positionner.",
        oneliner: "Le montant n'est pas encore arrêté.",
        stage: "announced",
        stage_note: "proposition, sans budget voté",
        url: "https://example.com/bruxelles-bornes-rapides",
        source: "Euractiv",
        image_url: null,
      },
      {
        tag: "logistique",
        title: "Un opérateur de vélos-cargos lève 25 M€ pour cinq nouvelles villes",
        summary:
          "Cargoline lève 25 M€ auprès de deux fonds européens. Le service tourne déjà dans trois villes et vise cinq de plus d'ici fin 2027.",
        takeaway:
          "La livraison du dernier kilomètre devient un marché d'infrastructure : les villes vont devoir arbitrer l'espace des quais de livraison.",
        stage: "production",
        stage_note: "service en exploitation dans trois villes",
        url: "https://example.com/cargoline-levee",
        source: "Maddyness",
        image_url: null,
      },
    ],
    deep_dive: {
      tag: "énergie",
      title: "Batteries de seconde vie : filière d'avenir ou recyclage déguisé ?",
      url: "https://example.com/batteries-seconde-vie",
      source: "Les Echos",
      image_url: null,
      oneliner: "Une batterie à 70 % de sa capacité vaut-elle encore de l'argent ?",
      stage: "prototype",
      stage_note: "prototype financé sur deux sites pilotes",
      parts: [
        {
          heading: "Le fait",
          body: "Un consortium d'énergéticiens lance un prototype de stockage construit avec des batteries de bus usagées. Les premières unités alimenteront deux dépôts aux heures de pointe, pour prouver qu'une batterie à 70 % de sa capacité vaut encore de l'argent.",
        },
        {
          heading: "Ce qui reste à prouver",
          body: "Le coût du tri et des tests des cellules décidera de tout. Si chaque batterie doit être démontée et contrôlée à la main, l'économie disparaît.",
        },
      ],
      sides: {
        for: [
          "Une batterie de bus garde souvent 70 % de sa capacité après dix ans.",
          "Le stockage fixe tolère des cellules moins performantes qu'un véhicule.",
        ],
        against: [
          "Le tri et le test des cellules coûtent encore cher.",
          "Le prix des batteries neuves baisse plus vite que prévu.",
        ],
      },
      takeaway:
        "Je parie que la filière tiendra d'abord chez les exploitants de flottes, qui connaissent l'historique de chaque batterie, bien avant le marché grand public.",
      in_short:
        "La seconde vie des batteries est rentable seulement si leur historique est connu. Les flottes de bus ont cet avantage : c'est par elles que la filière démarrera.",
    },
    signal: [
      {
        tag: "rail",
        title: "Le fret ferroviaire teste des locomotives à batterie sur les lignes non électrifiées",
        summary: "Deux opérateurs lancent un essai de six mois sur des lignes régionales. Les résultats décideront d'une commande plus large.",
        stage: "prototype",
        url: "https://example.com/fret-batterie",
        source: "Rail Journal",
        image_url: null,
      },
      {
        tag: "réglementation",
        title: "Les zones à faibles émissions se durcissent dans quatre métropoles",
        summary: "Les véhicules les plus anciens seront interdits dès janvier. Les artisans obtiennent un délai d'un an.",
        oneliner: "Les véhicules les plus anciens seront interdits dès janvier.",
        stage: "announced",
        url: "https://example.com/zfe-durcissement",
        source: "Le Monde",
        image_url: null,
      },
      {
        tag: "données",
        title: "Un éditeur ouvre les données de fréquentation de ses réseaux",
        summary: "Les données anonymisées de dix réseaux de bus deviennent accessibles aux chercheurs et aux start-up.",
        url: "https://example.com/donnees-frequentation",
        source: "Mobilités Magazine",
        image_url: null,
      },
    ],
    number: {
      value: "60",
      label: "bus électriques commandés par la métropole lilloise",
      context: "C'est environ un dixième de son parc actuel. La commande est étalée sur trois ans.",
      url: "https://example.com/lille-bus-electriques",
      source: "La Voix du Nord",
    },
    flows: [
      {
        buyer: "Métropole de Lille",
        buyer_role: "réseau de transport public",
        nature: "bus électriques et maintenance",
        amount: "48 M€",
        amount_verified: true,
        stage: "contract",
        suppliers: [
          { name: "Voltabus", role: "les véhicules" },
          { name: "Cellia", role: "la maintenance des batteries" },
        ],
        url: "https://example.com/lille-bus-electriques",
        source: "La Voix du Nord",
      },
      {
        buyer: "Commission européenne",
        buyer_role: "appel à projets au printemps",
        nature: "un réseau de bornes rapides",
        stage: "announced",
        suppliers: [{ name: "Opérateurs de recharge", role: "candidats à l'appel à projets" }],
        url: "https://example.com/bruxelles-bornes-rapides",
        source: "Euractiv",
      },
      {
        buyer: "Deux fonds européens",
        buyer_role: "capital-risque",
        nature: "une levée de fonds",
        amount: "25 M€",
        amount_verified: true,
        stage: "production",
        suppliers: [{ name: "Cargoline", role: "vélos-cargos en libre-service" }],
        compare: [
          { label: "La levée de Cargoline", value: "25 M€", verified: true },
          { label: "Le marché des 60 bus de Lille", value: "48 M€", verified: false },
        ],
        url: "https://example.com/cargoline-levee",
        source: "Maddyness",
      },
    ],
    pick: {
      title: "Le baromètre annuel de la mobilité électrique",
      kind: "rapport",
      why: "Une synthèse claire des immatriculations, des bornes installées et des commandes publiques, utile pour situer chaque annonce de la semaine.",
      url: "https://example.com/barometre-mobilite",
      source: "Observatoire de la mobilité",
    },
    outro: "Piste à creuser : la maintenance prédictive des batteries de flottes, vendue au kilomètre plutôt qu'à la licence.",
  };
}

function briefPoolEn(): BriefPool {
  return {
    subject: "Electric buses: cities move from pilots to orders",
    preheader: "Also: Brussels wants fast chargers everywhere, and cargo bikes raise €25m.",
    intro:
      "This week, one metro area ordered more electric buses than its whole region did last year. A sign the market is leaving the pilot phase: for anyone selling software to operators, the window opens now, not in three years.",
    radar: [
      {
        tag: "public transport",
        title: "Lille orders 60 electric buses, battery maintenance included",
        summary:
          "The metro area awarded a contract for 60 electric buses delivered by 2028. It includes eight years of battery maintenance, a first for a network this size.",
        takeaway: "Maintenance weighs almost as much as the vehicles: that is where monitoring software vendors make their margin.",
        oneliner: "It includes eight years of battery maintenance, a first for a network this size.",
        stage: "contract",
        stage_note: "contract awarded, first deliveries in 2027",
        url: "https://example.com/lille-electric-buses",
        source: "La Voix du Nord",
        image_url: null,
      },
      {
        tag: "charging",
        title: "Brussels wants a fast charger every 60 km on major roads",
        summary: "The Commission proposes to fund a fast-charging grid, with a call for projects in spring. The amount is not set yet.",
        takeaway: "Until the budget is voted, this is an intention: charging operators will mostly position themselves.",
        stage: "announced",
        stage_note: "proposal, no budget voted",
        url: "https://example.com/brussels-fast-chargers",
        source: "Euractiv",
        image_url: null,
      },
      {
        tag: "logistics",
        title: "A cargo bike operator raises €25m to reach five new cities",
        summary: "Cargoline raises €25m from two European funds. The service already runs in three cities and targets five more by end of 2027.",
        takeaway: "Last-mile delivery is turning into an infrastructure market: cities will have to arbitrate loading space.",
        stage: "production",
        stage_note: "service live in three cities",
        url: "https://example.com/cargoline-raise",
        source: "Sifted",
        image_url: null,
      },
    ],
    deep_dive: {
      tag: "energy",
      title: "Second-life batteries: a real industry or recycling in disguise?",
      url: "https://example.com/second-life-batteries",
      source: "Financial Times",
      image_url: null,
      stage: "prototype",
      stage_note: "funded prototype on two pilot sites",
      parts: [
        {
          heading: "The fact",
          body: "A group of utilities launches a storage prototype built from used bus batteries. The first units will power two depots at peak hours, to prove a battery at 70% capacity is still worth money.",
        },
        {
          heading: "What remains to prove",
          body: "The cost of sorting and testing cells will decide everything. If each battery has to be dismantled and checked by hand, the economics vanish.",
        },
      ],
      sides: {
        for: ["A bus battery often keeps 70% of its capacity after ten years.", "Stationary storage tolerates weaker cells than a vehicle does."],
        against: ["Sorting and testing cells is still expensive.", "New battery prices are falling faster than expected."],
      },
      takeaway:
        "My bet: the industry will first hold up with fleet operators, who know each battery's history, well before the consumer market.",
      in_short:
        "Second-life batteries pay off only when their history is known. Bus fleets have that edge: that is where the industry will start.",
    },
    signal: [
      {
        tag: "rail",
        title: "Rail freight tests battery locomotives on non-electrified lines",
        summary: "Two operators start a six-month trial on regional lines. Results will decide a larger order.",
        stage: "prototype",
        url: "https://example.com/battery-freight",
        source: "Rail Journal",
        image_url: null,
      },
      {
        tag: "regulation",
        title: "Low-emission zones tighten in four metro areas",
        summary: "The oldest vehicles will be banned from January. Tradespeople get a one-year delay.",
        stage: "announced",
        url: "https://example.com/lez-tightening",
        source: "Le Monde",
        image_url: null,
      },
      {
        tag: "data",
        title: "A software vendor opens ridership data from its networks",
        summary: "Anonymised data from ten bus networks becomes available to researchers and startups.",
        url: "https://example.com/ridership-data",
        source: "Mobility Magazine",
        image_url: null,
      },
    ],
    number: {
      value: "60",
      label: "electric buses ordered by the Lille metro area",
      context: "That is about a tenth of its current fleet. The order is spread over three years.",
      url: "https://example.com/lille-electric-buses",
      source: "La Voix du Nord",
    },
    flows: [
      {
        buyer: "Lille metro area",
        buyer_role: "public transport network",
        nature: "electric buses and maintenance",
        amount: "€48m",
        amount_verified: true,
        stage: "contract",
        suppliers: [
          { name: "Voltabus", role: "the vehicles" },
          { name: "Cellia", role: "battery maintenance" },
        ],
        url: "https://example.com/lille-electric-buses",
        source: "La Voix du Nord",
      },
      {
        buyer: "European Commission",
        buyer_role: "call for projects in spring",
        nature: "a fast-charging grid",
        stage: "announced",
        suppliers: [{ name: "Charging operators", role: "bidders in the call" }],
        url: "https://example.com/brussels-fast-chargers",
        source: "Euractiv",
      },
      {
        buyer: "Two European funds",
        buyer_role: "venture capital",
        nature: "a funding round",
        amount: "€25m",
        amount_verified: true,
        stage: "production",
        suppliers: [{ name: "Cargoline", role: "shared cargo bikes" }],
        compare: [
          { label: "Cargoline's round", value: "€25m", verified: true },
          { label: "Lille's 60-bus contract", value: "€48m", verified: false },
        ],
        url: "https://example.com/cargoline-raise",
        source: "Sifted",
      },
    ],
    pick: {
      title: "The annual electric mobility barometer",
      kind: "report",
      why: "A clear summary of registrations, chargers installed and public orders, useful to place each announcement of the week.",
      url: "https://example.com/mobility-barometer",
      source: "Mobility Observatory",
    },
    outro: "Worth digging: predictive battery maintenance for fleets, sold per kilometre rather than per licence.",
  };
}

/**
 * Édition d'exemple du template brief. `withFlows: false` retire la carte des
 * flux, pour vérifier le rendu d'une semaine sans mouvement d'argent.
 */
export function sampleBriefEdition(language: Language, sections: SectionId[], opts: { withFlows?: boolean } = {}): Edition {
  const pool = language === "fr" ? briefPoolFr() : briefPoolEn();
  const edition = sampleFromPool(pool, sections);
  if (sections.includes("flows") && opts.withFlows !== false) edition.flows = pool.flows;
  return edition;
}

// ─────────────────────────────────────────────────────────────────────────
// Fixture du test de non-régression du template classic.
//
// NE PAS MODIFIER son contenu : elle doit rester synchronisée avec le golden
// capturé AVANT le refactor, dans `__fixtures__/classic.golden.json` (sortie
// de `renderEmailHtml`/`renderSlackBlocks` d'origine sur ces mêmes données).
// ─────────────────────────────────────────────────────────────────────────

export const classicFixtureEdition: Edition = {
  subject: "OpenAI lève 6,6 milliards, la Fed hésite sur les taux",
  intro: "Une semaine chargée entre levées record et prudence monétaire : voici ce qu'il faut retenir.",
  items: [
    {
      tag: "ia",
      title: "OpenAI boucle un tour de table de 6,6 milliards de dollars",
      summary:
        "La valorisation grimpe à 157 milliards de dollars. Thrive Capital mène le tour, avec Microsoft en participation notable.",
      takeaway:
        "Pour un professionnel de la fintech, ce niveau de valorisation redéfinit les attentes de rentabilité des futurs tours IA.",
      url: "https://example.com/openai-levee-6-6-milliards",
      source: "TechCrunch",
    },
    {
      tag: "regulation",
      title: "La Fed maintient ses taux, prudence assumée",
      summary: "Le comité de politique monétaire évoque une inflation encore trop instable pour baisser les taux dès ce trimestre.",
      takeaway: "Les conditions de financement des startups fintech restent tendues au moins jusqu'au prochain comité.",
      url: "https://example.com/fed-taux-inchanges",
      source: "Reuters",
    },
    {
      tag: "fintech",
      title: "Stripe étend son offre de trésorerie aux PME européennes",
      summary: "",
      takeaway: "",
      url: "https://example.com/stripe-tresorerie-pme",
      source: "",
    },
  ],
  outro: "Bonne semaine, et à lundi prochain.",
};

export const classicFixtureContext = {
  subscriptionName: "Veille Fintech",
  dateLabel: "Lundi 21 septembre 2026",
  language: "fr",
};
