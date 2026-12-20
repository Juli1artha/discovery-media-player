# API reference

The English reference for what a host application can call, and what it must implement.
The full contract — with the reasoning, the dated journal of every boundary change, and the
requests hosts have made — is [`HOST-CONTRACT.md`](HOST-CONTRACT.md), in French. **When the two disagree,
the contract wins.**

Everything below is served by one handler. Mount it wherever you like; the paths are yours.

---

## What the package exposes

Ten subpaths, and they do not all promise the same thing. The list below is generated from a
single declaration ([`tools/surface-publique.mjs`](../tools/surface-publique.mjs)); CI refuses an
export that is not classified here, and a classification that no longer matches `package.json`.

| Import | Status | What it gives you |
|---|---|---|
| `discovery-media-player` | **stable** | the request handler and its `init(context)` — the entry point |
| `discovery-media-player/bridge` | **stable** | the `postMessage` message contract a host imports. MIT |
| `discovery-media-player/context/standalone` | **stable** | `createStandaloneContext(env)` — a complete context built from the environment |
| `discovery-media-player/context/storage` | *experimental* | the file relay's decisions: allowed origins, local root, displayable extensions |
| `discovery-media-player/shares` | *experimental* | the tracked-link layer: creation, re-share, reading sessions |
| `discovery-media-player/presentations` | *experimental* | the live-presentation layer: state, presence, chat, attachments |
| `discovery-media-player/brands` | *experimental* | resolving a link's brand at display time |
| `discovery-media-player/contrat` | document | [`HOST-CONTRACT.md`](HOST-CONTRACT.md), resolvable by path |
| `discovery-media-player/retention` | document | [`RETENTION.md`](RETENTION.md), same |
| `discovery-media-player/package.json` | manifest | required by npm and by anything reading the version |

**What the two statuses commit us to.** A **stable** export is documented, exercised by the
examples or by CI, and does not disappear without a version that announces it — build on those.
An *experimental* export is published because hosts already import it, but its shape is not
frozen: it can change within a minor version. It is not a contract, and this table exists so that
you learn that here rather than on an upgrade.

⚠️ **Nothing is being removed.** The four experimental subpaths lack a documented use, which is a
reason to label them honestly — not to drop them: removing one would break a host importing it
today without our knowing. If a removal ever comes, it comes in a version that says so.

### Types

The three **stable** exports ship TypeScript declarations, and CI keeps that promise honest: a
stable export with no `types` entry fails the build, and a consumer fixture is installed from
`npm pack` into an empty project and compiled in strict mode — because a `.d.ts` that is perfect
in the clone but missing from the tarball helps nobody. That fixture is also **mutated** (a
required context field removed, a wrong authorisation signature, a request without headers) and
each mutation must be rejected: types that accept anything verify nothing.

`ContextePlayer` is the one worth importing — it is the shape *you* implement, field by field:

```ts
import { init, handler } from "discovery-media-player";
import type { ContextePlayer } from "discovery-media-player";
import { createStandaloneContext } from "discovery-media-player/context/standalone";

init(createStandaloneContext(process.env));
```

The declarations require **no `@types/node`**: a type that drags a dependency behind it is a
hidden tax on whoever reads it. They describe the boundary — `docs/HOST-CONTRACT.md` remains the
contract, and when the two disagree, the contract wins and the declarations are what gets fixed.

The four *experimental* subpaths are deliberately untyped: "not frozen" and "here is its exact
shape" would contradict each other.

⚠️ **`__`-prefixed symbols are not part of any of this.** `require("discovery-media-player")`
hands back `__relayerFichier` and `__jsonPourScript` — the prefix *says* internal, it prevents
nothing. They exist for the benches; CI now lists them, so a new one has to be decided rather
than discovered. Do not import them.

---

## Identify an instance

```http
GET /api/doc?contract=1
```

```json
{
  "product": "discovery-media-player",
  "contract": 1,
  "version": "0.1.0",
  "capabilities": ["docshare", "presentations", "embed-denied", "host-fetch", "brand-reference"],
  "plugins": { "bot": false, "visitors": false, "brandIntro": false, "botBrowser": false, "providerQuotas": false }
}
```

No session, no database, no cache — it must answer when nothing else does. It carries no URL,
no secret and no hostname: a diagnostic endpoint that leaks its configuration is a gift to
whoever probes it.

