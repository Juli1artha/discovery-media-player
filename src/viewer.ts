// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// Géométrie de la visionneuse : zoom, largeur de page, pagination, progression.
//
// Ce sont des calculs, pas du dessin — mais ils vivaient au milieu du DOM, mêlés à des
// `getBoundingClientRect()` et des `classList`, donc invérifiables. Chacune de ces règles a un
// motif précis, et certaines réparent un bug constaté : le décalage d'une page entre ce que
// montre le présentateur et ce que voit l'audience venait du choix de la bande de détection.
//
// Ici on ne mesure rien : les mesures sont fournies par l'appelant, qui seul connaît le DOM.

/** Bornes du zoom manuel. Au-delà, pdf.js rend des pages inutilisables (trop lourdes ou illisibles). */
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;

/** Proportion de repli d'une page quand le document n'a pas encore été mesuré (~A4 portrait). */
export const DEFAULT_ASPECT = 1.35;

/** Largeur minimale d'une page : en dessous, le texte n'est plus lisible sur téléphone. */
export const MIN_PAGE_WIDTH = 280;

/**
 * Réglages des deux observateurs de défilement. Ils ont des rôles DIFFÉRENTS, et les confondre
 * était le bug :
 *  - `PRERENDER` déclenche le rendu un peu avant que la page arrive (marge large) → défilement fluide ;
 *  - `CURRENT_PAGE` détermine la page RÉELLEMENT regardée, via une bande fine au centre du cadre.
 * Utiliser la marge de pré-rendu pour la page courante faisait considérer comme « courante » une
 * page encore à 500 px sous le pli — d'où une audience en retard d'une page sur le présentateur.
 */
export const PRERENDER_MARGIN = "500px 0px";
export const CURRENT_PAGE_MARGIN = "-48% 0px -48% 0px";

/** Zoom borné et arrondi au dixième — sans arrondi, les clics successifs dérivent (0.7999…). */
export function clampZoom(zoom: number): number {
  const rounded = Math.round((Number(zoom) || 0) * 10) / 10;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rounded));
}

/** Numéro de page ramené dans les bornes du document. Tolère `undefined`, `0`, une chaîne. */
export function clampPage(page: unknown, pageCount: number): number {
  const total = pageCount || 1;
  return Math.max(1, Math.min(total, Number(page) || 1));
}

/** Progression de lecture, en pourcentage entier. Sans document mesuré : 0. */
export function progressPercent(page: number, pageCount: number): number {
  if (!pageCount) return 0;
  return Math.round((clampPage(page, pageCount) / pageCount) * 100);
}

/** État des flèches du mode « une seule page ». */
export function arrowState(page: number, pageCount: number): { prevDisabled: boolean; nextDisabled: boolean } {
  return {
    prevDisabled: page <= 1,
    nextDisabled: !!pageCount && page >= pageCount,
  };
}

export interface FitInput {
  /** Largeur utile du cadre de défilement, hors marges. */
  containerWidth: number;
  /** Hauteur utile du cadre. Ignorée hors du mode « une seule page ». */
  containerHeight?: number;
  zoom?: number;
  /** Mode « une seule page » : la page doit tenir ENTIÈREMENT dans le cadre visible. */
  onePage?: boolean;
  /** Proportion hauteur/largeur de la première page, AVANT rotation du lecteur. */
  aspect?: number;
  /**
   * Rotation demandée par le lecteur, en degrés. La proportion est tournée avec elle : sans ça, une
   * page mise en paysage serait ajustée comme si elle était restée en portrait, et déborderait du
   * cadre exactement dans le mode où elle doit y tenir entière.
   */
  rotation?: number;
  /** Hauteur occultée par un panneau qui recouvre le bas du document (feuille mobile). */
  overlap?: number;
  /** Hauteur réservée à un bandeau (mode barre, lecteur guidé…). */
  reserve?: number;
  /**
   * Ajustement en défilement continu. `page` : chaque page tient ENTIÈRE dans la hauteur du cadre, et
   * le zoom s'applique par-dessus (#593). Absent ou `largeur` : la page suit la largeur du cadre.
   * Ignoré en mode « une seule page », qui a sa propre borne.
   */
  ajustement?: Ajustement;
  /**
   * Largeur maximale de la page AU ZOOM 1, en ajustement `largeur` : au-delà, une page portrait étirée ne montre plus
   * qu'une bande d'elle-même. Absente : aucune. Le zoom la dépasse, comme il dépasse la page entière.
   */
  largeurMax?: number;
  /** Respiration au-dessus et au-dessous de la page. Absente : celle de toujours (`BREATHING`). */
  respiration?: number;
}

/** Ce qu'une page remplit à l'ouverture : la largeur du cadre, ou le cadre entier. */
export type Ajustement = "largeur" | "page";

/** Respiration conservée sous et au-dessus de la page en mode « une seule page ». */
const BREATHING = 28;

/** Largeur de lecture : au-delà, une notice portrait s'élargit sans qu'on en lise davantage. */
export const LARGEUR_DE_LECTURE = 1100;

/**
 * Faut-il plafonner la largeur à l'ouverture ? Seulement quand c'est `auto` qui a choisi la largeur : un hôte qui
 * demande `fit=width` et un lecteur qui clique « Largeur » veulent la largeur, toute la largeur.
 */
export function plafondDeLecture(demande: unknown, ajustement: Ajustement): number | undefined {
  return demande === "auto" && ajustement === "largeur" ? LARGEUR_DE_LECTURE : undefined;
}

