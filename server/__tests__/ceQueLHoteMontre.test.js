// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// CE QUE L'HÔTE MONTRE DÉJÀ, IL LE DIT (0.1.190).
//
// Un hôte qui affiche tout un dossier dans son propre lecteur a sa liste, ses flèches, son « Fermer » et une image du
// document pendant qu'il charge. Mesuré chez lui le 17/12/2026 : 3 s en moyenne pour passer d'une vue à l'autre, à
// travers trois écrans d'attente successifs, dont NOTRE écran de marque à chaque document. Il demandait : ne rien
// dessiner qu'il dessine déjà, l'ambiance sombre, charger d'avance sans compter, et des images plus légères.
//
// ⚠️ LE RISQUE PROPRE À CE LOT : LA MESURE. Un document chargé d'avance (`prepare=1`) et jamais montré ne doit compter
// ni ouverture, ni seconde, ni page ; un document montré doit compter, même si l'hôte le dit avant la fin du chargement.
// Une lecture perdue ne se voit nulle part — d'où les essais qui font tourner la vraie page et relèvent ce qui part.
//
// Dimensions VARIÉES : chaque réglage présent / absent / mal écrit ; cadre ou non ; lien tracé ou aperçu ; `show` avant
// ou après le chargement ; version d'affichage servie, refusée, puis zoom. Dimensions TENUES FIXES : jsdom (ni mise en
// page ni chargement d'image : une doublure d'`Image` répond), aucun assistant, aucun mur d'accès.

const player = require("../handler.js");
const { viewerHtml } = require("../page-visionneuse.js");
const { reglagesLecture } = require("../gabarit-lecture.js");
const storage = require("../../context/storage.js");

function contexteMinimal(extra = {}) {
  return {
    plugins: {}, has: () => false,
    storage: { isAllowedUrl: () => true, async fetchFile() { return null; }, async put() {} },
    db: { async request() { return []; }, async selectAll() { return []; } },
    mail: { async send() {} },
    identity: { async verifyToken() { return null; }, roleOf: () => "", isAdmin: () => false, async canManageShares() { return false; } },
    limits: { async allow() { return true; } },
    branding: { async logo() { return ""; }, name: "", poweredBy: "", loaderName: "Studio", async forKey() { return null; }, title: (b) => b },
    errors: { async capture() {} },
    legal: { sourceUrl: "", legalUrl: "", privacyUrl: "", trackingNotice: "" },
    config: { supabaseUrl: "https://exemple.supabase.co", supabasePublishableKey: "cle", mapsKey: "", extraFrameAncestors: [] },
    ...extra,
  };
}

const lien = (query = {}, extra = {}) => ({
  slug: "abc123", doc_id: "d1", doc_title: "Notice", file_name: "notice.pdf",
  file_url: "https://exemple.supabase.co/storage/v1/object/public/r/notice.pdf",
  created_by: "conseiller@exemple.fr", recipient_email: "client@exemple.fr", parent_slug: null, allow_download: true,
  embed: true, lecture: reglagesLecture({ gabarit: "lecture", ...query }),
  ...extra,
});
function rendre(share) {
  player.init(contexteMinimal());
  return viewerHtml(share, "n0nce", "", null);
}
// Découpes par position, sans expression régulière : CodeQL relève à juste titre qu'un motif paresseux sur une page
// rendue peut devenir quadratique (#658). Une page de test n'en souffrirait pas, mais un motif sûr ne coûte rien.
/** Le texte entre `debut` et le premier `fin` qui suit, ou "" si l'un manque. */
function entre(texte, debut, fin) {
  const i = texte.indexOf(debut);
  if (i < 0) return "";
  const j = texte.indexOf(fin, i + debut.length);
  return j < 0 ? "" : texte.slice(i + debut.length, j);
}
const cfgDe = (html) => JSON.parse(entre(html, "var CFG=", ";\n"));
const classesDuCorps = (html) => entre(html, '<body class="', '"').split(" ").filter(Boolean);
/** Le contenu de <body>, sans la balise ouvrante ni la fermante. */
function corpsDe(html) {
  const ouvre = html.indexOf("<body");
  const debut = ouvre < 0 ? -1 : html.indexOf(">", ouvre);
  const fin = html.lastIndexOf("</body>");
  return debut < 0 ? html : html.slice(debut + 1, fin < 0 ? html.length : fin);
}

