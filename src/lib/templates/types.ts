/**
 * Contrat des templates d'édition.
 *
 * Un template sépare le fond et la forme. Il dit au modèle QUELLES sections
 * remplir (la spec injectée dans le prompt), valide sa réponse, puis la met en
 * page. Le modèle ne produit jamais de HTML : le design ne peut donc ni casser
 * l'email ni servir de vecteur d'injection, et changer de template ne demande
 * aucune modification du moteur.
 */

export type TemplateId = "classic" | "editorial" | "brief";

/**
 * Sections des templates editorial et brief, dans leur ordre par défaut.
 * `flows` (« Qui paie quoi ») n'existe que dans le brief : l'editorial l'ignore.
 */
export type SectionId = "radar" | "deep_dive" | "signal" | "number" | "pick" | "flows";

/**
 * Stade réel d'un sujet ou d'un flux d'argent, du plus en amont au plus
 * concret : une annonce ou une intention, un prototype financé, un contrat
 * signé, une production en série. Liste fermée : toute autre valeur est
 * écartée à la validation.
 */
export type Stage = "announced" | "prototype" | "contract" | "production";

/** Réglages de mise en page d'une veille (colonne `subscriptions.design`). */
export type Design = {
  template: TemplateId;
  /** Couleur d'accent, au format #RRGGBB. */
  accent: string;
  /** Titre de l'en-tête. `null` : le nom de la veille. */
  title: string | null;
  /** Sections actives et leur ordre (templates editorial et brief). */
  sections: SectionId[];
  /** Afficher les images d'articles. */
  images: boolean;
};

/** Un article cité dans l'édition. */
export type EditionItem = {
  tag?: string;
  title: string;
  summary?: string;
  /**
   * Ce que l'article change pour CE lecteur. Classic : le « why it matters ».
   * Editorial : l'encadré sous chaque sujet du Radar.
   */
  takeaway?: string;
  url: string;
  source?: string;
  /** Rempli par le moteur après la génération, jamais par le modèle. */
  image_url?: string | null;
  /**
   * Brief : la ligne de l'étage « En 1 minute », une seule phrase reprise de
   * l'item lui-même. Absente : la première phrase du résumé la remplace.
   */
  oneliner?: string;
  /** Brief : le stade réel du sujet, affiché sur l'échelle « Où on en est ». */
  stage?: Stage;
  /** Brief : la nuance du stade en quelques mots (ex. « orientation de dépenses, sans contrat »). */
  stage_note?: string;
};

/** Le sujet approfondi des templates editorial et brief. */
export type DeepDive = EditionItem & {
  parts: Array<{ heading: string; body: string }>;
  /** Le résumé final, mis en valeur dans un encadré de couleur. */
  in_short: string;
  /**
   * Brief : les arguments pour et contre, 2 à 3 points chacun, présents
   * seulement quand le sujet s'y prête. Gardés seulement si les deux listes
   * ont au moins un point.
   */
  sides?: { for: string[]; against: string[] };
};

/**
 * Brief, « Qui paie quoi » : un mouvement d'argent ou de commande réellement
 * décrit dans un article, d'un acheteur vers un ou plusieurs fournisseurs.
 */
export type Flow = {
  /** Qui paie ou commande (un État, une agence, une entreprise). */
  buyer: string;
  /** Précision courte sur l'acheteur (sa tutelle, son programme). */
  buyer_role?: string;
  /** Ce qui est acheté ou financé, en quelques mots. */
  nature: string;
  /** Le montant tel qu'écrit dans l'article (ex. « 700 M€ max »), absent s'il n'y figure pas. */
  amount?: string;
  /**
   * Rempli par le moteur (`engine/verify.ts`), jamais par le modèle : vrai si
   * les nombres du montant figurent dans le titre ou le résumé de l'article.
   */
  amount_verified?: boolean;
  /** Le stade du flux, sur la même échelle que les sujets. */
  stage: Stage;
  /** Les fournisseurs ou bénéficiaires, 1 à 4, avec leur rôle facultatif. */
  suppliers: Array<{ name: string; role?: string }>;
  /**
   * Comparaison facultative pour saisir l'ordre de grandeur, rendue en barres
   * horizontales. `verified` est rempli par le moteur, comme `amount_verified`.
   */
  compare?: Array<{ label: string; value: string; verified?: boolean }>;
  /** L'article qui décrit ce flux : il doit faire partie des articles récupérés. */
  url: string;
  source?: string;
};

/** « Le Chiffre » : un nombre tiré d'un article, jamais inventé. */
export type NumberHighlight = {
  value: string;
  label: string;
  context: string;
  url?: string;
  source?: string;
};

/** « La Reco » : une lecture, un rapport ou un outil à ne pas manquer. */
export type Pick = {
  title: string;
  kind: string;
  why: string;
  url: string;
  source?: string;
};

/** L'édition produite par le modèle, commune à tous les templates. */
export type Edition = {
  subject: string;
  preheader?: string;
  intro: string;
  /** Template classic : la liste d'articles. */
  items?: EditionItem[];
  /** Templates editorial et brief : une clé par section active. */
  radar?: EditionItem[];
  deep_dive?: DeepDive;
  signal?: EditionItem[];
  number?: NumberHighlight;
  pick?: Pick;
  /** Template brief : les flux d'argent de l'édition (« Qui paie quoi »), 0 à 6. */
  flows?: Flow[];
  outro?: string;
};

/** Ce qu'un template doit savoir pour écrire sa spec et valider la réponse. */
export type SpecContext = {
  design: Design;
  channel: "email" | "slack";
  /** Code de langue de rédaction (`fr`, `en`...). */
  language: string;
};

/** Ce qu'un template reçoit pour mettre une édition en page. */
export type RenderContext = {
  edition: Edition;
  design: Design;
  /** Nom de la veille, utilisé quand `design.title` est vide. */
  subscriptionName: string;
  /** Date de l'édition, déjà formatée dans la langue de la veille. */
  dateLabel: string;
  language: string;
};

export type SlackPayload = { text: string; blocks: unknown[] };

export interface Template {
  id: TemplateId;
  /** Bloc « format de sortie et règles » injecté dans le prompt système. */
  outputSpec(ctx: SpecContext): string;
  /** Plafond de tokens de sortie, adapté à la longueur attendue. */
  maxOutputTokens(ctx: SpecContext): number;
  /** Valide la réponse déjà parsée en JSON. Lève une erreur explicite sinon. */
  validate(parsed: unknown, ctx: SpecContext): Edition;
  renderEmail(ctx: RenderContext): string;
  renderSlack(ctx: RenderContext): SlackPayload;
}