/**
 * Largeur à donner à une page.
 *
 * En défilement vertical, c'est simplement la largeur du cadre fois le zoom. En mode « une seule
 * page », la page doit tenir dans la HAUTEUR disponible : on la borne donc par ce que la hauteur
 * autorise, une fois retirés le panneau qui la recouvre et le bandeau réservé. Sans cette borne,
 * la page débordait sous la feuille de conversation et le lecteur ne voyait plus le bas.
 */
export function fitWidth(input: FitInput): number {
  const zoom = input.zoom ?? 1;
  const width = Math.max(MIN_PAGE_WIDTH, input.containerWidth || 900) * zoom;
  const respiration = input.respiration ?? BREATHING;
  if (!input.onePage) {
    if (input.ajustement !== "page") {
      const max = input.largeurMax;
      return max && max > 0 ? Math.min(width, Math.max(MIN_PAGE_WIDTH, max) * zoom) : width;
    }
    // ⚠️ LA HAUTEUR BORNE LA LARGEUR DE BASE, PAS LA LARGEUR ZOOMÉE — c'est toute la différence avec
    // le mode « une seule page » ci-dessous, qui borne après le zoom : là, zoomer n'agrandit rien et
    // le cadre ne défile plus. Un plan de lot ouvert pour en lire les cotes ne pourrait plus l'être.
    // Ici « 100 % » veut dire « la page entière », et 200 % la double, défilable.
    const base = Math.max(MIN_PAGE_WIDTH, input.containerWidth || 900);
    const aspect = aspectApresRotation(input.aspect, input.rotation);
    const available = (input.containerHeight || 600) - respiration - (input.overlap || 0) - (input.reserve || 0);
    const maxByHeight = available / aspect;
    // Même seuil d'abandon que plus bas, pour la même raison : un cadre presque fermé donnerait un
    // timbre-poste. Et jamais sous la largeur lisible.
    const borne = maxByHeight > 120 ? Math.max(MIN_PAGE_WIDTH, Math.min(base, maxByHeight)) : base;
    return borne * zoom;
  }

  const aspect = aspectApresRotation(input.aspect, input.rotation);
  const available = (input.containerHeight || 600) - respiration - (input.overlap || 0) - (input.reserve || 0);
  const maxByHeight = available / aspect;
  // Sous ce seuil la contrainte de hauteur produirait une page minuscule (panneau presque
  // plein écran) : on préfère une page trop haute qu'un timbre-poste illisible.
  return maxByHeight > 120 ? Math.min(width, maxByHeight) : width;
}

/** Écart ordinaire entre deux pages, en pixels (= `gap` de `#pages`). */
export const ECART_PAGES = 16;

/** En dessous, ce qui dépasse de la page suivante ne se lit pas comme une page : c'est un filet. */
export const DEPASSEMENT_LISIBLE = 24;

/**
 * L'écart à poser entre les pages pour qu'aucun filet de la suivante ne dépasse en bas du cadre.
 *
 * Constaté chez un hôte le 24/12/2026 : un A4 couché réglé sur la largeur laissait 18 px sous lui, soit l'écart de
 * 16 px puis 2 px de la page 2 — un liseret blanc sous une couverture crème. Selon la hauteur de la fenêtre, il
 * faisait de 0 à 34 px.
 *
 * ⚠️ ON ÉCARTE LES PAGES, ON NE RÉDUIT PAS LA PAGE : plus petite, elle en découvrirait davantage de la suivante, et
 * plus grande, elle sortirait du cadre. L'écart grandit juste assez pour pousser la suivante sous le bord.
 *
 * `hauteurElement` est la hauteur de la page AU ZOOM 1 : l'écart ne dépend donc pas du zoom, et l'ancrage du geste, qui
 * compte les écarts comme fixes, reste exact. La page peut être posée à `decalageHaut` (à l'ouverture) ou à ras du
 * cadre (après un saut de page) : l'écart rendu cache le filet dans les deux cas. `reserve` est la hauteur couverte par
 * une pastille flottante : ce qui passe dessous ne se lit pas non plus.
 */
export function ecartEntrePages(i: { hauteurCadre: unknown; hauteurElement: unknown; decalageHaut: unknown; reserve?: unknown }): number {
  const cadre = Number(i.hauteurCadre), page = Number(i.hauteurElement);
  if (!(cadre > 0) || !(page > 0)) return ECART_PAGES;
  const libre = Math.ceil(cadre - page);
  const haut = Math.max(0, Number(i.decalageHaut) || 0), reserve = Math.max(0, Number(i.reserve) || 0);
  return libre > ECART_PAGES && libre < haut + ECART_PAGES + DEPASSEMENT_LISIBLE + reserve ? libre : ECART_PAGES;
}

/**
 * L'ajustement d'ouverture, d'après `?fit=` et la première page (#593).
 *
 * - `page` / `width` : la demande de l'hôte, quel que soit le document ;
 * - `auto` : page entière pour une page paysage (proportion hauteur/largeur < 1) ou un document d'une
 *   seule page — un plan, une image —, largeur pour un portrait de plusieurs pages, qui se lit en
 *   faisant défiler ;
 * - absent ou inconnu : `largeur`, le comportement d'avant.
 *
 * ⚠️ L'HÔTE QUI NE DEMANDE RIEN NE VOIT AUCUN CHANGEMENT, et tout ce qui n'est pas dans la liste vaut
 * absence : c'est ce qui rend le réglage publiable sans prévenir personne. Un format inconnu (`NaN`,
 * document pas encore mesuré) ne fait jamais basculer `auto` : dans le doute, on garde l'ancien.
 */
