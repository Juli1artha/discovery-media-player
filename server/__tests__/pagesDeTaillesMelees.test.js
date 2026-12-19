// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// UN DOCUMENT DONT LES PAGES N'ONT PAS TOUTES LA MÊME TAILLE NE SAUTE PAS AU DÉFILEMENT.
//
// ⚠️ LE CAS RÉEL (retour d'un hôte, 19/12/2026) : une plaquette commerciale — couverture A4 portrait, intérieur en
// doubles pages A3 paysage. Au téléphone, le document « sautait » de 264 à 528 px pendant qu'on le faisait défiler,
// et des cadres blancs « Page 7 » restaient à l'écran plusieurs secondes. Reproduit dans Safari iOS et dans Chrome
// sans ancrage du défilement ; un PDF tout en portrait, au même banc, ne bougeait pas d'un pixel.
//
// Trois causes, une par bloc ci-dessous :
//  1. chaque gabarit de page prenait la hauteur de la PAGE 1 : une double page qui se dessine rétrécit de moitié et
//     tout remonte ; oubliée deux pages plus loin, elle reprend la hauteur de la couverture et tout redescend ;
//  2. une page oubliée alors qu'elle était encore dans la zone de pré-rendu ne recevait plus aucun signal d'entrée :
//     elle restait « Page N » même entièrement à l'écran ;
//  3. tout `resize` reconstruisait le document — une variation de HAUTEUR seule (clavier, barre du navigateur)
//     repassait toutes les pages en gabarits gris et recalait la lecture.
//
// ⚠️ CE QUE CE BANC FAIT VARIER : la proportion des pages (une portrait, les autres paysage), et l'ordre d'arrivée des
// tailles. CE QU'IL TIENT FIXE : la rotation (0), le zoom (1), l'ajustement (« largeur »), le mode défilement continu.
// jsdom ne fait pas de mise en page : il éprouve les hauteurs POSÉES et les positions DEMANDÉES, pas l'écran.

const player = require("../handler.js");

function contexteMinimal() {
  return {
    plugins: {}, has: () => false,
    storage: { isAllowedUrl: () => true, async fetchFile() { return null; }, async put() {} },
    db: { async request() { return []; }, async selectAll() { return []; } },
    mail: { async send() {} },
    identity: { async verifyToken() { return null; }, roleOf: () => "", isAdmin: () => false, async canManageShares() { return false; } },
    limits: { async allow() { return true; } },
    branding: { async logo() { return ""; }, name: "", poweredBy: "", loaderName: "", async forKey() { return null; }, title: (b) => b },
    errors: { async capture() {} },
    legal: { sourceUrl: "", legalUrl: "", privacyUrl: "", trackingNotice: "" },
    config: { supabaseUrl: "https://exemple.supabase.co", supabasePublishableKey: "cle", mapsKey: "", extraFrameAncestors: [] },
  };
}

async function htmlVisionneuse() {
  player.init(contexteMinimal());
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = String(b == null ? "" : b); } };
  await player.handler({ method: "GET", headers: {}, socket: {}, query: { preview: "1", url: "https://exemple.supabase.co/storage/v1/object/public/resources/plaquette.pdf", name: "plaquette.pdf" } }, res);
  return res.body;
}

const TOTAL = 60;
const PORTRAIT = { width: 800, height: 1100 };    // la couverture
const PAYSAGE = { width: 1600, height: 1100 };    // l'intérieur : moitié moins haut à largeur égale
const LARGEUR_CHAMP = 900, HAUTEUR_CHAMP = 700;

/**
 * Un pdf.js de laboratoire. `tailles: "tout-de-suite"` livre chaque page à la demande ; `"a-la-main"` retient toutes
 * les pages sauf la 1 jusqu'à `livrerTailles()` — pour éprouver une taille qui arrive APRÈS que le lecteur a défilé.
 */
function fauxPdfjs({ tailles = "tout-de-suite", total = TOTAL } = {}) {
  const journal = { demandees: [], rendues: [] };
  const retenues = [];
  let libre = tailles !== "a-la-main";
  const page = (n) => {
    const t = n === 1 ? PORTRAIT : PAYSAGE;
    return {
      rotate: 0,
      getViewport: (o) => { const s = (o && o.scale) || 1; return { width: t.width * s, height: t.height * s, scale: s }; },
      render: () => { journal.rendues.push(n); return { promise: Promise.resolve(), cancel() {} }; },
    };
  };
  const pdf = {
    numPages: total, destroy() {},
    getPage: (n) => {
      journal.demandees.push(n);
      if (!libre && n !== 1) return new Promise((r) => retenues.push(() => r(page(n))));
      return Promise.resolve(page(n));
    },
  };
  return {
    journal,
    /** Livre les tailles retenues, et toutes les suivantes à la demande. */
    livrerTailles: () => { libre = true; while (retenues.length) retenues.shift()(); },
    lib: { GlobalWorkerOptions: {}, getDocument() { return { promise: Promise.resolve(pdf), destroy() {} }; } },
  };
}

