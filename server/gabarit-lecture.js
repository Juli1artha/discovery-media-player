// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// LE GABARIT « LECTURE » (#595) — une barre fine et claire, UNE action pleine, la navigation dans une
// pastille flottante, le reste dans « ⋯ ». À CÔTÉ de l'ancienne barre, jamais à sa place : sans
// `?gabarit=lecture`, la page est servie à l'identique.
//
// ⚠️ CE QUI A ÉTÉ CONSTATÉ CHEZ UN HÔTE (11/11/2026) : treize commandes au même poids dans une barre
// noire, « Partager » en blanc comme seul repère quelle que soit l'intention, pivoter deux fois au
// premier rang, et le pied légal posé sur le bas de la page.
//
// ⚠️ LA MÊME MÉCANIQUE, D'AUTRES PLACES. Le script de la visionneuse retrouve ses boutons par leur id
// (zin, zout, rotL, rotR, vignBtn, fs, shareBtn, presentBtn, dlBtn, barMore, barMenu, pg…) et en lit
// certains SANS garde : un id manquant arrête la page entière. Chaque id existe donc ici aussi ; ce
// qui n'a pas sa place à l'écran attend dans une réserve masquée, et le menu « ⋯ » le déclenche par
// un clic relayé — exactement comme le menu de l'ancienne barre sous 860 px.

const { esc } = require("./texte");

/** Les actions du player qu'un hôte peut mettre en avant. Il les place et les renomme, il n'en invente pas.
 *  `contact` (#608) : écrire à l'expéditeur d'un lien tracé ouvert seul — voir `contactDuLien`. */
const ACTIONS = new Set(["contact", "share", "present", "download"]);
const LIBELLES = { contact: "Contacter l'expéditeur", share: "Partager", present: "Présenter", download: "Télécharger" };
const LIBELLES_MENU = { contact: "Contacter l'expéditeur", share: "Partager", present: "Présenter en direct", download: "Télécharger" };

// Une adresse qu'on peut mettre telle quelle dans un `mailto:` : ni espace, ni guillemet, ni chevron, ni `?`,
// `&` ou `#` qui ouvriraient d'autres paramètres. `created_by` est déjà mis en minuscules à la création.
const ADRESSE_SIMPLE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

/**
 * L'ADRESSE À ÉCRIRE POUR « CONTACTER » (#608), ou `null` : l'action n'existe alors pas, ni en barre ni au menu.
 *
 * ⚠️ PAS SUR UN RE-PARTAGE. Un lien transféré porte en `created_by` l'adresse de CELUI QUI A TRANSFÉRÉ
 * (`createReshare` : `created_by: parent.recipient_email || …`) — un client, pas l'expéditeur d'origine.
 * « Contacter » lui écrirait, et donnerait son adresse au destinataire suivant.
 *
 * ⚠️ NI EN APERÇU (pas de lien), NI DANS UN CADRE : là, l'hôte a sa propre action, déclarée par `chrome`, et un
 * second « Contacter » dans « ⋯ » ferait doublon.
 */
function contactDuLien(share, { preview, embedded }) {
  if (!share || preview || embedded || share.parent_slug) return null;
  const a = String(share.created_by || "").trim();
  return ADRESSE_SIMPLE.test(a) ? a : null;
}

/** Le `mailto:` de « Contacter » : l'adresse, et le titre du document en objet. */
function mailtoContact(adresse, titre) {
  const objet = String(titre || "").replace(/\s+/g, " ").trim().slice(0, 140);
  return `mailto:${adresse}${objet ? `?subject=${encodeURIComponent(objet)}` : ""}`;
}

/** Un libellé est accepté entier ou pas du tout : tronquer le ferait mentir sur ce que fait le bouton. */
function libelle(v, max) {
  const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  return s && s.length <= max ? s : "";
}

/**
 * Les réglages du gabarit, lus dans l'adresse. Réglages d'AFFICHAGE : ils n'ouvrent aucun droit (une
 * action interdite par le lien reste absente, où qu'on la place). `null` = l'ancienne barre.
 */
function reglagesLecture(q) {
  if (String((q && q.gabarit) || "") !== "lecture") return null;
  const primary = ACTIONS.has(q.primary) ? q.primary : "share";
  const secondary = ACTIONS.has(q.secondary) && q.secondary !== primary ? q.secondary : "";
  return {
    primary,
    secondary,
    primaryLabel: libelle(q.primaryLabel, 40),
    secondaryLabel: libelle(q.secondaryLabel, 40),
    subtitle: libelle(q.subtitle, 80),
    // CE QUE L'HÔTE PREND À SA CHARGE (0.1.190, étude « Sans attente » d'un hôte, 17/12/2026). Tout est facultatif et
    // ne vaut que pour une valeur exacte : une adresse sans ces paramètres est servie comme avant.
    //   theme=dark      l'ambiance sombre — la barre et le fond, jamais le document ;
    //   intro=0         aucun écran de marque pendant le chargement : l'hôte montre déjà quelque chose ;
    //   arrows=host     pas de flèches latérales : l'hôte porte les siennes (le clavier, lui, reste) ;
    //   close=host      pas de croix dans la barre : l'hôte a son « Fermer » ;
    //   prepare=1       chargé d'avance, rien n'est mesuré avant le message `show` (dans un cadre seulement) ;
    //   variant=display une version d'affichage d'une image, l'original au zoom et au téléchargement ;
    //   fullscreen=host (0.1.191) « Plein écran » et la touche F demandent le plein écran à l'hôte (message `fullscreen`).
    theme: q.theme === "dark" ? "dark" : "",
    intro: String(q.intro ?? "") !== "0",
    arrows: q.arrows === "host" ? "host" : "",
    close: q.close === "host" ? "host" : "",
    prepare: String(q.prepare ?? "") === "1",
    variant: q.variant === "display" ? "display" : "",
    fullscreen: q.fullscreen === "host" ? "host" : "",
  };
}