export function ajustementInitial(demande: unknown, aspect: number, numPages: number): Ajustement {
  if (demande === "page") return "page";
  if (demande !== "auto") return "largeur";
  const a = Number(aspect);
  if (!(a > 0) || !(Number(numPages) >= 1)) return "largeur";
  return a < 1 || Number(numPages) === 1 ? "page" : "largeur";
}

/** Couleur moyenne d'une bande de pixels RGBA — sert à prolonger la page dans le fond de l'écran. */
export function averageColor(pixels: ArrayLike<number>): string {
  const count = pixels.length / 4;
  if (!count) return "rgb(0,0,0)";
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < pixels.length; i += 4) { r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; }
  return `rgb(${Math.round(r / count)},${Math.round(g / count)},${Math.round(b / count)})`;
}

/** Le nom du fichier fait foi : le type MIME n'est pas toujours renvoyé par le stockage. */
export function isImageDocument(fileName?: string | null, fileUrl?: string | null): boolean {
  return /[.](png|jpe?g|webp|gif|avif)($|[?])/i.test(String(fileName || fileUrl || ""));
}


// ── Lot 0 du chantier « trois gestes » : l'arithmétique, ici, pas dans le gabarit ──────────────
//
// ⚠️ CE QUI SUIT NE DESSINE RIEN ET NE MESURE RIEN, comme le reste de ce module. Le zoom au geste,
// la rotation et les vignettes ont tous besoin de calculs que le littéral de gabarit de
// `server/page-visionneuse.js` ne peut pas éprouver — un banc ne s'y exécute pas. Les écrire ici
// les rend testables sans navigateur, et c'est la seule raison pour laquelle ce module existe.

/** Rotations que la visionneuse sait poser. Tout le reste s'y ramène par arrondi au quart de tour. */
export const ROTATIONS = [0, 90, 180, 270] as const;

