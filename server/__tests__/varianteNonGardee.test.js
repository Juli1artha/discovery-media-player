// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// L'ORIGINAL RENDU À LA PLACE DE LA VERSION D'AFFICHAGE NE SE GARDE PAS (0.1.191).
//
// Constaté chez un hôte le 18/12/2026 : à la première vue d'une image, sa version d'affichage n'existe pas encore, et
// l'hôte rend l'original (18,6 Mo). La réponse partait avec `private, max-age=600` : rouverte dans les dix minutes, la
// même adresse — celle de la VERSION LÉGÈRE — resservait l'original depuis le cache du navigateur, alors que l'hôte
// avait fabriqué entre-temps sa version de 0,48 Mo. Seule une version que l'hôte CONFIRME (`x-player-variant: display`
// en réponse) se garde ; tout le reste repart à chaque fois.

const ID_SHARES = require.resolve("../shares.js");
const vraisShares = require("../shares.js");
const PARTAGE = {
  slug: "lien-1", doc_title: "Vue", file_url: "https://exemple.supabase.co/storage/v1/object/public/docs/vue.png",
  file_name: "vue.png", require_auth: false,
};
require.cache[ID_SHARES] = {
  id: ID_SHARES, filename: ID_SHARES, loaded: true,
  exports: {
    ...vraisShares, getShareBySlug: async () => PARTAGE, logView: async () => {}, upsertSession: async () => ({}),
    resoudreLien: async () => ({ share: PARTAGE, refus: null, ligne: PARTAGE }),
  },
};
const player = require("../handler.js");

let entetesRendus = {};
let demandes = [];
function initialiser() {
  player.init({
    plugins: {}, has: () => false,
    storage: {
      isAllowedUrl: () => true,
      async fetchFile(url, o) {
        demandes.push(o || {});
        const h = { "content-type": "image/png", ...entetesRendus };
        return { ok: true, status: 200, headers: { get: (k) => h[String(k).toLowerCase()] ?? null }, arrayBuffer: async () => Buffer.from("png") };
      },
      async put() {},
    },
    db: { async request() { return []; }, async selectAll() { return []; } },
    mail: { async send() {} },
    identity: { async verifyToken() { return null; }, roleOf: () => "", isAdmin: () => false, async canManageShares() { return false; } },
    limits: { async allow() { return true; } },
    branding: { async logo() { return ""; }, name: "Studio", poweredBy: "", loaderName: "", forKey: async () => null, title: (b) => b },
    errors: { async capture() {} },
    legal: { sourceUrl: "", legalUrl: "", privacyUrl: "", trackingNotice: "" },
    config: { supabaseUrl: "https://exemple.supabase.co", supabasePublishableKey: "k", mapsKey: "", extraFrameAncestors: [] },
  });
}
async function fichier(query) {
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = String(b == null ? "" : b); } };
  await player.handler({ method: "GET", headers: {}, socket: {}, query: { slug: "lien-1", file: "1", ...query } }, res);
  return res;
}
beforeEach(() => { entetesRendus = {}; demandes = []; initialiser(); });

describe("le cache d'une image demandée en version d'affichage", () => {
  it("l'hôte confirme sa version d'affichage : gardée dix minutes, comme tout fichier", async () => {
    entetesRendus = { "x-player-variant": "display", "content-type": "image/webp" };
    const r = await fichier({ variant: "display" });
    expect(r.statusCode).toBe(200);
    expect(demandes[0].variant).toBe("display");
    expect(r.headers["cache-control"]).toBe("private, max-age=600");
  });
  it("⚠️ l'hôte rend l'original (pas encore de version) : rien n'est gardé", async () => {
    const r = await fichier({ variant: "display" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["cache-control"]).toBe("private, no-store");
  });
  it("une confirmation mal écrite ne vaut pas confirmation", async () => {
    entetesRendus = { "x-player-variant": "original" };
    expect((await fichier({ variant: "display" })).headers["cache-control"]).toBe("private, no-store");
  });
  it("sans variante (le zoom, « Télécharger ») : l'original, gardé comme avant", async () => {
    const r = await fichier({});
    expect(demandes[0].variant).toBeUndefined();
    expect(r.headers["cache-control"]).toBe("private, max-age=600");
  });
});