describe("reglagesLecture — ce que l'hôte prend à sa charge", () => {
  it("absent : tout comme avant", () => {
    expect(reglagesLecture({ gabarit: "lecture" })).toMatchObject({ theme: "", intro: true, arrows: "", close: "", prepare: false, variant: "" });
  });
  it("la valeur exacte, et rien d'autre", () => {
    expect(reglagesLecture({ gabarit: "lecture", theme: "dark", intro: "0", arrows: "host", close: "host", prepare: "1", variant: "display" }))
      .toMatchObject({ theme: "dark", intro: false, arrows: "host", close: "host", prepare: true, variant: "display" });
    expect(reglagesLecture({ gabarit: "lecture", theme: "Dark", intro: "non", arrows: "1", close: "true", prepare: "oui", variant: "light" }))
      .toMatchObject({ theme: "", intro: true, arrows: "", close: "", prepare: false, variant: "" });
  });
  it("sans le gabarit « lecture », aucun réglage n'existe", () => {
    expect(reglagesLecture({ theme: "dark", prepare: "1" })).toBeNull();
  });
});

describe("la page servie", () => {
  it("sans réglage, la balise et l'écran de chargement d'avant", () => {
    const html = rendre(lien());
    expect(classesDuCorps(html)).toEqual(["g-lecture"]);
    expect(html).toContain("class=lintro");
    expect(html).toContain("id=embedCloseBtn");
    expect(cfgDe(html)).toMatchObject({ preparer: false, affichage: "" });
  });
  it("`theme=dark` et `arrows=host` posent leur classe", () => {
    const html = rendre(lien({ theme: "dark", arrows: "host" }));
    expect(classesDuCorps(html)).toEqual(["g-lecture", "g-sombre", "g-fleches-hote"]);
  });
  it("`intro=0` : ni intro de marque, ni logo — seulement la place de l'échec", () => {
    const html = rendre(lien({ intro: "0" }, { brand_logo: "https://exemple.fr/logo.png", brand_name: "Promoteur" }));
    expect(classesDuCorps(html)).toContain("g-sans-intro");
    expect(html).not.toContain("class=lintro");
    expect(html).not.toContain("class=lbrand");
    expect(html).toContain("id=lpct");
  });
  it("`close=host` retire la croix d'un cadre, et seulement celle-là", () => {
    expect(rendre(lien({ close: "host" }))).not.toContain("id=embedCloseBtn");
    player.init(contexteMinimal());
    const apercu = viewerHtml({ ...lien({ close: "host" }), preview: true, slug: "", stream_url: "https://exemple.supabase.co/x.pdf" }, "n0nce", "", null);
    expect(apercu).toContain("id=closeBtn");
  });
  it("⚠️ `prepare=1` n'attend que dans un cadre, sur un lien tracé : seule, la page compterait sans jamais recevoir `show`", () => {
    expect(cfgDe(rendre(lien({ prepare: "1" }))).preparer).toBe(true);
    expect(cfgDe(rendre(lien({ prepare: "1" }, { embed: false }))).preparer).toBe(false);
    player.init(contexteMinimal());
    const apercu = viewerHtml({ ...lien({ prepare: "1" }), preview: true, slug: "", stream_url: "https://exemple.supabase.co/x.pdf" }, "n0nce", "", null);
    expect(cfgDe(apercu).preparer).toBe(false);
  });
  it("`variant=display` : l'adresse d'affichage est celle du fichier, avec la variante ; « Télécharger » garde l'original", () => {
    const html = rendre(lien({ variant: "display" }, { file_name: "vue.png" }));
    const cfg = cfgDe(html);
    expect(cfg.affichage).toBe(`${cfg.fileUrl}&variant=display`);
    expect(html).toContain(`id=dlBtn href="${cfg.fileUrl}"`);
  });
});