const nombreFini = (v: unknown, defaut = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : defaut;

/**
 * Rotation À PASSER à pdf.js, composée de celle du fichier et de celle demandée par le lecteur.
 *
 * ⚠️ ET C'EST UNE COMPOSITION, PAS UN REMPLACEMENT — LE PIÈGE EST DANS LA DOCUMENTATION DE PDF.JS.
 * `getViewport({rotation})` dit : « si omise, elle vaut la rotation de la page ». Donner une valeur
 * ABSOLUE écrase donc celle que porte le fichier. Or les documents numérisés en paysage portent très
 * couramment `/Rotate 90` : un « remettre à zéro » qui passerait 0 ne redresserait pas un document
 * de travers, il COUCHERAIT un document qui était droit. La rotation du fichier est le point de
 * départ, jamais une valeur à écraser.
 *
 * L'arrondi au quart de tour est délibéré : la spécification PDF impose un multiple de 90, des
 * fichiers réels ne la respectent pas, et un viewport oblique casserait la couche de texte.
 */
export function rotationEffective(intrinseque: unknown, demandee: unknown): number {
  const quarts = Math.round((nombreFini(intrinseque) + nombreFini(demandee)) / 90);
  return (((quarts % 4) + 4) % 4) * 90;
}

/**
 * Proportion hauteur/largeur d'une page une fois tournée.
 *
 * ⚠️ CE CALCUL GOUVERNE LE SUIVI DE LECTURE, PAS SEULEMENT L'AFFICHAGE. La proportion fixe la
 * hauteur des gabarits posés AVANT rendu ; ces gabarits fixent la longueur du document ; cette
 * longueur décide de la page que l'observateur d'intersection appelle « courante » — et c'est cette
 * page-là que le suivi enregistre. Une proportion non tournée à 90° fausse donc les statistiques
 * d'un partage, en silence et sans rien casser à l'écran.
 */
export function aspectApresRotation(aspect: unknown, rotation: unknown): number {
  const a = nombreFini(aspect, 0) > 0 ? (aspect as number) : DEFAULT_ASPECT;
  const r = rotationEffective(0, rotation);
  return r === 90 || r === 270 ? 1 / a : a;
}

export interface AncrageInput {
  /** Position de défilement AVANT le changement de zoom, en pixels. */
  defilement: { x: number; y: number };
  /** Point à garder immobile, en coordonnées du CADRE (curseur ou milieu des deux doigts). */
  point: { x: number; y: number };
  /** Taille visible du cadre de défilement. */
  cadre: { largeur: number; hauteur: number };
  /** Taille TOTALE du contenu avant le changement, marges comprises. */
  contenu: { largeur: number; hauteur: number };
  /**
   * Part du contenu qui NE GRANDIT PAS avec le zoom : marges du conteneur, espaces entre les pages.
   * ⚠️ Sans elle, le contenu est cru proportionnel au zoom alors qu'un document de cent pages porte
   * plus de mille cinq cents pixels d'espacements fixes — l'ancrage dérive d'autant vers le bas.
   */
  fixe?: { largeur: number; hauteur: number };
  /**
   * Part du fixe située AVANT le contenu qui grandit : la marge haute et gauche du conteneur.
   * ⚠️ ELLE NE SE COMPORTE PAS COMME LE RESTE DU FIXE, et la confondre coûtait 14,5 px — mesuré
   * dans Chromium sur un document de 40 pages. Les espaces ENTRE les pages sont proportionnels au
   * nombre de pages au-dessus du point visé, donc se comportent comme le contenu ; la marge du HAUT,
   * elle, arrive avant tout et ne bouge jamais. L'étirer avec le reste projetait le lecteur d'autant
   * plus bas qu'il était loin dans le document.
   */
  fixeDebut?: { largeur: number; hauteur: number };
  zoomAvant: number;
  zoomApres: number;
}

/**
 * Sur un axe : où faut-il défiler pour que le point visé ne bouge pas ?
 *
 * ⚠️ LA MARGE DE CENTRAGE EST LA MOITIÉ DU PROBLÈME. Le conteneur des pages est centré
 * (`align-items:center`, `min-width:100%`) : tant que le document est plus étroit que le cadre, il
 * flotte au milieu et le défilement vaut zéro. Une formule qui ignore ce décalage ancre correctement
 * un document zoomé et fait sauter un document dézoomé — c'est-à-dire exactement au moment où le
 * lecteur regarde la page entière.
 */
function ancrerUnAxe(
  defilement: number,
  point: number,
  cadre: number,
  contenu: number,
  fixe: number,
  debut: number,
  k: number,
): number {
  const partFixe = Math.min(Math.max(0, fixe), Math.max(0, contenu));
  const contenuApres = partFixe + Math.max(0, contenu - partFixe) * k;
  // On étire la COORDONNÉE par le rapport des tailles totales, pas par le zoom : les espacements ne
  // grandissent pas, donc le document grandit moins vite que le zoom, et un point situé au bas d'un
  // long document se retrouverait sinon bien plus bas qu'il ne doit.
  // Le rapport s'applique À PARTIR du début fixe : ce qui est avant lui ne bouge pas.
  const tete = Math.min(Math.max(0, debut), Math.max(0, contenu));
  const rapport = contenu - tete > 0 ? (contenuApres - tete) / (contenu - tete) : 1;
  const margeAvant = Math.max(0, (cadre - contenu) / 2);
  const coordonnee = point + defilement - margeAvant;
  const cible = tete + Math.max(0, coordonnee - tete) * rapport - point;
  // ⚠️ IL N'Y A PAS DE MARGE DE CENTRAGE « APRÈS », ET C'EST UNE DÉMONSTRATION, PAS UN OUBLI. La
  // symétrie appelle un `margeApres` ici ; il serait MORT. Cette marge n'est non nulle que si le
  // contenu reste plus étroit que le cadre — et dans ce cas la butée haute vaut zéro, donc la sortie
  // vaut zéro quoi qu'on ajoute. Les deux conditions s'excluent. Écrit d'abord avec, la mutation qui
  // le retirait a SURVÉCU au banc : c'est ce qui a mis le code mort en évidence, puis un balayage de
  // 195 840 combinaisons a confirmé zéro cas observable. Ne le rajoutez pas « pour la symétrie » :
  // il donnerait à lire un traitement qui n'a jamais lieu.
  return Math.min(Math.max(0, cible), Math.max(0, contenuApres - cadre));
}

/**
 * Position de défilement à poser APRÈS un changement de zoom pour que le point visé reste sous le
 * curseur ou entre les doigts.
 *
 * ⚠️ SANS ELLE, LE ZOOM ACTUEL DÉRIVE DÉJÀ — le pas de 0,2 des boutons le rend seulement supportable.
 * Au pincement, la dérive devient le défaut principal : l'œil suit le point qu'il vise, et le voir
 * fuir donne l'impression que la visionneuse résiste.
 */
export function ancrageApresZoom(input: AncrageInput): { x: number; y: number } {
  const avant = nombreFini(input.zoomAvant, 0);
  const apres = nombreFini(input.zoomApres, 0);
  const defilement = {
    x: nombreFini(input.defilement && input.defilement.x),
    y: nombreFini(input.defilement && input.defilement.y),
  };
  // Un zoom de départ nul ou absurde ne donne aucun rapport exploitable : on ne bouge rien plutôt
  // que de projeter le lecteur à une position inventée.
  if (avant <= 0 || apres <= 0) return defilement;

  const k = apres / avant;
  const fixe = input.fixe || { largeur: 0, hauteur: 0 };
  const debut = input.fixeDebut || { largeur: 0, hauteur: 0 };
  return {
    x: ancrerUnAxe(
      defilement.x,
      nombreFini(input.point && input.point.x),
      nombreFini(input.cadre && input.cadre.largeur),
      nombreFini(input.contenu && input.contenu.largeur),
      nombreFini(fixe.largeur),
      nombreFini(debut.largeur),
      k,
    ),
    y: ancrerUnAxe(
      defilement.y,
      nombreFini(input.point && input.point.y),
      nombreFini(input.cadre && input.cadre.hauteur),
      nombreFini(input.contenu && input.contenu.hauteur),
      nombreFini(fixe.hauteur),
      nombreFini(debut.hauteur),
      k,
    ),
  };
}

// ─── Fenêtre virtuelle : ce qui existe dans le DOM, et ce qui n'est qu'une hauteur ───────────────
//
// ⚠️ LE PRÉSENTATEUR CRÉAIT UN ÉLÉMENT PAR PAGE ET UN BOUTON PAR VIGNETTE, POUR TOUT LE DOCUMENT.
// Le rendu des canvas était déjà paresseux et borné (fenêtre glissante, budget de pixels) ; les
// GABARITS, eux, étaient tous là. Mesuré par un audit externe dans un Chrome réel : 10 000 pages →
// ~70 000 nœuds, 50 000 pages → ~450 000 nœuds, et une reconstruction au zoom de 2,4 s. Un document
// hostile n'a même pas besoin d'être lourd : il lui suffit d'être long.
//
// ⚠️ LE CALCUL EST PUR ET VIT ICI, PAS DANS LE GABARIT. C'est lui qui décide ce qui existe ; s'il
// se trompe, un lecteur voit un trou ou une page en double. Il s'éprouve donc seul, avec des
// nombres, et la campagne de mutations peut le retirer pour vérifier que le banc du gabarit le voit.
//
// Le modèle : par défaut, tous les éléments ont la MÊME hauteur estimée (celle de la première page,
// tournée) et le même écart. Ceux dans la fenêtre sont matérialisés, dans le flux ; avant et après, un
// espaceur porte la hauteur des absents.
//
// ⚠️ « UNE PAGE RENDUE PEUT DIFFÉRER UN PEU DE L'ESTIMATION, LE FLUX L'ABSORBE » — C'ÉTAIT FAUX DÈS QUE
// LES PAGES N'ONT PAS LA MÊME FORME. Retour d'un hôte le 19/12/2026 : une plaquette à couverture A4
// portrait et intérieur en doubles pages A3 paysage. Chaque double page qui se dessinait rétrécissait
// de MOITIÉ, et tout le document remontait d'autant ; oubliée deux pages plus loin, elle reprenait la
// hauteur de la couverture et tout redescendait. Au téléphone : des sauts de 264 à 528 px, mesurés
// dans Safari iOS et dans Chrome sans ancrage du défilement. Le flux n'absorbait rien : il TRANSMETTAIT.
// D'où la `colonne` : quand l'appelant connaît la hauteur de chaque élément, il la donne, et les
// positions deviennent des sommes cumulées au lieu d'un pas constant. Sans colonne, le calcul est
// exactement celui d'avant — c'est ce que les essais de ce fichier tiennent.

export interface FenetreInput {
  /** Position de défilement du conteneur (px). */
  debutVisible: number;
  /** Hauteur visible du conteneur (px). */
  hauteurVisible: number;
  /** Hauteur estimée d'un élément (px). */
  hauteurElement: number;
  /** Écart entre deux éléments (px). */
  ecart: number;
  /** Ce qui précède le premier élément dans le conteneur (px) — le padding. */
  decalageHaut: number;
  /** Nombre total d'éléments. */
  total: number;
  /** Éléments matérialisés en plus, de chaque côté du visible. */
  marge: number;
  /**
   * Facultative : les positions cumulées de `colonneDeHauteurs` quand les éléments n'ont pas tous la
   * même hauteur. Absente ou trop courte pour `total`, le pas constant de `hauteurElement` s'applique.
   */
  colonne?: ArrayLike<number>;
}

export interface Fenetre {
  /** Premier élément matérialisé (1-indexé), 0 si rien. */
  debut: number;
  /** Dernier élément matérialisé (1-indexé), 0 si rien. */
  fin: number;
  /** Hauteur de l'espaceur qui remplace les éléments avant `debut` (px). */
  avant: number;
  /** Hauteur de l'espaceur qui remplace les éléments après `fin` (px). */
  apres: number;
}

const entier = (v: unknown, defaut = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : defaut;
};

/** Le pas vertical d'un élément : sa hauteur et l'écart qui le suit. Jamais nul, sinon tout se superpose. */
export function pasVertical(hauteurElement: unknown, ecart: unknown): number {
  return Math.max(1, entier(hauteurElement, 1)) + Math.max(0, entier(ecart));
}

/**
 * La colonne des positions d'éléments de hauteurs différentes : `colonne[k]` est le haut de l'élément
 * `k + 1` compté depuis le haut du premier, et `colonne[total]` la longueur de toute la pile — chaque
 * élément suivi de son écart, comme le pas constant. `hauteurs[n]` est la hauteur de l'élément `n`
 * (1-indexé, la case 0 est ignorée) ; une hauteur absente, nulle ou non finie vaut `hauteurParDefaut`.
 * Avec des hauteurs toutes égales, `colonne[k] === k × pasVertical(…)` : le calcul d'avant, exactement.
 */
export function colonneDeHauteurs(
  hauteurs: ArrayLike<number | null | undefined>,
  total: number,
  hauteurParDefaut: number,
  ecart: number,
): Float64Array {
  const n = Math.max(0, Math.trunc(entier(total)));
  const ec = Math.max(0, entier(ecart));
  const parDefaut = Math.max(1, entier(hauteurParDefaut, 1));
  const colonne = new Float64Array(n + 1);
  for (let k = 1; k <= n; k += 1) {
    const h = Number(hauteurs[k]);
    colonne[k] = colonne[k - 1] + (Number.isFinite(h) && h > 0 ? Math.max(1, h) : parDefaut) + ec;
  }
  return colonne;
}

/** Une colonne utilisable pour `total` éléments, ou `null` : l'appelant retombe alors sur le pas constant. */
function colonnePour(c: ArrayLike<number> | undefined, total: number): ArrayLike<number> | null {
  return c && typeof c.length === "number" && c.length >= total + 1 ? c : null;
}

/** L'élément (1-indexé) qui contient la position `y` de la colonne ; au-delà de la pile, on prolonge au pas du dernier. */
function elementA(c: ArrayLike<number>, total: number, y: number): number {
  if (y < 0) return 0;
  if (y >= c[total]) {
    const dernier = Math.max(1, c[total] - c[total - 1]);
    return total + Math.floor((y - c[total]) / dernier) + 1;
  }
  // ⚠️ LE PREMIER k DONT LE HAUT DÉPASSE y, MOINS UN — l'équivalent exact de floor(y / pas) + 1 quand les
  // hauteurs sont égales. Une frontière (y pile au haut d'un élément) appartient à l'élément qui commence.
  let bas = 0, haut = total;              // invariant : c[bas] <= y < c[haut]
  while (haut - bas > 1) {
    const m = (bas + haut) >> 1;
    if (c[m] <= y) bas = m; else haut = m;
  }
  return bas + 1;
}

/** Position du haut de l'élément `n` (1-indexé) dans le conteneur, en px. */
export function positionDe(n: number, i: Pick<FenetreInput, "hauteurElement" | "ecart" | "decalageHaut" | "colonne">): number {
  const k = Math.max(1, Math.trunc(entier(n, 1))) - 1;
  const haut = Math.max(0, entier(i.decalageHaut));
  const c = i.colonne && i.colonne.length ? i.colonne : null;
  if (c && k < c.length) return haut + c[k];
  return haut + k * pasVertical(i.hauteurElement, i.ecart);
}

export function fenetreVirtuelle(i: FenetreInput): Fenetre {
  const total = Math.max(0, Math.trunc(entier(i.total)));
  if (total === 0) return { debut: 0, fin: 0, avant: 0, apres: 0 };
  const pas = pasVertical(i.hauteurElement, i.ecart);
  const marge = Math.max(0, Math.trunc(entier(i.marge)));
  const haut = Math.max(0, entier(i.decalageHaut));
  const y0 = Math.max(0, entier(i.debutVisible)) - haut;
  const y1 = y0 + Math.max(0, entier(i.hauteurVisible));
  // ⚠️ `floor` DES DEUX CÔTÉS, ET UN +1 POUR L'INDEX. Le premier élément dont le haut est sous
  // y0 est floor(y0/pas)+1 ; celui qui contient y1 est floor(y1/pas)+1. Un `ceil` d'un côté
  // laisserait un trou d'une page exactement sur une frontière — la classe de défaut que ce
  // calcul existe pour rendre visible.
  const c = colonnePour(i.colonne, total);
  const premier = c ? elementA(c, total, y0) : Math.floor(y0 / pas) + 1;
  const dernier = c ? elementA(c, total, y1) : Math.floor(y1 / pas) + 1;
  const debut = Math.min(total, Math.max(1, premier - marge));
  const fin = Math.max(debut, Math.min(total, dernier + marge));
  if (c) return { debut, fin, avant: c[debut - 1], apres: c[total] - c[fin] };
  return { debut, fin, avant: (debut - 1) * pas, apres: (total - fin) * pas };
}

/**
 * Combien d'éléments une fenêtre peut matérialiser au plus — la BORNE que le banc du gabarit
 * assert. Visible + marge des deux côtés, et deux frontières : un élément entamé en haut, un en bas.
 */
export function plafondFenetre(i: Pick<FenetreInput, "hauteurVisible" | "hauteurElement" | "ecart" | "marge">): number {
  const pas = pasVertical(i.hauteurElement, i.ecart);
  return Math.ceil(Math.max(0, entier(i.hauteurVisible)) / pas) + 2 + 2 * Math.max(0, Math.trunc(entier(i.marge)));
}

// ── Ce que le navigateur peut faire défiler ──────────────────────────────────────────────────
//
// ⚠️ LA VIRTUALISATION BORNE LE DOM, PAS LA GÉOMÉTRIE. Les espaceurs portent la hauteur de TOUTES
// les pages absentes, et Chrome plafonne la hauteur de défilement autour de 33 554 430 px
// (mesuré : 34 M, 40 M et 100 M demandés rendent 33 554 428 ou 33 554 432 selon la mise en page —
// on retient le plus BAS, une page comptée atteignable doit l'être). Au-delà, un `scrollTop` posé ne
// mène nulle part : à 200 % sur 1 440 px, une page fait ~3 900 px et la 8 615ᵉ est la dernière
// atteignable — la moitié d'un document de 10 000 pages est injoignable, et le nombre de nœuds,
// lui, reste parfaitement borné. Reproduit par un audit externe le 13/09 dans Chrome réel :
// « même nombre de nœuds à 50 000 pages » était vrai et incomplet.
//
// Le remède durable est un défilement segmenté (position logique en pages, segment physique de
// quelques milliers de pages, hauteur CSS tenue sous le plafond). En attendant, la visionneuse
// CALCULE la dernière page atteignable à la géométrie courante et le DIT au lecteur, plutôt que de
// le laisser défiler vers une page qui n'arrive jamais. Réduire le zoom rend des pages.
/** Hauteur de défilement maximale d'un conteneur dans Chrome (LayoutUnit), en px. */
export const PLAFOND_DEFILEMENT_PX = 33_554_428;

/**
 * La dernière page dont le HAUT ET LE BAS tiennent sous le plafond de défilement, à la géométrie
 * donnée — donc la dernière qu'un `scrollTop` peut présenter entière. Au plus `total`.
 */
export function pagesAtteignables(
  i: Pick<FenetreInput, "hauteurElement" | "ecart" | "decalageHaut" | "total" | "colonne">,
  plafond: number = PLAFOND_DEFILEMENT_PX,
): number {
  const total = Math.max(0, Math.trunc(entier(i.total)));
  if (total === 0) return 0;
  const c = colonnePour(i.colonne, total);
  if (c) {
    // Le bas de l'élément n est c[n] − écart : le dernier n dont le bas tient sous le plafond.
    const limite = Math.max(0, entier(plafond, PLAFOND_DEFILEMENT_PX)) - Math.max(0, entier(i.decalageHaut)) + Math.max(0, entier(i.ecart));
    if (c[1] > limite) return 1;                               // même la première déborde : elle reste la seule
    let bas = 1, haut = total + 1;                             // invariant : c[bas] <= limite < c[haut] (haut = total + 1 : au-delà)
    while (haut - bas > 1) {
      const m = (bas + haut) >> 1;
      if (c[m] <= limite) bas = m; else haut = m;
    }
    return bas;
  }
  const pas = pasVertical(i.hauteurElement, i.ecart);
  const h = Math.max(1, entier(i.hauteurElement, 1));
  const haut = Math.max(0, entier(i.decalageHaut));
  const place = Math.max(0, entier(plafond, PLAFOND_DEFILEMENT_PX)) - haut - h;
  if (place < 0) return 1;                                   // même la première déborde : elle reste la seule
  return Math.max(1, Math.min(total, Math.floor(place / pas) + 1));
}

// ── RECHERCHER DANS LE DOCUMENT (#612, L6a) ─────────────────────────────────────────────────────────────
//
// Les pages sont virtualisées : seules deux ou trois autour de la page courante ont une couche texte, et le
// « Rechercher » du navigateur ne voit qu'elles. On lit donc le texte de CHAQUE page une fois (`getTextContent`),
// et on cherche ici, sur les éléments de texte que pdf.js rend — les mêmes, dans le même ordre, que les `span` de
// sa couche texte (`TextLayer.textContentItemsStr`), pour que le surlignage retombe exactement.

/** Un élément de texte d'une page, tel que pdf.js le rend : sa chaîne, et s'il finit une ligne. */
export type ElementTexte = { str: string; eol?: boolean };
/** Une position dans les éléments d'une page : le rang de l'élément, et le décalage dans sa chaîne. */
export type PositionTexte = { element: number; decalage: number };
/** Une occurrence : sa page (à partir de 1), son début, et sa fin (exclue). */
export type Occurrence = { page: number; debut: PositionTexte; fin: PositionTexte };
export type ResultatRecherche = { occurrences: Occurrence[]; pagesSansTexte: number[]; tronque: boolean };

/** Le nombre d'occurrences au-delà duquel on s'arrête (et le dit) : un mot de deux lettres dans 400 pages. */
export const MAX_OCCURRENCES = 2000;

/**
 * La forme qu'on compare : minuscules, sans accents (« équipement » = « equipement »), ligatures dépliées
 * (« ﬁ » = « fi », fréquent dans les PDF), blancs repliés en un espace. `origine[i]` est l'indice, dans la
 * chaîne d'entrée, du caractère qui a produit le i-ième caractère de la sortie.
 */
export function normaliserRecherche(s: string): { texte: string; origine: number[] } {
  let texte = "";
  const origine: number[] = [];
  let blanc = false;
  const brut = String(s ?? "");
  for (let i = 0; i < brut.length; i++) {
    const c = brut[i];
    if (/\s/.test(c)) {
      if (!blanc) { texte += " "; origine.push(i); }
      blanc = true;
      continue;
    }
    blanc = false;
    const n = c.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const d of n) { texte += d; origine.push(i); }
  }
  return { texte, origine };
}

