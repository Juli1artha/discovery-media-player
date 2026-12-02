// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// EXTRAIT DE handler.js (refactor lot 3 — routes, 19/08/2026) — blocs déplacés À L'IDENTIQUE.
// Reste à PLAT dans server/ (les gardes de forge ciblent server/*.js).

const { adresseAppelant } = require("./appelant");
const { capturerSansBloquer } = require("./capture");
const { jsonPour, repondreJson, etiquetteRoute } = require("./reponses.js");
const { estConflit } = require("./erreurs-base.js");
const { createShare, createReshare, sendReshareEmail, revokeShare, setShareAuth, setShareProtection, listSharesForDoc, listSessionsForDoc, listSessionsForRecipient, internalStatsForDoc, cleIdempotence, getShareBySlug, logView, upsertSession, upsertInternalSession, overview: docOverview } = require("./shares");
const { SESSION_QUOTA_PER_HOUR, VIEW_QUOTA_PER_HOUR } = require("./shared.generated.js");

let PLAYER = null;
const init = (ctx) => { PLAYER = ctx; };

/**
 * Le motif qu'un crochet de courrier DÉCLARE avec son refus (`reason` ou `motif`), borné : une chaîne
 * courte, ou rien. Jamais un objet, jamais plus de 80 caractères — c'est un mot de l'hôte à son
 * appelant, pas un canal.
 */
function motifDeclare(r) {
  const m = r && (r.reason !== undefined ? r.reason : r.motif);
  if (m === null || m === undefined || typeof m === "object") return null;
  const t = String(m).trim().slice(0, 80);
  return t || null;
}

