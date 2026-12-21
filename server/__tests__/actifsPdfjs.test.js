// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// PDF.JS EST EMBARQUÉ ET SERVI DEPUIS NOTRE ORIGINE.
//
// Trois ans de CDN ont coûté : un tiers dans la CSP, un worker impossible à couvrir par SRI (il
// n'entre pas par une balise), un ballet d'empreintes pour le contourner — et un épinglage qui
// dépendait de ce que cdnjs voulait bien continuer de publier. Un actif de même origine EST nos
// octets : tout ce dispositif disparaît. Cinquième audit (pdf.js local, ≥ 6.2.108).

const fs = require("node:fs");
const player = require("../handler.js");

function contexte() {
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
    config: { supabaseUrl: "https://exemple.supabase.co", supabasePublishableKey: "k", mapsKey: "", extraFrameAncestors: [] },
  };
}

async function servir(asset) {
  player.init(contexte());
  const res = { statusCode: 0, entetes: {}, corps: null, setHeader(k, v) { this.entetes[k] = v; }, end(c) { this.corps = c; } };
  await player.handler({ method: "GET", headers: {}, socket: {}, query: { asset } }, res);
  return res;
}

describe("les actifs pdf.js sortent de notre origine, octet pour octet", () => {
  // Les chemins sont écrits en clair ici, et non relus dans la route : un banc qui lirait la
  // constante de la route ne verrait jamais la route revenir à `build/`.
  it.each([["pdf", "pdfjs-dist/legacy/build/pdf.min.mjs"], ["pdfworker", "pdfjs-dist/legacy/build/pdf.worker.min.mjs"]])(
    "?asset=%s sert exactement le fichier du paquet épinglé", async (asset, fichier) => {
      const res = await servir(asset);
      expect(res.statusCode).toBe(200);
      // ⚠️ OCTET POUR OCTET contre le paquet installé — pas « une réponse 200 » : un actif tronqué
      // ou substitué serait un 200 aussi.
      const attendu = fs.readFileSync(require.resolve(fichier));
      expect(Buffer.compare(Buffer.from(res.corps), attendu), "les octets servis ne sont pas ceux du paquet").toBe(0);
      expect(res.entetes["Content-Type"]).toContain("text/javascript");
      expect(res.entetes["X-Content-Type-Options"], "sans nosniff, un navigateur peut requalifier").toBe("nosniff");
      expect(res.entetes["Cache-Control"]).toContain("immutable");
    });

  it("un actif inconnu : 404, jamais un repli", async () => {
    const res = await servir("autre-chose");
    expect(res.statusCode, "servir autre chose que les deux actifs nommés ouvrirait la lecture du disque").not.toBe(200);
  });

  it("la version épinglée est EXACTE dans package.json — un ^ referait du CDN flottant en local", () => {
    const version = require("pdfjs-dist/package.json").version;
    const declaree = require("../../package.json").dependencies["pdfjs-dist"];
    expect(declaree, "épingler une version exacte, pas une plage").toBe(version);
    expect(version >= "6.2.108", "en dessous de 6.2.108, la vulnérabilité de juillet 2026 est ouverte (avis Mozilla)").toBe(true);
  });
});