/** Une page sans un caractère visible : une image, le plus souvent (document numérisé). */
export function pageSansTexte(elements: readonly ElementTexte[]): boolean {
  return !elements.some((e) => /\S/.test(String(e?.str ?? "")));
}

/**
 * Cherche `requete` dans les pages (`pages[0]` = page 1). Les éléments d'une page sont mis bout à bout, un espace
 * après un élément qui finit une ligne : un mot coupé en deux éléments (« chauf » + « fage ») est trouvé, deux
 * lignes ne se collent pas. Une requête de moins de deux caractères ne cherche rien.
 */
export function chercherDansPages(pages: readonly (readonly ElementTexte[])[], requete: string, max: number = MAX_OCCURRENCES): ResultatRecherche {
  const pagesSansTexte: number[] = [];
  const occurrences: Occurrence[] = [];
  const q = normaliserRecherche(requete).texte.trim();
  let tronque = false;
  pages.forEach((elements, i) => {
    if (pageSansTexte(elements ?? [])) pagesSansTexte.push(i + 1);
  });
  if (q.length < 2) return { occurrences, pagesSansTexte, tronque };
  for (let i = 0; i < pages.length && !tronque; i++) {
    const elements = pages[i] ?? [];
    // La page à plat, et pour chaque caractère : son élément et son décalage dans la chaîne de l'élément.
    let plat = "";
    const ou: PositionTexte[] = [];
    elements.forEach((e, k) => {
      const str = String(e?.str ?? "");
      for (let d = 0; d < str.length; d++) { plat += str[d]; ou.push({ element: k, decalage: d }); }
      if (e?.eol) { plat += " "; ou.push({ element: k, decalage: str.length }); }
    });
    const { texte, origine } = normaliserRecherche(plat);
    let depuis = 0;
    for (;;) {
      const a = texte.indexOf(q, depuis);
      if (a < 0) break;
      const z = a + q.length - 1;                              // dernier caractère de l'occurrence
      const debut = ou[origine[a]];
      const dernier = ou[origine[z]];
      // La fin est EXCLUE : juste après le dernier caractère, dans le même élément.
      occurrences.push({ page: i + 1, debut: { ...debut }, fin: { element: dernier.element, decalage: dernier.decalage + 1 } });
      if (occurrences.length >= max) { tronque = true; break; }
      depuis = a + Math.max(1, q.length);
    }
  }
  return { occurrences, pagesSansTexte, tronque };
}