// ── La vraie page, dans jsdom, encadrée par une vraie fenêtre qui joue l'hôte. ─────────────────────────────────────
const EXPORTER = ";try{if(typeof Player!=='undefined')window.Player=Player;}catch(e){}";
const posesSurDocument = [];
const ajouterOrigine = document.addEventListener.bind(document);
document.addEventListener = (type, fn, opts) => { posesSurDocument.push([type, fn, opts]); return ajouterOrigine(type, fn, opts); };
// ⚠️ ET SUR LA FENÊTRE : l'écoute de `show` et le suivi d'une page précédente y vivent, et une page déjà mesurée qui
// répondrait encore ferait passer pour « compté » un document préparé.
const posesSurFenetre = [];
const ajouterFenetre = window.addEventListener.bind(window);
window.addEventListener = (type, fn, opts) => { posesSurFenetre.push([type, fn, opts]); return ajouterFenetre(type, fn, opts); };
const minuteurs = new Set(), repetes = new Set();
const armerOrigine = globalThis.setTimeout, repeterOrigine = globalThis.setInterval;
globalThis.setTimeout = function (fn, ms, ...args) { const id = armerOrigine(fn, ms, ...args); minuteurs.add(id); return id; };
globalThis.setInterval = function (fn, ms, ...args) { const id = repeterOrigine(fn, ms, ...args); repetes.add(id); return id; };
function retirerLesFantomes() {
  for (const [type, fn, opts] of posesSurDocument.splice(0)) document.removeEventListener(type, fn, opts);
  for (const [type, fn, opts] of posesSurFenetre.splice(0)) window.removeEventListener(type, fn, opts);
  for (const id of minuteurs) clearTimeout(id);
  for (const id of repetes) clearInterval(id);
  minuteurs.clear(); repetes.clear();
}
afterAll(() => retirerLesFantomes());

let hote = null, envoyes = [], images = [], observations = 0;
const vider = (ms = 20) => new Promise((r) => armerOrigine(r, ms));
/** Attend qu'une condition tienne (2 s au plus) : sous la suite entière, une durée fixe ne suffit pas toujours. */
async function attendre(cond, quoi) {
  for (let t = 0; t < 100 && !cond(); t += 1) await vider(20);
  expect(cond(), quoi).toBe(true);
}
const imageDeLaPage = () => document.querySelector("#pages img");
const toWire = (msg) => window.Player.bridge.toWire(msg);
const envoyer = async (msg) => { window.dispatchEvent(new window.MessageEvent("message", { data: toWire(msg), source: hote })); await vider(); };
const evenements = () => envoyes.map((e) => e.event);

function fauxPdfjs(total) {
  const vp = { width: 1100, height: 778 };
  const page = { rotate: 0, getViewport: () => ({ ...vp, scale: 1 }), render: () => ({ promise: Promise.resolve(), cancel() {} }), getTextContent: () => Promise.resolve({ items: [] }) };
  const pdf = { numPages: total, destroy() {}, getPage: () => Promise.resolve(page) };
  return { GlobalWorkerOptions: {}, getDocument() { return { promise: Promise.resolve(pdf), destroy() {} }; } };
}

/** Une doublure d'`Image` : relève chaque adresse demandée, et répond — sauf aux adresses que l'essai fait échouer. */
function doublureImage(echoue) {
  window.Image = function () {
    const i = document.createElement("img");
    let s = "";
    Object.defineProperty(i, "src", {
      get: () => s,
      set: (v) => {
        s = String(v); images.push(s);
        // `setTimeout`, pas `armerOrigine` : la réponse appartient à la page, elle doit mourir avec elle.
        setTimeout(() => {
          if (echoue(s)) { if (i.onerror) i.onerror(); return; }
          Object.defineProperty(i, "naturalWidth", { value: 1600, configurable: true });
          Object.defineProperty(i, "naturalHeight", { value: 900, configurable: true });
          if (i.onload) i.onload();
        }, 0);
      },
    });
    return i;
  };
}