**Pin `contract`.** It changes only on a break; adding an action, a parameter or a refusal reason
does not move it. Test `capabilities` by **presence**, never by order. Use `plugins` to refuse to
start when you depend on something this instance does not have.

---

## Pages

| Request | What it serves |
|---|---|
| `GET /api/doc?slug=<slug>` | the tracked document page (usually behind `/doc/:slug`) |
| `GET /api/doc?slug=<slug>&file=1` | the file itself, `Range`-aware |
| `GET /api/doc?present=<slug>` | the live audience page (usually `/present/:slug`) |
| `GET /api/doc?preview=1&url=<file>&name=<name>` | internal preview — no tracked link, no analytics |
| `GET …&stream=1` | streams the previewed file |
| `GET /api/doc?asset=pdf` | the embedded pdf.js bundle — no CDN, ever |
| `GET /api/doc?asset=pdfworker` | its worker, served from the same origin |
| `GET /api/doc?asset=pdfwasm&f=/<file>` | pdf.js's image decoders — `openjpeg.wasm`, `jbig2.wasm` and their two `_nowasm_fallback.js`, nothing else |

⚠️ **The three `asset` values are exact, and anything else is a plain `404`.** They were readable only
in the source until the second host guessed `?asset=worker`, got a bare 404, and reported it as a
possible defect. It was not one — the value is `pdfworker` — but the contract was an exact string
nobody could discover, and the refusal named nothing. A route whose accepted values live only in the
code turns every integrator's first guess into a bug report.

All three are served from the player's own origin **on purpose**: a viewer that fetched its engine from a
CDN would hand a third party the ability to run script inside the page that displays your documents.

Common parameters: `title`, `docId`, `by` (presenter name), `av` (avatar), `uemail` (a member —
this is what routes the session to *internal* analytics), `autopresent=1`, `resume=<slug>`,
`embed=1`.

**`/doc/:slug` and `/present/:slug` are permanent.** They live in emails sent to other people;
a broken tracked link is a commercial relationship landing on an error page.

---

## Actions

`POST /api/doc` with a JSON body carrying `action`.

**Public** — no authentication:
`open` · `page` · `heartbeat` · `session` (analytics; internal sessions carry `internal: true`)
· `present-start|page|end|touch|adopt` · `present-attend` · `present-chat` · `present-react` ·
`present-msg-edit|delete` · `present-chatlock` · `present-upload-url` · `reshare`

**Authenticated** (`Authorization: Bearer <jwt>`, verified through `identity.verifyToken`):
`present-list|reclaim|handover|owner-end|stats|doc-list|switch|content` ·
`docshare.create|list|revoke|setauth|overview|sessions|sessionsByRecipient|test`

**Trusted host or admin** — `retention.run`: runs the retention purge (see
[`docs/RETENTION.md`](RETENTION.md)). Authenticated by a trusted-host call
(`identity.isTrustedHostCall`) or an admin JWT. Body accepts `{ dryRun?, taille?, plafond? }`;
`dryRun: true` counts without deleting. Responds `{ ok, dryRun, efface, rapport }` where `rapport`
carries, per table, `{ examinees, supprimees, tronque }`. An unknown `action` is rejected with
`400 unknown-action`; a bodiless analytics POST requires an `event` of `open|page|heartbeat|session`.

**Trusted host** (`identity.isTrustedHostCall`, the `x-player-share-secret` header) — two
`docshare.*` actions and no others: `docshare.create` (a link without a nominative recipient,
optionally attested — see [*Counting the reads of a visitor you vouch for*](HOST-CONTRACT.md)) and
`docshare.sessions`, which then answers `{ ok, sessions, scope: "host" }` restricted to the sessions
of links that have no author **and** an attested address. Every other `docshare.*` action with the
secret is `403`.

### Who may manage tracked links

Every `docshare.*` call asks your wiring:

```js
identity.canManageShares(user, action) // → boolean
```

- **The player verifies the token; you decide the rights.** It does not know the business roles of
  an application it does not know. **No answer, or a failing rule, means refusal.**
