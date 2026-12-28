// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// LA PAGE, DANS UN VRAI NAVIGATEUR.
//
// ⚠️ POURQUOI CE BANC EXISTE : `jsdom` N'APPLIQUE PAS LA CSP. Nos 690 essais couvrent le serveur
// avec un `res` postiche qui se contente d'ENREGISTRER les en-têtes, et la page avec `jsdom` qui
// exécute tout script qu'on lui donne, nonce ou pas. Les deux moitiés sont vertes même quand la
// politique servie interdit exactement le script que la page a besoin d'exécuter — c'est-à-dire
// même quand la visionneuse est un écran blanc chez le visiteur.
//
// Le second hôte l'a formulé pour nous : un en-tête qu'on RELIT n'est pas un en-tête qu'on
// APPLIQUE. Seul un moteur qui refuse pour de vrai peut nous dire si nos règles laissent passer
// nos propres scripts. C'est la seule chose que ce banc apporte, et c'est pour ça qu'il coûte un
// navigateur.
//
// ⚠️ ET IL DOIT REFUSER AU MOINS UNE FOIS. Un collecteur de violations qui reste vide ne prouve
// rien : il est vide aussi quand on a oublié de le brancher. Le second essai plante donc deux
// scripts que la politique DOIT refuser, et exige de les voir refusés. Sans lui, le premier essai
// serait vert sur une page qui n'a jamais été surveillée.
//
// ── CE QUE LES MUTATIONS ONT APPRIS ─────────────────────────────────────────────────────────────
// Deux défauts posés à la main, pour savoir si ce banc sert à quelque chose :
//
//   • le nonce retiré de la balise du paquet navigateur → LES DEUX ESSAIS ROUGES. C'est le défaut
//     qu'aucun de nos 690 autres essais ne peut voir, et celui qui donne un écran blanc.
//
//   • une origine retirée de `script-src` → VERT, et le banc avait raison : la balise concernée
//     PORTE LE NONCE, et un nonce autorise aussi un script EXTERNE. L'entrée d'hôte lui est
//     redondante. Elle ne sert qu'aux scripts injetés par d'autres scripts, qui n'héritent
//     d'aucun nonce (le chargeur de cartes, par exemple) — les retirer casserait ceux-là.
//
// La seconde mutation avait d'abord été posée sur la balise de la page d'AUDIENCE en croyant
// toucher l'aperçu : elle ne mesurait rien. Une mutation dont on ne vérifie pas qu'elle a atterri
// raconte n'importe quoi — dans les deux sens.
//
// ── LA BASE D'ESSAI (constat P2-3) ──────────────────────────────────────────────────────────────
// Ce banc ne couvrait d'abord QUE l'aperçu local — la seule page servie sans base. La visionneuse
// tracée et la page d'audience, qui portent chacune leur propre politique et leur propre chemin
// d'authentification, répondaient 404 et n'étaient donc exercées par rien.
//
// `tools/postgrest-en-memoire.cjs` les débloque. Ce qui rend cette doublure honnête, c'est la
// discipline prise ailleurs : la garde de portabilité de la forge interdit depuis longtemps la
// syntaxe exotique, donc toute la surface tient en `table?colonne=eq.valeur`. Une contrainte posée
// pour rendre un portage possible finit par rendre une base d'essai possible.
//
// ⚠️ ET ELLE REFUSE PLUTÔT QUE D'INVENTER : un filtre qu'elle ne comprend pas renvoie un 400 qui
// le NOMME. Une doublure qui répondrait « aucun résultat » à une requête mal comprise ferait passer
// tous les essais en ne mesurant rien.
//
// ── CE QUE CE BANC NE COUVRE TOUJOURS PAS ───────────────────────────────────────────────────────
// Le mur d'accès visiteur : il dépend d'un greffon que le contexte autonome n'a pas, et un document
// « compte requis » y est donc fermé (404) plutôt que dégradé — c'est le bon comportement, mais il
// rend la page inatteignable ici. Trois pages sur quatre.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { creerPostgrestEnMemoire } = require("../tools/postgrest-en-memoire.cjs");
// ⚠️ L'inventaire des tiers vient du CODE, jamais d'une copie tenue ici : une URL recopiée dans un
// banc reste juste jusqu'au jour où on monte une version, et ce jour-là le banc mesure l'ancienne.
const { TIERS } = require("../server/handler.js");

const SLUG_TRACE = "essai-trace";
const SLUG_PDF = "essai-pdf-reel";
const SLUG_PDF_LONG = "essai-pdf-long";
const SLUG_COUCHE = "essai-couche";
const SLUG_PLAQUETTE = "essai-plaquette";
const SLUG_IMG_LARGE = "essai-img-large";
const SLUG_DIRECT = "essai-direct";
const SLUG_URL_MUETTE = "url-muette";
const SLUG_PRESENT_PDF = "direct-pdf-reel";
const SLUG_SOMBRE = "essai-sombre";
const SLUG_BOT = "essai-bot";

/** Octets réels de chaque dépendance, récupérés une fois et rejoués ensuite. */
const octets = {};

/**
 * Un PDF MINIMAL mais VALIDE — une page, un texte, offsets xref calculés au lieu d'être bricolés.
 * pdf.js refuse une table xref fausse : ce fabriquant est la seule façon d'avoir une fixture
 * qu'on comprend octet par octet, sans dépendance.
 */
// ⚠️ `rotate` FABRIQUE LE CAS QUI PIÈGE LA ROTATION : un document numérisé en paysage porte
// `/Rotate 90` dans le fichier. C'est le seul document capable de montrer qu'on COMPOSE la
// rotation du lecteur avec celle du fichier, au lieu de l'écraser.
function fabriquerPdf(nPages = 1, rotate = null, format = [612, 792]) {
  // Objets : 1 catalogue, 2 arbre de pages, 3 police, puis DEUX objets par page (page + flux).
  const objets = [];
  const idsPages = [];
  for (let i = 0; i < nPages; i++) idsPages.push(4 + i * 2);
  objets.push("<< /Type /Catalog /Pages 2 0 R >>");
  objets.push(`<< /Type /Pages /Kids [${idsPages.map((n) => `${n} 0 R`).join(" ")}] /Count ${nPages} >>`);
  objets.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const flux = [];
  for (let i = 0; i < nPages; i++) {
    objets.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${format.join(" ")}]${rotate === null ? "" : ` /Rotate ${rotate}`} /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    const contenu = `BT /F1 24 Tf 72 720 Td (Page ${i + 1}) Tj ET`;
    flux.push(contenu);
    objets.push(null);                       // marque : le flux, écrit à part
  }
  let corps = "%PDF-1.4\n";
  const positions = [];
  let iFlux = 0;
  for (let i = 0; i < objets.length; i++) {
    positions.push(corps.length);
    if (objets[i] === null) {
      const f = flux[iFlux++];
      corps += `${i + 1} 0 obj\n<< /Length ${f.length} >>\nstream\n${f}\nendstream\nendobj\n`;
    } else {
      corps += `${i + 1} 0 obj\n${objets[i]}\nendobj\n`;
    }
  }
  const debutXref = corps.length;
  corps += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n`;
  for (const pos of positions) corps += String(pos).padStart(10, "0") + " 00000 n \n";
  corps += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${debutXref}\n%%EOF`;
  return Buffer.from(corps, "latin1");
}

// PNG 4×4 valide. Une IMAGE et pas un PDF : le chemin image ne demande pas pdf.js, donc le banc
// prouve le démarrage de la page sans dépendre du rendu d'une bibliothèque tierce.
// ⚠️ UNE IMAGE RECTANGULAIRE, ET C'EST TOUT SON INTÉRÊT. Le PNG 4x4 ci-dessous est CARRÉ :
// échanger sa largeur et sa hauteur ne change rien, donc il ne peut pas montrer qu'une rotation
// a bien fait pivoter la BOÎTE. Relevé en écrivant ce banc, sur un contrôle qui passait à vide.
const PNG_40x20 =
  "iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAIAAABwJOjsAAAAe0lEQVR42u3NkRrCYBiA0Z+iKIpGURSNomg0il6KoigajUZRNAreJ4qiKIpG0WgUjbqKLqTv3MBJCSc4xRnOMcMFLnGFOa5xgwWWuEVwh3s84BErrLHBE56xxQte8YZ3fOATX9jhG3sc8IMjfjFFHHHEEUccccQR/0/8Az50ex25bN05AAAAAElFTkSuQmCC";

const PNG_4x4 =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAF0lEQVR4nGP8z8Dwn4GKgImaho0aOGwMBADSlwHhSSSXfwAAAABJRU5ErkJggg==";

/**
 * Le navigateur du système, jamais un téléchargement.
 *
 * On dépend de `playwright-core` — le pilote SANS les navigateurs. Un contributeur qui clone le
 * dépôt installe quelques mégaoctets, pas quelques centaines, et le banc se sert du Chrome qu'il
 * a déjà. Les images d'Ubuntu de la forge en embarquent un.
 */