async function monter(share, { pdfLent = false, avantChargement = null, echoue = () => false } = {}) {
  retirerLesFantomes();
  const html = rendre(share);
  document.documentElement.innerHTML = corpsDe(html);
  document.body.className = classesDuCorps(html).join(" ");
  const blocs = [...new window.DOMParser().parseFromString(html, "text/html").querySelectorAll("script")].map((s) => s.textContent || "").filter((c) => c.trim());
  window.pdfjsLib = fauxPdfjs(3);
  window.HTMLCanvasElement.prototype.getContext = () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }) });
  // Toute page observée est déclarée visible : c'est à ce moment seulement que la page pose son <img>.
  // ⚠️ `setTimeout`, pas `armerOrigine` : ce rappel appartient à la page, `retirerLesFantomes` doit pouvoir l'annuler.
  window.IntersectionObserver = function (rappel) { this.observe = (el) => { observations += 1; setTimeout(() => rappel([{ target: el, isIntersecting: true }]), 0); }; this.unobserve = () => {}; this.disconnect = () => {}; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const scroll = document.getElementById("scroll");
  Object.defineProperty(scroll, "clientHeight", { value: 500, configurable: true });
  Object.defineProperty(scroll, "clientWidth", { value: 900, configurable: true });
  // Ce qui part vers la mesure : le transport de repli (`fetch`), sendBeacon retiré pour le relever en clair.
  envoyes = []; images = []; observations = 0;
  Object.defineProperty(window.navigator, "sendBeacon", { value: undefined, configurable: true });
  window.fetch = (url, o) => {
    try { const b = JSON.parse((o && o.body) || "null"); if (b && b.event) envoyes.push(b); } catch { /* autre appel */ }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  };
  doublureImage(echoue);
  const cadre = document.createElement("iframe");
  document.body.appendChild(cadre);
  hote = cadre.contentWindow;
  Object.defineProperty(window, "parent", { get: () => hote, configurable: true });
  const CROCHET = "import(CFG.pdfjs)";
  for (const code of blocs) {
    const charge = pdfLent ? "new Promise(function(r){ setTimeout(function(){ r(window.pdfjsLib); }, 80); })" : "Promise.resolve(window.pdfjsLib)";
    window.eval((code.includes(CROCHET) ? code.split(CROCHET).join(charge) : code) + EXPORTER);
  }
  if (avantChargement) await avantChargement();
  await vider(pdfLent ? 200 : 40);
}

describe("⚠️ `prepare=1` — rien n'est mesuré avant `show`", () => {
  // Rouge par intermittence jusqu'au 27/12/2026 (« expected [ 'page' ] to deeply equal [] ») : sous charge, l'essai
  // précédent finissait avant les rappels de SON observateur, et sa page 3 arrivait dans le relevé de l'essai suivant.
  // Ici le retard est certain : on ne rend la main qu'aux microtâches, donc aucun minuteur n'a pu passer.
  it("⚠️ banc : une page démontée n'écrit plus dans le relevé de la suivante", async () => {
    const premiere = monter(lien());
    for (let i = 0; i < 1000 && !observations; i += 1) await Promise.resolve();
    expect(observations, "la première page est observée, ses rappels attendent").toBeGreaterThan(0);
    expect(evenements(), "et elle est mesurée").toEqual(["open"]);
    await monter(lien({ prepare: "1" }));
    await premiere;
    await attendre(() => window.__n === 3, "le document est chargé");
    await vider(100);
    expect(evenements()).toEqual([]);
  });
  it("sans `prepare`, l'ouverture part au chargement, comme toujours", async () => {
    await monter(lien());
    await attendre(() => evenements().includes("open"), "l'ouverture part");
  });
  it("préparé : le document se charge et s'annonce, mais aucune ouverture ne part", async () => {
    await monter(lien({ prepare: "1" }));
    await attendre(() => window.__n === 3, "le document est chargé");
    await vider(100);
    expect(evenements()).toEqual([]);
  });
  it("`show` : l'ouverture part, une seule fois", async () => {
    await monter(lien({ prepare: "1" }));
    await attendre(() => window.__n === 3, "le document est chargé");
    await envoyer({ type: "show" });
    await envoyer({ type: "show" });
    await attendre(() => evenements().includes("open"), "l'ouverture part");
    await vider(60);
    expect(evenements().filter((e) => e === "open")).toHaveLength(1);
  });
  it("⚠️ `show` reçu AVANT la fin du chargement n'est pas perdu", async () => {
    await monter(lien({ prepare: "1" }), { pdfLent: true, avantChargement: () => envoyer({ type: "show" }) });
    await attendre(() => window.__n === 3, "le document est chargé");
    await attendre(() => evenements().includes("open"), "l'ouverture part");
  });
  it("un `show` qui ne vient pas du parent ne compte pas", async () => {
    await monter(lien({ prepare: "1" }));
    await attendre(() => window.__n === 3, "le document est chargé");
    window.dispatchEvent(new window.MessageEvent("message", { data: toWire({ type: "show" }), source: window }));
    await vider(100);
    expect(evenements()).toEqual([]);
  });
});