// Traite les actions de cette famille. Le MARQUEUR est le retour : les blocs répondent puis
// sortent par leurs `return` d'origine (valeur ≠ false) ; si aucune action ne correspond, la
// chute au bout rend `false` et le dispatch continue. Aucune liste d'actions n'est dupliquée
// entre ici et handler (un correctif à deux exemplaires finit par diverger) — et aucun appui
// sur res.writableEnded, absent des `res` postiches des bancs comme de certains hôtes.
async function traiter(req, res, body, slug) {
      // ── LIENS DE PARTAGE TRACÉS (un par destinataire) ────────────────────────────────────────
      // Ces actions vivaient dans la route de synchronisation du studio, derrière son modèle de
      // droits maison — inappelables par un autre hôte. Elles appartiennent au player : c'est lui
      // qui fabrique les liens, les sert et les trace.
      //
      // ⚠️ QUI a le droit de diffuser un document est en revanche une règle de l'HÔTE, pas du
      // player : elle passe par le contexte (`identity.canManageShares`). Le player se contente de
      // vérifier le jeton. Sans réponse de l'hôte : refus.
      // ── RÉTENTION (docs/RETENTION.md) ────────────────────────────────────────────────────────
      // Déclenchement explicite : hôte de confiance ou admin. Renvoie les comptes DÉCLARÉS —
      // le recensement indépendant (SQL nu) est l'autre moitié du contrat, pas cette route.
      if (body.action === "retention.run") {
        const jd = jsonPour(res);
        try {
          const hote = !!(PLAYER.identity.isTrustedHostCall && PLAYER.identity.isTrustedHostCall(req.headers));
          let admin = false;
          if (!hote) { const u = await PLAYER.identity.verifyToken(req.headers.authorization); admin = !!(u && PLAYER.identity.isAdmin(u)); }
          if (!hote && !admin) return jd(403, { ok: false, error: "retention.run : hôte de confiance ou admin requis" });
          // ⚠️ LES OPTIONS TRAVERSENT LA ROUTE (P1 neuvième audit) — dryRun compris, sinon la
          // purge « à blanc » supprimait pour de vrai. La validation vit dans purgerRetention
          // (avant tout DELETE) ; un refus (ok:false + error) devient un 400, pas un 200.
          // Tout le corps SAUF `action` est passé au validateur : une clé inconnue (faute de
          // frappe d'option) est ainsi refusée, pas ignorée en silence.
          const { action: _a, ...opts } = body;
          const resultat = await require("./retention").purgerRetention(Date.now(), opts);
          return jd(resultat.ok === false ? 400 : 200, resultat);
        } catch (e) { try { capturerSansBloquer(PLAYER.errors, e, { route: "retention" }); } catch { /* jamais bloquant */ } return jd(500, { ok: false }); }
      }
      if (String(body.action || "").startsWith("docshare.")) {
        const jd = jsonPour(res);
        // Balayage de rétention opportuniste — au plus un par 24 h, jamais bloquant.
        try { require("./retention").tick(); } catch { /* jamais bloquant */ }
        try {
          // ── L'HÔTE PARLE EN SON NOM PROPRE ────────────────────────────────────────────────
          //
          // Un lien ANONYME — la plaquette publique d'un programme, lue par un prospect sans
          // compte — n'a pas de membre derrière lui. Exiger un JWT forcerait l'hôte à inventer
          // une identité qui n'existe pas : un compte de service dont le mot de passe ouvre bien
          // plus que la création d'un lien, ou pire, l'aperçu interne détourné — ce qui rangerait
          // un prospect dans la population INTERNE et ferait mentir la seule phrase qui compte
          // ici : « ce client a lu pendant douze minutes ».
          //
          // C'est la même nature que `/authz` et `/branding`, que l'hôte sert déjà en serveur à
          // serveur. Demandé par le second hôte, qui avait écarté les trois contournements
          // lui-même avant d'écrire.
          //
          // ⚠️ TROIS VERROUS, et chacun ferme une porte différente :
          //   1. `create`, ET LA LECTURE DES LIENS QUE L'HÔTE A LUI-MÊME ATTESTÉS — révoquer,
          //      lister, l'aperçu, la protection et la fiche d'une personne restent des actes de
          //      membre. Un secret de serveur ne doit pas donner à voir qui a lu quoi. (Ce verrou
          //      disait « `create` UNIQUEMENT » jusqu'au #574 ; ce qui a changé est dit juste
          //      dessous, à l'endroit où la porte s'ouvre.)
          //   2. AUCUN destinataire NOMINATIF — le nominatif a un membre. L'admettre ici rouvrirait
          //      par la bande ce que le JWT protège. (Le destinataire ATTESTÉ n'en est pas un : il
          //      va dans sa propre colonne, voir plus bas.)
          //   3. IDEMPOTENT par `docId` — sans ça, un redéploiement, une reprise sur erreur ou un
          //      double clic donnent trois liens pour la même plaquette, donc des statistiques
          //      fragmentées en trois, découvertes en les lisant six mois plus tard.
          if (typeof PLAYER.identity.isTrustedHostCall === "function"
              && PLAYER.identity.isTrustedHostCall(req.headers)) {
            // ⚠️ L'HÔTE LIT LES SESSIONS DES LIENS QU'IL A CRÉÉS ET ATTESTÉS — ET AUCUNE AUTRE.
            //
            // Ce que le verrou 1 refusait, c'est qu'un secret de serveur donne à voir QUI a lu. Ici
            // l'hôte ne découvre personne : chaque adresse de cette réponse, il l'a fournie lui-même
            // à la création, depuis sa base, après vérification. Il apprend COMBIEN DE TEMPS son
            // client a lu, pas qui. Sans cette porte, un hôte de production mesurait 108 sessions
            // complètes, temps par page compris, et affichait « 0 de lecture » à son conseiller : le
            // lien n'a pas d'auteur, donc aucun membre ne le voit sous « mes liens », et `list.all`
            // le voyait sans adresse (#574).
            //
            // La borne est double, et chaque moitié ferme une porte :
            //   • `created_by` NUL — les liens des membres restent derrière le JWT et `list.all` ;
            //   • adresse attestée NON NULLE — un lien anonyme (la plaquette publique lue par un
            //     prospect sans compte) ne se lit pas par le secret.
            // C'est le pendant exact du « mes liens » d'un membre : l'hôte lit les liens qu'il a
            // créés. La réponse dit `scope: "host"` pour que personne ne la confonde avec `all`.
            //
            // ⚠️ ON A ÉCARTÉ UNE QUESTION `list.host` POSÉE À `canManageShares`. Elle passerait par
            // le JWT d'un membre, et le `docId` se partage entre clients : un membre verrait, dans
            // tout écran qui lit des sessions, les clients attestés de ses collègues. Lu par le
            // secret, le tri par client se fait sur le serveur de l'hôte, avant tout affichage.
            // LA MÊME LECTURE, POUR TOUT UN DOSSIER (`host-sessions-batch`) : `docIds` au lieu de `docId`,
            // `{ byDoc: { [docId]: sessions } }` en retour. Un hôte qui affiche cinquante pièces posait
            // cinquante questions ; il en pose une. Même borne (liens sans auteur ET attestés), même 409.
            //
            // ⚠️ SA PROPRE CLÉ DE DÉBIT, ET UN PLAFOND DE DOCUMENTS. `limits.allow` compte des appels, pas
            // des documents : sous la clé `hsessions:`, un secret fuité lirait cinquante fois plus vite.
            // `hsessionsg:` à 120 par heure, cinquante documents au plus : 6 000 documents par heure au
            // pire — mais chaque appel légitime en économise des dizaines sous l'autre clé.
            if (body.action === "docshare.sessions" && body.docIds !== undefined) {
              const { DOCS_PAR_LECTURE_GROUPEE, listHostSessionsForDocs } = require("./shares");
              if (!Array.isArray(body.docIds)) return jd(400, { ok: false, error: "docIds : une liste est attendue" });
              const docIds = body.docIds.map((d) => (typeof d === "string" ? d.trim() : ""));
              if (!docIds.length || docIds.some((d) => !d)) return jd(400, { ok: false, error: "docIds : des identifiants non vides sont attendus" });
              if (docIds.length > DOCS_PAR_LECTURE_GROUPEE) return jd(400, { ok: false, error: `docIds : ${DOCS_PAR_LECTURE_GROUPEE} documents au plus par demande` });
              // ⚠️ REFUSÉ, PAS NETTOYÉ. Ces identifiants partent dans un `in.(…)` : un guillemet, une
              // virgule ou une parenthèse changerait la liste. Les retirer ferait lire UN AUTRE document
              // que celui demandé, sous sa clé — on refuse plutôt.
              if (docIds.some((d) => /[",()\\]/.test(d))) return jd(400, { ok: false, error: "docIds : caractère refusé" });
              const ipG = adresseAppelant(req) || "hote";
              if (!(await PLAYER.limits.allow(`hsessionsg:${ipG}`, 120, 3600))) return jd(429, { ok: false, error: "rate" });
              if (!(await require("./schema").attendue("destinataireAtteste"))) {
                return jd(409, { ok: false, error: "migration", message: "Destinataire attesté indisponible : appliquez supabase/migrations/0001-destinataire-atteste.sql." });
              }
              return jd(200, { ok: true, byDoc: await listHostSessionsForDocs(docIds), scope: "host" });
            }
            if (body.action === "docshare.sessions") {
              const docId = String(body.docId || "").trim();
              if (!docId) return jd(400, { ok: false, error: "docId requis" });
              // Même esprit que `hshare:` — une clé à part, parce que lire et créer n'ont pas le
              // même rythme : la création est idempotente (une fois par document et par visiteur),
              // la lecture revient à chaque ouverture d'un espace client. Le plafond borne un secret
              // fuité qui balaierait des `docId`, pas l'usage d'un hôte qui affiche ses lectures.
              const ipL = adresseAppelant(req) || "hote";
              if (!(await PLAYER.limits.allow(`hsessions:${ipL}`, 600, 3600))) return jd(429, { ok: false, error: "rate" });
              // ⚠️ SANS LA COLONNE, UN 409 QUI NOMME LE FICHIER — PAS UN `[]`. La sonde ne distingue
              // pas « colonne absente » de « base injoignable », et un tableau vide se lirait
              // « votre client n'a rien lu ». Même réponse que la création attestée, plus bas.
              if (!(await require("./schema").attendue("destinataireAtteste"))) {
                return jd(409, { ok: false, error: "migration", message: "Destinataire attesté indisponible : appliquez supabase/migrations/0001-destinataire-atteste.sql." });
              }
              const sessions = await listSessionsForDoc(docId, null, { hoteAtteste: true });
              return jd(200, { ok: true, sessions, scope: "host" });
            }
            if (body.action !== "docshare.create") {
              return jd(403, { ok: false, error: "L'appel serveur à serveur ne crée que des liens, et ne lit que les sessions des liens attestés qu'il a créés." });
            }
            // ⚠️ LE DESTINATAIRE ATTESTÉ : L'HÔTE SE PORTE GARANT, IL N'AFFIRME PAS.
            //
            // Cette route refusait tout destinataire, au motif qu'un lien nommé appartient à un
            // membre. Le second hôte a montré la limite : il IDENTIFIE lui-même son visiteur — code
            // à usage unique, espace projet — et veut ses lectures comptées, attribuées, révocables.
            // Le lien anonyme est exclu (il serait transmissible à qui n'y a pas droit) et le lien
            // nominatif exige un jeton de membre que ce visiteur n'aura jamais.
            //
            // Ce qui change tout est QUI FOURNIT L'ADRESSE. Dans le cas refusé, elle venait d'un
            // formulaire rempli par un inconnu. Ici elle vient de la base de l'hôte, après
            // vérification, et le visiteur ne la saisit jamais. C'est la forme du jeton interne :
            // l'hôte atteste, le player n'a plus à croire l'appelant.
            //
            // ⚠️ ET ELLE NE VA PAS DANS `recipient_email`, PARCE QUE CE CHAMP PORTE DEUX FAITS.
            // « À qui ce lien est destiné » et « qui a le droit d'expédier en son nom au repartage »
            // y vivaient ensemble. Un visiteur attesté doit avoir le premier sans le second — il n'a
            // jamais engagé sa responsabilité chez nous, et `sendReshareEmail` fait du destinataire
            // du parent l'EXPÉDITEUR (`from`, `replyTo`) d'un message vers une adresse choisie par
            // qui détient le lien. Lui donner ce champ ferait de nos serveurs un relais de courrier
            // signé d'un visiteur.
            //
            // En le rangeant ailleurs, `recipient_email` reste vide sur toute la chaîne : la garde
            // d'envoi refuse, et l'héritage du repartage (`created_by: parent.recipient_email || …`)
            // ne transmet rien. Les deux refusent SANS SAVOIR POURQUOI on les protège — la règle est
            // devenue une conséquence de la donnée, pas une consigne à retenir en deux endroits.
            const atteste = String(body.recipientEmail || "").trim().toLowerCase();
            const docId = String(body.docId || "").trim();
            if (!docId || !body.fileUrl) return jd(400, { ok: false, error: "docId/fileUrl requis" });

            const ipH = adresseAppelant(req) || "hote";
            if (!(await PLAYER.limits.allow(`hshare:${ipH}`, 120, 3600))) return jd(429, { ok: false, error: "rate" });

            // ⚠️ SANS LA COLONNE, ON REFUSE — ON N'ÉCRIT PAS AILLEURS. Un hôte qui n'a pas appliqué
            // la migration verrait sinon son visiteur rangé dans `recipient_email` par défaut, donc
            // capable d'expédier en son nom : le repli silencieux ouvrirait exactement la porte que
            // la séparation ferme. On nomme le fichier à appliquer et on s'arrête.
            if (atteste) {
              const pret = await require("./schema").attendue("destinataireAtteste");
              if (!pret) {
                return jd(409, { ok: false, error: "migration", message: "Destinataire attesté indisponible : appliquez supabase/migrations/0001-destinataire-atteste.sql." });
              }
            }

            // ⚠️ LA CLÉ D'IDEMPOTENCE COMPTE MAINTENANT LE DESTINATAIRE ATTESTÉ. « Le lien de l'hôte
            // pour ce document » ne suffit plus : un lien anonyme et un lien attesté ont tous deux
            // ni créateur ni destinataire au sens de `recipient_email`. Sans cette distinction, le
            // premier visiteur attesté récupérerait le lien anonyme du document — et tous les
            // suivants le même, donc des lectures attribuées à la mauvaise personne.
            const filtreAtteste = atteste
              ? `&attested_recipient_email=eq.${encodeURIComponent(atteste)}`
              : "&attested_recipient_email=is.null";
            const dejaLa = await PLAYER.db.request(
              `commercial_doc_shares?doc_id=eq.${encodeURIComponent(docId)}&created_by=is.null&recipient_email=is.null${filtreAtteste}&select=slug&limit=1`,
            );
            const cleHote = cleIdempotence("hote", [docId, atteste || ""]);
            if (Array.isArray(dejaLa) && dejaLa[0]) {
              // Réemploi d'une ligne historique (sans clé) : on lui POSE la clé au passage — les
              // demandes suivantes la trouveront par l'unicité, et les doublons d'avant 0011
              // s'éteignent d'eux-mêmes faute d'être resservis.
              const cleDispo = await require("./schema").attendue("liensUniques");
              // ⚠️ LE TÉLÉCHARGEMENT SUIT L'HÔTE À CHAQUE OUVERTURE, S'IL EN PARLE. Ce lien est le seul de
              // cette personne pour ce document : un droit retiré après une première lecture ne passe
              // que par ici. Un hôte muet (`undefined`) ne change rien : le silence ne rouvre pas un
              // téléchargement refusé. Préférence d'affichage, pas protection : voir `shares.js`.
              const telechargement = typeof body.allowDownload === "boolean" ? { allow_download: body.allowDownload } : {};
              // ⚠️ MÊME RATTRAPAGE QUE LE CHEMIN DE CRÉATION (septième audit : le correctif ne
              // s'était pas appliqué à lui-même). Deux doublons d'avant 0011 en concurrence :
              // l'index refuse la seconde pose de clé — on relit le gagnant au lieu de rendre 500.
              try {
                await PLAYER.db.request(`commercial_doc_shares?slug=eq.${encodeURIComponent(dejaLa[0].slug)}`, {
                  method: "PATCH", headers: { Prefer: "return=minimal" },
                  body: { doc_title: body.docTitle || null, file_url: String(body.fileUrl), file_name: body.fileName || null, revoked: false, ...telechargement, ...(cleDispo ? { idem_key: cleHote } : {}) },
                });
              } catch (erreur) {
                if (!estConflit(erreur)) throw erreur;
                try { capturerSansBloquer(PLAYER.errors, new Error("backfill hôte : la clé était déjà posée ailleurs — " + docId), { route: "hostshare", benin: true }); } catch { /* jamais bloquant */ }
                const gagnant = await PLAYER.db.request(`commercial_doc_shares?idem_key=eq.${encodeURIComponent(cleHote)}&select=slug&limit=1`);
                if (!Array.isArray(gagnant) || !gagnant[0]) throw erreur;
                return jd(200, { ok: true, slug: gagnant[0].slug, reused: true });
              }
              return jd(200, { ok: true, slug: dejaLa[0].slug, reused: true });
            }
            // `createdBy` reste NUL : personne ne l'a créé. Le filtre « mes liens » compare
            // `created_by=eq.<email>`, qui exclut les NUL — ce lien n'apparaît donc dans la liste
            // de personne, et reste visible en administration (`list.all`, qui ne filtre pas).
            // ⚠️ LA LECTURE-PUIS-ÉCRITURE NE PROMET RIEN : deux demandes dans la même seconde
            // passaient toutes deux le « déjà là ? » et DEUX liens naissaient — les statistiques du
            // document se fragmentent entre eux. La contrainte (0011) promet ; le 409 qu'elle rend
            // est une CONFIRMATION : l'autre demande a gagné, on relit son lien et on le rend
            // `reused` — même règle que le renvoi d'un message (0005).
            try {
              const neuf = await createShare({
                brandKey: body.brandKey, docId, docTitle: body.docTitle, fileUrl: body.fileUrl,
                fileName: body.fileName, createdBy: null, attestedRecipientEmail: atteste || null,
                bot: body.bot, botScript: body.botScript,
                guided: body.guided, profileId: body.profileId, allowDownload: body.allowDownload,
                videoLayout: body.videoLayout, logo: body.logo, logoDark: body.logoDark,
                idemKey: cleHote,
              });
              return jd(200, { ok: true, slug: neuf.slug, reused: false });
            } catch (erreur) {
              if (!estConflit(erreur)) throw erreur;
              try { capturerSansBloquer(PLAYER.errors, new Error("lien hôte déjà créé par une demande simultanée : " + docId), { route: "hostshare", benin: true }); } catch { /* jamais bloquant */ }
              const gagnant = await PLAYER.db.request(`commercial_doc_shares?idem_key=eq.${encodeURIComponent(cleHote)}&select=slug&limit=1`);
              if (!Array.isArray(gagnant) || !gagnant[0]) throw erreur;   // 409 d'autre chose : on ne l'invente pas
              return jd(200, { ok: true, slug: gagnant[0].slug, reused: true });
            }
          }

          const u = await PLAYER.identity.verifyToken(req.headers.authorization);
          if (!u || !u.email) return jd(401, { ok: false, error: "auth" });
          // L'action est transmise telle quelle (`create`, `revoke`…) : l'hôte peut séparer
          // l'envoi d'un document — acte commercial ordinaire — de l'administration des liens.
          const acte = String(body.action || "").slice("docshare.".length);
          if (!(await PLAYER.identity.canManageShares(u, acte))) return jd(403, { ok: false, error: "Action non autorisée pour ce rôle." });
        if (body.action === "docshare.setauth") {
          return jd(200, await setShareAuth(String(body.slug || ""), !!body.requireAuth));
        }
        if (body.action === "docshare.overview") {
          return jd(200, { ok: true, byDoc: await docOverview() });
        }
        if (body.action === "docshare.sessions") {
          // ⚠️ LA MÊME PORTÉE QUE `docshare.list`, ET SON ABSENCE ICI ÉTAIT UNE FUITE. Les sessions
          // portent `recipient_email` et `ip` : sans ce filtre, tout membre autorisé à appeler cette
          // action obtenait, pour n'importe quel document, l'adresse et l'IP des prospects de ses
          // collègues — ce que la distinction `list` / `list.all` empêche vingt lignes plus bas,
          // depuis qu'un hôte l'a demandée. Une porte stricte à côté d'une porte large ne protège
          // rien : il suffisait de passer par la seconde.
          const toutVoir = await PLAYER.identity.canManageShares(u, "list.all");
          const sessions = await listSessionsForDoc(String(body.docId || ""), toutVoir ? null : u.email);
          return jd(200, { ok: true, sessions, scope: toutVoir ? "all" : "mine" });
        }
        if (body.action === "docshare.sessionsByRecipient") {
          // ⚠️ MÊME PORTÉE QUE `list` ET `sessions`, ET C'EST ICI QU'ELLE COMPTE LE PLUS : cette
          // action traverse TOUS les documents. Sans la borne, un membre lirait l'historique complet
          // d'une personne à qui un collègue a envoyé quelque chose — la fuite qu'on vient de fermer,
          // en plus large.
          const email = String(body.email || "").trim();
          if (!email) return jd(400, { ok: false, error: "email requis" });
          const toutVoir = await PLAYER.identity.canManageShares(u, "list.all");
          const { sessions, curseur } = await listSessionsForRecipient(email, {
            owner: toutVoir ? null : u.email,
            // `depuis` est facultatif : sans lui, la fenêtre analytique. La fiche qui promet tout
            // l'historique le demande explicitement, et le dit donc à l'hôte.
            depuis: body.since ? String(body.since) : null,
            apres: body.cursor ? String(body.cursor) : null,
            limite: body.limit,
          });
          // ⚠️ `cursor: null` EST LA FIN, PAS LA LONGUEUR DE LA PAGE. Sous portée restreinte, une
          // page peut être plus courte que `limit` sans être la dernière : le filtre s'applique
          // APRÈS la lecture, et le curseur porte la dernière ligne examinée. Un appelant qui
          // s'arrêterait sur une page courte perdrait la suite.
          return jd(200, { ok: true, sessions, cursor: curseur, scope: toutVoir ? "all" : "mine" });
        }
        if (body.action === "docshare.list") {
          const docId = String(body.docId || "");
          // DEUX portées, et c'est l'hôte qui tranche : « tous les liens » est un acte
          // d'administration, « mes liens » un acte commercial ordinaire. Sans cette distinction,
          // un commercial verrait à qui d'autre le document a été envoyé — les prospects de ses
          // collègues. Un hôte qui ne distingue pas répond oui aux deux et retrouve la liste
          // complète, comme avant.
          const tout = await PLAYER.identity.canManageShares(u, "list.all");
          const [data, internal] = await Promise.all([
            listSharesForDoc(docId, tout ? null : u.email),
            internalStatsForDoc(docId).catch(() => null),
          ]);
          return jd(200, { ok: true, ...data, internal, scope: tout ? "all" : "mine" });
        }
        // « Répétition générale » : UN lien de test par document (réutilisé, re-patché avec le fichier et
        // l'agent ACTUELS à chaque ouverture). Sessions/leads flaggés is_test → exclus stats/notifications.
        if (body.action === "docshare.test") {
          const docId = String(body.docId || "");
          if (!docId || !body.fileUrl) return jd(400, { ok: false, error: "docId/fileUrl requis" });
          const ex = await PLAYER.db.request(`commercial_doc_shares?doc_id=eq.${encodeURIComponent(docId)}&is_test=eq.true&select=slug&limit=1`);
          const cleTest = cleIdempotence("repetition", [docId]);
          if (Array.isArray(ex) && ex[0]) {
            const cleDispo = await require("./schema").attendue("liensUniques");
            // Même rattrapage que ci-dessus : le backfill de la répétition pose la même clé.
            try {
              await PLAYER.db.request(`commercial_doc_shares?slug=eq.${encodeURIComponent(ex[0].slug)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { doc_title: body.docTitle || null, file_url: String(body.fileUrl), file_name: body.fileName || null, bot_enabled: true, bot_guided: true, bot_profile_id: (body.profileId || "").trim() || null, revoked: false, ...(cleDispo ? { idem_key: cleTest } : {}) } });
            } catch (erreur) {
              if (!estConflit(erreur)) throw erreur;
              try { capturerSansBloquer(PLAYER.errors, new Error("backfill répétition : la clé était déjà posée ailleurs — " + docId), { route: "docshare-test", benin: true }); } catch { /* jamais bloquant */ }
              const gagnant = await PLAYER.db.request(`commercial_doc_shares?idem_key=eq.${encodeURIComponent(cleTest)}&select=slug&limit=1`);
              if (!Array.isArray(gagnant) || !gagnant[0]) throw erreur;
              return jd(200, { ok: true, slug: gagnant[0].slug, reused: true });
            }
            return jd(200, { ok: true, slug: ex[0].slug });
          }
          // Deux ouvertures simultanées de la répétition : la contrainte tranche, le perdant relit.
          try {
            const t = await createShare({ docId, docTitle: body.docTitle, fileUrl: body.fileUrl, fileName: body.fileName, recipientName: "Répétition (test)", createdBy: u.email, bot: true, guided: true, profileId: body.profileId, isTest: true, idemKey: cleTest });
            return jd(200, { ok: true, slug: t.slug });
          } catch (erreur) {
            if (!estConflit(erreur)) throw erreur;
            try { capturerSansBloquer(PLAYER.errors, new Error("lien de répétition déjà créé par une demande simultanée : " + docId), { route: "docshare-test", benin: true }); } catch { /* jamais bloquant */ }
            const gagnant = await PLAYER.db.request(`commercial_doc_shares?idem_key=eq.${encodeURIComponent(cleTest)}&select=slug&limit=1`);
            if (!Array.isArray(gagnant) || !gagnant[0]) throw erreur;
            return jd(200, { ok: true, slug: gagnant[0].slug, reused: true });
          }
        }
        if (body.action === "docshare.revoke") {
          await revokeShare(String(body.slug || ""));
          return jd(200, { ok: true });
        }
        // LIEN PROTÉGÉ (0028) : poser, changer ou retirer l'échéance et le mot de passe d'un lien
        // existant. Même portée que `docshare.setauth` — l'hôte tranche par `canManageShares(u, "protect")`.
        if (body.action === "docshare.protect") {
          return jd(200, await setShareProtection(String(body.slug || ""), { expiresAt: body.expiresAt, password: body.password }));
        }
        const { slug } = await createShare({ brandKey: body.brandKey, docId: body.docId, docTitle: body.docTitle, fileUrl: body.fileUrl, fileName: body.fileName, recipientEmail: body.recipientEmail, recipientName: body.recipientName, createdBy: u.email, bot: body.bot, botScript: body.botScript, guided: body.guided, profileId: body.profileId, allowDownload: body.allowDownload, videoLayout: body.videoLayout, logo: body.logo, logoDark: body.logoDark, expiresAt: body.expiresAt, password: body.password });
        return jd(200, { ok: true, slug });
        } catch (e) {
          // ⚠️ UN REFUS ARGUMENTÉ N'EST PAS UNE PANNE (0028). « Le mot de passe compte 4 caractères au
          // moins », « appliquez la migration 0028 » : l'hôte doit pouvoir le MONTRER, au lieu d'un 500
          // muet qui ressemble à une instance cassée. Seules les erreurs marquées `publique` sortent ;
          // les autres restent capturées et tues, comme avant.
          if (e && e.publique && e.statusCode) return jd(e.statusCode, { ok: false, error: e.message });
          try { capturerSansBloquer(PLAYER.errors, e, { route: etiquetteRoute(body.action) }); } catch { /* jamais bloquant */ } return jd(500, { ok: false });
        }
      }

      // Re-partage (forward depuis la visionneuse) : crée un lien enfant tracé, et envoie l'email via 3D
      // Discovery si demandé (body.send). Anti-spam : contenu templé + RATE LIMIT par IP (8/h).
      if (body.action === "reshare") {
        const mail = String(body.email || "").trim().toLowerCase();
        const j = jsonPour(res);
        // ⚠️ LA LONGUEUR AVANT LE MOTIF — et ici ce n'est pas de la prudence, c'est mesuré :
        // `.+@.+\..+` reprend à chaque position de départ, coût 49 ms sur 10 000 caractères,
        // 3 900 ms sur 100 000. Une seule requête, sur une route ouverte au lecteur, bloquait la
        // boucle d'événements quatre secondes — l'instance entière, pas seulement l'appelant.
        // Le débit (8/h par IP) ne protégeait rien : il est vérifié APRÈS, deux lignes plus bas.
        // 254 est le maximum d'une adresse (RFC 5321) : au-delà ce n'est pas « long », c'est faux.
        if (mail.length > 254 || !/.+@.+\..+/.test(mail)) return j(400, { ok: false, error: "email" });
        const ip = adresseAppelant(req) || "anon";
        const allowed = await PLAYER.limits.allow(`reshare:${ip}`, 8, 3600);
        if (!allowed) return j(429, { ok: false, error: "rate", message: "Trop de partages, réessayez plus tard." });
        let out = null;
        try { out = await createReshare(body.slug || slug, { email: mail, name: body.name, clientKey: body.clientKey, req }); } catch { /* parent introuvable */ }
        if (!out) return j(404, { ok: false });
        let sent = false;
        let refusEnvoi = null, motifHote = null;
        // ⚠️ UN LIEN IDEMPOTENT NE RENVOIE PAS DE COURRIER, ET C'EST L'AUTRE MOITIÉ DU CORRECTIF.
        // Rendre le même enfant tout en réexpédiant laisserait le défaut entier : le destinataire
        // reçoit deux messages, ce qui est exactement ce qu'on répare. Trouvé par le banc de
        // l'idempotence, qui rougissait sur un lien pourtant correctement dédoublonné.
        if (body.send && !out.idempotent) {
          try {
            const parent = await getShareBySlug(body.slug || slug, req);
            // ⚠️ ON N'ENVOIE DE COURRIER QUE POUR UN LIEN QUI A UN DESTINATAIRE.
            //
            // Le lecteur d'un lien ANONYME est un visiteur quelconque : lui laisser demander un
            // envoi ferait des serveurs de l'hôte un relais de courrier non sollicité, avec SON
            // domaine dans l'en-tête. Ce qui coûte cher n'est pas le message parti, c'est la
            // réputation d'expéditeur : elle met des semaines à revenir, et pendant ce temps
            // AUCUN de ses emails n'arrive — factures, relances, notifications d'équipe
            // comprises. Une commodité sur une page publique mettrait en jeu tout son courrier
            // transactionnel.
            //
            // Un lien nominatif, lui, a été créé par quelqu'un qui s'est authentifié et qui
            // engage sa responsabilité. `recipient_email` est nul sur exactement les liens sans
            // membre derrière — c'est déjà la clé d'idempotence du chemin serveur à serveur.
            //
            // ⚠️ La garde est ICI, sur le chemin qui agit, et pas chez l'hôte à l'arrivée. Un
            // filtre à l'arrivée dépend d'une liste à jour ; un chemin qui ne sait pas formuler
            // la demande ne la formulera jamais par accident. Même raison que les trois verrous
            // de `docshare.create`. Demandé par le second hôte, qui l'a réclamée CHEZ NOUS alors
            // qu'il aurait pu la poser chez lui.
            if (!parent || !parent.recipient_email) {
              refusEnvoi = "no-recipient";
              throw new Error("envoi réservé aux liens nominatifs");
            }
            // ⚠️ `Host` EST CHOISI PAR LE CLIENT. Le lien inséré dans un email signé par l'hôte
            // était construit avec cet en-tête : sur le serveur autonome, ou derrière un proxy qui
            // ne le réécrit pas strictement, un lecteur pouvait demander un envoi parfaitement
            // légitime dont le bouton pointe vers SON domaine. L'email part de l'hôte, avec sa
            // marque et sa réputation, vers le destinataire choisi par l'attaquant.
            //
            // ⚠️ UNE ALERTE N'EST PAS UNE INTERDICTION.
            //
            // 0.1.21 posait `PLAYER_PUBLIC_URL`, retombait sur `Host` quand elle manquait, et
            // SIGNALAIT le repli. C'était le bon réflexe de compatibilité et la mauvaise
            // conclusion : le journal ne bloque pas un email d'hameçonnage. Une instance mal
            // configurée continuait d'envoyer, signée de sa marque, avec un bouton pointant où le
            // lecteur voulait — et l'exploitant l'apprenait dans un rapport d'abus.
            //
            // ⚠️ CE QU'ON REFUSE, C'EST L'ENVOI — PAS LE LIEN. Le lien enfant est créé, tracé, et
            // rendu à l'appelant : il peut le transmettre lui-même. Ce qui est retenu est la seule
            // chose qu'on ne peut pas rattraper — un courrier parti de nos serveurs, avec notre
            // domaine dans l'en-tête et notre réputation d'expéditeur derrière.
            //
            // La compatibilité invoquée en 0.1.21 ne tenait donc pas : refuser l'envoi ne casse
            // pas la création du lien, qui est la fonction principale de cette route.
            //
            // Signalé par la seconde passe d'audit (P1-1).
            const publique = String(PLAYER.legal.publicUrl || "").trim();
            if (!publique) {
              try { capturerSansBloquer(PLAYER.errors, new Error("PLAYER_PUBLIC_URL non configurée : envoi refusé (le lien de l'email serait construit depuis l'en-tête Host, que le client choisit)"), { route: "reshare" }); } catch { /* jamais bloquant */ }
              refusEnvoi = "public-url-unconfigured";
              throw new Error("URL publique non configurée");
            }
            const origin = publique;
            const r = await sendReshareEmail({ parent, childSlug: out.slug, origin, toEmail: mail, toName: body.name });
            sent = !!(r && r.sent);
            if (!sent) {
              refusEnvoi = refusEnvoi || "host-declined";
              // ⚠️ L'HÔTE DIT POURQUOI, ET ON LE JETAIT. Un hôte (ADV, 13/09) répond délibérément
              // `{ sent: false, motif }` à chaque refus — huit motifs distincts — précisément pour que
              // « refusé » ne se confonde pas avec « en panne ». On ne lisait que `sent` : la
              // désambiguïsation que le contrat disait manquante, au moins un hôte l'envoyait déjà.
              // Bornée et recopiée telle quelle : c'est un mot de l'hôte à son propre appelant.
              motifHote = motifDeclare(r);
            }
          } catch { /* best-effort : le lien existe quand même */ }
        }
        // ⚠️ `sent: false` MENTAIT QUAND LA VÉRITÉ ÉTAIT « JE NE SAIS PAS », ET C'EST CE MENSONGE QUI
        // DUPLIQUE LES COURRIERS.
        //
        // Trois issues se ressemblaient dans un seul booléen : l'hôte a refusé, nous avons refusé,
        // ou l'appel a échoué SANS que nous sachions ce que l'hôte a fait. Le dernier cas est le
        // seul dangereux : si l'hôte a réellement envoyé puis répondu trop tard, un client qui lit
        // « false » réessaie — et crée un SECOND lien enfant en envoyant un SECOND courrier.
        // Relevé par un audit externe le 12/09.
        //
        // ⚠️ C'EST LA DOCTRINE DE `bot-tts` RETOURNÉE. Là-bas, « je n'ai pas pu vérifier » doit se
        // lire NON, parce que le doute empêche une dépense. Ici, le doute lu comme « non » PROVOQUE
        // la dépense, parce que quelqu'un réessaie. La règle constante n'est pas « dans le doute,
        // non » : c'est « dans le doute, DIS-LE » — et laisse l'appelant choisir, en sachant.
        //
        // `sent` reste, inchangé, pour les intégrations qui le lisent déjà. `delivery` porte les
        // trois états. L'IDEMPOTENCE VRAIE — une clé qui ferait retomber un réessai sur le MÊME
        // lien enfant — demande une colonne, donc une migration : elle n'est pas ici, et
        // `docs/HOST-CONTRACT.md` dit ce que l'appelant doit faire en attendant.
        const delivery = out.idempotent ? "idempotent"
          : !body.send ? "not-requested"
            : sent ? "sent"
              : refusEnvoi ? "refused"
                : "unknown";
        // Le refus se DIT : « rien n'est parti » et « l'envoi n'était pas permis » ne se
        // ressemblent pas, et une interface qui les confond propose un bouton qui ne marchera
        // jamais.
        return j(200, { ok: true, slug: out.slug, sent, delivery, ...(refusEnvoi ? { sendRefused: refusEnvoi } : {}), ...(motifHote ? { hostReason: motifHote } : {}) });
      }
      // ⚠️ CE REPLI NE COUVRE QUE LES ÉVÉNEMENTS ANALYTIQUES (P2 huitième audit). Une action POST
      // qu'aucune famille n'a reconnue tombait ici et repartait `{"ok":true}` — une faute de
      // frappe (`present-pgae`) passait pour un succès, parfois même journalisée. Un `action`
      // présent mais inconnu est donc REFUSÉ ; sans action, il faut un `event` autorisé. Jamais un
      // événement absent ou invalide transformé en ouverture.
      const EVENEMENTS = new Set(["open", "page", "heartbeat", "session"]);
      if (typeof body.action === "string" && body.action.trim()) {
        repondreJson(res, 400, { ok: false, error: "unknown-action" });
        return true;
      }
      if (!EVENEMENTS.has(body.event)) {
        repondreJson(res, 400, { ok: false, error: "bad-event" });
        return true;
      }
      const ua0 = req.headers["user-agent"];
      const ip0 = adresseAppelant(req);
      // ⚠️ CONSULTATION INTERNE : L'IDENTITÉ EST AFFIRMÉE PAR LE NAVIGATEUR, PAS PROUVÉE.
      //
      // La population interne est celle que le produit promet de ne jamais mélanger aux prospects.
      // Or cette route acceptait n'importe quel e-mail, n'importe quel document, sans jeton ni
      // limite : on pouvait fabriquer « tel collègue a lu ce document trois heures ».
      //
      // Le suivi part par `sendBeacon`, qui ne sait pas porter d'en-tête — exiger un JWT casserait
      // le seul transport qui survive à la fermeture d'un onglet, c'est-à-dire le moment où la
      // mesure compte le plus. La preuve doit donc voyager dans le CORPS, et venir de l'hôte :
      // lui seul sait qui est son membre.
      //
      // `PLAYER_INTERNAL_STRICT` laisse chaque hôte fermer la porte à son rythme :
      //   • absent  → on accepte, borné et limité, et on le SIGNALE une fois de temps en temps ;
      //   • posé    → sans jeton valide, rien n'est écrit.
      // Une fermeture par défaut casserait les instances en service, dont la nôtre. Une porte
      // qu'on laisse ouverte sans le dire est un défaut ; une porte qu'on laisse ouverte en le
      // disant, avec le verrou fourni, est une transition.
      if (body.internal && body.event === "session") {
        const ipInt = ip0 || "anon";
        // ⚠️ LE QUOTA SE DÉDUIT DE LA CADENCE, IL NE S'ÉCRIT PLUS À LA MAIN.
        //
        // Il valait 120/h alors que le navigateur émet 300/h POUR UN SEUL LECTEUR : la limite ne
        // tenait pas 0,4 lecteur, et refusait tout après 24 minutes de lecture continue. La clé
        // étant l'adresse, une équipe derrière une sortie unique — le cas ordinaire d'une
        // entreprise — se partageait ce que même une personne dépasse.
        //
        // ⚠️ La garde était juste dans sa forme et fausse dans son chiffre : c'est pour ça que
        // personne ne l'a relue. On relit ce qui a l'air douteux, pas ce qui a l'air raisonnable.
        //
        // Détail et arithmétique : src/cadence.ts. Trouvé par le second hôte.
        if (!(await PLAYER.limits.allow(`intsess:${ipInt}`, SESSION_QUOTA_PER_HOUR, 3600))) {
          // ⚠️ UN REFUS MUET EST UNE TABLE VIDE SANS CAUSE NOMMÉE. Le 429 n'apparaît que dans la
          // console du lecteur ; l'exploitant, lui, voyait sa mesure ne pas monter et n'avait rien
          // à quoi le rattacher. C'est la règle des gardes muettes appliquée au quota lui-même —
          // et le signalement passe AVANT le `return`, sans quoi il ne s'exécuterait jamais.
          try {
            if (await PLAYER.limits.allow("intsess:quota-avert", 1, 3600)) {
              capturerSansBloquer(PLAYER.errors, new Error(`session interne refusée : quota horaire atteint (${SESSION_QUOTA_PER_HOUR}/h par adresse) — la mesure s'arrête tant qu'il l'est`), { route: "internal-session" });
            }
          } catch { /* un journal ne doit jamais empêcher une lecture */ }
          repondreJson(res, 429, { ok: false, error: "rate" });
          return;
        }
        const jeton = typeof PLAYER.identity.verifyInternalToken === "function"
          ? PLAYER.identity.verifyInternalToken(String(body.it || ""))
          : null;
        const strict = !!(PLAYER.config && PLAYER.config.internalStrict);
        if (strict && !jeton) {
          repondreJson(res, 403, { ok: false, error: "internal-token" });
          return;
        }
        if (!strict && !jeton) {
          // Une fois par heure et par instance : assez pour être vu dans les journaux, pas assez
          // pour les noyer — un avertissement répété à chaque battement ne se lit plus.
          if (await PLAYER.limits.allow("intsess:avert", 1, 3600)) {
            try { capturerSansBloquer(PLAYER.errors, new Error("session interne écrite sans jeton : l'identité vient du navigateur. Poser PLAYER_INTERNAL_STRICT=1 une fois l'hôte à jour"), { route: "internal-session" }); } catch { /* ignore */ }
          }
        }
        // Le jeton fait foi quand il est là : c'est l'hôte qui se porte garant, pas l'appelant.
        try {
          await upsertInternalSession({
            sessionId: body.sessionId,
            docId: jeton ? jeton.docId : body.docId,
            userEmail: jeton ? jeton.email : body.email,
            userName: jeton ? (jeton.name || body.name) : body.name,
            numPages: body.numPages, maxPage: body.maxPage, totalSeconds: body.totalSeconds, pagesTime: body.pagesTime,
            modeAffichage: body.modeAffichage,
          }, { ip: ip0, ua: ua0 });
        } catch (e) {
          // ⚠️ CE `catch` A COÛTÉ UNE JOURNÉE À UN HÔTE, ET IL ÉTAIT À TROIS LIGNES DU COMMENTAIRE
          // QUI DIT DE NE PAS FAIRE ÇA.
          //
          // La ligne écrite portait `ua` et `ip` ; la table des sessions internes ne les a pas.
          // PostgREST refusait, ce `catch` avalait le refus, et la route répondait `{"ok":true}`.
          // Ni le second hôte ni nous n'avions une seule ligne mesurée — notre table de production
          // en comptait ZÉRO — et rien, nulle part, ne le disait.
          //
          // « best-effort » est une intention juste : une mesure ne doit jamais empêcher de lire un
          // document. Mais best-effort ne veut pas dire MUET. Ce qu'on rattrape ici, c'est le droit
          // de continuer — pas le droit de ne rien dire.
          //
          // ⚠️ La leçon dépasse ce bloc : une règle écrite dans un commentaire ne protège pas le
          // code qui la suit. C'est pourquoi elle est aussi devenue un test —
          // server/__tests__/ecritureMuette.test.js refuse tout `catch` vide autour d'une écriture
          // de mesure.
          try {
            if (await PLAYER.limits.allow("intsess:echec", 1, 3600)) {
              capturerSansBloquer(PLAYER.errors, new Error(`écriture de session interne refusée : ${e && e.message ? e.message : "cause inconnue"} — la mesure ne s'enregistre pas`), { route: "internal-session" });
            }
          } catch { /* un journal ne doit jamais empêcher une lecture */ }
        }
        repondreJson(res, 200, { ok: true });
        return;
      }
      // ⚠️ PLAFOND ANTI-INONDATION PAR IP, EN DEUX SEAUX, ET VÉRIFIÉ AVANT DE LIRE LE LIEN (P1
      // performance + P1b audit 5.6). Deux corrections à l'origine SESSION_QUOTA-pour-tout :
      //   • DEUX SEAUX. La session est un `upsert` riche → `sess:`, quota dérivé des écritures de
      //     session. open/page/heartbeat sont un `logView` bien meilleur marché → `view:`, leur
      //     propre quota. Les garder ensemble faisait vider le quota des sessions par les open/page :
      //     25 lecteurs derrière une IP le dépassaient avant même d'avoir écrit une session.
      //   • QUOTA AVANT LA LECTURE DU LIEN. `getShareBySlug` est une lecture base ; la placer avant
      //     le quota faisait payer une lecture à CHAQUE requête, y compris hors quota — exactement ce
      //     qu'un plafond anti-inondation doit éviter. On tranche d'abord, on lit ensuite.
      // Dépassé : on n'écrit pas, on ne lit pas le lien — mais on répond 200 (une mesure ne casse pas
      // une lecture). La lecture de TEST reste exemptée d'ÉCRITURE, pas de quota (rare, interne).
      const ipTrack = ip0 || "anon";
      const estSession = body.event === "session";
      const cleQuota = estSession ? `sess:${ipTrack}` : `view:${ipTrack}`;
      const quotaTrack = estSession ? SESSION_QUOTA_PER_HOUR : VIEW_QUOTA_PER_HOUR;
      if (!(await PLAYER.limits.allow(cleQuota, quotaTrack, 3600))) {
        // ⚠️ UN REFUS MUET EST UNE TABLE QUI NE MONTE PAS SANS CAUSE NOMMÉE. Une fois par heure et
        // par classe, on NOMME l'abandon (`abandon: true`) — c'est le signal d'abandon de télémétrie
        // que l'exploitant peut relier à un quota, plutôt qu'une mesure qui stagne sans explication.
        try {
          const avert = estSession ? "sess:quota-avert" : "view:quota-avert";
          if (await PLAYER.limits.allow(avert, 1, 3600)) capturerSansBloquer(PLAYER.errors, new Error(`télémétrie externe abandonnée (${body.event}) : quota horaire atteint (${quotaTrack}/h par adresse)`), { route: "track", abandon: true });
        } catch { /* jamais bloquant */ }
        repondreJson(res, 200, { ok: true });
        return;
      }
      const share = await getShareBySlug(body.slug || slug, req);
      if (share && !share.is_test) { // répétition générale : la lecture de test ne compte pas dans les stats
        try {
          // 'session' = résumé riche (temps par page, appareil) → upsert ; open/page/heartbeat → journal léger (funnel/overview).
          if (estSession) await upsertSession(share, { sessionId: body.sessionId, numPages: body.numPages, maxPage: body.maxPage, totalSeconds: body.totalSeconds, pagesTime: body.pagesTime, modeAffichage: body.modeAffichage }, { ip: ip0, ua: ua0 });
          else await logView(share, { event: body.event, page: body.page, maxPage: body.maxPage, seconds: body.seconds, sessionId: body.sessionId, ua: ua0 });
        } catch (e) {
          // ⚠️ LE MÊME `catch` MUET, SUR LE CHEMIN EXTERNE. Trouvé par la garde écrite pour
          // l'interne : une fois la règle devenue un test, elle a désigné son jumeau.
          //
          // Celui-ci n'a rien cassé jusqu'ici — la table des sessions externes a bien les colonnes
          // qu'on lui envoie. Mais il aurait avalé le prochain écart de la même façon, et personne
          // n'aurait rien vu : c'est ce qui rend la classe dangereuse, pas l'instance.
          try {
            if (await PLAYER.limits.allow("sess:echec", 1, 3600)) {
              capturerSansBloquer(PLAYER.errors, new Error(`écriture de mesure refusée : ${e && e.message ? e.message : "cause inconnue"} — la lecture n'est pas comptée`), { route: "track" });
            }
          } catch { /* un journal ne doit jamais empêcher une lecture */ }
        }
      }
      repondreJson(res, 200, { ok: true });
      return;
  // ⚠️ PAS de `return false` ici : le bloc ci-dessus est le repli ANALYTIQUE (open/page/heartbeat/
  // session). Une action inconnue N'Y ARRIVE PLUS — elle est refusée en 400 unknown-action au
  // début de ce repli (neuvième audit : le commentaire disait encore « finit ok:true », c'était
  // faux depuis le huitième). Cette famille répond donc toujours pour un événement valide, et doit
  // rester la DERNIÈRE du dispatch (handler le dit aussi).
}

module.exports = { init, traiter };