function chercherChrome() {
  const candidats = [
    process.env.PLAYER_E2E_CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidats.find((c) => { try { fs.accessSync(c, fs.constants.X_OK); return true; } catch { return false; } }) || "";
}

const chrome = chercherChrome();

// ⚠️ SUR LA FORGE, L'ABSENCE DE NAVIGATEUR EST UNE PANNE, PAS UNE DISPENSE. Un banc qui s'esquive
// tout seul le jour où l'image change de contenu laisserait exactement le trou qu'il est censé
// fermer — et personne ne lirait la ligne « ignoré ». En local, on passe notre chemin en le disant.
if (!chrome && !process.env.CI) {
  console.warn("\n⚠️  navigateur réel : ignoré — aucun Chrome trouvé.\n" +
    "   Installez Google Chrome, ou donnez le chemin dans PLAYER_E2E_CHROME.\n");
}

describe.skipIf(!chrome && !process.env.CI)("la page démarre dans un vrai navigateur", () => {
  let serveur, port, navigateur, racine, base, tables;

  beforeAll(async () => {
    racine = fs.mkdtempSync(path.join(os.tmpdir(), "player-e2e-"));
    fs.writeFileSync(path.join(racine, "essai.png"), Buffer.from(PNG_4x4, "base64"));
    // ⚠️ LE MÊME PNG, SOUS UN NOM SANS EXTENSION. C'est le cas que le second hôte a compté chez lui :
    // 23 documents dont l'URL ne porte aucune extension. Seul le nom déclaré en base dit la vérité.
    fs.writeFileSync(path.join(racine, "sans-extension"), Buffer.from(PNG_4x4, "base64"));
    const fichier = pathToFileURL(path.join(racine, "essai.png")).href;

    // La base d'essai (constat P2-3) : sans elle, la visionneuse tracée et la page d'audience
    // répondent 404, et deux des trois politiques de sécurité du produit restent inexercées.
    fs.writeFileSync(path.join(racine, "essai-reel.pdf"), fabriquerPdf());
    // Un document LONG : c est le seul qui puisse montrer que les canvas ne s accumulent pas.
    fs.writeFileSync(path.join(racine, "essai-long.pdf"), fabriquerPdf(40));
    // Le document DÉJÀ couché : MediaBox portrait + /Rotate 90, comme un scan de plan.
    fs.writeFileSync(path.join(racine, "essai-couche.pdf"), fabriquerPdf(6, 90));
    // Onze pages A4 couché : la plaquette sur laquelle le zoom perdait la page lue.
    fs.writeFileSync(path.join(racine, "essai-plaquette.pdf"), fabriquerPdf(11, null, [842, 595]));
    fs.writeFileSync(path.join(racine, "large.png"), Buffer.from(PNG_40x20, "base64"));
    const graine = {
      commercial_doc_shares: [{
        id: 9, slug: SLUG_COUCHE, doc_id: "doc-couche", revoked: false, require_auth: false,
        file_url: pathToFileURL(path.join(racine, "essai-couche.pdf")).href, file_name: "essai-couche.pdf",
        doc_title: "Déjà couché", allow_download: false, created_by: "moi@exemple.fr",
        recipient_email: "client@exemple.fr",
        }, {
          id: 11, slug: SLUG_PLAQUETTE, doc_id: "doc-plaquette", revoked: false, require_auth: false,
          file_url: pathToFileURL(path.join(racine, "essai-plaquette.pdf")).href, file_name: "essai-plaquette.pdf",
          doc_title: "Plaquette", allow_download: false, created_by: "moi@exemple.fr",
          recipient_email: "client@exemple.fr",
        }, {
          id: 10, slug: SLUG_IMG_LARGE, doc_id: "doc-img-large", revoked: false, require_auth: false,
          file_url: pathToFileURL(path.join(racine, "large.png")).href, file_name: "large.png",
          doc_title: "Image large", allow_download: false, created_by: "moi@exemple.fr",
          recipient_email: "client@exemple.fr",
        }, {
        id: 4, slug: SLUG_PDF_LONG, doc_id: "doc-pdf-long", revoked: false, require_auth: false,
        file_url: pathToFileURL(path.join(racine, "essai-long.pdf")).href, file_name: "essai-long.pdf",
        doc_title: "Document long", allow_download: false, created_by: "moi@exemple.fr",
        recipient_email: "client@exemple.fr",
      }, {
        id: 1, slug: SLUG_TRACE, doc_id: "doc-1", revoked: false, require_auth: false,
        file_url: fichier, file_name: "essai.png", doc_title: "Document d'essai",
        allow_download: true, created_by: "moi@exemple.fr", recipient_email: "client@exemple.fr",
        created_at: "2026-08-17T00:00:00Z",
      }, {
        id: 2, slug: SLUG_PDF, doc_id: "doc-pdf", revoked: false, require_auth: false,
        file_url: pathToFileURL(path.join(racine, "essai-reel.pdf")).href, file_name: "essai-reel.pdf",
        doc_title: "PDF réel", allow_download: true, created_by: "moi@exemple.fr",
        recipient_email: "client@exemple.fr", created_at: "2026-08-17T00:00:00Z",
      }, {
        // Marque sombre : la SEULE différence visuelle est le loader (#load.ldark) — un état
        // TRANSITOIRE, invisible pour un axe lancé après chargement. L'essai dédié le fige.
        id: 3, slug: SLUG_SOMBRE, doc_id: "doc-1", revoked: false, require_auth: false,
        file_url: fichier, file_name: "essai.png", doc_title: "Document d'essai",
        brand_dark: true, allow_download: true, created_by: "moi@exemple.fr",
        recipient_email: "client@exemple.fr", created_at: "2026-08-17T00:00:00Z",
      }, {
        // Lien avec AGENT : les surcouches notation/quiz/au revoir/reprise n'existent que là.
        id: 4, slug: SLUG_BOT, doc_id: "doc-1", revoked: false, require_auth: false,
        file_url: fichier, file_name: "essai.png", doc_title: "Document d'essai",
        bot_enabled: true, bot_guided: true, allow_download: true, created_by: "moi@exemple.fr",
        recipient_email: "client@exemple.fr", created_at: "2026-08-17T00:00:00Z",
      }],
      doc_presentations: [{
        id: 1, slug: SLUG_DIRECT, doc_id: "doc-1", active: true, current_page: 1, write_seq: 0,
        file_url: fichier, file_name: "essai.png", doc_title: "Document d'essai",
        presenter_name: "Léa", owner_email: "moi@exemple.fr",
        last_seen: new Date(0).toISOString(),
        created_at: "2026-08-17T00:00:00Z", updated_at: "2026-08-17T00:00:00Z",
      }, {
        // ⚠️ L'URL MENT : elle ne porte aucune extension. Seul `file_name` dit que c'est une image.
        id: 2, slug: SLUG_URL_MUETTE, doc_id: "doc-2", active: true, current_page: 1, write_seq: 0,
        file_url: pathToFileURL(path.join(racine, "sans-extension")).href,
        file_name: "plan.png", doc_title: "Plan",
        presenter_name: "Léa", owner_email: "moi@exemple.fr",
        last_seen: new Date(0).toISOString(),
        created_at: "2026-08-17T00:00:00Z", updated_at: "2026-08-17T00:00:00Z",
      }, {
        // ⚠️ SANS CETTE LIGNE, LE CHEMIN CANVAS DE L'AUDIENCE N'EST EXERCÉ PAR RIEN : les deux
        // présentations ci-dessus portent des IMAGES. Une mutation posée sur le nommage du canvas
        // audience (`cv.setAttribute('role','img')` retiré) est restée VERTE — c'est elle qui a
        // exigé cette présentation sur le PDF réel.
        id: 3, slug: SLUG_PRESENT_PDF, doc_id: "doc-pdf", active: true, current_page: 1, write_seq: 0,
        file_url: pathToFileURL(path.join(racine, "essai-reel.pdf")).href, file_name: "essai-reel.pdf",
        doc_title: "PDF réel", presenter_name: "Léa", owner_email: "moi@exemple.fr",
        last_seen: new Date(0).toISOString(),
        created_at: "2026-08-17T00:00:00Z", updated_at: "2026-08-17T00:00:00Z",
      }],
      // ⚠️ DÉCLARÉES VIDES, ET C'EST LE SUJET. La doublure répond « relation inexistante » sur une
      // table non déclarée, comme un vrai PostgREST : ce que le player ÉCRIT doit donc figurer ici.
      // Le schéma que ces pages touchent cesse d'être implicite — et une écriture vers une table
      // oubliée se voit tout de suite, au lieu de disparaître dans un tableau vide.
      commercial_doc_views: [],
      commercial_doc_sessions: [],
      doc_presentation_attendees: [],
      doc_presentation_messages: [],
    };
    // ⚠️ On garde l'objet RENDU : la doublure travaille sur une table sans prototype, distincte
    // de la graine. Inspecter la graine reviendrait à regarder là où personne n'écrit.
    ({ serveur: base, tables } = creerPostgrestEnMemoire(graine));
    await new Promise((resolve) => base.listen(0, "127.0.0.1", resolve));

    // ⚠️ AVANT le `require` : le serveur autonome fabrique son contexte à l'import, à partir de
    // l'environnement. Régler quoi que ce soit après ne servirait à rien.
    process.env.SUPABASE_URL = `http://127.0.0.1:${base.address().port}`;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "cle-d-essai-sans-valeur";
    process.env.PLAYER_LOCAL_ROOT = racine;
    ({ serveur } = require("../bin/serve.js"));
    await new Promise((resolve) => serveur.listen(0, "127.0.0.1", resolve));
    port = serveur.address().port;

    // ⚠️ LES VRAIS OCTETS, DÉSORMAIS — les empreintes l'exigent (P2-4). Une doublure inventée est
    // refusée par le navigateur avant d'être exécutée, ce qui est exactement le comportement
    // recherché en production : le banc ne peut donc plus servir n'importe quoi sous ces URL. On
    // les récupère UNE fois, ici, et on les rejoue ensuite depuis la mémoire.
    //
    // Ce que ça achète en plus : ces octets sont ceux que les CDN servent AUJOURD'HUI. Les hacher
    // et comparer aux empreintes du code confronte les deux exemplaires du même fait — sans quoi
    // une empreinte périmée ne se verrait que chez un visiteur, sous la forme d'une page morte.
    for (const [cle, tiers] of Object.entries(TIERS)) {
      let reponse;
      try { reponse = await fetch(tiers.url); } catch (erreur) {
        throw new Error(`CDN injoignable pour ${cle} (${tiers.url}) : ${erreur.message}\n`
          + "Ce banc a besoin des octets réels depuis que les empreintes sont posées. "
          + "Si le réseau est en cause, ce n'est PAS une régression du player.");
      }
      if (!reponse.ok) throw new Error(`${cle} : le CDN répond ${reponse.status} sur ${tiers.url}`);
      octets[cle] = Buffer.from(await reponse.arrayBuffer());
    }

    if (!chrome) throw new Error("aucun navigateur : installez Chrome ou renseignez PLAYER_E2E_CHROME");
    const { chromium } = require("playwright-core");
    navigateur = await chromium.launch({ executablePath: chrome });
  }, 120_000);

  afterAll(async () => {
    if (navigateur) await navigateur.close();
    if (serveur) await new Promise((resolve) => serveur.close(resolve));
    if (base) await new Promise((resolve) => base.close(resolve));
    if (racine) fs.rmSync(racine, { recursive: true, force: true });
  });

  /**
   * Une page surveillée : toute violation de la politique remonte ici.
   *
   * ⚠️ `addInitScript` et pas un script d'après-chargement : l'écoute doit être en place AVANT le
   * premier script de la page, sinon on rate précisément les refus du démarrage.
   *
   * ⚠️ LES CDN SONT REJOUÉS DEPUIS LA MÉMOIRE, avec leurs octets réels récupérés une fois plus
   * haut. Une seule requête par fichier et par exécution, quel que soit le nombre de pages
   * ouvertes — et surtout des octets qui satisfont les empreintes, condition sans laquelle le
   * navigateur refuserait les scripts avant de les exécuter.
   *
   * La substitution ne dispense de rien, et ça a été VÉRIFIÉ plutôt que supposé : en retirant à la
   * fois le nonce de la balise et l'origine de la politique, le script est refusé — la doublure
   * n'est jamais appelée, la violation remonte. Le navigateur confronte la CSP à l'URL demandée
   * avant de savoir qui répondra ; l'interception vient après le refus, pas avant.
   */
  async function ouvrirPageSurveillee(chemin) {
    const page = await navigateur.newPage();
    // ⚠️ MESURER L'ÉTAT STABLE, PAS UNE TRANSITION (P2 onzième audit — l'E2E a échoué une fois sur
    // le contraste de `.page` en `reprise`, vert au second passage : une transition d'overlay
    // mesurée à mi-course fabrique un faux contraste). On coupe les animations pour axe.
    await page.emulateMedia({ reducedMotion: "reduce" });
    const violations = [];
    await page.exposeFunction("__violation", (d) => { violations.push(d); });
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        window.__violation({ directive: e.violatedDirective, bloque: String(e.blockedURI).slice(0, 120) });
      });
    });
    // Chaque URL de l'inventaire est rejouée avec SES octets. On route par URL exacte plutôt que
    // par joker : deux fichiers vivent sous cdnjs, et servir l'un pour l'autre ferait échouer une
    // empreinte parfaitement juste.
    for (const [cle, tiers] of Object.entries(TIERS)) {
      await page.route(tiers.url, (route) => route.fulfill({
        status: 200, contentType: "application/javascript", body: octets[cle],
      }));
    }
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    const reponse = await page.goto(`http://127.0.0.1:${port}${chemin}`, { waitUntil: "load" });
    return { page, violations, erreurs, reponse };
  }

  // ⚠️ DEUX EXEMPLAIRES DU MÊME FAIT, CONFRONTÉS UNE FOIS. L'empreinte écrite dans le code dit ce
  // qu'on CROIT que le CDN sert ; les octets récupérés plus haut disent ce qu'il sert. Tant que
  // personne ne les met côte à côte, une empreinte périmée ne se manifeste que chez un visiteur,
  // sous la forme d'une page morte — et rien, dans nos essais, ne l'aurait annoncée.
  //
  // Ce n'est pas un contrôle de sécurité : quiconque intercepterait le CDN nous tromperait ici
  // comme ailleurs. C'est un contrôle d'ENTRETIEN — il attrape la montée de version dont on a
  // oublié de recalculer l'empreinte, qui est le seul scénario réaliste.
  it("les empreintes du code sont celles des octets que les CDN servent", () => {
    for (const [cle, tiers] of Object.entries(TIERS)) {
      const reelle = "sha384-" + crypto.createHash("sha384").update(octets[cle]).digest("base64");
      expect(`${cle} → ${reelle}`).toBe(`${cle} → ${tiers.sri}`);
    }
  });

  it("la visionneuse s'exécute et affiche le document, sans qu'une seule règle la refuse", async () => {
    const { page, violations, erreurs, reponse } = await ouvrirPageSurveillee("/preview/essai.png");
    expect(reponse.status()).toBe(200);
    expect(reponse.headers()["content-security-policy"]).toContain("default-src 'none'");

    // Le compteur de pages n'est posé que par le script embarqué : s'il vaut 1, le script a tourné.
    await page.waitForFunction(() => window.__n === 1, null, { timeout: 15_000 });
    // ⚠️ ET LE DESSIN VIENT APRÈS. La page est construite par un `IntersectionObserver` : au moment
    // où le compteur passe à 1, l'image n'existe pas encore dans le document. Attendre le compteur
    // puis lire l'image tout de suite, c'est mesurer un instant où il n'y a rien à voir.
    await page.waitForFunction(
      () => { const i = document.querySelector("#pages .page img"); return !!i && i.naturalWidth > 0; },
      null, { timeout: 15_000 });

    const etat = await page.evaluate(() => ({
      player: typeof window.Player,
      pages: document.getElementById("pg") && document.getElementById("pg").textContent,
      image: (() => { const i = document.querySelector("#pages .page img"); return i ? [i.naturalWidth, i.naturalHeight] : null; })(),
      pdfjs: typeof window.pdfjsLib,
      supabase: typeof window.supabase,
    }));

    expect(etat.player).toBe("object");          // le paquet navigateur est là
    expect(etat.pages).toBe("Page 1 / 1");       // il a lu le document
    expect(etat.image).toEqual([4, 4]);          // et le fichier a traversé le serveur, décodé

    // ⚠️ ET LES DÉPENDANCES TIERCES SONT ARRIVÉES. Sans ces deux lignes, une empreinte fausse
    // passait inaperçue ici : un refus d'intégrité ne déclenche AUCUN événement de violation —
    // il n'écrit qu'une ligne dans la console. Un document image se serait affiché sans supabase,
    // donc sans présence, sans chat et sans présentation en direct, et le banc aurait dit « vert ».
    // Mesuré : la mutation d'une empreinte ne rougissait qu'un seul essai avant cet ajout.
    expect(etat.pdfjs).toBe("object");
    expect(etat.supabase).toBe("object");

    expect(violations).toEqual([]);
    expect(erreurs).toEqual([]);
    await page.close();
  }, 60_000);

  it("la politique refuse pour de vrai — un script sans nonce, et une origine étrangère", async () => {
    const { page, violations } = await ouvrirPageSurveillee("/preview/essai.png");
    await page.waitForFunction(() => window.__n === 1, null, { timeout: 15_000 });

    // Exactement le défaut qu'on redoute : une balise de script qui perdrait son nonce.
    await page.evaluate(() => {
      const s = document.createElement("script");
      s.textContent = "window.__intrus = 1;";
      document.head.appendChild(s);
      const t = document.createElement("script");
      t.src = "https://exemple-non-autorise.invalid/x.js";
      document.head.appendChild(t);
    });
    await page.waitForFunction(() => window.__violation && document.readyState === "complete", null, { timeout: 5_000 });
    await page.waitForTimeout(300);

    // Le script sans nonce n'a pas tourné…
    expect(await page.evaluate(() => window.__intrus)).toBeUndefined();
    // …et les DEUX refus sont remontés jusqu'ici. C'est ce qui rend le vert du premier essai
    // signifiant : l'instrument sait dire non.
    expect(violations.length).toBeGreaterThanOrEqual(2);
    expect(violations.every((v) => v.directive.startsWith("script-src"))).toBe(true);
    expect(violations.some((v) => v.bloque === "inline")).toBe(true);
    expect(violations.some((v) => v.bloque.includes("exemple-non-autorise.invalid"))).toBe(true);
    await page.close();
  }, 60_000);

  /**
   * LE WORKER DE pdf.js, QUAND LE CDN NE SERT PAS CE QU'ON ATTEND.
   *
   * ⚠️ CE N'EST PAS UNE EMPREINTE MUTÉE, C'EST LE CDN QUI CHANGE — la menace réelle. On rejoue le
   * worker avec des octets altérés : l'empreinte du code reste juste, c'est la réponse qui ment.
   *
   * ⚠️ ET LES DEUX REPLIS PLUS DOUX ONT ÉTÉ MESURÉS AVANT D'ÊTRE ÉCARTÉS. Rendre l'URL distante :
   * pdf.js l'enveloppe lui-même dans un blob de même origine et exécute le code non vérifié —
   * c'était le comportement livré. Laisser la valeur vide : pdf.js déduit une adresse par défaut
   * depuis sa propre position sur le CDN et le charge quand même. Les deux annulaient l'empreinte
   * en silence, et aucun raisonnement ne l'aurait dit : il a fallu regarder les workers créés.
   */
  // ⚠️ LE TEST QUE TROIS ANS DE CDN RENDAIENT IMPOSSIBLE. Le chemin PDF n'était jamais éprouvé au
  // banc — la fixture était une image, exprès, pour ne pas dépendre d'un CDN. pdf.js vient
  // désormais de NOTRE origine : un VRAI PDF, rendu par le VRAI worker, dans un VRAI Chromium.
  // (Le test du worker-CDN-trafiqué vivait ici : son modèle de menace a disparu avec le CDN —
  // l'intégrité d'un actif de même origine est celle du serveur, éprouvée octet pour octet en
  // unitaire.)
  // ⚠️ LE LECTEUR NE DOIT PAS GARDER TOUTES LES PAGES (P1 audit externe).
  //
  // `rendered[n]` n'était jamais évincé, les canvas restaient dans le DOM, et le DPR n'était pas
  // plafonné : sur un écran haute densité un seul canvas pèse quelques dizaines de mégaoctets, donc
  // un document long parcouru en entier faisait exploser la mémoire de l'onglet.
  //
  // Ce banc est le SEUL qui puisse le voir : jsdom n'a pas de canvas, et un test unitaire du script
  // ne rendrait rien. On parcourt donc 40 pages dans un vrai Chromium et on compte.
  //
  // Depuis la virtualisation, les NŒUDS aussi sont bornés — pas seulement les canvas : un document
  // de 10 000 pages ne pose plus 10 000 éléments. Le total se lit donc sur le document, plus dans
  // le DOM ; et un parcours qui n'aurait pas eu lieu se voit à `cur`, resté au début.
  it("un document long : les canvas restent bornés après un parcours complet", async () => {
    const ctx = await navigateur.newContext();
    const page = await pageAvecLecteur(ctx);
    await page.waitForFunction(
      () => { const c = document.querySelector("#pages .page canvas"); return !!c && c.width > 0; },
      { timeout: 25_000 });
    const total = await page.evaluate(() => window.__viewerEssai.numPages);
    expect(total, "la fixture doit bien avoir 40 pages, sinon ce banc ne prouve rien").toBe(40);

    // Parcours complet, page par page, par le geste du lecteur, en laissant le rendu se faire.
    let maxVus = 0, maxNoeuds = 0;
    for (let n = 1; n <= 40; n++) {
      await page.evaluate((i) => { document.getElementById("scroll").scrollTop = window.__essaiPositionDe(i); }, n);
      await new Promise((r) => setTimeout(r, 60));
      const { vus, noeuds } = await page.evaluate(() => ({
        vus: document.querySelectorAll("#pages .page canvas").length,
        noeuds: document.querySelectorAll("#pages .page").length,
      }));
      if (vus > maxVus) maxVus = vus;
      if (noeuds > maxNoeuds) maxNoeuds = noeuds;
    }
    await new Promise((r) => setTimeout(r, 400));
    expect(await page.evaluate(() => window.__viewerEssai.cur),
      "le lecteur n'est pas arrivé au bout : le parcours n'a pas eu lieu, et ses bornes ne valent rien")
      .toBeGreaterThanOrEqual(38);

    // Fenêtre = page courante ± 3, plus quelques rendus en vol : une dizaine est large, quarante ne
    // l'est pas. Seuil LARGE : on détecte l'EFFONDREMENT du principe, pas une consommation exacte.
    expect(maxVus,
      `${maxVus} canvas simultanés sur un document de 40 pages : les pages ne sont plus évincées,\n`
      + "et la mémoire de l'onglet suit la longueur du document.")
      .toBeLessThanOrEqual(12);
    expect(maxNoeuds,
      `${maxNoeuds} éléments de page simultanés sur un document de 40 pages : la fenêtre virtuelle\n`
      + "ne retire plus les pages éloignées, et le DOM suit la longueur du document.")
      .toBeLessThanOrEqual(12);
    await page.close(); await ctx.close();
  });

  // ⚠️ LE TAMPON D'UN CANVAS EST BORNÉ EN PIXELS — et c'est CETTE borne qui mord, pas celle du DPR.
  //
  // Le code pose deux plafonds : le DPR effectif (2) puis le nombre de pixels du canvas (4 M). Ma
  // première version de ce test affirmait le rapport tampon/affiché ≤ 2 pour éprouver le DPR — et
  // retirer le plafond de DPR ne la faisait PAS rougir, parce que le budget de pixels ramenait déjà
  // le rapport à 1,41. Deux mécanismes, un seul observable : le test ne distinguait rien.
  //
  // On affirme donc la propriété qui borne vraiment la mémoire — le nombre de pixels — et on note
  // que le plafond de DPR lui est REDONDANT dans cette configuration : il ne sert que là où le
  // budget ne mord pas (petite page, écran très dense).
  // ⚠️ TROIS CHEMINS QUE LA 0.1.123 NE BORNAIT PAS — et qu'aucun essai d'ici ne pouvait voir, parce
  // qu'ils ne parcouraient que le défilement à zoom 100 %. Le jeu d'essai ne pouvait pas produire le
  // phénomène : deuxième fois en deux jours. (Relevé par un audit externe.)
  //
  // ⚠️ ON PILOTE LE LECTEUR PAR UNE COUTURE QUI EXISTE DÉJÀ : `PlayerBot.init(VIEWER)` reçoit la
  // surface du lecteur au démarrage. En déclarant `window.PlayerBot` AVANT le chargement, le banc
  // récupère cette surface sans qu'une seule ligne de production change pour lui.
  //
  // ⚠️ LE LECTEUR EST VIRTUALISÉ : LA PAGE 30 N'EXISTE PAS avant qu'on s'en approche. Les bancs qui
  // cherchaient `.page[data-p="30"]` pour y défiler ne trouvaient plus rien — et l'un d'eux, écrit
  // avec `if (el)`, passait VERT sans avoir bougé. On déduit donc la position d'une page de la
  // géométrie des pages déjà nées (toutes de même hauteur, à pas constant) : c'est le geste du
  // lecteur — un défilement brut — et non `scrollToPage`, qui périmerait lui-même ce que certains
  // bancs veulent voir périmer par le geste.
  async function pageAvecLecteur(ctx) {
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      window.PlayerBot = { init: (v) => { window.__viewerEssai = v; } };
      window.__essaiPositionDe = (n) => {
        const sc = document.getElementById("scroll");
        const nees = document.querySelectorAll("#pages .page");
        if (nees.length < 2) return NaN;
        const haut = (el) => el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
        const pas = haut(nees[1]) - haut(nees[0]);
        return haut(nees[0]) + (n - Number(nees[0].dataset.p)) * pas;
      };
    });
    await p.goto(`http://127.0.0.1:${port}/doc/${SLUG_PDF_LONG}`, { waitUntil: "load" });
    await p.waitForFunction(() => !!window.__viewerEssai && window.__viewerEssai.numPages > 1, { timeout: 25_000 });
    return p;
  }
  const canvasVus = (p) => p.evaluate(() => document.querySelectorAll("#pages .page canvas").length);

  it("mode UNE-PAGE, 40 pages parcourues : les canvas restent bornés", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.evaluate(() => window.__viewerEssai.enterOnePage());
    await p.waitForFunction(() => window.__viewerEssai.onePage === true, { timeout: 10_000 });

    let pire = 0;
    for (let n = 1; n <= 40; n++) {
      await p.evaluate((i) => window.__viewerEssai.showPage(i), n);
      await new Promise((r) => setTimeout(r, 70));
      const vus = await canvasVus(p);
      if (vus > pire) pire = vus;
    }
    // Fenêtre une-page = courante, suivante, précédente — plus ce qui est en vol.
    expect(pire,
      `${pire} canvas simultanés en mode une-page sur 40 pages : les pages précédentes restent dans\n`
      + "le DOM. Une présentation guidée de 100 pages finirait avec près de 100 canvas — c'est le\n"
      + "chemin que la fenêtre glissante du défilement ne couvrait pas.")
      .toBeLessThanOrEqual(6);
    await p.close(); await ctx.close();
  });

  it("une page libérée ne porte jamais de couche texte orpheline", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.evaluate(() => window.__viewerEssai.enterOnePage());
    // Navigation TRÈS rapide : les couches de texte partent et reviennent après la libération.
    for (let n = 1; n <= 25; n++) await p.evaluate((i) => window.__viewerEssai.showPage(i), n);
    await new Promise((r) => setTimeout(r, 900));
    const orphelines = await p.evaluate(() => {
      let n = 0;
      for (const el of document.querySelectorAll("#pages .page")) {
        if (el.querySelector(".textLayer") && !el.querySelector("canvas")) n += 1;
      }
      return n;
    });
    expect(orphelines,
      "une couche texte s'est posée sur une page libérée : elle la ressuscite en bloc de texte\n"
      + "sélectionnable flottant sur un cadre vide.")
      .toBe(0);
    await p.close(); await ctx.close();
  });

  it("zoom poussé au MAXIMUM : aucun canvas ne crève le budget de pixels", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
    const p = await pageAvecLecteur(ctx);
    // On zoome par le VRAI bouton, jusqu'à ce que le libellé cesse de bouger (plafond atteint).
    let libelle = "";
    for (let i = 0; i < 20; i++) {
      await p.click("#zin");
      await new Promise((r) => setTimeout(r, 60));
      const l = await p.evaluate(() => document.getElementById("zlbl").textContent);
      if (l === libelle) break;
      libelle = l;
    }
    await new Promise((r) => setTimeout(r, 600));
    expect(libelle, "le zoom doit avoir atteint son maximum, sinon ce banc n'éprouve rien").toBe("300%");
    const pire = await p.evaluate(() => {
      let m = 0;
      for (const c of document.querySelectorAll("#pages .page canvas")) m = Math.max(m, c.width * c.height);
      return m;
    });
    expect(pire, "aucun canvas rendu au zoom maximal : la mesure ne mesure rien").toBeGreaterThan(0);
    expect(pire,
      `un canvas fait ${(pire / 1e6).toFixed(1)} M pixels au zoom 300 %, soit environ\n`
      + `${Math.round(pire * 4 / 1048576)} Mo pour UNE page — le plancher du facteur de rendu annule\n`
      + "le budget exactement quand il devrait mordre.")
      .toBeLessThanOrEqual(4.2e6);
    await p.close(); await ctx.close();
  });

  // ── LOT 1 : LE ZOOM AU GESTE ──────────────────────────────────────────────────────────────────
  //
  // ⚠️ CE QUI DOIT ÊTRE PROUVÉ N'EST PAS « le zoom marche ». Le pincement zoomait l'écran entier
  // parce que PERSONNE n'écoutait wheel + ctrlKey — sur trackpad, un pincement arrive sous cette
  // forme, pas comme un événement tactile. Trois choses se prouvent ici : la visionneuse RÉCLAME le
  // geste (c'est ce qui empêche le navigateur de zoomer la page), elle ne reconstruit qu'UNE fois
  // quel que soit le nombre d'événements, et le point visé ne fuit pas.
  const pincer = (p, opts) => p.evaluate(({ x, y, dy, n }) => {
    const el = document.getElementById("scroll");
    const r = el.getBoundingClientRect();
    let reclames = 0;
    for (let i = 0; i < n; i++) {
      const e = new WheelEvent("wheel", {
        bubbles: true, cancelable: true, ctrlKey: true,
        deltaY: dy, clientX: r.left + x, clientY: r.top + y,
      });
      el.dispatchEvent(e);
      if (e.defaultPrevented) reclames++;
    }
    return reclames;
  }, opts);

  it("un pincement au trackpad est RÉCLAMÉ par la visionneuse, et grossit le document", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    const avant = await p.evaluate(() => document.getElementById("zlbl").textContent);
    const reclames = await pincer(p, { x: 600, y: 400, dy: -120, n: 1 });
    expect(reclames,
      "l'événement n'a pas été annulé — sans preventDefault le navigateur applique son défaut et\n"
      + "zoome la PAGE ENTIÈRE. C'est le défaut que ce lot répare, et un écouteur posé en mode\n"
      + "passif le reproduirait en silence.")
      .toBe(1);
    await new Promise((r) => setTimeout(r, 500));
    const apres = await p.evaluate(() => document.getElementById("zlbl").textContent);
    expect(parseInt(apres, 10), `le zoom n'a pas grossi (${avant} → ${apres})`)
      .toBeGreaterThan(parseInt(avant, 10));
    await p.close(); await ctx.close();
  });

  it("un pincement continu ne reconstruit le document qu'UNE fois", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    // Une reconstruction vide #pages puis le repeuple : on compte les retraits en masse.
    await p.evaluate(() => {
      window.__vidages = 0;
      new MutationObserver((ms) => {
        for (const m of ms) if (m.type === "childList" && m.removedNodes.length > 1) window.__vidages++;
      }).observe(document.getElementById("pages"), { childList: true });
    });
    const avant = await p.evaluate(() => document.getElementById("zlbl").textContent);
    await pincer(p, { x: 600, y: 400, dy: -8, n: 25 });
    await new Promise((r) => setTimeout(r, 700));
    const apres = await p.evaluate(() => document.getElementById("zlbl").textContent);
    // ⚠️ SANS CETTE LIGNE LE BANC PASSERAIT À VIDE : zéro reconstruction satisferait « exactement une »
    // tout aussi mal, et c'est précisément ce qu'un geste ignoré produirait.
    expect(apres, "le zoom n'a pas bougé — compter les reconstructions ne prouverait alors rien")
      .not.toBe(avant);
    const vidages = await p.evaluate(() => window.__vidages);
    expect(vidages,
      `25 événements de pincement ont déclenché ${vidages} reconstruction(s). Chacune vide le\n`
      + "conteneur, annule les rendus en vol et recrée toutes les pages : le geste doit en coûter UNE.")
      .toBe(1);
    await p.close(); await ctx.close();
  });

  it("le point visé ne fuit pas sous le curseur", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.evaluate(() => { document.getElementById("scroll").scrollTop = 900; });
    await new Promise((r) => setTimeout(r, 250));
    // On vise le haut d'une page RÉELLEMENT visible : viser hors du cadre ne prouverait rien.
    const vise = await p.evaluate(() => {
      const r = document.getElementById("scroll").getBoundingClientRect();
      for (const el of document.querySelectorAll("#pages .page")) {
        const t = el.getBoundingClientRect().top;
        if (t > r.top + 60 && t < r.bottom - 60) return { p: el.dataset.p, y: t, x: r.left + 600 };
      }
      return null;
    });
    expect(vise, "aucun haut de page dans le cadre : le banc ne viserait rien").not.toBeNull();
    await p.evaluate(({ x, y }) => {
      document.getElementById("scroll").dispatchEvent(new WheelEvent("wheel", {
        bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100, clientX: x, clientY: y,
      }));
    }, vise);
    await new Promise((r) => setTimeout(r, 600));
    const zoom = await p.evaluate(() => document.getElementById("zlbl").textContent);
    expect(parseInt(zoom, 10), "le zoom n'a pas bougé : l'ancrage n'a rien eu à conserver").toBeGreaterThan(100);
    const apres = await p.evaluate((n) =>
      document.querySelector(`#pages .page[data-p="${n}"]`).getBoundingClientRect().top, vise.p);
    expect(Math.abs(apres - vise.y),
      `le haut de la page ${vise.p} était à ${Math.round(vise.y)} px et se retrouve à ${Math.round(apres)} px\n`
      + `après un zoom à ${zoom} : le point visé a fui de ${Math.round(Math.abs(apres - vise.y))} px.\n`
      + "Mesuré à 0,9 px sur ce document dans Chromium. Un premier modèle d'ancrage, qui étirait la\n"
      + "coordonnée entière au lieu d'épargner la marge haute, donnait 14,1 px : cette borne est là\n"
      + "pour que ce défaut-là ne revienne pas sans le dire.")
      .toBeLessThanOrEqual(3);
    await p.close(); await ctx.close();
  });

  // ⚠️ LOIN DANS LE DOCUMENT, LE ZOOM CHANGEAIT DE PAGE (27/12/2026). Le banc ci-dessus vise la page 2 : ses pages
  // existent déjà après la reconstruction. Page 9 sur 11, le défilement était posé JUSTE (8360), sur un cadre où
  // seules les pages 1 à 4 existaient ; en les remplaçant à l'image suivante, la visionneuse le perdait (5258, page 6).
  async function plaquette(slug = SLUG_PLAQUETTE, dessin = "canvas") {
    const ctx = await navigateur.newContext({ viewport: { width: 1217, height: 930 } });
    const p = await ctx.newPage();
    await p.addInitScript(() => { if (!("ongesturestart" in window)) window.ongesturestart = null; window.PlayerBot = { init: (v) => { window.__viewerEssai = v; } }; });
    await p.goto(`http://127.0.0.1:${port}/doc/${slug}?gabarit=lecture&fit=auto`, { waitUntil: "load" });
    await p.waitForFunction((d) => !!document.querySelector("#pages .page " + d), dessin, { timeout: 25_000 });
    return { ctx, p };
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  /** La page sous le point (en px du cadre), et où ce point tombe dans sa hauteur (0 à 1). */
  const pageSousLePoint = (p, y) => p.evaluate((dy) => {
    const cible = document.getElementById("scroll").getBoundingClientRect().top + dy;
    for (const el of document.querySelectorAll("#pages .page")) {
      const r = el.getBoundingClientRect();
      if (cible >= r.top && cible <= r.bottom) return { page: +el.dataset.p, part: (cible - r.top) / r.height, h: r.height };
    }
    return null;
  }, y);
  const etiquette = (p) => p.evaluate(() => document.getElementById("zlbl").textContent);

  for (const n of [1, 9, 11]) {
    for (const geste of ["clavier", "molette"]) {
      it(`⚠️ zoomer à la page ${n} sur 11 (${geste}) garde le point visé, et le retour à 100 % ramène à la page`, async () => {
        const { ctx, p } = await plaquette();
        await p.evaluate((k) => window.__allerPage(k), n);
        await pause(300);
        // Les touches visent le centre du cadre ; la molette, un point choisi ailleurs.
        const y = geste === "clavier" ? await p.evaluate(() => document.getElementById("scroll").clientHeight / 2) : 300;
        const depart = await pageSousLePoint(p, y);
        expect(depart && depart.page, "le point visé n'est pas sur la page demandée").toBe(n);
        const zoomer = async (sens) => {
          if (geste === "clavier") await p.keyboard.press(sens > 0 ? "+" : "-");
          else await pincer(p, { x: 600, y, dy: -40 * sens, n: 1 });
          await pause(500);
        };
        const verifier = async (quand) => {
          const v = await pageSousLePoint(p, y);
          expect(v, `${quand} : plus aucune page sous le point visé`).not.toBeNull();
          expect(v.page, `${quand} : la lecture a changé de page`).toBe(n);
          expect(Math.abs(v.part - depart.part) * v.h, `${quand} : fuite du point visé, en px`).toBeLessThanOrEqual(3);
        };
        await zoomer(1);
        expect(parseInt(await etiquette(p), 10), "le zoom n'a pas bougé").toBeGreaterThan(100);
        await verifier("premier cran");
        await zoomer(1); await zoomer(1);
        await verifier("trois crans");
        for (let i = 0; i < 3; i++) await zoomer(-1);
        expect(await etiquette(p)).toBe("100%");
        await verifier("retour à 100 %");
        expect(await p.evaluate(() => window.__viewerEssai.cur)).toBe(n);
        await ctx.close();
      });
    }
  }

  // L'écart entre pages peut grandir pour cacher un filet de la suivante, et une page seule se centre (#677) : deux
  // géométries que l'ancrage du zoom doit suivre. Le premier contrôle dit que la plaquette exerce bien la première.
  it("la plaquette de ces essais a bien un écart agrandi entre ses pages", async () => {
    const { ctx, p } = await plaquette();
    expect(await p.evaluate(() => parseFloat(getComputedStyle(document.getElementById("pages")).rowGap))).toBeGreaterThan(16);
    await ctx.close();
  });
  for (const geste of ["clavier", "molette"]) it(`une page seule, centrée, garde le point visé au zoom (${geste})`, async () => {
    const { ctx, p } = await plaquette(SLUG_PDF);
    expect(await p.evaluate(() => document.body.classList.contains("seule"))).toBe(true);
    const y = geste === "clavier" ? await p.evaluate(() => document.getElementById("scroll").clientHeight / 2) : 380;
    const depart = await pageSousLePoint(p, y);
    for (let i = 0; i < 3; i++) {
      if (geste === "clavier") await p.keyboard.press("+"); else await pincer(p, { x: 600, y, dy: -40, n: 1 });
      await pause(500);
    }
    expect(parseInt(await etiquette(p), 10)).toBeGreaterThan(150);
    const v = await pageSousLePoint(p, y);
    expect(Math.abs(v.part - depart.part) * v.h, "fuite du point visé, en px").toBeLessThanOrEqual(3);
    await ctx.close();
  });

  // ── LE ZOOM SUIT LE GESTE (28/12/2026) ───────────────────────────────────────────────────────────
  // Signalé sur Safari (Mac et iPhone) : zoomer hors du centre ramenait au centre, et l'image scintillait. Les essais
  // ci-dessus ne mesuraient que la HAUTEUR, au centre de la largeur et une fois tout redessiné. Ici : un point près du
  // bord, relevé à CHAQUE image, du premier mouvement jusqu'au nouveau dessin.
  const relever = (p, n, x, y) => p.evaluate(({ n, x, y }) => {
    const cadre = document.getElementById("scroll").getBoundingClientRect(), t = [];
    window.__releve = t; window.__releveActif = true;
    const image = () => {
      if (!window.__releveActif) return;
      const el = document.querySelector(`#pages .page[data-p="${n}"]`);
      if (!el) t.push(null);
      else {
        const r = el.getBoundingClientRect();
        // Un canvas neuf est transparent ; une page dessinée est opaque partout.
        const dessinee = [...el.querySelectorAll("canvas")].some((c) => c.width > 0 && c.getContext("2d").getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 255);
        t.push({ g: r.left - cadre.left, h: r.top - cadre.top, l: r.width, px: (cadre.left + x - r.left) / r.width, py: (cadre.top + y - r.top) / r.height, ht: r.height, dessinee });
      }
      requestAnimationFrame(image);
    };
    requestAnimationFrame(image);
  }, { n, x, y });
  const finDuReleve = (p) => p.evaluate(() => { window.__releveActif = false; return window.__releve; });
  /** Un pincement étalé dans le temps, comme une main : `pas` images, jusqu'au facteur voulu. `vers` : où finissent les doigts. */
  const geste = (p, sorte, { x, y, facteur, pas = 24, vers = null }) => p.evaluate(async ({ sorte, x, y, facteur, pas, vers }) => {
    const el = document.getElementById("scroll"), r = el.getBoundingClientRect(), cx = r.left + x, cy = r.top + y;
    const image = () => new Promise((f) => requestAnimationFrame(f));
    const safari = (nom, scale) => { const e = new Event(nom, { bubbles: true, cancelable: true }); Object.assign(e, { scale, clientX: cx, clientY: cy }); el.dispatchEvent(e); };
    // Un écran donne de NOUVEAUX numéros à chaque geste : les réutiliser cachait le doigt resté compté.
    const un = window.__doigt = (window.__doigt || 0) + 2, deux = un + 1;
    // Comme sur un vrai écran : un doigt vise la PAGE sous lui, et garde cette cible jusqu'au bout, même retirée du
    // document entre-temps — sauf si la visionneuse a capturé le pointeur.
    const cibles = {}, prises = window.__prises || (window.__prises = {});
    if (!el.__espion) { el.__espion = true; el.setPointerCapture = (id) => { if (!window.__sansCapture) prises[id] = true; }; }
    const doigt = (nom, id, px, py) => {
      if (nom === "pointerdown") { cibles[id] = document.elementFromPoint(px, py); delete prises[id]; }
      (prises[id] ? el : cibles[id]).dispatchEvent(new PointerEvent(nom, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: id, isPrimary: id === un, clientX: px, clientY: py }));
    };
    if (sorte === "safari") safari("gesturestart", 1);
    if (sorte === "doigts") { doigt("pointerdown", un, cx - 40, cy); doigt("pointerdown", deux, cx + 40, cy); }
    for (let i = 1; i <= pas; i++) {
      const f = Math.pow(facteur, i / pas), mx = cx + (vers ? (vers.x - x) * i / pas : 0), my = cy + (vers ? (vers.y - y) * i / pas : 0);
      if (sorte === "molette") el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -180 * Math.log(facteur) / pas, clientX: cx, clientY: cy }));
      if (sorte === "safari") safari("gesturechange", f);
      if (sorte === "doigts") { doigt("pointermove", un, mx - 40 * f, my); doigt("pointermove", deux, mx + 40 * f, my); }
      await image();
    }
    if (sorte === "safari") safari("gestureend", facteur);
    if (sorte === "doigts") { doigt("pointerup", un, cx, cy); doigt("pointerup", deux, cx, cy); }
  }, { sorte, x, y, facteur, pas, vers });
  const ecartPx = (a, b) => Math.max(Math.abs(a.px - b.px) * b.l, Math.abs(a.py - b.py) * b.ht);

  for (const sorte of ["molette", "safari", "doigts"]) for (const [nom, x] of [["à gauche", 150], ["à droite", 1050]]) {
    it(`⚠️ zoomer ${nom} (${sorte}) garde le point sous le geste, sans cran, sans saut ni page vide`, async () => {
      const { ctx, p } = await plaquette();
      await p.evaluate(() => window.__allerPage(9)); await pause(500);
      await geste(p, sorte, { x, y: 300, facteur: 1.5 }); await pause(700);
      // La page déborde maintenant du cadre : plus rien ne peut obliger à la recentrer.
      await relever(p, 9, x, 300); await pause(60);
      await geste(p, sorte, { x, y: 300, facteur: 1.6 }); await pause(900);
      const t = await finDuReleve(p), depart = t[0], fin = t[t.length - 1];
      expect(t.every(Boolean), "la page visée a disparu").toBe(true);
      expect(fin.l / depart.l, "le zoom n'a pas suivi le geste").toBeCloseTo(1.6, 1);
      expect(Math.max(...t.map((i) => ecartPx(depart, i))), "écart maximal du point visé, en px").toBeLessThanOrEqual(3);
      expect(new Set(t.map((i) => Math.round(i.l))).size, "l'aperçu avance par crans").toBeGreaterThan(15);
      expect(t.filter((i) => !i.dessinee).length, "images où la page visée est vide").toBe(0);
      await ctx.close();
    });
  }

  it("⚠️ une page plus étroite que le cadre reste centrée PENDANT le geste : rien ne saute au relâchement", async () => {
    const { ctx, p } = await plaquette();
    await p.evaluate(() => window.__allerPage(9)); await pause(500);
    await relever(p, 9, 250, 300); await pause(60);
    await geste(p, "safari", { x: 250, y: 300, facteur: 1.45 }); await pause(900);
    const t = await finDuReleve(p);
    let saut = 0;
    for (let i = 1; i < t.length; i++) saut = Math.max(saut, Math.abs(t[i].g - t[i - 1].g), Math.abs(t[i].h - t[i - 1].h));
    expect(t[t.length - 1].l / t[0].l).toBeCloseTo(1.45, 1);
    expect(saut, "plus grand saut d'une image à la suivante, en px").toBeLessThanOrEqual(25);
    expect(t.filter((i) => !i.dessinee).length, "images où la page visée est vide").toBe(0);
    await ctx.close();
  });

  // Signalé sur iPhone le 28/12/2026, sur la correction du jour même : le premier pincement marchait, le suivant plus du
  // tout. Lever un doigt redessine les pages ; l'autre se levait sur une page retirée, et restait compté comme posé.
  for (const capture of [true, false]) it(`⚠️ pincer, repincer, encore et encore : chaque geste répond (${capture ? "pointeurs capturés" : "sans capture"})`, async () => {
    const { ctx, p } = await plaquette();
    await p.evaluate((c) => { window.__sansCapture = !c; window.__allerPage(9); }, capture); await pause(500);
    const largeur = () => p.evaluate(() => document.querySelector('#pages .page[data-p="9"]').getBoundingClientRect().width);
    let avant = await largeur();
    for (const facteur of [2, 0.6, 1.5, 0.7]) {
      await geste(p, "doigts", { x: 600, y: 400, facteur, pas: 10 }); await pause(500);
      const l = await largeur();
      expect(l / avant, `le pincement × ${facteur} n'a pas répondu`).toBeCloseTo(facteur, 1);
      avant = l;
    }
    await ctx.close();
  });

  it("⚠️ deux doigts qui se déplacent en pinçant emmènent la page avec eux", async () => {
    const { ctx, p } = await plaquette();
    await p.evaluate(() => window.__allerPage(9)); await pause(500);
    await geste(p, "molette", { x: 600, y: 400, facteur: 2 }); await pause(700);
    await relever(p, 9, 500, 300); await pause(60);
    const depart = (await p.evaluate(() => window.__releve))[0]; await finDuReleve(p);
    await relever(p, 9, 620, 360);
    await geste(p, "doigts", { x: 500, y: 300, facteur: 1.3, vers: { x: 620, y: 360 } }); await pause(700);
    const t = await finDuReleve(p);
    expect(ecartPx(depart, t[t.length - 1]), "le point pris entre les doigts n'est plus sous eux, en px").toBeLessThanOrEqual(3);
    await ctx.close();
  });

  it("⚠️ une image zoomée près d'un bord garde le point visé, et reste la même image (rien ne se recharge)", async () => {
    const { ctx, p } = await plaquette(SLUG_IMG_LARGE, "img");
    await geste(p, "molette", { x: 600, y: 400, facteur: 2 }); await pause(500);
    const lire = () => p.evaluate(() => {
      const i = document.querySelector("#pages .page img"), r = i.getBoundingClientRect(), c = document.getElementById("scroll").getBoundingClientRect();
      const meme = !window.__img || window.__img === i; window.__img = i;
      return { px: (c.left + 200 - r.left) / r.width, l: r.width, py: (c.top + 300 - r.top) / r.height, ht: r.height, meme };
    });
    const depart = await lire();
    await geste(p, "safari", { x: 200, y: 300, facteur: 1.4 }); await pause(500);
    const fin = await lire();
    expect(fin.l / depart.l).toBeCloseTo(1.4, 1);
    expect(ecartPx(depart, fin), "fuite du point visé, en px").toBeLessThanOrEqual(3);
    expect(fin.meme, "l'image a été remplacée").toBe(true);
    await ctx.close();
  });

  // Sans ancrage du navigateur aussi : Safari n'en a pas, et la hauteur provisoire y bornait le défilement de même.
  for (const ancrage of ["auto", "none"]) it(`⚠️ un grand saut de défilement arrive où il est demandé (overflow-anchor: ${ancrage})`, async () => {
    const { ctx, p } = await plaquette();
    await p.evaluate((v) => { document.getElementById("scroll").style.overflowAnchor = v; }, ancrage);
    const sauter = async (y) => {
      await p.evaluate((v) => { document.getElementById("scroll").scrollTop = v; }, y);
      await pause(300);
      return p.evaluate(() => document.getElementById("scroll").scrollTop);
    };
    expect(Math.abs(await sauter(6920) - 6920), "de la page 1 à la page 9").toBeLessThanOrEqual(1);
    expect(Math.abs(await sauter(900) - 900), "et retour à la page 2").toBeLessThanOrEqual(1);
    await ctx.close();
  });

  // ── LOT 2 : LA ROTATION ────────────────────────────────────────────────────────────────────────
  //
  // ⚠️ LE PREMIER BANC EST UN CONTRÔLE POSITIF, et c'est lui qui vaut. `getViewport({rotation})` dit
  // « si omise, elle vaut la rotation de la page » : passer une valeur ABSOLUE écrase le `/Rotate` du
  // fichier. Un document numérisé en paysage en porte un — un « remettre à zéro » naïf ne le
  // redresserait pas, il le COUCHERAIT. Ce banc ouvre un tel document sans rien tourner et exige
  // qu'il s'affiche couché : si la composition disparaît, il se redresse et le banc rougit.
  const geometrie = (p) => p.evaluate(() => {
    const c = document.querySelector("#pages .page canvas");
    const r = c && c.getBoundingClientRect();
    return {
      w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0,
      sh: document.getElementById("scroll").scrollHeight, cur: window.__viewerEssai.cur,
    };
  });
  async function pageCouchee(ctx) {
    const p = await ctx.newPage();
    await p.addInitScript(() => { window.PlayerBot = { init: (v) => { window.__viewerEssai = v; } }; });
    await p.goto(`http://127.0.0.1:${port}/doc/${SLUG_COUCHE}`, { waitUntil: "load" });
    await p.waitForFunction(() => !!window.__viewerEssai && window.__viewerEssai.numPages > 1, { timeout: 25_000 });
    await p.waitForFunction(() => !!document.querySelector("#pages .page canvas"), { timeout: 25_000 });
    return p;
  }
  const tourner = async (p, id) => { await p.click(`#${id}`); await new Promise((r) => setTimeout(r, 900)); };

  it("un document portant déjà /Rotate 90 s'affiche couché — la rotation du fichier n'est pas écrasée", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageCouchee(ctx);
    const g = await geometrie(p);
    expect(g.w, "aucun canvas mesuré : le banc ne prouve rien").toBeGreaterThan(0);
    expect(g.w,
      `la page fait ${g.w} x ${g.h} : le document est rendu DEBOUT alors que son fichier porte\n`
      + "/Rotate 90. La rotation du lecteur a été passée en valeur absolue et a écrasé celle du\n"
      + "fichier — ce qui couche les documents qui étaient droits au lieu de redresser ceux qui ne le sont pas.")
      .toBeGreaterThan(g.h);
    await p.close(); await ctx.close();
  });

  it("pivoter inverse la proportion, et les gabarits suivent — sans quoi le suivi de lecture décroche", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageCouchee(ctx);
    const avant = await geometrie(p);
    await tourner(p, "rotR");
    const apres = await geometrie(p);
    expect(apres.h, `la page reste ${apres.w} x ${apres.h} après un quart de tour`).toBeGreaterThan(apres.w);
    expect(apres.sh,
      `la hauteur totale du document n'a pas bougé (${avant.sh}). Les gabarits sont posés AVANT rendu\n`
      + "à partir de la proportion : s'ils gardent l'ancienne, la longueur du document est fausse, et\n"
      + "l'observateur qui décide de la « page courante » se trompe de page — donc le suivi aussi.")
      .not.toBe(avant.sh);
    await p.close(); await ctx.close();
  });

  it("quatre quarts de tour ramènent le document à l'identique", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageCouchee(ctx);
    const depart = await geometrie(p);
    for (let i = 0; i < 4; i++) await tourner(p, "rotR");
    const retour = await geometrie(p);
    expect([retour.w, retour.h],
      `départ ${depart.w} x ${depart.h}, retour ${retour.w} x ${retour.h} : la rotation ne boucle pas`)
      .toEqual([depart.w, depart.h]);
    await p.close(); await ctx.close();
  });

  it("la page courante survit à une rotation", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageCouchee(ctx);
    await p.evaluate(() => { document.getElementById("scroll").scrollTop = 1600; });
    await new Promise((r) => setTimeout(r, 700));
    const avant = (await geometrie(p)).cur;
    expect(avant, "on n'a pas quitté la première page : la rotation n'aurait rien à conserver").toBeGreaterThan(1);
    await tourner(p, "rotL");
    expect((await geometrie(p)).cur, `page ${avant} avant la rotation`).toBe(avant);
    await p.close(); await ctx.close();
  });

  it("un document IMAGE pivote aussi — la boîte échange ses dimensions", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(`http://127.0.0.1:${port}/doc/${SLUG_IMG_LARGE}`, { waitUntil: "load" });
    await p.waitForFunction(() => !!document.querySelector("#pages .page img"), { timeout: 20_000 });
    const cadre = () => p.evaluate(() => {
      const r = document.querySelector("#pages .page").getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    const avant = await cadre();
    // ⚠️ L'image du harnais est 40x20 et NON carrée, délibérément : sur une image carrée, échanger
    // largeur et hauteur est invisible et ce banc passerait sans rien prouver.
    expect(avant.w, "image carrée : l'échange de dimensions serait invisible").not.toBe(avant.h);
    await tourner(p, "rotR");
    const apres = await cadre();
    expect(apres.h / apres.w,
      `le cadre passe de ${avant.w}x${avant.h} à ${apres.w}x${apres.h} : la proportion n'a pas été\n`
      + "inversée. Un document image n'a pas de viewport — sa rotation est une transformation CSS, et\n"
      + "un élément transformé occupe toujours sa boîte d'origine : sans échanger les dimensions du\n"
      + "cadre, la page suivante vient se poser par-dessus.")
      .toBeCloseTo(avant.w / avant.h, 1);
    await p.close(); await ctx.close();
  });

  // ── LOT 3 : LE PANNEAU DE VIGNETTES ────────────────────────────────────────────────────────────
  //
  // ⚠️ CHAQUE BANC PORTE UN PLANCHER, ET CE N'EST PAS UN ORNEMENT. En écrivant ce lot, deux sondes
  // ont annoncé « borné ✓ » et « libéré ✓ » sur un navigateur où AUCUNE vignette ne se rendait :
  // zéro canvas satisfait « au plus 48 » et « plus rien à libérer » tout aussi bien qu'un moteur qui
  // marche. Un zéro qui vient de ce qui n'a jamais eu lieu n'est pas une borne — c'est une absence
  // de mesure, et elle doit REFUSER.
  const vignettes = (p) => p.evaluate(() => ({
    boutons: document.querySelectorAll("#vignIn .vg").length,
    rendues: document.querySelectorAll("#vignIn .vg canvas").length,
    marquee: (document.querySelector("#vignIn .vg.on") || { dataset: {} }).dataset.p,
    defilPanneau: document.getElementById("vignIn").scrollTop,
    hauteurPanneau: document.getElementById("vignIn").scrollHeight,
    cadrePanneau: document.getElementById("vignIn").clientHeight,
    fenetre: window.__viewerEssai.vignFenetre,
    largeurPage: Math.round(document.querySelector("#pages .page").getBoundingClientRect().width),
  }));

  it("le panneau de vignettes s'ouvre, se peuple, et ne retélécharge pas le document", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    let requetes = 0;
    p.on("request", (r) => { if (/essai-long\.pdf/.test(r.url())) requetes++; });
    const avant = await vignettes(p);
    await p.click("#vignBtn");
    await p.waitForFunction(() => document.querySelectorAll("#vignIn .vg canvas").length > 0, { timeout: 20_000 });
    const apres = await vignettes(p);
    // ⚠️ LE PANNEAU EST VIRTUALISÉ : 40 pages, mais seuls les boutons de la FENÊTRE naissent, et
    // l'espace des autres est porté par des espaceurs. Exiger 40 boutons exigerait le défaut que la
    // virtualisation ferme ; on exige donc la fenêtre — non vide, plus courte que le document,
    // exactement ce que le lecteur annonce — et un panneau qui a plus à faire défiler que ce
    // qu'il montre : la place des pages non nées.
    expect(await p.evaluate(() => window.__viewerEssai.numPages), "la fixture doit avoir 40 pages").toBe(40);
    expect(apres.boutons, "le panneau n'a pas été peuplé").toBeGreaterThan(0);
    expect(apres.boutons, `${apres.boutons} boutons pour 40 pages dans un cadre de ${apres.cadrePanneau} px :\n`
      + "le panneau pose toutes les vignettes, il n'est plus virtualisé").toBeLessThan(40);
    expect(apres.boutons, `boutons nés (${apres.boutons}) ≠ fenêtre annoncée [${apres.fenetre.debut}, ${apres.fenetre.fin}]`)
      .toBe(apres.fenetre.fin - apres.fenetre.debut + 1);
    expect(apres.hauteurPanneau, "le panneau n'a rien à faire défiler : les pages non nées n'ont pas de place réservée")
      .toBeGreaterThan(apres.cadrePanneau);
    // ⚠️ LE PLANCHER. Sans lui, un moteur qui échoue en silence rendrait tous les bancs suivants verts.
    expect(apres.rendues, "aucune vignette rendue : tout ce qui suit mesurerait le vide").toBeGreaterThan(0);
    expect(requetes,
      `${requetes} requête(s) vers le PDF après ouverture du panneau. Le panneau partage le document\n`
      + "DÉJÀ OUVERT : reprendre le moteur du chat tel quel le retéléchargerait et ferait tourner un\n"
      + "second worker sur le même fichier.")
      .toBe(0);
    expect(apres.largeurPage,
      `la page fait toujours ${apres.largeurPage} px : le document ne s'est pas réajusté au cadre rétréci`)
      .toBeLessThan(avant.largeurPage);
    await p.close(); await ctx.close();
  });

  it("un parcours complet ne laisse pas les vignettes s'accumuler", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.click("#vignBtn");
    await p.waitForFunction(() => document.querySelectorAll("#vignIn .vg canvas").length > 0, { timeout: 20_000 });
    for (let n = 1; n <= 40; n += 2) {
      await p.evaluate((k) => { document.getElementById("scroll").scrollTop = window.__essaiPositionDe(k); }, n);
      await new Promise((r) => setTimeout(r, 90));
    }
    await new Promise((r) => setTimeout(r, 1500));
    const v = await vignettes(p);
    // ⚠️ CONTRÔLE POSITIF : ce banc, écrit avec `if (el)`, a passé VERT sans bouger d'une page le jour
    // où la page 30 a cessé d'exister d'avance. Un parcours qui n'a pas eu lieu n'accumule rien.
    expect(await p.evaluate(() => window.__viewerEssai.cur), "le lecteur n'est pas arrivé au bout : le parcours n'a pas eu lieu")
      .toBeGreaterThanOrEqual(38);
    expect(v.rendues, "zéro vignette vivante après le parcours : un zéro ne prouve aucune borne").toBeGreaterThan(0);
    expect(v.rendues,
      `${v.rendues} vignettes portent un canvas. Le cache est borné à 48 : au-delà, un document de\n`
      + "cinq cents pages garderait cinq cents canvas — le défaut que la fenêtre glissante ferme déjà\n"
      + "pour les pages du document.")
      .toBeLessThanOrEqual(48);
    await p.close(); await ctx.close();
  });

  it("cliquer une vignette navigue, et la vignette courante se marque", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.click("#vignBtn");
    await p.waitForFunction(() => document.querySelectorAll("#vignIn .vg canvas").length > 0, { timeout: 20_000 });
    await p.evaluate(() => document.querySelector('#vignIn .vg[data-p="7"]').click());
    await new Promise((r) => setTimeout(r, 900));
    const v = await vignettes(p);
    const cur = await p.evaluate(() => window.__viewerEssai.cur);
    expect(cur, "le clic sur la vignette 7 n'a pas navigué").toBe(7);
    expect(v.marquee, `page courante ${cur}, vignette marquée ${v.marquee}`).toBe("7");
    await p.close(); await ctx.close();
  });

  // ⚠️ LA COURSE QUE LA FORGE A TROUVÉE, ET QUE CE BANC REND DÉTERMINISTE. Ouvrir le panneau
  // reconstruit le document et REPORTE de 30 ms la restauration de la page courante — la géométrie
  // n'est pas stable avant. Ce report survivait à une navigation faite dans l'intervalle et la
  // DÉFAISAIT : le lecteur qui ouvre le panneau puis clique aussitôt une vignette était ramené là où
  // il était. Invisible dans un environnement où les vignettes tardent à se rendre, parce que le
  // banc y attend bien au-delà des 30 ms ; ici on ouvre et on clique dans le MÊME instant.
  it("ouvrir le panneau puis cliquer aussitôt une vignette ne ramène pas le lecteur en arrière", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.evaluate(() => {
      document.getElementById("vignBtn").click();
      document.querySelector('#vignIn .vg[data-p="7"]').click();
    });
    await new Promise((r) => setTimeout(r, 900));
    expect(await p.evaluate(() => window.__viewerEssai.cur),
      "le report de page armé par l'ouverture du panneau a défait la navigation du lecteur :\n"
      + "toute navigation explicite doit PÉRIMER un report en attente.")
      .toBe(7);
    await p.close(); await ctx.close();
  });

  // ⚠️ SANS CE DÉSARMEMENT, PARCOURIR LES VIGNETTES EST IMPOSSIBLE : chaque changement de page
  // ramènerait le panneau sur la page en cours, et le lecteur se battrait contre son outil.
  it("le suivi automatique du panneau se désarme dès que le lecteur y touche", async () => {
    const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await pageAvecLecteur(ctx);
    await p.click("#vignBtn");
    await p.waitForFunction(() => document.querySelectorAll("#vignIn .vg canvas").length > 0, { timeout: 20_000 });
    // ⚠️ ON LAISSE D'ABORD EXPIRER LE REPORT DE PAGE ARMÉ PAR L'OUVERTURE DU PANNEAU. Sans cette
    // attente, ce banc mesurait DEUX choses à la fois — le désarmement du suivi, et une course de
    // 30 ms — et laquelle des deux il mesurait dépendait de la vitesse de rendu des vignettes. Il a
    // rougi sur la forge en passant ici pour cette seule raison, et la course qu'il avait attrapée
    // au passage est réelle : elle a désormais ses propres bancs, juste en dessous.
    await p.waitForFunction(() => window.__viewerEssai.reportEnAttente === false, { timeout: 5_000 });
    // Un geste du lecteur sur le panneau, puis on le remet en haut et on change de page loin.
    await p.evaluate(() => {
      document.getElementById("vignIn").dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 200 }));
      document.getElementById("vignIn").scrollTop = 0;
      document.getElementById("scroll").scrollTop = window.__essaiPositionDe(30);
    });
    await new Promise((r) => setTimeout(r, 900));
    const v = await vignettes(p);
    expect(await p.evaluate(() => window.__viewerEssai.cur), "la page n'a pas changé : rien à suivre").toBeGreaterThan(20);
    expect(v.defilPanneau,
      `le panneau s'est déplacé de ${v.defilPanneau} px alors que le lecteur venait de le faire défiler\n`
      + "lui-même : le suivi automatique ne s'est pas désarmé.")
      .toBe(0);
    await p.close(); await ctx.close();
  });

  // ⚠️ LA MÊME COURSE, UNE AUTRE PORTE — et la forge l'a trouvée, pas nous. Le banc du dessus
  // ferme le cas du CLIC sur une vignette, parce qu'un clic passe par scrollToPage, qui périme le
  // report. Le lecteur qui ouvre le panneau puis fait défiler le document LUI-MÊME dans les 30 ms
  // ne passe par rien de tel : son geste était défait et il revenait à sa page de départ.
  //
  // On garde la CLASSE, pas le cas : les trois entrées qui font défiler un document — molette,
  // doigt, souris — chacune son banc. Et un CONTRÔLE POSITIF dans chacun : si aucun report n'était
  // en attente au moment du geste, il n'y avait rien à périmer et le banc ne prouverait rien.
  for (const geste of ["wheel", "touchmove", "pointerdown"]) {
    it(`ouvrir le panneau puis faire défiler le document soi-même (${geste}) ne ramène pas le lecteur en arrière`, async () => {
      const ctx = await navigateur.newContext({ viewport: { width: 1200, height: 900 } });
      const p = await pageAvecLecteur(ctx);
      const etat = await p.evaluate((nom) => {
        document.getElementById("vignBtn").click();
        const arme = window.__viewerEssai.reportEnAttente;
        const sc = document.getElementById("scroll");
        const C = nom === "wheel" ? WheelEvent : nom === "pointerdown" ? PointerEvent : null;
        let ev; try { ev = C ? new C(nom, { bubbles: true }) : new TouchEvent(nom, { bubbles: true }); }
        catch (e) { ev = new Event(nom, { bubbles: true }); }
        sc.dispatchEvent(ev);
        const position = window.__essaiPositionDe(30);
        sc.scrollTop = position;
        return { arme, position, total: window.__viewerEssai.numPages };
      }, geste);
      expect(etat.arme, "aucun report n'était en attente au moment du geste : ce banc ne prouve rien").toBe(true);
      expect(etat.total, "le document d'essai n'a pas de page 30 : rien à atteindre").toBeGreaterThanOrEqual(30);
      expect(etat.position, "position de la page 30 incalculable : le défilement n'a pas eu lieu").toBeGreaterThan(0);
      await new Promise((r) => setTimeout(r, 900));
      expect(await p.evaluate(() => window.__viewerEssai.cur),
        `le report armé par l'ouverture du panneau a défait le défilement du lecteur (${geste}) :\n`
        + "toute entrée du lecteur doit PÉRIMER un report en attente, pas seulement un clic.")
        .toBeGreaterThan(20);
      await p.close(); await ctx.close();
    });
  }

  it("un canvas ne dépasse jamais son budget de pixels, quelle que soit la densité d'écran", async () => {
    const ctx = await navigateur.newContext({ deviceScaleFactor: 3, viewport: { width: 1400, height: 1000 } });
    const p3 = await ctx.newPage();
    await p3.goto(`http://127.0.0.1:${port}/doc/${SLUG_PDF_LONG}`, { waitUntil: "load" });
    await p3.waitForFunction(
      () => { const c = document.querySelector("#pages .page canvas"); return !!c && c.width > 0; },
      { timeout: 25_000 });
    const mesure = await p3.evaluate(() => {
      let pire = 0;
      for (const c of document.querySelectorAll("#pages .page canvas")) pire = Math.max(pire, c.width * c.height);
      return pire;
    });
    expect(mesure, "aucun canvas rendu : la mesure ne mesure rien").toBeGreaterThan(0);
    // 4 M pixels = ~16 Mo de tampon. Marge de 5 % pour les arrondis de viewport.
    expect(mesure,
      `un canvas fait ${(mesure / 1e6).toFixed(1)} M pixels, soit environ ${Math.round(mesure * 4 / 1048576)} Mo\n`
      + "de tampon pour UNE page. Sur un écran dense et un document long, c'est ce produit qui fait\n"
      + "tomber l'onglet — et le plafond du DPR seul ne le borne pas.")
      .toBeLessThanOrEqual(4.2e6);
    await p3.close(); await ctx.close();
  });

  it("un vrai PDF est rendu par notre pdf.js — et RIEN ne part vers un tiers", async () => {
    const page = await navigateur.newPage();
    const horsOrigine = [];
    page.on("request", (r) => {
      const u = r.url();
      if (!u.startsWith(`http://127.0.0.1:${port}`) && !u.startsWith("data:") && !u.startsWith("blob:")) horsOrigine.push(u);
    });
    await page.goto(`http://127.0.0.1:${port}/doc/${SLUG_PDF}`, { waitUntil: "load" });
    // Le rendu réel : pdf.js pose un canvas dans la page, avec des dimensions non nulles.
    await page.waitForFunction(
      () => { const c = document.querySelector("#pages .page canvas"); return !!c && c.width > 0 && c.height > 0; },
      null, { timeout: 20_000 });
    const nbPages = await page.evaluate(() => document.querySelectorAll("#pages .page").length);
    expect(nbPages).toBe(1);
    expect(horsOrigine, "le viewer PDF a appelé un domaine tiers — le CDN est censé avoir disparu").toEqual([]);
    await page.close();
  }, 60_000);

  // ── Les deux pages que la base d'essai débloque ───────────────────────────────────────────────

  /**
   * LA VISIONNEUSE TRACÉE — celle qu'un client reçoit par courriel.
   *
   * ⚠️ SA POLITIQUE N'EST PAS CELLE DE L'APERÇU, et c'est tout l'intérêt : elle est PLUS stricte
   * (pas de framing, pas de jsdelivr, pas de Realtime). Une page peut donc parfaitement démarrer en
   * aperçu et rester blanche ici — c'est même le scénario le plus probable, puisque l'aperçu est ce
   * qu'on regarde en développant et la page tracée ce que voit le client.
   */
  it("la visionneuse tracée démarre, et sa politique plus stricte ne refuse rien d'utile", async () => {
    const { page, violations, erreurs, reponse } = await ouvrirPageSurveillee(`/doc/${SLUG_TRACE}`);
    expect(reponse.status()).toBe(200);
    const csp = reponse.headers()["content-security-policy"];
    // ⚠️ `'self'`, PAS `'none'` — et ce banc a servi à corriger un commentaire qui prétendait
    // l'inverse. Un lien tracé sans `embed` n'accepte l'encadrement que par une page de MÊME
    // ORIGINE : un détournement de clic suppose une page étrangère, et une page hostile sur notre
    // propre origine serait déjà une compromission plus grave. Ce qui serait un vrai défaut, c'est
    // une origine tierce ici sans que le partage l'ait demandé — c'est ce que la seconde ligne
    // vérifie, en constatant qu'aucun hôte n'y figure.
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toMatch(/frame-ancestors[^;]*https?:/);
    expect(csp).not.toContain("jsdelivr");             // le direct n'a rien à faire sur un lien tracé

    await page.waitForFunction(() => window.__n === 1, null, { timeout: 15_000 });
    await page.waitForFunction(
      () => { const i = document.querySelector("#pages .page img"); return !!i && i.naturalWidth > 0; },
      null, { timeout: 15_000 });

    // ⚠️ pdfjsLib arrive par un import() DYNAMIQUE : le lire sans l'attendre est une course —
    // verte en local où l'import gagne toujours, rouge sur la machine plus lente de la forge.
    await page.waitForFunction(() => typeof window.pdfjsLib === "object", null, { timeout: 15_000 });
    expect(violations).toEqual([]);
    expect(erreurs).toEqual([]);

    // ⚠️ ET LA LECTURE EST COMPTÉE. C'est ce que ce produit vend : une page qui s'affiche sans rien
    // journaliser est une régression invisible à l'œil, et aucun essai ne la voyait — la boucle
    // navigateur → serveur → base n'était refermée nulle part. On la referme ici, sur la base
    // d'essai, en constatant la ligne écrite plutôt que l'appel émis.
    await expect.poll(
      () => (tables.commercial_doc_views || []).filter((v) => v.slug === SLUG_TRACE).length,
      { timeout: 15_000 },
    ).toBeGreaterThan(0);
    const ouverture = tables.commercial_doc_views.find((v) => v.event === "open");
    expect(ouverture).toBeTruthy();
    expect(ouverture.session_id).toBeTruthy();

    await page.close();
  }, 60_000);

  /**
   * LA PAGE D'AUDIENCE — celle qu'un spectateur ouvre pendant une présentation.
   *
   * Sa politique est la plus large des trois (Realtime, cartes, supabase-js) : c'est donc celle où
   * une origine oubliée coûte le plus cher, et la seule où l'on peut vérifier que la présence et le
   * chat ont de quoi fonctionner.
   *
   * ⚠️ Le canal Realtime ne se connecte PAS ici — la base d'essai n'en sert pas. C'est voulu : ce
   * qu'on mesure, c'est que la page se construit et que ses dépendances arrivent, pas que Supabase
   * fonctionne. Une page qui exigerait le canal pour s'afficher serait d'ailleurs un défaut : un
   * spectateur au réseau capricieux doit voir le document.
   */
  /**
   * ⚠️ UNE PRÉSENTATION PEUT PORTER UNE IMAGE, ET CETTE VUE NE LE SAVAIT PAS.
   *
   * Le bouton « Présenter » apparaît sans condition sur le type de document : un présentateur qui
   * regarde un PNG pouvait le présenter, et son audience recevait « Document indisponible » —
   * pdf.js appelé sur une image. Ce chemin était muet DEPUIS TOUJOURS ; ce n'est pas une régression.
   *
   * Trouvé par le second hôte, en POSANT LA QUESTION là où nous aurions affirmé : sa vue à lui sert
   * des images, il a demandé si la nôtre pouvait en recevoir.
   *
   * ⚠️ ET LE PREMIER CORRECTIF NE MARCHAIT PAS, sans que rien ne le dise : il décidait sur
   * `CFG.fileUrl`, qui vaut `/api/doc?present=…&file=1` — aucune extension, donc « ce n'est pas une
   * image », toujours. Un `try/catch` posé par prudence avalait le reste. Il a fallu lire le
   * sous-titre du loader pour voir la cause. Cet essai existe pour que ça ne se reproduise pas.
   */
  it("une présentation qui porte une image l'affiche à l'audience", async () => {
    const { page, violations } = await ouvrirPageSurveillee(`/present/${SLUG_DIRECT}`);
    await page.waitForFunction(
      () => { const i = document.querySelector("#page img"); return !!i && i.naturalWidth > 0; },
      null, { timeout: 15_000 });
    // Une image tient sur une page, et le compteur doit le dire — sinon la barre de navigation
    // proposerait des pages qui n'existent pas.
    expect(await page.evaluate(() => document.getElementById("tot").textContent)).toBe("1");
    // ⚠️ ET LE LOADER S'EFFACE — mais on l'ATTEND au lieu de le constater : il disparaît une frame
    // après que l'image est décodée, et l'assertion tombait sur cette poignée de millisecondes.
    // C'est lui qui portait « Document indisponible » ; qu'il parte est la moitié qui compte.
    await page.waitForFunction(() => !document.getElementById("load"), null, { timeout: 10_000 });
    expect(violations).toEqual([]);
    await page.close();
  }, 60_000);

  /**
   * ⚠️ QUAND L'URL MENT, C'EST LE NOM QUI FAIT FOI — et le banc ne savait pas le distinguer.
   *
   * Le correctif d'origine décidait sur l'URL seule, et l'essai précédent le laissait passer parce
   * que son URL portait `.png`. Deux correctifs avaient été écrits pour un symptôme ; en n'en
   * gardant qu'un, j'ai gardé le champ DÉRIVÉ et jeté le champ AUTORITAIRE — le banc a choisi le
   * correctif au lieu de le vérifier.
   *
   * Le second hôte a compté chez lui : 4 287 documents présentables, 23 dont l'URL ne porte aucune
   * extension, aucune image parmi ces 23. Atteignable, non peuplé. Cet essai peuple le cas.
   *
   * Il ne peut être satisfait QUE par la décision sur `file_name` : la mutation redevient
   * discriminante, ce qu'elle avait cessé d'être.
   */
  it("une présentation dont l'URL ne dit rien s'affiche quand même, parce que le nom dit vrai", async () => {
    const { page } = await ouvrirPageSurveillee(`/present/${SLUG_URL_MUETTE}`);
    await page.waitForFunction(
      () => { const i = document.querySelector("#page img"); return !!i && i.naturalWidth > 0; },
      null, { timeout: 15_000 });
    await page.close();
  }, 60_000);

  it("la page d'audience démarre, avec de quoi tenir la présence et le chat", async () => {
    const { page, violations, reponse } = await ouvrirPageSurveillee(`/present/${SLUG_DIRECT}`);
    expect(reponse.status()).toBe(200);

    await page.waitForFunction(
      () => document.body && document.body.innerHTML.length > 0, null, { timeout: 15_000 });
    await page.waitForFunction(
      () => typeof window.Player === "object" && typeof window.supabase === "object",
      null, { timeout: 15_000 });

    // ⚠️ pdfjsLib arrive par un import() DYNAMIQUE : le lire sans l'attendre est une course —
    // verte en local où l'import gagne toujours, rouge sur la machine plus lente de la forge.
    await page.waitForFunction(() => typeof window.pdfjsLib === "object", null, { timeout: 15_000 });
    expect(await page.evaluate(() => document.title)).toContain("Document d'essai");
    expect(violations).toEqual([]);

    await page.close();
  }, 60_000);

  // ── ACCESSIBILITÉ : MESURÉE, PAS DÉCLARÉE ─────────────────────────────────────────────────────
  //
  // ⚠️ POURQUOI ICI : l'accessibilité d'une page ne se lit pas dans son gabarit — un `aria-label`
  // peut exister dans la source et être écrasé par le script qui reconstruit le DOM. Seul le DOM
  // FINAL, dans un vrai moteur, dit ce qu'une technologie d'assistance recevra. Même argument que
  // la CSP en tête de ce fichier : relire n'est pas appliquer.
  //
  // L'arbitre est axe-core (celui des outils d'audit du navigateur), injecté par `evaluate` — qui
  // passe par le protocole d'inspection, PAS par une balise : la CSP de la page reste celle de
  // prod, on n'ouvre rien pour mesurer. Le seuil : ZÉRO violation `serious` ou `critical` sur
  // les règles WCAG 2.1 A/AA. Les impacts moindres sont TOLÉRÉS mais IMPRIMÉS : on voit la dette,
  // elle ne casse pas la forge.
  //
  // ⚠️ ET L'ARBITRE DOIT REFUSER AU MOINS UNE FOIS (même règle que le collecteur CSP) : le dernier
  // essai plante une page volontairement infirme et exige de voir axe la refuser. Sans lui, un
  // axe mal injecté qui rendrait zéro violation partout serait indistinguable d'un parc parfait.
  async function mesurerAxe(page) {
    await page.evaluate(require("axe-core").source);
    return page.evaluate(() => window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      resultTypes: ["violations"],
    }).then((r) => r.violations.map((v) => ({
      regle: v.id, impact: v.impact, aide: v.help,
      noeuds: v.nodes.slice(0, 4).map((n) => n.target.join(" ")),
    }))));
  }
  const graves = (violations) => violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  // Attendre que les transitions/animations en cours soient TERMINÉES avant de mesurer — même avec
  // reducedMotion, une classe qu'on vient d'ajouter peut n'avoir pas encore été peinte.
  const attendreStable = (page) => page.evaluate(() => new Promise((resolve) => {
    const fini = () => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
    requestAnimationFrame(() => fini().then(() => requestAnimationFrame(() => resolve())));
  }));
  const imprimer = (nom, violations) => {
    for (const v of violations) console.log(`[a11y] ${nom} — ${v.impact} — ${v.regle} : ${v.aide} → ${v.noeuds.join(" | ")}`);
  };

  it("la visionneuse tracée ne porte aucune violation grave WCAG A/AA", async () => {
    const { page } = await ouvrirPageSurveillee(`/doc/${SLUG_TRACE}`);
    await page.waitForFunction(() => document.body && document.body.innerHTML.length > 0, null, { timeout: 15_000 });
    const violations = await mesurerAxe(page);
    imprimer("visionneuse", violations);
    expect(graves(violations), "le DOM final de la visionneuse refuse une technologie d'assistance").toEqual([]);
    await page.close();
  }, 60_000);

  // ⚠️ DEUX ÉTATS, DEUX MESURES — le second hôte a lu ce que notre inventaire cachait : « ouvrir,
  // attendre, mesurer » attrape l'état d'ACCUEIL (la carte Rejoindre) en croyant attraper la page.
  // L'état par défaut d'un écran n'est pas l'état où l'on passe son temps — c'est pourtant celui
  // que tout banc mesure spontanément, puisque ne rien faire est le chemin le plus court. Le
  // régime établi se GAGNE : on rejoint par le vrai geste (nom, bouton), puis l'arbitre repasse.
  // Symétrique des loaders : eux disparaissaient trop vite, celui-ci apparaissait trop tôt.
  it("la page d'audience ne porte aucune violation grave — l'ACCUEIL puis le RÉGIME ÉTABLI", async () => {
    const { page } = await ouvrirPageSurveillee(`/present/${SLUG_DIRECT}`);
    await page.waitForFunction(
      () => typeof window.Player === "object" && typeof window.supabase === "object",
      null, { timeout: 15_000 });
    await page.waitForSelector(".join-card", { timeout: 15_000 });
    const accueil = await mesurerAxe(page);
    imprimer("audience-accueil", accueil);
    expect(graves(accueil), "l'état d'accueil refuse une technologie d'assistance").toEqual([]);

    await page.fill("#jName", "Essai Banc");
    await page.click("#jGo");
    await page.waitForFunction(() => !document.querySelector(".join"), null, { timeout: 15_000 });
    // La carte disparue ne PROUVE pas le régime : on exige le document affiché ET la barre de
    // pagination renseignée — sinon l'arbitre mesurerait un écran vide en le croyant établi.
    await page.waitForFunction(
      () => { const i = document.querySelector("#page img"); return !!i && i.naturalWidth > 0 && document.querySelector("#tot").textContent !== "—"; },
      null, { timeout: 15_000 });
    const etabli = await mesurerAxe(page);
    imprimer("audience-regime", etabli);
    expect(graves(etabli), "l'état où l'audience passe la présentation refuse une technologie d'assistance").toEqual([]);

    // Et le fil OUVERT : fermé il est display:none — un état qu'axe ne voit pas n'est pas mesuré.
    // ⚠️ Le GESTE qui l'ouvre (le fab) ne s'allume qu'à la connexion realtime, que ce banc n'a
    // pas : l'état est inatteignable par l'interface ici, mais ses pixels sont réels. On
    // l'affiche donc directement — mesurer un rendu n'exige pas d'avoir gagné le droit de le
    // voir, et le dire vaut mieux que de ne pas le mesurer (même règle que le mur visiteur).
    await page.evaluate(() => document.querySelector("#chatPanel").classList.remove("hidden"));
    await page.waitForFunction(
      () => { const c = document.querySelector("#chatPanel"); return !!c && getComputedStyle(c).display !== "none"; },
      null, { timeout: 15_000 });
    const fil = await mesurerAxe(page);
    imprimer("audience-chat", fil);
    expect(graves(fil), "le fil ouvert refuse une technologie d'assistance").toEqual([]);
    await page.close();
  }, 60_000);

  // ⚠️ CE QU'AXE NE SAIT PAS EXIGER : une région vivante ABSENTE n'est pas une violation — c'est
  // juste un silence. Ces assertions demandent les sémantiques une à une, dans le DOM FINAL :
  // un refactor du gabarit qui les efface rougit ici, pas chez un utilisateur de lecteur d'écran.
  it("l'audience annonce, journalise et nomme — région vivante, chat en journal, saisies étiquetées", async () => {
    const { page } = await ouvrirPageSurveillee(`/present/${SLUG_DIRECT}`);
    await page.waitForFunction(
      () => typeof window.Player === "object" && typeof window.supabase === "object",
      null, { timeout: 15_000 });
    const sem = await page.evaluate(() => ({
      annonceur: (document.querySelector("#sr") || {}).getAttribute?.("aria-live") || null,
      journal: (document.querySelector("#chatMsgs") || {}).getAttribute?.("role") || null,
      saisie: (document.querySelector("#chatText") || {}).getAttribute?.("aria-label") || null,
      envoi: (document.querySelector("#chatSend") || {}).getAttribute?.("aria-label") || null,
      dialogue: (document.querySelector("#lModal .lmodal-box") || {}).getAttribute?.("role") || null,
    }));
    expect(sem.annonceur, "sans région vivante, un changement de page est un événement muet").toBe("polite");
    expect(sem.journal, "un fil de chat sans role=log n'annonce jamais un message").toBe("log");
    expect(sem.saisie).toBeTruthy();
    expect(sem.envoi).toBeTruthy();
    expect(sem.dialogue, "un dialogue qui ne se déclare pas laisse le lecteur d'écran « dans la page »").toBe("dialog");
    await page.close();
  }, 60_000);

  it("la page rendue de l'AUDIENCE porte un NOM — le chemin canvas, sur le PDF réel", async () => {
    const { page } = await ouvrirPageSurveillee(`/present/${SLUG_PRESENT_PDF}`);
    await page.waitForFunction(
      () => { const c = document.querySelector("#page canvas"); return !!c && c.width > 0; },
      null, { timeout: 20_000 });
    const nom = await page.evaluate(() => {
      const c = document.querySelector("#page canvas");
      return { role: c.getAttribute("role"), label: c.getAttribute("aria-label") };
    });
    expect(nom.role, "le canvas de l'audience est un trou dans l'arbre d'accessibilité").toBe("img");
    expect(nom.label).toContain("Page 1");
    await page.close();
  }, 60_000);

  it("la page rendue de la visionneuse porte un NOM — role=img et son numéro", async () => {
    const page = await navigateur.newPage();
    await page.goto(`http://127.0.0.1:${port}/doc/${SLUG_PDF}`, { waitUntil: "load" });
    await page.waitForFunction(
      () => { const c = document.querySelector("#pages canvas"); return !!c && c.width > 0; },
      null, { timeout: 20_000 });
    const nom = await page.evaluate(() => {
      const c = document.querySelector("#pages canvas");
      return { role: c.getAttribute("role"), label: c.getAttribute("aria-label") };
    });
    expect(nom.role, "un canvas sans rôle est un trou dans l'arbre d'accessibilité").toBe("img");
    expect(nom.label).toContain("Page 1");
    await page.close();
  }, 60_000);

  // ⚠️ QUESTION D'ADV (19/08) : « vos violations ont-elles été mesurées sur le thème clair, le
  // sombre, ou les deux ? » Réponse par une MESURE : le sombre ne change QUE le loader, un état
  // que l'arbitre post-chargement ne voit jamais — on bloque donc le fichier pour le figer, et
  // axe tourne sur le loader SOMBRE affiché. Leurs deux marques sont dark:true : ce chemin-là
  // était exactement le non-mesuré.
  // Et la symétrie a montré le trou jumeau : le loader CLAIR non plus n'était jamais mesuré —
  // l'arbitre passait toujours après sa disparition. Les deux états, figés puis mesurés.
  for (const [nom, slugCible, attente] of [
    ["loader-sombre", SLUG_SOMBRE, "#load.ldark"],
    ["loader-clair", SLUG_TRACE, "#load:not(.ldark)"],
  ]) {
    it(`le ${nom} ne porte aucune violation grave — l'état transitoire, figé puis mesuré`, async () => {
      const page = await navigateur.newPage();
      await page.route("**/*file=1*", () => { /* jamais résolu : le loader reste affiché */ });
      await page.goto(`http://127.0.0.1:${port}/doc/${slugCible}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        (sel) => { const l = document.querySelector(sel); return !!l && getComputedStyle(l).opacity !== "0"; },
        attente, { timeout: 15_000 });
      const violations = await mesurerAxe(page);
      imprimer(nom, violations);
      expect(graves(violations), "un état transitoire non mesuré est un état non couvert").toEqual([]);
      await page.close();
    }, 60_000);
  }

  // ⚠️ UN role=dialog SANS PIÈGE DE FOCUS EST UNE DÉCLARATION SANS EFFET (septième audit).
  // Piloté au clavier réel : Tab boucle entre les deux boutons, Maj+Tab boucle à rebours,
  // Échap ferme ET rend le focus à l'élément qui l'avait — les cinq exigences du lot.
  it("le dialogue de confirmation piège le focus, boucle, et le REND à la fermeture", async () => {
    const { page } = await ouvrirPageSurveillee(`/present/${SLUG_DIRECT}`);
    await page.waitForFunction(() => typeof window.__confirmDialog === "function", null, { timeout: 15_000 });
    await page.evaluate(() => { document.getElementById("jName").focus(); window.__confirmDialog({ title: "Essai banc", desc: "d" }); });
    const actif = () => page.evaluate(() => (document.activeElement || {}).id || "");
    expect(await actif(), "à l'ouverture, le focus entre dans le dialogue").toBe("lModalYes");
    await page.keyboard.press("Tab");
    expect(await actif(), "Tab reste DANS le dialogue").toBe("lModalNo");
    await page.keyboard.press("Tab");
    expect(await actif(), "Tab boucle").toBe("lModalYes");
    await page.keyboard.press("Shift+Tab");
    expect(await actif(), "Maj+Tab boucle à rebours").toBe("lModalNo");
    await page.keyboard.press("Escape");
    const apres = await page.evaluate(() => ({
      ouvert: document.getElementById("lModal").classList.contains("open"),
      focus: (document.activeElement || {}).id || "",
    }));
    expect(apres.ouvert, "Échap ferme").toBe(false);
    expect(apres.focus, "le focus REVIENT à l'élément qui l'avait — sinon l'utilisateur clavier repart de zéro").toBe("jName");
    await page.close();
  }, 60_000);

  // ⚠️ LES ÉTATS À PROVOQUER — le lot annoncé après la leçon du régime établi : notation, quiz,
  // au revoir, reprise (visionneuse à agent) et « Présentation terminée » + dialogue OUVERT
  // (audience). Tous display:none au repos — un état qu'axe ne voit pas n'est pas mesuré. On les
  // AFFICHE (classe/style, les mêmes gestes que le code de prod) puis l'arbitre passe, état par
  // état, le périmètre imprimé à côté du verdict.
  // ⚠️ Limite dite : le contenu DYNAMIQUE de ces surcouches (étoiles de notation, cartes de
  // quiz) est injecté par le PlayerBot de l'HÔTE (`if(window.PlayerBot)…`) — absent du contexte
  // autonome. Ce banc mesure ce que CE paquet livre ; les pixels de l'hôte se mesurent chez lui.
  it("les surcouches de la visionneuse à agent, affichées une à une, sans violation grave", async () => {
    const { page } = await ouvrirPageSurveillee(`/doc/${SLUG_BOT}`);
    await page.waitForFunction(() => !!document.getElementById("rateov"), null, { timeout: 15_000 });
    const etats = [
      ["reprise", () => document.body.classList.add("deskpaused"), () => document.body.classList.remove("deskpaused")],
      ["notation", () => document.getElementById("rateov").classList.add("on"), () => document.getElementById("rateov").classList.remove("on")],
      ["quiz", () => document.getElementById("qov").classList.add("on"), () => document.getElementById("qov").classList.remove("on")],
      ["au-revoir", () => document.getElementById("byeov").classList.add("on"), () => document.getElementById("byeov").classList.remove("on")],
    ];
    for (const [nom, montrer, cacher] of etats) {
      await page.evaluate(montrer);
      await attendreStable(page);
      const violations = await mesurerAxe(page);
      imprimer(`etat-${nom}`, violations);
      if (graves(violations).length) {   // capture DOM+image à l'échec, pour qu'un flake soit diagnosticable
        try { await page.screenshot({ path: `/tmp/a11y-etat-${nom}.png` }); } catch { /* best effort */ }
        console.log(`[a11y] DOM de l'état « ${nom} » :`, (await page.content()).slice(0, 2000));
      }
      expect(graves(violations), `l'état « ${nom} » refuse une technologie d'assistance`).toEqual([]);
      await page.evaluate(cacher);
    }
    await page.close();
  }, 90_000);

  it("« Présentation terminée » et le dialogue OUVERT de l'audience, sous l'arbitre", async () => {
    const { page } = await ouvrirPageSurveillee(`/present/${SLUG_DIRECT}`);
    await page.waitForFunction(() => typeof window.__confirmDialog === "function", null, { timeout: 15_000 });
    await page.evaluate(() => { document.getElementById("ended").style.display = "flex"; });
    const fin = await mesurerAxe(page);
    imprimer("etat-terminee", fin);
    expect(graves(fin), "l'écran de fin refuse une technologie d'assistance").toEqual([]);
    await page.evaluate(() => { document.getElementById("ended").style.display = ""; window.__confirmDialog({ title: "Essai", desc: "d" }); });
    // L'animation d'entrée part d'opacité 0 : mesurer PENDANT mélange la boîte au fond sombre et
    // fabrique de faux contrastes. L'arbitre attend l'état STABLE — celui que l'utilisateur lit.
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#lModal .lmodal-box")).opacity === "1"
        && document.querySelector("#lModal .lmodal-box").getAnimations().length === 0,
      null, { timeout: 5_000 });
    const dialogue = await mesurerAxe(page);
    imprimer("etat-dialogue-ouvert", dialogue);
    expect(graves(dialogue), "le dialogue ouvert refuse une technologie d'assistance").toEqual([]);
    await page.keyboard.press("Escape");
    await page.close();
  }, 90_000);

  it("l'arbitre refuse une page volontairement infirme — sinon ses zéros ne valent rien", async () => {
    const page = await navigateur.newPage();
    await page.goto(`data:text/html,<html><body><img src="x"><input type="text"></body></html>`, { waitUntil: "load" });
    const violations = await mesurerAxe(page);
    expect(graves(violations).length, "axe n'a rien vu sur une page SANS lang, SANS alt, SANS label : il n'est pas branché").toBeGreaterThan(0);
    await page.close();
  }, 60_000);

  // ── LOT 4 : LE PLAFOND DE DÉFILEMENT DU NAVIGATEUR ────────────────────────────────────────────
  //
  // ⚠️ LA VIRTUALISATION BORNE LE DOM, PAS LA GÉOMÉTRIE — et c'est un audit externe qui l'a mesuré,
  // le 13/09, dans Chrome réel : la hauteur de défilement sature à 33 554 432 px, donc à 200 % la
  // moitié d'un document de 10 000 pages est injoignable pendant que le nombre de nœuds reste
  // parfaitement borné. « 6 nœuds à 50 000 pages » était vrai et incomplet. jsdom n'a pas ce plafond ;
  // seul un vrai navigateur peut prouver que la visionneuse s'y arrête EN LE DISANT.
  //
  // pdf.js est remplacé par un document de laboratoire servi sur la MÊME URL (`?asset=pdf`) : on
  // isole la navigation du coût de parsing, qui est une autre campagne. La substitution est comptée,
  // sinon le banc mesurerait le vrai pdf.js sur un fichier de 40 pages et prouverait vert sur rien.
  const PLAFOND_CHROME = 33_554_432;
  const fauxPdfjsModule = (total) => `
    export const GlobalWorkerOptions = {};
    export class TextLayer { constructor() {} render() {} }
    export function getDocument() {
      const page = { rotate: 0, cleanup() {},
        getViewport: (o) => { const s = (o && o.scale) || 1; return { width: 800 * s, height: 1100 * s, scale: s }; },
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
        getTextContent: () => Promise.resolve({ items: [] }) };
      const pdf = { numPages: ${total}, destroy() {}, getPage: () => Promise.resolve(page) };
      return { promise: Promise.resolve(pdf), destroy() {} };
    }`;
  async function visionneuseDe(total, viewport) {
    const ctx = await navigateur.newContext({ viewport: viewport || { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    await p.addInitScript(() => { window.PlayerBot = { init: (v) => { window.__viewerEssai = v; } }; });
    let substitutions = 0;
    await p.route(/\/api\/doc\?asset=pdf(&|$)/, (route) => {
      substitutions += 1;
      route.fulfill({ status: 200, contentType: "text/javascript", body: fauxPdfjsModule(total) });
    });
    await p.goto(`http://127.0.0.1:${port}/doc/${SLUG_PDF_LONG}`, { waitUntil: "load" });
    await p.waitForFunction((n) => !!window.__viewerEssai && window.__viewerEssai.numPages === n, total, { timeout: 25_000 });
    expect(substitutions, "le pdf.js de laboratoire doit avoir été servi, sinon ce banc mesure autre chose").toBe(1);
    return { p, ctx };
  }
  /** Zoom par les boutons de la barre : 0.2 par clic, comme le lecteur. */
  async function zoomer(p, cible) {
    // Depuis le zoom COURANT (lu sur l'étiquette), pas depuis 100 % : un second zoom dans le même banc
    // partirait sinon du mauvais point. ⚠️ Math.round(-2.5) vaut -2 en JavaScript : on arrondit la
    // DISTANCE, puis on signe.
    const courant = await p.evaluate(() => parseInt(document.getElementById("zlbl").textContent, 10) / 100);
    const clics = Math.sign(cible - courant) * Math.round(Math.abs(cible - courant) / 0.2);
    for (let i = 0; i < Math.abs(clics); i += 1) await p.click(clics > 0 ? "#zin" : "#zout");
    await p.waitForFunction((z) => document.getElementById("zlbl").textContent.trim() === Math.round(z * 100) + "%", cible, { timeout: 5_000 });
    await new Promise((r) => setTimeout(r, 150));
  }
  const geo = (p) => p.evaluate(() => {
    // ⚠️ La hauteur qui compte est celle des ESPACEURS — la géométrie que la visionneuse tient pour
    // les pages absentes — donc celle d'un gabarit non rendu (.ph, style.height). Une page rendue porte
    // son canvas et plus de hauteur en style : un parseInt y rendait NaN, et NaN faisait tout paraître
    // atteignable ; et sa boîte réelle peut différer de quelques pour cent au zoom fort (budget de
    // pixels du canvas), ce qui n'est pas ce que le calcul de plafond utilise.
    const ph = document.querySelector("#pages .page.ph") || document.querySelector("#pages .page");
    const hStyle = parseInt(ph.style.height, 10);
    return { h: Number.isFinite(hStyle) ? hStyle : Math.round(ph.getBoundingClientRect().height), sh: document.getElementById("scroll").scrollHeight,
      noeuds: document.querySelectorAll("#pages .page").length, atteignables: window.__viewerEssai.atteignables,
      avis: (() => { const a = document.getElementById("plafondAvis"); return a && a.style.display !== "none" ? a.textContent : ""; })() };
  });
  async function aller(p, k) {
    await p.evaluate((n) => window.__allerPage(n), k);
    await p.waitForFunction((n) => window.__viewerEssai.cur === n, k, { timeout: 10_000 });
    return p.evaluate((n) => ({ presente: !!document.querySelector('#pages .page[data-p="' + n + '"]'), noeuds: document.querySelectorAll("#pages .page").length }), k);
  }

  it("⚠️ Chrome plafonne la hauteur de défilement à 33 554 432 px — mesuré, et c'est la constante du code", async () => {
    const page = await navigateur.newPage();
    await page.setContent('<div id=s style="height:600px;overflow:auto"><div id=a style="height:40000000px"></div></div>');
    const mesure = await page.evaluate(() => { const s = document.getElementById("s"); s.scrollTop = 40_000_000; return { sh: s.scrollHeight, st: s.scrollTop }; });
    // 33 554 428 ou 33 554 432 selon la mise en page (LayoutUnit) : la constante du code est la plus basse.
    expect(mesure.sh, "40 M demandés").toBeGreaterThanOrEqual(PLAFOND_CHROME - 4);
    expect(mesure.sh).toBeLessThanOrEqual(PLAFOND_CHROME);
    expect(mesure.st, "et scrollTop ne dépasse pas non plus").toBeLessThan(PLAFOND_CHROME);
    await page.close();
    const { p, ctx } = await visionneuseDe(40);
    const constante = await p.evaluate(() => window.Player.viewer.PLAFOND_DEFILEMENT_PX);
    expect(constante, "la constante du code ne dépasse pas ce que le navigateur a rendu").toBeLessThanOrEqual(mesure.sh);
    expect(constante).toBeGreaterThanOrEqual(PLAFOND_CHROME - 4);
    await p.close(); await ctx.close();
  });

  for (const total of [10_000, 50_000]) {
    for (const zoom of [0.5, 1, 2, 3]) {
      it(`⚠️ ${total} pages à ${Math.round(zoom * 100)} % : première, milieu, dernière atteignable — et au-delà, l'avis, jamais le vide`, async () => {
        const { p, ctx } = await visionneuseDe(total);
        if (zoom !== 1) await zoomer(p, zoom);
        const g = await geo(p);
        const attendu = await p.evaluate(({ h, n }) => window.Player.viewer.pagesAtteignables({ hauteurElement: h, ecart: 16, decalageHaut: 22, total: n }), { h: g.h, n: total });
        expect(g.atteignables, "le plafond exposé est celui du calcul, à la géométrie réelle de cette page").toBe(attendu);
        expect(g.sh, "la hauteur de défilement reste sous le plafond du navigateur").toBeLessThanOrEqual(PLAFOND_CHROME);
        const n = g.atteignables;
        for (const k of [1, Math.max(1, Math.round(n / 2)), n]) {
          const r = await aller(p, k);
          expect(r.presente, `la page ${k} est matérialisée et courante`).toBe(true);
          expect(r.noeuds, "le DOM reste borné pendant le parcours").toBeLessThanOrEqual(12);
        }
        if (n < total) {
          await p.evaluate((t) => window.__allerPage(t), total);
          await new Promise((r) => setTimeout(r, 400));
          const apres = await geo(p);
          expect(await p.evaluate(() => window.__viewerEssai.cur), "un saut au-delà s'arrête à la dernière atteignable").toBe(n);
          expect(await p.evaluate((t) => !!document.querySelector('#pages .page[data-p="' + t + '"]'), total), "la dernière page du document n'est pas matérialisée : elle n'arrive jamais").toBe(false);
          expect(apres.avis, "et l'avis le dit, avec le nombre").toContain(String(n));
          expect(apres.avis).toContain(String(total));
        } else {
          expect(g.avis, "tout est atteignable : pas d'avis").toBe("");
        }
        await p.close(); await ctx.close();
      }, 90_000);
    }
  }

  // ⚠️ LE MODE UNE PAGE : LA VRAIE DERNIÈRE PAGE, À L'ÉCRAN — pas « la dernière atteignable ». L'audit
  // a mesuré la 10 000ᵉ présente, courante, et à 8 339 242 px du haut : les bancs prouvaient le DOM et
  // le numéro, pas l'écran. Ici on mesure l'intersection du cadre de la page avec le cadre visible.
  for (const total of [10_000, 50_000]) {
    it(`⚠️ ${total} pages en mode une page : première, milieu et VRAIE dernière page sont à l'écran`, async () => {
      const { p, ctx } = await visionneuseDe(total);
      await p.evaluate(() => window.__viewerEssai.enterOnePage());
      for (const k of [1, Math.round(total / 2), total]) {
        await p.evaluate((n) => window.__viewerEssai.showPage(n), k);
        await p.waitForFunction((n) => window.__viewerEssai.cur === n, k, { timeout: 10_000 });
        const r = await p.evaluate((n) => {
          const el = document.querySelector('#pages .page.cur[data-p="' + n + '"]');
          if (!el) return null;
          const b = el.getBoundingClientRect(), s = document.getElementById("scroll").getBoundingClientRect();
          return { top: b.top, bottom: b.bottom, h: b.height, vTop: s.top, vBottom: s.bottom, visible: b.bottom > s.top && b.top < s.bottom, noeuds: document.querySelectorAll("#pages .page").length };
        }, k);
        expect(r, `la page ${k} est courante et présente`).not.toBeNull();
        expect(r.h, "elle a une hauteur").toBeGreaterThan(0);
        expect(r.visible, `la page ${k} intersecte le cadre visible (${Math.round(r.top)}–${Math.round(r.bottom)} dans ${Math.round(r.vTop)}–${Math.round(r.vBottom)})`).toBe(true);
        expect(r.noeuds).toBeLessThanOrEqual(12);
      }
      await p.close(); await ctx.close();
    }, 90_000);
  }

  it("l'avis du mode continu propose le mode une page — et dit si même le zoom minimal ne suffit pas", async () => {
    const { p, ctx } = await visionneuseDe(50_000);
    await zoomer(p, 2);
    const avis = (await geo(p)).avis;
    expect(avis).toMatch(/mode une page/);
    await p.close(); await ctx.close();
  }, 60_000);

  it("⚠️ en portrait (900 × 1 440), même règle — la géométrie change, le plafond non", async () => {
    const { p, ctx } = await visionneuseDe(50_000, { width: 900, height: 1440 });
    await zoomer(p, 2);
    const g = await geo(p);
    expect(g.atteignables).toBeLessThan(50_000);
    expect(g.sh).toBeLessThanOrEqual(PLAFOND_CHROME);
    const r = await aller(p, g.atteignables);
    expect(r.presente).toBe(true);
    await zoomer(p, 0.5);
    const g2 = await geo(p);
    expect(g2.atteignables, "réduire le zoom rend des pages").toBeGreaterThan(g.atteignables);
    await p.close(); await ctx.close();
  }, 90_000);
});