// ⚠️ LE SPECTATEUR N'A PAS LE NAVIGATEUR DU DÉVELOPPEUR (18/11/2026, R0 d'un hôte). Un client a
// rejoint une présentation, a vu « Document indisponible. » et il est reparti au bout de deux minutes.
// Côté hôte, le fichier était parti entier, avec la même signature qu'au R0 réussi deux heures plus tôt.
// La cause était le build : on servait `build/`, le build MODERNE de pdf.js, qui appelle
// `Promise.try` (Safari 18.2+, Chrome 128+, Firefox 134+) et `Map.prototype.getOrInsertComputed`
// SANS les compléter. Un iPhone resté sous iOS 18.1 lève `Promise.try is not a function` dans le
// MessageHandler, `getDocument` rejette, et la page n'a rien d'autre à dire que « indisponible ».
// Le build `legacy/` porte ces compléments (core-js), posés seulement là où il en manque.
//
// Le banc retire au processus ce qui manque à ces navigateurs, puis charge un PDF avec LES OCTETS
// QUE LA ROUTE SERT, pas un chemin du paquet. Un build moderne y lève exactement l'erreur du terrain.
//
// Dimensions FIXES : le moteur (Node, pas WebKit) et la liste des API retirées (les trois relevées
// dans le build 6.3.289). Une API absente d'un vieux navigateur mais présente dans Node passe donc
// ce banc sans être vue. L'e2e en vrai Chrome ne la verrait pas davantage : il tourne sur un Chrome récent.
describe("un navigateur sans Promise.try ouvre quand même le document", () => {
  it("les octets servis chargent un PDF une fois Promise.try et getOrInsertComputed retirés", async () => {
    const os = require("node:os");
    const path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "pdfjs-ancien-navigateur-"));
    try {
      for (const [asset, nom] of [["pdf", "pdf.mjs"], ["pdfworker", "pdf.worker.mjs"]]) {
        const res = await servir(asset);
        expect(res.statusCode).toBe(200);
        fs.writeFileSync(path.join(dossier, nom), Buffer.from(res.corps));
      }
      // Un PDF d'une page, écrit à la main : aucune fixture, aucun réseau.
      // ⚠️ L'ERREUR EST ÉCRITE PAR LE SCRIPT, DE FAÇON SYNCHRONE. Laissée à Node, la trace d'une
      // exception non rattrapée recopie d'abord la ligne minifiée (des centaines de Ko), et le tube
      // est coupé à 64 Ko quand le processus meurt : le message utile n'arrivait jamais.
      const script = `
        import { writeSync } from "node:fs";
        const dire = (e) => { writeSync(1, "ERREUR=" + (e && e.name) + ": " + (e && e.message) + "\\n"); process.exit(2); };
        process.on("uncaughtException", dire);
        process.on("unhandledRejection", dire);
        delete Promise.try;
        for (const C of [Map, WeakMap]) { delete C.prototype.getOrInsertComputed; delete C.prototype.getOrInsert; }
        const pdfjs = await import(${JSON.stringify(path.join(dossier, "pdf.mjs"))});
        pdfjs.GlobalWorkerOptions.workerSrc = ${JSON.stringify(path.join(dossier, "pdf.worker.mjs"))};
        const pdf = "%PDF-1.4\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\\ntrailer<</Root 1 0 R>>\\n%%EOF";
        const tache = pdfjs.getDocument({ data: new TextEncoder().encode(pdf), isEvalSupported: false });
        const doc = await tache.promise;
        process.stdout.write("PAGES=" + doc.numPages + "\\n");
        await tache.destroy();
      `;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 60_000 });
      // ⚠️ ON LIT LA SORTIE, PAS SEULEMENT LE CODE DE SORTIE : un script qui n'aurait rien chargé
      // et fini proprement rendrait 0 lui aussi.
      const erreur = (r.stdout.match(/^ERREUR=.*$/m) || [r.error ? String(r.error) : `code ${r.status}`])[0];
      expect(r.stdout, `le PDF ne s'ouvre pas sans Promise.try — ${erreur}`).toContain("PAGES=1");
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  }, 90_000);

  it("⚠️ et l'URL n'est plus celle sous laquelle le build moderne est déjà en cache", () => {
    // La route répond `immutable` pour un an. Changer les octets sous l'URL d'avant n'atteindrait
    // pas les navigateurs qui l'ont déjà chargée : ce sont ceux des spectateurs réguliers d'un hôte.
    const { PDFJS, PDFJS_WORKER, PDFJS_VERSION } = require("../tiers.js");
    expect(PDFJS).not.toBe("/api/doc?asset=pdf&v=" + PDFJS_VERSION);
    expect(PDFJS_WORKER).not.toBe("/api/doc?asset=pdfworker&v=" + PDFJS_VERSION);
  });
});