/** Des observateurs d'intersection qu'on déclenche à la main : jsdom n'en a pas, et c'est la seule voie du rendu. */
function poserLesDoublures() {
  window.HTMLCanvasElement.prototype.getContext = () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }) });
  const observateurs = [];
  window.IntersectionObserver = function (cb, opts) {
    this.cb = cb; this.opts = opts || {}; this.vus = new Set();
    this.observe = (el) => { this.vus.add(el); };
    this.unobserve = (el) => { this.vus.delete(el); };
    this.disconnect = () => { this.vus.clear(); };
    observateurs.push(this);
  };
  return observateurs;
}

function poserLeChamp(el) {
  let largeur = LARGEUR_CHAMP;
  Object.defineProperty(el, "clientHeight", { value: HAUTEUR_CHAMP, configurable: true });
  Object.defineProperty(el, "clientWidth", { get: () => largeur, configurable: true });
  let st = 0;
  Object.defineProperty(el, "scrollTop", { get: () => st, set: (v) => { st = Math.max(0, Number(v) || 0); }, configurable: true });
  return { changerLargeur: (l) => { largeur = l; } };
}

const EXPORTER = ";try{if(typeof Player!=='undefined')window.Player=Player;}catch(e){}";
const attendre = async (n = 8) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0)); };

async function monter(opts) {
  const html = await htmlVisionneuse();
  document.documentElement.innerHTML = html.replace(/^[\s\S]*?<body[^>]*>/i, "").replace(/<\/body>[\s\S]*$/i, "");
  const blocs = [...new window.DOMParser().parseFromString(html, "text/html").querySelectorAll("script")]
    .map((s) => s.textContent || "").filter((c) => c.trim());
  const faux = fauxPdfjs(opts);
  window.pdfjsLib = faux.lib;
  window.PlayerBot = { init(v) { window.__V = v; } };
  const observateurs = poserLesDoublures();
  const champ = poserLeChamp(document.getElementById("scroll"));
  const CROCHET_IMPORT = "import(CFG.pdfjs)";
  let substitutions = 0;
  for (const code of blocs) {
    const n = code.split(CROCHET_IMPORT).length - 1;
    substitutions += n;
    try { window.eval((n ? code.split(CROCHET_IMPORT).join("Promise.resolve(window.pdfjsLib)") : code) + EXPORTER); } catch { /* dépendances absentes de jsdom */ }
  }
  expect(substitutions, "le crochet de chargement de pdf.js doit exister, sinon la page ne démarre jamais ici").toBe(1);
  await attendre();
  expect(window.__n, "le document est chargé").toBe((opts && opts.total) || TOTAL);
  const viewer = window.Player.viewer;
  const io = () => [...observateurs].reverse().find((o) => o.opts.rootMargin === viewer.PRERENDER_MARGIN);
  const ioCur = () => [...observateurs].reverse().find((o) => o.opts.rootMargin === viewer.CURRENT_PAGE_MARGIN);
  return { faux, V: window.__V, viewer, io, ioCur, champ, sc: document.getElementById("scroll") };
}

const page = (n) => document.querySelector('#pages .page[data-p="' + n + '"]');
const hauteur = (el) => parseInt(el.style.height, 10);
const dessinee = (n) => !!(page(n) && page(n).querySelector("canvas"));