- **The action is passed** (`create`, `list`, `list.all`, `revoke`, `setauth`, `overview`,
  `sessions`, `test`) because hosts separate ordinary sending from administration. With a single
  boolean, either salespeople cannot send anything, or everyone can revoke everyone's links.
  A host without that distinction ignores the argument.
- **`list.all`** is an extra question asked during a listing **and during either reading of
  sessions**. Answering no restricts the response to what the caller's own links caused; the
  response carries `scope: "all" | "mine"`. Without it, a salesperson would see who else the
  document was sent to — their colleagues' prospects, with their addresses and IPs.
- **The scope follows the chain of origin, not the last link.** A forwarded re-share is recorded as
  created by the person who forwarded it, so a salesperson's own re-shared links belong to their
  scope: they caused those readings. A session whose chain cannot be resolved — an unknown link, a
  missing ancestor — is shown to nobody but `list.all`.

#### `docshare.sessionsByRecipient` — one person, every document

```js
{ action: "docshare.sessionsByRecipient",
  email: "dana@example.org",   // required
  since: "2024-01-01T00:00:00Z", // optional; defaults to the 24-month analytics window
  cursor: "<from the previous page>", limit: 100 }   // limit is clamped to 1…500
→ { ok: true, sessions: [ { doc_id, slug, parent_slug, … } ], cursor, scope }
```

⚠️ **`cursor: null` marks the end — never the length of the page.** The scope filter is applied
after the read, so under `scope: "mine"` a page can be shorter than `limit`, or even empty, while
more remains. The cursor carries the position of the last row **examined**, which is why nothing is
skipped or served twice; a caller that stops on a short page loses the rest.

⚠️ **A session's payload is an allow-list, and two columns are deliberately off it.** Until
`0.1.147` both session readings returned the row as stored. What ships now is: identifiers
(`session_id`, `slug`, `doc_id`, `recipient_email` and the filiation), reading behaviour
(`num_pages`, `max_page`, `total_seconds`, `pages_time`), the client as read by a human (`device`,
`os`, `browser`), and the timestamps. What a session says of its **link** is added by name, from the
link's row: `recipient_name`, the filiation, and `attested_recipient_email` — the address a trusted
host vouched for, `null` on every other link. It is never copied into the sessions table, and on an
attested link `recipient_email` stays `null`: that field also decides who may send in the link's name
when it is forwarded.

| withheld | why |
|---|---|
| `ip` | the datum [`docs/RETENTION.md`](RETENTION.md) calls *the most sensitive in the schema*, which nothing in the player reads back. A presentation attendee's address is kept as a salted HMAC; a reader's was served in the clear. ⚠️ Since `0.1.147` it is also **never written**, and migration 0026 erases what was there: the column is then always `NULL`, and is removed in a later release — see [*Purging the reader IP*](RETENTION.md) |
| `ua` | the raw User-Agent — a fingerprinting vector, and **redundant**: `device`, `os` and `browser` are derived from it at write time and are served. The full string carries nothing more that a reader of the record reads, only enough to recognise one device across sessions. ⚠️ Since `0.1.147` it is also **never written**, and migration 0027 erases what was there, on this table and on `commercial_doc_views` — see [*Purging the reader IP and User-Agent*](RETENTION.md) |

Both are still **recorded** (purged at thirteen months): not serving a column and not keeping it are
two different decisions. **A column added to the table later does not leave by default** — it has to
be put on the list, which makes shipping it a decision rather than an oversight.

Sessions are ordered by `(last_at, session_id)` descending. The second coordinate is not decorative:
two sessions can share a timestamp, and a cursor on time alone would drop one of them.

**Known limit: two scopes, not three.** The player knows *all* and *mine*. A host whose model has
an intermediate scope (team, agency, territory) cannot express it. The shape of the fix is already
clear — `canManageShares` returning a list of emails whose links the caller may see, filtered on
`created_by` — but no host has the population to need it yet, and an unused code path is an
untested one.

---

## The postMessage bridge

Described once, in [`src/bridge.ts`](../src/bridge.ts), imported by both sides. **That file is
MIT** so you can import it rather than copy constants: a `3dd-doc-embed-ready` retyped by hand is
a contract in two copies, and the day the prefix changes only one of them knows.