describe("`variant=display` — la version d'affichage d'une image", () => {
  const image = (q) => lien({ variant: "display", ...q }, { file_name: "vue.png" });
  it("demandée d'abord, et c'est elle que la page affiche", async () => {
    await monter(image());
    const cfg = cfgDe(rendre(image()));
    await attendre(() => !!imageDeLaPage(), "la page pose son image");
    expect(images[0]).toBe(cfg.affichage);
    expect(imageDeLaPage().getAttribute("src")).toBe(cfg.affichage);
  });
  it("refusée : l'original, sans message d'erreur", async () => {
    await monter(image(), { echoue: (s) => s.includes("variant=display") });
    const cfg = cfgDe(rendre(image()));
    await attendre(() => !!imageDeLaPage(), "la page pose son image");
    expect(imageDeLaPage().getAttribute("src")).toBe(cfg.fileUrl);
    expect(document.body.hasAttribute("data-echec")).toBe(false);
  });
  it("au zoom, l'original remplace la version d'affichage en place", async () => {
    await monter(image());
    const cfg = cfgDe(rendre(image()));
    await attendre(() => !!imageDeLaPage(), "la page pose son image");
    document.getElementById("zin").click();
    await attendre(() => !!imageDeLaPage() && imageDeLaPage().getAttribute("src") === cfg.fileUrl, "l'original a remplacé la version d'affichage");
    expect(images).toContain(cfg.fileUrl);
  });
  it("sans la variante, seul l'original est demandé", async () => {
    await monter(lien({}, { file_name: "vue.png" }));
    expect(images.every((s) => !s.includes("variant="))).toBe(true);
  });
  it("une image porte sa classe : la pastille n'y garde que le zoom", async () => {
    await monter(image());
    expect(document.body.classList.contains("g-image")).toBe(true);
  });
});

describe("le fichier : la variante ne va qu'à la route de l'hôte", () => {
  const HOTE = storage.hostFetchBase({ PLAYER_HOST_FETCH_BASE: "https://app.exemple.fr/api/documents/" });
  const STOCKAGE = "https://exemple.supabase.co";
  const OPTIONS = { origins: [STOCKAGE], hostBase: HOTE, root: null, secret: "S" };
  const vrai = global.fetch;
  let entetes;
  beforeEach(() => { entetes = []; global.fetch = async (url, init) => { entetes.push(init.headers); return { status: 200, ok: true, headers: { get: () => null } }; }; });
  afterEach(() => { global.fetch = vrai; });
  it("à l'hôte, l'en-tête `x-player-variant: display`", async () => {
    await storage.fetchAllowedFile("https://app.exemple.fr/api/documents/doc?id=1", { variant: "display" }, OPTIONS);
    expect(entetes[0]["x-player-variant"]).toBe("display");
  });
  it("⚠️ à un stockage tiers, rien", async () => {
    await storage.fetchAllowedFile(`${STOCKAGE}/storage/v1/object/public/r/vue.png`, { variant: "display" }, OPTIONS);
    expect(entetes[0]["x-player-variant"]).toBeUndefined();
  });
  it("sans variante, rien", async () => {
    await storage.fetchAllowedFile("https://app.exemple.fr/api/documents/doc?id=1", {}, OPTIONS);
    expect(entetes[0]["x-player-variant"]).toBeUndefined();
  });
});

// ── 0.1.191 — le plein écran tenu par l'hôte, et l'ambiance changée sans recharger ──────────────────────────────────
/** Les messages reçus par l'hôte depuis la page, lus sur le fil. */
async function recusParLHote(geste) {
  const recus = [];
  const ecoute = (e) => { if (e.data && typeof e.data.type === "string") recus.push(e.data.type); };
  hote.addEventListener("message", ecoute);
  await geste();
  await vider(40);
  hote.removeEventListener("message", ecoute);
  return recus;
}
const touche = (key, o = {}) => document.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, ...o }));