/** L'occurrence où commencer : la première à la page courante ou après, sinon la première du document. */
export function premiereOccurrenceDepuis(occurrences: readonly Occurrence[], page: number): number {
  if (!occurrences.length) return -1;
  const i = occurrences.findIndex((o) => o.page >= page);
  return i < 0 ? 0 : i;
}

/** « 3 à 9, 12 » : des numéros de page en plages, pour le dire en une ligne. */
export function plagesDePages(pages: readonly number[]): string {
  const tri = [...new Set(pages.filter((p) => Number.isInteger(p) && p > 0))].sort((a, b) => a - b);
  const morceaux: string[] = [];
  for (let i = 0; i < tri.length; i++) {
    let j = i;
    while (j + 1 < tri.length && tri[j + 1] === tri[j] + 1) j++;
    morceaux.push(j > i ? `${tri[i]} à ${tri[j]}` : String(tri[i]));
    i = j;
  }
  return morceaux.join(", ");
}

// ── LE SOMMAIRE DU DOCUMENT (#612, L6b) ─────────────────────────────────────────────────────────────────
//
// Les signets du PDF (`getOutline`) : un arbre de titres, chacun avec une destination que la page résout en numéro de
// page (`getDestination` / `getPageIndex`). Ici, la forme : l'arbre mis à plat, avec son niveau ; et ce qu'on montre
// comme entrée « courante ».

