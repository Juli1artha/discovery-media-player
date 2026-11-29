// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// UN DOCUMENT QUI NE CHARGE PAS (28/11/2026) — chez un hôte, sept plans de lots sur quatorze répondaient 404 : leur
// éditeur avait publié les adresses sans déposer les fichiers. La visionneuse finissait sur une phrase rouge dans son
// écran de chargement, « Impossible d'afficher ce document. », avec la barre de zoom toujours active au-dessus — des
// boutons qui n'avaient rien à zoomer — et aucun geste : ni recommencer, ni savoir si le fichier manquait ou si le
// réseau avait flanché.
//
// Ce qui est tenu ici : l'échec retire les outils qui agissent sur un document absent, dit la cause quand le serveur
// l'a dite (404/410 : le fichier n'est plus à cette adresse), et propose « Réessayer », qui relance vraiment le chargement.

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

async function htmlApercu(extra) {
  player.init(contexteMinimal());
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = String(b == null ? "" : b); } };
  await player.handler({ method: "GET", headers: {}, socket: {}, query: { preview: "1", url: "https://exemple.supabase.co/storage/v1/object/public/resources/plan.pdf", name: "plan.pdf", ...extra } }, res);
  return res.body;
}

/** Un pdf.js dont `getDocument` échoue (chaque appel lit `echecs`, compté) puis réussit une fois `echecs` épuisé. */
function fauxPdfjs(etat) {
  const page = { rotate: 0, getViewport: () => ({ width: 595, height: 842, scale: 1 }), render: () => ({ promise: Promise.resolve(), cancel() {} }), getTextContent: () => Promise.resolve({ items: [] }) };
  const pdf = { numPages: 2, destroy() {}, getPage: () => Promise.resolve(page) };
  return {
    GlobalWorkerOptions: {},
    getDocument() {
      etat.appels += 1;
      const erreur = etat.echecs.shift();
      return { promise: erreur ? Promise.reject(erreur) : Promise.resolve(pdf), destroy() {} };
    },
  };
}

// Les écouteurs posés sur `document` et les minuteurs survivent au remplacement du HTML (cf. affichagePage.test.js).
const posesSurDocument = [];
const ajouterOrigine = document.addEventListener.bind(document);
document.addEventListener = (type, fn, opts) => { posesSurDocument.push([type, fn, opts]); return ajouterOrigine(type, fn, opts); };
const minuteurs = new Set();
const armerOrigine = globalThis.setTimeout;
globalThis.setTimeout = function (fn, ms, ...args) { const id = armerOrigine(fn, ms, ...args); minuteurs.add(id); return id; };
function retirerLesFantomes() {
  for (const [type, fn, opts] of posesSurDocument.splice(0)) document.removeEventListener(type, fn, opts);
  for (const id of minuteurs) clearTimeout(id);
  minuteurs.clear();
}

const EXPORTER = ";try{if(typeof Player!=='undefined')window.Player=Player;}catch(e){}";
const attendre = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => armerOrigine(r, 0)); };

async function monter(echecs, query = {}, { importRefuse = false } = {}) {
  retirerLesFantomes();
  const html = await htmlApercu(query);
  document.documentElement.innerHTML = html.replace(/^[\s\S]*?<body[^>]*>/i, "").replace(/<\/body>[\s\S]*$/i, "");
  const balise = /<body([^>]*)>/i.exec(html);
  const classe = balise && /class=("?)([^\s">]+)\1/.exec(balise[1]);
  document.body.className = classe ? classe[2] : "";
  const analyse = new window.DOMParser().parseFromString(html, "text/html");
  // LA FEUILLE DE STYLE AUSSI : sans elle, « les outils sont masqués » serait vrai… et « les outils sont visibles »
  // aussi, puisque rien ne masquerait jamais rien. C'est elle qui décide de ce qu'on voit.
  for (const st of analyse.querySelectorAll("style")) { const n = document.createElement("style"); n.textContent = st.textContent; document.head.appendChild(n); }
  const blocs = [...analyse.querySelectorAll("script")].map((s) => s.textContent || "").filter((c) => c.trim());
  const etat = { appels: 0, echecs: [...echecs] };
  window.pdfjsLib = fauxPdfjs(etat);
  window.PlayerBot = { init() {} };
  window.HTMLCanvasElement.prototype.getContext = () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }) });
  window.IntersectionObserver = function () { this.observe = () => {}; this.unobserve = () => {}; this.disconnect = () => {}; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  Object.defineProperty(window, "parent", { get: () => window, configurable: true });
  const CROCHET = "import(CFG.pdfjs)";
  // `importRefuse` : la bibliothèque ne se charge pas (empreinte refusée, serveur en panne) — le chemin refuserWorker.
  const charge = importRefuse ? "Promise.reject(new Error('import refusé'))" : "Promise.resolve(window.pdfjsLib)";
  for (const code of blocs) window.eval(code.split(CROCHET).join(charge) + EXPORTER);
  await attendre();
  return etat;
}