const ID_ELEMENT = { contact: "contactBtn", share: "shareBtn", present: "presentBtn", download: "dlBtn" };

/**
 * Les actions du player DISPONIBLES ici, avec leur place et leur libellé d'ouverture. Une seule source
 * pour le balisage du serveur et pour la page, qui y revient quand l'hôte retire sa déclaration
 * (`chrome` sans `actions`, #596). ⚠️ Une action indisponible n'y figure pas : rien ne pourra la placer.
 */
function actionsDeLecture(r, { preview, allowDownload, contact = null }) {
  const dispo = { contact: !!contact, share: true, present: !!preview, download: allowDownload !== false };
  return ["contact", "share", "present", "download"].filter((a) => dispo[a]).map((a) => {
    const place = a === r.primary ? "primary" : a === r.secondary ? "secondary" : "menu";
    const label = (a === r.primary && r.primaryLabel) || (a === r.secondary && r.secondaryLabel) || LIBELLES[a];
    return { id: a, label: place === "menu" ? LIBELLES_MENU[a] : label, place };
  });
}

const SVG = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  retour: SVG('<path d="M15 6l-6 6 6 6"/>', 2.2),
  prec: SVG('<path d="M15 6l-6 6 6 6"/>', 2.2),
  suiv: SVG('<path d="M9 6l6 6-6 6"/>', 2.2),
  pages: SVG('<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
  plus: SVG('<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>'),
  rotL: SVG('<path d="M3 8h11a5 5 0 0 1 5 5v1M3 8l4-4M3 8l4 4"/>'),
  rotR: SVG('<path d="M21 8H10a5 5 0 0 0-5 5v1M21 8l-4-4M21 8l-4 4"/>'),
  fs: SVG('<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
  loupe: SVG('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 2.2),
  haut: SVG('<path d="M6 15l6-6 6 6"/>', 2.2),
  bas: SVG('<path d="M6 9l6 6 6-6"/>', 2.2),
  croix: SVG('<path d="M6 6l12 12M18 6L6 18"/>', 2.2),
};

/**
 * La barre, la pastille, le menu et la réserve.
 * @param {object} o
 * @param {object} o.reglages   sortie de `reglagesLecture`
 * @param {boolean} [o.recherche]  la loupe et le champ de recherche (#612) — un PDF, pas une image
 * @param {boolean} o.preview   aperçu interne (Présenter n'existe qu'ici)
 * @param {boolean} o.embed     lien tracé encadré (croix de l'hôte)
 * @param {string} o.title      titre DÉJÀ échappé
 * @param {string} o.fileUrl    adresse du fichier (Télécharger)
 * @param {boolean} o.allowDownload
 * @param {boolean} o.isTest
 * @param {string} o.liveBar    boutons de présence et de discussion (aperçu)
 * @param {string} o.legalHtml  le pied légal (`legalFooter`)
 * @param {boolean} o.tracked   lien tracé : « Lecture mesurée » doit rester VISIBLE
 * @param {string|null} [o.contactHref]  le `mailto:` de « Contacter » (#608), ou `null` : l'action n'existe pas
 */
// LE DIRECT MONTE DANS LA BARRE (13/11/2026). Pendant une présentation, l'ancien gabarit pose une pilule
// en bas de page : lien, Copier, Changer de document, Afficher une carte, Inviter l'équipe, Passer la
// main, Terminer. Dans le gabarit « lecture », elle couvrait la page, débordait de l'écran (« Terminer »
// coupé dans un cadre de 1 350 px) et doublait « Présenter », resté dans la barre. Ici, « Présenter »
// devient « En direct », et ce bouton ouvre ces commandes en panneau sous la barre : la page reste nue.
const DIRECT_BTN = `<button type=button class="gbtn gdirect" id=gDirectBtn aria-haspopup=dialog aria-expanded=false aria-controls=pbar hidden><i aria-hidden=true></i>En direct</button>`;

function barreLecture(o) {
  const r = o.reglages;
  const element = (a, cls, label) => {
    const t = esc(label);
    if (a === "download") return `<a class="${cls}" id=dlBtn href="${o.fileUrl}" download>${t}</a>`;
    if (a === "contact") return `<a class="${cls}" id=contactBtn href="${esc(o.contactHref)}">${t}</a>`;
    if (a === "present") return `<button type=button class="${cls}" id=presentBtn title="Présenter en direct (lien public, page synchronisée)">${t}</button>`;
    return `<button type=button class="${cls}" id=shareBtn>${t}</button>`;
  };
  const enBarre = [], enReserve = [], auMenu = [];
  // ⚠️ une action que le lien interdit n'existe pas — ni en barre, ni au menu (actionsDeLecture l'a écartée)
  for (const a of actionsDeLecture(r, { preview: o.preview, allowDownload: o.allowDownload, contact: o.contactHref || null })) {
    if (a.place === "primary") enBarre.unshift(element(a.id, "gbtn gprim", a.label));
    else if (a.place === "secondary") { enBarre.push(element(a.id, "gbtn gsec", a.label)); auMenu.push(`<button type=button class="g-act g-mob" data-t=${ID_ELEMENT[a.id]}>${esc(a.label)}</button>`); }
    else { enReserve.push(element(a.id, "dl", LIBELLES[a.id])); auMenu.push(`<button type=button class=g-act data-t=${ID_ELEMENT[a.id]}>${esc(a.label)}</button>`); }
  }
  // ⚠️ `close=host` NE RETIRE QUE LA CROIX D'UN CADRE : en aperçu, « Fermer » est celle de la page elle-même.
  const retour = o.preview
    ? `<button type=button class=ic id=closeBtn title="Fermer" aria-label="Fermer">${I.retour}</button>`
    : o.embed && r.close !== "host" ? `<button type=button class="ic barx" id=embedCloseBtn title="Fermer" aria-label="Fermer">${I.retour}</button>` : "";
  // Le sous-titre et la rangée d'onglets existent toujours, vides s'il le faut : l'hôte peut les remplir
  // ensuite par `chrome` (#596), sans que la page ait à inventer leur place.
  const sousTitre = `<span class=gsub id=gSub${r.subtitle ? "" : " hidden"}>${esc(r.subtitle)}</span>`;
  // ⚠️ « LECTURE MESURÉE » RESTE À L'ÉCRAN SANS GESTE, sur un lien tracé : c'est la mention due au
  // lecteur (cf. gabarit-legal.js). Elle monte dans la barre — qui, elle, ne s'efface jamais. En aperçu
  // interne (« Informations »), rien n'est mesuré chez un tiers : elle rejoint le menu.
  const legalEnBarre = o.tracked ? o.legalHtml : "";
  const legalAuMenu = o.tracked ? "" : o.legalHtml;
  // Le titre et la mention vont ensemble : côte à côte sur un écran large, l'un sous l'autre au téléphone, où leur
  // rangée à deux faisait passer la barre à la ligne (95 px de haut à 390 px de large, mesuré le 17/12).
  const titre = `<div class=gtitre><b>${o.title}</b>${sousTitre}</div>`;
  const identite = legalEnBarre ? `<div class=gid>${titre}${legalEnBarre}</div>` : titre;
  return `<div class="bar gbar">${retour}${identite}<div class=gtabs id=gTabs role=tablist aria-label="Documents" hidden></div>${o.isTest ? '<span class=testchip>🎭 Répétition — session de test</span>' : ""}<span class=sp></span>${o.liveBar || ""}${o.preview ? DIRECT_BTN : ""}<span class=gslots id=gSlots>${enBarre.join("")}</span>${o.recherche ? `<button type=button class=ic id=gFindBtn title="Rechercher dans le document (Ctrl+F)" aria-label="Rechercher dans le document" aria-expanded=false aria-controls=gFind>${I.loupe}</button>` : ""}<button type=button class="ic barMore" id=barMore title="Plus d'actions" aria-label="Plus d'actions" aria-haspopup=menu>${I.plus}</button><div class=gprog aria-hidden=true><i id=gProg></i></div>${o.recherche ? rechercheHtml() : ""}</div>
  <div class="barmenu gmenu" id=barMenu role=menu>${auMenu.join("")}${o.recherche ? `<button type=button class="g-act g-mob" data-t=gFindBtn>Rechercher</button>` : ""}<button type=button id=gTocMenu data-t=gTocBtn hidden>Sommaire</button><button type=button data-t=rotL>Pivoter à gauche</button><button type=button data-t=rotR>Pivoter à droite</button><button type=button data-t=fs>Plein écran</button>${legalAuMenu ? `<div class=gapropos>${legalAuMenu}</div>` : ""}</div>
  <div class=gcache hidden>${enReserve.join("")}<button type=button id=gTocBtn aria-controls=gToc aria-expanded=false>Sommaire</button><button type=button class=ic id=rotL title="Pivoter à gauche" aria-label="Pivoter le document à gauche">${I.rotL}</button><button type=button class=ic id=rotR title="Pivoter à droite" aria-label="Pivoter le document à droite">${I.rotR}</button><button type=button class=ic id=fs title="Plein écran">${I.fs}</button></div>
  <div class=gpill id=gPill role=toolbar aria-label="Navigation dans le document"><button type=button class=ic id=vignBtn title="Toutes les pages" aria-label="Afficher toutes les pages" aria-pressed=false>${I.pages}</button><span class=gsep></span><button type=button class=ic id=pillPrev title="Page précédente" aria-label="Page précédente">${I.prec}</button><button type=button class=pg id=pg title="Aller à une page" aria-label="Aller à une page"></button><button type=button class=ic id=pillNext title="Page suivante" aria-label="Page suivante">${I.suiv}</button><span class=gsep></span><button type=button class=gfit id=fitBtn aria-pressed=false>Page entière</button><span class=zoom><button type=button id=zout title="Dézoomer" aria-label="Dézoomer">−</button><span id=zlbl>100%</span><button type=button id=zin title="Zoomer" aria-label="Zoomer">+</button></span></div>`;
}

// Encre : #1b1d22 sur blanc = 16,9:1 ; #5d6470 sur blanc = 6,0:1 ; sur #f1f3f6 = 5,4:1. Rien sous 4,5:1.
/**
 * LE CHAMP DE RECHERCHE (#612, L6a) : il s'ouvre PAR-DESSUS la barre, sans recouvrir la page. Le compteur est
 * annoncé (`aria-live`). Le script de la page (page-visionneuse.js) le remplit et le pilote.
 */
function rechercheHtml() {
  return `<div class=gfind id=gFind role=search aria-label="Rechercher dans le document">${I.loupe}<input id=gFindIn type=search enterkeyhint=search autocomplete=off spellcheck=false placeholder="Rechercher dans le document" aria-label="Rechercher dans le document" aria-describedby=gFindN><span class=gfindn id=gFindN aria-live=polite></span><button type=button class=ic id=gFindPrev title="Résultat précédent (Maj+Entrée)" aria-label="Résultat précédent">${I.haut}</button><button type=button class=ic id=gFindNext title="Résultat suivant (Entrée)" aria-label="Résultat suivant">${I.bas}</button><button type=button class=ic id=gFindX title="Fermer la recherche (Échap)" aria-label="Fermer la recherche">${I.croix}</button></div>`;
}

/**
 * LE SOMMAIRE (#612, L6b) : un tiroir PAR-DESSUS la page, à gauche — pas une colonne : une colonne changerait la
 * largeur du cadre, donc reconstruirait le document. L'entrée « Sommaire » du menu n'apparaît que si le PDF a des
 * signets ; le script de la page (page-visionneuse.js) remplit la liste.
 */
function sommaireHtml() {
  return `<nav class=gtoc id=gToc aria-label="Sommaire du document" aria-hidden=true><div class=gtoc-t><b>Sommaire</b><button type=button class=ic id=gTocX title="Fermer le sommaire (Échap)" aria-label="Fermer le sommaire">${I.croix}</button></div><div class=gtoc-in id=gTocIn role=list></div></nav>`;
}

const LECTURE_CSS = `
  body.g-lecture{--bg:#e9ebef;--bar:#fff;color:#1b1d22}
  html:fullscreen body.g-lecture{--bg:#15171c}
  body.g-lecture .gbar{position:relative;gap:8px;min-height:47px;padding-top:calc(6px + env(safe-area-inset-top));padding-bottom:6px;border-bottom:1px solid #e3e6eb;color:#1b1d22}
  body.g-lecture .gbar .ic,body.g-lecture .gpill .ic{color:#1b1d22;border-color:transparent;border-radius:999px;width:34px;height:34px}
  body.g-lecture .gbar .ic svg,body.g-lecture .gpill .ic svg{width:18px;height:18px}
  body.g-lecture .gbar .ic:hover,body.g-lecture .gpill .ic:hover{background:#f1f3f6}
  body.g-lecture .gbar .ic:focus-visible,body.g-lecture .gpill button:focus-visible,body.g-lecture .gbtn:focus-visible{outline:2px solid #1b1d22;outline-offset:2px}
  body.g-lecture .gbar .ic:disabled,body.g-lecture .gpill .ic:disabled{opacity:.35;cursor:default;background:transparent}
  .gid{display:flex;align-items:center;gap:8px;min-width:0}
  .gid .lgl{flex:none}
  .gtitre{display:flex;flex-direction:column;min-width:0;line-height:1.25}
  .gtitre b{font-size:15px;font-weight:700;color:#1b1d22;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46vw}
  .gsub{font-size:12px;color:#5d6470;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46vw}
  .gbtn{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13px;font-weight:650;border-radius:999px;padding:6px 15px;cursor:pointer;white-space:nowrap;text-decoration:none;flex:none}
  .gprim{background:#1b1d22;color:#fff;border:1px solid #1b1d22}
  .gprim:hover{background:#33363d}
  .gsec{background:transparent;color:#1b1d22;border:1px solid #c9ced8}
  .gsec:hover{background:#f1f3f6}
  .gslots{display:inline-flex;align-items:center;gap:8px}
  /* LES ONGLETS DU DOSSIER (#596), déclarés par l'hôte : un clic ne change rien ici, il est RENVOYÉ
     (host-action) — seul l'hôte sait fabriquer le lien tracé de l'autre document. */
  .gtabs{display:flex;gap:2px;margin:0 auto;padding:3px;background:#f1f3f6;border-radius:999px;overflow-x:auto;scrollbar-width:none;max-width:44vw;flex:none}
  .gtabs[hidden]{display:none}
  .gtab{font:inherit;font-size:12.5px;font-weight:600;color:#5d6470;background:transparent;border:0;border-radius:999px;padding:5px 12px;cursor:pointer;white-space:nowrap}
  .gtab:hover{color:#1b1d22}
  .gtab.on{background:#fff;color:#1b1d22;box-shadow:0 1px 2px #0a0f2a24}
  .gtab:focus-visible{outline:2px solid #1b1d22;outline-offset:1px}
  .gprog{position:absolute;left:0;right:0;bottom:-1px;height:3px;background:#e3e6eb;pointer-events:none}
  .gprog i{display:block;height:100%;width:0;background:#1b1d22;transition:width .25s ease}
  .gpill{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:2px;padding:4px 6px;background:#fff;color:#1b1d22;border-radius:999px;box-shadow:0 6px 22px #0a0f2a2e,0 0 0 1px #0a0f2a0f;transition:opacity .2s ease;white-space:nowrap}
  /* ⚠️ LA PASTILLE DANS LA BARRE (17/12/2026). Flottante, elle prenait 56 px au document : la page entière se
     calcule au-dessus d'elle. Dès que la barre a la place, la page l'y range (placerPastille) — c'est une MESURE,
     pas une largeur d'écran seule : des onglets, deux libellés longs ou une police agrandie la laissent flotter.
     Dans la barre, elle ne s'efface plus : elle ne couvre rien. */
  body.g-lecture .gbar .gpill{position:static;transform:none;flex:none;margin:0 auto;padding:0;background:transparent;box-shadow:none;z-index:auto}
  body.g-lecture.g-nav .gbar>.sp{display:none}
  body.g-lecture.g-nav .gfit{min-width:100px}
  .gsep{width:1px;height:18px;background:#e3e6eb;margin:0 4px}
  body.g-lecture .gpill .pg{color:#1b1d22;font-weight:650;font-variant-numeric:tabular-nums}
  body.g-lecture .gpill .pg:hover{background:#f1f3f6;color:#1b1d22}
  body.g-lecture .gpill .pg:focus-visible{outline:2px solid #1b1d22}
  body.g-lecture .gpill .pgin{color:#1b1d22;background:#fff;border-color:#c9ced8}
  .gfit{font:inherit;font-size:12.5px;font-weight:600;color:#1b1d22;background:#f1f3f6;border:0;border-radius:999px;padding:5px 11px;cursor:pointer}
  .gfit:hover{background:#e6e9ee}
  body.g-lecture .gpill .zoom{display:inline-flex;align-items:center;gap:0}
  body.g-lecture .gpill .zoom button{width:30px;height:30px;border:0;border-radius:999px;color:#1b1d22;background:transparent;font-size:17px;cursor:pointer}
  body.g-lecture .gpill .zoom button:hover{background:#f1f3f6}
  /* Le pourcentage quitte l'écran (#595) mais reste lu par un lecteur d'écran : « 160 % » ne dit rien
     à qui veut seulement voir la page entière. */
  body.g-lecture #zlbl{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  body.g-lecture:not(.multi) #pillPrev,body.g-lecture:not(.multi) #pillNext,body.g-lecture:not(.multi) .gpill .gsep:first-of-type{display:none}
  /* LES COMMANDES S'EFFACENT, LA BARRE NON. Effacer la barre décalerait le document (elle est dans le
     flux) et forcerait une reconstruction des pages à chaque geste ; et sur un lien tracé elle porte
     « Lecture mesurée », qui doit rester visible. Seules la pastille et les flèches flottantes partent. */
  body.g-lecture.g-off .gpill,body.g-lecture.g-off .navp{opacity:0;pointer-events:none}
  body.g-lecture.g-off .gbar .gpill{opacity:1;pointer-events:auto}
  /* Un document voisin chez l'hôte : les flèches latérales existent aussi sur une page seule (une image). */
  body.g-lecture.voisins.fit-page:not(.onepage) .navp{display:flex}
  body.g-lecture .navp{background:#fff;color:#1b1d22;box-shadow:0 2px 10px #0a0f2a2e;transition:opacity .2s ease}
  body.g-lecture .navp:hover{background:#f1f3f6}
  body.g-lecture .navp:focus-visible{outline:2px solid #1b1d22}
  body.g-lecture .barMore{display:inline-flex}
  body.g-lecture .gmenu{top:53px;right:12px}
  body.g-lecture .gmenu .g-mob{display:none}
  body.g-lecture .gapropos{border-top:1px solid #e3e6eb;margin-top:4px;padding:6px 6px 2px}
  /* Le pied légal, dans la barre (lien tracé) ou dans le menu (aperçu) : plus jamais posé sur la page. */
  body.g-lecture .gbar .lgl,body.g-lecture .gapropos .lgl{position:relative;left:auto;bottom:auto;z-index:auto}
  body.g-lecture .gbar .lgl-pill,body.g-lecture .gapropos .lgl-pill{background:#f1f3f6;color:#1b1d22}
  body.g-lecture .gbar .lgl-pill:hover,body.g-lecture .gbar .lgl[open] .lgl-pill{background:#e6e9ee}
  body.g-lecture .gbar .lgl-panel{position:absolute;top:calc(100% + 6px);left:0;width:min(320px,80vw);background:#fff;color:#1b1d22;box-shadow:0 18px 54px #0a0f2a40;z-index:46}
  body.g-lecture .gapropos .lgl-panel{background:#f1f3f6;color:#1b1d22}
  body.g-lecture .gbar .lgl a:hover,body.g-lecture .gapropos .lgl a:hover{color:#1b1d22}
  body.g-lecture .vign{background:#fff;border-right-color:#e3e6eb}
  body.g-lecture .vg{background:#f1f3f6}
  body.g-lecture .vg:hover{border-color:#c9ced8}
  body.g-lecture .vg.on{border-color:#1b1d22;box-shadow:none}
  body.g-lecture .vg:focus-visible{outline-color:#1b1d22}
  /* L'ancienne barre range ses boutons dans « ⋯ » sous 860 px, PAR LEUR ID. Ces ids vivent ici dans
     la pastille et dans la barre : sans cette reprise, la règle les cacherait, et la pastille perdrait
     ses vignettes et la barre son bouton plein. */
  /* ⚠️ PAR ID, PAS PAR CLASSE : la règle de l'ancienne barre vise #shareBtn, #presentBtn, #dlBtn, et un id
     l'emporte sur toute pile de classes. La première version disait « .gbar .gbtn » — le bouton plein
     disparaissait sous 860 px, vu dans Chrome sur un écran de 375 px le 11/11. */
  @media (max-width:860px){
    body.g-lecture #vignBtn{display:inline-flex}
    body.g-lecture .gbar .gbtn#shareBtn,body.g-lecture .gbar .gbtn#presentBtn,body.g-lecture .gbar .gbtn#dlBtn{display:inline-flex}
  }
  @media (max-width:640px){
    body.g-lecture .gbar{flex-wrap:wrap}
    .gtabs{order:9;width:100%;max-width:none;margin:2px 0 0}
    body.g-lecture .gbar .gsec#shareBtn,body.g-lecture .gbar .gsec#presentBtn,body.g-lecture .gbar .gsec#dlBtn{display:none}
    body.g-lecture .gmenu .g-mob{display:block}
    body.g-lecture .gmenu{top:auto;left:0;right:0;bottom:0;border-radius:16px 16px 0 0;padding-bottom:calc(10px + env(safe-area-inset-bottom))}
    body.g-lecture .gmenu button{padding:13px 14px;font-size:15px}
    .gtitre b,.gsub{max-width:40vw}
    /* UNE SEULE LIGNE, MENTION COMPRISE. ⚠️ La base de 90 px est ce qui évite le retour à la ligne : un élément
       flexible passe à la ligne d'après sa largeur de BASE, pas d'après celle qu'il aurait en rétrécissant. */
    /* LE TITRE SEUL SUR SA LIGNE, LE SOUS-TITRE ET LA MENTION SUR LA SUIVANTE (20/12/2026). Trois lignes empilées
       (titre, « 1 / 3 », pastille) faisaient la barre la plus haute de l'écran. « display:contents » rend le titre et
       le sous-titre voisins de la mention : une rangée qui passe à la ligne après le titre. */
    .gid{flex:1 1 90px;flex-flow:row wrap;align-items:baseline;column-gap:6px;row-gap:1px}
    .gid .gtitre{display:contents}
    .gid .gtitre b{flex:1 0 100%}
    .gid .gtitre b,.gid .gsub{max-width:100%}
    .gid+.gtabs+.sp,.gid+.gtabs+.testchip+.sp{display:none}
    /* LA MENTION EN TEXTE, PAS EN PASTILLE : toujours visible sans geste, elle cesse seulement de peser autant qu'un
       bouton. Même encre que le sous-titre (#5d6470 sur blanc = 6,0:1), soulignée en pointillé : elle s'ouvre encore. */
    body.g-lecture .gid .lgl-pill{position:relative;padding:0;background:transparent;color:#5d6470;font-size:12px;line-height:1.25;white-space:nowrap;text-decoration:underline dotted;text-underline-offset:2px}
    body.g-lecture .gid .lgl-pill:hover,body.g-lecture .gid .lgl[open] .lgl-pill{background:transparent;color:#1b1d22}
    body.g-lecture .gid .lgl-pill svg{display:none}
    body.g-lecture .gid:has(.gsub:not([hidden])) .lgl-pill::before{content:"·";display:inline-block;margin-right:6px;text-decoration:none}
    body.g-lecture .gid .lgl-pill::after{content:"";position:absolute;inset:-4px -8px -8px}
    /* LA LOUPE PASSE DANS « ⋯ » (entrée « Rechercher », même geste) : elle donnait sa place au titre. */
    body.g-lecture .gbar #gFindBtn{display:none}
  }
  @media (max-width:520px){ body.g-lecture .gbar>.gtitre{display:flex} }
  @media (prefers-reduced-motion:reduce){ .gpill,body.g-lecture .navp,.gprog i{transition:none} }
  /* LE DIRECT (13/11). Pendant la présentation, « Présenter » laisse la place à « En direct » ; ses commandes
     vivent dans un panneau sous la barre, ouvert à la demande — plus rien de posé sur la page. Le rouge du
     point est un signal, pas un texte : le libellé reste en encre #1b1d22. */
  .gdirect{background:#fff;color:#1b1d22;border:1px solid #e5384d}
  .gdirect[hidden]{display:none}
  .gdirect:hover,.gdirect[aria-expanded=true]{background:#fdeef0}
  .gdirect i{width:8px;height:8px;border-radius:50%;background:#e5384d;animation:blink 1.4s infinite}
  body.g-direct #presentBtn,body.g-direct [data-t=presentBtn],body.g-direct .g-act-present{display:none!important}
  /* LE PANNEAU DU DIRECT, revu le 13/11 : qui présente en tête, le lien et « Copier » sur une ligne, les gestes en
     liste, « Terminer la présentation » en bouton à part. Une grille à deux colonnes : seuls le lien et Copier les
     partagent. Encres #1b1d22 / #5d6470 sur blanc, le rouge réservé au point et à la fin. */
  body.g-lecture .pbar{left:auto;right:12px;bottom:auto;transform:none;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;width:min(360px,calc(100vw - 24px));max-width:none;padding:14px;border-radius:16px;box-shadow:0 18px 54px #0a0f2a40,0 0 0 1px #0a0f2a0f;color:#1b1d22;z-index:46}
  body.g-lecture .pbar>*{grid-column:1/-1}
  body.g-lecture .pbar-live{display:none}
  body.g-lecture .pbar-h{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:750;color:#1b1d22;margin:0 2px 4px}
  .pbar-dot{width:8px;height:8px;border-radius:50%;background:#e5384d;flex:none;animation:blink 1.4s infinite}
  .pbar-qui{margin-left:auto;display:inline-flex;align-items:center;gap:7px;font-weight:600;color:#5d6470;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .pbar-av{width:24px;height:24px;border-radius:50%;object-fit:cover;flex:none;box-shadow:0 0 0 1px #0a0f2a14}
  body.g-lecture .pbar-l{display:block;font-size:12px;font-weight:600;color:#5d6470;margin:2px 2px -2px}
  body.g-lecture .pbar>.pbar-link{grid-column:1;width:100%;max-width:none;box-sizing:border-box;color:#1b1d22;border:1px solid #c9ced8;background:#f6f7f9;font-size:12.5px;border-radius:10px;padding:8px 10px;text-overflow:ellipsis}
  body.g-lecture .pbar>#pbarCopy{grid-column:2;text-align:center;border:1px solid #1b1d22;background:#1b1d22;color:#fff;border-radius:10px;padding:8px 14px}
  body.g-lecture .pbar>#pbarCopy:hover{background:#33363d}
  body.g-lecture .pbar-btn{text-align:left;border:0;background:transparent;color:#1b1d22;border-radius:10px;padding:10px;font-size:13.5px;font-weight:600}
  body.g-lecture .pbar-btn:hover{background:#f1f3f6}
  body.g-lecture .pbar-btn:focus-visible,body.g-lecture .pbar-doc:focus-visible{outline:2px solid #1b1d22;outline-offset:1px}
  body.g-lecture #pbarSwitch{display:flex;justify-content:space-between;align-items:center}
  body.g-lecture #pbarSwitch[hidden]{display:none}
  body.g-lecture #pbarSwitch::after{content:"›";font-size:18px;line-height:1;color:#5d6470;transition:transform .15s}
  body.g-lecture #pbarSwitch[aria-expanded=true]::after{transform:rotate(90deg)}
  body.g-lecture .pbar-docs:not([hidden]){display:flex;flex-direction:column;gap:2px;margin:-4px 0 2px;padding:4px;border-radius:10px;background:#f6f7f9}
  .pbar-doc{font:inherit;font-size:13px;font-weight:600;text-align:left;color:#1b1d22;background:transparent;border:0;border-radius:8px;padding:8px 10px;cursor:pointer}
  .pbar-doc:hover{background:#e9ecf1}
  .pbar-doc.on{cursor:default;background:#fff;box-shadow:0 1px 2px #0a0f2a24}
  .pbar-doc.on::after{content:" · affiché";font-weight:500;color:#5d6470}
  body.g-lecture #pbarEnd{margin-top:4px;text-align:center;border:1px solid #f3c1c7;background:#fdeef0;color:#b3261e;padding:10px}
  body.g-lecture #pbarEnd:hover{background:#fbdfe3}
  body.g-lecture .pbar-err{max-width:none}
  @media (prefers-reduced-motion:reduce){ .pbar-dot{animation:none} body.g-lecture #pbarSwitch::after{transition:none} }
  /* Les gestes qui dépendent de l'hôte n'existent que s'il dit savoir les traiter (« presenter » dans chrome). */
  body.g-lecture .pbar-btn[hidden]{display:none}
  .gtab[aria-disabled=true]{opacity:.45;cursor:not-allowed}
  @media (prefers-reduced-motion:reduce){ .gdirect i{animation:none} }
  /* LA RECHERCHE (#612). Le champ couvre la barre le temps de chercher ; Échap la rend. Encre #1b1d22 / #5d6470 sur blanc. */
  .gfind{position:absolute;inset:0;z-index:4;display:none;align-items:center;gap:6px;padding:0 10px;padding-top:env(safe-area-inset-top);background:#fff;color:#1b1d22}
  .gfind.open{display:flex}
  .gfind>svg{width:18px;height:18px;flex:none;color:#5d6470}
  .gfind input{flex:1;min-width:0;font:inherit;font-size:15px;border:0;outline:0;background:transparent;color:#1b1d22;padding:8px 2px}
  .gfind input::placeholder{color:#5d6470}
  .gfind input::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;display:none}
  .gfindn{font-size:12.5px;color:#5d6470;white-space:nowrap;max-width:46vw;overflow:hidden;text-overflow:ellipsis}
  .gfindn.vide{color:#9b1c1c}
  /* ⚠️ LA LOUPE (#612) A FAIT PASSER « ⋯ » À LA LIGNE SUR TÉLÉPHONE : à 375 px, retour + titre (150 px) + bouton plein
     + loupe + ⋯ demandaient 382 px — la barre passait de 56 à 95 px. Le titre cède la place, il reste coupé net. */
  /* Sur un téléphone étroit, l'icône « i » cède la place au texte de la mention, jamais l'inverse. */
  @media(max-width:420px){ body.g-lecture .gbar{gap:5px;padding-left:max(8px,env(safe-area-inset-left));padding-right:max(8px,env(safe-area-inset-right))} .gbar>.gtitre b,.gbar>.gtitre .gsub{max-width:30vw} }
  ::highlight(pdf-trouve){background-color:rgba(255,196,0,.42)}
  ::highlight(pdf-courant){background-color:rgba(255,128,0,.72)}
  .textLayer .g-trouve{background-color:rgba(255,196,0,.42)}
  .textLayer .g-courant{background-color:rgba(255,128,0,.72)}
  /* LE SOMMAIRE (#612, L6b). Encre #1b1d22 / #5d6470 sur blanc (16,9:1 / 6,0:1) ; l'entrée courante sur #eef1f6. */
  .gtoc{position:absolute;left:0;top:0;bottom:0;z-index:8;width:min(320px,86vw);display:none;flex-direction:column;background:#fff;color:#1b1d22;border-right:1px solid #e3e6eb;box-shadow:0 0 24px rgba(0,0,0,.18)}
  .gtoc.open{display:flex}
  .gtoc-t{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 8px 6px 14px;font-size:14px;border-bottom:1px solid #eef0f3}
  .gtoc-t .ic{color:#1b1d22;border:0;background:transparent;border-radius:999px;width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
  .gtoc-t .ic svg{width:18px;height:18px}
  .gtoc-in{flex:1;overflow-y:auto;padding:4px 0 16px}
  .gtoc-e{display:flex;align-items:baseline;gap:8px;width:100%;text-align:left;font:inherit;font-size:13.5px;line-height:1.35;color:#1b1d22;background:transparent;border:0;padding:7px 12px;cursor:pointer}
  .gtoc-e:hover{background:#f1f3f6}
  .gtoc-e.on{background:#eef1f6;font-weight:650}
  .gtoc-e.sans{color:#5d6470;cursor:default}
  .gtoc-e.sans:hover{background:transparent}
  .gtoc-e:focus-visible{outline:2px solid #1b1d22;outline-offset:-2px}
  .gtoc-titre{flex:1;min-width:0}
  .gtoc-p{flex:none;color:#5d6470;font-size:12px;font-variant-numeric:tabular-nums}
  .gtoc-msg{padding:10px 14px;color:#5d6470;font-size:13px}
  /* UNE IMAGE N'A NI PAGES NI LARGEUR (0.1.190). « Page 1 / 1 » ne dit rien, et « Largeur » agrandit ce que le zoom
     agrandit déjà : la pastille ne garde que le zoom. Sur une image, l'hôte dit lui-même où l'on en est (subtitle). */
  body.g-lecture.g-image #pg,body.g-lecture.g-image #fitBtn,body.g-lecture.g-image .gpill .gsep{display:none}
  /* L'HÔTE PORTE SES FLÈCHES (arrows=host) : les nôtres n'apparaissent jamais, même au survol. Le clavier, lui, reste. */
  body.g-fleches-hote .navp{display:none!important}
  /* SANS ÉCRAN DE MARQUE (intro=0) : le chargement est la couleur du fond, rien d'autre — l'hôte montre déjà
     le document qui arrive. Un échec, lui, se dit toujours, avec « Réessayer ». */
  body.g-sans-intro #load{background:var(--bg)}
  body.g-sans-intro:not([data-echec]) #load .lbox{visibility:hidden}
  /* L'AMBIANCE SOMBRE (theme=dark). La barre et le fond, jamais le document : un plan reste sur son blanc.
     Encres : #eef0f3 sur #17191e = 15,6:1 ; #aab0bb sur #17191e = 8,3:1, sur #22252b = 7,3:1. Rien sous 4,5:1. */
  body.g-lecture.g-sombre{--bg:#0f1114;--bar:#17191e;color:#eef0f3;color-scheme:dark}
  body.g-sombre .gbar{border-bottom-color:#2a2d34;color:#eef0f3}
  body.g-sombre .gtitre b,body.g-sombre .gpill .pg,body.g-sombre .gfit,body.g-sombre .gpill .zoom button{color:#eef0f3}
  body.g-sombre .gsub,body.g-sombre .gfind>svg,body.g-sombre .gfindn,body.g-sombre .gtoc-p,body.g-sombre .gtoc-msg,body.g-sombre .gtoc-e.sans{color:#aab0bb}
  body.g-sombre .gbar .ic,body.g-sombre .gpill .ic{color:#eef0f3}
  body.g-sombre .gbar .ic:hover,body.g-sombre .gpill .ic:hover,body.g-sombre .gpill .pg:hover,body.g-sombre .gpill .zoom button:hover,body.g-sombre .gsec:hover,body.g-sombre .navp:hover{background:#262a31;color:#eef0f3}
  body.g-sombre .gbar .ic:focus-visible,body.g-sombre .gpill button:focus-visible,body.g-sombre .gbtn:focus-visible,body.g-sombre .navp:focus-visible,body.g-sombre .gtoc-e:focus-visible{outline-color:#eef0f3}
  body.g-sombre .gprim{background:#eef0f3;color:#17191e;border-color:#eef0f3}
  body.g-sombre .gprim:hover{background:#d6d9df}
  body.g-sombre .gsec{color:#eef0f3;border-color:#3a3f48}
  body.g-sombre .gtabs,body.g-sombre .gfit,body.g-sombre .gbar .lgl-pill,body.g-sombre .gapropos .lgl-pill{background:#22252b}
  body.g-sombre .gtab{color:#aab0bb}
  body.g-sombre .gtab:hover{color:#eef0f3}
  body.g-sombre .gtab.on{background:#2f333b;color:#eef0f3;box-shadow:none}
  body.g-sombre .gfit:hover,body.g-sombre .gbar .lgl-pill:hover,body.g-sombre .gbar .lgl[open] .lgl-pill,body.g-sombre .gapropos .lgl-pill:hover,body.g-sombre .gapropos .lgl[open] .lgl-pill{background:#2f333b}
  body.g-sombre .gbar .lgl-pill,body.g-sombre .gapropos .lgl-pill{color:#eef0f3}
  body.g-sombre .gbar .lgl a:hover,body.g-sombre .gapropos .lgl a:hover{color:#fff}
  body.g-sombre .gsep,body.g-sombre .gprog{background:#2a2d34}
  body.g-sombre .gprog i{background:#eef0f3}
  body.g-sombre .gpill,body.g-sombre .navp,body.g-sombre .barmenu,body.g-sombre .gbar .lgl-panel,body.g-sombre .gfind,body.g-sombre .gtoc,body.g-sombre .vign{background:#17191e;color:#eef0f3}
  body.g-sombre .gpill .pgin{background:#22252b;color:#eef0f3;border-color:#3a3f48}
  body.g-sombre .barmenu button{color:#eef0f3}
  body.g-sombre .barmenu button:hover,body.g-sombre .gtoc-e:hover{background:#262a31}
  body.g-sombre .gapropos{border-top-color:#2a2d34}
  body.g-sombre .gapropos .lgl-panel,body.g-sombre .vg{background:#22252b;color:#eef0f3}
  body.g-sombre .gfind input{color:#eef0f3}
  body.g-sombre .gfind input::placeholder{color:#aab0bb}
  body.g-sombre .gfindn.vide{color:#ff9b9b}
  body.g-sombre .gtoc,body.g-sombre .vign{border-right-color:#2a2d34}
  body.g-sombre .gtoc-t{border-bottom-color:#2a2d34}
  body.g-sombre .gtoc-e.on{background:#2f333b}
  body.g-sombre .vg.on{border-color:#eef0f3}
  body.g-sombre #load .lpct{color:#aab0bb}
  @media (max-width:640px){ body.g-sombre .gid .lgl-pill,body.g-sombre .gid .lgl-pill:hover,body.g-sombre .gid .lgl[open] .lgl-pill{background:transparent;color:#aab0bb} body.g-sombre .gid .lgl-pill:hover,body.g-sombre .gid .lgl[open] .lgl-pill{color:#eef0f3} }
`;

module.exports = { reglagesLecture, barreLecture, actionsDeLecture, contactDuLien, mailtoContact, sommaireHtml, LECTURE_CSS };