/** Un signet tel que pdf.js le rend (champs non garantis : le fichier peut être n'importe quoi). */
export type SignetBrut = { title?: unknown; dest?: unknown; items?: unknown };
/** Une entrée du sommaire à plat : son titre, son niveau (0 = racine), sa destination à résoudre. */
export type EntreeSommaire = { titre: string; niveau: number; dest: unknown };

/** Au-delà, on s'arrête : un sommaire de mille lignes n'aide plus personne, et le panneau doit s'ouvrir vite. */
export const MAX_ENTREES_SOMMAIRE = 500;
/** Le niveau le plus profond montré (0 = racine) : au-delà, les sous-sous-titres ne guident plus. */
export const NIVEAU_MAX_SOMMAIRE = 3;
const MAX_TITRE = 160;

/** Un titre lisible : caractères de contrôle retirés, blancs repliés, borné. Vide → « (sans titre) ». */
function titreDeSignet(t: unknown): string {
  // Les caractères de contrôle (un PDF en porte parfois dans ses titres) deviennent des espaces : par leur code, pas par
  // une expression rationnelle qui les contiendrait (no-control-regex).
  const brut = Array.from(String(t ?? ""), (c) => { const n = c.charCodeAt(0); return n < 32 || n === 127 ? " " : c; }).join("");
  const s = brut.replace(/\s+/g, " ").trim();
  if (!s) return "(sans titre)";
  return s.length > MAX_TITRE ? `${s.slice(0, MAX_TITRE - 1).trimEnd()}…` : s;
}