// ⚠️ UN HÔTE SANS SERVEUR N'EMBARQUE QUE CE QU'IL VOIT NOMMÉ (18/11/2026, 0.1.185 retirée de
// l'instance dans l'heure). La 0.1.185 construisait le chemin des actifs à partir d'une constante
// (`pdfjs-dist/${PDFJS_BUILD}/build/…`, lu dans `tiers.js`). Le traceur de fichiers de Vercel
// (`@vercel/nft`) ne suit qu'un chemin écrit en toutes lettres. Il n'a donc pas embarqué
// `legacy/build`, et `?asset=pdf` a répondu 404 « actif indisponible » à TOUS les visiteurs. La
// présentation et la visionneuse ne pouvaient plus afficher aucun document. La 0.1.184 écrivait les
// deux chemins littéralement, et le traceur les voyait.
//
// Mesuré avec `@vercel/nft` 1.11.7 sur l'instance réelle : 0.1.185 → AUCUN fichier pdf.js tracé ;
// 0.1.184 → les deux fichiers de `build/`.
//
// Ce banc lit la FORME du code, pas le traceur : il n'a aucune dépendance, et il refuse précisément
// le geste qui a cassé. Dimension FIXE : un traceur futur qui cesserait de suivre même un littéral ne
// le ferait pas rougir. Seule une trace réelle le dirait.
describe("les actifs pdf.js sont nommés en toutes lettres, pour qu'un hôte les embarque", () => {
  const source = fs.readFileSync(require.resolve("../handler.js"), "utf8")
    .split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  const appels = [...source.matchAll(/require\.resolve\(([^)]*)\)/g)].map((m) => m[1].trim());

  it("chaque require.resolve de la route reçoit un chemin littéral, jamais une expression", () => {
    const construits = appels.filter((a) => !/^(["'])[^"'`$+]+\1$/.test(a));
    expect(construits, `chemin(s) construit(s), invisibles au traceur : ${construits.join(" | ")}`).toEqual([]);
  });

  it("et ces littéraux nomment les deux fichiers du build que l'URL annonce", () => {
    const { PDFJS_BUILD } = require("../tiers.js");
    const litteraux = appels.map((a) => a.slice(1, -1));
    // Sans cette ligne, l'URL pourrait dire `-legacy` pendant que la route sert `build/` : un
    // navigateur en cache garderait les octets d'un autre build sous un nom qui ment.
    expect(litteraux).toContain(`pdfjs-dist/${PDFJS_BUILD}/build/pdf.min.mjs`);
    expect(litteraux).toContain(`pdfjs-dist/${PDFJS_BUILD}/build/pdf.worker.min.mjs`);
  });
});

// ⚠️ LE GABARIT NE DOIT PLUS JAMAIS POINTER UN CDN POUR PDF.JS — garde sur la règle, comme pour
// jsonPourScript : une URL cdnjs réintroduite demain serait nommée ici avant d'être servie.
//
// ⚠️ ET LA GARDE NE NOMMAIT QU'UN SEUL HÔTE (alerte de scan #82, relevé du 23/08). Elle disait
// « pas cdnjs » là où la règle du dépôt est « je déclare ce que j'autorise ». Un pdf.js servi
// demain depuis `unpkg.com` ou n'importe quel autre CDN passait sans un mot : la liste noire ne
// connaît que ce qui a déjà mal tourné, et le prochain défaut n'est jamais celui-là.
//
// ⚠️ MON PROPRE BALAYAGE AVAIT LE MÊME DÉFAUT, ce qui vaut d'être écrit ici. En relevant les
// origines présentes, ma première expression régulière excluait `*` de la classe de caractères :
// SIX origines joker — `*.googleapis.com`, `*.gstatic.com`, `*.ggpht.com`, `*.googleusercontent.com`,
// `*.tile.openstreetmap.org`, `*.vercel.app` — ne correspondaient à rien et ne s'affichaient donc
// pas. Un lecteur qui ne voit pas une forme ne dit pas qu'il ne la voit pas ; il rend une liste
// courte, qui a l'air complète.
const ORIGINES_DECLAREES = {
  "cdn.jsdelivr.net": "supabase-js — épinglé en version exacte et empreinté dans TIERS",
  "unpkg.com": "leaflet (js + css) — épinglés en version exacte et empreintés dans TIERS",
  "accounts.google.com": "Google Sign-In, chargé par la page quand un client GSI est configuré",
  "api.elevenlabs.io": "synthèse vocale, appelée depuis le serveur",
  "maps.googleapis.com": "cartes Google, autorisées en CSP",
  "maps.gstatic.com": "actifs des cartes Google, autorisés en CSP",
  "*.googleapis.com": "joker CSP couvrant les sous-domaines Google appelés par les cartes",
  "*.gstatic.com": "joker CSP, même raison",
  "*.ggpht.com": "photos Street View / Places, autorisées en img-src",
  "*.googleusercontent.com": "photos de profil et de lieux, autorisées en img-src",
  "fonts.googleapis.com": "feuille de police, autorisée en CSP",
  "fonts.gstatic.com": "fichiers de police, autorisés en CSP",
  "nominatim.openstreetmap.org": "géocodage OpenStreetMap, autorisé en CSP",
  "*.tile.openstreetmap.org": "tuiles OSM (joker CSP)",
  "{s}.tile.openstreetmap.org": "tuiles OSM — `{s}` est le gabarit de sous-domaine de Leaflet, pas un hôte",
  "*.vercel.app": "encadrement par défaut : la démo hébergée peut encadrer le player",
  "interne": "base FACTICE de `new URL(req.url, \"http://interne\")` — aucun appel réseau ne part là",
};

describe("pdf.js ne sort plus de notre origine", () => {
  const src = require("./sourceDesPages.cjs").SOURCE_PAGES
    .split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

  const originesDuSource = () => {
    const trouvees = src.match(/https?:\/\/[A-Za-z0-9.*${}_-]+/g) || [];
    return [...new Set(trouvees.map((u) => u.replace(/^https?:\/\//, "")))].sort();
  };

  it("zéro cdnjs hors commentaires, et les CSP portent 'self'", () => {
    // ⚠️ ON INTERROGE LA LISTE DES ORIGINES, PAS LE TEXTE. `src.includes("cdnjs.cloudflare.com")`
    // disait la même chose et le disait bien — mais chercher un nom d'hôte dans une chaîne est le
    // motif que CodeQL classe en « Incomplete URL substring sanitization » (#82), parce que c'est
    // celui qui, DANS UN CONTRÔLE D'ACCÈS, laisse passer `cdnjs.cloudflare.com.evil.tld`. Ici ce
    // n'était pas un contrôle d'accès mais une affirmation d'absence : l'alerte visait à côté.
    //
    // ⚠️ ET JE L'AVAIS LAISSÉE OUVERTE EN CROYANT L'AVOIR RÉGLÉE. La PR précédente ajoutait la
    // liste blanche À CÔTÉ de cette ligne sans la retirer — le corps de la PR annonçait donc plus
    // que le diff ne faisait. Une alerte qui vise à côté et qu'on laisse ouverte use la liste
    // exactement autant qu'une vraie. La question posée à `originesDuSource()` est strictement la
    // même, et elle se lit mieux : l'hôte y est ou il n'y est pas, sans sous-chaîne.
    expect(originesDuSource(), "un CDN est revenu dans le code exécutable").not.toContain("cdnjs.cloudflare.com");
    expect(src).toContain('${scriptSrc ? scriptSrc + " \'self\'" : "\'self\'"}');
  });

  it("⚠️ et TOUTE origine externe du code exécutable est déclarée, avec sa raison", () => {
    // C'est la garde qui aurait attrapé un pdf.js servi depuis un CDN que personne n'a pensé à
    // interdire. Ajouter une origine sans écrire pourquoi elle est là fait échouer ce banc — et
    // c'est le seul moment où quelqu'un se posera la question.
    const inconnues = originesDuSource().filter((h) => !(h in ORIGINES_DECLAREES));
    expect(inconnues, `origine(s) non déclarée(s) : ${inconnues.join(", ")}`).toEqual([]);
  });

  it("⚠️ et la liste ne contient rien qui ait DISPARU du code", () => {
    // La contrepartie, sans laquelle la liste devient un cimetière : on pourrait satisfaire la
    // garde précédente en y ajoutant tout, pour toujours. Une déclaration qui ne correspond plus
    // à rien est une autorisation que personne ne relit.
    const presentes = new Set(originesDuSource());
    const mortes = Object.keys(ORIGINES_DECLAREES).filter((h) => !presentes.has(h));
    expect(mortes, `déclarée(s) mais absente(s) du code : ${mortes.join(", ")}`).toEqual([]);
  });

  it("les deux pages donnent au navigateur l'URL de NOS actifs", () => {
    expect(src).toContain('PDFJS = "/api/doc?asset=pdf&v=" + PDFJS_VERSION + "-" + PDFJS_BUILD');
    expect(src).toContain('PDFJS_WORKER = "/api/doc?asset=pdfworker&v=" + PDFJS_VERSION + "-" + PDFJS_BUILD');
    // les deux cfg les transportent
    expect((src.match(/pdfjsWorker: PDFJS_WORKER/g) || []).length).toBe(2);
    // et les deux boots importent depuis CFG — plus aucune balise, plus aucun ballet d'empreintes
    expect((src.match(/import\(CFG\.pdfjs\)/g) || []).length).toBe(2);
    expect(src.includes("workerBlobUrl"), "le ballet d'empreintes est censé avoir disparu avec le CDN").toBe(false);
  });
});

// ⚠️ UNE IMAGE JPEG 2000 DISPARAISSAIT DE LA PAGE, SANS UNE ERREUR (20/12/2026). Un hôte a ouvert un
// diagnostic amiante de 42 pages : la vignette qu'il dessine lui-même côté serveur montrait le logo et
// la photo de couverture, puis notre visionneuse prenait la place et les deux avaient disparu — le
// titre, les cadres, et un rectangle vide. Les images étaient en JPXDecode. pdf.js les décode par
// `openjpeg.wasm`, qu'il cherche à `${wasmUrl}openjpeg.wasm` ; aucun de nos `getDocument` ne passait
// `wasmUrl`, il cherchait donc `nullopenjpeg.wasm`, puis son repli JS au même chemin faux, et levait
// « OpenJPEG failed to initialize » DANS LE WORKER. La page, elle, se dessinait quand même.
//
// Dimensions FIXES : le moteur (Node, pas un navigateur — le WebAssembly n'y est soumis à aucune CSP)
// et le format (un codestream J2K de 8×8, pas un JP2 avec boîtes ni un JBIG2). Le chemin JBIG2 est le
// même mécanisme (`jbig2.wasm`, même préfixe) ; il n'est pas rejoué ici.
const { PDFJS_WASM } = require("../tiers.js");
const DECODEURS = ["openjpeg.wasm", "openjpeg_nowasm_fallback.js", "jbig2.wasm", "jbig2_nowasm_fallback.js"];

async function servirUrl(url) {
  player.init(contexte());
  const query = Object.fromEntries(new URL(url, "http://interne").searchParams);
  const res = { statusCode: 0, entetes: {}, corps: null, setHeader(k, v) { this.entetes[k] = v; }, end(c) { this.corps = c; } };
  await player.handler({ method: "GET", headers: {}, socket: {}, query }, res);
  return res;
}

describe("les décodeurs d'images de pdf.js sont servis, et chaque page les annonce", () => {
  it("le préfixe finit par « / » — sinon getDocument lève « Invalid factory url »", () => {
    expect(PDFJS_WASM.endsWith("/")).toBe(true);
  });

  // ⚠️ L'URL EST CELLE QUE PDF.JS FABRIQUE (préfixe + nom), pas une requête écrite à la main : c'est
  // la seule façon de confronter le format de `PDFJS_WASM` à ce que la route sait relire.
  it.each(DECODEURS)("préfixe + %s → exactement le fichier du paquet", async (nom) => {
    const res = await servirUrl(PDFJS_WASM + nom);
    expect(res.statusCode).toBe(200);
    const attendu = fs.readFileSync(require.resolve("pdfjs-dist/wasm/" + nom));
    expect(Buffer.compare(Buffer.from(res.corps), attendu), "les octets servis ne sont pas ceux du paquet").toBe(0);
    // Le repli est importé par `import()` : sous un autre type, le navigateur refuse le module.
    expect(res.entetes["Content-Type"]).toContain(nom.endsWith(".js") ? "text/javascript" : "application/wasm");
    expect(res.entetes["X-Content-Type-Options"]).toBe("nosniff");
    expect(res.entetes["Cache-Control"]).toContain("immutable");
  });

  it.each([
    ["le scripting PDF, jamais servi", "quickjs-eval.wasm"],
    ["un chemin qui remonte", "../package.json"],
    ["un fichier du paquet hors liste", "../legacy/build/pdf.min.mjs"],
    ["rien", ""],
    // Les noms qu'un objet JS porte déjà : la clé du cache ne doit jamais venir de l'URL.
    ["le prototype", "__proto__"],
    ["le constructeur", "constructor"],
  ])("%s : 404", async (_, nom) => {
    const res = await servirUrl(PDFJS_WASM + nom);
    expect(res.statusCode, `« ${nom} » a été servi : la liste n'est plus fermée`).toBe(404);
  });

  it("chaque getDocument du code de page passe wasmUrl", () => {
    const src = require("./sourceDesPages.cjs").SOURCE_PAGES
      .split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
    const appels = src.match(/getDocument\(\{[^}]*\}\)/g) || [];
    // Un comptage vide rendrait le « chacun » vrai de rien : visionneuse, audience, vignettes du fil.
    expect(appels.length).toBeGreaterThanOrEqual(3);
    const sans = appels.filter((a) => !/wasmUrl:/.test(a));
    expect(sans, `getDocument sans wasmUrl : ${sans.join(" | ")}`).toEqual([]);
  });

  it("une image JPEG 2000 se décode avec les octets servis — et pas sans eux", async () => {
    const os = require("node:os");
    const path = require("node:path");
    const { spawnSync } = require("node:child_process");
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "pdfjs-jpx-"));
    try {
      for (const [asset, nom] of [["pdf", "pdf.mjs"], ["pdfworker", "pdf.worker.mjs"]]) {
        fs.writeFileSync(path.join(dossier, nom), Buffer.from((await servir(asset)).corps));
      }
      fs.mkdirSync(path.join(dossier, "wasm"));
      for (const nom of DECODEURS) {
        fs.writeFileSync(path.join(dossier, "wasm", nom), Buffer.from((await servirUrl(PDFJS_WASM + nom)).corps));
      }
      // Un carré 8×8 rouge (220, 30, 40) en codestream J2K, fabriqué par OpenJPEG 2.5.3, et une page
      // qui le peint en entier. Aucune fixture, aucun réseau.
      const j2k = "/0//UQAvAAAAAAAIAAAACAAAAAAAAAAAAAAACAAAAAgAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEAAwQEAAH/XAANQEBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjP/kAAKAAAAAAAmAAH/k8+0CAMzz7QICJ/PtAgFyYCAgICAgICAgP/Z";
      const script = `
        import { writeSync } from "node:fs";
        const dire = (e) => { writeSync(1, "ERREUR=" + (e && e.name) + ": " + (e && e.message) + "\\n"); process.exit(2); };
        process.on("uncaughtException", dire);
        process.on("unhandledRejection", dire);
        const pdfjs = await import(${JSON.stringify(path.join(dossier, "pdf.mjs"))});
        pdfjs.GlobalWorkerOptions.workerSrc = ${JSON.stringify(path.join(dossier, "pdf.worker.mjs"))};
        const image = Buffer.from(${JSON.stringify(j2k)}, "base64");
        const contenu = "q 8 0 0 8 0 0 cm /Im0 Do Q";
        const pdf = Buffer.concat([
          Buffer.from("%PDF-1.4\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\\n"
            + "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 8 8]/Resources<</XObject<</Im0 4 0 R>>>>/Contents 5 0 R>>endobj\\n"
            + "4 0 obj<</Type/XObject/Subtype/Image/Width 8/Height 8/BitsPerComponent 8/Filter/JPXDecode/Length " + image.length + ">>stream\\n"),
          image,
          Buffer.from("\\nendstream endobj\\n5 0 obj<</Length " + contenu.length + ">>stream\\n" + contenu + "\\nendstream endobj\\ntrailer<</Root 1 0 R>>\\n%%EOF"),
        ]);
        for (const [cas, wasmUrl] of [["SANS", undefined], ["AVEC", ${JSON.stringify(path.join(dossier, "wasm") + path.sep)}]]) {
          const tache = pdfjs.getDocument({ data: new Uint8Array(pdf), isEvalSupported: false, verbosity: 0, wasmUrl });
          const page = await (await tache.promise).getPage(1);
          const ops = await page.getOperatorList();
          const id = ops.argsArray[ops.fnArray.indexOf(pdfjs.OPS.paintImageXObject)][0];
          const img = await Promise.race([new Promise((ok) => page.objs.get(id, ok)), new Promise((ok) => setTimeout(() => ok(null), 10_000))]);
          writeSync(1, cas + "=" + (img && img.data ? img.width + "x" + img.height + ":" + Array.from(img.data.slice(0, 3)).join(",") : "aucune") + "\\n");
          await tache.destroy();
        }
      `;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 60_000 });
      const erreur = (r.stdout.match(/^ERREUR=.*$/m) || [r.error ? String(r.error) : `code ${r.status}`])[0];
      // ⚠️ LE CAS « SANS » D'ABORD : il prouve que ce banc voit le défaut. S'il décodait lui aussi,
      // un pdf.js futur aurait trouvé ses décodeurs seul, et le cas « AVEC » ne prouverait plus rien.
      expect(r.stdout, `le banc ne reproduit plus le défaut — ${erreur}`).toContain("SANS=aucune");
      expect(r.stdout, `l'image JPEG 2000 ne se décode pas avec les octets servis — ${erreur}`).toContain("AVEC=8x8:220,30,40");
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  }, 90_000);
});
