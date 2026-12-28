// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright © 2026 3D Discovery
// EXTRAIT DE handler.js (refactor lot 2, 19/08/2026) — texte déplacé À L'IDENTIQUE. Reste à
// PLAT dans server/ (les gardes de forge ciblent server/*.js).
const { esc, jsonPourScript } = require("./texte");
const { PDFJS, PDFJS_WORKER, PDFJS_WASM, TIERS, balise } = require("./tiers");
const { LIVE_CSS, LIVE_BAR, LIVE_PANEL, LIVE_JS } = require("./gabarit-live");
const { MAP_CSS, MAP_MARKUP, MAP_JS } = require("./gabarit-carte");
const { BOT_CSS, ICONS, botMarkup, voixProposable } = require("./gabarit-agent");
const { legalFooter, LEGAL_CSS } = require("./gabarit-legal");
const { barreLecture, actionsDeLecture, contactDuLien, mailtoContact, sommaireHtml, LECTURE_CSS } = require("./gabarit-lecture");
const { cleSessionHote, CLE_SESSION_PLAYER, CLE_INVITE } = require("./session-cles");

// Le cœur navigateur (bundle committé) et les GREFFONS de l'hôte — résolus depuis le contexte,
// exactement comme handler.init le faisait : chaque usage reste gardé, le player continue sans eux.
const { PLAYER_BROWSER_JS } = require("./browser.generated.js");
let PLAYER = null, docbot = null, brandIntroRuntime = null, botBrowser = null;
const init = (ctx) => {
  PLAYER = ctx;
  docbot = ctx.plugins.bot;
  brandIntroRuntime = ctx.plugins.brandIntro && ctx.plugins.brandIntro.brandIntroRuntime;
  botBrowser = ctx.plugins.botBrowser;
};

/**
 * ⚠️ LE VISITEUR EST VENU SOUS UNE MARQUE ; C'EST CELLE-LÀ QU'IL DOIT LIRE.
 *
 * Le titre ajoutait le nom de l'INSTANCE — celui de la société qui exploite l'outil. Vrai tant
 * qu'une instance ne sert qu'un public ; faux dès qu'elle en sert deux, et le visiteur d'une
 * marque cliente voit alors le nom d'une société qui ne le concerne pas.
 *
 * Aucune configuration nouvelle : la marque du lien est DÉJÀ résolue (`brandForShare`, la même
 * qui habille le loader) et posée sur `share.brand_name` avant qu'on arrive ici. Le titre ne la
 * consultait simplement pas.
 *
 * Le « propulsé par » reste celui de l'instance, lui, et c'est délibéré : dire qui opère l'outil
 * est une information honnête, pas une trahison de marque.
 */
function titreOnglet(share) {
  const base = share.doc_title || share.file_name || "Document";
  const marque = String((share && share.brand_name) || "").trim();
  return marque ? `${base} — ${marque}` : PLAYER.branding.title(base);
}

