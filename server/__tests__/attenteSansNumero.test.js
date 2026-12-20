// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// UNE PAGE EN ATTENTE NE RESSEMBLE PAS À UNE PAGE BLANCHE NUMÉROTÉE.
//
// ⚠️ LE RETOUR D'UN HÔTE (19/12/2026) : « ça saute, et des numéros de pages apparaissent ». Le gabarit d'une page pas
// encore dessinée était un cadre blanc portant « Page 7 » en gris : au téléphone, on le lisait comme une page du
// document, vide, avec son numéro. Le saut est corrigé (#665) ; l'attente, elle, restait un faux contenu.
//
// Ce qu'on veut : aucun texte dans le cadre, un fond de la teinte du document — celle de la page même quand elle a déjà
// été dessinée, sinon la moyenne de ce qui l'a été — et un nom pour les lecteurs d'écran, qui n'ont pas d'image à
// attendre. jsdom ne peint rien : il éprouve ce qui est POSÉ (texte, attributs, style), pas ce qui se voit.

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
  window.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage() {},
    getImageData: (x, y, w, h) => { const d = new Uint8ClampedArray((w || 1) * (h || 1) * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 200; d[i + 1] = 100; d[i + 2] = 50; d[i + 3] = 255; } return { data: d }; },
  });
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
const dessinee = (n) => !!(page(n) && page(n).querySelector("canvas"));

describe("⚠️ l'attente d'une page n'affiche pas de numéro", () => {
  it("⚠️ un gabarit pas encore dessiné n'a AUCUN texte, mais un nom pour les lecteurs d'écran", async () => {
    await monter();
    const el = page(2);
    expect(el.classList.contains("ph"), "contrôle : la page 2 attend").toBe(true);
    // Avant : « Page 2 », lu au téléphone comme une page vide du document.
    expect(el.textContent, "aucun numéro dans le cadre").toBe("");
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toMatch(/^Page 2\b.*chargement/);
    expect(el.getAttribute("aria-busy")).toBe("true");
  });

  it("une page dessinée rend la parole à son canvas : plus de nom ni d'attente sur le cadre", async () => {
    const { io } = await monter();
    io().cb([{ target: page(2), isIntersecting: true }]);
    await attendre();
    expect(dessinee(2), "contrôle : la page 2 est dessinée").toBe(true);
    const el = page(2);
    expect(el.hasAttribute("aria-busy")).toBe(false);
    expect(el.hasAttribute("aria-label"), "le canvas porte « Page 2 » : deux noms se liraient deux fois").toBe(false);
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.querySelector("canvas").getAttribute("aria-label")).toMatch(/Page 2\b/);
  });

  it("⚠️ une page libérée redevient une attente SANS numéro, et garde la teinte qu'elle avait", async () => {
    const { io, ioCur } = await monter();
    io().cb([1, 2, 3].map((n) => ({ target: page(n), isIntersecting: true })));
    await attendre();
    expect(dessinee(1), "contrôle : la page 1 est dessinée").toBe(true);
    io().cb([{ target: page(1), isIntersecting: false }]);
    ioCur().cb([{ target: page(4), isIntersecting: true }]);
    await attendre();
    const el = page(1);
    expect(el.classList.contains("ph"), "contrôle : la page 1 a été libérée").toBe(true);
    // Avant : innerHTML vidé puis textContent = « Page 1 ».
    expect(el.textContent).toBe("");
    expect(el.getAttribute("aria-busy")).toBe("true");
    expect(el.style.background || el.style.backgroundColor, "le cadre prend la teinte relevée sur la page dessinée").toMatch(/rgb\(200, ?100, ?50\)/);
  });

  it("une page jamais dessinée prend la teinte moyenne de ce qui l'a été", async () => {
    const { io } = await monter();
    expect(document.getElementById("pages").style.getPropertyValue("--attente"), "rien de dessiné : la teinte neutre de la feuille").toBe("");
    io().cb([{ target: page(1), isIntersecting: true }]);
    await attendre();
    // Moitié la moyenne (200, 100, 50), moitié le gris de la feuille (233, 235, 239) : la teinte, sans faire page.
    expect(document.getElementById("pages").style.getPropertyValue("--attente")).toMatch(/rgb\(217, ?168, ?145\)/);
  });

  it("la lueur d'attente s'arrête pour qui a demandé moins de mouvement", async () => {
    const html = await htmlVisionneuse();
    const css = (html.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join("\n");
    expect(css, "contrôle : la feuille est lue").toContain(".page{");
    expect(css).toMatch(/\.ph::after\{[^}]*animation/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce\)\{[^}]*\.ph::after\{[^}]*animation:none/);
  });
});