/** Une réponse 404 telle que pdf.js la rejette (`ResponseException` depuis la v4, `MissingPDFException` avant). */
const introuvable = () => Object.assign(new Error('Missing PDF "plan.pdf".'), { name: "ResponseException", status: 404, missing: true });
const ancienIntrouvable = () => Object.assign(new Error("Missing PDF"), { name: "MissingPDFException" });
const reseau = () => Object.assign(new Error("Failed to fetch"), { name: "UnknownErrorException" });

const message = () => (document.getElementById("lpct") || {}).textContent || "";
const reessayer = () => document.getElementById("lretry");
const outilsVisibles = () => ["zin", "zout", "rotL", "rotR", "vignBtn"]
  .map((id) => document.getElementById(id))
  .filter((el) => el && window.getComputedStyle(el.closest(".zoom") || el).display !== "none");

describe("un document qui ne charge pas", () => {
  it("un 404 dit que le fichier n'est plus à cette adresse, pas seulement « impossible »", async () => {
    await monter([introuvable()]);
    expect(message()).toBe("Ce document n'est plus disponible à cette adresse.");
    expect(document.getElementById("lpct").className).toBe("lerr");
  });

  it("le 404 d'un pdf.js d'avant la v4 se reconnaît aussi", async () => {
    await monter([ancienIntrouvable()]);
    expect(message()).toBe("Ce document n'est plus disponible à cette adresse.");
  });

  it("une autre panne garde la phrase d'avant : on ne prétend pas savoir ce qu'on ignore", async () => {
    await monter([reseau()]);
    expect(message()).toBe("Impossible d'afficher ce document.");
  });

  it("l'échec retire le zoom, la rotation et les vignettes : ils n'ont rien sur quoi agir", async () => {
    await monter([reseau()]);
    expect(document.body.hasAttribute("data-echec")).toBe(true);
    expect(outilsVisibles()).toEqual([]);
  });

  it("un document qui charge garde ses outils", async () => {
    await monter([]);
    expect(document.body.hasAttribute("data-echec")).toBe(false);
    expect(reessayer()).toBeNull();
    expect(outilsVisibles().length).toBeGreaterThan(0);
  });

  it("« Réessayer » relance vraiment le chargement, et un succès rend la visionneuse", async () => {
    const etat = await monter([reseau()]);
    expect(etat.appels).toBe(1);
    const bouton = reessayer();
    expect(bouton && bouton.textContent).toBe("Réessayer");
    bouton.click();
    await attendre();
    expect(etat.appels).toBe(2);
    expect(window.__n).toBe(2);
    expect(document.body.hasAttribute("data-echec")).toBe(false);
    expect(reessayer()).toBeNull();
    expect(outilsVisibles().length).toBeGreaterThan(0);
  });

  it("une dépendance refusée ferme aussi les outils, mais sans « Réessayer » : un nouvel essai serait refusé pareil", async () => {
    const etat = await monter([], {}, { importRefuse: true });
    expect(message()).toBe("Document non affiche : une dependance n a pas pu etre verifiee.");
    expect(document.body.hasAttribute("data-echec")).toBe(true);
    expect(reessayer()).toBeNull();
    expect(etat.appels).toBe(0);
  });

  it("un second échec reprend l'état d'erreur, avec un seul bouton", async () => {
    const etat = await monter([reseau(), introuvable()]);
    reessayer().click();
    await attendre();
    expect(etat.appels).toBe(2);
    expect(message()).toBe("Ce document n'est plus disponible à cette adresse.");
    expect(document.querySelectorAll("#lretry").length).toBe(1);
    expect(document.body.hasAttribute("data-echec")).toBe(true);
  });
});