function viewerHtml(share, nonce, logoUrl, pitch) {
  const title = esc(share.doc_title || share.file_name || "Document");
  // Aperçu interne : slug vide (= pas de tracking, pas de bouton de re-partage) + stream depuis le bucket public.
  const preview = !!share.preview;
  // Assistant IA : greffon PRÉSENT côté serveur ET activé sur ce lien. Sans le greffon, la colonne
  // `bot_enabled` restait vraie en base → on injectait le style, le balisage et 116 Ko de script
  // d'un assistant qui n'aurait jamais répondu.
  const botOn = !preview && !!share.bot_enabled && !!docbot && !!botBrowser;
  // INTÉGRÉ (?embed=1) : la visionneuse est en surimpression dans une page hôte de MÊME
  // ORIGINE (le plan d'un lot dans une expérience 3D). L'hôte n'a alors plus besoin de sa
  // propre barre de titre : celle-ci porte la croix, et la sortie remonte en postMessage.
  // ⚠️ DEUX QUESTIONS DIFFÉRENTES, QU'UNE SEULE VARIABLE CONFONDAIT.
  //
  // `embed` décide de l'HABILLAGE : la visionneuse porte sa propre croix, et l'hôte retire sa
  // barre de titre. L'aperçu a déjà la sienne (`closeBtn`, à droite) — lever la condition
  // afficherait donc DEUX croix. Le `!preview` n'était pas arbitraire.
  //
  // `embedded` répond à l'autre question : cette page est-elle SERVIE dans un cadre ? C'est elle
  // qui commande la poignée de main. Le serveur le sait déjà — il en tire les `frame-ancestors`
  // de la réponse — mais le navigateur ne l'apprenait qu'en aperçu de lien tracé.
  //
  // ⚠️ Conséquence signalée par le second hôte, et c'est exactement la panne que le contrat
  // décrit : `embed-ready` n'était jamais émis en aperçu, donc l'hôte recevait un SILENCE. Or le
  // silence couvre deux cas opposés — instance absente, ou player vivant. Leur guetteur de
  // démarrage a conclu « injoignable » et remplacé un player qui fonctionnait par la visionneuse
  // du navigateur, six secondes après l'ouverture, sous les yeux du lecteur. Et l'aperçu est
  // précisément le mode qu'un hôte utilise pour SES documents.
  //
  // La page était pourtant encadrable et parlait déjà (`share`, `close` en postMessage) : il ne
  // lui manquait que de dire qu'elle était là.
  const embed = !preview && !!share.embed;
  const embedded = !!share.embed;
  const fileUrl = preview ? share.stream_url : `/api/doc?slug=${encodeURIComponent(share.slug)}&file=1`;
  // Logo de MARQUE du loader : celui du promoteur (brand_logo, ex. MJ
  // Développement) s'il est renseigné, avec la mention de l'éditeur dessous (si configurée)
  // dessous ; SINON l'intro animée de la marque (api/_brand-intro.js), qui
  // remplace l'ancien wordmark statique (et son grand vide sans logo).
  const brandLogo = esc(share.brand_logo || "");
  const brandDark = !!share.brand_dark; // fond sombre du loader (logo clair/blanc)
  // Texte de remplacement de l'image : ce que le lecteur voit si le logo ne charge pas. C'est
  // TOUT l'intérêt de `name` — un logo cassé laisse sinon un vide à la place d'une marque.
  const brandName = esc(share.brand_name || "");
  // En aperçu interne, on embarque de quoi démarrer une présentation live (URL Storage brute + métadonnées).
  // `fileName` : c'est LUI qui dit la nature du document côté page. L'URL publique est
  // `/api/doc?slug=…&file=1`, sans extension — sans ce champ, une image partait dans pdf.js.
  // LE GABARIT « LECTURE » (#595) : seulement s'il est demandé, et jamais avec l'assistant, dont la
  // feuille (gabarit-agent) pose sa propre barre, ses flèches et son mode une page.
  const lecture = share.lecture && !botOn ? share.lecture : null;
  const mesure = !preview && !!share.slug;
  const piedLegal = legalFooter({ tracked: mesure, sansExpediteur: !share.recipient_email && !share.created_by });
  // « Contacter » (#608) : l'expéditeur d'un lien tracé ouvert seul — jamais sur un re-partage, en aperçu ni dans un cadre.
  const adresseContact = lecture ? contactDuLien(share, { preview, embedded }) : null;
  const contactHref = adresseContact ? mailtoContact(adresseContact, share.doc_title || share.file_name || "") : null;
  // ⚠️ LA MESURE N'ATTEND QUE DANS UN CADRE, SUR UN LIEN TRACÉ. Une page ouverte seule avec `prepare=1` ne recevrait
  // jamais `show` : elle ne compterait rien, sans que personne le sache. Hors cadre, le paramètre ne fait rien.
  const preparer = !!(lecture && lecture.prepare && embedded && mesure);
  // La version d'affichage passe par la même porte que le fichier (même lien, même contrôle) : seule l'adresse change.
  const affichage = lecture && lecture.variant === "display" && !preview ? `${fileUrl}&variant=display` : "";
  const sansIntro = !!(lecture && !lecture.intro);
  const classes = lecture ? ["g-lecture", lecture.theme === "dark" ? "g-sombre" : "", lecture.arrows === "host" ? "g-fleches-hote" : "", sansIntro ? "g-sans-intro" : ""].filter(Boolean).join(" ") : "";
  const cfg = jsonPourScript({ preparer, affichage, lecture: !!lecture, fsHote: !!(lecture && lecture.fullscreen === "host" && embed), actions: lecture ? actionsDeLecture(lecture, { preview, allowDownload: share.allow_download !== false, contact: contactHref }) : [], subtitle: lecture ? lecture.subtitle : "", page: Math.max(1, Math.trunc(Number(share.page_depart) || 1)), fit: String(share.fit || ""), brand: PLAYER.branding.name, slug: preview ? "" : share.slug, fileUrl, fileName: share.file_name || "", pdfjs: PDFJS, pdfjsWorker: PDFJS_WORKER, pdfjsWasm: PDFJS_WASM, title, preview, embed, embedded, bot: botOn, botGuided: !preview && !!share.bot_enabled && share.bot_guided !== false, botAv: (!preview && share.bot_enabled && share.bot_avatar) || "", botName: (!preview && share.bot_enabled && share.bot_name) || "", botGreet: (!preview && share.bot_enabled && share.bot_greeting) || "", botGreetDoc: (!preview && share.bot_enabled && share.bot_greeting_doc) || "", dl: share.allow_download !== false, autoPresent: !!share.auto_present, botAnim: share.bot_page_anim !== false, botVoice: !preview && !!share.bot_enabled && voixProposable(), vIcOn: ICONS.sound, vIcOff: ICONS.mute, kStyle: (!preview && share.bot_enabled && share.bot_karaoke) || "classic", vLayout: (!preview && share.bot_enabled && share.video_layout) || "", vClips: !preview && !!share.bot_vclips, botVAv: (!preview && share.bot_enabled && share.bot_vphoto) || "", resumeSlug: preview ? (share.resume_slug || "") : "", supaUrl: preview ? (share.supa_url || "") : "", supaKey: preview ? (share.supa_key || "") : "", internal: preview && share.internal_email ? { email: share.internal_email, name: share.presenter_name || "", docId: share.doc_id || "", it: share.internal_token || "" } : null, present: preview ? { url: share.raw_url || "", name: share.file_name || "", title: share.doc_title || "", docId: share.doc_id || "", by: share.presenter_name || "", email: share.internal_email || "", av: share.presenter_avatar || "" } : null });
  return `<!doctype html><html lang=fr><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1,maximum-scale=3,viewport-fit=cover,interactive-widget=resizes-content">
<meta name=robots content="noindex,nofollow">
<link rel=icon href="data:,">
<title>${esc(titreOnglet(share))}</title>
<style>
  :root{--bg:#33312e;--bar:#26241f}
  *{box-sizing:border-box}
  html,body{margin:0;height:100%}
  body{background:var(--bg);font:14px/1.5 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#eee;display:flex;flex-direction:column}
  .bar{display:flex;align-items:center;gap:12px;padding:10px 16px;background:var(--bar);border-bottom:1px solid #0003;flex:none}
  /* Header façon PLAYER VIDÉO : il FLOTTE en verre dépoli PAR-DESSUS le document (qui occupe l'écran
     jusqu'en haut) et s'escamote en 1,5 s — aucun espace réservé pour un élément visible 5 % du temps. */
  body.deskcap .bar,body.deskaudio .bar{position:fixed;top:0;left:0;right:0;z-index:34;transition:transform .32s,opacity .32s;background:rgba(20,18,14,.52);backdrop-filter:blur(14px) saturate(1.1);-webkit-backdrop-filter:blur(14px) saturate(1.1);border-bottom-color:#ffffff14}
  body.light.deskcap .bar,body.light.deskaudio .bar{background:rgba(247,245,241,.6);border-bottom-color:#00000012}
  body.barhide .bar{transform:translateY(-100%);opacity:0;pointer-events:none}
  body.deskcap.onepage #pages,body.deskaudio.onepage #pages{padding-top:12px} /* le doc monte jusqu'en haut — le header passe DESSUS */
  body.deskpresent #fs{display:none} /* plein écran BLOQUÉ pendant la présentation guidée (le fit est piloté) */
  /* Ligne de PROGRESSION (2px, tout en haut, au-dessus du header) : le repère silencieux des players
     vidéo — le prospect sait où il en est sans chercher « Page x/y » dans un header escamoté. */
  .pgline{display:none;position:fixed;top:0;left:0;right:0;height:2px;z-index:36;background:rgba(255,255,255,.16)}
  body.deskpresent .pgline{display:block}
  .pgline i{display:block;height:100%;width:0;background:#fff;opacity:.85;transition:width .5s ease}
  body.light .pgline{background:rgba(0,0,0,.14)}
  body.light .pgline i{background:#15130f;opacity:.8}
  @media(max-width:820px){.pgline{display:none !important} body.botplayer .pgline{display:block !important;z-index:44}}
  /* viewport-fit=cover : la barre ne passe pas sous l'encoche / la barre d'état (env()=0 ailleurs). */
  .bar{padding-top:calc(10px + env(safe-area-inset-top));padding-left:max(16px,env(safe-area-inset-left));padding-right:max(16px,env(safe-area-inset-right))}
  .bar b{font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .testchip{flex:none;font-size:11px;font-weight:800;letter-spacing:.03em;color:#15130f;background:#ffd66b;border-radius:999px;padding:3px 10px;white-space:nowrap}
  .bar .sp{flex:1}
  .pg{font-size:12.5px;color:#bbb;white-space:nowrap;font:inherit;font-size:12.5px;background:transparent;border:0;border-radius:6px;padding:3px 6px;cursor:pointer}
  .pg:hover{background:#fff2;color:#fff}
  .pg:focus-visible{outline:2px solid #fff;outline-offset:1px}
  /* ALLER À UNE PAGE (#593) : « Page 1 / 21 » se lisait sans se cliquer — pour la page 14 d'une notice,
     il fallait faire défiler. Le champ prend la place du bouton le temps de la saisie. */
  .pgin{width:4.6em;font:inherit;font-size:12.5px;color:#fff;background:#0006;border:1px solid #fff6;border-radius:6px;padding:3px 6px}
  /* FLÈCHES DE LECTURE (#593) — distinctes de celles de l'assistant (op-arrow, dans sa feuille), qui ne
     sont rendues que greffon allumé. Elles n'apparaissent qu'en « page entière » et sur plusieurs pages :
     en largeur, une page ne tient pas à l'écran et la flèche sauterait la moitié qu'on n'a pas lue. */
  .navp{display:none;position:absolute;top:50%;transform:translateY(-50%);z-index:6;width:42px;height:42px;border-radius:50%;border:0;background:#141414b3;color:#fff;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 10px #0004}
  .navp svg{width:20px;height:20px}
  .navp:hover{background:#141414e6}
  .navp:focus-visible{outline:2px solid #fff;outline-offset:2px}
  .navp:disabled{opacity:.35;cursor:default}
  .navp-prev{left:max(10px,env(safe-area-inset-left,0px))}
  .navp-next{right:max(10px,env(safe-area-inset-right,0px))}
  body.fit-page.multi:not(.onepage) .navp{display:flex}
  .zoom{display:flex;align-items:center;gap:6px}
  .zoom button{width:27px;height:27px;border:1px solid #fff3;background:transparent;color:#fff;border-radius:7px;cursor:pointer;font-size:16px;line-height:0}
  .zoom button:hover{background:#fff2}
  .zoom span{font-size:12px;color:#bbb;min-width:40px;text-align:center}
  .dl{color:#fff;text-decoration:none;font:inherit;font-size:12.5px;border:1px solid #fff3;border-radius:8px;padding:6px 11px;background:transparent;cursor:pointer}
  .dl:hover{background:#fff2}
  .dl.primary{background:#fff;color:#1a1a1a;border-color:#fff;font-weight:600}
  .dl.primary:hover{filter:brightness(.93)}
  .ic{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border:1px solid #fff3;background:transparent;color:#fff;border-radius:8px;cursor:pointer;padding:0;font-size:15px;line-height:0}
  .ic:hover{background:#fff2}
  .ic svg{width:16px;height:16px;display:block}
  /* Croix du mode INTÉGRÉ : elle OUVRE la barre, à gauche du titre — la place où l'œil
     cherche une sortie. Sans bordure : c'est une sortie, pas une action de plus. Elle
     reste visible sous 520px, où le titre s'efface (.bar>b{display:none}). */
  .barx{border-color:transparent;margin-right:-4px;flex:none}
  .scroll{flex:1;overflow:auto;position:relative;touch-action:pan-x pan-y} /* ⚠️ pan-x pan-y, PAS auto : le navigateur garde le défilement et NOUS rendons le pincement. Sans cette ligne le geste à deux doigts est happé par le zoom de page avant qu'aucun événement de pointeur ne nous parvienne. Le zoom navigateur reste disponible SUR LE RESTE de l'interface — le retirer partout serait une régression d'accessibilité pour qui grossit le chrome, pas le document. */
  #pages{display:flex;flex-direction:column;align-items:center;gap:16px;width:max-content;min-width:100%;margin:0 auto;padding:22px 14px}
  .page{position:relative;background:#fff;box-shadow:0 6px 22px #0006;border-radius:3px}
  .pspace{flex:0 0 auto;width:1px;visibility:hidden} /* porte la hauteur des pages ou vignettes NON materialisees */
  /* Le navigateur plafonne la hauteur de défilement (Chrome : 33 554 432 px) : au-delà, des pages existent et ne se
     joignent pas. L'avis le DIT, fixé au bas du cadre, et disparaît dès que le zoom rend tout le document atteignable. */
  /* Mode « une seule page » — la STRUCTURE vit ici, dans la visionneuse de base : enterOnePage() est offert à
     tout greffon (PlayerBot), pas seulement à l'assistant dont la feuille (gabarit-agent) porte les animations.
     Sans ces règles, une page hors assistant en mode une page empilait courante et voisines, et la courante
     se retrouvait sous le cadre (mesuré dans Chrome le 13/09). Un espaceur de pages absentes est caché aussi. */
  body.onepage .scroll{overflow:hidden}
  body.onepage #pages{height:100%;display:flex;align-items:center;justify-content:center;padding:0}
  body.onepage #pages .page{display:none;margin:0}
  body.onepage #pages .page.cur{display:block}
  body.onepage #pages .pspace{display:none}
  .plafond{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:min(92vw,560px);background:#111d;color:#fff;border:1px solid #fff3;border-radius:8px;padding:8px 12px;font-size:13px;line-height:1.4;text-align:center;z-index:40;box-shadow:0 6px 22px #0006}
  .page canvas{display:block;border-radius:3px}
  .page .garde{position:absolute;inset:0;width:100%!important;height:100%!important} /* l'ancien dessin, étiré, le temps du nouveau (zoom) */
  /* Couche texte pdf.js : invisible, superposée au canvas → sélection du texte possible (requiert --scale-factor). */
  /* ⚠️ LA COUCHE TEXTE DE PDF.JS 6 SE DIMENSIONNE PAR VARIABLES CSS, et cette feuille datait de pdf.js 3 : les span
     restaient a 14 px dans la police par defaut, sous une page dessinee a 33 px — la selection tombait a cote, et la
     recherche (#612) surlignait « CHA » sous « CHAUFFAGE ». Regles reprises de pdf_viewer.css (6.3), a plat. */
  .textLayer{position:absolute;inset:0;overflow:hidden;line-height:1;opacity:1;z-index:2;forced-color-adjust:none;text-align:initial;letter-spacing:normal;word-spacing:normal;-webkit-text-size-adjust:none;text-size-adjust:none;transform-origin:0 0;--min-font-size:1;--text-scale-factor:calc(var(--total-scale-factor) * var(--min-font-size));--min-font-size-inv:calc(1 / var(--min-font-size));--scale-round-x:1px;--scale-round-y:1px}
  .textLayer span,.textLayer br{color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0 0}
  .textLayer>:not(.markedContent),.textLayer .markedContent span:not(.markedContent){--font-height:0;font-size:calc(var(--text-scale-factor) * var(--font-height));--scale-x:1;--rotate:0deg;transform:rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv))}
  .textLayer .markedContent{display:contents}
  .textLayer ::selection{background:rgba(60,120,255,.4)}
  /* ⚠️ L ATTENTE D UNE PAGE NE RESSEMBLE PAS A UNE PAGE (retour d un hote, 19/12/2026). Le gabarit portait « Page 7 »
     en gris sur blanc : au telephone, on le lisait comme une page VIDE du document, avec son numero. Plus de texte —
     le nom passe aux lecteurs d ecran par aria-label — un fond de la teinte du document, et une lueur qui dit que
     ca arrive. La lueur se retire pour qui a demande moins de mouvement. */
  .ph{overflow:hidden;background:var(--attente,#e9ebef)}
  .ph::after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.3) 50%,transparent 65%);transform:translateX(-100%);animation:phLueur 1.8s ease-in-out infinite}
  @keyframes phLueur{to{transform:translateX(100%)}}
  @media (prefers-reduced-motion: reduce){.ph::after{animation:none;display:none}}
${LEGAL_CSS}
  ${lecture ? LECTURE_CSS + "\n  #pages{padding:8px}\n  body.seule:not(.onepage) #pages{min-height:100%;box-sizing:border-box;justify-content:center}" : ""}
  /* Loader (moderne) : couvre la zone, logo + barre de progression réelle, puis fondu. */
  #load{position:absolute;inset:0;background:#fff;display:flex;align-items:center;justify-content:center;z-index:6;transition:opacity .4s ease}
  #load.hide{opacity:0;pointer-events:none}
  .lbox{display:flex;flex-direction:column;align-items:center;gap:20px}
  .lbox img{height:40px;animation:lpulse 1.6s ease-in-out infinite}
  .lbox img.lbrand{height:56px;max-width:220px;object-fit:contain;margin-bottom:-12px}
  .lpowered{font-size:10.5px;color:#a8a29a;letter-spacing:.06em;text-transform:uppercase;font-weight:600}
  #load.ldark{background:#15130f}
  #load.ldark .lpowered{color:#8a857c}
  #load.ldark .lpct{color:#9c968c}
  #load.ldark .lbar{background:#2a2620}
  .lword{font-weight:800;font-size:23px;color:#15130f;letter-spacing:-.02em;animation:lpulse 1.6s ease-in-out infinite}
  /* Intro animée de la marque (sans logo promoteur) : elle occupe tout le cadre — le vol a
     toute la largeur, la marque atterrit au centre — et la barre passe en bas. Le wordmark
     statique reste dedans comme repli (JS indisponible) ; createBrandIntro le remplace. */
  .lintro{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
  #load.has-intro .lbox{position:absolute;left:0;right:0;bottom:13%;gap:12px}
  #load.ldark .lword{color:#fff}
  @keyframes lpulse{0%,100%{opacity:.5}50%{opacity:1}}
  .lbar{position:relative;width:200px;height:4px;background:#ececec;border-radius:999px;overflow:hidden}
  .lbar i{position:absolute;left:0;top:0;height:100%;width:10%;background:linear-gradient(90deg,#15130f,#6b6457);border-radius:999px;transition:width .25s ease}
  /* balayage « tech » tant qu'on ne connaît pas encore le total */
  .lbar.idle i{width:36%;animation:lsweep 1.1s ease-in-out infinite}
  @keyframes lsweep{0%{left:-36%}100%{left:100%}}
  .lpct{font-size:11px;color:#6e695f;letter-spacing:.04em;text-transform:uppercase;font-weight:600}
  .lerr{color:#c0392b;font-size:13px}
  /* UN DOCUMENT QUI NE CHARGE PAS (28/11/2026) : la barre de zoom restait active au-dessus d'une phrase rouge — des
     boutons qui n'avaient rien à zoomer. L'échec (body[data-echec], posé par loadError) retire ce qui agit sur le
     document ; « Réessayer » le rend en relançant le chargement. */
  body[data-echec] .zoom,body[data-echec] #rotL,body[data-echec] #rotR,body[data-echec] #vignBtn,body[data-echec] #fitBtn,body[data-echec] #pillPrev,body[data-echec] #pillNext,body[data-echec] #navPrev,body[data-echec] #navNext{display:none!important}
  .lretry{margin-top:-6px;padding:7px 16px;border:1px solid #15130f33;border-radius:999px;background:transparent;color:#15130f;font:600 12.5px/1 inherit;cursor:pointer}
  .lretry:hover{background:#15130f0d}
  #load.ldark .lretry{border-color:#ffffff40;color:#fff}
  #load.ldark .lretry:hover{background:#ffffff14}
  /* Filigrane discret (libère la barre du bas) — masqué sur mobile (chevauche le FAB/teaser, sans valeur). */
  .brand{position:fixed;right:13px;bottom:10px;font-size:10px;color:#fff;opacity:.42;pointer-events:none;letter-spacing:.02em;z-index:3}
  @media (max-width:820px){ .brand{display:none} }
  /* Popover de partage (forward) */
  .pop{position:fixed;top:52px;right:14px;width:308px;background:#fff;color:#1c1c1c;border-radius:14px;box-shadow:0 18px 54px rgba(0,0,0,.4);padding:15px;z-index:20;display:none}
  .pop.open{display:block}
  .pop h4{margin:0 0 3px;font-size:14px}
  .pop .h{margin:0 0 11px;font-size:11.5px;color:#777;line-height:1.4}
  .pop input{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #e4e0d9;border-radius:9px;font:inherit;font-size:13px;margin-bottom:8px;color:#1c1c1c}
  .pop .pbtn{width:100%;padding:9px;border:0;border-radius:9px;background:#111;color:#fff;font:inherit;font-weight:600;cursor:pointer}
  .pop .pbtn:disabled{opacity:.5}
  .pop .pbtn2{width:100%;padding:8px;margin-top:7px;border:1px solid #e4e0d9;border-radius:9px;background:#fff;color:#555;font:inherit;font-size:12.5px;cursor:pointer}
  .pop .pbtn2:hover{background:#f6f4ef}
  .pop .msg{font-size:12.5px;color:#1f9254;font-weight:600;margin:0 0 8px}
  .pop .res{display:none;margin-top:11px}
  .pop .res.on{display:block}
  .prow{display:flex;gap:6px;margin-top:2px}
  .prow a,.prow button{flex:1;text-align:center;text-decoration:none;padding:8px;border-radius:9px;font-size:12.5px;font-weight:600;cursor:pointer;border:1px solid #e4e0d9;color:#1c1c1c;background:#f6f4ef}
  .pop .err{color:#c0392b;font-size:12px;margin:0 0 8px;display:none}
  .plive{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:#0a7d34;background:#e8f6ed;border-radius:9px;padding:9px 11px;margin:0 0 10px}
  .pdot{width:9px;height:9px;border-radius:50%;background:#15b85a;flex:none;animation:pdb 1.4s infinite}
  @keyframes pdb{0%{box-shadow:0 0 0 0 rgba(21,184,90,.5)}70%{box-shadow:0 0 0 7px rgba(21,184,90,0)}100%{box-shadow:0 0 0 0 rgba(21,184,90,0)}}
  /* Bandeau « présentation en direct » : fixe, persistant, en bas (ne gêne pas la barre). */
  .pbar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:9px;max-width:94vw;padding:8px 9px 8px 15px;background:#fff;color:#1c1c1c;border-radius:999px;box-shadow:0 14px 46px rgba(0,0,0,.5)}
  .pbar-live{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:800;color:#e5384d;text-transform:uppercase;letter-spacing:.02em;white-space:nowrap;border:0;background:transparent;cursor:pointer;font-family:inherit;padding:4px 2px}
  .pbar-live i{width:9px;height:9px;border-radius:50%;background:#ff3b3b;animation:blink 1.4s infinite}
  @keyframes blink{0%,100%{opacity:1}50%{opacity:.25}}
  .pbar-chev{font-size:9px;opacity:.5;transition:transform .2s}
  .pbar.min .pbar-chev{transform:rotate(180deg)}
  .pbar.min{padding:6px 14px}
  .pbar.min>#pbarLink,.pbar.min>#pbarCopy,.pbar.min>#pbarSwitch,.pbar.min>#pbarMap,.pbar.min>#pbarInvite,.pbar.min>#pbarHandover,.pbar.min>#pbarEnd{display:none}
  .pbar-link{border:1px solid #e4e0d9;border-radius:8px;padding:6px 9px;font:inherit;font-size:12px;color:#555;width:240px;max-width:32vw;background:#f8f6f2}
  .pbar-btn{border:1px solid #e4e0d9;background:#f6f4ef;color:#1c1c1c;border-radius:8px;padding:7px 11px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
  .pbar-btn:hover{background:#eceae5}
  .pbar-err{display:none;color:#b3261e;font-size:12px;font-weight:600;max-width:260px;line-height:1.25}
  .pbar-err.on{display:inline-block}
  #pbarEnd{color:#c0392b}
  .pbar-h,.pbar-l,.pbar-docs{display:none}
  /* Barre d'outils responsive : sous 860px, zoom/plein écran/Présenter/Partager/Télécharger passent dans le
     menu « ⋯ » ; le titre se tronque puis disparaît. */
  .bar>b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:40vw}
  .barMore{display:none;font-size:19px}
  .barmenu{position:fixed;top:52px;right:12px;min-width:190px;background:#fff;color:#1c1c1c;border-radius:12px;box-shadow:0 18px 54px rgba(0,0,0,.4);padding:6px;z-index:45;display:none}
  .barmenu.open{display:block}
  .barmenu button{display:block;width:100%;text-align:left;border:0;background:transparent;font:inherit;font-size:13.5px;color:#1c1c1c;padding:9px 12px;border-radius:8px;cursor:pointer}
  .barmenu button:hover{background:#f2efe9}
  @media (max-width:860px){
    .bar .zoom,#rotL,#rotR,#vignBtn,#fs,#presentBtn,#shareBtn,#dlBtn{display:none}
    .barMore{display:inline-flex}
  }
  @media (max-width:520px){ .bar>b{display:none} }
  /* Structure doc+colonne : TOUJOURS émise — un lien sans bot ni live n'avait ni LIVE_CSS ni BOT_CSS
     → .lrow/.lmain sans flex, la fenêtre scrollait à la place du conteneur et le rendu paresseux mourait. */
  .lrow{flex:1;display:flex;min-height:0;position:relative}
  .lmain{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
    /* PANNEAU DE VIGNETTES. Largeur POSÉE D'UN COUP, sans transition : la reconstruction du
       document mesure scrollEl.clientWidth juste après la bascule, et une largeur en cours
       d'animation lui ferait calculer des pages à une taille qui n'existe qu'un dixième de
       seconde. Le confort d'un glissement coûterait une mesure fausse. */
    .vign{flex:0 0 auto;width:0;overflow:hidden;background:#0000004d;border-right:1px solid #ffffff14}
    body.vign-on .vign{width:168px}
    .vign-in{width:168px;height:100%;overflow-y:auto;overflow-x:hidden;padding:12px 0 24px;display:flex;flex-direction:column;align-items:center;gap:10px;scrollbar-width:thin}
    .vg{position:relative;width:132px;flex:0 0 auto;padding:0;border:2px solid transparent;border-radius:4px;background:#ffffff10;cursor:pointer;overflow:hidden}
    .vg canvas{display:block;width:100%;height:100%}
    .vg:hover{border-color:#ffffff4d}
    .vg.on{border-color:#fff;box-shadow:0 0 0 1px #0008}
    .vg-n{position:absolute;right:3px;bottom:3px;padding:0 5px;border-radius:3px;background:#000a;color:#fff;font-size:11px;line-height:16px;pointer-events:none}
    .vg:focus-visible{outline:2px solid #fff;outline-offset:1px}
    /* Sous le point de rupture de la barre : TIROIR qui recouvre, pas colonne qui pousse — une
       colonne de 168 px sur un écran de 380 px ne laisserait pas de document à lire. */
    @media(max-width:860px){ body.vign-on .vign{position:absolute;left:0;top:0;bottom:0;z-index:7;box-shadow:0 0 24px #000a} }
  ${preview ? LIVE_CSS : ""}
  ${preview ? MAP_CSS : ""}
  ${botOn ? BOT_CSS : ""}
</style></head>
<body${classes ? ` class="${classes}"` : ""}>
  ${lecture ? barreLecture({ reglages: lecture, preview, embed, title, fileUrl, allowDownload: share.allow_download !== false, isTest: !!share.is_test, liveBar: preview ? LIVE_BAR : "", legalHtml: piedLegal, tracked: mesure, contactHref, recherche: true }) : `
  <div class=bar>${embed ? '<button class="ic barx" id=embedCloseBtn title=Fermer aria-label=Fermer><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : ""}<b>${title}</b>${share.is_test ? '<span class=testchip>\ud83c\udfad Répétition — session de test</span>' : ""}<span class=sp></span><button type=button class=pg id=pg title="Aller à une page" aria-label="Aller à une page"></button>
    ${preview ? LIVE_BAR : ""}
    <div class=zoom><button id=zout title="Dézoomer">−</button><span id=zlbl>100%</span><button id=zin title="Zoomer">+</button></div>
    <button class=ic id=rotL title="Pivoter à gauche" aria-label="Pivoter le document à gauche"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h11a5 5 0 0 1 5 5v1M3 8l4-4M3 8l4 4"/></svg></button>
    <button class=ic id=rotR title="Pivoter à droite" aria-label="Pivoter le document à droite"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8H10a5 5 0 0 0-5 5v1M21 8l-4-4M21 8l-4 4"/></svg></button>
    <button class=ic id=vignBtn title="Vignettes" aria-label="Afficher les vignettes" aria-pressed=false><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="6" height="7" rx="1"/><rect x="3" y="13" width="6" height="7" rx="1"/><path d="M13 6h8M13 12h8M13 18h8"/></svg></button>
    <button class=ic id=fs title="Plein écran"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/></svg></button>
    ${preview ? '<button class=dl id=presentBtn title="Présenter en direct (lien public, page synchronisée)">Présenter</button>' : ''}
    <button class="dl primary" id=shareBtn>Partager</button>
    ${share.allow_download === false ? "" : `<a class=dl id=dlBtn href="${fileUrl}" download>Télécharger</a>`}<button class="ic barMore" id=barMore title="Plus d'actions">⋯</button>${preview ? '<button class=ic id=closeBtn title="Fermer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : ''}</div>
  <div class=barmenu id=barMenu>
    <button data-t=zin>Zoom avant</button>
    <button data-t=zout>Zoom arrière</button>
    <button data-t=rotL>Pivoter à gauche</button>
    <button data-t=rotR>Pivoter à droite</button>
    <button data-t=vignBtn>Vignettes</button>
    <button data-t=fs>Plein écran</button>
    ${preview ? '<button data-t=presentBtn>Présenter en direct</button>' : ''}
    <button data-t=shareBtn>Partager</button>
    ${share.allow_download === false ? "" : "<button data-t=dlBtn>Télécharger</button>"}
  </div>`}
  ${preview ? `<div class=pbar id=pbar role=group aria-label="Présentation en direct" style="display:none">
    <button class=pbar-live id=pbarToggle title="Replier / déplier"><i></i> En direct <span class=pbar-chev>▾</span></button>
    <div class=pbar-h><span class=pbar-dot aria-hidden=true></span>En direct<span class=pbar-qui id=pbarQui></span></div>
    <label class=pbar-l for=pbarLink>Lien du client</label>
    <input class=pbar-link id=pbarLink readonly>
    <button class=pbar-btn id=pbarCopy>Copier</button>
    <button class=pbar-btn id=pbarSwitch aria-expanded=false aria-controls=pbarDocs>Changer de document</button>
    <div class=pbar-docs id=pbarDocs role=list aria-label="Documents à présenter" hidden></div>
    <button class=pbar-btn id=pbarMap>Afficher une carte</button>
    <button class=pbar-btn id=pbarInvite>Inviter l'équipe</button>
    <button class=pbar-btn id=pbarHandover>Passer la main</button>
    <button class=pbar-btn id=pbarEnd>Terminer</button>
    <span class=pbar-err id=pbarErr role=alert></span>
  </div>` : ""}
  <div class=pop id=pop>
    <h4>Transmettre le document</h4>
    <p class=h>Envoyez-le à un contact par email — il recevra un lien dédié, à votre nom.</p>
    <p class=err id=shErr></p>
    <input id=shEmail type=email placeholder="email du destinataire" autocomplete=off>
    <input id=shName placeholder="nom (facultatif)" autocomplete=off>
    <button class=pbtn id=shSend>Envoyer le document</button>
    <button class=pbtn2 id=shSelf>Envoyer depuis ma messagerie</button>
    <div class=res id=shRes>
      <div class=msg id=shMsg></div>
      <input id=shLink readonly>
      <div class=prow><button id=shCopy>Copier le lien</button><a id=shMail style="display:none">Ouvrir l'email</a></div>
    </div>
  </div>
  <div class=lrow>
    <div class=vign id=vign aria-hidden=true><div class=vign-in id=vignIn role=list aria-label="Vignettes des pages"></div></div>
    <div class=lmain>${lecture ? sommaireHtml() : ""}
      <div class=scroll id=scroll tabindex=0 role=region aria-label="Document">
        <div id=pages></div>
        <div id=load class="${brandDark && !sansIntro ? "ldark" : ""}${brandLogo || sansIntro ? "" : " has-intro"}">${brandLogo || sansIntro || !PLAYER.branding.loaderName ? "" : `<div class=lintro id=lintro data-theme="${brandDark ? "dark" : "light"}"><div class=lword>${esc(PLAYER.branding.loaderName)}</div></div>`}<div class=lbox>${brandLogo && !sansIntro ? `<img class=lbrand src="${brandLogo}" alt="${brandName}">${PLAYER.branding.poweredBy ? `<div class=lpowered>Powered by ${esc(PLAYER.branding.poweredBy)}</div>` : ""}` : ""}<div class="lbar idle" id=lbar><i id=lbarFill></i></div><div class=lpct id=lpct>Chargement…</div></div></div>
      </div>
      ${share.bot_enabled ? `<button class="op-arrow op-prev" id=opPrev title="Page précédente" aria-label="Page précédente">${ICONS.prev}</button><button class="op-arrow op-next" id=opNext title="Page suivante" aria-label="Page suivante">${ICONS.next}</button><div class=dcap id=dcap><span class=dcap-av>${share.bot_avatar ? `<img src="${esc(share.bot_avatar)}" alt="">` : esc(String(share.bot_name || "◆").trim().charAt(0).toUpperCase())}</span><div class=dcap-body><div id=dcapT></div></div></div><div class=dkov id=dkov><div class=dkov-card><button class=dkov-big id=dkovBig aria-label="Reprendre la présentation">${ICONS.play}</button><div class=dkov-opts id=dkovOpts></div></div></div><div class=rateov id=rateov><div class=rate-card role=dialog aria-modal=true aria-label="Votre avis sur la présentation"><button class=rate-x id=rateX aria-label=Fermer>${ICONS.close}</button><b>Votre avis compte</b><p>Comment avez-vous trouvé cette présentation ?</p><div class=rate-stars id=rateStars></div><span class=rate-thx>Merci pour votre retour \ud83d\ude4f</span></div></div><div class=qov id=qov><div class=qov-card id=qovCard></div></div><div class=byeov id=byeov><div class=bye-card><span class=bye-av>${share.bot_avatar ? `<img src="${esc(share.bot_avatar)}" alt="">` : esc(String(share.bot_name || "◆").trim().charAt(0).toUpperCase())}</span><b id=byeT>Merci !</b><p id=byeS>Et à très bientôt</p></div></div><div class=pgline id=pgline><i id=pglineF></i></div>` : ""}
      ${share.bot_enabled ? "" : `<button type=button class="navp navp-prev" id=navPrev title="Page précédente" aria-label="Page précédente"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><button type=button class="navp navp-next" id=navNext title="Page suivante" aria-label="Page suivante"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>`}
      ${preview ? MAP_MARKUP : ""}
    </div>
    ${preview ? LIVE_PANEL : ""}
    ${botOn ? botMarkup(share, pitch) : ""}
  </div>
  ${PLAYER.branding.poweredBy ? `<div class=brand>Propulsé par ${esc(PLAYER.branding.poweredBy)}</div>` : ""}
  ${lecture ? "" : piedLegal}
  ${brandLogo || sansIntro || !brandIntroRuntime ? "" : `<script nonce="${nonce}">(${brandIntroRuntime.toString()})();</script>`}
  <script nonce="${nonce}">${PLAYER_BROWSER_JS}</script>
  ${preview ? `${balise(nonce, TIERS.supa)}
  <script nonce="${nonce}">var LIVECFG=${jsonPourScript({ pdfjsWasm: PDFJS_WASM, supaUrl: share.supa_url || "", supaKey: share.supa_key || "", hostAuthKey: cleSessionHote(), liveAuthKey: CLE_SESSION_PLAYER, guestKey: CLE_INVITE })};var GMAPS_KEY=${jsonPourScript((PLAYER.config && PLAYER.config.mapsKey) || "")};${LIVE_JS}
  ${MAP_JS}</script>` : ""}
  <script nonce="${nonce}">
  (function(){
    var CFG=${cfg};
    var cur=0, numPages=0;
    // Nature du document : le nom de fichier fait foi (le type MIME n'est pas toujours
    // renvoyé par le stockage). Une image = une page, sans pdf.js.
    var IS_IMG=Player.viewer.isImageDocument(CFG.fileName,CFG.fileUrl);
    var imgSrc='';
    // La pastille d une image n a que le zoom (feuille du gabarit) : la classe le lui dit des le premier rendu.
    if(IS_IMG) document.body.classList.add('g-image');
    // CHARGÉ D AVANCE (prepare=1) : la page se construit, s'annonce et dessine, mais la lecture ne commence qu'au
    // message show de l hôte — c est lui qui sait quand le document est vraiment devant les yeux.
    var enPreparation=!!CFG.preparer, lecteurPret=false;
    // ⚠️ L ÉCOUTE S INSCRIT ICI, PAS AU DÉMARRAGE. start() attend pdf.js : un hôte qui montre le document tout de suite
    // enverrait show avant qu on l écoute, et la lecture ne serait JAMAIS comptée — la panne la plus silencieuse qui soit.
    if(enPreparation){
      var cesserDAttendre=Player.bridge.onHostMessage(function(m){
        if(m.type!=='show'||!enPreparation) return;
        enPreparation=false; cesserDAttendre();
        if(lecteurPret) lancerLaMesure();
      });
    }
    function lancerLaMesure(){
      T.start();
      // La page a pu bouger pendant l attente : elle compte à partir d ici, pas avant.
      if(cur>1) T.setPage(cur);
    }
    var scrollEl=document.getElementById('scroll'), pagesEl=document.getElementById('pages'), vignIn=document.getElementById('vignIn');
    // Suivi de lecture (temps réel à l'écran par page, page la plus loin atteinte, session) :
    // player/src/tracking.ts — typé et testé, y compris la séparation prospect / aperçu interne.
    // ── LE MODE D AFFICHAGE DE LA SESSION (#617) ─────────────────────────────────────────────────────────────
    // Lu a chaque envoi du resume de session, et joint a lui : pas de requete de plus. Des enumerations et des
    // COMPTEURS de gestes, rien d autre — on compte qu on a cherche, jamais ce qu on a cherche. Le serveur borne
    // l objet (server/affichage.js) et ne l ecrit que si la base a la colonne (0029).
    var gestes={clavier:0,fleches:0,vignettes:0,zoom:0,rotation:0,ajustement:0,recherche:0,resultats:0,sommaire:0};
    function compter(nom){ if(gestes[nom]<9999) gestes[nom]++; }
    function affichageSession(){
      return {gabarit:CFG.lecture?'lecture':'ancien',ajustement:ajust==='page'?'page':'largeur',format:firstAspect<1?'paysage':'portrait',une_page:!!onePage,gestes:gestes};
    }
    var T=Player.tracking.createTracker({ slug:CFG.slug||'', internal:CFG.internal||null, scrollElement:scrollEl, modeAffichage:affichageSession });
    // POIGNÉE DE VISIONNEUSE : le contrat offert aux greffons — et la seule chose qu'ils
    // connaissent du lecteur. Les fonctions et éléments sont STABLES ; la page courante, le nombre
    // de pages, le document et le mode une-page sont des ACCESSEURS (ils changent pendant la
    // lecture, les figer donnerait un assistant qui commente la mauvaise page).
    var VIEWER={cfg:CFG,scrollEl:scrollEl,pagesEl:pagesEl,isLand:isLand,showPage:showPage,
      enterOnePage:enterOnePage,exitOnePage:exitOnePage,build:build,scrollToPage:scrollToPage,
      vsplitTint:vsplitTint,
      get cur(){return cur;},get numPages(){return numPages;},get pdfDoc(){return pdfDoc;},
      get onePage(){return onePage;},get ajustement(){return ajust;},
      get reportEnAttente(){return tRestaurer!==null;},
      get fenetre(){return pagesFenetre;},get vignFenetre(){return vignFenetre;},
      get atteignables(){return atteignables;},
      get soloOffered(){return soloOffered;},set soloOffered(v){soloOffered=!!v;}};
    var pdfDoc=null, zoom=1, rot=0, firstAspect=1.35, rendered={}, io=null, ioCur=null;
    // L AJUSTEMENT EN VIGUEUR (#593) : 'largeur' tant que le document n est pas mesure, puis ce que ?fit=
    // decide d apres la premiere page (Player.viewer.ajustementInitial). Sans ?fit=, il reste 'largeur' :
    // un hote qui ne demande rien ne voit aucun changement.
    var ajust='largeur';
    // LA LARGEUR DE LECTURE (17/12) : quand auto choisit la largeur, une notice portrait s arrete a 1 100 px. Dans un
    // cadre de 1 600 px elle s etirait, et on n en voyait plus que 28 % d une page. Le bouton « Largeur » leve le plafond.
    var plafond;
    function poserAjustement(){ var d=CFG.fit||(CFG.lecture?'auto':''); ajust=Player.viewer.ajustementInitial(d,firstAspect,numPages); plafond=CFG.lecture?Player.viewer.plafondDeLecture(d,ajust):undefined; majAjustement(); placerPastille(); }
    // Le gabarit « lecture » ouvre en auto quand l hote ne precise rien : c est lui qui a ete pense pour
    // la page entiere. L ancien gabarit, lui, reste en largeur sans ?fit= — rien ne change pour qui ne demande rien.
    function majAjustement(){ document.body.classList.toggle('fit-page',ajust==='page'); document.body.classList.toggle('multi',numPages>1); document.body.classList.toggle('seule',pageSeule());
      var fb=document.getElementById('fitBtn'); if(fb){ var entiere=ajust==='page'; fb.textContent=entiere?'Largeur':'Page entière'; fb.setAttribute('aria-pressed',entiere?'true':'false'); fb.setAttribute('aria-label',entiere?'Ajuster à la largeur':'Afficher la page entière'); } }
    // LA BASCULE EN COURS DE LECTURE (#595) : #594 ne posait l ajustement qu a l ouverture, et la touche 0
    // revient au zoom 1 sans changer d ajustement. Le bouton de la pastille passe de l un a l autre en
    // gardant la page.
    function basculerAjustement(){ if(!numPages)return; compter('ajustement'); plafond=undefined; ajust=ajust==='page'?'largeur':'page'; majAjustement(); var c=cur||1; if(pdfDoc||IS_IMG){ build(); restaurerPage(c); } }
    // ATTENTION : LE LECTEUR GARDAIT TOUTES LES PAGES RENDUES (P1 audit externe).
    //
    // rendered[n] n etait jamais evince, les canvas restaient dans le DOM, et un build() de refit
    // n annulait pas les taches deja lancees. Sur un ecran haute densite un seul canvas pese
    // plusieurs dizaines de mega-octets : un document long parcouru en entier faisait exploser la
    // memoire de l onglet. rendered[n] etait aussi pose AVANT le succes — un echec laissait donc la
    // page definitivement consideree comme rendue, sans nouvelle tentative possible.
    //
    // Note de forme : ce script vit dans un litteral de gabarit — pas d accent grave ici.
    var renderGen=0;          // invalide les callbacks d un build() precedent
    var taches={};            // n -> RenderTask, pour pouvoir ANNULER
    var enCours={};           // n -> 1 tant que la page n a pas abouti
    var MARGE_PAGES=2;        // on garde la page courante et deux de chaque cote
    // FENETRE VIRTUELLE : seuls les gabarits de pages (et de vignettes) proches du visible EXISTENT
    // dans le DOM ; deux espaceurs portent la hauteur des absents. Voir src/viewer.ts.
    var pagesFenetre={debut:0,fin:0}, vignFenetre={debut:0,fin:0};
    // ⚠️ LA VIRTUALISATION BORNE LE DOM, PAS LA GEOMETRIE. Les espaceurs portent la hauteur de TOUTES les
    // pages absentes et Chrome plafonne la hauteur de defilement a 33 554 432 px : au-dela, un scrollTop
    // pose ne mene nulle part. A 200 % sur 1 440 px, la 8 615e page d un document de 10 000 est la
    // derniere atteignable — reproduit par un audit externe le 13/09 dans Chrome reel. Le calcul vit
    // dans src/viewer.ts (pagesAtteignables) ; ici on l applique, on le DIT au lecteur, et on ne le
    // laisse pas defiler vers une page qui n arrive jamais. Le remede durable est un defilement
    // segmente ; ceci est le plafond explicite, jamais silencieux, en attendant.
    var atteignables=0;
    // ⚠️ LA HAUTEUR DE CHAQUE PAGE, PAS CELLE DE LA PAGE 1 (retour d un hote, 19/12/2026). Une plaquette a
    // couverture A4 portrait et interieur en doubles pages A3 paysage SAUTAIT au defilement : chaque gabarit
    // prenait la hauteur de la couverture, une double page qui se dessinait retrecissait de moitie et tout
    // remontait d autant ; oubliee deux pages plus loin, elle reprenait la hauteur de la couverture et tout
    // redescendait. 264 a 528 px au telephone, mesures dans Safari iOS et dans Chrome sans ancrage du
    // defilement ; Chrome avec ancrage masquait les sauts sans rien corriger. On lit donc la proportion de
    // chaque page (getPage ne dessine rien), jusqu a ASPECTS_MAX : au-dela, la page 1 sert d estimation,
    // et chaque page dessinee apporte la sienne. Un document hostile n obtient pas une demande par page.
    var aspects=Object.create(null), versionTailles=0, cacheColonne={cle:'',colonne:null}, ASPECTS_MAX=1000, tTailles=0, taillesNeuves=0;
    // ⚠️ CE QUE L OBSERVATEUR DE PRE-RENDU VOIT ENCORE. Il ne signale qu un CHANGEMENT : une page oubliee
    // alors qu elle etait dans sa zone ne recevait plus aucun signal d entree, et restait « Page N » a
    // l ecran tant qu on ne s eloignait pas de 500 px pour revenir. Vu figee plus de 5 s dans Safari iOS.
    var dansZone=Object.create(null);
    // La teinte de chaque page dessinee (relevee une fois), et leur moyenne : le fond des pages qui attendent.
    var teintes=Object.create(null), teinteSomme=[0,0,0], teinteN=0;
    var largeurConstruite=0;   // la largeur de page du dernier build() : un resize qui ne la change pas ne reconstruit rien
    var MARGE_VIRTUELLE=3, ESPACE_PAGES=Player.viewer.ECART_PAGES, HAUT_PAGES=CFG.lecture?8:22; // = CSS #pages (gap, padding-top) ; l ecart est repose a chaque build()
    var VIGN_MARGE_VIRTUELLE=4, ESPACE_VIGN=10, HAUT_VIGN=12, VIGN_BORDURE=4; // = CSS .vign-in / .vg
    var pagesAvant=null, pagesApres=null, vignAvant=null, vignApres=null, rafPages=0, rafVign=0;
    var tacheDoc=null, docGen=0, tChargement=null, DELAI_CHARGEMENT_MS=120000;
    // ATTENTION : UNE GENERATION PAR PAGE. La generation globale (renderGen) ne bouge qu au build ;
    // une page liberee PENDANT que son rendu ou sa couche texte est en vol gardait donc la meme
    // generation, et le resultat tardif se posait sur une page remise en reserve. On incremente
    // donc a chaque liberation, et chaque callback verifie SA page.
    var genPage=Object.create(null);
    var DPR_MAX=2;            // au-dela, le gain visuel est nul et le cout quadratique
    var PIXELS_MAX=4e6;       // plafond par canvas : ~4 M pixels = ~16 Mo de tampon
    var onePage=false, soloOffered=false; // mode « une seule page » (présentation guidée) + offre de découverte solo
    function setCur(p){ if(!p||p===cur)return; cur=p; try{ evincerLoin(p); }catch(e){} if(!enPreparation) T.setPage(p); try{ vignMarquer(p); }catch(e){} try{ if(window.__soloEnd)window.__soloEnd(p); }catch(e){} var pg=document.getElementById('pg'); if(pg&&numPages)pg.textContent='Page '+p+' / '+numPages; syncNav(); signalerPage(p); if(PRES) pushPage(); }
    // Bouton « Partager » : re-partage tracé (forward) → crée un lien ENFANT et propose de l'envoyer par email.
    function wireShare(){
      var pop=document.getElementById('pop'), btn=document.getElementById('shareBtn'), err=document.getElementById('shErr');
      btn.addEventListener('click',function(e){ e.stopPropagation(); pop.classList.toggle('open'); });
      pop.addEventListener('click',function(e){ e.stopPropagation(); });
      document.addEventListener('click',function(){ pop.classList.remove('open'); });
      function doReshare(send,b){
        var em=document.getElementById('shEmail').value.trim(), nm=document.getElementById('shName').value.trim();
        err.style.display='none';
        if(!/.+@.+[.].+/.test(em)){ err.textContent='Indiquez un email valide.'; err.style.display='block'; return; }
        var old=b.textContent; b.disabled=true; b.textContent='…';
        fetch('/api/doc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'reshare',slug:CFG.slug,email:em,name:nm,send:send})})
          .then(function(r){return r.json();}).then(function(d){
            b.disabled=false; b.textContent=old;
            if(!d||!d.ok||!d.slug){ err.textContent=(d&&d.message)||"Impossible de créer le lien."; err.style.display='block'; return; }
            var url=location.origin+'/doc/'+d.slug;
            document.getElementById('shLink').value=url;
            var mailA=document.getElementById('shMail');
            mailA.href='mailto:'+encodeURIComponent(em)+'?subject='+encodeURIComponent(CFG.title+(CFG.brand?' — '+CFG.brand:''))+'&body='+encodeURIComponent('Bonjour,\\n\\nVoici le document : '+url+'\\n\\nBien à vous,');
            var msg=document.getElementById('shMsg');
            if(send&&d.sent){ msg.textContent='✓ Document envoyé à '+em+'.'; mailA.style.display='none'; }
            else if(send){ msg.textContent='Lien créé (envoi auto indisponible).'; mailA.style.display=''; }
            else { msg.textContent='Lien créé.'; mailA.style.display=''; }
            document.getElementById('shRes').classList.add('on');
          }).catch(function(){ b.disabled=false; b.textContent=old; err.textContent='Erreur réseau.'; err.style.display='block'; });
      }
      document.getElementById('shSend').addEventListener('click',function(){ doReshare(true,this); });
      document.getElementById('shSelf').addEventListener('click',function(){ doReshare(false,this); });
      document.getElementById('shCopy').addEventListener('click',function(){ var i=document.getElementById('shLink'); i.select(); var b=this; try{ navigator.clipboard.writeText(i.value); b.textContent='Copié !'; setTimeout(function(){b.textContent='Copier le lien';},1500); }catch(e){} });
    }
    // Plein écran (depuis l'iframe → nécessite allow="fullscreen" côté hôte).
    var _fs=document.getElementById('fs');
    // fullscreen=host (0.1.191) : l hôte qui montre un dossier tient le plein écran — celui du cadre seul se perdrait au
    // document suivant. Le menu et la touche F le lui demandent ; le cadre ne se met jamais en plein écran lui-même.
    function pleinEcranHote(){ try{ Player.bridge.sendToHost({type:'fullscreen'}); }catch(e){} }
    if(CFG.fsHote) document.addEventListener('keydown',function(e){
      if((e.key==='f'||e.key==='F')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&!champDeSaisie(e.target)){ e.preventDefault(); pleinEcranHote(); }
    });
    if(_fs) _fs.addEventListener('click',function(){ if(CFG.fsHote){ pleinEcranHote(); return; } try{ if(document.fullscreenElement){document.exitFullscreen();} else if(document.documentElement.requestFullscreen){document.documentElement.requestFullscreen();} }catch(e){} });
    document.addEventListener('fullscreenchange',function(){ if(window.__refit)setTimeout(window.__refit,120); }); // la page suit la nouvelle taille (hors présentation, où #fs est masqué)
    // Menu « ⋯ » (barre responsive) : les items relaient un clic sur les VRAIS boutons de la barre (masqués sur mobile).
    var _bm=document.getElementById('barMore'), _bmenu=document.getElementById('barMenu');
    if(_bm&&_bmenu){
      _bm.addEventListener('click',function(e){ e.stopPropagation(); _bmenu.classList.toggle('open'); });
      _bmenu.addEventListener('click',function(e){ e.stopPropagation(); });
      document.addEventListener('click',function(){ _bmenu.classList.remove('open'); });
      var mb=_bmenu.querySelectorAll('button'); for(var i=0;i<mb.length;i++){ mb[i].addEventListener('click',function(){ var el=document.getElementById(this.getAttribute('data-t')); _bmenu.classList.remove('open'); if(el) el.click(); }); }
    }
    // Présentation live — GÉRÉE DANS L'IFRAME (toujours servie fraîche, en-tête no-store) → robuste même si le
    // bundle React de l'app est en cache. Bandeau fixe persistant en bas : lien + copier + inviter + terminer.
    // Seul l'envoi par chat (Inviter) est délégué à l'app (postMessage) car il exige le JWT.
    var PRES=null, _hbIv=0;
    // JWT de la session app (MÊME ORIGINE, localStorage) → autorise le rattachement de la présentation au membre
    // (reprise / liste / transfert) et les actions authentifiées (reclaim).
    function appToken(){ try{ var raw=localStorage.getItem(LIVECFG.hostAuthKey||''); if(!raw)return''; var s=JSON.parse(raw); var t=(s&&(s.access_token||(s.currentSession&&s.currentSession.access_token)||(s.session&&s.session.access_token)))||''; return t; }catch(e){ return ''; } }
    function ctlKey(slug){ return '3dd-pres-ctl-'+slug; }
    function saveCtl(slug,control){ try{ localStorage.setItem(ctlKey(slug),control); }catch(e){} }
    function clearCtl(slug){ try{ localStorage.removeItem(ctlKey(slug)); }catch(e){} }
    // Heartbeat : signale que la présentation est vivante (sinon marquée « orpheline » côté serveur au bout de 3 min).
    function startHb(){ clearInterval(_hbIv); _hbIv=setInterval(function(){ if(!PRES){ clearInterval(_hbIv); return; } fetch('/api/doc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'present-touch',slug:PRES.slug,control:PRES.control})}).catch(function(){}); },30000); }
    function showBar(slug){ var lk=document.getElementById('pbarLink'); if(lk) lk.value=location.origin+'/present/'+slug; var pb=document.getElementById('pbar');
      // Dans le gabarit « lecture », rien ne se pose sur la page : « En direct » prend la place de « Présenter »
      // dans la barre, et le panneau ne s ouvre que sur demande.
      if(CFG.lecture){ document.body.classList.add('g-direct'); var db=document.getElementById('gDirectBtn'); if(db) db.hidden=false; marquerOngletsDirect(); marquerPresentateur(); if(_demande) rendrePresenter(); return; }
      if(pb) pb.style.display='flex'; }
    // QUI PRESENTE (13/11) : le nom et la photo que l hote a passes (by, av) — le presentateur se voit tel que
    // l audience le voit. Une photo qui n est pas en https n est pas posee.
    function marquerPresentateur(){ var q=document.getElementById('pbarQui'), P=CFG.present||{}; if(!q||q.childNodes.length||!P.by)return;
      if(String(P.av||'').indexOf('https://')===0){ var im=document.createElement('img'); im.src=P.av; im.alt=''; im.className='pbar-av'; im.referrerPolicy='no-referrer'; q.appendChild(im); }
      q.appendChild(document.createTextNode(P.by)); }
    function hideBar(){ var pb=document.getElementById('pbar'); if(pb) pb.style.display='none';
      if(CFG.lecture){ document.body.classList.remove('g-direct'); var db=document.getElementById('gDirectBtn'); if(db){ db.hidden=true; db.setAttribute('aria-expanded','false'); } marquerOngletsDirect(); } }
    function panneauDirectOuvert(){ var pb=document.getElementById('pbar'); return !!(CFG.lecture&&pb&&pb.style.display!=='none'); }
    function fermerPanneauDirect(){ var pb=document.getElementById('pbar'), db=document.getElementById('gDirectBtn'); if(pb) pb.style.display='none'; if(db) db.setAttribute('aria-expanded','false'); }
    // Le panneau se pose SOUS la barre, quelle que soit sa hauteur (elle passe sur deux lignes sous 640 px).
    function ouvrirPanneauDirect(){ var pb=document.getElementById('pbar'), db=document.getElementById('gDirectBtn'), bar=document.querySelector('.gbar'); if(!pb||!PRES)return;
      var bas=bar?bar.getBoundingClientRect().bottom:56; pb.style.top=Math.round(bas+6)+'px'; fermerDocuments(); pb.style.display='grid'; if(db) db.setAttribute('aria-expanded','true');
      var co=document.getElementById('pbarCopy'); try{ if(co) co.focus(); }catch(e){} }
    // Le présentateur DIFFUSE l'état qu'il vient de persister. La base reste la vérité (les
    // arrivants tardifs la relisent) ; la diffusion évite à l'audience de lire la table.
    // ⚠️ ÉCRIRE, PUIS SIGNALER — ET PAS L'INVERSE.
    //
    // Le signal partait AVANT l'écriture. L'audience relisait donc l'état pendant que la base
    // portait encore l'ancien, et aucun second signal n'était garanti : la page tournée se perdait
    // jusqu'au filet de resynchronisation. Le commentaire d'origine affirmait pourtant l'ordre
    // inverse — il décrivait l'intention, pas le code.
    //
    // Depuis 0.1.19 le signal ne sert qu'à dire « relis » : le retarder d'un aller-retour ne coûte
    // rien, alors que l'émettre trop tôt fait relire pour rien ET perdre le changement.
    // (audit P0-3)
    function diffuserEtat(){ if(!PRES||!window.Live)return; try{ Live.sendState(); }catch(e){} }
    // ⚠️ UNE SEULE FILE, ET CE SONT LES FONCTIONS D'ÉCRITURE QUI L'EMPRUNTENT — PAS LEURS APPELANTS.
    //
    // Six chemins écrivaient : « pushPage », « showMap », « hideMap », « toMap », la recherche Street
    // View, et les deux ordonnanceurs de carte. Deux étaient protégés. Le correctif de 0.1.41, qui
    // annonçait des écritures de carte séquentielles, n'en couvrait qu'un chemin sur trois.
    //
    // Demander à chaque appelant de passer par la bonne porte serait une LISTE : le prochain
    // l'oubliera, et rien ne le dira. On range donc la file DANS « pushPage » et « presentContent » :
    // il n'existe plus de chemin direct, donc plus rien à oublier.
    //
    // Le rythme minimum remplace les deux ordonnanceurs qu'elle absorbe — un déplacement de carte à
    // la souris produirait sinon une écriture par image.
    // ⚠️ LE RANG D'ÉCRITURE, ET POURQUOI IL VIT ICI. La file garantit une seule écriture en vol,
    // donc l'ordre des DÉPARTS. Elle ne peut rien sur une requête abandonnée par le délai maximal :
    // le navigateur cesse de l'attendre, il ne l'annule pas chez le serveur, et elle peut atterrir
    // après celle qui l'a remplacée. Le rang ferme ce dernier cas.
    //
    // Remis à zéro à chaque prise de pilotage — démarrage ou reprise — parce qu'un jeton de contrôle
    // neuf ouvre un nouveau domaine d'ordre côté serveur.
    var _seq=0;
    function prochainRang(){ return ++_seq; }
    var _file=null;
    function fileEcritures(){
      if(!_file&&window.Player&&Player.live&&Player.live.createFileEcritures){
        _file=Player.live.createFileEcritures({minMs:500});
      }
      return _file;
    }
    // ⚠️ L'ANTI-REBOND DE 250 ms A DISPARU, ET C'EST VOULU. Il repoussait l'échéance à chaque appel —
    // un défilement continu pouvait donc ne JAMAIS écrire. La file regroupe par genre sans jamais
    // repousser : la dernière page demandée part au prochain tour, et elle part.
    // ⚠️ LA ROTATION VOYAGE AVEC LA PAGE, PAR LE MEME APPEL. Elle aurait pu avoir son action a elle ;
    // elle aurait alors eu son propre rang d ecriture, et deux ecritures concurrentes auraient pu
    // s inverser — l audience recevant une rotation posterieure a la page qui la precede. Un seul
    // message porte les deux, donc un seul ordre, et le controle de rang existant les couvre tous deux.
    function pushPage(){ if(!PRES)return;
      var f=fileEcritures(); var page=cur||1;
      if(!f) return envoyerPage(page);
      return f.poser('page',function(){ return envoyerPage(cur||page); }); }
    function envoyerPage(page){ if(!PRES)return Promise.resolve();
      return Player.live.fetchBorne('/api/doc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'present-page',slug:PRES.slug,control:PRES.control,page:page,rotation:rot,seq:prochainRang()})})
        .then(function(r){ if(r&&r.ok)diffuserEtat(); })
        .catch(function(){}); }
    // ⚠️ TROIS GESTES, ET L'ORDRE ÉTAIT LE PIRE DES SIX. On signalait la fin, puis on COUPAIT LE
    // CANAL, puis on envoyait l'avis de fin. Le signal partait donc avant l'écriture (relecture sur
    // un état périmé), et la coupure avant l'envoi. L'audience pouvait ne jamais apprendre que la
    // présentation était terminée — jusqu'au filet, 25 s plus tard, ou jamais si elle s'était
    // rechargée entre-temps.
    //
    // sendBeacon ne s'attend pas, mais il rend la main une fois la requête MISE EN FILE : signaler
    // juste après, puis couper, respecte l'ordre autant que ce transport le permet.
    // FERMER UNE PRÉSENTATION EST UN ACTE, PAS UNE INTENTION.
    //
    // ⚠️ Cette fonction annonçait la fin avant de l'obtenir. « sendBeacon » ne rend AUCUNE réponse —
    // ni « enregistré » ni « refusé » — et pourtant l'interface se nettoyait, le jeton de contrôle
    // était effacé et le canal fermé dans la foulée. Si l'appel échouait, la présentation restait
    // VIVANTE pour l'audience pendant que le présentateur la croyait close ; et il n'avait même plus
    // de quoi la refermer, « clearCtl » ayant déjà jeté son jeton.
    //
    // ⚠️ Le beacon n'achetait rien ici : il sert à faire partir une requête pendant que la page
    // MEURT. Or le seul appelant était un bouton — on a tout le temps d'attendre. Il est désormais à
    // sa place, sur « pagehide », et là seulement.
    //
    // ⚠️ ET L'ORDRE COMPTE : l'audience ne relit l'état qu'APRÈS le 2xx. Diffuser avant, c'était lui
    // faire relire une présentation encore marquée active — elle rejouait donc l'ancien état.
    //
    // On n'efface donc rien tant que le serveur n'a pas confirmé : en cas d'échec le pilotage reste
    // entier et le présentateur peut réessayer. Une présentation vraiment abandonnée est rattrapée
    // par la péremption (STALE_MS, 3 min), qui existe exactement pour ce cas.
    //
    // Signalé par un audit externe.
    function endPresent(){
      if(!PRES) return Promise.resolve();
      var p=PRES, btn=document.getElementById('pbarEnd'), libelle=btn?btn.textContent:'';
      if(btn){ btn.disabled=true; btn.textContent='…'; }
      var errAvant=document.getElementById('pbarErr'); if(errAvant){ errAvant.classList.remove('on'); }
      return Player.live.fetchBorne('/api/doc',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
          body:JSON.stringify({action:'present-end',slug:p.slug,control:p.control})})
        .then(function(r){ if(!r||!r.ok) throw new Error('present-end'); })
        .then(function(){
          // RELIRE, PAS REUTILISER : un second aller-retour, indépendant de l'écriture. Réserve
          // posée par le second hôte, et elle est juste — relire la réponse du PATCH ferait ce que
          // faisait le cache négatif : la mesure confirmerait ce que l'écriture CROIT avoir fait.
          // C'est le seul moyen de rendre observable la classe entière des succès silencieux, y
          // compris contre un futur serveur qui répondrait ok sans avoir écrit.
          return Player.live.fetchBorne('/api/doc?present='+encodeURIComponent(p.slug)+'&state=1')
            .then(function(r){ return r&&r.ok?r.json():null; })
            .catch(function(){ return null; });   // relecture INDISPONIBLE n'est pas « encore active »
        })
        .then(function(d){
          if(d&&d.state&&d.state.active){
            // Le serveur a dit oui, la base dit encore active : fin non prise, ou reprise ailleurs.
            // Dans les deux cas, fermer l'interface mentirait au présentateur.
            if(btn){ btn.disabled=false; btn.textContent=libelle||'Terminer'; }
            var err2=document.getElementById('pbarErr');
            if(err2){ err2.textContent='La présentation est ENCORE ACTIVE après la fin — reprise ailleurs, ou fin non prise. Réessayez.'; err2.classList.add('on'); }
            return;
          }
          PRES=null; clearInterval(_hbIv); clearCtl(p.slug);
          hideBar();
          try{ if(window.Live){ Live.sendState(); Live.disconnect(); } }catch(e){}
          // Annoncée APRÈS la relecture, comme le reste : l'hôte qui clôt son rendez-vous sur ce
          // message ne doit pas le faire sur une fin que la base ne confirme pas.
          Player.bridge.sendToHost({type:'present-ended',slug:p.slug});
        }, function(){
          // L'échec d'une clôture ne prive de rien qu'on regarde : son succès ne produit rien,
          // donc son échec non plus. La première version le disait dans un TITLE — un tooltip que
          // personne ne survole. Le second hôte a eu des présentations « actives » trois jours.
          if(btn){ btn.disabled=false; btn.textContent=libelle||'Terminer'; }
          var err=document.getElementById('pbarErr');
          if(err){ err.textContent='La présentation est TOUJOURS ACTIVE — la fin n’a pas été enregistrée. Réessayez.'; err.classList.add('on'); }
        });
    }
    // ⚠️ LE SEUL ENDROIT OÙ « sendBeacon » A UN SENS : la page s'en va, aucune réponse ne pourra être
    // lue, et une présentation laissée ouverte ferait suivre l'audience dans le vide jusqu'à la
    // péremption. On ne nettoie rien ici — la page disparaît de toute façon.
    window.addEventListener('pagehide',function(){
      if(!PRES) return;
      try{
        var b=JSON.stringify({action:'present-end',slug:PRES.slug,control:PRES.control});
        if(navigator.sendBeacon) navigator.sendBeacon('/api/doc',new Blob([b],{type:'application/json'}));
        else fetch('/api/doc',{method:'POST',headers:{'Content-Type':'application/json'},body:b,keepalive:true});
      }catch(e){}
    });
    // Transfert : je passe la main → je cesse de piloter SANS clôturer la présentation (le nouvel owner reprendra).
    function stopPilotingLocally(){ if(!PRES)return; var s=PRES.slug; PRES=null; clearInterval(_hbIv); clearCtl(s); hideBar(); try{ if(window.Live) Live.disconnect(); }catch(e){} }
    function liveConnect(slug,control){ try{ if(window.Live){ var P=CFG.present||{}; Live.connect(slug,{name:P.by||'Présentateur',email:P.email||'',avatar:P.av||'',role:'presenter',member:true},control); } }catch(e){} }
    function startPresent(){
      if(PRES) return; var b=CFG.present; if(!b||!b.url) return;
      var btn=document.getElementById('presentBtn'); if(btn){ btn.disabled=true; btn.textContent='…'; }
      var h={'Content-Type':'application/json'}; var tk=appToken(); if(tk) h['Authorization']='Bearer '+tk;
      fetch('/api/doc',{method:'POST',headers:h,body:JSON.stringify({action:'present-start',fileUrl:b.url,fileName:b.name,docTitle:b.title,docId:b.docId,presenterName:b.by,presenterAvatar:b.av})})
        .then(function(r){return r.json();}).then(function(d){
          if(btn){ btn.disabled=false; btn.textContent='Présenter'; }
          if(!d||!d.ok||!d.slug) return;
          PRES={slug:d.slug,control:d.control}; saveCtl(d.slug,d.control); _seq=0;
          showBar(d.slug); liveConnect(d.slug,d.control); startHb(); pushPage();
          // L'hôte n'apprenait le slug qu'au premier « Inviter » ou « Passer la main » — souvent
          // jamais, et il ne pouvait donc pas rattacher la présentation à ce qu'il en sait (un
          // rendez-vous, un dossier). Le slug est public : c'est celui du lien /present/.
          Player.bridge.sendToHost({type:'present-started',slug:d.slug});
        }).catch(function(){ if(btn){ btn.disabled=false; btn.textContent='Présenter'; } });
    }
    // Reprise : le membre propriétaire re-génère un control_token frais (via JWT) → reprend le pilotage, la
    // présentation reste la même (même slug/audience), et on saute à la page en cours.
    function resumePresent(slug){
      if(PRES||!slug) return;
      var h={'Content-Type':'application/json'}; var tk=appToken(); if(tk) h['Authorization']='Bearer '+tk;
      fetch('/api/doc',{method:'POST',headers:h,body:JSON.stringify({action:'present-reclaim',slug:slug})})
        .then(function(r){return r.json();}).then(function(d){
          if(!d||!d.ok||!d.control){ if(d&&d.status===403){ Player.bridge.sendToHost({type:'present-denied'}); } return; }
          PRES={slug:slug,control:d.control}; saveCtl(slug,d.control); _seq=0;
          showBar(slug); liveConnect(slug,d.control); startHb();
          adopterVue(d);
        }).catch(function(){});
    }
    // ⚠️ A LA REPRISE, LA PRESENTATION L EMPORTE SUR L ETAT LOCAL — pour l orientation comme
    // pour la page, alors qu on ne rendait que la page. Un rechargement remet la vue a son
    // etat d origine (rot vaut 0), c est voulu ; mais l audience, elle, continuait d afficher
    // la view_rotation de la base. Le presentateur voyait donc son document droit et son
    // audience le voyait couche, sans que rien ne le dise a personne — et il n avait aucune
    // raison de toucher le bouton, puisque de son cote tout allait bien.
    //
    // ⚠️ ON ADOPTE, ON NE POUSSE PAS. La base porte deja cette valeur : la renvoyer serait une
    // ecriture pour rien, et pushPage() emporte AUSSI la page — or cur vaut 1 tant que le
    // document se charge, donc pousser ici ramenerait toute l audience a la page 1. C est la
    // raison pour laquelle la reprise ne pousse rien, et elle vaut encore.
    //
    // Au DEMARRAGE c est l inverse, et c est coherent : startPresent pousse la rotation
    // courante du presentateur, parce qu il n y a encore rien a reprendre.
    //
    // Partagée par la reprise et par l'adoption confiée par l'hôte (present-attach) : les deux
    // prennent le pilotage d'une présentation qui existe déjà, et la règle est la même.
    function adopterVue(d){
      var rotPres=Player.viewer.rotationEffective(0,d.rotation);
      if(rotPres!==rot){ rot=rotPres; if(pdfDoc||IS_IMG){ build(); if(vignOuvert) vignConstruire(); } }
      var target=Math.max(1,d.page||1);
      if(typeof window.__allerPage==='function'){ try{ window.__allerPage(target); }catch(e){} }
      var tries=0; (function jump(){ var el=(document.getElementById('pages')||document).querySelector('.page[data-p="'+target+'"]'); if(el){ if(el.scrollIntoView) el.scrollIntoView({block:'start'}); } else if(tries++<40){ setTimeout(jump,150); } })();
    }
    // ADOPTER UNE PRÉSENTATION CONFIÉE PAR L'HÔTE (present-attach {slug, control}).
    //
    // L'hôte a démarré côté serveur, avec la session de son membre, et détient le jeton de contrôle.
    // La reprise ne pouvait pas servir ici : elle lit la session du membre dans le localStorage de
    // CETTE origine, et un hôte dont l'application vit ailleurs (app. contre doc.) n'y a rien écrit.
    //
    // ⚠️ LE RANG VIENT DU SERVEUR, PAS DE ZÉRO. Après une reprise, zéro est juste : le serveur vient de
    // remettre write_seq à zéro avec un jeton neuf. Ici le jeton est RÉUTILISÉ — l'iframe a été
    // rechargée, le document a changé — et write_seq porte ce que l'iframe précédente a écrit. Repartir
    // de 1 faisait déclarer périmée chaque page tournée, refusée en silence : l'audience ne suivait plus
    // et rien ne le disait. present-adopt rend le rang atteint, et on continue après lui.
    //
    // ⚠️ ET ON RÉPOND TOUJOURS, succès ou échec. Le silence couvrirait deux cas opposés — « je pilote »
    // et « j'ai refusé » — exactement comme l'absence d'embed-ready. Le jeton, lui, ne repart jamais.
    var _attache=null;
    function echecAttache(slug,motif){ if(_demande) rendrePresenter(); Player.bridge.sendToHost({type:'present-attach-failed',slug:slug,reason:motif}); }
    function attachPresent(slug,control){
      // Une adoption à la fois : deux en vol pour deux présentations, et la seconde écraserait la première.
      if(_attache){ if(_attache!==slug) echecAttache(slug,'busy'); return; }
      if(PRES&&PRES.slug!==slug){ echecAttache(slug,'busy'); return; }
      if(PRES&&PRES.control===control){ Player.bridge.sendToHost({type:'present-attached',slug:slug}); return; }
      _attache=slug;
      Player.live.fetchBorne('/api/doc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'present-adopt',slug:slug,control:control})})
        .then(function(r){ return r.json().then(function(d){ return {statut:r.status,d:d}; },function(){ return {statut:r.status,d:null}; }); })
        .then(function(x){
          _attache=null; var d=x.d;
          // 403 : jeton faux, ou présentation terminée (la fin efface le jeton). 409 : remplacé par une
          // reprise ailleurs entre la lecture et l'écriture. Dans les deux cas l'hôte, propriétaire,
          // peut reprendre (present-reclaim) et confier le jeton neuf. Le reste n'est pas un refus :
          // l'état est inconnu, et réessayer ne coûte rien — l'adoption ne régénère rien.
          if(!d||!d.ok){ echecAttache(slug, x.statut===403||x.statut===409?'denied':x.statut===404?'not-found':'unreachable'); return; }
          if(PRES&&PRES.slug!==slug){ echecAttache(slug,'busy'); return; }
          var memeSession=!!PRES;
          PRES={slug:slug,control:control}; saveCtl(slug,control); _seq=Math.max(0,Math.trunc(Number(d.seq)||0));
          if(memeSession){
            // Même présentation, jeton neuf (l'hôte a repris côté serveur) : le canal temps réel
            // porte l'ancien, il se rouvre avec celui-ci.
            try{ if(window.Live) Live.disconnect(); }catch(e){}
            liveConnect(slug,control);
          } else {
            showBar(slug); liveConnect(slug,control); startHb();
            // Le saut de page reconstruit la vue : s'il lève, le pilotage est déjà en place, et
            // l'hôte doit l'apprendre quand même — sinon il conclurait à un refus.
            try{ adopterVue(d); }catch(e){}
          }
          Player.bridge.sendToHost({type:'present-attached',slug:slug});
        },function(){ _attache=null; echecAttache(slug,'unreachable'); });
    }
    // Carte live : persiste le contenu (present-content) → l'audience bascule/suit via Realtime.
    // On envoie le jeton de contrôle EN PLUS de la session : une présentation démarrée sans
    // session pilote sa carte comme elle tourne ses pages. Sans lui, l'appel repartait en 401,
    // avale par le .catch ci-dessous, et la carte ne suivait pas sans que rien ne le dise.
    // ⚠️ REND SA PROMESSE, ET CE N'EST PAS DÉCORATIF. L'ordonnanceur des écritures de carte
    // appelait fini() juste après l'appel, sans attendre : il croyait donc l'écriture terminée
    // alors qu'elle venait de PARTIR. Sa garantie « une seule en vol, la dernière gagne » ne
    // s'appliquait qu'à l'ordre des APPELS, pas à celui des écritures — plusieurs PATCH pouvaient
    // voler ensemble, et une position ancienne atterrir après une récente.
    function presentContent(content){ if(!PRES)return Promise.resolve();
      var f=fileEcritures(); if(!f) return envoyerContenu(content);
      return f.poser('content',function(){ return envoyerContenu(content); }); }
    function envoyerContenu(content){ if(!PRES)return Promise.resolve(); var h={'Content-Type':'application/json'}; var tk=appToken(); if(tk) h['Authorization']='Bearer '+tk;
      return Player.live.fetchBorne('/api/doc',{method:'POST',headers:h,body:JSON.stringify({action:'present-content',slug:PRES.slug,control:PRES.control,content:content})})
        .then(function(r){ if(r&&r.ok)diffuserEtat(); })
        .catch(function(){}); }
    function showMap(){ if(!PRES||!window.Map3DD)return; var wrap=document.getElementById('mapWrap'); if(wrap&&wrap.classList.contains('on')){ Map3DD.enter(null,true,presentContent); return; } var init=Player.presentation.initialMapContent(); presentContent(init); Map3DD.enter(init,true,presentContent); }
    function hideMap(){ if(!window.Map3DD)return; Map3DD.exit(); presentContent(null); }
    // Mode INTÉGRÉ : la page hôte délègue sa barre de titre à celle-ci. On lui dit
    // qu'on est là — sans cette poignée de main elle ne peut pas savoir si la croix
    // existe (visionneuse d'une version antérieure) et garde la sienne par sécurité.
    // Le format du fil, le targetOrigin et la validation vivent dans player/src/bridge.ts.
    // ⚠️ L ECOUTE DE chrome (#596) S INSCRIT AVANT L ANNONCE. Le contrat dit a l hote d envoyer apres
    // embed-ready ; inscrite au demarrage (une fois pdf.js charge, donc apres l annonce), elle perdait le
    // chrome d un hote qui repondait aussitot — vu dans Chrome le 11/11, pas dans le banc, ou pdf.js
    // arrivait instantanement. La barre est deja dans le DOM : rien n attend le document pour l appliquer.
    // theme (0.1.191) : l ambiance change en place — recharger le cadre rouvrirait le document et le compterait deux fois.
    if(CFG.lecture) Player.bridge.onHostMessage(function(m){ if(m.type==='chrome') appliquerChrome(m); else if(m.type==='theme') document.body.classList.toggle('g-sombre',m.theme==='dark'); });
    if(CFG.embedded){
      Player.bridge.sendToHost({type:'embed-ready'});
      var _xb=document.getElementById('embedCloseBtn');
      if(_xb) _xb.addEventListener('click',function(){ Player.bridge.sendToHost({type:'close'}); });
      // Échap ferme aussi : dans une surimpression, c'est le geste attendu.
      // ⚠️ MAIS D'ABORD CE QUI EST OUVERT PAR-DESSUS LA PAGE. Avec le menu « ⋯ » ou le panneau de partage
      // ouvert, Échap fermait le LECTEUR entier : l'hôte recevait close et retirait le cadre (constaté
      // le 11/11/2026 chez un hôte dont le menu porte désormais ses propres actions, #596). Comme partout,
      // une première frappe referme le menu, la suivante le lecteur.
      document.addEventListener('keydown',function(e){ if(e.key==='Escape'){ if(fermerCeQuiEstOuvert()) return; Player.bridge.sendToHost({type:'close'}); } });
    } else {
      // Hors cadre, rien à fermer d'autre : Échap referme seulement le menu ou le panneau ouvert.
      document.addEventListener('keydown',function(e){ if(e.key==='Escape') fermerCeQuiEstOuvert(); });
    }
    // Le menu « ⋯ » (les deux gabarits, et sa feuille du bas sur mobile) et le panneau de partage d'un lien
    // tracé : les deux seuls éléments qui se posent PAR-DESSUS la page et se referment d'un clic dehors.
    function fermerCeQuiEstOuvert(){
      var ouverts=document.querySelectorAll('#barMenu.open,#pop.open');
      for(var i=0;i<ouverts.length;i++) ouverts[i].classList.remove('open');
      // La recherche (#612) se referme comme le menu : une frappe pour elle, la suivante pour le lecteur.
      var fr=document.getElementById('gFind'), rechOuverte=!!(fr&&fr.classList.contains('open'));
      if(rechOuverte) fermerRecherche();
      // Le sommaire (#612, L6b), de meme : une frappe pour lui, la suivante pour le lecteur.
      var sommOuvert=!!somm.ouvert;
      if(sommOuvert) fermerSommaire();
      // Le panneau du direct (13/11), de même — et le focus revient à « En direct », d où il était parti.
      var directOuvert=panneauDirectOuvert();
      if(directOuvert){ fermerPanneauDirect(); var _dbf=document.getElementById('gDirectBtn'); try{ if(_dbf) _dbf.focus(); }catch(e){} }
      return ouverts.length>0||rechOuverte||sommOuvert||directOuvert;
    }
    if(CFG.preview){
      // « Partager » et « Fermer » délégués à l'app (postMessage). « Présenter » géré localement.
      var _sb=document.getElementById('shareBtn'); if(_sb) _sb.addEventListener('click',function(){ Player.bridge.sendToHost({type:'share'}); });
      // Fermer le viewer NE clôture PAS la présentation (elle reste reprenable via le panneau « Présentations
      // en direct »). Seul « Terminer » (pbarEnd) coupe la vue de l'audience. Sans reprise sous 3 min → auto-purge.
      var _cb=document.getElementById('closeBtn'); if(_cb) _cb.addEventListener('click',function(){ Player.bridge.sendToHost({type:'close'}); });
      var _pb=document.getElementById('presentBtn'); if(_pb) _pb.addEventListener('click',surPresenter);
      var _co=document.getElementById('pbarCopy'); if(_co) _co.addEventListener('click',function(){ var l=document.getElementById('pbarLink'); try{ l.select(); }catch(e){} try{ navigator.clipboard.writeText(l.value); _co.textContent='Copié !'; setTimeout(function(){_co.textContent='Copier';},1400); }catch(e){} });
      var _iv=document.getElementById('pbarInvite'); if(_iv) _iv.addEventListener('click',function(){ if(PRES){ Player.bridge.sendToHost({type:'present-invite',slug:PRES.slug}); } });
      var _en=document.getElementById('pbarEnd'); if(_en) _en.addEventListener('click',endPresent);
      // Bandeau Présenter : repli manuel (clic « En direct ») + repli AUTO au scroll du document (s'il est déplié).
      var _pt=document.getElementById('pbarToggle'); if(_pt) _pt.addEventListener('click',function(e){ e.stopPropagation(); var pb=document.getElementById('pbar'); if(pb)pb.classList.toggle('min'); });
      // Le repli au défilement est celui de la pilule du bas ; le panneau du gabarit « lecture » ne couvre pas la
      // page qu'on fait défiler — et replié, il cacherait jusqu'à « Terminer ».
      if(scrollEl&&!CFG.lecture) scrollEl.addEventListener('scroll',function(){ var pb=document.getElementById('pbar'); if(pb&&pb.style.display!=='none'&&!pb.classList.contains('min')) pb.classList.add('min'); },{passive:true});
      var _db=document.getElementById('gDirectBtn'); if(_db) _db.addEventListener('click',function(e){ e.stopPropagation(); if(panneauDirectOuvert()) fermerPanneauDirect(); else ouvrirPanneauDirect(); });
      if(CFG.lecture){ marquerGestesHote(); if(_en) _en.textContent='Terminer la présentation'; var _pbp=document.getElementById('pbar'); if(_pbp) _pbp.addEventListener('click',function(e){ e.stopPropagation(); });
        document.addEventListener('click',function(){ if(panneauDirectOuvert()) fermerPanneauDirect(); }); }
      // Passer la main : le bandeau demande à l'app d'ouvrir le sélecteur de membre (le transfert exige le JWT).
      var _ho=document.getElementById('pbarHandover'); if(_ho) _ho.addEventListener('click',function(){ if(PRES){ Player.bridge.sendToHost({type:'present-handover',slug:PRES.slug}); } });
      // Changer de document : l'app ouvre le sélecteur (bibliothèque Documents, réservé aux membres) sans couper la session.
      // Dans le gabarit « lecture », quand l hote a declare des onglets, ce sont eux, les documents : le bouton y mene
      // (le panneau se ferme, le focus va au premier onglet qui n est pas l ouvert) plutot que de demander un selecteur.
      var _sw=document.getElementById('pbarSwitch'); if(_sw) _sw.addEventListener('click',function(){ if(!PRES)return;
        if(CFG.lecture&&ongletsDeLHote().length){ basculerDocuments(); return; }
        Player.bridge.sendToHost({type:'present-switch',slug:PRES.slug}); });
      // Carte live : afficher une carte (recherche + pan/zoom synchronisés) / revenir au document.
      var _mp=document.getElementById('pbarMap'); if(_mp) _mp.addEventListener('click',showMap);
      var _mb=document.getElementById('mapBack'); if(_mb) _mb.addEventListener('click',hideMap);
      // Reprise d'une présentation existante (depuis le panneau « Présentations en direct ») → prioritaire.
      if(CFG.resumeSlug){ setTimeout(function(){ resumePresent(CFG.resumeSlug); }, 200); }
      // Ouverture « Présenter » depuis le menu Documents → démarre tout de suite.
      else if(CFG.autoPresent){ setTimeout(startPresent, 120); }
      // Le transfert a réussi côté app → je cesse de piloter localement sans clôturer.
      // Transfert confirmé : on cesse de piloter ET on retire la présence (untrack) AVANT de laisser l'app fermer
      // le viewer → pas de présence fantôme. On rend la main à l'app (present-left) une fois nettoyé.
      Player.bridge.onHostMessage(function(m){ if(m.type==='handover-done'){ stopPilotingLocally(); setTimeout(function(){ Player.bridge.sendToHost({type:'present-left'}); }, 120); } else if(m.type==='present-attach'){ attachPresent(m.slug,m.control); } });
    } else {
      try{ wireShare(); }catch(e){}
    }
    // LA CAUSE, QUAND LE SERVEUR L'A DITE. Un 404 (ou 410) n'est pas une panne passagère : le fichier n'est plus à cette
    // adresse — vu le 28/11/2026 sur sept plans de lots publiés par leur éditeur sans fichier derrière. pdf.js le dit par
    // status (ResponseException, v4 et après) ou par le nom de l'erreur (MissingPDFException, avant) ; une image ne dit
    // rien (onerror sans statut), et l'on garde alors la phrase générale plutôt que de deviner.
    function causeDeLEchec(e){
      if(e&&(e.status===404||e.status===410||e.missing===true||e.name==='MissingPDFException')) return "Ce document n'est plus disponible à cette adresse.";
      return "Impossible d'afficher ce document.";
    }
    // opts.reessayer === false : un échec qu'un nouvel essai ne changerait pas (dépendance refusée) — pas de bouton.
    function loadError(m,opts){
      var l=document.getElementById('lpct'); if(l){ l.textContent=m; l.className='lerr'; } var b=document.getElementById('lbar'); if(b)b.style.display='none';
      document.body.setAttribute('data-echec','');
      // « Réessayer » : un seul bouton, quel que soit le nombre d'échecs — il relance le chargement entier (render).
      if(l&&!(opts&&opts.reessayer===false)&&!document.getElementById('lretry')){
        var r=document.createElement('button'); r.type='button'; r.id='lretry'; r.className='lretry'; r.textContent='Réessayer';
        r.addEventListener('click',reprendreLeChargement);
        l.parentNode.insertBefore(r,l.nextSibling);
      }
    }
    function reprendreLeChargement(){
      document.body.removeAttribute('data-echec');
      var r=document.getElementById('lretry'); if(r&&r.parentNode) r.parentNode.removeChild(r);
      var l=document.getElementById('lpct'); if(l){ l.textContent='Chargement…'; l.className='lpct'; }
      var b=document.getElementById('lbar'); if(b){ b.style.display=''; b.classList.add('idle'); }
      var f=document.getElementById('lbarFill'); if(f) f.style.width='';
      render();
    }
    function hideLoader(){ var l=document.getElementById('load'); if(l&&!l.classList.contains('hide')){ l.classList.add('hide'); setTimeout(function(){ if(l.parentNode) l.parentNode.removeChild(l); },450); } }
    // (Ici vivait « if(!window.pdfjsLib) return » — sentinelle de l'époque où pdf.js entrait par
    // une balise AVANT ce script. La bibliothèque s'importe désormais dans le boot lui-même : la
    // garde ne protégeait plus rien et faisait sortir la visionneuse ENTIÈRE, sans un mot — vu à
    // la sonde du banc : zéro requête d'actif, zéro erreur, zéro document.)
    function start(){
      // Ouverture journalisée, chrono lancé, écouteurs de visibilité / focus / inactivité posés.
      // ⚠️ SAUF D'AVANCE : un document préparé et jamais montré ne doit compter ni ouverture, ni seconde, ni page.
      lecteurPret=true; if(!enPreparation) lancerLaMesure();
      document.getElementById('zin').addEventListener('click',function(){ setZoom(zoom+0.2); });
      document.getElementById('zout').addEventListener('click',function(){ setZoom(zoom-0.2); });
      document.getElementById('rotL').addEventListener('click',function(){ tournerDe(-1); });
      document.getElementById('rotR').addEventListener('click',function(){ tournerDe(1); });
      document.getElementById('vignBtn').addEventListener('click',basculerVignettes);
      document.addEventListener('keydown',clavierDeLecture);
      var _pgb=document.getElementById('pg'); if(_pgb) _pgb.addEventListener('click',demanderPage);
      var _np=document.getElementById('navPrev'), _nn=document.getElementById('navNext');
      if(_np) _np.addEventListener('click',function(){ compter('fleches'); avancer(-1); });
      if(_nn) _nn.addEventListener('click',function(){ compter('fleches'); avancer(1); });
      var _pp=document.getElementById('pillPrev'), _pn=document.getElementById('pillNext'), _fb=document.getElementById('fitBtn');
      if(_pp) _pp.addEventListener('click',function(){ compter('fleches'); avancer(-1); });
      if(_pn) _pn.addEventListener('click',function(){ compter('fleches'); avancer(1); });
      if(_fb) _fb.addEventListener('click',basculerAjustement);
      if(CFG.lecture) veiller();
      if(CFG.lecture) initRecherche();
      if(CFG.lecture) initSommaire();
      if(vignIn){
        var desarmer=function(){ vignSuivi=false; };
        vignIn.addEventListener('wheel',desarmer,{passive:true});
        vignIn.addEventListener('pointerdown',desarmer,{passive:true});
        vignIn.addEventListener('keydown',function(e){ if(e.key==='ArrowDown'||e.key==='ArrowUp') vignSuivi=false; },{passive:true});
      }
      // Un document d une seule page, ou une image : le panneau n aurait rien a montrer.
      if(IS_IMG){ var vb=document.getElementById('vignBtn'); if(vb) vb.style.display='none'; }
      brancherZoomAuGeste();
      scrollEl.addEventListener('scroll',planifierPages,{passive:true});
      if(vignIn) vignIn.addEventListener('scroll',planifierVignettes,{passive:true});
      render();
    }
    // ── ZOOM AU GESTE : apercu immediat, reconstruction differee ─────────────────────────────────
    //
    // ⚠️ POURQUOI LE PINCEMENT ZOOMAIT L ECRAN ENTIER : PERSONNE N ECOUTAIT. Sur trackpad, un pincement
    // n est pas un evenement tactile — le navigateur l envoie comme un wheel portant ctrlKey. Aucun
    // ecouteur ici ne le lisait, donc le navigateur appliquait son defaut, que la balise viewport
    // autorise explicitement. Ce n etait pas un reglage manquant, c etait un silence.
    //
    // ⚠️ ET LE DEFAUT ETAIT PLUS LARGE QUE LE CONFORT : sous 860 px la barre replie le bloc de zoom.
    // Sur mobile le pincement est donc le SEUL geste qu un lecteur tente — et il deformait toute
    // l interface. Ce bloc ne rajoute pas une commodite, il repare le seul zoom jamais essaye.
    //
    // ⚠️ EN DEUX TEMPS, PARCE QU UN SEUL NE TIENT PAS. build() vide le conteneur, annule les rendus en
    // vol et recree toutes les pages : juste pour un clic, ruineux pour un pincement qui produit des
    // dizaines d evenements par seconde. Pendant le geste on ne pose qu une transformation CSS ; la
    // reconstruction arrive UNE fois, quand les doigts s arretent.
    //
    // Note de forme : ce script vit dans un litteral de gabarit — pas d accent grave ici.
    var geste=null, tGeste=null;
    var DELAI_CONFIRMATION=180;   // ms de silence avant de reconstruire

    function majEtiquetteZoom(){ var l=document.getElementById('zlbl'); if(l)l.textContent=Math.round(zoom*100)+'%'; }

    // LE POINT VISE SE RETIENT PAR SA PAGE : son numero, et la place du point dans elle. Une fraction du document
    // entier derivait (les marges et les ecarts ne grandissent pas), et oubliait en largeur qu une page plus etroite
    // que le cadre y est centree : zoomer pres d un bord ramenait vers le centre (28/12/2026).
    function viserPoint(cx,cy){
      var sr=scrollEl.getBoundingClientRect(), y=cy-sr.top+scrollEl.scrollTop, n=1;
      if(onePage) n=cur||1;
      else if(numPages>1){ var g=geoPages(); n=Player.viewer.fenetreVirtuelle({debutVisible:y,hauteurVisible:0,hauteurElement:g.hauteurElement,ecart:g.ecart,decalageHaut:g.decalageHaut,total:numPages,marge:0,colonne:g.colonne}).debut; }
      var b=boitePage(n);
      return { n:n, x:cx-sr.left+scrollEl.scrollLeft-b.gauche, y:y-b.haut, l:b.largeur, h:b.hauteur };
    }
    // La page n dans le contenu defilable, a la geometrie courante : calculee, jamais relue a travers l apercu.
    function boitePage(n){
      var w=Math.round(targetWidth()), h=hauteurDe(n), cw=scrollEl.clientWidth, ch=scrollEl.clientHeight;
      // En mode une page rien ne defile : elle est centree dans ce que la marge basse lui laisse.
      if(onePage) return { gauche:(cw-w)/2, haut:(ch-(parseFloat(pagesEl.style.paddingBottom)||0)-h)/2, largeur:w, hauteur:h, contenuL:cw, contenuH:ch };
      var contenuL=Math.max(cw,w+2*(CFG.lecture?8:14)), haut=Player.viewer.positionDe(n,geoPages());
      var contenuH=Player.viewer.positionDe(numPages,geoPages())+hauteurDe(numPages)+HAUT_PAGES+reserveSeule;
      if(pageSeule()&&contenuH<ch){ haut+=(ch-contenuH)/2; contenuH=ch; }
      return { gauche:(contenuL-w)/2, haut:haut, largeur:w, hauteur:h, contenuL:contenuL, contenuH:contenuH };
    }
    // Ou sera la page visee au zoom z, le point retenu se trouvant sous (cx,cy) ? L apercu et la reconstruction
    // passent tous deux ici : ce que les doigts voient est ce que le relachement pose.
    function placerPoint(v,z,cx,cy){
      var sr=scrollEl.getBoundingClientRect(), avant=zoom, b;
      zoom=z; try{ b=boitePage(v.n); } finally{ zoom=avant; }
      return { b:b,
        x:Player.viewer.defilementVise({matiere:b.gauche+Player.viewer.reporterPoint(v.x,v.l,b.largeur),point:cx-sr.left,contenu:b.contenuL,cadre:scrollEl.clientWidth}),
        y:Player.viewer.defilementVise({matiere:b.haut+Player.viewer.reporterPoint(v.y,v.h,b.hauteur),point:cy-sr.top,contenu:b.contenuH,cadre:scrollEl.clientHeight}) };
    }
    // L apercu pose la page visee exactement la ou la reconstruction la mettra. Origine en haut a gauche : le
    // deplacement se lit alors directement, page d arrivee moins page de depart agrandie.
    function poserApercu(){
      var g=geste, z=Player.viewer.borneZoom(g.depart*g.facteur), a=placerPoint(g.vise,z,g.cx,g.cy), b=boitePage(g.vise.n), f=a.b.largeur/b.largeur;
      pagesEl.style.transformOrigin='0 0';
      pagesEl.style.transform='translate('+(a.b.gauche-a.x+scrollEl.scrollLeft-f*b.gauche)+'px,'+(a.b.haut-a.y+scrollEl.scrollTop-f*b.haut)+'px) scale('+f+')';
      pagesEl.style.willChange='transform';
    }
    function retirerApercu(){ pagesEl.style.transform=''; pagesEl.style.transformOrigin=''; pagesEl.style.willChange=''; }
    function commencerGeste(cx,cy){ retirerApercu(); geste={vise:viserPoint(cx,cy),cx:cx,cy:cy,depart:zoom,facteur:1}; }
    function finirGeste(){ var g=geste; if(g) confirmerZoom(Player.viewer.borneZoom(g.depart*g.facteur),g.cx,g.cy,g.vise); }

    // ⚠️ LES PAGES DEJA DESSINEES RESTENT A L ECRAN JUSQU AU NOUVEAU DESSIN. build() vide tout, et pdf.js met des
    // dizaines de millisecondes a redessiner : chaque zoom passait par des pages blanches — le scintillement signale
    // sur Safari. On prend donc le dessin de chaque page, on l etire a la nouvelle taille, et renderPage le retire
    // quand le net est pret. Un par page au plus : un geste enchaine sur un dessin inacheve garde l ancien.
    var gardes=null;
    function garderDessins(){
      gardes=Object.create(null);
      [].slice.call(pagesEl.querySelectorAll('.page')).forEach(function(el){
        var n=+el.dataset.p, d=el.querySelector('.garde')||(rendered[n]?el.querySelector(IS_IMG?'img':'canvas'):null);
        if(d) gardes[n]=d;
      });
    }
    function poserGarde(el,n){ var d=gardes&&gardes[n]; if(!d) return; delete gardes[n]; d.className='garde'; d.setAttribute('aria-hidden','true'); d.removeAttribute('role'); el.appendChild(d); }
    // Safari compte la memoire des canvas meme detaches : on la rend tout de suite, sans attendre le ramasse-miettes.
    function jeterDessin(d){ if(!d) return; if(d.parentNode) d.parentNode.removeChild(d); if(d.tagName==='CANVAS'){ d.width=0; d.height=0; } }

    // Le point de passage unique : boutons, molette, trackpad et doigts finissent tous ici.
    function confirmerZoom(apres,cx,cy,vise){ compter('zoom');
      clearTimeout(tGeste); tGeste=null; geste=null;
      if(apres===zoom){ retirerApercu(); majEtiquetteZoom(); return; }
      // ⚠️ if(pdfDoc) SEUL LAISSAIT LES IMAGES SANS ZOOM. Le commentaire de renderImage annonce que
      // « tout le chrome — loader, zoom, plein ecran… — fonctionne tel quel » : c etait faux pour le
      // zoom, pdfDoc restant nul sur une image. Le defaut passait inapercu tant que le zoom tenait a
      // deux boutons ; intercepter le pincement sans le corriger aurait AVALE le geste sur ces
      // documents, donc fait pire qu avant.
      var pret=!!(pdfDoc||IS_IMG), cible=pret?placerPoint(vise||viserPoint(cx,cy),apres,cx,cy):null;
      zoom=apres; majEtiquetteZoom();
      if(zoom>1) passerALOriginal();
      if(!pret){ retirerApercu(); return; }
      garderDessins();
      build();
      // Au pixel : Safari TRONQUE un defilement fractionnaire, et chaque cran perdait un peu, toujours du meme cote.
      scrollEl.scrollLeft=Math.round(cible.x); scrollEl.scrollTop=Math.round(cible.y);
      // Tout de suite, pas a l image suivante : loin dans le document, les pages de cet endroit n existent pas encore.
      reconcilierPages(false);
      // Une image se repose dans la foulee : tournee, etiree par la feuille, elle se deformerait le temps d une image.
      if(IS_IMG){ var pi=pagesEl.querySelector('.page'); if(pi) renderPage(1,pi); }
      for(var k in gardes) jeterDessin(gardes[k]);
      gardes=null;
    }

    // Les boutons visent le centre du cadre. Ils heritent donc de l ancrage, et la derive qu ils avaient
    // deja — les pages changent de largeur, le defilement reste en pixels — disparait.
    function setZoom(z){
      var sr=scrollEl.getBoundingClientRect();
      confirmerZoom(Player.viewer.clampZoom(z), sr.left+scrollEl.clientWidth/2, sr.top+scrollEl.clientHeight/2);
    }

    function brancherZoomAuGeste(){
      // A. TRACKPAD ET CTRL+MOLETTE. NON PASSIF, et c est la ligne qui compte : wheel est passif par
      // defaut sur les navigateurs recents, et un ecouteur passif voit son preventDefault IGNORE —
      // l ecran zoomerait quand meme, en silence.
      scrollEl.addEventListener('wheel',function(e){
        if(!e.ctrlKey)return;
        e.preventDefault();
        if(!geste) commencerGeste(e.clientX,e.clientY);
        // Exponentielle plutot que lineaire : le geste devient symetrique — pincer puis ecarter d autant
        // revient exactement au zoom de depart, ce qu une addition ne donne pas.
        geste.facteur*=Math.exp(-e.deltaY/180);
        poserApercu();
        // La molette n a pas de fin declaree : le silence en tient lieu.
        clearTimeout(tGeste);
        tGeste=setTimeout(finirGeste,DELAI_CONFIRMATION);
      },{passive:false});

      // B. SAFARI. Ses evenements de geste ne sont pas standard mais sont les seuls disponibles la-bas ;
      // sans le preventDefault du gesturestart, Safari zoome la page avant nous.
      // ⚠️ SUR IPHONE LES DEUX CHEMINS ARRIVENT ENSEMBLE, ces evenements et les pointeurs du C. Les doigts menent, eux
      // seuls disent ou est leur milieu a chaque instant ; ici on ne fait plus que retenir le zoom de page.
      if('ongesturestart' in window){
        scrollEl.addEventListener('gesturestart',function(e){ e.preventDefault(); if(nDoigts) return; clearTimeout(tGeste); commencerGeste(e.clientX,e.clientY); },{passive:false});
        scrollEl.addEventListener('gesturechange',function(e){ e.preventDefault(); if(nDoigts||!geste) return; geste.facteur=e.scale||1; poserApercu(); },{passive:false});
        scrollEl.addEventListener('gestureend',function(e){ e.preventDefault(); if(nDoigts) return; finirGeste(); },{passive:false});
      }

      // C. TACTILE A DEUX DOIGTS. On ne prend la main qu a DEUX pointeurs : un seul doigt reste le
      // defilement du navigateur, qui le fait mieux que nous et sans a-coups.
      var doigts=Object.create(null), nDoigts=0, ecart0=0;
      function ecartEtMilieu(){
        var a=null,b=null;
        for(var k in doigts){ if(!a)a=doigts[k]; else { b=doigts[k]; break; } }
        if(!a||!b)return null;
        var dx=a.x-b.x, dy=a.y-b.y;
        return { d:Math.sqrt(dx*dx+dy*dy), cx:(a.x+b.x)/2, cy:(a.y+b.y)/2 };
      }
      scrollEl.addEventListener('pointerdown',function(e){
        if(e.pointerType!=='touch')return;
        // ⚠️ UN DOIGT LEVE PEUT NE JAMAIS NOUS ETRE DIT. Relacher le premier redessine les pages, et le second se levait
        // sur une page retiree du document : son pointerup ne remontait plus jusqu ici, il restait compte, et plus aucun
        // pincement ne repondait (iPhone, 28/12/2026). D ou la capture des deux doigts ; et le premier doigt d un geste
        // (isPrimary) dit qu aucun autre n est pose : on repart de zero, quoi qu on ait manque avant.
        if(e.isPrimary){ doigts=Object.create(null); nDoigts=0; ecart0=0; }
        if(!doigts[e.pointerId]) nDoigts++;
        doigts[e.pointerId]={x:e.clientX,y:e.clientY};
        if(nDoigts===2){ for(var id in doigts){ try{ scrollEl.setPointerCapture(+id); }catch(x){ /* doigt deja parti */ } } var m=ecartEtMilieu(); if(m&&m.d>0){ ecart0=m.d; clearTimeout(tGeste); commencerGeste(m.cx,m.cy); } }
      },{passive:true});
      scrollEl.addEventListener('pointermove',function(e){
        if(e.pointerType!=='touch'||!doigts[e.pointerId])return;
        doigts[e.pointerId]={x:e.clientX,y:e.clientY};
        if(nDoigts!==2||!geste||!ecart0)return;
        var m=ecartEtMilieu(); if(!m)return;
        e.preventDefault();
        geste.facteur=m.d/ecart0; geste.cx=m.cx; geste.cy=m.cy;
        poserApercu();
      },{passive:false});
      // ⚠️ touch-action LAISSE LE DEFILEMENT AU NAVIGATEUR, A DEUX DOIGTS AUSSI : il faisait glisser le document sous
      // l apercu, ou reprenait le geste en route (pointercancel). Annuler l evenement tactile le lui retire.
      ['touchstart','touchmove'].forEach(function(nom){ scrollEl.addEventListener(nom,function(e){ if(e.touches&&e.touches.length>1&&e.cancelable) e.preventDefault(); },{passive:false}); });
      // ⚠️ ON CONFIRME DES QU IL NE RESTE QU UN DOIGT, pas quand ils sont tous partis : un lecteur qui
      // leve un doigt et garde l autre pose continue a lire, et l apercu resterait fige sur une
      // transformation que rien ne viendrait plus confirmer.
      function doigtLeve(e){
        if(e.pointerType!=='touch'||!doigts[e.pointerId])return;
        delete doigts[e.pointerId]; nDoigts=Math.max(0,nDoigts-1);
        if(nDoigts<2&&geste&&ecart0){ ecart0=0; finirGeste(); }
      }
      scrollEl.addEventListener('pointerup',doigtLeve,{passive:true});
      scrollEl.addEventListener('pointercancel',doigtLeve,{passive:true});
    }
    // ⚠️ UN REFUS ARRÊTE LE LECTEUR, et les deux replis plus doux ont été MESURÉS avant d'être
    // écartés — pas jugés sur leur mine :
    //
    //   • rendre l'URL distante : pdf.js l'enveloppe LUI-MÊME dans un blob de même origine, et le
    //     code non vérifié s'exécute. C'était le comportement livré : l'empreinte ne servait à rien ;
    //   • laisser la valeur vide : pdf.js DÉDUIT une adresse par défaut depuis sa propre position
    //     sur le CDN, et le charge quand même.
    //
    // Les deux annulaient la vérification EN SILENCE, et aucun raisonnement ne l'aurait dit : il a
    // fallu regarder les workers réellement créés. Il ne reste qu'une sortie honnête — ne pas
    // afficher, et le dire. Un document qu'on ne rend pas se voit ; un document rendu par du code
    // qu'on n'a pas vérifié, non.
    //
    // Le drapeau posé sur la fenêtre permet au banc d'EXIGER le refus, au lieu de constater une
    // absence de rendu qui aurait dix causes.
    // ⚠️ ON NE FERME QUE CE QUI DÉPEND DU WORKER. Le premier correctif gatait la mise en route du
    // lecteur ENTIER — or elle sert aussi au chemin IMAGE, qui n appelle pdf.js à aucun moment. Un
    // worker invérifiable empêchait donc d afficher un PNG : une porte fermée sur une pièce que le
    // code refusé ne pouvait pas atteindre.
    //
    // ⚠️ PAS D ACCENT GRAVE ICI : ce commentaire vit dans le gabarit de la page, un accent grave y
    // ferme la chaîne. Troisième fois aujourd hui.
    //
    // Trouvé par le harnais de l hôte, pas ici : son essai d assistant a cessé de démarrer, et j ai
    // d abord diagnostiqué un artefact de jsdom. Corriger le harnais aurait masqué le défaut.
    //
    // Le refus reste ENTIER pour un PDF, là où le worker s exécute.
    function refuserWorker(){
      window.__workerRefuse=1;
      if(IS_IMG){ start(); return; }
      // Pas de « Réessayer » : la bibliothèque refusée le serait encore, et relancer appellerait un pdf.js absent.
      loadError("Document non affiche : une dependance n a pas pu etre verifiee.",{reessayer:false});
    }
    // La bibliothèque vient de NOTRE origine, en module ES : l'import qui échoue est un échec de
    // NOTRE serveur — même refus fermé qu'avant (l'image, elle, n'a pas besoin du worker).
    try{
      import(CFG.pdfjs).then(function(m){
        window.pdfjsLib=m;
        pdfjsLib.GlobalWorkerOptions.workerSrc=CFG.pdfjsWorker;
        start();
      }).catch(refuserWorker);
    }catch(e){ refuserWorker(); }
    // Bord à bord en une-page mobile : chaque millimètre compte, surtout pour un PDF paysage.
    function baseWidth(){ var pad=(onePage&&window.innerWidth<=820)?0:(CFG.lecture?16:30); return (scrollEl.clientWidth||900)-pad; }
    // Hauteur du document OCCULTÉE par la bottom sheet du bot (mobile, état compagnon) : la page une-page se
    // re-fit dans l'espace VISIBLE au-dessus — le prospect voit la page ET la conversation en même temps.
    // 0 sur desktop (panneau latéral), sheet réduite, ou état plein (doc en pause derrière le scrim).
    function isLand(){ return window.matchMedia&&matchMedia('(orientation: landscape) and (max-height: 520px)').matches; } // téléphone tenu en paysage
    function botOverlap(){ if(window.innerWidth>820)return 0; var p=document.getElementById('botc'); if(!p||p.classList.contains('min')||document.body.classList.contains('botsheet-c'))return 0;
      try{ var r=p.getBoundingClientRect(), s=scrollEl.getBoundingClientRect(); return Math.max(0,s.bottom-r.top); }catch(e){ return 0; } }
    // Largeur cible d'une page. En mode « une seule page » on la borne par la HAUTEUR dispo (moins la sheet) →
    // la page tient entièrement dans le cadre visible. Sinon largeur classique (défilement vertical).
    // Bande basse du mode barre : hauteur RÉELLE occupée par le bandeau (+ son décalage 26px). Sert au
    // centrage (padding-bottom) ET au fit (avec 20px de respiration en plus) → marges symétriques ~24px
    // au-dessus du document et entre le document et le bandeau (avant : collé en haut, tout le vide en bas).
    function capReserve(){ if(!document.body.classList.contains('deskcap'))return 0;
      var dc=document.getElementById('dcap'); var bh=(dc&&dc.offsetHeight)||0; return Math.max(112,bh+26); }
    // En barre, le header est en position:fixed (il RECOUVRE le haut) → on réserve aussi sa hauteur
    // (padding-top 58px en CSS) pour que la page ne passe jamais dessous : band+54 = 58 haut + 20 bas + marge.
    function onePageReserve(){ var band=capReserve(); return document.body.classList.contains('botplayer')?(document.body.classList.contains('vsplit')?Math.round(window.innerHeight*0.38)+70:(isLand()?12:260)):(band?band:(document.body.classList.contains('deskaudio')?4:0)); }
    // La géométrie (bornes, respiration, seuil d'abandon) vit dans player/src/viewer.ts ; ici on ne
    // fournit que les MESURES, seules choses que le DOM connaisse.
    // ⚠️ LA PROPORTION EFFECTIVE GOUVERNE LE SUIVI DE LECTURE, PAS SEULEMENT L AFFICHAGE. Elle fixe la
    // hauteur des gabarits poses AVANT rendu ; ces gabarits fixent la longueur du document ; cette
    // longueur decide de la page que l observateur d intersection appelle « courante » ; et c est cette
    // page-la que le suivi enregistre. Une proportion non tournee a 90 degres fausse donc les
    // statistiques d un partage, en silence et sans rien casser a l ecran.
    function aspectEffectif(){ return Player.viewer.aspectApresRotation(firstAspect,rot); }
    function targetWidth(){ return largeurA(zoom,onePage); }
    function largeurA(z,une){ return Player.viewer.fitWidth({containerWidth:baseWidth(),containerHeight:scrollEl.clientHeight,zoom:z,onePage:une,aspect:firstAspect,rotation:rot,overlap:botOverlap(),reserve:onePageReserve()+reservePastille(),ajustement:ajust,largeurMax:plafond,respiration:CFG.lecture?16:undefined}); }
    // ⚠️ LA PASTILLE DU GABARIT LECTURE FLOTTE SUR LE BAS DU CADRE : sans cette reserve, la « page entiere »
    // avait ses 50 derniers pixels sous la pastille tant qu elle etait visible — mesure dans Chrome le 11/11
    // (page jusqu a 706 px dans un cadre de 712, pastille de 708 a 750 dans la fenetre). Hauteur reelle,
    // pas une constante : la pastille grandit avec la police de l utilisateur.
    function reservePastille(){ if(!CFG.lecture||ajust!=='page')return 0; var g=document.getElementById('gPill'); if(!g||document.body.classList.contains('g-nav'))return 0; var r=g.getBoundingClientRect(), sr=scrollEl.getBoundingClientRect(); return Math.max(0,Math.round(sr.bottom-r.top)); }
    // IMAGE — la visionneuse ne savait lire QUE du PDF (pdf.js). Une axonométrie en .jpg
    // partait donc dans getDocument() et échouait sur « structure invalide ».
    // Elle devient une page unique : tout le chrome — loader, zoom, plein écran, Partager,
    // Télécharger, suivi de consultation — est générique et fonctionne tel quel.
    function renderImage(){
      var img=new Image();
      img.onload=function(){
        numPages=1; window.__n=1; T.setPageCount(1);
        firstAspect=(img.naturalHeight||1)/(img.naturalWidth||1);
        var pg=document.getElementById('pg'); if(pg)pg.textContent='Page 1 / 1';
        imgSrc=src;
        poserAjustement();
        build();
        try{if(window.PlayerBot)window.PlayerBot.init(VIEWER);}catch(e){}
      };
      // ⚠️ SI LA VERSION D'AFFICHAGE MANQUE, L'ORIGINAL : un hôte qui n'en fabrique pas répond par une erreur ou par
      // l'original lui-même ; dans les deux cas le lecteur doit voir le document, pas un message.
      img.onerror=function(){ if(src!==CFG.fileUrl){ src=CFG.fileUrl; img.src=src; return; } loadError("Impossible d'afficher ce document."); };
      var src=CFG.affichage||CFG.fileUrl;
      img.src=src;
    }
    // AU ZOOM, L'ORIGINAL (variant=display). On le charge à côté, puis on change l adresse des images en place : le
    // navigateur garde la version d affichage à l écran tant que la nouvelle n est pas prête — aucun blanc, aucun saut.
    var originalDemande=false;
    function passerALOriginal(){
      if(originalDemande||!IS_IMG||!CFG.affichage||imgSrc===CFG.fileUrl) return;
      originalDemande=true;
      var o=new Image();
      o.onload=function(){ var avant=imgSrc; imgSrc=CFG.fileUrl; [].slice.call(pagesEl.querySelectorAll('img')).forEach(function(i){ if(i.getAttribute('src')===avant) i.src=imgSrc; }); };
      o.onerror=function(){ originalDemande=false; };
      o.src=CFG.fileUrl;
    }
    function render(){
      if(IS_IMG){ renderImage(); return; }
      // ATTENTION : UNE TACHE DE CHARGEMENT N ETAIT JAMAIS DETRUITE, NI BORNEE. Un document qui ne finit
      // jamais d arriver gardait ouverts son transfert et son worker jusqu a la fermeture de l onglet.
      // (Audit externe, 12/09.) Un delai global, et destroy() quand il expire ou qu une autre tache prend la place.
      if(tacheDoc){ try{ tacheDoc.destroy(); }catch(e){} tacheDoc=null; }
      clearTimeout(tChargement);
      var genDoc=++docGen;
      var task=pdfjsLib.getDocument({url:CFG.fileUrl,isEvalSupported:false,wasmUrl:CFG.pdfjsWasm});
      tacheDoc=task;
      tChargement=setTimeout(function(){ if(genDoc!==docGen)return; try{ task.destroy(); }catch(e){} if(tacheDoc===task) tacheDoc=null; loadError("Le document met trop longtemps a charger."); },DELAI_CHARGEMENT_MS);
      task.onProgress=function(p){ if(p&&p.total){ var pct=Math.max(8,Math.min(99,Math.round(p.loaded/p.total*100))); var bar=document.getElementById('lbar'); if(bar)bar.classList.remove('idle'); var f=document.getElementById('lbarFill'); if(f)f.style.width=pct+'%'; var l=document.getElementById('lpct'); if(l)l.textContent=pct+' %'; } };
      task.promise.then(function(pdf){
        if(genDoc!==docGen)return;      // une tache plus recente a pris la place
        clearTimeout(tChargement);
        pdfDoc=pdf; numPages=pdf.numPages; window.__n=pdf.numPages; T.setPageCount(pdf.numPages);
        try{ chargerSommaire(); }catch(e){}
        // Un document d une seule page : le panneau de vignettes n aurait rien a montrer.
        if(numPages<2){ var vb1=document.getElementById('vignBtn'); if(vb1) vb1.style.display='none'; }
        document.getElementById('pg').textContent='Page 1 / '+pdf.numPages;
        // LA PAGE DE DEPART (?page=N) : appliquee UNE fois, apres la premiere construction, et bornee au
        // nombre REEL de pages — le serveur ne le connait pas. Par restaurerPage : un geste du lecteur dans
        // les 30 ms la perime, comme tout autre report (cf. la course decrite plus bas).
        var allerDepart=function(){ if(CFG.page>1&&numPages>1) restaurerPage(Math.min(CFG.page,numPages)); };
        aspects=Object.create(null); versionTailles++; taillesNeuves=0;
        teintes=Object.create(null); teinteSomme=[0,0,0]; teinteN=0; try{ pagesEl.style.removeProperty('--attente'); }catch(e){}
        pdf.getPage(1).then(function(p){ var vp=p.getViewport({scale:1}); firstAspect=vp.height/vp.width; aspects[1]=firstAspect; poserAjustement(); build(); allerDepart(); try{if(window.PlayerBot)window.PlayerBot.init(VIEWER);}catch(e){} lireTailles(pdf,genDoc); })
          .catch(function(){ build(); allerDepart(); try{if(window.PlayerBot)window.PlayerBot.init(VIEWER);}catch(e){} });
      }).catch(function(e){ if(genDoc!==docGen)return; loadError(causeDeLEchec(e)); });
    }
    // ── FENETRE VIRTUELLE ────────────────────────────────────────────────────────────────────
    //
    // ATTENTION : LE PRESENTATEUR CREAIT UN ELEMENT PAR PAGE ET UN BOUTON PAR VIGNETTE, POUR TOUT LE
    // DOCUMENT. Le rendu des canvas etait deja paresseux et borne (fenetre glissante, budget de
    // pixels) ; les GABARITS, eux, etaient tous la. Mesure par un audit externe dans un Chrome
    // reel : 10 000 pages = ~70 000 noeuds, 50 000 pages = ~450 000, reconstruction au zoom 2,4 s.
    // Un document hostile n a pas besoin d etre lourd : il lui suffit d etre long.
    //
    // Le calcul de la fenetre est PUR et vit dans src/viewer.ts ; ici on ne fait que reconcilier
    // le DOM avec ce qu il decide. Les observateurs, l eviction des canvas et le rendu paresseux
    // restent exactement ce qu ils etaient : ils voient simplement moins d elements.
    //
    // Note de forme : ce script vit dans un litteral de gabarit — pas d accent grave ici.
    // UNE PAGE SEULE (une image, un plan) SE CENTRE EN HAUTEUR : collee en haut, elle laissait tout le vide dessous.
    function pageSeule(){ return !!CFG.lecture&&!onePage&&numPages===1; }
    var reserveSeule=0;   // la pastille flottante, sous une page seule : le centre se prend au-dessus d elle
    // Au zoom 1, quel que soit le zoom : l ecart ne bouge pas pendant qu on agrandit.
    function ecartVoulu(){ return CFG.lecture?Player.viewer.ecartEntrePages({hauteurCadre:scrollEl.clientHeight,hauteurElement:Math.round(Math.round(largeurA(1,false))*aspectEffectif()),decalageHaut:HAUT_PAGES,reserve:reservePastille()}):Player.viewer.ECART_PAGES; }
    function espaceur(id){ var s=document.createElement('div'); s.id=id; s.className='pspace'; s.setAttribute('aria-hidden','true'); return s; }
    // Un espaceur present ajoute un ECART de flex avant/apres lui : sa hauteur est reduite d autant, et
    // un espaceur vide est retire du flux, sinon il decalerait tout de la valeur d un ecart.
    function poserEspaceur(el,hauteur,ecart){ if(hauteur>0){ el.style.display=''; el.style.height=Math.max(0,hauteur-ecart)+'px'; } else { el.style.display='none'; el.style.height='0px'; } }
    function hauteurPage(){ return Math.round(Math.round(targetWidth())*aspectEffectif()); }
    function aspectDe(n){ var a=aspects[n]; return Player.viewer.aspectApresRotation(a>0?a:firstAspect,rot); }
    function hauteurA(w,n){ return Math.round(w*aspectDe(n)); }
    function hauteurDe(n){ return hauteurA(Math.round(targetWidth()),n); }
    // La colonne des positions (src/viewer.ts) quand une page connue n a pas la hauteur de la page 1 ; null
    // sinon — un document uniforme garde exactement le calcul au pas constant d avant.
    function colonneA(w){
      var defaut=Math.round(w*aspectEffectif()), h=[], meles=false;
      for(var k in aspects){ var n=+k; if(n>=1&&n<=numPages){ var v=hauteurA(w,n); if(v!==defaut){ h[n]=v; meles=true; } } }
      return meles?Player.viewer.colonneDeHauteurs(h,numPages,defaut,ESPACE_PAGES):null;
    }
    // geoPages() est appele a chaque image de defilement : la colonne ne se refait que si une de ses entrees change.
    function colonnePages(){ var w=Math.round(targetWidth()), cle=w+'|'+rot+'|'+versionTailles+'|'+numPages+'|'+firstAspect+'|'+ESPACE_PAGES; if(cacheColonne.cle!==cle) cacheColonne={cle:cle,colonne:colonneA(w)}; return cacheColonne.colonne; }
    function geoPages(){ return {hauteurElement:hauteurPage(),ecart:ESPACE_PAGES,decalageHaut:HAUT_PAGES,colonne:colonnePages()}; }
    // Une proportion apprise. Vrai si elle change quelque chose.
    function noterAspect(n,page){ try{ var vp=page.getViewport({scale:1}), a=vp.height/vp.width; if(!(a>0)||!isFinite(a)||aspects[n]===a) return false; aspects[n]=a; taillesNeuves++; return true; }catch(e){ return false; } }
    function lireTailles(pdf,genDoc){
      var fin=Math.min(pdf.numPages,ASPECTS_MAX), n=2, lues=0;
      // Une a la fois : le worker sert les rendus entre deux demandes, et la premiere page n attend personne.
      function suivante(){
        if(genDoc!==docGen||pdfDoc!==pdf) return;
        if(n>fin){ appliquerTailles(); return; }
        var k=n++;
        pdf.getPage(k).then(function(p){ if(genDoc!==docGen) return; noterAspect(k,p); if(++lues%50===0) appliquerTailles(); suivante(); },function(){ suivante(); });
      }
      suivante();
    }
    // Un report : quand il tombe, la visionneuse a pu etre remplacee (le gabarit remonte, un banc qui la recharge).
    // Une instance dont les pages ne sont plus dans le document ne pose plus rien — ni geometrie, ni avis.
    function planifierTailles(){ if(tTailles) return; tTailles=setTimeout(function(){ tTailles=0; if(pagesEl&&pagesEl.isConnected===false) return; appliquerTailles(); },0); }
    // Pose les tailles apprises SANS perdre la page lue : on repere la page au haut du cadre et la distance
    // qui l en separe, on change la geometrie, puis on remet le cadre au meme endroit de la meme page.
    function appliquerTailles(){
      if(!taillesNeuves||!numPages||!pagesEl||!pagesAvant||IS_IMG) return;
      taillesNeuves=0;
      var ancien=geoPages(), st=scrollEl.scrollTop||0, ancre=0, dedans=0, hAncre=1;
      if(!onePage&&st>=ancien.decalageHaut){
        ancre=Player.viewer.fenetreVirtuelle({debutVisible:st,hauteurVisible:0,hauteurElement:ancien.hauteurElement,ecart:ancien.ecart,decalageHaut:ancien.decalageHaut,total:numPages,marge:0,colonne:ancien.colonne}).debut;
        dedans=st-Player.viewer.positionDe(ancre,ancien);
        hAncre=Math.max(1,ancien.colonne?ancien.colonne[ancre]-ancien.colonne[ancre-1]-ESPACE_PAGES:ancien.hauteurElement);
      }
      versionTailles++;
      var els=pagesEl.querySelectorAll('.page.ph');
      for(var i=0;i<els.length;i++) els[i].style.height=hauteurDe(+els[i].dataset.p)+'px';
      if(ancre){ var nouveau=geoPages(); scrollEl.scrollTop=Player.viewer.positionDe(ancre,nouveau)+Math.round(dedans*hauteurDe(ancre)/hAncre); }
      majAtteignables();
      reconcilierPages(true,cur||1);
    }
    // La derniere page que le navigateur peut presenter a cette geometrie, et l avis qui va avec. En mode
    // une page, le defilement ne sert pas a naviguer : tout est atteignable.
    function majAtteignables(){
      if(!numPages){ atteignables=0; return; }
      var g=geoPages();
      atteignables=onePage?numPages:Player.viewer.pagesAtteignables({hauteurElement:g.hauteurElement,ecart:g.ecart,decalageHaut:g.decalageHaut,total:numPages,colonne:g.colonne});
      var el=document.getElementById('plafondAvis');
      if(!el){ el=document.createElement('div'); el.id='plafondAvis'; el.className='plafond'; el.setAttribute('role','status'); el.setAttribute('aria-live','polite'); el.style.display='none'; (document.querySelector('.lmain')||document.body).appendChild(el); }
      if(atteignables<numPages){
        var auMin=atteignablesAuZoom(Player.viewer.MIN_ZOOM);
        el.textContent='Ce navigateur ne peut pas faire défiler au-delà de la page '+atteignables+' sur '+numPages+' à ce zoom. '
          +(auMin>=numPages?'Réduisez le zoom, ou passez en mode une page pour lire la suite.':'Même au zoom minimal, seules '+auMin+' pages seraient atteignables : passez en mode une page pour lire la suite.');
        el.style.display='';
      }
      else { el.style.display='none'; el.textContent=''; }
    }
    function totalDefilable(){ return onePage?numPages:(atteignables||numPages); }
    // Ce que le defilement continu atteindrait a un autre zoom — pour dire au lecteur si reduire suffit.
    function atteignablesAuZoom(z){
      var w=Math.round(largeurA(z,false));
      return Player.viewer.pagesAtteignables({hauteurElement:Math.round(w*aspectEffectif()),ecart:ESPACE_PAGES,decalageHaut:HAUT_PAGES,total:numPages,colonne:colonneA(w)});
    }
    // Une page qui attend : aucun texte a l ecran, un nom pour qui ecoute, sa teinte si on l a deja vue.
    function mettreEnAttente(el,n){ el.className='page ph'; el.textContent=''; el.setAttribute('role','img'); el.setAttribute('aria-label','Page '+n+', en chargement'); el.setAttribute('aria-busy','true'); el.style.background=teintes[n]||''; }
    // Dessinee, la page rend la parole a son canvas (role=img, « Page n ») : deux noms se liraient deux fois.
    function quitterAttente(el){ el.classList.remove('ph'); el.removeAttribute('role'); el.removeAttribute('aria-label'); el.removeAttribute('aria-busy'); el.style.background=''; }
    // Quatre pixels sur quatre suffisent a une teinte : le navigateur reduit, on ne lit que 64 octets.
    function releverTeinte(n,c){
      if(teintes[n]) return;
      try{
        var t=document.createElement('canvas'); t.width=4; t.height=4;
        var x=t.getContext('2d'); x.drawImage(c,0,0,4,4);
        var d=x.getImageData(0,0,4,4).data, k=d.length/4, r=0, g=0, b=0;
        if(!k) return;
        for(var i=0;i<d.length;i+=4){ r+=d[i]; g+=d[i+1]; b+=d[i+2]; }
        r=Math.round(r/k); g=Math.round(g/k); b=Math.round(b/k);
        teintes[n]='rgb('+r+','+g+','+b+')';
        teinteSomme[0]+=r; teinteSomme[1]+=g; teinteSomme[2]+=b; teinteN++;
        // ⚠️ LA MOYENNE SEULE PESAIT : sur une plaquette aux pages tres colorees, elle donnait un kaki terne qui se
        // lisait lui-meme comme une page (vu au banc le 20/12). Moitie moyenne, moitie gris de la feuille (#e9ebef) :
        // la couleur du document, sans en avoir l air. Une page deja vue, elle, garde sa teinte exacte — c est elle qui revient.
        var NEUTRE=[233,235,239], moy=function(i){ return Math.round((teinteSomme[i]/teinteN+NEUTRE[i])/2); };
        pagesEl.style.setProperty('--attente','rgb('+moy(0)+','+moy(1)+','+moy(2)+')');
      }catch(e){ /* canvas illisible : la teinte neutre de la feuille reste */ }
    }
    function creerPage(i,w,h){ var d=document.createElement('div'); mettreEnAttente(d,i); d.dataset.p=i; d.style.width=w+'px'; d.style.height=h+'px'; poserGarde(d,i); if(io)io.observe(d); if(ioCur)ioCur.observe(d); return d; }
    function retirerPage(el){ var n=+el.dataset.p; libererPage(n); delete dansZone[n]; try{ if(io)io.unobserve(el); if(ioCur)ioCur.unobserve(el); }catch(e){} if(el.parentNode) el.parentNode.removeChild(el); }
    function reconcilierPages(force,autour){
      if(!pagesEl||!pagesAvant||!pagesApres||!numPages)return;
      var g=geoPages(), f;
      // ⚠️ EN MODE UNE PAGE, AUCUN ESPACEUR : la page courante est centree par flex et les autres sont
      // display:none — un espaceur portant la hauteur des milliers de pages precedentes poussait la
      // 10 000e a 8 339 242 px du haut, presente dans le DOM, courante, et INVISIBLE. Mesure par un
      // audit externe dans Chrome le 13/09 : les bancs prouvaient l existence et le numero, pas l ecran.
      if(onePage){ var c=autour||cur||1; var d0=Math.max(1,c-1), f0=Math.min(numPages,c+1); f={debut:d0,fin:f0,avant:0,apres:0}; }
      else f=Player.viewer.fenetreVirtuelle({debutVisible:scrollEl.scrollTop||0,hauteurVisible:scrollEl.clientHeight||0,hauteurElement:g.hauteurElement,ecart:g.ecart,decalageHaut:g.decalageHaut,total:totalDefilable(),marge:MARGE_VIRTUELLE,colonne:g.colonne});
      if(!force&&f.debut===pagesFenetre.debut&&f.fin===pagesFenetre.fin)return;
      pagesFenetre=f;
      // ⚠️ REMPLACER LES PAGES NE DOIT PAS DEPLACER LE LECTEUR (27/12/2026). Zoomer en page 9 sur 11 menait page 6 :
      // le defilement etait pose juste, puis perdu ICI. Entre le retrait des anciennes pages et la nouvelle hauteur
      // des espaceurs, le document est plus court ; libererPage relit la mise en page a chaque retrait, et le
      // navigateur borne alors le defilement a cette hauteur provisoire. Chrome y ajoutait son ancrage, accroche a
      // l espaceur, seul visible apres un grand saut ; Safari n en a pas, et perdait la page aussi. On remet la position lue.
      var tenir=onePage?-1:(scrollEl.scrollTop||0);
      var w=Math.round(targetWidth()), presents={};
      var els=pagesEl.querySelectorAll('.page');
      for(var i=0;i<els.length;i++){ var n=+els[i].dataset.p; if(n<f.debut||n>f.fin) retirerPage(els[i]); else presents[n]=els[i]; }
      var suivant=pagesApres;
      for(var p=f.fin;p>=f.debut;p--){ var el=presents[p]; if(!el){ el=creerPage(p,w,hauteurA(w,p)); pagesEl.insertBefore(el,suivant); } else if(el.nextSibling!==suivant){ pagesEl.insertBefore(el,suivant); } suivant=el; }
      poserEspaceur(pagesAvant,f.avant,ESPACE_PAGES); poserEspaceur(pagesApres,f.apres,ESPACE_PAGES);
      // Seulement si elle a bouge : ecrire scrollTop arreterait l elan d un defilement au doigt.
      if(tenir>=0&&scrollEl.scrollTop!==tenir) scrollEl.scrollTop=tenir;
    }
    function planifierPages(){ if(rafPages)return; var raf=window.requestAnimationFrame||function(fn){return setTimeout(fn,16);}; rafPages=raf(function(){ rafPages=0; reconcilierPages(false); }); }
    function build(){
      // Un apercu de zoom n a plus de sens des qu on reconstruit : le laisser poserait une
      // transformation orpheline sur des pages neuves. Cas reel : un redimensionnement de
      // fenetre pendant un pincement.
      retirerApercu();
      // Une nouvelle construction invalide tout ce qui etait en vol : sans cela, les rendus lances
      // par la precedente peignent dans des elements DETACHES (pagesEl a ete vide) et le travail est
      // fait deux fois. C est le meme mecanisme de generation que la page audience.
      renderGen++;
      annulerTout();
      rendered={}; enCours={};
      if(io) io.disconnect();
      if(ioCur) ioCur.disconnect();
      dansZone=Object.create(null);
      largeurConstruite=Math.round(targetWidth());
      ESPACE_PAGES=ecartVoulu(); pagesEl.style.gap=ESPACE_PAGES===Player.viewer.ECART_PAGES?'':ESPACE_PAGES+'px';
      reserveSeule=pageSeule()?reservePastille():0; document.body.classList.toggle('seule',pageSeule());
      // PRÉ-RENDU : marge de 500px → on rend les pages un peu avant qu'elles arrivent (fluide).
      io=new IntersectionObserver(function(es){es.forEach(function(e){var n=+e.target.dataset.p; if(e.isIntersecting){dansZone[n]=1; renderPage(n,e.target);} else delete dansZone[n];});},{root:scrollEl,rootMargin:Player.viewer.PRERENDER_MARGIN,threshold:0.01});
      // PAGE COURANTE : bande FINE au centre du viewport (marge négative) → cur = la page réellement centrée,
      // pas polluée par la marge de pré-rendu. Corrige le décalage d'une page présentateur ↔ audience.
      ioCur=new IntersectionObserver(function(es){es.forEach(function(e){ if(e.isIntersecting){ setCur(+e.target.dataset.p); } });},{root:scrollEl,rootMargin:Player.viewer.CURRENT_PAGE_MARGIN,threshold:0});
      pagesEl.innerHTML='';
      pagesAvant=espaceur('pagesAvant'); pagesApres=espaceur('pagesApres'); pagesEl.appendChild(pagesAvant); pagesEl.appendChild(pagesApres);
      pagesFenetre={debut:0,fin:0};
      majAtteignables();
      reconcilierPages(true,cur||1);
      var _band=capReserve(); var _pb=document.body.classList.contains('botplayer')?(document.body.classList.contains('vsplit')?Math.round(window.innerHeight*0.38)+50:(isLand()?0:240)):(botOverlap()+(_band?_band+12:(document.body.classList.contains('deskaudio')?16:0))); pagesEl.style.paddingBottom = onePage ? (_pb+'px') : (reserveSeule ? (HAUT_PAGES+reserveSeule)+'px' : ''); // centre la page dans l'espace VISIBLE (au-dessus de la sheet mobile / du bandeau desktop / sous le header en audio seul)
      if(onePage) showPage(cur||1);
      // Les fleches de lecture se mettent d accord avec la page des la construction, pas seulement au premier
      // changement de page : sinon « precedente » restait active en page 1.
      syncNav();
    }
    // ── Mode « une seule page » : afficher / tourner une page à la fois, sans défilement ──────────────────
    function syncArrows(){ var st=Player.viewer.arrowState(cur,numPages); var pv=document.getElementById('opPrev'), nx=document.getElementById('opNext'); if(pv)pv.disabled=st.prevDisabled; if(nx)nx.disabled=st.nextDisabled; }
    function showPage(p){ p=Player.viewer.clampPage(p,numPages); try{ document.body.classList.toggle('pgback',(+p)<(cur||1)); }catch(e){} // sens du glissé (avant/arrière)
      reconcilierPages(true,p);
      var els=pagesEl.querySelectorAll('.page'); for(var i=0;i<els.length;i++){ els[i].classList.toggle('cur',(+els[i].dataset.p)===p); } var el=pagesEl.querySelector('.page[data-p="'+p+'"]'); if(el){ renderPage(p,el); var nx=pagesEl.querySelector('.page[data-p="'+(p+1)+'"]'); if(nx)renderPage(p+1,nx); } setCur(p); syncArrows();
      var pf=document.getElementById('pglineF'); if(pf&&numPages)pf.style.width=Player.viewer.progressPercent(p,numPages)+'%'; } // ligne de progression (mode présentation)
    function enterOnePage(){ if(onePage)return; onePage=true; document.body.classList.add('onepage'); document.body.classList.add('botlock'); if(pdfDoc){ var c=cur||1; build(); showPage(c); } syncArrows(); }
    function exitOnePage(){ if(!onePage)return; onePage=false; soloOffered=false; document.body.classList.remove('onepage'); document.body.classList.remove('botlock'); var c=cur||1; if(pdfDoc){ build(); restaurerPage(c); } syncArrows(); }
    // ── NAVIGATION DE LECTURE (#593) : fleches, clavier, aller a une page ─────────────────────────────────
    // Avant : une seule touche ecoutee (Echap, et seulement encadree), des fleches reservees a l assistant,
    // et « Page 1 / 21 » qu on lisait sans pouvoir le cliquer. On avancait a la molette, en devinant.
    function allerA(p){ if(!numPages)return; p=Player.viewer.clampPage(p,numPages); if(onePage) showPage(p); else scrollToPage(p); }
    // ── LE SOMMAIRE (#612, L6b) ─────────────────────────────────────────────────────────────────────────────
    // Les signets du PDF, lus une fois le document charge (getOutline ne lit aucune page). Leurs PAGES ne se resolvent
    // qu a la premiere ouverture du tiroir : une destination nommee demande getDestination, une reference getPageIndex.
    // Un signet dont la destination ne se resout pas reste AFFICHE, sans lien : le lecteur voit la structure du
    // document, et rien ne disparait sans un mot.
    var somm={entrees:null,pages:null,promesse:null,ouvert:false,choisie:-1};
    function chargerSommaire(){
      if(!CFG.lecture||IS_IMG||!pdfDoc||typeof pdfDoc.getOutline!=='function') return;
      pdfDoc.getOutline().then(function(o){
        somm.entrees=Player.viewer.aplatirSommaire(o);
        var m=document.getElementById('gTocMenu'); if(m) m.hidden=!somm.entrees.length;
      },function(){});
    }
    function pageDeDestination(dest){
      var d=typeof dest==='string'?pdfDoc.getDestination(dest):Promise.resolve(dest);
      return d.then(function(a){
        if(!a||!a.length) return null;
        var ref=a[0];
        if(typeof ref==='number') return ref+1;
        if(ref&&typeof ref==='object') return pdfDoc.getPageIndex(ref).then(function(i){ return i+1; });
        return null;
      }).then(function(p){ return Player.viewer.pageValide(p,numPages); },function(){ return null; });
    }
    function resoudreSommaire(){
      if(somm.pages) return Promise.resolve(somm.pages);
      if(somm.promesse) return somm.promesse;
      somm.promesse=Promise.all(somm.entrees.map(function(e){ return pageDeDestination(e.dest); })).then(function(p){ somm.pages=p; return p; });
      return somm.promesse;
    }
    function dessinerSommaire(){
      var liste=document.getElementById('gTocIn'); if(!liste) return;
      liste.textContent='';
      if(!somm.pages){ var m=document.createElement('p'); m.className='gtoc-msg'; m.textContent='Lecture du sommaire…'; liste.appendChild(m); return; }
      var actuelle=somm.choisie>=0?somm.choisie:Player.viewer.entreeCourante(somm.pages,cur||1);
      somm.entrees.forEach(function(e,i){
        var p=somm.pages[i];
        var el=document.createElement(p?'button':'span');
        el.className='gtoc-e'+(p?'':' sans')+(i===actuelle?' on':'');
        el.setAttribute('role','listitem');
        if(i===actuelle) el.setAttribute('aria-current','true');
        el.style.paddingLeft=(12+16*e.niveau)+'px';
        var t=document.createElement('span'); t.className='gtoc-titre'; t.textContent=e.titre; el.appendChild(t);
        if(p){
          el.type='button';
          var n=document.createElement('span'); n.className='gtoc-p'; n.textContent=String(p); el.appendChild(n);
          el.addEventListener('click',function(){
            somm.choisie=i; compter('sommaire'); allerA(p);
            // Sur un ecran etroit, le tiroir couvre la page : on le replie pour la montrer. Sinon il reste, pour enchainer.
            if(window.innerWidth<=860) fermerSommaire(); else dessinerSommaire();
          });
        }
        liste.appendChild(el);
      });
    }
    function ouvrirSommaire(){
      var t=document.getElementById('gToc'), b=document.getElementById('gTocBtn');
      if(!t||!somm.entrees||!somm.entrees.length) return;
      t.classList.add('open'); t.setAttribute('aria-hidden','false'); somm.ouvert=true; somm.choisie=-1;
      if(b) b.setAttribute('aria-expanded','true');
      dessinerSommaire();
      resoudreSommaire().then(function(){ if(somm.ouvert) dessinerSommaire(); });
      try{ var x=document.getElementById('gTocX'); if(x) x.focus(); }catch(e){}
    }
    function fermerSommaire(){
      var t=document.getElementById('gToc'), b=document.getElementById('gTocBtn');
      if(t){ t.classList.remove('open'); t.setAttribute('aria-hidden','true'); }
      somm.ouvert=false;
      if(b) b.setAttribute('aria-expanded','false');
    }
    function initSommaire(){
      var b=document.getElementById('gTocBtn'), x=document.getElementById('gTocX');
      if(!b) return;
      b.addEventListener('click',function(){ if(somm.ouvert) fermerSommaire(); else ouvrirSommaire(); });
      if(x) x.addEventListener('click',fermerSommaire);
    }
    // ── RECHERCHER DANS LE DOCUMENT (#612, L6a) ─────────────────────────────────────────────────────────────
    // ATTENTION : LES PAGES SONT VIRTUALISEES. Seules deux ou trois ont une couche texte, et le « Rechercher » du
    // navigateur ne voit qu elles. On lit donc le texte de CHAQUE page, une seule fois, a la PREMIERE recherche —
    // jamais au chargement. Lire le texte d une page n est pas la lire : T.setPage n est jamais appele ici.
    // La comparaison vit dans src/viewer.ts (chercherDansPages), ou elle est eprouvee ; les elements lus sont ceux
    // que la couche texte de pdf.js rend, dans le meme ordre (un element = un span, marked content exclu).
    var rech={ouvert:false,pages:null,promesse:null,occ:[],i:-1,req:'',sansTexte:[],tronque:false,minuteur:0};
    function rechDispo(){ return !!CFG.lecture && !IS_IMG && !!pdfDoc && numPages>0 && !!document.getElementById('gFind'); }
    function rechCompteur(t,vide){ var n=document.getElementById('gFindN'); if(n){ n.textContent=t||''; n.classList.toggle('vide',!!vide); } }
    function lireLesTextes(){
      if(rech.pages) return Promise.resolve(rech.pages);
      if(rech.promesse) return rech.promesse;
      var pages=new Array(numPages), lus=0, suite=Promise.resolve();
      function une(n){
        return pdfDoc.getPage(n).then(function(pg){ return pg.getTextContent(); }).then(function(tc){
          pages[n-1]=((tc&&tc.items)||[]).filter(function(it){ return it&&it.str!==undefined; }).map(function(it){ return {str:String(it.str),eol:!!it.hasEOL}; });
        },function(){ pages[n-1]=[]; }).then(function(){
          lus++;
          if(rech.ouvert&&numPages>8&&lus<numPages) rechCompteur('Lecture du texte… '+lus+' / '+numPages);
        });
      }
      // Une page apres l autre : un long document ne doit pas reclamer quarante pages d un coup a pdf.js.
      for(var n=1;n<=numPages;n++) (function(n){ suite=suite.then(function(){ return une(n); }); })(n);
      rech.promesse=suite.then(function(){ rech.pages=pages; return pages; });
      return rech.promesse;
    }
    // ATTENTION : UN DOCUMENT NUMERISE N EST PAS UN DOCUMENT OU LE MOT N EST PAS. « Aucun résultat » sur une image
    // dirait au lecteur que le chauffage n est pas decrit ; c est la recherche qui ne voit rien. On le dit.
    function rechDire(){
      if(rech.req.trim().length<2){ rechCompteur(''); return; }
      if(rech.pages&&rech.sansTexte.length===numPages){ rechCompteur('Document numérisé : il ne contient pas de texte à chercher',true); return; }
      if(!rech.occ.length){
        var r='Aucun résultat';
        if(rech.sansTexte.length) r+=' · pages '+Player.viewer.plagesDePages(rech.sansTexte)+' en image, non lues';
        rechCompteur(r,true); return;
      }
      var o=rech.occ[rech.i];
      rechCompteur((rech.i+1)+' / '+rech.occ.length+(rech.tronque?'+':'')+' · page '+o.page);
    }
    function chercher(){
      var champ=document.getElementById('gFindIn'), q=champ?champ.value:'';
      rech.req=q;
      if(q.trim().length<2){ rech.occ=[]; rech.i=-1; rechDire(); surligner(); return; }
      lireLesTextes().then(function(pages){
        if(!rech.ouvert||q!==rech.req) return;              // une frappe plus recente l emporte
        var r=Player.viewer.chercherDansPages(pages,q);
        rech.occ=r.occurrences; rech.sansTexte=r.pagesSansTexte; rech.tronque=r.tronque;
        rech.i=Player.viewer.premiereOccurrenceDepuis(rech.occ,cur||1);
        compter('recherche');
        if(rech.i>=0) allerA(rech.occ[rech.i].page);
        rechDire(); surligner();
      });
    }
    function rechAller(sens){
      if(!rech.occ.length) return;
      compter('resultats');
      rech.i=(rech.i+sens+rech.occ.length)%rech.occ.length;
      allerA(rech.occ[rech.i].page); rechDire(); surligner();
    }
    // LE SURLIGNAGE, sur les pages rendues seulement (les autres n ont pas de couche texte), et de nouveau quand une
    // couche texte arrive. L API CSS Custom Highlight surligne la plage exacte sans toucher au DOM de pdf.js ; sans
    // elle, on surligne l element de texte entier.
    function surligner(){
      var reg=window.CSS&&CSS.highlights, H=window.Highlight;
      if(reg){ try{ reg.delete('pdf-trouve'); reg.delete('pdf-courant'); }catch(e){} }
      var anciens=document.querySelectorAll('.textLayer .g-trouve,.textLayer .g-courant');
      for(var a=0;a<anciens.length;a++) anciens[a].classList.remove('g-trouve','g-courant');
      if(!rech.ouvert||!rech.occ.length) return;
      var parPage=Object.create(null);                     // indexe par un numero de page : objet nu
      rech.occ.forEach(function(o,i){ (parPage[o.page]=parPage[o.page]||[]).push(i); });
      var tous=[], courant=[];
      var couches=document.querySelectorAll('.textLayer[data-p]');
      for(var c=0;c<couches.length;c++){
        var tl=couches[c], liste=parPage[tl.getAttribute('data-p')], divs=tl.__couche&&tl.__couche.textDivs;
        if(!liste||!divs) continue;
        liste.forEach(function(i){
          var o=rech.occ[i], da=divs[o.debut.element], db=divs[o.fin.element];
          if(!da||!db) return;
          if(reg&&H){
            try{
              var ta=da.firstChild||da, tb=db.firstChild||db, rg=document.createRange();
              rg.setStart(ta,Math.min(o.debut.decalage,(ta.length||0)));
              rg.setEnd(tb,Math.min(o.fin.decalage,(tb.length||0)));
              (i===rech.i?courant:tous).push(rg);
            }catch(e){}
          } else {
            for(var k=o.debut.element;k<=o.fin.element;k++){ if(divs[k]) divs[k].classList.add(i===rech.i?'g-courant':'g-trouve'); }
          }
        });
      }
      if(reg&&H){
        try{
          if(tous.length){ var h1=new H(); tous.forEach(function(r){ h1.add(r); }); reg.set('pdf-trouve',h1); }
          if(courant.length){ var h2=new H(); courant.forEach(function(r){ h2.add(r); }); reg.set('pdf-courant',h2); }
        }catch(e){}
      }
    }
    function ouvrirRecherche(){
      if(!rechDispo()) return;
      var f=document.getElementById('gFind'), b=document.getElementById('gFindBtn'), c=document.getElementById('gFindIn');
      f.classList.add('open'); rech.ouvert=true;
      if(b) b.setAttribute('aria-expanded','true');
      try{ c.focus(); c.select(); }catch(e){}
      if(c&&c.value) chercher();
    }
    function fermerRecherche(){
      var f=document.getElementById('gFind'), b=document.getElementById('gFindBtn');
      if(f) f.classList.remove('open');
      rech.ouvert=false; clearTimeout(rech.minuteur);
      if(b){ b.setAttribute('aria-expanded','false'); try{ b.focus(); }catch(e){} }
      surligner();
    }
    function initRecherche(){
      var b=document.getElementById('gFindBtn'), c=document.getElementById('gFindIn');
      if(!b||!c) return;
      // Une image n a pas de texte : pas de loupe, plutot qu une recherche qui ne trouverait jamais rien.
      if(IS_IMG){ b.style.display='none'; return; }
      b.addEventListener('click',function(){ if(rech.ouvert) fermerRecherche(); else ouvrirRecherche(); });
      document.getElementById('gFindX').addEventListener('click',fermerRecherche);
      document.getElementById('gFindNext').addEventListener('click',function(){ rechAller(1); });
      document.getElementById('gFindPrev').addEventListener('click',function(){ rechAller(-1); });
      c.addEventListener('input',function(){ clearTimeout(rech.minuteur); rech.minuteur=setTimeout(chercher,220); });
      // ECHAP REFERME LA RECHERCHE, PAS LE LECTEUR : sans stopPropagation, la touche remonterait au document, ou
      // l ecoute du mode encadre renvoie close a l hote (#603).
      c.addEventListener('keydown',function(e){
        if(e.key==='Enter'){ e.preventDefault(); clearTimeout(rech.minuteur); if(rech.req!==c.value) chercher(); else rechAller(e.shiftKey?-1:1); }
        else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); fermerRecherche(); }
      });
      document.addEventListener('keydown',function(e){
        var ctrlF=(e.ctrlKey||e.metaKey)&&!e.altKey&&(e.key==='f'||e.key==='F');
        var barre=e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!champDeSaisie(e.target);
        if((ctrlF||barre)&&rechDispo()){ e.preventDefault(); ouvrirRecherche(); }
      });
    }
    // ── AU BOUT DU DOCUMENT, LE SUIVANT (17/12) ─────────────────────────────────────────────────────────────
    // L hote qui montre un dossier dit de quel cote il a un autre document (chrome, siblings). La fleche reste alors
    // active a la derniere page et lui renvoie sibling : lui seul sait fabriquer le lien de l autre document.
    // ⚠️ PAS PENDANT UN DIRECT, sauf si l hote sait changer de document (switch) : recharger le cadre terminerait la
    // presentation pour l audience — la regle des onglets. Pas non plus sur une touche tenue : on parcourrait le
    // dossier entier. Et une demande a la fois : deux clics ne sautent pas deux documents.
    var VOISINS=Object.create(null), tVoisin=0;
    function voisin(cote){ return !!VOISINS[cote]&&!(PRES&&!(GESTES_HOTE&&GESTES_HOTE['switch'])); }
    function avancer(d,tenue){
      var p=(cur||1)+d, cote=d<0?'prev':'next';
      if(numPages&&(p<1||p>numPages)&&voisin(cote)){ if(tenue||Date.now()-tVoisin<1000)return; tVoisin=Date.now(); Player.bridge.sendToHost({type:'sibling',direction:cote}); return; }
      allerA(p);
    }
    function nommerFleche(b,cote,bout){ var t=(bout&&voisin(cote)?'Document ':'Page ')+(cote==='prev'?(bout&&voisin(cote)?'précédent':'précédente'):(bout&&voisin(cote)?'suivant':'suivante')); b.title=t; b.setAttribute('aria-label',t); }
    function syncNav(){ var st=Player.viewer.arrowState(cur||1,numPages); if(CFG.lecture){ ['navPrev','pillPrev'].forEach(function(id){ var b=document.getElementById(id); if(b) nommerFleche(b,'prev',st.prevDisabled); }); ['navNext','pillNext'].forEach(function(id){ var b=document.getElementById(id); if(b) nommerFleche(b,'next',st.nextDisabled); }); st={prevDisabled:st.prevDisabled&&!voisin('prev'),nextDisabled:st.nextDisabled&&!voisin('next')}; } ['navPrev','pillPrev'].forEach(function(id){ var b=document.getElementById(id); if(b)b.disabled=st.prevDisabled; }); ['navNext','pillNext'].forEach(function(id){ var b=document.getElementById(id); if(b)b.disabled=st.nextDisabled; });
      var gp=document.getElementById('gProg'); if(gp&&numPages) gp.style.width=Player.viewer.progressPercent(cur||1,numPages)+'%'; }
    function champDeSaisie(t){ return !!(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName||''))); }
    // ⚠️ CE QUE LE CLAVIER NE PREND PAS. Rien dans un champ (chat, partage, recherche de la carte live), rien
    // avec Ctrl / Cmd / Alt (raccourcis du navigateur), rien pendant le mode une page de l assistant (c est
    // lui qui mene). Et ← / → reviennent au defilement horizontal natif quand la page zoomee deborde du
    // cadre : sinon on ne pourrait plus voir la moitie droite d un plan agrandi.
    // ⚠️ ESPACE ET PAGE SUIVANTE NE TOURNENT LA PAGE QU EN « PAGE ENTIERE ». En largeur, une page ne tient
    // pas a l ecran : sauter a la suivante ferait passer la moitie qu on n a pas lue. On laisse alors le
    // defilement d un ecran, celui du navigateur.
    function clavierDeLecture(e){
      if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||champDeSaisie(e.target)||onePage||!numPages)return;
      var k=e.key, surBouton=!!(e.target&&/^(BUTTON|A)$/.test(e.target.tagName||'')), deborde=scrollEl.scrollWidth>scrollEl.clientWidth+1, entiere=ajust==='page';
      var fait=true;
      if(k==='ArrowRight'&&!deborde) avancer(1,e.repeat);
      else if(k==='ArrowLeft'&&!deborde) avancer(-1,e.repeat);
      else if(entiere&&(k==='PageDown'||(k===' '&&!e.shiftKey&&!surBouton))) allerA((cur||1)+1);
      else if(entiere&&(k==='PageUp'||(k===' '&&e.shiftKey&&!surBouton))) allerA((cur||1)-1);
      // ⚠️ EN LARGEUR, LE DEFILEMENT D UN ECRAN N EXISTAIT QUE DOCUMENT CLIQUE. Le cadre qui defile est #scroll,
      // pas la page : touche pressee ailleurs (a l ouverture, apres un clic sur la barre), Espace ne faisait
      // RIEN — constate dans Chrome le 11/11 sur une notice portrait. Dans le document, on laisse le
      // navigateur ; ailleurs, on fait ce qu il aurait fait.
      else if(!entiere&&!scrollEl.contains(e.target)&&(k==='PageDown'||k==='PageUp'||(k===' '&&!surBouton))) scrollEl.scrollTop+=((k==='PageUp'||e.shiftKey)?-1:1)*Math.max(40,scrollEl.clientHeight-40);
      else if(k==='Home') allerA(1);
      else if(k==='End') allerA(numPages);
      else if(k==='+'||k==='=') setZoom(zoom+0.2);
      else if(k==='-') setZoom(zoom-0.2);
      else if(k==='0') setZoom(1);
      else fait=false;
      if(fait){ e.preventDefault(); compter('clavier'); }
    }
    // ── CE QUE L HOTE DECLARE, CE QU ON LUI RENVOIE (#596) ─────────────────────────────────────────────────
    // La page courante part chez l hote a chaque changement — seulement si une page nous encadre : sans
    // hote, window.parent est la page elle-meme, et on se parlerait a soi.
    function signalerPage(p){ try{ if(numPages&&p>=1&&p<=numPages&&window.parent&&window.parent!==window) Player.bridge.sendToHost({type:'page',page:p,total:numPages}); }catch(e){} }
    var ELEMENT_ACTION={contact:'contactBtn',share:'shareBtn',present:'presentBtn',download:'dlBtn'};
    function fermerMenu(){ var m=document.getElementById('barMenu'); if(m) m.classList.remove('open'); }
    function relaisMenu(a,mobile){ var b=document.createElement('button'); b.type='button'; b.className='g-act'+(mobile?' g-mob':'')+(a.id==='present'?' g-act-present':''); b.textContent=a.label;
      if(ELEMENT_ACTION[a.id]) b.addEventListener('click',function(){ fermerMenu(); var el=document.getElementById(ELEMENT_ACTION[a.id]); if(el) el.click(); });
      else b.addEventListener('click',function(){ fermerMenu(); Player.bridge.sendToHost({type:'host-action',id:a.id}); });
      return b; }
    // ⚠️ PLACER N OUVRE AUCUN DROIT. Une action du player absente de la page (telechargement interdit par le
    // lien, Presenter hors apercu) n a pas d element : elle est sautee, ou que l hote la place. Les actions
    // du player que l hote ne cite pas restent joignables, dans le menu.
    function placerActions(liste){
      var slots=document.getElementById('gSlots'), cache=document.querySelector('.gcache'), menu=document.getElementById('barMenu'); if(!slots||!cache||!menu)return;
      var cible=liste||CFG.actions||[];
      [].slice.call(slots.querySelectorAll('[data-host-action]')).forEach(function(n){ n.parentNode.removeChild(n); });
      [].slice.call(menu.querySelectorAll('.g-act')).forEach(function(n){ n.parentNode.removeChild(n); });
      Object.keys(ELEMENT_ACTION).forEach(function(k){ var el=document.getElementById(ELEMENT_ACTION[k]); if(el){ el.className='dl'; cache.appendChild(el); } });
      var prim=null, sec=null, auMenu=[], cites=Object.create(null); // indexe par un id venu de l hote : objet nu
      cible.forEach(function(a){
        var el=ELEMENT_ACTION[a.id]?document.getElementById(ELEMENT_ACTION[a.id]):null;
        if(ELEMENT_ACTION[a.id]&&!el)return;
        cites[a.id]=true;
        var place=a.place; if(place==='primary'&&prim)place='menu'; if(place==='secondary'&&sec)place='menu';
        if(place==='menu'){ auMenu.push(relaisMenu(a,false)); return; }
        var b=el; if(!b){ b=document.createElement('button'); b.type='button'; b.setAttribute('data-host-action',a.id); b.addEventListener('click',function(){ Player.bridge.sendToHost({type:'host-action',id:a.id}); }); }
        b.textContent=a.label; b.className='gbtn '+(place==='primary'?'gprim':'gsec');
        if(place==='primary') prim=b; else { sec=b; auMenu.push(relaisMenu(a,true)); }
      });
      Object.keys(ELEMENT_ACTION).forEach(function(k){ if(!cites[k]&&document.getElementById(ELEMENT_ACTION[k])){ var init=(CFG.actions||[]).filter(function(x){return x.id===k;})[0]; auMenu.push(relaisMenu({id:k,label:(init&&init.place==='menu'&&init.label)||({share:'Partager',present:'Présenter en direct',download:'Télécharger'})[k]},false)); } });
      if(prim) slots.appendChild(prim); if(sec) slots.appendChild(sec);
      var premier=menu.firstChild; auMenu.forEach(function(b){ menu.insertBefore(b,premier); });
    }
    function marquerOnglet(id){ [].slice.call(document.querySelectorAll('#gTabs .gtab')).forEach(function(b){ var on=b.getAttribute('data-id')===id; b.classList.toggle('on',on); b.setAttribute('aria-selected',on?'true':'false'); }); }
    // ⚠️ UN CHROME REMPLACE LE PRECEDENT EN ENTIER. Un champ absent revient a l etat de l adresse (sous-titre,
    // place des actions du player) ou a rien (onglets, actions de l hote) — jamais « inchange » : sinon l hote
    // ne pourrait plus retirer ce qu il a pose, par exemple en passant en mode « client a cote ».
    // LES GESTES DU PRESENTATEUR QUI DEPENDENT DE L HOTE (13/11). « Changer de document », « Inviter l equipe » et
    // « Passer la main » ne font qu ENVOYER un message : sans hote qui l ecoute, ce sont des boutons morts — c etait
    // le cas chez ADN Family, les trois. Dans le gabarit « lecture », ils n existent que si le dernier chrome les
    // nomme (presenter). Et changer d onglet pendant le direct recharge le cadre, ce qui coupe la presentation au
    // client : sans switch declare, les onglets attendent la fin du direct.
    var GESTES_HOTE=Object.create(null);
    function marquerOngletsDirect(){ syncNav(); var bloque=!!PRES&&!(GESTES_HOTE&&GESTES_HOTE['switch']);
      [].slice.call(document.querySelectorAll('#gTabs .gtab')).forEach(function(b){ if(bloque){ b.setAttribute('aria-disabled','true'); b.title='Terminez la présentation en direct pour changer de document'; } else { b.removeAttribute('aria-disabled'); b.removeAttribute('title'); } }); }
    // « PRESENTER » CONFIE A L HOTE (13/11). Lancee depuis ce cadre, une presentation n a pas de proprietaire quand
    // l hote vit sur une autre origine (aucune session ici) : personne ne peut alors en changer le document. L hote qui
    // nomme start la demarre cote serveur, au nom du membre, et nous la confie (present-attach). On attend quinze
    // secondes ; sans conduite, le bouton revient — l hote dit lui-meme ce qui a echoue.
    var _demande=0, _libPresent='';
    function surPresenter(){
      if(!(CFG.lecture&&CFG.embedded&&GESTES_HOTE&&GESTES_HOTE.start)) return startPresent();
      if(PRES||_demande) return;
      var btn=document.getElementById('presentBtn'); if(btn){ _libPresent=btn.textContent; btn.disabled=true; btn.textContent='…'; }
      Player.bridge.sendToHost({type:'present-request'});
      _demande=setTimeout(rendrePresenter,15000);
    }
    function rendrePresenter(){ clearTimeout(_demande); _demande=0; var btn=document.getElementById('presentBtn'); if(btn&&btn.disabled){ btn.disabled=false; btn.textContent=_libPresent||'Présenter'; } }
    // CHANGER DE DOCUMENT, DANS LE PANNEAU (13/11, essai de Julien : « le bouton ne propose rien »). Le bouton menait
    // aux onglets du haut sans rien montrer ; il deplie desormais la liste des documents que l hote a declares — ses
    // onglets — et un choix fait exactement ce que ferait l onglet.
    function ongletsDeLHote(){ var t=document.getElementById('gTabs'); return t&&!t.hidden?[].slice.call(t.querySelectorAll('.gtab')):[]; }
    function fermerDocuments(){ var box=document.getElementById('pbarDocs'), sw=document.getElementById('pbarSwitch'); if(box){ box.hidden=true; box.textContent=''; } if(sw) sw.setAttribute('aria-expanded','false'); }
    function basculerDocuments(){ var box=document.getElementById('pbarDocs'), sw=document.getElementById('pbarSwitch'); if(!box)return;
      if(!box.hidden){ fermerDocuments(); return; }
      box.textContent='';
      ongletsDeLHote().forEach(function(t){ var b=document.createElement('button'); b.type='button'; b.className='pbar-doc'; b.setAttribute('role','listitem'); b.textContent=t.textContent;
        if(t.classList.contains('on')){ b.classList.add('on'); b.setAttribute('aria-current','true'); b.disabled=true; }
        b.addEventListener('click',function(){ fermerPanneauDirect(); t.click(); }); box.appendChild(b); });
      box.hidden=false; if(sw) sw.setAttribute('aria-expanded','true');
      var premier=box.querySelector('.pbar-doc:not(.on)'); try{ if(premier) premier.focus(); }catch(e){} }
    function marquerGestesHote(){ var ids={'switch':'pbarSwitch',invite:'pbarInvite',handover:'pbarHandover'};
      Object.keys(ids).forEach(function(g){ var b=document.getElementById(ids[g]); if(b) b.hidden=!(GESTES_HOTE&&GESTES_HOTE[g]); }); }
    function appliquerChrome(m){
      var sub=document.getElementById('gSub'); if(sub){ var t=m.subtitle!==undefined?m.subtitle:(CFG.subtitle||''); sub.textContent=t; sub.hidden=!t; }
      var tabs=document.getElementById('gTabs');
      if(tabs){ tabs.textContent=''; (m.tabs||[]).forEach(function(t){ var b=document.createElement('button'); b.type='button'; b.className='gtab'; b.setAttribute('role','tab'); b.setAttribute('data-id',t.id); b.textContent=t.label;
          b.addEventListener('click',function(){ if(b.getAttribute('aria-disabled')==='true')return; marquerOnglet(t.id); Player.bridge.sendToHost({type:'host-action',id:t.id}); }); tabs.appendChild(b); });
        tabs.hidden=!(m.tabs&&m.tabs.length); marquerOnglet(m.activeTab||''); }
      GESTES_HOTE=Object.create(null); (m.presenter||[]).forEach(function(g){ GESTES_HOTE[g]=true; });
      VOISINS=Object.create(null); (m.siblings||[]).forEach(function(s){ VOISINS[s]=true; });
      document.body.classList.toggle('voisins',!!(m.siblings&&m.siblings.length));
      marquerGestesHote();
      marquerOngletsDirect();
      placerActions(m.actions||null);
      syncNav();
      if(placerPastille()) window.__refit();
    }
    // ── LA PASTILLE DANS LA BARRE, SI ELLE Y TIENT (17/12) ──────────────────────────────────────────────────
    // Rend vrai si elle a change de place : la hauteur utile change, donc le document est a reconstruire. On essaie
    // dans la barre, on mesure, on la rend a sa place flottante si la barre deborde ou si le titre n a plus 140 px.
    var pastilleDomicile=null;
    function placerPastille(){
      if(!CFG.lecture) return false;
      var g=document.getElementById('gPill'), b=document.querySelector('.gbar'), t=document.querySelector('.gtitre b'), s=b&&b.querySelector('.sp'); if(!g||!b||!t||!s) return false;
      var avant=g.parentNode===b, focus=g.contains(document.activeElement)?document.activeElement:null;
      if(!pastilleDomicile) pastilleDomicile={parent:g.parentNode,suivant:g.nextSibling};
      var dedans=window.innerWidth>=900;
      if(dedans){
        if(!avant) b.insertBefore(g,s.nextSibling);
        document.body.classList.add('g-nav');
        dedans=b.scrollWidth<=b.clientWidth+1&&t.clientWidth>=Math.min(t.scrollWidth,140);
      }
      if(!dedans){ document.body.classList.remove('g-nav'); if(g.parentNode===b) pastilleDomicile.parent.insertBefore(g,pastilleDomicile.suivant); }
      if(focus&&document.activeElement!==focus){ try{ focus.focus({preventScroll:true}); }catch(e){} }
      return dedans!==avant;
    }
    // ── LES COMMANDES S EFFACENT (#595) — la pastille et les fleches, jamais la barre ─────────────────────
    // Trois secondes sans geste, et seule la page reste (et la progression, dans la barre). Un mouvement, un
    // toucher, une touche les ramenent. ⚠️ On ne s efface pas sous les doigts : menu ouvert, panneau de
    // partage ouvert, saisie d une page en cours, pointeur ou focus dans la pastille.
    var DELAI_EFFACEMENT_MS=3000, tEfface=0;
    function occupe(){ var m=document.getElementById('barMenu'), pop=document.getElementById('pop'), pill=document.getElementById('gPill');
      if(m&&m.classList.contains('open'))return true; if(pop&&pop.classList.contains('open'))return true; if(document.getElementById('pgIn'))return true;
      if(pill){ try{ if(pill.matches(':hover'))return true; }catch(e){} if(pill.contains(document.activeElement))return true; }
      return false; }
    function effacer(){ if(occupe()){ tEfface=setTimeout(effacer,DELAI_EFFACEMENT_MS); return; } document.body.classList.add('g-off'); }
    function reveiller(){ document.body.classList.remove('g-off'); clearTimeout(tEfface); tEfface=setTimeout(effacer,DELAI_EFFACEMENT_MS); }
    function veiller(){ ['pointermove','pointerdown','keydown','touchstart'].forEach(function(n){ document.addEventListener(n,reveiller,{passive:true}); }); reveiller(); }
    function demanderPage(){
      var b=document.getElementById('pg'); if(!b||numPages<2||document.getElementById('pgIn'))return;
      var i=document.createElement('input'); i.id='pgIn'; i.className='pgin'; i.type='number'; i.min='1'; i.max=String(numPages); i.value=String(cur||1);
      i.setAttribute('inputmode','numeric'); i.setAttribute('aria-label','Aller à la page (1 à '+numPages+')');
      b.style.display='none'; b.parentNode.insertBefore(i,b.nextSibling); try{ i.focus(); i.select(); }catch(e){}
      var fini=false;
      function fin(aller){ if(fini)return; fini=true; var v=Math.trunc(Number(i.value)); if(i.parentNode)i.parentNode.removeChild(i); b.style.display=''; if(aller&&v>=1) allerA(v); try{ b.focus(); }catch(e){} }
      // ⚠️ ECHAP ANNULE LA SAISIE, IL NE FERME PAS LE DOCUMENT : la surimpression ecoute Echap sur document,
      // et la touche y remonterait — on ouvrait un champ, on refermait tout le player.
      i.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); fin(true); } else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); fin(false); } });
      i.addEventListener('blur',function(){ fin(false); });
    }
    // Re-fit du document à la largeur réelle (resize fenêtre, ouverture/fermeture du chat ancré, plein écran)
    // en conservant la page courante. Débouncé pour rester fluide.
    // ⚠️ UN REPORT DE PAGE N EST VALABLE QUE TANT QUE PERSONNE N A NAVIGUE ENTRE-TEMPS.
    //
    // Une reconstruction ne peut pas restaurer la page tout de suite : les gabarits viennent d etre
    // poses et la geometrie n est pas encore stable. On differe donc de 30 ms. Mais ce report SURVIT a
    // une navigation faite dans l intervalle, et il la DEFAIT — le lecteur qui ouvre le panneau de
    // vignettes puis clique aussitot une vignette est ramene la ou il etait.
    //
    // Trouve par la forge, pas ici : en local les vignettes ne se rendaient pas, le banc attendait donc
    // bien au-dela des 30 ms et la course ne se produisait jamais. Reproduit ensuite en ouvrant le
    // panneau et en cliquant dans le meme instant.
    var tRestaurer=null;
    function restaurerPage(c){
      clearTimeout(tRestaurer);
      tRestaurer=setTimeout(function(){ tRestaurer=null; scrollToPage(c); },30);
    }
    function scrollToPage(p){
      // Toute navigation explicite PERIME le report en attente : c est ce qui ferme la course.
      clearTimeout(tRestaurer); tRestaurer=null;
      // Une page au-dela du plafond de defilement n arrive jamais : on s arrete a la derniere atteignable,
      // et l avis (deja visible dans ce cas) dit pourquoi.
      if(!onePage&&atteignables&&p>atteignables) p=atteignables;
      var el=pagesEl.querySelector('.page[data-p="'+p+'"]');
      // La page peut ne pas EXISTER encore : on se place a sa position calculee, on materialise, puis on aligne.
      if(!el){ scrollEl.scrollTop=Player.viewer.positionDe(p,geoPages()); reconcilierPages(true,p); el=pagesEl.querySelector('.page[data-p="'+p+'"]'); }
      if(el&&el.scrollIntoView) el.scrollIntoView({block:'start'});
    }
    // ⚠️ ET « NAVIGUER » NE SE RESUME PAS A CLIQUER. Le report ne se perimait qu au passage par
    // scrollToPage — donc au clic sur une vignette, une fleche, le sommaire. Le lecteur qui ouvre le
    // panneau puis fait DEFILER LE DOCUMENT LUI-MEME dans les 30 ms ne passe par rien de tout cela :
    // son geste etait defait et il revenait a sa page de depart. Meme course que ci-dessus, autre
    // porte. La forge l a trouvee en rendant les vignettes plus vite qu ici — le banc du clic, lui,
    // passait, parce qu un clic de vignette PASSE par scrollToPage.
    //
    // ⚠️ ON N ECOUTE PAS 'scroll'. La reconstruction en emet elle-meme : annuler le report sur sa
    // propre consequence le rendrait inutile, et le lecteur perdrait sa page a chaque refit — la
    // regression exacte que ce report existe pour empecher. On ecoute donc l ENTREE DU LECTEUR,
    // qu aucune mise en page ne fabrique.
    //
    // L ordre joue en notre faveur : ces evenements arrivent AVANT le clic qui arme un report (le
    // bouton du panneau et les vignettes sont HORS de scrollEl), jamais apres. Annuler ici ne peut
    // donc pas desarmer un report qui n existe pas encore.
    //
    // Ce que ca NE couvre PAS, et c est assume : une touche pressee alors que le document n a pas le
    // focus. Elle ne fait pas defiler le document non plus, donc il n y a rien a perimer.
    ['wheel','touchmove','pointerdown','keydown'].forEach(function(nom){
      scrollEl.addEventListener(nom,function(){ clearTimeout(tRestaurer); tRestaurer=null; },{passive:true});
    });
    // ⚠️ PAS window.__refit ICI : il commence par « if(!pdfDoc) return », donc il ne ferait RIEN sur un
    // document image — le meme garde qui laissait les images sans zoom avant le lot 1.
    // ── PANNEAU DE VIGNETTES ─────────────────────────────────────────────────────────────────────
    //
    // ⚠️ LE MOTEUR EXISTAIT DEJA, DANS LE CHAT — et une seule de ses parties ne se transpose pas.
    // gabarit-live.js fabrique des vignettes de pieces jointes avec un cache borne, une file de
    // concurrence, un chargement paresseux et des URL objet plutot que des data-URL. Tout cela sert
    // ici. Ce qui NE se transpose pas est le getDocument suivi d un destroy : ce panneau montre les
    // pages du document DEJA OUVERT. Le reprendre tel quel telechargerait le fichier une seconde fois
    // et ferait tourner deux workers sur le meme PDF.
    //
    // ⚠️ ET LE CACHE EST BORNE PARCE QU UN DOCUMENT NE L EST PAS. Cinq cents pages font cinq cents
    // boutons — c est peu — mais cinq cents canvas seraient le defaut que la fenetre glissante ferme
    // deja pour les pages. On garde les derniers, on rend les autres a l etat de gabarit, et
    // l observateur les refabrique s ils reviennent a l ecran.
    var VIGN_LARGEUR=132, VIGN_MAX=48, VIGN_PARALLELE=2;
    var vignOuvert=false, vignIO=null, vignFile=[], vignActifs=0, vignOrdre=[], vignFaites=Object.create(null), vignEchecs=Object.create(null);
    // ⚠️ LE SUIVI AUTOMATIQUE SE DESARME DES QUE LE LECTEUR TOUCHE LE PANNEAU. Sans ca, parcourir les
    // vignettes ramene sans cesse le panneau sur la page en cours et le lecteur se bat contre son
    // outil. On ecoute les GESTES, pas l evenement scroll : un defilement que NOUS provoquons ne doit
    // pas compter comme une intention du lecteur.
    var vignSuivi=true;

    function vignVider(bt){
      bt.innerHTML='';
      bt.style.height=Math.round(VIGN_LARGEUR*aspectEffectif())+'px';
      var s=document.createElement('span'); s.className='vg-n'; s.textContent=bt.dataset.p; bt.appendChild(s);
    }
    function vignEvincer(){
      while(vignOrdre.length>VIGN_MAX){
        var vieux=vignOrdre.shift();
        delete vignFaites[vieux];
        var bt=vignIn.querySelector('.vg[data-p="'+vieux+'"]');
        if(bt){ vignVider(bt); if(vignIO) vignIO.observe(bt); }
      }
    }
    function vignSuivante(){
      if(vignActifs>=VIGN_PARALLELE||!vignFile.length)return;
      var t=vignFile.shift(); vignActifs++;
      Promise.resolve().then(t).catch(function(){}).then(function(){ vignActifs--; vignSuivante(); });
    }
    function vignRendre(bt){
      var n=+bt.dataset.p;
      if(!pdfDoc||vignFaites[n])return;
      vignFaites[n]=1; vignOrdre.push(n); vignEvincer();
      // ⚠️ UN ECHEC DOIT POUVOIR ETRE RETENTE, ET C EST LE DEFAUT QUE LE CHEMIN PRINCIPAL DOCUMENTE
      // DEJA : « on ne marque pas RENDUE avant de l avoir fait ». Ici la marque est posee AVANT, pour
      // dedoublonner les demandes concurrentes ; il faut donc la RETIRER si le rendu echoue, sinon la
      // vignette reste vide pour toujours et plus rien ne la redemande. Trouve en mesurant : le
      // navigateur d essai rejetait chaque rendu, et la file avalait le rejet sans un mot.
      //
      // ⚠️ ET LA REPRISE EST BORNEE, PARCE QU OBSERVER UN ELEMENT DEJA VISIBLE RAPPELLE LE CALLBACK
      // TOUT DE SUITE. Re-observer sans compter fabriquerait une BOUCLE INFINIE des que les rendus
      // echouent en serie — un moteur trop ancien, une memoire pleine — et brulerait le processeur du
      // lecteur en silence. Mesure sur un navigateur ou chaque rendu echoue : sans borne, la file ne
      // se vidait jamais. Deux tentatives, puis on laisse la vignette vide plutot que de tourner.
      var oublier=function(){
        delete vignFaites[n];
        var j=vignOrdre.indexOf(n); if(j>=0) vignOrdre.splice(j,1);
        vignEchecs[n]=(vignEchecs[n]||0)+1;
        if(vignEchecs[n]<2 && vignIO && bt.isConnected) vignIO.observe(bt);
      };
      vignFile.push(function(){
        return pdfDoc.getPage(n).then(function(page){
          if(!vignFaites[n])return;                      // evincee pendant l attente
          var rotEff=Player.viewer.rotationEffective(page.rotate,rot);
          var v0=page.getViewport({scale:1,rotation:rotEff});
          var v=page.getViewport({scale:VIGN_LARGEUR/v0.width,rotation:rotEff});
          var c=document.createElement('canvas');
          c.width=Math.ceil(v.width); c.height=Math.ceil(v.height);
          return page.render({canvasContext:c.getContext('2d'),viewport:v}).promise.then(function(){
            if(!vignFaites[n])return;
            bt.style.height=''; bt.innerHTML=''; bt.appendChild(c);
            var s=document.createElement('span'); s.className='vg-n'; s.textContent=n; bt.appendChild(s);
          }, oublier);
        }, oublier);
      });
      vignSuivante();
    }
    function vignMarquer(p){
      if(!vignOuvert||!vignIn)return;
      if(vignSuivi){
        // On deplace le defilement DU PANNEAU, jamais scrollIntoView : celui-ci remonte la chaine des
        // ancetres scrollables et emporterait le document avec lui. La position est CALCULEE : le
        // bouton peut ne pas exister encore, et c est ce deplacement qui le fera naitre.
        var g=geoVign();
        vignIn.scrollTop=Math.max(0,Player.viewer.positionDe(p,g)-(vignIn.clientHeight-g.hauteurElement)/2);
        reconcilierVignettes(true);
      }
      var els=vignIn.querySelectorAll('.vg');
      for(var i=0;i<els.length;i++) els[i].classList.toggle('on',(+els[i].dataset.p)===p);
    }
    function geoVign(){ return {hauteurElement:Math.round(VIGN_LARGEUR*aspectEffectif())+VIGN_BORDURE,ecart:ESPACE_VIGN,decalageHaut:HAUT_VIGN}; }
    function vignCreer(i){
      var bt=document.createElement('button');
      bt.type='button'; bt.className='vg'; bt.dataset.p=i; bt.setAttribute('role','listitem');
      bt.setAttribute('aria-label','Aller à la page '+i);
      vignVider(bt);
      bt.addEventListener('click',function(){
        var n=+this.dataset.p; vignSuivi=true;
        if(onePage) showPage(n); else scrollToPage(n);
        vignMarquer(n);
      });
      if(vignIO) vignIO.observe(bt);
      return bt;
    }
    function vignRetirer(bt){ var n=+bt.dataset.p; try{ if(vignIO) vignIO.unobserve(bt); }catch(e){} delete vignFaites[n]; var j=vignOrdre.indexOf(n); if(j>=0) vignOrdre.splice(j,1); if(bt.parentNode) bt.parentNode.removeChild(bt); }
    // Meme fenetre virtuelle que les pages : seuls les boutons proches du visible existent.
    function reconcilierVignettes(force){
      if(!vignIn||!vignAvant||!vignApres||!vignOuvert||numPages<2)return;
      var g=geoVign();
      var f=Player.viewer.fenetreVirtuelle({debutVisible:vignIn.scrollTop||0,hauteurVisible:vignIn.clientHeight||0,hauteurElement:g.hauteurElement,ecart:g.ecart,decalageHaut:g.decalageHaut,total:Math.min(numPages,Player.viewer.pagesAtteignables({hauteurElement:g.hauteurElement,ecart:g.ecart,decalageHaut:g.decalageHaut,total:numPages})),marge:VIGN_MARGE_VIRTUELLE});
      if(!force&&f.debut===vignFenetre.debut&&f.fin===vignFenetre.fin)return;
      vignFenetre=f;
      var presents={}, els=vignIn.querySelectorAll('.vg');
      for(var i=0;i<els.length;i++){ var n=+els[i].dataset.p; if(n<f.debut||n>f.fin) vignRetirer(els[i]); else presents[n]=els[i]; }
      var suivant=vignApres;
      for(var p=f.fin;p>=f.debut;p--){ var bt=presents[p]; if(!bt){ bt=vignCreer(p); vignIn.insertBefore(bt,suivant); } else if(bt.nextSibling!==suivant){ vignIn.insertBefore(bt,suivant); } suivant=bt; }
      poserEspaceur(vignAvant,f.avant,ESPACE_VIGN); poserEspaceur(vignApres,f.apres,ESPACE_VIGN);
      var c=cur||1, elc=presents[c]||vignIn.querySelector('.vg[data-p="'+c+'"]'); if(elc) elc.classList.add('on');
    }
    function planifierVignettes(){ if(rafVign)return; var raf=window.requestAnimationFrame||function(fn){return setTimeout(fn,16);}; rafVign=raf(function(){ rafVign=0; reconcilierVignettes(false); }); }
    function vignConstruire(){
      if(!vignIn)return;
      if(vignIO){ vignIO.disconnect(); vignIO=null; }
      vignIn.innerHTML=''; vignFaites=Object.create(null); vignEchecs=Object.create(null); vignOrdre=[]; vignFile=[];
      if(!pdfDoc||numPages<2)return;
      vignIO=new IntersectionObserver(function(es){
        es.forEach(function(e){ if(e.isIntersecting){ vignIO.unobserve(e.target); vignRendre(e.target); } });
      },{root:vignIn,rootMargin:'220px 0px'});
      vignAvant=espaceur('vignAvant'); vignApres=espaceur('vignApres'); vignIn.appendChild(vignAvant); vignIn.appendChild(vignApres);
      vignFenetre={debut:0,fin:0};
      reconcilierVignettes(true);
      vignMarquer(cur||1);
    }
    function basculerVignettes(){
      vignOuvert=!vignOuvert;
      if(vignOuvert) compter('vignettes');
      document.body.classList.toggle('vign-on',vignOuvert);
      var b=document.getElementById('vignBtn'); if(b) b.setAttribute('aria-pressed',vignOuvert?'true':'false');
      var v=document.getElementById('vign'); if(v) v.setAttribute('aria-hidden',vignOuvert?'false':'true');
      if(vignOuvert){ vignSuivi=true; vignConstruire(); }
      else if(vignIO){ vignIO.disconnect(); vignIO=null; vignIn.innerHTML=''; vignFaites=Object.create(null); vignEchecs=Object.create(null); vignOrdre=[]; vignFile=[]; }
      // Le cadre a change de largeur : le document se recalcule, en gardant sa page.
      var c=cur||1;
      if(pdfDoc||IS_IMG){ build(); if(onePage) showPage(c); else restaurerPage(c); }
    }

    function tournerDe(quarts){
      compter('rotation');
      rot=Player.viewer.rotationEffective(rot,quarts*90);
      // En presentation, l audience suit : le meme message que la page, donc le meme ordre.
      try{ if(PRES) pushPage(); }catch(e){}
      var c=cur||1;
      if(!pdfDoc && !IS_IMG) return;
      build();
      if(vignOuvert) vignConstruire();   // la proportion des vignettes a change
      if(onePage) showPage(c); else restaurerPage(c);
    }
    // ⚠️ UNE IMAGE SE RE-AJUSTE AUSSI (17/12) : la garde etait « pas de pdfDoc », et une image gardait la taille du cadre
    // d ouverture quand la fenetre s agrandissait ou passait en plein ecran.
    window.__refit=function(){ if(!pdfDoc&&!(IS_IMG&&numPages))return; placerPastille(); var c=cur||1; build(); restaurerPage(c); };
    window.__allerPage=scrollToPage;   // le saut d audience cherchait l element par data-p : il n existe plus forcement
    // ⚠️ UN RESIZE N EST PAS FORCEMENT UN CHANGEMENT DE LARGEUR. Au telephone, la barre du navigateur qui se
    // replie, le clavier, la rotation d un autre panneau changent la HAUTEUR seule — et chacun reconstruisait
    // tout le document : huit pages repassees en gabarits gris d un coup, la lecture recalee de 240 px (banc
    // du 19/12). On ne reconstruit que si la largeur de page change ; la page entiere et le mode une page
    // dependent de la hauteur, eux, et se re-ajustent toujours. Hors telephone, on reconstruit aussi quand la
    // nouvelle hauteur ferait paraitre un filet de la page suivante.
    var _rzT; window.addEventListener('resize',function(){ clearTimeout(_rzT); _rzT=setTimeout(function(){
      if(pdfDoc&&!onePage&&ajust!=='page'&&Math.round(targetWidth())===largeurConstruite&&(window.innerWidth<=820||ecartVoulu()===ESPACE_PAGES)){ placerPastille(); return; }
      window.__refit(); },160); });
    // ÉCRAN PARTAGÉ mobile : le fond au-dessus/en-dessous du document prolonge les couleurs de la page
    // (échantillon des bords haut/bas du canvas) — du header jusqu'à la vidéo, dynamique à chaque page.
    function vsplitTint(){ if(!document.body.classList.contains('vsplit'))return;
      var el=document.querySelector('.page[data-p="'+(cur||1)+'"] canvas'); if(!el)return;
      try{ var cx=el.getContext('2d'); var w=el.width,h=el.height; if(!w||!h)return;
        function avg(y,rows){ var d=cx.getImageData(0,y,w,rows).data,r=0,g=0,b=0,n=d.length/4;
          for(var i=0;i<d.length;i+=4){ r+=d[i]; g+=d[i+1]; b+=d[i+2]; }
          return 'rgb('+Math.round(r/n)+','+Math.round(g/n)+','+Math.round(b/n)+')'; }
        var top=avg(2,3), bot=avg(Math.max(0,h-5),3);
        scrollEl.style.background='linear-gradient(180deg,'+top+' 0%,'+top+' 42%,'+bot+' 58%,'+bot+' 100%)';
      }catch(e){ /* canvas indisponible → fond par défaut */ } }
    function annulerTout(){
      for(var k in taches){ try{ taches[k].cancel(); }catch(e){} }
      taches={};
    }
    // Rend une page a l etat de reserve : on retire le canvas et la couche texte, on remet la boite
    // avec sa hauteur estimee. Le defilement ne bouge pas, et la page se re-rendra si on y revient.
    function libererPage(n){
      genPage[n]=(genPage[n]||0)+1;             // invalide tout callback en vol pour CETTE page
      var el=pagesEl.querySelector('.page[data-p="'+n+'"]'); if(!el)return;
      if(taches[n]){ try{ taches[n].cancel(); }catch(e){} delete taches[n]; }
      var w=Math.round(targetWidth());
      jeterDessin(el.querySelector('.garde')); el.innerHTML=''; mettreEnAttente(el,n);
      el.style.width=w+'px'; el.style.height=hauteurA(w,n)+'px';
      delete rendered[n]; delete enCours[n];
      // Filet : observer a nouveau fait redire a l observateur ou en est la page. Si elle est dans sa zone,
      // elle se redessine au lieu de rester un cadre « Page N » jusqu au prochain aller-retour.
      try{ if(io){ io.unobserve(el); io.observe(el); } }catch(e){}
    }
    // ATTENTION : ON BORNE PAR UN BUDGET DE PIXELS, PAS SEULEMENT PAR UN NOMBRE DE PAGES.
    // Deux pages A4 sur un ecran ×3 pesent plus que dix vignettes : compter les pages laisserait
    // passer le cas qui fait tomber l onglet. On garde donc la fenetre courante, et on evince
    // au-dela — le nombre de canvas reste borne quel que soit le parcours du document.
    function evincerLoin(centre){
      // ATTENTION : LE MODE UNE-PAGE EVINCAIT ZERO, ET MON COMMENTAIRE DISAIT POURQUOI — A TORT.
      //
      // Il portait « une seule page affichee : rien a evincer ». Une seule est AFFICHEE, mais
      // showPage() rend la page courante ET la suivante a chaque navigation, et toutes les
      // precedentes restent dans le DOM. Une presentation guidee de 100 pages finissait donc avec
      // pres de 100 canvas — exactement le defaut que la fenetre glissante ferme ailleurs.
      // Un raisonnement faux ecrit avec assurance fait passer un defaut pour une intention.
      // (Releve par un audit externe.)
      var marge = onePage ? 1 : MARGE_PAGES;    // une-page : courante, suivante, precedente
      // ATTENTION : ON PARCOURT L UNION DES TROIS REGISTRES. rendered seul ignore ce qui est EN
      // VOL : une page eloignee dont le getPage n est pas resolu continuait a travailler, et sa
      // couche texte pouvait se poser plus tard sur une page deja liberee.
      var vus = Object.create(null);
      for(var a in rendered) vus[a]=1;
      for(var b in enCours) vus[b]=1;
      for(var c in taches) vus[c]=1;
      for(var k in vus){
        var n=+k;
        // Une page que l observateur voit encore n est pas « loin », quel que soit son numero : des doubles
        // pages basses tiennent a quatre ou cinq dans l ecran et sa marge. Le budget reste borne par la
        // fenetre virtuelle, qui retire du DOM — et libere — tout ce qui en sort.
        if((n<centre-marge || n>centre+marge) && !dansZone[n]) libererPage(n);
      }
    }
    function renderPage(n,el){
      if(rendered[n]||enCours[n])return;
      // ATTENTION : ON NE MARQUE PAS « RENDUE » AVANT DE L AVOIR FAIT. rendered[n]=1 etait pose ici,
      // donc un echec de getPage ou de render laissait la page marquee pour toujours : elle ne se
      // retentait jamais et restait vide. On distingue « en cours » de « aboutie ».
      enCours[n]=1;
      var gen=renderGen, monGenPage=genPage[n]||0;
      if(IS_IMG){
        var w=Math.round(targetWidth());
        // Au zoom, la meme image, simplement plus grande : la recharger la ferait clignoter.
        var im=el.querySelector('img.garde')||document.createElement('img');
        im.className=''; im.removeAttribute('aria-hidden'); im.removeAttribute('style');
        if(im.getAttribute('src')!==imgSrc) im.src=imgSrc;
        im.alt=''; im.style.display='block';
        quitterAttente(el); el.textContent=''; el.style.width=w+'px';
        // ⚠️ UN DOCUMENT IMAGE N A PAS DE VIEWPORT : sa rotation ne peut etre qu une transformation CSS.
        // Et un element transforme occupe TOUJOURS sa boite d origine — sans echanger les dimensions du
        // cadre et sortir l image du flux, la mise en page se disloque : la page suivante viendrait se
        // poser par-dessus.
        if(rot===90||rot===270){
          im.style.width=Math.round(w/(firstAspect||1))+'px';
          im.style.position='absolute'; im.style.left='50%'; im.style.top='50%';
          im.style.transform='translate(-50%,-50%) rotate('+rot+'deg)';
          el.style.height=Math.round(w*aspectEffectif())+'px';
        } else {
          im.style.width=w+'px'; el.style.height='';
          if(rot===180) im.style.transform='rotate(180deg)';
        }
        el.appendChild(im);
        im.onload=function(){ if(gen!==renderGen)return; delete enCours[n]; rendered[n]=1; hideLoader(); };
        im.onerror=function(){ delete enCours[n]; };      // reessayable
        if(im.complete){ delete enCours[n]; rendered[n]=1; hideLoader(); }
        return;
      }
      pdfDoc.getPage(n).then(function(page){
      // Un build() est passe (generation globale), ou CETTE page a ete liberee entre-temps.
      if(gen!==renderGen || monGenPage!==(genPage[n]||0)){ delete enCours[n]; return; }
      // ATTENTION : LE DPR N ETAIT PAS PLAFONNE. Sur un ecran ×3, une page de 900 px de large fait
      // pres de 10 M pixels, soit environ 39 Mo de tampon pour UNE page — le gain visuel au-dela de
      // ×2 est nul, le cout est quadratique. On plafonne le DPR, puis on plafonne le NOMBRE DE
      // PIXELS du canvas : deux bornes, parce que le zoom peut faire grandir la page independamment
      // de la densite de l ecran.
      // ⚠️ ON COMPOSE, ON N ECRASE PAS. La documentation de getViewport dit : « si omise, la rotation
      // vaut celle de la page ». Passer une valeur ABSOLUE ecraserait donc le /Rotate du fichier — que
      // portent tres couramment les documents numerises en paysage. Un « remettre a zero » qui passerait
      // 0 ne redresserait pas un document de travers : il COUCHERAIT un document qui etait droit. La
      // composition vit dans src/viewer.ts, ou elle est eprouvee.
      if(noterAspect(n,page)) planifierTailles();
      var rotEff=Player.viewer.rotationEffective(page.rotate,rot);
      var scale=Math.min(5,targetWidth()/page.getViewport({scale:1,rotation:rotEff}).width);
      var v=page.getViewport({scale:scale,rotation:rotEff});
      // ATTENTION : LE PLANCHER A 1 CREVAIT LE BUDGET, ET LE BUDGET ETAIT ANNONCE.
      //
      // L ancienne formule reduisait le DPR sans jamais le laisser descendre SOUS 1. Or au zoom
      // maximal la taille CSS a elle seule depasse le budget : a 300 %, une page de 4110×5319 CSS
      // faisait 21,9 M pixels — soit ×5,5 le plafond annonce, environ 83 Mo de tampon pour UNE
      // page. Le plancher visait la nettete ; il annulait la borne exactement quand elle servait.
      //
      // Le facteur se calcule donc depuis la taille CSS, borne par trois choses a la fois : le
      // plafond de densite, la densite REELLE de l ecran (ne jamais sur-rendre), et le budget de
      // pixels — qui peut le faire descendre sous 1. Verifie par calcul sur cinq configurations
      // avant d etre ecrit. (Releve par un audit externe.)
      var pixelsCss=Math.max(1, v.width*v.height);
      var dpr=Math.min(DPR_MAX, window.devicePixelRatio||1, Math.sqrt(PIXELS_MAX/pixelsCss));
      var c=document.createElement('canvas');
      c.setAttribute('role','img'); c.setAttribute('aria-label','Page '+n);
      c.width=Math.floor(v.width*dpr); c.height=Math.floor(v.height*dpr);   // backing store HD → net comme du natif
      c.style.width=v.width+'px'; c.style.height=v.height+'px';
      var garde=el.querySelector('.garde'); el.style.height=''; quitterAttente(el); el.textContent=''; el.style.width=v.width+'px'; el.appendChild(c); if(garde) el.appendChild(garde); // classList.remove (PAS className=) : ne pas écraser .cur — en mode une-page la page disparaissait une fois rendue (refit après réduction/réouverture du chat)
      var tache=page.render({canvasContext:c.getContext('2d'),viewport:v,transform:dpr!==1?[dpr,0,0,dpr,0,0]:null});
      taches[n]=tache;
      tache.promise.then(function(){
        if(taches[n]===tache) delete taches[n];
        if(gen!==renderGen || monGenPage!==(genPage[n]||0)){ delete enCours[n]; return; }
        delete enCours[n]; rendered[n]=1;                  // AVEREE, pas seulement demandee
        jeterDessin(garde);
        releverTeinte(n,c);
        hideLoader(); if(n===cur)setTimeout(vsplitTint,60);
      },function(){
        // Annule ou en echec : on retire la marque pour que la page puisse etre retentee.
        if(taches[n]===tache) delete taches[n];
        delete enCours[n];
      });
      // Couche texte (sélection). En pdf.js v3, les spans utilisent font-size:calc(var(--scale-factor)*Npx)
      // → SANS --scale-factor, taille nulle = pas de sélection. On le pose sur le conteneur.
      try{ page.getTextContent().then(function(tc){
        // ATTENTION : LA COUCHE TEXTE ARRIVE APRES, ET SE POSAIT SUR UNE PAGE LIBEREE. Elle
        // ressuscitait alors une page remise en reserve — visible comme un bloc de texte
        // selectionnable flottant sur un cadre vide.
        if(gen!==renderGen || monGenPage!==(genPage[n]||0)) return;
        var tl=document.createElement('div'); tl.className='textLayer'; tl.setAttribute('data-p',String(n));
        tl.style.width=v.width+'px'; tl.style.height=v.height+'px'; tl.style.setProperty('--scale-factor', scale); tl.style.setProperty('--total-scale-factor', scale);
        el.appendChild(tl);
        // La couche est gardee sur son conteneur : la recherche (#612) y retrouve ses span (textDivs), et surligne de
        // nouveau quand elle a fini de se poser.
        try{ var couche=new pdfjsLib.TextLayer({textContentSource:tc,container:tl,viewport:v}); tl.__couche=couche; var posee=couche.render(); if(posee&&posee.then) posee.then(function(){ if(rech.ouvert) surligner(); },function(){}); }
        catch(e){ try{ pdfjsLib.renderTextLayer({textContentSource:tc,container:tl,viewport:v}); }
        catch(e2){ try{ pdfjsLib.renderTextLayer({textContent:tc,container:tl,viewport:v}); }catch(e3){} } }
      }); }catch(e){}
    },function(){ delete enCours[n]; }); }
    // ── Assistant IA « présentateur » : chat requête/réponse (bot-start/bot-say) + saut de page piloté ──
${botOn && botBrowser ? botBrowser.botViewerJs(ICONS) : ""}
  })();
  </script>
</body></html>`;
}

// CSP de la page audience (Présenter) : pdf.js vient de NOTRE origine ; supabase-js (jsdelivr) et la connexion
// Realtime (https + wss vers le projet Supabase). Plus permissive que la visionneuse, limitée à cette page.
/**
 * Les origines d'images qu'une page a le droit de charger.
 *
 * ⚠️ FOURNIR UNE URL SANS AUTORISER SON ORIGINE REVIENT À NE PAS LA FOURNIR — avec l'apparence du
 * contraire. Le HTML est parfait, le fichier répond 200, et le navigateur refuse quand même. C'est
 * arrivé en 0.1.47 : la marque du client était résolue, écrite dans la page, et bloquée. Le chemin
 * du lien tracé ajoutait bien son origine ; celui de l'aperçu, non. Deux politiques sur la même
 * instance, à la même minute.
 *
 * ⚠️ ET AUCUNE SONDE SERVEUR NE PEUT LE VOIR. Le HTML rendu est correct, le script se compile, le
 * paquet est conforme. Ni notre étape de fumée, ni la garde d'artefact, ni un test qui exécute la
 * page ne mordent : seul un navigateur le montre. C'est le second hôte qui l'a vu, à l'œil, chez son
 * client.
 *
 * D'où cette fonction : une seule liste, pour toutes les routes qui rendent la visionneuse. La
 * remplir est une décision ; l'oublier n'est plus possible, parce qu'il n'y a plus qu'un endroit.
 *
 * ⚠️ CE QU'ELLE NE COUVRE PAS, ET QUI EST UN AUTRE PROBLÈME. La page d'AUDIENCE affiche les avatars
 * des participants, qui arrivent par la présence — donc à l'exécution, et depuis autant d'origines
 * qu'il y a de membres chez l'hôte. Aucune liste posée au rendu ne peut les prévoir. Les
 * pré-autoriser demanderait d'élargir la politique à une origine d'hôte entière, ce qui est une
 * décision à prendre séparément, pas un oubli à corriger ici.
 *
 * ⚠️ ON NE DÉRIVE PAS CETTE LISTE DU HTML RENDU, et c'est délibéré. Ce serait plus général et ça
 * viderait la politique de son sens : autoriser tout ce que la page référence, c'est autoriser aussi
 * ce qu'une valeur mal filtrée y aurait glissé. La liste porte des CHAMPS connus, pas des URL
 * trouvées.
 */

module.exports = { init, titreOnglet, viewerHtml };