Messages are validated **by type, not by origin** — a strict origin check broke reception in
production, and everything crossing the boundary is either harmless or re-verified server-side.
`slug` is bounded (`[A-Za-z0-9_-]{1,64}`), `reason` too (`[a-z-]{1,40}`, `unknown` otherwise).

**player → host:** `close` · `share` · `embed-ready` · `embed-denied {reason}` · `present-left` ·
`present-denied` · `present-invite {slug}` · `present-handover {slug}` · `present-switch {slug}` ·
`present-started {slug}` · `present-ended {slug}` · `present-attached {slug}` ·
`present-attach-failed {slug, reason}`

**host → player:** `handover-done` · `present-attach {slug, control}`

`present-attach` is the one message that carries a **secret**, a presentation's control token, from
the host to the page. It is the exception to "by type, not by origin": the page accepts it only from
`window.parent`, whose origin `frame-ancestors` has already restricted, and `sendToPlayer` posts it
to the frame's origin rather than `"*"`. The page then calls `present-adopt` (`{ slug, control }` →
`{ ok, page, rotation, seq }`). It takes over piloting without regenerating the token, and continues
from the write rank the server has already reached. The flow, the failure reasons and what attaching
does not do are in [the host contract](HOST-CONTRACT.md#starting-a-presentation-from-the-host-present-attach).

### Refusals: `embed-denied`

An embedded host waiting for `embed-ready` is tempted to treat silence as a timeout and fall back
to the browser's own viewer. **That is a security hole**, because silence covers two opposite
cases: the player is absent, or the player *refuses*. Falling back in the second case opens the
document the player just closed.

| `reason` | What happened | **Host behaviour** |
|---|---|---|
| `revoked` | unknown or revoked link | do not open |
| `auth-required` | restricted document, visitor not signed in | do not open (the wall stays up; they can sign in there) |
| `auth-unavailable` | restricted document, access wall missing from the instance | do not open |
| `ended` | presentation over or unknown | do not open |
| `url-not-allowed` | the file URL is not covered by the guard | **open**, and report the configuration |

The rule underneath, safer than the list: **never fall back on a refusal of *access*; you may fall
back on an inability to *reach*.** And "do not fall back" applies to what you **offer**, not only
to what you do automatically — an "Open ↗" button left in place is falling back one second later.

`url-not-allowed` is only ever emitted by the internal preview, whose reader is already
authenticated on your side. If it ever appeared on a public path, that row would have to change
first.

---

## What you implement

```js
player.init(context)
```

| | |
|---|---|
| `storage.isAllowedUrl(url)` · `fetchFile(url, {range})` · `put(...)` | where files may be read from — see [ARCHITECTURE](ARCHITECTURE.md#where-files-may-come-from) |
| `storage.signUpload(bucket, path)` → `{token, publicUrl}` | signs a chat-attachment upload. **Optional**: absent ⇒ attachments are refused, and the player says so. The core must not hold the key that signs. |
| `db.request(path, opts)` · `selectAll(path)` | PostgREST-shaped — see [what is portable](#what-is-portable-and-what-is-not) |
| `db.count(path)` → `number` \| `null` | **Optional**: *how many rows does this path select?* Absent ⇒ the player counts rows instead, bounded, and says so. Answer `null` when you cannot say — never `0` |
| `identity.verifyToken(header)` · `roleOf` · `isAdmin` · `canManageShares(user, action)` | your permission model |
| `identity.isTrustedHostCall(headers)` → `boolean` | **Optional**: lets *your server* create links in its own name. Absent ⇒ that path does not exist. The core never sees the secret; it asks, you answer. |
| `branding.name` · `poweredBy` · `loaderName` · `logo()` · `forKey(key)` · `title(base, qualifier)` | three identities, see below |
| `limits.allow(key, max, windowSeconds)` | fail-open: a rate limiter that is down must not kill a viewer |
| `mail.send(message)` → `{sent: true}` \| `null` | see [the message shape](#mailsendmessage) |
| `errors.capture(error, meta)` | |
| `legal.sourceUrl` · `legalUrl` · `privacyUrl` · `trackingNotice` | shown to readers, in a collapsed pill at the bottom-left of the viewer: its label (« Lecture mesurée », or « Informations » when nothing is measured) is always visible, the full notice and the three links are one click away and always in the served HTML |
| `legal.trackingNoticeAnonymous` | **Optional**: the notice for a link nobody sent. Absent ⇒ falls back to the first, rather than showing none. |
| `config.supabaseUrl` · `supabasePublishableKey` · `mapsKey` · `extraFrameAncestors` | consumed as given — `supabaseUrl` **without a trailing slash**, the core no longer re-normalises |
| `config.separateIssuer` · `hostShare` · `hostMail` | booleans echoed by the identity card: what is *configured*, next to what the code *can* do |
| `schema` | migrations this instance still waits for — reported from what was already asked; `&schema=1` probes on demand, with a control column separating *missing* from *unreachable* |
| `plugins` | optional, host-owned |

`context/standalone.js` implements all of it from environment variables — start there and replace
only what is yours. See [`examples/vercel/player-context.js`](../examples/vercel/player-context.js).

### `branding.forKey(key) → { logo, name, dark } | null`

| Field | Role |
|---|---|
| `logo` | URL shown by the loader and the access wall |
| `name` | **the fallback when the logo fails to load** — the most-forgotten field, and the only one that helps when everything else fails |
| `dark` | loader on a dark background |

`null` (unknown key, deleted client) falls back to the instance's brand. That is expected
behaviour, not an error.

**Three identities meet on a document page and must not be confused:** the *product* serving the
page (tab title, "Powered by"), the *operator* running the instance (the loader — the first thing
a reader sees), and the *client* whose document is shown (`brand_logo` / `brand_key` on the link,
which takes the loader's place). Mixing them puts a product name where a reader expects a brand.

---

## What is portable, and what is not

The handler is genuinely framework-agnostic: serverless, Express, a bare `http.createServer`, the
bundled standalone server. That claim is tested, not asserted.

**The database is not.** `db.request(path, opts)` takes PostgREST paths — `commercial_doc_shares?slug=eq.X&select=*`,
`Prefer: return=representation`, `Range` headers for pagination. A host on Prisma or raw SQL would
have to *emulate PostgREST*, which is not an integration point, it is a chore. Today the realistic
options are Supabase or a PostgREST in front of your Postgres.

**Two browser-side pieces are Supabase-shaped too**: presentation chat and presence use
`supabase-js` realtime, and a chat attachment is uploaded with `uploadToSignedUrl`. Moving
`storage.signUpload` into the context took the *secret* out of the core; it did not make the
feature portable.

None of this affects the part most instances use: **displaying a document, tracking reading, and
serving files from a folder, a storage origin or your own route needs no database at all.**

We would rather write this down than let you discover it. A seam that exists in three places and
leaks in a fourth is worth more, stated plainly, than an "agnostic" that has to be qualified after
you have built on it.

### The size of the database surface, measured

If you are weighing a port, the useful number is not "is it coupled" but "how much". Counted, not
estimated:

| | |
|---|---|
| Call sites | **77**†, in **7**† files |
| Tables | **11**†, plus **9**† call sites that build their path at run time — their tables are named literally by the caller, and are counted above |
| Verbs | `GET`, `POST`, `PATCH`, one `HEAD`, and `DELETE` only in `server/retention.js` — every one bounded by an age filter (`docs/RETENTION.md`) |
| Embedded selects (`select=*,other(*)`) | **0** |
| `or=()` | **0**† — and it is a *rule*, not an observation: `ci.yml` refuses `or=(` and `and=(` in `server/*.js`, because nested joins and boolean trees are what turn a port from a translation into a rewrite. The cursor of `docshare.sessionsByRecipient` needs two coordinates and expresses them as two flat filters — `last_at=lte.T` plus `session_id=not.in.(…)` — which reads `WHERE last_at <= T AND session_id NOT IN (…)` |
| `and=()` | **0**† |
| `offset=` | **0**† — pagination is by **keyset cursor** (`col=gt.<last>`), never by offset: a cursor is stable under concurrent writes, and `ci.yml` refuses `offset=` outright. ⚠️ Both this row and the one above were *hand-counted prose sitting in a measured table* until a probe written here reached for `offset=` and only the forge caught it — the rule lived in a workflow `grep` and nowhere a contributor could run. A table whose rows are half-guarded reads as a guarded table |
| `offset=` | **1** — hand-counted. `server/retention.js` asks for one row past the lot it received, to learn whether anything follows it. ⚠️ It was **0** until a host measured why it could not stay so: comparing a received length against *our own* bound assumes ours is the only ceiling, and PostgREST's `db-max-rows` (1000 on Supabase) truncates upstream of it. A single row at the next offset answers *is there more* without needing to know whose ceiling stopped the first read |
| `in.(…)` | **9**† — translates to `WHERE column IN (…)`, so it costs a port nothing |
| Used beyond plain filters | `order=`, `Prefer: return=…`, `Range` for pagination |

† **Recomputed from the code on every CI run** by `tools/surface-base.mjs`, which fails the build
when this document and the code disagree.

⚠️ **A number *without* † anywhere in this repository's documentation is hand-written: it was true
once, and nothing has checked it since.** The distinction is the whole point — before the marker
existed, three of the five numbers above had drifted while two were guarded, and a table with two
guarded rows reads as a guarded table. Deriving one document without marking it would have moved the
problem up a level rather than solving it: a reader sees homogeneous documentation, part of it alive,
and trusts all of it. (Named by the second host, 22/08.)

⚠️ **Every number in that table is derived from the code by `tools/surface-base.mjs`, not written by
hand.** Three of the five had drifted before it existed — *Tables* said 9 where the code touches 10,
`in.(…)` said 2 where there are 3, and the guarded call-site count itself was one too high because it
counted a mention inside a *comment* as a call. Two guarded rows out of five made the table read as
verified, which is worse than no guard at all: a reader weighing a port had no way to tell which line
had a check behind it. The count of run-time-built paths is published next to the rest for the same
reason — the day a seventh appears, the guard goes red and someone checks whether a table escaped the
count.

Every query is of the shape `table?column=eq.value&select=*&limit=1`. **Nothing needs PostgREST
semantics** — the coupling is syntactic, not semantic, and a guard keeps it that way: CI refuses
the advanced syntax above, so the porting cost cannot quietly grow.

⚠️ **What a repository layer would and would not buy.** Moving those 64 sites behind ~25 named
methods is a real but bounded refactor. It would *not* make the product portable on its own: live
presentation chat uses `supabase-js` realtime in the **browser**, and a chat attachment is
uploaded with `uploadToSignedUrl`. A host implementing 25 methods and then discovering that would
be worse served than one who read this table first. Displaying, tracking and tracked links —
the part most instances use — is where a port would actually land.

We have not done that refactor, because both hosts today run Supabase and speculative generality
has a way of freezing the wrong shape. If you are the third host and you want it, open an issue —
the number above is what it costs.

## Your file route

If your documents live behind an API key, the player must **never** hold it. You expose one route
(`PLAYER_HOST_FETCH_BASE`), fetch the file yourself, and the player is allowed to call only that.

⚠️ **The four requirements are in the [host contract](HOST-CONTRACT.md#3-serving-a-file-the-player-cannot-reach)**,
and they are not repeated here on purpose: this page said *three* while the contract said *four*
for a while, and the missing one was the only one that opens your data rather than degrading the
experience. Two copies of a rule are two rules, and the one you read is the one you follow.

Working implementation: [`examples/express/server.js`](../examples/express/server.js).

## `mail.send(message)`

Called only for a re-share of a link that **has a recipient**. A link nobody sent is read by any
passing visitor; letting them trigger a send would make your servers a relay for unsolicited mail,
with your domain in the header — and a lost sender reputation takes weeks to recover, during which
none of your mail arrives. The guard sits on the path that acts, not in your route on arrival.

```json
{ "to": "…", "subject": "…", "html": "…", "replyTo": "…",
  "kind": "reshare",
  "doc":  { "title": "…", "url": "https://…/doc/<slug>" },
  "from": { "name": "…", "email": "…" },
  "untrusted": { "toName": "…" } }
```

The structured fields sit next to the HTML so a host composing with its own template borrows
nothing from ours. ⚠️ **Everything supplied by the caller is under `untrusted`** — isolated so you
can ignore it in one gesture, rather than remembering which field is doubtful. Our own HTML does
interpolate that name: escaped, but chosen by whoever holds the link, inside a message signed with
your name.

Answer `{"sent": true}`. Any other shape means not sent, and the player says so instead of
pretending. Unconfigured ⇒ `null`, and the viewer offers "copy link" only.