describe("⚠️ pages de tailles mêlées : chaque gabarit a la hauteur de SA page", () => {
  it("⚠️ une double page paysage réserve la moitié d'une couverture portrait, pas la même hauteur", async () => {
    await monter();
    const w = parseInt(page(1).style.width, 10);
    expect(w, "contrôle : une largeur de page est posée").toBeGreaterThan(0);
    expect(hauteur(page(1))).toBe(Math.round(w * PORTRAIT.height / PORTRAIT.width));
    // Avant : 1 238 px ici pour la page 2 comme pour la 1 — la double page se dessinait à 619 et tout remontait de 619.
    expect(hauteur(page(2)), "le gabarit de la page 2 a SA hauteur").toBe(Math.round(w * PAYSAGE.height / PAYSAGE.width));
  });

  it("⚠️ l'espace réservé avant la fenêtre et la position d'un saut comptent les hauteurs réelles", async () => {
    const { V, sc } = await monter();
    const w = parseInt(page(1).style.width, 10);
    const h1 = Math.round(w * PORTRAIT.height / PORTRAIT.width), h = Math.round(w * PAYSAGE.height / PAYSAGE.width);
    V.scrollToPage(40);
    const f = V.fenetre;
    expect(f.debut, "contrôle : la page 1 est hors de la fenêtre, donc dans l'espaceur").toBeGreaterThan(2);
    // L'espaceur du haut porte la page 1 (portrait) puis des doubles pages, chacune suivie de l'écart de 16 px.
    expect(f.avant).toBe((h1 + 16) + (f.debut - 2) * (h + 16));
    expect(f.apres).toBe((TOTAL - f.fin) * (h + 16));
    // Le saut se pose sur le haut de la page 40 telle qu'elle est, pas telle que serait une 40ᵉ couverture.
    const haut = sc.scrollTop - (h1 + 16) - 38 * (h + 16);
    expect(haut, "le saut se pose au décalage du haut du conteneur").toBeGreaterThanOrEqual(0);
    expect(haut).toBeLessThan(40);
  });

  it("⚠️ une taille qui arrive APRÈS le défilement corrige la géométrie sans perdre la page lue", async () => {
    const { V, sc, faux } = await monter({ tailles: "a-la-main" });
    V.scrollToPage(30);
    const avant = sc.scrollTop;
    faux.livrerTailles();
    await attendre(20);
    const w = parseInt(page(30).style.width, 10);
    const h1 = Math.round(w * PORTRAIT.height / PORTRAIT.width), h = Math.round(w * PAYSAGE.height / PAYSAGE.width);
    expect(hauteur(page(30)), "le gabarit a pris sa vraie hauteur").toBe(h);
    // Avant les tailles, toutes les pages valaient la couverture : la 30ᵉ commençait à D + 29 × (h1 + 16).
    const D = avant - 29 * (h1 + 16);
    expect(D, "contrôle : le décalage du haut est petit et positif").toBeGreaterThanOrEqual(0);
    expect(D).toBeLessThan(40);
    // La lecture reste sur la page 30 : la position suit la nouvelle géométrie (jsdom : écart d'ancre nul).
    expect(sc.scrollTop, "la page lue reste en haut du cadre").toBe(D + (h1 + 16) + 28 * (h + 16));
    expect(sc.scrollTop, "contrôle : la position a bien changé").not.toBe(avant);
  });

  it("toutes les tailles d'un document court sont lues", async () => {
    const { faux } = await monter();
    await attendre(40);
    expect(new Set(faux.journal.demandees).size).toBe(TOTAL);
  });

  it("⚠️ la lecture des tailles est bornée : un document hostile de 50 000 pages n'en lit pas 50 000", async () => {
    const { faux } = await monter({ total: 50000 });
    await attendre(400);
    const distinctes = new Set(faux.journal.demandees).size;
    expect(distinctes, "contrôle : la lecture a bien commencé").toBeGreaterThan(100);
    expect(distinctes, "au plus 1 000 tailles lues ; au-delà, l'estimation de la page 1").toBeLessThanOrEqual(1000);
  });
});

describe("⚠️ une page encore dans la zone de pré-rendu n'est pas oubliée", () => {
  it("⚠️ la page courante qui avance de deux ne remet pas en gris une page que la zone voit encore", async () => {
    const { io, ioCur } = await monter();
    const entrer = (ns, dedans = true) => io().cb(ns.map((n) => ({ target: page(n), isIntersecting: dedans })));
    entrer([1, 2, 3, 4]);
    await attendre();
    expect([1, 2, 3, 4].every(dessinee), "contrôle : les quatre pages de la zone sont dessinées").toBe(true);
    // Des doubles pages basses tiennent à plusieurs dans l'écran + 500 px : la page courante passe à 4, la 1 est à plus de deux.
    ioCur().cb([{ target: page(4), isIntersecting: true }]);
    await attendre();
    // Avant : la page 1 repassait en gris, et l'observateur, qui les voyait encore, ne disait plus rien.
    expect(dessinee(1), "la page 1, encore dans la zone, reste dessinée").toBe(true);
  });

  it("le budget tient toujours : une page SORTIE de la zone et loin de la courante est bien oubliée", async () => {
    const { io, ioCur } = await monter();
    const entrer = (ns, dedans = true) => io().cb(ns.map((n) => ({ target: page(n), isIntersecting: dedans })));
    entrer([1, 2, 3, 4]);
    await attendre();
    entrer([1], false);
    ioCur().cb([{ target: page(4), isIntersecting: true }]);
    await attendre();
    expect(dessinee(1), "sortie de la zone et à plus de deux pages : oubliée").toBe(false);
    expect(page(1).classList.contains("ph")).toBe(true);
    expect(dessinee(3)).toBe(true);
  });
});

describe("⚠️ seul un changement de LARGEUR reconstruit le document", () => {
  it("⚠️ une variation de hauteur (clavier, barre du navigateur) garde les pages dessinées", async () => {
    const { io } = await monter();
    io().cb([1, 2, 3].map((n) => ({ target: page(n), isIntersecting: true })));
    await attendre();
    expect(dessinee(2), "contrôle : la page 2 est dessinée").toBe(true);
    window.dispatchEvent(new window.Event("resize"));
    await new Promise((r) => setTimeout(r, 250));
    // Avant : build() — toutes les pages en gabarits gris, et la lecture recalée en haut de la page courante.
    expect(dessinee(2), "même largeur : rien n'est reconstruit").toBe(true);
  });

  it("une largeur qui change reconstruit, comme avant", async () => {
    const { io, champ } = await monter();
    io().cb([1, 2, 3].map((n) => ({ target: page(n), isIntersecting: true })));
    await attendre();
    expect(dessinee(2)).toBe(true);
    champ.changerLargeur(600);
    window.dispatchEvent(new window.Event("resize"));
    await new Promise((r) => setTimeout(r, 250));
    expect(dessinee(2), "la largeur a changé : les pages sont refaites à la nouvelle taille").toBe(false);
  });
});