describe("`fullscreen=host` — le plein écran est à l'hôte", () => {
  it("la valeur exacte, et rien d'autre", () => {
    expect(reglagesLecture({ gabarit: "lecture", fullscreen: "host" }).fullscreen).toBe("host");
    for (const v of ["Host", "1", "true", ""]) expect(reglagesLecture({ gabarit: "lecture", fullscreen: v }).fullscreen).toBe("");
  });
  it("dans un cadre seulement : hors cadre, il n'y a pas d'hôte à qui le demander", () => {
    expect(cfgDe(rendre(lien({ fullscreen: "host" }))).fsHote).toBe(true);
    expect(cfgDe(rendre(lien({ fullscreen: "host" }, { embed: false }))).fsHote).toBe(false);
    expect(cfgDe(rendre(lien({}))).fsHote).toBe(false);
  });
  it("F et « Plein écran » demandent le plein écran à l'hôte ; le cadre n'y passe jamais lui-même", async () => {
    await monter(lien({ fullscreen: "host" }));
    let demandes = 0;
    document.documentElement.requestFullscreen = () => { demandes += 1; return Promise.resolve(); };
    expect(await recusParLHote(() => touche("f"))).toContain("3dd-doc-fullscreen");
    expect(await recusParLHote(() => document.getElementById("fs").click())).toContain("3dd-doc-fullscreen");
    expect(demandes).toBe(0);
  });
  it("⚠️ ⌘F reste la recherche, une touche tenue ne répète rien, et F dans un champ reste une lettre", async () => {
    await monter(lien({ fullscreen: "host" }));
    expect(await recusParLHote(() => touche("f", { metaKey: true }))).not.toContain("3dd-doc-fullscreen");
    expect(await recusParLHote(() => touche("f", { repeat: true }))).not.toContain("3dd-doc-fullscreen");
    const champ = document.createElement("input");
    document.body.appendChild(champ);
    expect(await recusParLHote(() => champ.dispatchEvent(new window.KeyboardEvent("keydown", { key: "f", bubbles: true })))).not.toContain("3dd-doc-fullscreen");
  });
  it("sans le réglage : F ne dit rien à l'hôte, et le bouton garde le plein écran du cadre", async () => {
    await monter(lien({}));
    let demandes = 0;
    document.documentElement.requestFullscreen = () => { demandes += 1; return Promise.resolve(); };
    expect(await recusParLHote(() => touche("f"))).not.toContain("3dd-doc-fullscreen");
    expect(await recusParLHote(() => document.getElementById("fs").click())).not.toContain("3dd-doc-fullscreen");
    expect(demandes).toBe(1);
  });
});

describe("le message `theme` — l'ambiance change en place", () => {
  it("sombre puis clair, sans recharger : la classe suit, le document reste", async () => {
    await monter(lien({}));
    const avant = document.getElementById("pages");
    await envoyer({ type: "theme", theme: "dark" });
    expect(document.body.classList.contains("g-sombre")).toBe(true);
    await envoyer({ type: "theme", theme: "light" });
    expect(document.body.classList.contains("g-sombre")).toBe(false);
    expect(document.getElementById("pages")).toBe(avant);
  });
  it("une ambiance inconnue est un message mal formé : rien ne change", async () => {
    await monter(lien({ theme: "dark" }));
    window.dispatchEvent(new window.MessageEvent("message", { data: { type: "3dd-doc-theme", theme: "sepia" }, source: hote }));
    await vider();
    expect(document.body.classList.contains("g-sombre")).toBe(true);
  });
  it("⚠️ un `theme` qui ne vient pas du parent ne fait rien", async () => {
    await monter(lien({}));
    window.dispatchEvent(new window.MessageEvent("message", { data: toWire({ type: "theme", theme: "dark" }), source: window }));
    await vider();
    expect(document.body.classList.contains("g-sombre")).toBe(false);
  });
});

describe("le contrat", () => {
  it("`?contract=1` annonce les quatre capacités", async () => {
    player.init(contexteMinimal());
    const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = String(b == null ? "" : b); } };
    await player.handler({ method: "GET", headers: {}, socket: {}, query: { contract: "1" } }, res);
    const caps = JSON.parse(res.body).capabilities;
    for (const c of ["reading-prepare", "reading-theme", "reading-host-controls", "display-variant", "reading-host-fullscreen", "reading-theme-message"]) expect(caps).toContain(c);
  });
});