/** L'arbre des signets, à plat et dans l'ordre de lecture (parent avant ses enfants). Vide si le fichier n'en a pas. */
export function aplatirSommaire(
  signets: unknown,
  niveauMax: number = NIVEAU_MAX_SOMMAIRE,
  max: number = MAX_ENTREES_SOMMAIRE,
): EntreeSommaire[] {
  const sortie: EntreeSommaire[] = [];
  const parcourir = (liste: unknown, niveau: number) => {
    if (!Array.isArray(liste)) return;
    for (const s of liste as SignetBrut[]) {
      if (sortie.length >= max) return;
      if (!s || typeof s !== "object") continue;
      sortie.push({ titre: titreDeSignet(s.title), niveau, dest: s.dest ?? null });
      if (niveau < niveauMax) parcourir(s.items, niveau + 1);
    }
  };
  parcourir(signets, 0);
  return sortie;
}

/** Un numéro de page utilisable, ou `null` : entier, entre 1 et `total`. */
export function pageValide(p: unknown, total: number): number | null {
  const n = Number(p);
  return Number.isInteger(n) && n >= 1 && n <= Math.max(0, Math.trunc(Number(total) || 0)) ? n : null;
}

/**
 * L'entrée « où l'on est » : la DERNIÈRE dont la page est au plus la page courante — le titre sous lequel on lit.
 * `-1` avant le premier titre résolu.
 */
export function entreeCourante(pages: readonly (number | null)[], courante: number): number {
  let i = -1;
  pages.forEach((p, k) => { if (typeof p === "number" && p <= courante && (i < 0 || p >= (pages[i] as number))) i = k; });
  return i;
}
