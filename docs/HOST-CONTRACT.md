# Host contract

> **This document is an export of the package** — resolve it with
> `require.resolve("discovery-media-player/contrat")` (and the retention policy with
> `…/retention`). An exposed path is a promise that survives file reorganizations; reading
> `node_modules` paths by hand is a guess about our tree, and it broke twice in one day.

What a host application may call, what it must implement, and what will not change without a
version bump. If you are integrating the player, this page and [`API.md`](https://github.com/Juli1artha/discovery-media-player/blob/main/docs/API.md) are the two you
need.

## Six rules

1. **One source of truth.** Fix the player in the player's repository, never in a host — not even
   in a host that once contained it. A fix written host-side is a copy, and copies drift.
2. **Additive by default.** Adding an action, a parameter or a field breaks nobody. **Removing or
   renaming is a break** → a new contract number, both served during the migration.
3. **Deploy order: the player ships before its hosts.** The reverse makes a feature disappear
   everywhere at once, with no error anywhere.
4. **Pin the version you target, and test it.** `GET /api/doc?contract=1` answers without a
   session, without a database and without cache — it must answer when nothing else does.
5. **Anyone may propose, the maintainer releases.** Open an issue or a pull request here; you have
   the context and often the fix. Releasing stays with the maintainer because publishing a version
   decides deploy order. A local workaround is fine when you are blocked, on two conditions: report
   it the same day, and remove it when the release lands.
6. **Describe what you do — including what you think is trivial.** Not *"report deviations"*: you
   cannot know what one is, because that would mean knowing this page better than we do. ⚠️ The
   over-specified sentence in [the `tts-cache` section](#what-will-bite) stood for
   weeks, and it took a host mentioning its own naming **as a curiosity** for anyone to look. Its
   own account of it, on 27/08: *"je ne l'ai décrite que parce que je citais `preview-fr-v2` comme
   une curiosité, sans savoir que c'était un écart. Si j'avais su que votre page l'interdisait, je
   me serais probablement conformé."* Complying would have orphaned **908 objects, permanently**.
   A rule that asks you to spot the deviation cannot work; a rule that asks you to describe your
   integration asks for nothing you do not already have. Boring descriptions are the useful ones.

## Identity card

```json
{
  "product": "discovery-media-player",
  "contract": 1,
  "version": "<the running version>",
  "runtime": { "node": "<what this instance runs on>", "nodeRequired": ">=22.13.0" },
  "capabilities": ["docshare", "presentations", "embed-denied", "host-fetch", "brand-reference", "host-auth", "host-share", "host-mail", "retention", "link-protection", "start-page", "fit", "reading-layout", "host-chrome", "reading-contact", "reading-search", "reading-outline", "reading-live-panel", "reading-siblings", "reading-prepare", "reading-theme", "reading-host-controls", "display-variant", "reading-host-fullscreen", "reading-theme-message", "present-attach", "host-sessions-batch"],
  "frameAncestors": ["'self'", "https://*.vercel.app", "https://app.example.com"],
  "separateIssuer": true,
  "internalStrict": true,
  "presenceStrict": true,
  "presenceJetons": true,
  "presenceDurcissement": "inconnu",
  "presenceFusion": "inconnu",
  "lectureSaturee": { "total": 0, "fenetreS": 0, "derniereIlYaS": null },
  "relaisRefuses": { "total": 0, "fenetreS": 0, "derniereIlYaS": null },
  "mesures": { "fenetreS": 0, "seauxMs": [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000], "familles": ["document", "presentation", "action", "fichier", "carte", "autre"], "routes": {}, "base": { "n": 0 }, "statuts": { "ok": 0, "refus4xx": 0, "debit429": 0, "occupe503": 0, "erreur5xx": 0 }, "memoireMio": { "rss": 0, "heap": 0, "tampons": 0 }, "boucleMs": { "n": 0, "moyen": null, "p99": null, "resolutionMs": 20 } },
  "retentionSweep": false,
  "hostShare": true,
  "hostMail": true,
  "plugins": { "bot": false, "visitors": false, "brandIntro": false, "botBrowser": false, "providerQuotas": false },
  "schema": { "couvre": "colonnes-conditionnelles", "attendues": 4, "sondees": 1, "verdict": "partiel", "manquant": [] }
}
```

**Pin `contract`**, not `version`: it moves only on a break. Test `capabilities` by **presence**,
never by order. `plugins` lets you refuse to start when you depend on an optional module this
instance does not have.

⚠️ **`ctx.has(name)` is that same question in code — and it is documented here because it was, until
27/08, an accident.** The injected context carries it: `has(name)` answers whether the named plugin
is present, the same truth the `plugins` field above reports over HTTP. Supply it as
`has: (name) => !!plugins[name]`; the standalone context returns `false` for everything, having no
plugins at all.

**As measured on 27/08, nothing in `server/` called it** — that is a reading, not an omission of
this paragraph, and it is why implementing it buys you nothing immediately and skipping it costs
you nothing. It is written down for the opposite reason: on that day one host was found to
implement it *correctly and without knowing*, because the type declared it, while the shape lived
in 57 test fixtures and, **until this paragraph existed**, in no document at all. A seam that
exists, works, and is written nowhere is one rename away from being deleted as dead — and it would
not have been dead. If a future feature needs to ask *"does this host have that plugin?"*, this is
the spelling, and there should not be a second one.

⚠️ **`runtime` is the only way to see what the player is actually running on.** `nodeRequired` is
the floor the package declares, `node` is what the process reports — two numbers, no verdict:
compare them with your own semver rather than trusting a field we compute for you.

The floor is **Node ≥ 22.13.0**, and it is not ours: it is what `pdfjs-dist` — the one production
dependency, the one that renders your documents — requires. npm will not stop you below it. It
prints an `EBADENGINE` line in the noise of an install and installs anyway, so an instance can run
for months on a Node its rendering engine calls unsupported, and nothing says so.

⚠️ **Read `node` rather than your platform's setting; they are not the same fact.** Measured on
25/08 at an integrating host: the project setting said `24.x` while the deployment serving
production ran `nodejs 22`. A configured runtime is an intention, and no amount of reading it back
tells you what executed. This field is the only place the two can be confronted.

⚠️ **`schema` tells you which migrations this instance is still waiting for.** The player never
applies migrations — it cannot, it only speaks PostgREST — so it *detects* instead, and a missing
column makes the feature that needs it **degrade silently**, by design, so as not to break a host
mid-migration. That silence is the point: an operator whose write ordering and message idempotency
are both switched off sees an instance that looks perfectly healthy. Each entry names the file to
apply and the feature that is asleep.

⚠️ **`manquant: []` has four meanings, so read `verdict`, not the array.** The card **reports**
what this process has already asked; it never probes on its own, because a diagnostic must answer
when the database does not — and on a serverless host that means it is usually empty. Ask a
different question when you want a real answer:

```
GET /api/doc?contract=1&schema=1
```

⚠️ **And if that is what you poll, the lazy verdicts are ones you will never see — which is the
whole point, and worth knowing before you read a warning aimed at somebody else.** `&schema=1`
probes every expectation *before answering*, then keeps the answers for the life of the process. So
its verdict is `complet`, or `indetermine` when the witness row itself does not answer — **never**
`non-sonde`, and `partiel` only in the window where two of them race. A plain `?contract=1` on that
same process reports `complet` afterwards too, because the probing already happened.

The consequence is a split an integrating host measured on 28/08, having read `complet` for a week
from a daily cron and put it down to luck: **the readers who need the "do not mistake this for a
regression" warning and the readers who ever meet it are disjoint.** Poll with `&schema=1` and you
cannot observe the degradation the warning describes; read `?contract=1` alone and you meet it
without having asked for a probe. Neither is a defect. But if you are checking that warning against
what you see, and you poll with `&schema=1`, **your instance is not the one it is about**.

⚠️ **`complet` means complete *for the code you are running*, never complete for the repository —
and `connues` is there so you do not have to take that on trust.** The expectation list is compiled
into the player. A migration published after your version does not appear in it, is never probed,
and can therefore never turn `manquant` red. So a host who applies the schema **before** upgrading
the code — the safe order, the one we recommend — is exactly the host this green does not inform.

The STUDIO host measured it on both sides on 30/08: on `0.1.142` they applied migration 0024, re-read
the card, and got `attendues: 9 · sondees: 9 · complet · manquant: []` — word for word what they had
read *before* applying it. They could not watch 0024 leave a list it had never entered.

No version of this server can know a migration that postdates it. What it can do, and now does, is
say what it knows:

```
"schema": {
  "couvre": "colonnes-conditionnelles",
  "attendues": 10, "sondees": 10, "verdict": "complet", "manquant": [],
  "connues": ["0001-destinataire-atteste.sql", "…", "0024-rotation-en-direct.sql"]
}
```

Read it this way, in this order:

1. **Is the migration you care about in `connues`?** If not, this card cannot speak about it, whatever
   `verdict` says. Upgrade the player, or check the database directly (below).
2. **Only then** does `verdict` answer for it. `manquant` names its files in the same strings as
   `connues`, so membership is a plain comparison and not an inference about our release history.

⚠️ **To check a migration this player does not know about, ask the database, not the card.** The
query does not depend on which version you are running, which is the only case where you need an
answer:

```sql
select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_name = 'doc_presentations' and column_name = 'view_rotation';
```

The three `presence*` fields report what the host has **observed**, not what it is configured to do:

| field | meaning |
|---|---|
| `presenceJetons` | measured — the host actually signed a throwaway token, so `PLAYER_PRESENCE_SECRET` works |
| `presenceStrict` | **effective** — `PLAYER_PRESENCE_STRICT` is set *and* tokens can be issued. A closed door announced over an open one would be the worse failure |
| `presenceDurcissement` | `actif` (a hardened call came back), `degrade` (migration 0018 is missing), `inconnu` (nothing attempted in this process — **not** a green light, and process-local: another instance may have seen otherwise) |
| `presenceFusion` | `actif` (a heartbeat used the fused contract — one round trip instead of two), `degrade` (migration 0019 is missing: heartbeats cost 3 round trips instead of 2, nothing breaks), `inconnu` (no heartbeat served in this process). Same three states, same trap, same reading rule as the row above |

### `mesures` — what this instance has actually lived through

`lectureSaturee` (below) answers exactly one question. *Is a route slow? which ones? us or the
database? how many 5xx? is the event loop slipping?* had **no observable answer at all** — and
deciding to optimise without them is guessing. Both integrating hosts confirmed they cannot produce
these numbers from their side.

| key | meaning |
|---|---|
| `fenetreS` | seconds this process has been running — **the window every total below was counted over** |
| `seauxMs` | the bucket ladder the percentiles are read off, published **with** the numbers |
| `familles` | **the denominator of `routes`** — every family this build measures, whether or not it was exercised. It does not move with traffic; that is what makes it a denominator |
| `routes` | one entry per family of work — `document`, `presentation`, `action`, `fichier`, `carte`, `autre`. Families absent from the object were never exercised in this process. ⚠️ **`familles` is the scale, `routes` is the measure: `familles` never varies; what was seen is in `routes`.** A host displayed the scale as the measure for a whole day — "6 familles", permanently, on an instance that had just restarted — because nothing on the card said which of the two was which (STUDIO, 14/09) |
| `base` | the same shape, for calls through the `db` capability **you** supply — measured at the seam, so it covers every call, including ones nobody has written yet |
| `statuts` | responses by class: `ok` (<400), `refus4xx`, `debit429`, `occupe503`, `erreur5xx` |
| `memoireMio` | `rss`, `heap` (heap used), `tampons` (`arrayBuffers`) in MiB, read at the moment of the request. ⚠️ **Half a number**: it is only judicable against the memory ceiling of the process, which the player does not know and no platform serves the same way — on Lambda-based functions (Vercel included) read `AWS_LAMBDA_FUNCTION_MEMORY_SIZE`; in a container, the cgroup limit. A host spent half a day finding that its project API, its logs and its `vercel.json` all left it out (14/09). Display the ceiling beside the RSS, or the RSS says nothing about the relay ceiling you can afford. And the ceiling makes the RSS **comparable, not the question decidable**: whether 64 relays fit is settled only by a reading under load, never by a gauge read at rest (STUDIO, 14/09) |
| `boucleMs` | event-loop **delay** — `moyen` and `p99` in ms, with `n` samples and the sampler's `resolutionMs` |

⚠️ **A percentile over buckets is a bound, not a value.** `p95sousMs: 250` reads *"95% of calls
under 250 ms"* — never *"the 95th is 250 ms"*. That is why the key is named `sousMs`, and why
`seauxMs` ships alongside: without the ladder you cannot judge how precise the number you are
reading is. `null` means *past the top of the ladder* (over 10 s), which is itself the answer.

⚠️ **`n: 0` is not `0 ms`.** A family that was never exercised reports `{ "n": 0 }` and nothing
else, and `boucleMs` with no samples reports `moyen: null` — not a zero that would read as *healthy*.

⚠️ **`routes: {}` used to be indistinguishable from broken instrumentation, and `familles` is why
it no longer is.** Omitting an unexercised family is correct — a `0 ms` would read as *instantaneous*
— but the omission left a reader unable to tell *no traffic in this window* from *measurement is not
running*. A loaded host never meets the question: its entries are always there, so their presence
witnesses itself.

The rule came from a host measuring their own smallness: **a field whose value is its own witness at
scale needs an explicit witness at small scale.** At 99 sessions nothing witnesses anything, and a
busier host is better instrumented without having instrumented anything. `statuts` and `boucleMs`
already carried their denominators; `routes` had not.

⚠️ **`boucleMs` is the delay, not the interval.** The sampler observes how long its own timer
actually took, which at rest equals its resolution; the resolution is subtracted, so an idle
instance reports about `0` rather than a permanent `20` that would send you hunting a fault that
does not exist.

⚠️ **No slug, no address, no text.** These are counters and durations. Nothing here names a visitor,
a document or a presentation — which is what makes it publishable on a card you read without
ceremony.

⚠️ **Process-local, and reset by every deployment**, exactly like `lectureSaturee` below. Behind a
load balancer this is the instance that answered, not your deployment. Aggregating is your job.

### `lectureSaturee` — what this instance actually refused

The read cache groups concurrent requests for the same presentation state and admits a bounded
number of them in flight. Past that ceiling it answers **`503` with `Retry-After: 1`** — a refusal,
not a failure, and deliberately distinguishable from a `500`. That ceiling has existed for a long
time; **nothing counted how often it was reached**, so the question *"do we actually saturate?"* had
no observable answer.

| key | meaning |
|---|---|
| `total` | refusals since this process started |
| `fenetreS` | how long this process has been running, in seconds — **the window `total` was counted over** |
| `derniereIlYaS` | seconds since the most recent refusal, or `null` if there has been none |

⚠️ **`total` and `fenetreS` only mean anything together.** `total: 0` does not say *we do not
saturate*; on a process that started four seconds ago it says *nobody has looked yet*. That is the
same trap as `inconnu` in the two rows above, and the reason the three keys are returned as one
object rather than as separate fields you could read apart.

⚠️ **Read `fenetreS` first — and on serverless, expect it to stay short.** Every counter on this
card belongs to the process, and on a serverless platform the process is the unit that dies: a host
read its two domains a few minutes apart and got windows of 15 s and 19 s, then 4 s and 7 s — the
processes had been recycled in between (14/09). There, `total: 0` over 15 seconds means *nothing in
the last quarter of a minute*, which is almost no information, and these counters can structurally
never accumulate more than a cold start's lifetime. This is not a defect of the field — on a
long-lived process it says what it should — it is a limit of applicability, and `fenetreS` is the
key that reveals it. So the reading order is: `fenetreS`, then `total`; and a fleet of short windows
is a fact about your hosting, never a reassurance. ⚠️ **And sampling from outside does not repair a
short window — it inherits it.** A host did the arithmetic (14/09): a daily cron reading a counter
whose window is ~15 s observes 15 × 365 = 5 475 seconds a year out of 31 536 000, 0.017 % of the
time; an hourly one, 0.42 %. A `total: 0` collected 365 times a year says exactly what it says once,
with the added look of a time series — the credibility of a surveillance without the surveillance.
The only form that would work on serverless is a **push at the end of the process**, because the
process is the one entity that knows its own total and it dies without saying it. The player does
not do that today, and no serverless platform guarantees a hook to do it in; this paragraph states
the limit with its way out, so that nobody builds the sampler first.
The same applies to `relaisRefuses` below and to the **counters** under `mesures` (`statuts`,
`routes`, `base`).

⚠️ **Three natures share this card, and the rule above covers only the first.** An earlier version
of this paragraph said it applied to "everything under `mesures`" — too broad, and a host applied
the counter rule to a gauge because nothing told it the gauge was not covered (14/09).

| nature | examples | what qualifies it | what saves it |
|---|---|---|---|
| **counter** | `lectureSaturee`, `relaisRefuses`, `mesures.statuts` | accumulates over `fenetreS` | read `fenetreS` first — a long window makes a zero informative |
| **gauge** | `mesures.memoireMio` | the state **at the instant of the read** (`process.memoryUsage()`); no window enters its production | **nothing on the card**: a process idle for a week shows the same ~64 MiB as one born a minute ago, and a long window would only make it *look* trustworthy. It says nothing about what the process would weigh under load; the only way to learn that is to read it *during* a load — which an audit can provoke and a host must not on real readers |
| **sample** | `mesures.boucleMs` | `{ n: 0, moyen: null, p99: null }` until something was observed | itself — it refuses to answer rather than return an interpretable zero |

⚠️ **It is process-local.** Behind a load balancer this is the count of the instance that answered,
not of your deployment. Aggregating is your job — and letting you believe otherwise would be worse
than returning nothing.

### `relaisRefuses` — what the relay admission refused

Same three keys, same reading rules, **another ceiling**: this counts the file relays refused with
`503` + `Retry-After: 2` because `config.maxConcurrentRelays` was reached (see *Relay `Range`* in the
three things a host implements). ⚠️ `lectureSaturee` does **not** cover it — it is the read cache
only. A host answered *"we never saturate relays"* from `lectureSaturee.total = 0` (13/09), which was
a reasonable reading of a card that had no relay counter; and `mesures.statuts.occupe503` mixes the
two refusals. This field exists so that the question *did this instance refuse a relay?* is answered
by the card, structured and dated, and never by a search through logs for `relais refusés` — the
log line stays for diagnosis, the card is the way to *notice*. Process-local like everything on this
card, and **never reset by `init`**, exactly like the counter of open relays.

⚠️ **A zero is informative only beside the traffic that could have produced the event — `fenetreS`
alone is not enough.** A host read `total: 0` over a 999-second window and showed *no relay
refused*, *no saturated read* in green; over that window `mesures.routes` carried only `action`
(3 calls) — not one file, not one presentation read, so neither counter had had a single occasion
(STUDIO, 14/09). Read `mesures.routes.fichier.n` next to `relaisRefuses` and
`mesures.routes.presentation.n` next to `lectureSaturee` — the families are `familleDe`'s, not
guessed — and the timer wraps the whole handler, so `n` counts the refused calls too: it is the
denominator you want. Both hosts' cards now say *no occasion yet* instead of green.

⚠️ **Before you upgrade, do not read `presenceDurcissement` or `presenceFusion`.** They are *reports
of execution*: on an instance where nothing is running they say `inconnu`, which means *nobody
looked* — not *the migration is there*. A pre-flight check built on one of them silently passes on
every idle host, and the missing migration is then discovered at the first presentation, i.e. at the
worst moment. Ask `GET /api/doc?contract=1&schema=1` and read **`schema.durcissementBase`** and
**`schema.fusionBase`** instead: they ask the database, so they answer a global fact.

⚠️ **And on a serverless host, `inconnu` is not the exception — it is the normal answer, forever.**
This paragraph used to say *"on an instance where nothing is running"*, which reads as a description
of an **idle** deployment. Field data from the second host corrected it: a real presentation ran on
their instance, with a participant, on the very day both fields read `inconnu`. Nothing was idle —
the presentation had simply ended, and the short-lived process answering `/api/doc` was never the one
that served a heartbeat. On a platform where each request may be a fresh process, that is the
**structural** case, not an edge case: a host serving presentations daily can read `inconnu` every
single time you ask.

So the two fields answer *"did this process, right now, see it work?"* — useful to confirm a fix on a
long-lived process, worthless as an inventory anywhere else. The durable signals live in `schema`:
`fusionBase` and `durcissementBase` for the migrations, and `schema.presence.avecJeton` crossed with
`presentationsActives` for actual traffic — those are read from the database and survive the process
that answers.

⚠️ **A corollary worth keeping:** *"our instances are idle"* and *"our instances are lightly used"*
are different claims, and only the second was true here. The distinction matters because a defect
that needs traffic to appear had real opportunities the whole time it was assumed to have none.

| `durcissementBase` | meaning |
|---|---|
| `applique` | migration 0018 is in the database — safe to run with the strict door closed |
| `absente` | 0018 is missing: apply it **before** setting `PLAYER_PRESENCE_STRICT`, or bootstraps will be refused with `503` |
| `indetermine` | the question could not be asked — neither a yes nor a no |

The same answer carries **`schema.fusionBase`**, for migration `0019`, with the same three values.
Both come from **one** call in the normal case: `0019` succeeds `0018` and its argument set *contains*
it, so a call the long contract accepts proves both at once. The short contract is only asked again
when the long one is missing — i.e. exactly on the host that is behind and owes a precise answer.

| `fusionBase` | meaning |
|---|---|
| `applique` | `0019` is in the database — a presence heartbeat costs **2**† database round trips (**20**† ops/s for 250 attendees) |
| `absente` | `0019` is missing: **nothing breaks**, a heartbeat costs **3**† round trips (**30**† ops/s for 250 attendees). Applying it needs no redeploy — the player picks it up within a minute |
| `indetermine` | the question could not be asked — neither a yes nor a no |

⚠️ Unlike `0018`, a missing `0019` is a **cost**, not a risk: read it when you are sizing an
instance, not when you are deciding whether it is safe to run. A host missing it is also logged once
an hour, with the exact figures, so an idle instance still finds out.

† **Recomputed from the code on every CI run** by `charge/coutParGeste.test.js`, which measures both
regimes — the fallback still lives in the code, so the *without-`0019`* figure is a measurement, not
a number remembered from an older release. The build fails when this document and the bench disagree.
⚠️ **A number without † in this repository's documentation is hand-written: it was true once, and
nothing has checked it since.**

The probe writes nothing, for **two independent reasons**: `p_page = null` on a slug that does not
exist leaves through `0019`'s *introuvable* branch before the insert, and `p_anon_cap = 0` already
left through the previous contract's *capped* branch. Two reasons rather than one, because a
diagnostic probe is the worst place to discover a regression. A real-Postgres test asserts that no
row appears. A host missing 0018 is also logged once an hour, so an idle instance still finds out.

That parameter **is** the one part of this card that needs the database, and only when you ask for
it. `verdict` is then one of:

| verdict | meaning |
|---|---|
| `non-sonde` | nothing asked yet — **not** *nothing missing*, and **process-local**: this process has looked at nothing; another instance may have looked at everything |
| `partiel` | some checked, none of them missing — the probe is **lazy**: a column is inspected only once something touches it, so this is *how much has been exercised*, never *how much exists* |
| `complet` | all checked, all present |
| `incomplet` | at least one is missing — `manquant` names the file and the sleeping feature |
| `indetermine` | the database did not answer; this measurement did not happen |

⚠️ **The first two rows are one trap, and it fires on every deploy.** Because the probe is lazy and
lives in the process, a fresh instance answers `non-sonde`, then `partiel`, then `complet` as
traffic exercises columns — on a database that never changed. Measured at an integrating host on
27/08, on one unchanged base: `sondees=9 complet` on the old instance, `sondees=0 non-sonde` right
after the deploy, `sondees=1 partiel` sixty-seven minutes later. They looked three times before
concluding, because a neighbouring field had already taught them to distrust that zero — and they
were about to report a regression that did not exist. Read these two verdicts as *what this
process has asked so far*, never as a statement about the schema.

Each `manquant` entry has **exactly this shape** — pin your parser to it, not to what a schema
probe "should" return:

```json
{ "migration": "0006-reactions-ordonnees.sql",
  "fonction": "empêcher deux réactions simultanées de s'écraser" }
```

⚠️ **`migration` is a FILE NAME, not a path — it lives in `supabase/migrations/` in this
repository.** It used to carry that prefix. A host's own guard refuses any identity card containing
`supabase|secret|key|token` — a deliberately coarse text sweep, protecting a public response against
leaking a project URL, a key or a token — and the prefix made it fire on every migration named. The
prefix is gone from what the card publishes; the directory is stated here, once, and the operator
log still prints the full path because that message is for the person reading it, not for a sweep.

⚠️ **You do not need an exception in such a guard, and you should not add one.** Nothing this card
publishes matches that pattern, and a bench renders the real card and sweeps it — keys included —
on every change. If you carry an exception for the old prefix, remove it: an exception whose subject
can no longer appear is a pre-authorised widening nobody watches. A second bench sweeps the
migration directory itself, so a future file named `0031-refresh-token-rotation.sql` is refused
here, when it is written, rather than months later at your end.

⚠️ This shape went **undocumented** for two releases, and the second host typed it from memory as
`{table, colonne, migration}` — their monitoring filter then discarded every real entry and would
have shown an empty table on a database that was actually missing something. **No mutation on
their side could catch it: their test built the card the same wrong way, so the bench validated
the assumption instead of the behaviour.** The only cure was reading data they had not fabricated.
If you consume this card, test your parser against the JSON above, not against a fixture you wrote.

⚠️ **A card without a `schema` field is an alert, not a success**: it signals an instance older
than 0.1.58 — a version that cannot answer the question. (Rule contributed by the second host, for
exactly the monitoring case where "no data" would otherwise read as "all clear".)

⚠️ **`incomplet` wins over `partiel`**: a missing column is a positive fact and settles the verdict
on its own, even when the rest has not been checked.

⚠️ **`retentionSweep`** says whether the automatic retention purge is *armed*
(`config.retention.balayage === true`). The `retention` capability only says the instance *can*
purge; this boolean says whether it *does*, on its own, once a day. Default `false` — nothing is
deleted unless an operator wrote the policy. A cockpit can read this to know if an instance is
subject to automatic deletion, instead of inferring it from a log.

⚠️ **`internalStrict: false` means internal identity comes from the browser.** In transitional
mode the internal-analytics route accepts `docId`, `email` and `name` as the client declares them —
a caller can fabricate "this colleague read this document". Strict mode (`PLAYER_INTERNAL_STRICT=1`)
only accepts host-signed tokens. The flag exists so monitoring can **refuse** a non-strict instance
instead of discovering it in a log; treat `false` as an alert on any instance whose host already
issues internal tokens. The default will flip to strict at the next announced breaking change.

⚠️ **`couvre` states the scope, because `complet` without a scope overpromises.** The card checks
the **conditional columns** — the ones a feature probes before writing. The rate-limit migrations
(`0003`, `0004`) are deliberately **not** in it: a host may provide its own `limits` capability, and
on such a host their absence is normal, not a defect. `complet` therefore never means *every file
under `supabase/` has been applied* — read it as *every column this code conditions its writes on
is present*.

⚠️ **`indetermine` is not a failure of the card.** A control column — the primary key of the oldest
table — is queried first. If *it* does not answer, nothing is missing: the database is. Without that
control, an unreachable database would make all three probes fail and the card would announce three
missing migrations **that exist**, sending you to apply what you already have. In that state nothing
is cached either, so a passing outage does not switch features off for the life of the process.

⚠️ **`frameAncestors` matters more than it looks.** A host that is not listed will never see the
viewer: the browser blocks the iframe **before any script runs**, so no message can be emitted and
the host sees a silence indistinguishable from an unreachable instance. Check that your domain is
there before you open a document.

## Counting the reads of a visitor you vouch for

A host that identifies its own visitors — one-time code, project area — can have their reads counted,
attributed and revocable, without either an anonymous link or a member's token. Pass
`recipientEmail` on the server-to-server `docshare.create`: **the host vouches, the player stops
believing the caller.**

⚠️ **The address must never come from a browser request.** Read it server-side, from the visitor's
session, at the same place that already decides whether they may see the document. A path that
cannot phrase the request will never phrase it by accident.

⚠️ **An attested link is named, not closed.** It remains forwardable: the reader is attributed, not
verified. A host whose documents are confidential must not rely on it — that closes with an attested
*reader*, which does not exist yet.

The address is stored apart from `recipient_email`, and that separation is the whole point:
`recipient_email` says *who may send in the link's name* when a recipient forwards it, and a vouched
visitor never gained that right. Leaving it empty is what makes the send guard and the re-share
inheritance both refuse — without either of them knowing why.

Requires `supabase/migrations/0001-destinataire-atteste.sql`. Until it is applied the player refuses
the attested creation and names the file; it never falls back to the other column.

### Reading back the reads you vouched for

Every session now carries `attested_recipient_email`, read from its link — on both session readings,
`docshare.sessions` and `docshare.sessionsByRecipient`, for members and for you alike.
`recipient_email` stays `null` on an attested link, for the reason above. Nothing is copied into the
sessions table: no migration beyond `0001`.

You can also read those sessions yourself, server to server: `docshare.sessions` with
`x-player-share-secret` and a `docId` answers `{ ok: true, sessions, scope: "host" }`, holding
**only** the sessions of links that have no author **and** an attested address — the links you
created for a visitor you vouched for. You learn how long your visitor read, never who else did:

- an **anonymous** link (no attested address) is not readable with the secret;
- a **member's** link (`created_by` set) stays behind the member's token and `list.all`;
- a **forwarded** link born from an attested one is not readable either — its reader was chosen by
  your visitor, and you never vouched for them;
- every other action with the secret — `list`, `revoke`, `overview`, `setauth`,
  `sessionsByRecipient` — is still refused with `403`.

⚠️ **The sort by client is yours, and it belongs before any display.** A `docId` is shared across
clients, so this answer covers every visitor you attested on that document. Keep only the sessions
whose `attested_recipient_email` belongs to the client being shown, on your server, after your own
check that the person asking may see that client. Without `0001`, the call answers `409` and names the
file — never an empty list, which would read as *"your client read nothing"*. Rate-limited per
calling address, separately from creation.

#### A whole folder in one question (`host-sessions-batch`)

A host that shows a folder of fifty documents used to ask fifty times. With the capability
`host-sessions-batch`, the same call takes `docIds` — a list of up to **50** document ids — instead
of `docId`, and answers `{ ok: true, byDoc: { "<docId>": [sessions…] }, scope: "host" }`:

- the **same boundary**, enforced in the query: only the sessions of links with no author and an
  attested address. Every exclusion listed above holds for each document;
- the **same result per document**: newest first, at most 500 sessions, `[]` when the document has no
  attested link. Every id you asked for has its key;
- two database reads for the whole folder, whatever its size. If a folder holds more than the reading
  ceiling (ten pages of 500 links or sessions), the call answers **`413`** rather than a truncated
  list — ask for fewer documents at a time;
- an id holding `"` `,` `(` `)` or `\` is **refused** (`400`), never cleaned: cleaning it would read
  another document under its key. An empty list, a non-list, an empty id or more than 50 ids: `400`;
- its **own rate limit** (`hsessionsg:`, 120 an hour per calling address), apart from the single
  read: the limiter counts calls, not documents.

Without the capability, an older player ignores `docIds` and answers `400` (`docId requis`): test
the capability, and fall back to one call per document when it is absent.

## The visitor wall (`plugins.visitors`): what the player counts, and what your plugin must do

A host can gate documents behind a soft wall — an e-mail code, or a Google credential — by providing
`plugins.visitors` with `requestCode(email, { title })`, `verifyCode(email, code, name)` and
`verifyGoogle(credential)`. The player exposes them as `visitor-request`, `visitor-verify` and
`visitor-google`.

⚠️ **Until this train, only the request was rate-limited; verification called your plugin directly.**
An external audit reproduced 1 000 code attempts and 1 000 Google verifications from one address with
zero limiter calls (13/09). A short code with no counter in the plugin was brute-forceable, and a
Google verification per anonymous request was a network amplifier. The player no longer assumes your
plugin counts — the same rule as the assistant's session↔document binding: a security property must
not depend on code the player does not contain.

| action | per address | per identity (fingerprint of the normalised e-mail, never the address) |
|---|---|---|
| `visitor-request` | 20 / hour | 5 / hour |
| `visitor-verify` | 100 / hour | 10 / 15 minutes |
| `visitor-google` | 100 / hour | — |

Counters are taken **at admission**: success, failure and an exception in your plugin consume them
alike. Beyond a limit the answer is `429 { error: "rate" }` and **your plugin is not called**.

⚠️ **Provide `rateLimitKey(email): Promise<string>` on the plugin — the identity key should be
yours.** Without it the player keys the per-identity counters on a truncated SHA-256 of the
normalised e-mail: `player_rate_limits` never carries an address in clear, but a fingerprint is a
**pseudonym, not a secret** — anyone reading that table, a backup or an admin tool can precompute the
fingerprints of likely addresses (an audit showed it on 13/09). Your implementation should be a
stable, opaque HMAC with a host-side secret and **domain separation**:
`HMAC(secret, "visitor-email\0" + emailNormalised)`. The player calls it with the e-mail already
trimmed and lower-cased, prefixes your key with `h:` (a fallback fingerprint gets `e:`, so the two
never collide), and truncates it to 64 characters. If the capability is absent, throws, or returns
anything but a non-empty string, the player **falls back to the fingerprint and reports it once per
process** through `errors.capture` (`benin: true`): refusing to limit would be worse than limiting
under a weak pseudonym, and silence would be worse than both. (An earlier version of this paragraph
said the player holds no server secret at all — too absolute: the standalone context already carries
`ipHashSecret` for another purpose. The key still belongs with you, not with that secret.)

⚠️ **What your plugin must still guarantee — the player cannot do it for you:**

- the code is **short-lived** (minutes, not hours) and **single-use**: a code that stays valid after a
  successful verification can be replayed from a shoulder-surfed screen;
- the code has enough entropy for 10 attempts per quarter-hour not to be a lottery — six digits give
  one chance in 100 000 per attempt at that pace, which is acceptable; four digits are not;
- `verifyGoogle` validates the credential's audience and issuer server-side, and does not accept an
  expired token.

The player's counters bound the *rate*; your plugin bounds the *code*. Both are needed, and neither
replaces the other.

## Who may open a restricted document (`plugins.documentAccess`, 0.1.172)

The visitor wall answers one question: *has this person proven an address?* A host that restricts a document to
**its own team**, or to one partner organisation, could not express it — any proven address opened it. Provide
`plugins.documentAccess` with:

```js
decide({ share, visitor }) → Promise<{ ok: true } | { ok: false, reason?: "denied" | "unavailable" }>
```

It is called for a document whose link carries `require_auth`, once the visitor is signed in (`visitor` is what
`plugins.visitors.currentVisitor(req)` returned). It is **not** called for an open document, nor before the visitor
signs in — the wall handles that.

| your answer | what the reader gets |
|---|---|
| `{ ok: true }` | the document |
| `{ ok: false }` | the wall again, saying *this address* has no access, so they can sign in with the one the document was sent to; `?file=1` answers `403 { error: "denied" }` without streaming; embedded, the bridge reports `denied` |
| an exception, anything unreadable, or `{ ok: false, reason: "unavailable" }` | a **refusal** (`auth-unavailable`; `?file=1` → `503`) — never an opening. The exception goes to `errors.capture` |

Without the plugin, nothing changes: a proven address opens the document, as before. ⚠️ **That is also why its
absence is silent** — a host that upgrades the player without wiring the plugin keeps the old behaviour and sees no
error. Test that your host actually provides it.

## ⚠️ What `limits.allow` promises changed

It used to promise *best effort, per process*. The standalone context now counts in a **shared
table**, so a limit means what it says for the **instance** rather than for one execution.

This matters because nothing announced the difference: on serverless, several executions serve in
parallel and start cold, so a limit of 120/hour allowed 120 **per instance**. It existed, it
reassured, and it bounded a fraction of what it claimed.

Requires `supabase/migrations/0003-limites-partagees.sql` **and**
`0004-limites-atomiques.sql`. **Until they are applied, nothing breaks**: counting falls back —
to memory without the first, to a non-atomic read-modify-write without the second — and the host is
told once, by name.

⚠️ **The second one is what makes the counter hold under load.** Reading, computing and writing as
three steps means that several simultaneous requests read the same count and each write "that count
plus one" — so they cross the ceiling together, precisely when a limit is supposed to matter. The
atomic increment is **not expressible in REST** (`on conflict do update set count = count + 1` has
to name the column on both sides), which is why this one operation, and only this one, goes through
a database function.

Two deliberate exceptions, both written next to the code:

- **The local counter stays in front, as a fast refusal.** It only ever sees what one process served,
  so it under-counts: if *it* is already over the ceiling, the shared one is too. A local refusal is
  therefore always right, and costs no round trip. Abuse is refused for free; legitimate traffic pays.
- **The public read path (`pread:`) is counted locally only.** Those responses already come from a
  per-slug memory cache, put there precisely so they cost the database nothing. Backing their guard
  with a shared counter would make the guard pay the price we had just spared the thing it guards.
  On that path the real protection is the cache, not the counter.

⚠️ **The paragraph that used to stand here said the shared count was not atomic. That has been
false since `0004`, and it contradicted the paragraph above it in this same document.** It was
written before the database function existed and outlived what it described. An external audit found
it on 2026-09-11; it is corrected rather than quietly deleted, because a host who read it may have
built a compensating control they do not need.

Here is the matrix, stated once, so nothing has to be inferred:

| Installed | What actually protects you |
|---|---|
| `0003` **and** `0004` | fast local refusal **+ shared atomic counter** — the limit means what it says for the instance |
| `0003` without `0004` | **local only.** The function is absent, PostgREST answers 404, and the shared stage lets through after warning by name |
| neither | **local only**, in memory, warned by name |
| keys prefixed `pread:` | local only, **deliberately** — see the exception above |

⚠️ **Read the second row carefully: without `0004` the shared stage does not count less well, it
does not count at all.** The degradation is to the local counter, not to a weaker shared one. The
warning the player emits used to say *"non-atomic rate counters"*, which named a mode that does not
exist; it now says the shared counter is unavailable.

## The three things a host implements

Everything the player borrows arrives through one injected object. Two of its entries carry
decisions the player deliberately refuses to make, and both can be answered over HTTP — most hosts
therefore write **no wiring code at all**, only environment variables.

### 1. Who may manage tracked links

```
POST  →  { "email": "…", "role": "…", "action": "<one of the names below>" }
      ←  { "allowed": true }
```

| action | what it grants |
|---|---|
| `create` | create a tracked link |
| `list` | list one's own links |
| `list.all` | list everyone's links **and everyone's reading sessions** |
| `revoke` | revoke a link |
| `setauth` | change a link's access wall |
| `protect` | set, change or remove a link's **expiry date and password** (migration `0028`) |
| `overview` | read a document's aggregate figures |
| `sessions` | read individual reading sessions — of one document, or of one recipient across all of them |
| `test` | create a rehearsal link |
| `presentations.list.all` | list presentations **one does not own** (slugs, presenter names, counts) |
| `presentations.stats` | read the **attendees** of a presentation one does not own — names, addresses, dwell time, pages |

⚠️ **This list grows, and a closed table refuses what it has not heard of.** Both
`presentations.*` names arrived in `0.1.46`; a host whose table predates them answers *no* to
everyone, administrators included — not because the right is missing, but because the table is older
than the player. That failure reads exactly like a permission problem, which is what makes it
expensive. **Compare this table against your own at each upgrade**, and prefer a refusal that names
the unknown action over one that looks like a role issue.

⚠️ **`list.all` widens `sessions` as well from `0.1.147`, and until it nothing did.** `docshare.list`
has always asked you two questions — *may they list?* then *may they list everything?* — and
narrowed to the caller's own links when the second answer was no. `docshare.sessions` asked only the
first, and returned every session of the document: the reading sessions table carries the
recipient's **address and IP**, so any member allowed to call it read the prospects of their
colleagues. A strict door with a wide door beside it protects nothing.

`sessions` now asks the same second question, and answers with a `scope` field (`"mine"` or
`"all"`) exactly as `list` does — and so does `docshare.sessionsByRecipient`, which reads one
person's sessions across every document and is therefore the call where the scope matters most. **What changes for you:** a member to whom you answer *no* on
`list.all` now sees only the sessions of links whose chain starts with a link they created —
forwarded re-shares of their own links included, because they caused those readings. Nothing
changes for a role you already answer *yes* to. If your table predates `list.all`, see the warning
above: an unheard-of action answered *no* narrows this view rather than breaking it.

⚠️ **`?contract=1&schema=1` now tells you what is still stored, not only what you may purge.**
`retentionSweep` says the instance *can* purge; it says nothing about what has piled up. The card
gains a `purge` block counting the rows that still carry a reader IP or a raw User-Agent:

    "purge": { "borne": 5000, "tronque": false, "lignes": { "sessions": 1908, "vues": 3200 },
               "sessionsIp": 0, "sessionsUa": 0, "vuesUa": 0, "vide": true, "voie": "bornee" }

`vide` is the reading that matters: `true` means nothing of that legacy is left **on this
instance's live rows** — the condition under which those columns can eventually be dropped —
`false` means rows remain, and **`null` means at least one probe did not answer**. A count is
`null` for the same reason: a failed probe must never read as a zero, because zero is the answer
that authorises a deletion.

`lignes` is what the counter **looked at**, per table. A bare `0` cannot tell "purged" from "never
written" from "the probe is aimed wrong"; the denominator separates them — *0 of 1908* means there
was something to look at, *0 of 0* means the table is empty or out of reach and the zero proves
nothing. It is `null` on the same terms as the counts.

The counts are **bounded** at `borne` rows and read one small column. ⚠️ **`tronque` says whether
anything was cut off**: when it is `true`, every number in the block is a *lower bound*, not a
count. Without it a saturated `5000` would be indistinguishable from an exact five thousand — a
wrong number that reads as right, which is worse than an absent one, because an absence makes you
look and a number makes you conclude. `vide` stays correct either way: saturation can only make it
`false`, never wrongly `true`.

⚠️ **And `tronque` does not assume our bound is the only ceiling** — it did, for one release, and a
host measured what that cost. PostgREST has a ceiling of its own, `db-max-rows`, set to **1000** by
default on Supabase: the server returns 1000 rows however many you ask for. Comparing the received
length against `borne` then compares against the wrong number, and a table of 1651 rows was
published as `1000` **with `tronque: false`** — asserting an exactness it did not have.

So the question asked is not *did I hit my bound* but **is there anything after what I received**:
one row is requested past the last one received, by keyset cursor (`col=gt.<last>`, never by
offset — a cursor is stable under concurrent writes, and it is this repository's pagination rule). A row returned proves more remain; none proves the lot was
the whole — whichever ceiling produced it, without having to know it. **What this does not cover,
stated rather than glossed:** a server ceiling of *zero* stays indistinguishable from an empty table
by the response body alone. Reading the count from `Content-Range` under `Prefer: count=exact` has
no ceiling to guess and transports nothing; it is strictly better, and it needs the `db` capability
to expose response headers, which today it does not.

⚠️ **`db.count(path)` is the seam that closes this, and it is optional.** ⚠️ **The standalone
context shipped in this package already implements it** — if you build your context from
`discovery-media-player/context/standalone`, you get it on your next upgrade and there is nothing
to decide or write. This section is for a host that implements the `db` capability itself. A host
asked which of the two it was, and the answer was missing from this page: *"the two look alike in
your code and not at all alike at your hosts."* ⚠️ **The same line decides which zone of a release
reaches you, and it is read per capability, not per host.** Three forms. A host that runs
`context/standalone` as is (ADV does, unchanged since August — **read in its public wiring
repository, not taken from a message**: for a host whose wiring is public, the file is the source,
and a replaced context would show in a commit before it showed in a message) executes every change to the `context`
zone — the environment pass-through, the journal helper — and its `errors.capture` is the player's
own. A host that **composes** its context from `createStandaloneContext` and replaces some
capabilities (the Vercel example in this repository does: `identity` and `branding` are its own,
everything else inherited) is reached by every change to a capability it inherits, and by none to a
capability it replaced; `creerLimites` is exported for exactly that host. A host whose context
imports nothing from `context/` (STUDIO) is touched by `server/` only. That line was missing from
what the player held about its hosts, and a release note told one of them a change to its own file
was "without effect on your side" (14/09); the first version of this paragraph was binary, and an
audit pointed at the repository's own example as the third case. Say your form once; it is the
line the notes are written from. If your `db` capability
exposes it, the player asks it first and publishes an **exact** count — no bound, no `tronque`, and
no rows transported at all. If it is absent, everything above still applies unchanged: the bounded
read with its cursor probe. **That fallback is the whole design.** Third-party hosts implement this
capability themselves, and requiring a new method would break every one of them; the only kind of
contract addition this repository allows is the kind whose absence is the previous behaviour.

    db.count(path) → number | null

**It asks the question, not the mechanism.** *How many rows does this path select?* — not *read this
header*. A PostgREST host answers with `Prefer: count=exact`; a host on another database answers
with a `count(*)`. Naming the header in the contract would have made it PostgREST-only, which the
portability rule refuses.

⚠️ **Answer `null` when you cannot say — never `0`.** Zero is the answer that authorises dropping a
column. Anything that is not a non-negative integer (a string, a float, `undefined`, `NaN`) is read
as "no answer" and the player falls back rather than believing it.

⚠️ **And `voie` tells you which route produced the numbers, because the numbers cannot.** `"exact"`,
`"bornee"`, or `"mixte"` when both served the same read — which happens for real: a host mid-purge
whose column is already dropped makes `count` throw on the filtered paths and answer on the same
table's totals.

This field exists because two hosts, independently and on the same day, found they could not verify
their own seam. An exact count and an untruncated bounded count render an **identical** block —
same numbers, same `tronque`, same `vide`. So a `db.count` that returns a string, or a float, falls
back **silently** and the card looks exactly like a working one: you believe your seam is wired
when it is not. One host caught it only by luck of volume — their table held 1655 rows, and the
bounded route is structurally incapable of exceeding the 1000-row ceiling, so the number itself
happened to be proof. Under a thousand rows there is no such luck, and the other host, whose
volumes are small, could not tell at all.

**Check `voie`, not a value.** A control that distinguishes two *mechanisms* must rest on something
one can do and the other cannot; a value both could return proves nothing, and a value written down
from yesterday's measurement rots without anyone touching anything.

⚠️ **The two alternatives were measured at a host, not assumed here** — recorded so nobody proposes
them again in six months believing they were never tried. **`?select=count()` is dead**:
`db-aggregates-enabled` is `false` by default, verified on two distinct Supabase projects, and the
measurement is solid for a reason worth stating — the `PGRST123` error arrives *before* the
permission check, where the same table queried without an aggregate answers `42501 permission
denied`. The answer therefore depends on neither grants nor any `revoke`: it is a property of the
**configuration**, not of authorization. That was the route we would have preferred, since it bound
no one to a contract. **`Prefer: count=exact` with `Range: 0-0` works**: the exact count travels in
the header and the body carries nothing. It is the only one of the two that exists, and its only
obstacle is this contract.

⚠️ **And the same ceiling applies to every read you make through your own client, not just to
ours.** `limit=20000` does not return twenty thousand rows: PostgREST caps the response at
`db-max-rows` — **1000** on a default Supabase project — and says so nowhere in the body. A read
that asks for more than that ceiling is not a large read, it is a **false belief**, and it stays
invisible while your tables are small. So the question is worth asking of your own code as well as
of ours: *does my client paginate, or do I believe that `limit=20000` returns 20 000 rows?*

One host asked it of itself the day it found this in our counter, and the answer was not
hypothetical: a statistics read ordered `created_at.asc` with no `limit` was seeing the **1000
oldest** rows of 6424, so a "last opened" date read months stale for a link opened the day before,
and every breakdown described the beginning of the history. They also count **32** reads asking for
more than the ceiling — all latent on their volumes today, all live on an older installation.

⚠️ **The sort direction decides how bad it gets.** A read that saturates while ordered `desc` loses
the oldest rows; ordered `asc` it loses the newest — that is, the ones anyone is looking at. Same
ceiling, same silence, opposite severity. Counting is indifferent to it, but anything that reads
*content* under a ceiling should prefer `desc`.

They run only under `&schema=1`, the mode where you have asked for the database.

⚠️ **The purge attestation is a commitment, not a convenience.** Every column this player empties
carries a `comment on column` whose text **begins with the exact marker**:

    VIDE ET PLUS JAMAIS ECRITE depuis la <migration number>.

Read it through `col_description()`. It is what *proves* a purge was applied — a count of zero does
not, since it cannot tell "purged" from "never written". **We commit to two things**: to post it on
every column a future migration empties, and not to reword that prefix. It is deliberately plain
ASCII, without accent or apostrophe, so it survives encodings and needs no escaping.

This used to be a convenience, designed for a person proving a purge. A host told us its inventory
now reads it **mechanically**, crossing it with the residual counts to raise an alarm when values
reappear beside an attestation. That is the moment an artefact becomes an interface — and the reason
to commit is the failure mode: if we quietly stopped posting it, that alarm would go **silent
without saying so**, a failure caused here and invisible there. A guard in this repository refuses
any migration that empties a column without the marker, so undoing the commitment turns something
red rather than turning something quiet.

⚠️ **Why this exists at all:** our tables live in *your* database, and your audit enumerates *your*
tables — a dependency's schema occupies a zone nobody's inventory visits. Two integrating hosts
found 2361 rows still carrying these columns, and they found them because a third party asked a
question about its own database, not because anything told them.

⚠️ **The reader IP is erased, and a direct query of your own will start seeing nothing.** The
sessions table carried `ip` in the clear. `0.1.147` stops serving it — no player path reads it back,
so nothing in this contract changes — stops writing it, and ships migration **0026**, which erases
what thirteen months of journal still hold. ⚠️ **This lands in `0.1.147` and not before**: on `0.1.145`
and earlier the column is still written and still served. `npm view discovery-media-player version`
tells you which one you are about to install. **What changes for you:** nothing, unless you
read that column yourself in a report or dashboard outside the player, in which case its values are
empty from the day you apply 0026. The column itself stays for now: dropping it would fail every
session write of a host that applies migrations before deploying, so its removal is a later release.
[`docs/RETENTION.md`](RETENTION.md) sets out what the migration erases, why emptying — not
dropping — is what actually removes the bytes, and what it cannot reach: your backups. The raw `ua`
is erased too, on this table and on `commercial_doc_views`, by migration **0027** and for the same
reason: `device`, `os` and `browser` are derived from it at write time and are what a reading record
carries, so the raw string had no reader left. On the views table it had none at all — that table has
no derived columns.

⚠️ **`presentations.list.all` and `presentations.stats` are deliberately separate.** Seeing *that* a
presentation happened and seeing *who attended it* are different sensitivities: the first returns
metadata, the second returns people — often prospects. Merging them would take from you the choice of
opening one to the whole team while reserving the other.

Neither is needed to read one's **own** presentations: an owner, and an administrator, are always
served without the player asking you anything.

- **The player verifies the token; you decide the rights.** No answer, or a failing rule, means
  refusal. A right that cannot be granted is not granted.
- **`email` is the authoritative identity.** `role` is what the session token carried; a host whose
  roles live in its own database ignores it and looks them up. That is expected.
- **Only `allowed` is read, and it must be a boolean.** Any other shape means refused.
- The token is already verified before the call: your route does not receive it and must not
  re-verify it.

⚠️ **Verified against whom?** The player's database and your identity provider are two different
things. They are the same project while the player and your application share a deployment — and
different by construction once the instance is separate. Point `PLAYER_AUTH_URL` at the project
that issues your members' tokens (with its own publishable key in `PLAYER_AUTH_KEY`), or every
member action is refused in a way that reads like a missing permission. Unset, it falls back to
the player's own project, so a shared deployment changes by not one character.

Two signals, and you need both: **`host-auth` in `capabilities`** says this instance *can* target
a separate issuer; **`separateIssuer: true`** says one *is configured*. A version that supports
the split with the variable left unset fails exactly like the version before it — members come
back unauthenticated, which reads like a missing permission — and you would conclude the upgrade
changed nothing. The card answers with a boolean and never the issuer itself: you already know
which one is yours.

### 2. What a client's brand is

```
POST  →  { "key": "…" }
      ←  { "logo": "https://…", "name": "…", "dark": false }    or {} / null when unknown
```

The link carries a **reference**, never a copy of the logo: a tracked link lives for weeks in an
inbox, and a logo frozen at send time would not follow a corrected brand. `name` is not decorative
— it is what shows when the logo fails to load.

The standalone context **keeps each answer in memory, per process**, so that opening a link does not
wait on your route every time: a brand for **5 minutes**, an absence (unknown key, error, timeout)
for **one minute**, at most 500 keys, oldest out first. Concurrent openings of the same link share
one call. So a corrected brand shows within 5 minutes, and a brand created for a key that was
unknown shows within a minute. The link still carries only the key — nothing is frozen in it.

### 3. Serving a file the player cannot reach

If your documents sit behind an API key, the player must **never** hold it. Expose one route
(`PLAYER_HOST_FETCH_BASE`), fetch the file yourself, and the player is allowed to call only that.
Four requirements, in order of what they cost when missed:

1. **Never relay the upstream `Content-Length`.** `fetch()` decompresses the body and keeps the
   upstream headers; relaying the announced size serves a **truncated PDF**, with no error
   anywhere. Announce the length of what you send, request `Accept-Encoding: identity`, and refuse
   a compressed `206` — range bounds refer to compressed bytes.
2. **Relay `Range`** (`206` + `Accept-Ranges: bytes`). Progressive loading depends on it.
   ⚠️ And expect the player to hold **at most `config.maxConcurrentRelays` relays open per process**
   (default 64; `PLAYER_MAX_RELAYS` in the standalone context): above it the player answers **503
   with `Retry-After: 2` before calling you**, with no queue. The stream bounded bytes; nothing
   bounded how many streams were open — an audit opened 200 slow transfers and got 200 upstream
   connections (13/09). The slot is released in a `finally`, so your errors and a client leaving
   mid-stream give it back — and so does a relay that **stops progressing**: no chunk for
   `config.relayStallMs` (30 s) or a total beyond `config.relayMaxMs` (15 min) aborts the pipeline,
   destroying your response and the client's. A client that stops reading no longer keeps a slot
   forever; a route of yours that stops sending does not either.
   ⚠️ Three things about those numbers, all measured on 0.1.165 by an audit: **64 is not a safe
   default everywhere** — 64 relays × 8 MiB with slow consumers took the process RSS from ~63 MiB to
   193–257 MiB; on a 256 MiB process set 16–32. The settings are **integers in a written range**
   (`maxConcurrentRelays` 1–1024, the two delays 1–86 400 000 ms): out of range falls back to the
   default and is reported once at `init` through `errors.capture`, because `setTimeout` clamps
   anything above 2 147 483 647 ms to 1 ms and a "24-day" delay aborted a relay in 6 ms. And the
   **counter of open relays is never reset by `init`**: calling `init` again re-reads the ceiling and
   the delays for the relays admitted afterwards; one already in flight keeps its slot and its
   bounds, so a re-initialisation cannot let a request past a full ceiling.
3. **Accept a server-to-server call.** A tracked link is opened by someone with no session on your
   side. Authenticate the player with the shared secret in the `x-player-fetch-secret` **header** —
   header only, never a query string: logs keep URLs.
   A request may also carry **`x-player-variant: display`** (a page opened with `variant=display`):
   you may answer with a lighter rendition of the same document, or ignore it. Never with another document.
   When you do serve the lighter rendition, say so with the response header **`x-player-variant: display`**: only a
   confirmed rendition is cached by the browser. Without it, the response goes out `no-store` — otherwise the original
   you served while the rendition did not exist yet would stay behind the display address for ten minutes.
4. ⚠️ **Never sign a path supplied by the client.** The first three are about transport; this one
   is about what you transport, and it is the only one whose omission does not degrade the
   experience but **opens your data**.

   Your route serves with *your* credentials — the player has no session to present, by design.
   An action that signs a client-supplied path becomes an oracle: a user signs a path their own
   rights would refuse, and the player reads it back with yours. The anti-SSRF guard sees nothing:
   the origin is legitimate, it is yours.

   The shape that holds: the caller supplies a **source from a closed set and a row identifier,
   never a path**. You re-read the path with the caller's session and your own row-level rules
   decide. **Corollary:** when the reference itself carries a capability, signing is not enough —
   it must be encrypted. *Signed* means nobody can forge it; it has never meant nobody can read it.

## `allowDownload` on a reused link

The link a host creates is unique per document and per recipient, so each open comes back through
`docshare.create`. On that reuse, an explicit `allowDownload` boolean now **applies, in both directions**:
send `false` to hide the Download button from the next open, `true` to bring it back. **Leave it out and
the link keeps what it has**: silence never reopens a refused download. Send it on every open if your
rights can change after a first read.

This is a display preference, not protection: a reader who sees the document already holds its bytes.
Links reshared from this one inherited the setting when they were created and do not follow it.

## Protected links and the start page (migration `0028`)

**Capabilities `link-protection` and `start-page`.** Test them by presence before offering the feature.

A tracked link can carry an **expiry date** and a **password** (migration `0028-liens-proteges.sql`).
`docshare.create` accepts `expiresAt` (an ISO date, in the future, at most 730 days ahead) and
`password` (4 to 200 characters). `docshare.protect { slug, expiresAt?, password? }` changes an existing
link: an absent field is left unchanged, `null` removes it. Your `canManageShares` table must know the
action name **`protect`** — a closed table refuses it (see above).

What you get back, in `docshare.list`: `expiresAt` and a boolean `protege`. **Never the password's
hash** — it never leaves the database. A refusal you can show the user (bad date, password too short,
migration missing) comes back as `{ ok: false, error: "<sentence>" }` with a 400 or 503 status.

⚠️ **Without the migration, creating a protected link is REFUSED (503), not degraded.** Elsewhere a
missing column makes a field silently skipped; here, skipping it would create an *open* link that your
interface calls protected. Unprotected links are unaffected.

⚠️ **The protection holds on every path, not only the page.** The file (`?file=1`), the assistant,
reading measurement and reshare all resolve the link through the same function. An expired link
answers `410` everywhere; a password-protected link shows a password page, and `?file=1` answers `401`
until the browser has entered it (an `HttpOnly` cookie, 8 hours, `SameSite=Lax`). Changing the password
closes every browser that had entered the old one. A reshare **inherits** both the date and the password.

⚠️ **A password-protected link embedded by a third-party origin does not receive its cookie** (the
browser does not send a `SameSite=Lax` cookie into a cross-site frame). The password page stays up in
the frame and posts `embed-denied` with `password-required`: open such links at top level.

**`?page=N`** opens a PDF at page N — on a tracked link and on the internal preview alike. An integer
above 1, capped at 10 000 by the server and at the document's real page count by the viewer; anything
else opens page 1.

**`?fit=auto|page|width`** (capability `fit`) chooses how the document fills the frame when it opens — on a
tracked link and on the internal preview alike. `page`: every page fits **whole** in the frame's height, and
zoom applies on top of that (200 % is twice the whole page, and scrolls). `width`: the page follows the
frame's width, as before. `auto`: `page` for a landscape first page or a single-page document (a plan, an
image), `width` for a portrait document of several pages. **Absent or unknown: nothing changes**, whatever
the document. It is a display setting and grants nothing, so it may travel in the address like `?page=`.
With `page` in effect, side arrows appear, and `Space` / `PageDown` turn a whole page; with `width`, they
scroll one screen, as the browser would once the document has focus.

**`?gabarit=lecture`** (capability `reading-layout`) serves the reading layout instead of the classic
bar: a thin light bar with **one** filled action and at most one outlined action, a navigation
pill (pages, previous, page number, next, "Page entière / Largeur", zoom), and everything else in the `⋯`
menu (download, rotate, full screen, and "about" on the internal preview). From 900 px wide, the pill sits **in
the bar** as long as it fits there (measured: tabs or long labels leave it floating at the bottom of the page). Without the parameter the
page is served exactly as before; with an assistant enabled on the link, the classic bar is kept. With no
`?fit=`, this layout opens in `auto`; when `auto` picks the width, the page stops at 1,100 px — wider, a portrait
page shows less of itself without reading better. `fit=width` and the reader's own "Largeur" button have no such limit.

- `primary=contact|share|present|download` (default `share`) and `secondary=…` choose which of the player's own
  actions are put forward; `primaryLabel=` / `secondaryLabel=` (1–40 characters) rename them, and
  `subtitle=` (1–80) adds a line under the title. A longer label is ignored whole, never truncated, and
  every label is shown as text. **Placing grants nothing**: an action the link forbids
  (`allowDownload: false`) or the mode lacks (`present` outside the preview) does not appear, wherever it is placed.
- **`contact`** (capability `reading-contact`, #608): "Contacter l'expéditeur", a `mailto:` to the link's
  `created_by`, with the document title as subject. It exists **only on a tracked link opened on its own**:
  not on a re-share (there `created_by` is whoever forwarded it — a recipient, not the sender), not on the
  preview (no link), not in a frame (`embed=1`: the host declares its own action through `chrome`), and not
  without a sender address. Absent, it is skipped like a forbidden download. An instance without the
  capability ignores `primary=contact` and falls back to `share`.
- **Search** (capability `reading-search`, #612): a magnifier in the bar, and `Ctrl`/`⌘` + `F` or `/` (outside a
  text field), open a search field over the bar. It searches the **whole** document, not only the rendered pages:
  the text of every page is read once, on the first search — never on load, and reading it is not a read (the
  tracker never moves). Case and accents are ignored, and a word split across two text items of a line is found.
  `Enter` / `Shift` + `Enter` go to the next / previous result, with a counter ("3 / 12 · page 7", `aria-live`).
  Results are highlighted on rendered pages, by the CSS Custom Highlight API where it exists (the whole text item
  otherwise). A document whose pages have no text says so ("Document numérisé…") instead of "no result". `Escape`
  closes the search first, then the reader. Hidden for an image document.
- **Outline** (capability `reading-outline`, #612): when the PDF has bookmarks (`getOutline`), a "Sommaire" entry
  appears in the `⋯` menu; without bookmarks, no entry. It opens a drawer over the page (left, never a column: the
  frame keeps its width) listing the titles by level with their page, the current one marked. A click goes to the
  page; on a narrow screen the drawer folds away. A bookmark whose destination does not resolve stays listed,
  without a link. Pages are resolved on first opening; no page text is read. `Escape` closes the drawer first.
- On a tracked link, the tracking notice ("Lecture mesurée") moves **into the bar**, which never hides.
  The pill and the side arrows fade after 3 s without a gesture, and come back on any pointer, touch or
  key — never while the menu, the share panel or the page-number field is open.

Keyboard, on every viewer page whatever `fit` says: `←` / `→` previous / next page (left to native
horizontal scrolling when the zoomed page is wider than the frame), `Home` / `End` first / last page,
`+` / `−` zoom, `0` back to the opening fit. Nothing is captured while focus is in a text field, a
modifier key is held, or the assistant leads in its one-page mode. The page indicator is a button: it asks for a page number.

## The postMessage bridge

Described once in [`src/bridge.ts`](https://github.com/Juli1artha/discovery-media-player/blob/main/src/bridge.ts) and published as `discovery-media-player/bridge`
— **compiled JavaScript with type declarations, under MIT** rather than the core's AGPL, so that
importing it is not a toll. Import it rather than copying constants: a message name retyped by hand
is a contract in two copies, and the day it changes only one of them knows.

**player → host:** `close` · `share` · `embed-ready` · `embed-denied {reason}` · `present-left` ·
`present-denied` · `present-invite {slug}` · `present-handover {slug}` · `present-switch {slug}` ·
`present-started {slug}` · `present-ended {slug}` · `present-attached {slug}` ·
`present-attach-failed {slug, reason}` · `present-request` · `host-action {id}` · `page {page, total}` · `sibling {direction}` · `fullscreen`

**host → player:** `handover-done` · `present-attach {slug, control}` ·
`chrome {subtitle?, tabs?, activeTab?, actions?, presenter?, siblings?}` · `show` · `theme {theme}`

### Declaring the reading bar (`chrome`, `host-action`, `page`)

Capability **`host-chrome`**. For a host that shows a document inside its own application, in the
`?gabarit=lecture` layout: tabs to switch to the other documents of the same file, a button that opens
something of the host's (a side panel), and the reader's current page.

- **`chrome`** (host → player, after `embed-ready`): `subtitle` (1–80 characters), `tabs` (at most 8
  `{id, label}`), `activeTab` (one of the tabs), `actions` (at most 6 `{id, label, place}` with `place` in
  `primary | secondary | menu`). `id` matches `^[a-z0-9][a-z0-9:_-]{0,39}$`, a `label` is 1–40
  characters and is always shown as text. **Any fault drops the whole message** (a ninth tab does not
  truncate the list, it refuses it), and unknown fields are never carried. Each `chrome` **replaces** the
  previous one: an absent field goes back to what the address declared (`subtitle=`, the placement of the
  player's actions) or to nothing (tabs, the host's actions) — so a host can take back what it placed.
  Only the frame's `window.parent` is heard. The classic layout ignores `chrome`.
- **`contact`, `share`, `present`, `download` are the player's own actions.** The host places and renames them; it
  never triggers them, and clicking them runs the player's behaviour (`share` still sends `share`).
  **Placing grants nothing**: an action the link forbids or the mode lacks has no element, and is skipped
  wherever it is placed. Those the host does not cite stay reachable in the `⋯` menu. One filled action
  and one outlined at most: any extra goes to the menu.
- **`host-action {id}`** (player → host): a click on a tab or on an action the host declared. To switch
  documents, change the frame's `src` to the other document's link — the player never builds a link.
- **`presenter`** (capability **`reading-live-panel`**): the presenter gestures the host knows how to handle,
  a list of `start`, `switch`, `invite`, `handover` without repeats (any other value drops the whole message).
  The player turns each of them into a message only (`present-request`, `present-switch`, `present-invite`,
  `present-handover`): without a host listening, they were dead buttons.
  **`start`**: in a framed `lecture` page, "Présenter" no longer starts anything itself; it sends
  `present-request` and waits (fifteen seconds, or until `present-attach` succeeds or fails) for the host to
  start the presentation server-side on behalf of the member and attach it (below). Started from a frame on
  another origin, a presentation has no owner, and nobody can switch its document; started by the host, it
  belongs to the member. In the live panel, "Changer de document" leads to the tabs when there are any,
  instead of asking the host for a picker: the panel lists the host's tabs, the displayed one marked, and choosing one
  does exactly what the tab does. The panel also shows who presents, from the preview's `by` (name) and `av` (photo,
  `https` only). In the `lecture` layout, **only the gestures named here
  have a button**, and while a presentation is live **the tabs wait for its end unless `switch` is named** —
  changing the frame's `src` unloads the page, which ends the presentation for the audience. A host that
  names `switch` takes that on: switch server-side (`present-switch`), reclaim, reopen, attach (below).
- **While live, in the `lecture` layout**, "Présenter" gives way to an "En direct" button in the bar. It
  opens the presenter's commands in a panel under the bar (link, Copier, Afficher une carte, the declared
  gestures, Terminer): nothing sits on the page any more. The classic layout keeps its bottom bar and its
  seven buttons, unchanged.
- **`page {page, total}`** (player → host): on every change of the current page, in both layouts, and
  only when a page frames the player.
- **`siblings`** (capability **`reading-siblings`**): the sides on which the host has another document, a list of
  `prev`, `next` without repeats (any other value drops the whole message). On the first or last page, the arrow
  of that side then stays active, is renamed "Document précédent" / "Document suivant", and — like `←` / `→` — sends
  **`sibling {direction}`** instead of stopping; a single-page document gets its side arrows too. The host opens the
  other document, as for a tab. Nothing is sent for a held key, nor more than once a second, nor while a
  presentation is live unless `presenter` names `switch`. Without `siblings`, the arrows stop at both ends, as before.

### What the host already shows

For a host that shows a whole folder in its own reader: it has its own list, its own arrows, its own "Fermer" and its own
picture of the document while it loads. Each setting below is a **display setting** read from the address of a
`?gabarit=lecture` page, grants nothing, and does nothing unless its value is exactly the one written here. Without
them, the page is served exactly as before.

- **`theme=dark`** (capability **`reading-theme`**): the bar, the menu, the pill and the background turn dark. **The
  document is never recoloured**: a plan stays on its white. Full screen was already dark and stays so.
- **`arrows=host`** (capability **`reading-host-controls`**): no side arrows, ever — the host draws its own. The keyboard
  is unchanged: `←` / `→` still turn pages, then send `sibling` at the ends.
- **`close=host`** (same capability): no close button in the bar of a framed page — the host has its own. `Escape` still
  sends `close`. The internal preview keeps its own "Fermer": it closes the page, not a frame.
- **`intro=0`** (same capability): no brand screen while the document loads — neither the animated intro nor the
  logo — only the background colour. A failure is still said, with "Réessayer".
- **`prepare=1`** (capability **`reading-prepare`**): for a frame loaded **ahead of time**, before the reader asks for
  it. The page loads, announces `embed-ready`, draws the document and sends `page`, but **nothing is measured** — no
  `open`, no second, no page — until the host sends **`show`**, which it does once the frame is actually on screen.
  Only in a frame and on a tracked link: opened on its own, the page ignores the parameter (it would never receive
  `show`, and would count nothing without anyone knowing). `show` is heard at any time, even before the document has
  finished loading. A frame that is prepared and never shown leaves no trace in the statistics.
- **`variant=display`** (capability **`display-variant`**): for an image, the page first asks for a **display version**
  — `file=1&variant=display` — and the player relays the request to your file route with the header
  **`x-player-variant: display`** (only to `PLAYER_HOST_FETCH_BASE`, never to a third-party storage). Serve a lighter
  rendition of the same document (say 2,560 px, WebP), or ignore the header and serve the original: both work, and an
  error falls back to the original. The original comes back as soon as the reader zooms in — the display version stays
  on screen until it has loaded — and "Télécharger" always gives the original. The display version passes through the
  **same door** as the file: same link, same checks, same refusal.

- **`fullscreen=host`** (capability **`reading-host-fullscreen`**): the host holds full screen — the frame's own full
  screen would be lost at the next document. "Plein écran" in the "⋯" menu and the **F** key (no modifier, not held, not
  in a field) send **`fullscreen`** to the host instead; the page never goes full screen itself. In a frame only.
  `⌘F` / `Ctrl+F` stay the search.
- **`theme {theme}`** (capability **`reading-theme-message`**): `dark` or `light` changes the ambiance **in place**, as
  `theme=dark` does at opening. Reloading the frame to change it would reopen the document and count it twice. Any other
  value drops the message; the document is never recoloured.

On an image, in the `lecture` layout, the pill no longer shows "Page 1 / 1" nor "Page entière / Largeur" (zoom only):
an image has no pages, and the zoom already enlarges it. A host that shows a folder says where the reader is with
`subtitle` ("5 / 17").

### Starting a presentation from the host (`present-attach`)

Capability **`present-attach`** — test it on the identity card before sending a token. An instance
without it ignores the message, and you would wait for an answer that never comes.

This is for a host that starts a presentation **server-side**, on behalf of a member, and hands the
driving to the framed page. Until this message existed, the page could only take over through
`present-reclaim`, which reads the member's session from the `localStorage` of the **player's**
origin. A host whose application lives on another origin (`app.` vs `doc.`) has written nothing
there, and the `control` token returned by `present-start` had no way into the frame.

1. **Server-side**, `POST /api/doc` `{ action: "present-start", fileUrl, fileName, docTitle, docId,
   presenterName }` with `Authorization: Bearer <the member's JWT>` → `{ ok, slug, control }`. The
   presentation belongs to that member. `present-stats`, `present-switch`, `present-handover` and
   `present-reclaim` all work from your server.
2. Open the internal preview framed, on **the same `url`**: `?preview=1&embed=1&url=…&name=…&title=…&by=…`
   (no `autopresent`, no `resume`). Wait for `embed-ready`.
3. `sendToPlayer(frame, { type: "present-attach", slug, control })`. The token goes over
   `postMessage`, never in a URL, which ends up in logs and `Referer` headers. `sendToPlayer` posts
   it to **the origin of `frame.src`**, not to `"*"`: if the frame has navigated elsewhere, the
   browser drops the message instead of handing the token to whatever document is there now. If no
   origin can be derived, nothing is sent and `sendToPlayer` returns `false`. The page never sends
   the token back.
4. Wait for **`present-attached {slug}`** or **`present-attach-failed {slug, reason}`**, with a
   timeout. A malformed `present-attach` (slug outside `[A-Za-z0-9_-]{1,64}`, token outside
   `[A-Za-z0-9_-]{16,128}`) is ignored like every malformed message, so it also produces silence.

| `reason` | What happened | Host behaviour |
|---|---|---|
| `denied` | the token is not, or no longer, this presentation's: a `present-reclaim` elsewhere regenerated it, or the presentation was ended (ending erases the token) | reclaim server-side as the owner → fresh `control` → attach again |
| `not-found` | no presentation has this slug | do not retry |
| `busy` | this frame already drives another presentation, or another attach is in flight | open a fresh frame |
| `unreachable` | the page could not reach its server (network, timeout, 5xx); the state is **unknown**, not refused | retry. Attaching regenerates nothing, so a retry cannot duplicate anything |

**What attaching does** is what a successful reclaim does: the presenter bar, piloting, the
heartbeat, and a jump to the presentation's current page and orientation. Two differences, both
deliberate:

- **It does not regenerate the token**, so you can hand the same one again after a reload. The
  page asks the server (`present-adopt`) for the write rank already reached and continues after it.
  ⚠️ Starting again from zero, as a reclaim rightly does with a fresh token, would make the server
  discard every page turn as stale. `present-page` answers `ok` to a stale write, so the audience
  would stop following and nothing would say so.
- **It brings a stale presentation back online** (three minutes without a heartbeat, for example
  between your `present-start` and the frame opening), exactly as a page turn does. An **ended**
  presentation stays ended: its token is gone, and you get `denied`.

⚠️ **The frame must show the document the presentation shows.** Attaching does not compare the two.
After a `present-switch`, reopen the frame on the new `url`, then attach. Otherwise the presenter
turns the pages of a document the audience is not looking at.

⚠️ **When the framed page goes away, it ends the presentation.** On `pagehide` it sends
`present-end` by `sendBeacon`. That behaviour predates this message: it keeps an abandoned
presentation from leaving the audience watching nothing until it goes stale. Its effect is tested
in jsdom (`finDePresentation.test.js`). Whether a browser delivers the beacon from a frame **being
removed or reloaded** has not been measured here. Write the reopening sequence so it holds either
way: **`present-reclaim` server-side** (fresh token, presentation back online), **then
`present-attach`**. A reclaim succeeds on an ended presentation as well as on a live one.

**`present-started {slug}`** is sent when the page's own "Présenter" button (or `autopresent=1`)
starts a presentation. Until then a host learned the slug only from "Inviter" or "Passer la main".
On a host whose application lives on another origin, such a presentation **has no owner**: the
page found no session to attach it to. Reading its statistics then takes the
`presentations.stats` right or an admin. When the presentation must belong to a member, start it
server-side and attach.

**`present-ended {slug}`** is sent when the page's "Terminer" is **confirmed**: the server answered
and a fresh read says the presentation is closed. It is **not** sent for an end decided elsewhere
(`present-owner-end`, an admin), nor for the `pagehide` beacon above, which has no answer to read.
To know whether a presentation is still running, ask the server (`present-stats` → `active`).

### Refusals

A host waiting for `embed-ready` is tempted to treat silence as a timeout and fall back to the
browser's own viewer. **That is a security hole**: silence covers two opposite cases — the player is
absent, or the player *refuses*. Falling back in the second case opens the document the player just
closed.

| `reason` | What happened | Host behaviour |
|---|---|---|
| `revoked` | unknown or revoked link | do not open |
| `auth-required` | restricted document, visitor not signed in | do not open — the wall stays up |
| `auth-unavailable` | restricted document, access wall missing from this instance — or the host's `documentAccess` plugin failed | do not open |
| `denied` | restricted document, visitor signed in but the host's `documentAccess` plugin says this address has no access (0.1.172) | do not open — the wall stays up and offers another address |
| `expired` | the link's expiry date has passed (migration `0028`) | do not open — the page tells the reader to ask for a new link |
| `password-required` | the link is password-protected and this browser has not entered it (migration `0028`) | do not open — the password page stays up in the frame |
| `ended` | presentation over or unknown | do not open |
| `url-not-allowed` | the file URL is not covered by the guard | **open**, and report the configuration |

The rule underneath, safer than the list: **never fall back on a refusal of *access*; you may fall
back on an inability to *reach*.** And "do not fall back" applies to what you **offer** — an
"Open ↗" button left in place is falling back one second later.

## What will bite

⚠️ **`node_modules` cannot be a symlink, and a repository inside a syncing folder will break under
you.** Reported by a host (13/09), not reproduced here: a checkout living in iCloud Drive had files
duplicated and emptied *while being worked on* — four breakages in six days, four different
signatures, one of which blocked a delivery. Their escape route, a symbolic link from `node_modules`
to a folder outside the sync, is a dead end: `npm` replaces the link with a real directory, whether
the target is empty or populated, on `install` as on `ci`. Keep the clone itself outside any
synchronised folder; there is no way to keep only its dependencies out.

⚠️ **Every capability you provide must settle in bounded time — `db.request` first of all.** The
player awaits your `db.request`, `storage.fetchFile`, `mail.send` and the visitor plugin; a promise
that never settles keeps a request in flight, and the read cache admits at most 128 in-flight reads
per process before answering **503 busy** to everyone. A database call that hangs is therefore not
"slow", it is an availability incident for the whole instance — the exact mechanism an audit
reproduced inside the test suite with a never-settling promise (13/09). Time out your own calls
(the standalone context bounds its own with `AbortSignal`), and never return a promise you cannot
guarantee will settle. ⚠️ **The bound must cover the body, not only the headers.** `fetch` resolves
as soon as the headers arrive; `response.text()` then hangs on a stream left open, so a timeout
that stops at the headers bounds half the path. Pass the same `AbortSignal` to the fetch, which
aborts the body read too (the standalone context does), and if you retry an abandoned call, retry a
read only, never a write. A host (STUDIO, 13/09) found its own `db.request` bounded that way — at
the headers — and rewrote it; the rule is theirs.

**Your document-opening doors reappear.** A host has more than one place that opens a file, and new
ones get written. Keep the list and hunt it periodically — and note that **your search criteria
decide what you find**: search by what the user *obtains* (a document opens), not by the technique
you expect to see.

**A row written on behalf of a session also carries the document.** The player hands every bot
plugin call both the `sessionId` and the `share`. If your plugin stores only the session, then the
day a session-binding defect is found — one was in 0.1.131, and four more actions in 0.1.133 — you
cannot say whether anything crossed. The honest answer is not *"nothing found"*, it is **"not
measurable"**, and those are different sentences to give a client.

Measured on a production host the day the second defect was fixed:

| table | what it records beside the session | verdict |
| --- | --- | --- |
| leads (`bot-contact`, `bot-book`) | the share **and** the document | 46 leads, 21 carrying contact details — **none crossed** |
| messages (`bot-say`) | the session alone | 1 693 messages — **not measurable** |

Same incident, same instance, two verdicts — decided months earlier by one column. It costs nothing
at write time, and it decides what you are able to say afterwards.

⚠️ **The expectation is answerability, not a column name** — and this paragraph earned that sentence
the hard way, one day after it was written. The same host then swept all eight of their tables
carrying a session: seven already recorded the document, under four different names (`doc_id`,
`share_slug`, `link_id`, `xp_id`). **One** did not. The discipline was everywhere and written
nowhere, which is exactly why it gave way at the single place nobody thought about.

Their first sweep looked for the two names this page happens to use, and would have accused three
correct tables. So when you check your own schema, write the check from **what your code stores**,
not from a list of column names borrowed from someone else's — a coarse check has no false
positives to excuse, it has a pattern to derive. The question each row must be able to answer is
*which document was this written for*; the key that answers it is yours to name.

**Your `bot` plugin owns the assistant's behaviour — all of it.** The player ships the assistant's
markup and wires **none** of its sixty-four controls: no browser bundle, no inline script. That has
been true since the first commit, and until 26/08 it was undocumented while `docs/CONFIGURATION.md`
claimed the opposite. Two consequences you must act on:

- **Declare `wiresVoice: true`** on the object you pass as `ctx.plugins.bot` if you wire the voice
  controls. Without it — or with a merely truthy value rather than exactly `true` — the three voice
  buttons and the audio-consent step are not rendered at all. `ELEVENLABS_API_KEY` alone no longer
  shows them: the key proves the *server* can synthesise, never that a click leads anywhere, and a
  button that leads to silence is a broken promise made in your name.
- **`bot-tts` now requires a `sessionId`**, bound to the requested `slug`, and the text must match
  something the assistant said in that session. The player reads `listMessages(sessionId)` and
  treats a message as the assistant's when its `role` is `bot`, `assistant` or `ai`, taking the text
  from `text`, `content` or `body` — the same three fields, in the same order, as everywhere else in
  this document. ⚠️ **This sentence named only the first two**, and an external audit found the
  mismatch on 2026-09-11: a host whose messages carry `body` and nothing else would have read here
  that its assistant never speaks, while the code reads it perfectly well. **Anything it cannot read counts as "not said"** — an unrecognised shape
  yields an empty set and every request is refused. On the one route that spends money, *"I could
  not verify"* must read as **no**, never as *go ahead*.

⚠️ **The player does not delegate that check to your plugin**, for the reason already stated above
about session binding: a security property of the player cannot depend on code the player does not
contain. It reads the messages and decides itself.

The message text is read from `text`, `content` or `body`, first non-empty wins. `body` is there
because a host said so **before** hitting it: its messages carry `body` and nothing else, its `role`
was a correct `bot`, and the reader would have returned an empty string for every message — an empty
set, so every request refused, on a perfectly correct integration. If your field is none of those
three, tell us and we widen the list. The field name carries no security; the **role** filter does.

⚠️ **`reshare` now answers with a three-state `delivery`, and the state you must handle is
`"unknown"`.** The response used to carry a single `sent` boolean, which collapsed three different
outcomes: your mail path declined, *we* declined, or **the call failed without us learning what your
side did**. Only the third is dangerous — if your host really sent the message and then answered too
late, a caller reading `sent: false` retries, creating a **second child link and a second email**.

| `delivery` | what happened | what to do |
|---|---|---|
| `"sent"` | your mail path reported success | nothing |
| `"refused"` | a decision was made — yours or ours; `sendRefused` names it, and when your mail hook answered `{ sent: false, reason }` (or `motif`) that word comes back as `hostReason`, trimmed to 80 characters | surface the reason; retrying will refuse again |
| `"unknown"` | the call failed (timeout, network). **We do not know whether the mail went out** | surface it to a human. **Do not retry automatically** — a retry may duplicate the email |
| `"not-requested"` | `send` was falsy | nothing |

`sent` is unchanged for integrations already reading it.

⚠️ **Your refusal reason was being thrown away.** One host answers every refusal with
`{ sent: false, motif }` — eight distinct reasons — precisely so that *refused* never reads as *down*;
the route read only `sent`. From this train on, a string `reason` or `motif` on your hook's answer travels
back to the caller as `hostReason` (a string, at most 80 characters; an object is ignored). It is
your word to your own caller, not a channel: keep it short and non-sensitive.

⚠️ **And you can now make the retry safe: pass a `clientKey`.** Two `reshare` calls with the same
parent, the same recipient and the same `clientKey` return the **same child link** and send **one**
email — the second answers `delivery: "idempotent"`, which means *"this was already done"*, not
*"this failed"*. Generate the key before the first call and reuse it on every retry.

- The key you send is **fingerprinted on our side**, together with the parent and the recipient. It
  is never stored as you wrote it, and it cannot collide with the system links the host-to-host path
  creates.
- ⚠️ **This rides on migration `0011`, which you may already have.** No new column was added: the
  table has carried a unique idempotency key since then, and the reshare route had simply never been
  offered it. If `0011` is not applied, `clientKey` is ignored and you get the old behaviour — a
  retry creates a second link. Nothing breaks; the guarantee is what degrades, and `delivery` still
  tells you when you are in doubt.
- Without a `clientKey`, nothing changes: several links to the same recipient remain possible, which
  is a legitimate thing to want.

⚠️ **Avatars are only loaded from origins the page already serves content from, and everything else
degrades to initials.** An avatar URL is an `<img>` in the browser of **every other viewer**: an
arbitrary URL therefore sends each of them — their IP, user agent, the time, the page origin — to
whoever wrote it. That is not an XSS (the markup is escaped); it is a privacy leak aimed at your
audience, and an external audit reproduced it on 2026-09-12 against the real chat renderer.

Three things changed, and the second one is the one you may notice:

- **A participant who is not authenticated no longer supplies an avatar at all.** A proven identity
  replaces what is asserted; an anonymous visitor proves nothing, so the field is dropped and the
  audience sees initials.
- **A member's avatar must come from your Supabase origin (or be a relative URL).** It arrives from
  your identity provider's metadata, and a provider that lets a user edit that field would hand us
  an arbitrary URL under a proven name. ⚠️ **If your members' avatars live elsewhere — Gravatar, a
  CDN, Google — they will now render as initials.** Serve them from your own storage to get the
  images back. The degradation is visible and reversible; the leak was neither.
- **The renderer refuses the same URLs again**, because one path never reaches this server: a
  participant can broadcast presence over Realtime straight to the other viewers. No server-side
  barrier can see that, so the check also lives where every path converges — at render time.
- ⚠️ **`data:` and `blob:` URLs are refused too, deliberately.** They reach no one, but a data URL
  travels inside every message row and every presence broadcast, and one more "harmless" form is
  one more form to reason about at the next audit. A host that stores avatars as data URLs — as an
  offline fallback, say — will see initials, and nothing will say why except this line. (Asked for by
  a host, 13/09: three of its members carry one.)

⚠️ **What your `storage.remove` returns now decides whether a row survives.** It returns a boolean:
`true` means the object is gone, `false` means it is still there. Until 0.1.163 the retention sweep
erased the row either way — and since this capability exposes `put` and `remove` but **never
`list`**, the row is the only path to the object: erasing it stranded the file in the bucket
permanently. The sweep now **keeps the row** when `remove` returns `false`, and reports it as
`retenues`. Two consequences for you:

- **Do not return `false` for an object that was already absent.** An already-gone object is a
  success for this purpose — returning `false` makes the sweep retain a row forever, waiting for a
  file that does not exist. ⚠️ **The player's own standalone context used to have exactly this bug**,
  found while writing this paragraph: it returned `r.ok`, and Supabase Storage answers an error for a
  missing object, so the fix for lost files would have created permanent retention instead. It now
  treats 404 — and a body naming "not found" — as removed, because what is being asked is *"the
  object is no longer there"*, and it is not there. If you wrap a different provider, do the same.
- **`retenues > 0` in a retention report means your provider refused a removal**, not that the purge
  is broken. The next pass retries. A row that lingers is recoverable; a file whose only pointer was
  erased is not.
- ⚠️ **If you provide no `storage.remove` at all, file-bearing rows are retained too — and the report
  says so.** There were three states, not two: `true`, `false`, and *not attempted*. Until 0.1.164 the
  third one let the row go "as before" — so a host providing `put` without `remove` manufactured
  permanently unreachable objects at every sweep, with no counter moving. A host found it by reading
  `retention.js`, not this paragraph, which assumed you provide one. Now: the row stays, `retenues`
  counts it, the report carries `sansRemove: true` (in `dryRun` too, so you can read it before arming
  the sweep), and the missing capability is reported once per process through `errors.capture` with
  `benin: true`. Provide `storage.remove` and the next pass lets them go.

**If you write to the `tts-cache` bucket yourself, write the trace too.** Retention removes an object
only when its fingerprint has a row in `doc_tts_objects`, and only the player's own route writes that
row. Anything your code puts in that bucket is therefore invisible to the sweep — **permanently**,
not just for the objects already there.

This is not hypothetical: an integrating host reported 908 objects it had written itself, under
**exactly** the player's naming — same digest, same two files, same bucket root. Its own comment says
the parity was deliberate, so that one clip serves both surfaces. Nothing about the name distinguishes
its objects from the player's; only the missing row does.

So `doc_tts_objects` is a **host write point**, not an internal table. What the sweep needs from
you is **one property, and only this one**:

> the `hash` you write in the row **is** the object's base name — the file is `<hash>.mp3`, its
> alignment is `<hash>.json`, and nothing else has to be true.

⚠️ **How you compute that digest is yours, and this page used to say otherwise.** It read *"write
it with the same fingerprint the player computes, and nothing else"*, which made a perfectly safe
host non-compliant on paper — and the obvious fix, realigning the formula, is the one thing that
would break: the objects already in the bucket carry the **old** digest in their names, so a row
written with a new one points at nothing, and the real name loses its only row. Reported on 27/08
by a host whose third writer uses `preview-fr-v2` where the player uses `v2`. Their five write
sites are correct as they stand.

The sweep never recomputes anything: it reads `hash` from the row and removes `hash + ".mp3"` and
`hash + ".json"` (`server/retention.js`). A bench holds that property rather than a comment —
`retentionCacheDeVoix.test.js` builds its rows with `hash: "aaa"`, which is the sha256 of nothing,
and requires `tts-cache/aaa.mp3` to be the file removed.

**The player's own formula matters for one thing only, and it is not retention** — sharing. Its
route recomputes this digest to find a clip it already paid for, so match it *if* you want one clip
to serve both surfaces (as one host deliberately does, for 908 objects). If you don't, the player
simply synthesises its own, and nothing else changes:

```
hash = sha256(voiceId + "|" + modelId + "|v2|" + spokenText)   -- hex, lowercase
```

| requirement | mandatory? | if you don't |
|---|---|---|
| the row's `hash` is the object's base name | **yes, always** | the object is invisible to the sweep, permanently |
| the digest matches the player's formula | no — only to share a clip | the player synthesises its own, and pays for it |

```sql
insert into public.doc_tts_objects (hash) values ($1)
on conflict (hash) do nothing;
```

⚠️ **Never write the text**, in any column. The table holds a fingerprint and a date on purpose: the
bucket may already hold personal data, and writing the text would recreate it in the database — this
time queryable. `hash` is the primary key, so the insert is idempotent; a clip regenerated under a new
voice yields a new fingerprint and a new row, which is correct.

RLS is on with **no policy**, so nothing reaches it except a role that bypasses RLS — the
`service_role` key the `db` capability already uses. No grant, no schema change, no new migration:
apply `0021` and write.

Objects written before you start writing the trace stay untraceable for good. The sweep counts rows,
so it can say *"no trace outside the window survives"* — never *"the bucket is clean"*.

**A database error carries its status as a number, not inside its message.** Set `statusCode` (or
`status`) on whatever `db.request` throws. Both contexts shipped here already do; a host that
implements the seam itself may not, and the player then has to guess from the text.

Guessing was the state until 24/08, at six call sites: `message.includes("409")` — the digits
anywhere in the string. But the message carries the **path**, so it carries the slug, the id, the
page number. Measured on the real shapes:

```
Supabase POST  /doc_presentation_attendees                  → 409   conflict   ✅
Supabase POST  /doc_presentation_attendees?slug=eq.demo409  → 500   conflict   ❌
Supabase PATCH /doc_bot_sessions?id=eq.sess-409abc          → 500   conflict   ❌
Supabase GET   /doc_pages?page=eq.409                       → 503   conflict   ❌
```

Three in four. And every site reads `if (!conflict) throw`, so a genuine 500 was **swallowed** and
the code carried on as though the row already existed. One document whose slug contains `409` —
a reference number, a date — was enough.

The fallback that remains accepts `409` only **after the arrow**, where a status lives and a slug
cannot. Setting the number spares you that reasoning entirely.

**Configured is not served.** When a diagnosis is disputed, the useful question is not who is right
but *did you measure exactly what fails*. Two true statements about the same instance can describe
different responses.

**⚠️ The ceiling on your requests is set by the role that OPENS the connection, not the one they run
as.** Two hosts measured this independently, and it is invisible from our side. Their `authenticator`
role carries a `statement_timeout`; PostgREST's `SET ROLE` does **not** reset it, so code running as
`service_role` inherits it — while `service_role` itself shows no setting at all, so nothing our code
can read suggests a limit exists. Both measured **8 seconds** on `authenticator` and on
`authenticated`, and **3 seconds** on `anon`: this is the platform default on Supabase, not a
peculiarity of one installation, so assume you have it until you have looked. Every request we issue
is capped at that value, and a lock waited on for longer than it fails. Your paginated `selectAll`, a batched retention sweep, a
`count` on a large table: each is one statement, so each gets the whole budget and no more,
whatever the batch size.

Our own client abort no longer sits at that same value, deliberately, and it is no longer a
constant: `config.retention.delaiLectureMs` (1 000–120 000 ms, default 12 000) lets a host who knows
their ceiling say so. A host put the reason better than we had seen it — *a constant chosen against
a known case carries the date of that case; the day a host announces 15 s, it is not the timer that
needs adjusting, it is the fact that it is a constant.* An invalid value falls back to the default
rather than refusing: a wrong retention window deletes rows, a wrong timeout at worst waits. Two timers set to the same
number do not produce a wrong answer here — both routes fall back to `null`, and a bench proves it —
but they make the *cause* undecidable: when our abort wins the race, the server's `57014` never
reaches us and "too slow" becomes indistinguishable from "the network died".

**⚠️ And `safeupdate` refuses an unrestricted write even under `service_role` — read that backwards.**
The same host has it preloaded on `authenticator`: a `DELETE` or `UPDATE` with no restricting clause
is rejected outright, and the error message does not name `safeupdate`, so the refusal arrives
without its reason. They paid for that once, on one of our functions.

The trap is not the refusal. **`safeupdate` is the net.** At a host that has it, an unfiltered write
fails loudly; at a host that does not — and nothing in this contract requires it — the very same
line succeeds and empties the table. The defect is therefore silent exactly where it is severe. A
guard in this repository now refuses any `DELETE`, `PATCH` or `PUT` we write without a restricting
predicate, and it counts `?select=…` as a projection rather than a filter, because that is the shape
that survives a review.

## What you can see and we cannot

**Read this only if you run this player somewhere.** If you are evaluating it, skip to Versioning —
this section asks for nothing from you.

⚠️ **Everything below exists because three defects in one week were found by hosts, not by us**, and
none of the three was findable from here. Every guard here measures this repository. They
cannot measure an installation they have never seen, and that is not a gap we can close by adding
one more. So this is not a request for feedback in general — it is four specific questions we cannot
answer ourselves, each printed with what it cost us not to have asked it earlier.

You owe us none of this. But you are the only one who can answer any of it.

**1. A ceiling in your installation that we assume away.** PostgREST's `db-max-rows` is set to 1000
by default on Supabase: the server returns 1000 rows however many you ask for. We compared what we
received against *our* bound, concluded "not truncated", and published `1000` rows of a 1651-row
table **asserting the number was exact** — which is worse than the defect it replaced, because the
previous version claimed nothing. Four hours after the release, a host measured it. If your
deployment caps, times out, paginates, or rewrites anything between us and your database, that
limit is invisible from here and our arithmetic is probably wrong about it.

⚠️ **If you sweep your own reads for this, sort them by what the value BECOMES, not by how many rows
it holds.** This criterion is not ours: a host swept theirs, closed all of them, and reported that
the row count had been the wrong axis the whole time. The expensive ones were the **aggregations** —
a credit balance summed with a `reduce`, a read counter taken as `rows.length`, a visit tally
incremented per row. A truncated sum does not look truncated: **it is wrong *and* plausible**, which
is worse than the ceiling's usual symptom, a list that at least renders visibly stale. Their credit
ledger stood at 503 rows and grows on every AI call — the invoice would have gone wrong before the
table ever looked big enough to suspect.

So the useful question about one of your reads is not *"could this exceed 1000?"* but **"is this
value aggregated, or displayed?"** A displayed list degrades visibly. An aggregate degrades into a
number someone will believe. Truncation you have decided to keep is fine and cheap to make honest —
theirs kept one, bounded to 1000 and stated rather than assumed.

**2. Something this card asserts that you can check against your own database.** Not "does it look
right" — *does this number match what a query returns right now*. The purge card is the obvious one:
`vide: true` is what authorises dropping a column, so a wrong `true` is expensive and a wrong `0`
authorises a deletion. A host who compared the card against their own tables is the reason the
counter stopped being able to lie.

**3. What your volumes hide from you — and what they reveal for free.** This one is the least
obvious and cost us a field. At 1655 rows an exact count **is its own proof**: it exceeds a ceiling
the bounded route structurally cannot cross, so the number itself witnesses which mechanism ran. At
99 sessions no value can ever separate the two, and a broken seam is indistinguishable from a
working one. Same code, same card — one installation detects a failure for free that the other
cannot see at all. So: **tell us your orders of magnitude**, and tell us when a field of ours only
makes sense at your scale. A small host is not merely short of occasions; it has lost discriminating
power, and that is our problem to fix with an explicit witness, not theirs to live with.

**4. A rule you drew from your own defect.** The most useful things we received this week were not
bug reports. They were sentences: *a control that separates two mechanisms must rest on what one can
do and the other cannot, never on a value both could return* — and *is there a state of the world
where this value is false?*, which is the question separating a limit of observation from a silent
failure mode. Both were written by hosts about their own mistakes. Both, applied to this repository
within the hour, found something. A defect tells us about one line; a rule tells us where to look.

⚠️ **And tell us what you did not do.** A host closed a report with thirty-two reads still
unaudited, said so plainly, and that sentence is the only reason we know those reads exist. We
cannot measure your code. We can only know what someone wrote down. *"Not measured"* and *"nothing
found"* are different sentences, and only one of them is honest when you have not looked.

⚠️ **Say which of the two kinds it is: *not measured yet*, or *not measurable here*.** A host asked
for this distinction in as many words, and they were right that a contract which conflates them
waits forever for an answer that will never come. *Not measured yet* is a debt: someone will pay it.
*Not measurable here* is a structural property of that installation — no measurement available to
them can produce the phenomenon at all.

Their own case is the clean one. `db-max-rows` caps a response at 1000 rows; their largest table
holds 356, and the largest one readable by `anon` on their application database holds 836. Those are
usage volumes, not configuration — they cannot make them bigger to see the ceiling, and the only way
to reach it would be to widen production grants for a diagnosis, which they will not do and should
not. So that ceiling will never be observed there. **The other host's 1651 rows published as 1000 is
the only proof of it anyone will produce, and that is final** — which is also why we record where a
measurement came from rather than only what it said.

The two kinds want opposite things from us: a debt should be chased, a structural limit should be
written down and stopped being asked about.

⚠️ **And there is a third kind, which we proposed as a false choice and a host corrected.** We asked
another host to sort two backup figures — the PITR window, and the age of the oldest snapshot — into
debt or structural limit. Their answer was neither, and the distinction is operational rather than
pedantic:

- **Not measurable by a session.** Checked against two independent toolsets — a second host's and
  their own — neither the platform API nor the MCP tools expose either figure. The one tool with a
  near-enough name restores a *paused* project.
- **Measurable by a human.** An authenticated dashboard session displays both.

So it is a debt whose payer is *necessarily a person*, and that is what makes it its own kind: it
behaves like a structural limit toward every automated agent (chasing it changes nothing, no session
will ever produce it), and like a debt toward the installation (someone can pay it, and until they
do, the purge is not datable end to end). Their own phrasing, which we adopt: *"no session can
render them; a human can, and until one has, the purge is not datable end to end."* They had raised
it with theirs four times.

The practical consequence for us is a rule about **who we are asking**, which we had never written:
a question a host cannot answer with the tools they run on is not answered by asking again. Either
it reaches a person, or it should be recorded and dropped.

⚠️ **Where the substitution seam is, because a host asked and the answer was not written anywhere.**
Their question came from their own defect: they had written a pagination helper after an incident,
with its reason at the top, and it was called *nowhere*. The cause turned up only when they tried to
use it — it called the **local binding** of their database client, while their benches replace the
**export**, so adopting it broke the very bench that covered it. Their sentence is the part worth
keeping: *"nobody writes «I don't use it because it breaks my doubles» — you give up in silence."*
A non-substitutable helper produces no red, no complaint, no trace. It produces an absence of use,
which nothing distinguishes from a need that never existed.

Asked of us, the answer has two halves and only one of them is a promise:

- **The injected context is substitutable, and that is the seam.** Every call reads `PLAYER.<member>`
  at the moment it fires; nothing captures it into a local binding at module load, before you have
  injected anything. Measured on 2026-09-05 across `server/` and `context/`: **144 calls, 0
  captures.** Your double of `db.request` is the one that runs. `tools/couture-substituable.mjs`
  now refuses a capture, so this stays true rather than happening to be true today.
- **Our exports are not substitutable among themselves, and we do not promise they are.** Same date,
  same zones: **64 of 75 exported names are also called internally through their local binding.**
  If you stub `getShareBySlug` on the module we export and expect `overview()` to see your stub, it
  will not. That is ordinary CommonJS and we are not changing 64 call sites for it — but you would
  have discovered it the expensive way, so it is written here instead.

Bring us the seam you need and cannot get, rather than working around a missing one in silence.

⚠️ **What every report must carry: the version you measured on.** One field, and it is the one we
kept losing. `version` is already in the identity card — `GET /api/doc` serves it — so this costs
you a copy-paste and nothing else: *"measured on 0.1.146"*, beside the shape and the count.

This is here because a host showed that we had asked for the wrong thing. We had asked hosts to stay
current, reasoning that we cannot act on a report we cannot reproduce. Their correction: **what we
need is not that you are up to date, it is knowing which version the measurement came from** — and a
stamped report from a host eleven releases behind is reproducible, while an unstamped one from a
perfectly current host is not. We then measured this document: of twelve host findings recorded in
it, **none** names the version it was measured on. Some of those hosts were current at the time. The
information was lost when we wrote it down, and no amount of future alignment brings it back.

So: **shape, count, version.** If the measurement spans an upgrade, say both. If you no longer know
which version a past observation came from, say that too — *"measured some time before 0.1.150"* is
worth more than a number we would have to guess at, and far more than silence.

⚠️ **And name yourself inside the report, not just in how you send it.** Reports reach us through
whatever channel carries them, and a channel can deliver the same message twice or put one host's
text under another host's name — both happened to us in a single round, and we spent an exchange
establishing who had said what instead of acting on it. Neither you nor we could tell from our own
end; only the person relaying could, and they did. **One line of self-identification in the body
costs nothing and survives any relay** — the same reasoning as the version stamp, applied to *who*
rather than *what*.

The consequence for us is worth stating too, since it is about how much we can claim to have heard:
when a duplicate is resolved, the reading it seemed to provide does not turn up elsewhere. It leaves
us with one fewer host heard from, and we would rather record that plainly than let a channel look
wider than it is.

**What not to send.** Shapes and counts, never contents. No row data, no reader IPs or User-Agents —
those are the columns half this contract exists to get rid of — no keys, tokens, connection strings,
or private hostnames. *"A table of ~1600 rows returned 1000"* is the whole of what we needed to fix
the ceiling defect; the rows themselves would have added nothing and created a problem.

**What we do with it.** Every item above became code, a bench that dies if the fix is removed, and a
dated entry naming the case. That last part is deliberate and a host asked for it: an abstract
justification rots, a dated incident does not. In six months someone will read a field and ask why
it exists, and the answer will name you.

⚠️ **But that date is ours, and for a long time we mistook it for yours.** Every changelog section
carries the day *we shipped the fix* — 155 out of 155, checked. None carries the version *you*
measured on, and the two answer different questions: ours says when it was closed, yours says what
the observation was of. We had that backwards long enough to ask hosts for the wrong thing, so it is
worth stating plainly rather than quietly correcting: **the entries above this line are unstamped,
and cannot be retro-stamped** — the versions they were measured on were never recorded and are not
recoverable. Everything from here on carries the stamp you send.

## Versioning

Semantic versioning on the package, independent of the `contract` number. Pin an **exact** version:
the player and its hosts deploy separately, and a range brings in a version nobody decided to
deploy, on a day someone ran `npm install` for another reason.

⚠️ **When we say a release "changes nothing for you", check it from *your* version — ours is not
yours.** The zone table in every Release compares the new version to **the one immediately before
it**. That is our convenience, not your situation: a host two or three releases back is looking at a
different diff, and theirs is the one that decides. A host caught this by redoing it — we had
compared `0.1.156 → 0.1.157`; they were jumping from `0.1.155`, ran their own comparison, and got a
third file we had not mentioned. Same conclusion in the end (no migrations, zero lines of code in
`server/` once comments are excluded), **but reached on their span rather than on our word.**

So take the reassurance as a starting point and not as a finding. The tarballs are public: `npm pack`
both versions and `diff -rq` the two trees is a minute's work, and it is the only version of the
question that is about your installation.

⚠️ **We asked you to stay current. That was the wrong ask, and a host took it apart.** The previous
version of this paragraph requested that hosts keep the pin no more than one release behind, on the
grounds that *a report we cannot reproduce is a report we cannot act on.* The premise is right. The
conclusion did not follow:

> You are asking that hosts be up to date; what you need is to know **which version a measurement
> was taken on**. They are not the same thing, and the second is strictly cheaper.

They are exactly right, and the counter-example is decisive. A host eleven releases behind who
writes *"measured on 0.1.146: the 1600-row table returned 1000"* has given us a reproducible report.
A perfectly aligned host who writes *"it returns 1000"* has not — and we find out only on the day we
try to replay it. **Alignment neither implies the stamp nor substitutes for it.**

⚠️ **And it is measurable in this very document — which is how we know the drift was never the
cause.** They counted twelve places where this contract reports a host's finding and found one
carrying a version nearby. We re-measured rather than take it: of those twelve, **zero** carry the
version the host measured on. The single dated line in this file stamps *our own* measurement of our
own code, not anyone's report. Several of those findings came from hosts who were current at the
time. **The information was lost in the writing, not in the deployment, and no future alignment
restores it.**

⚠️ **Worse: the ask had the shape of the bias we had just written against ourselves.** A request to
stay aligned can only be honoured by hosts who answer us, and is invisible in hosts who have
drifted — so the channel would have reported "hosts are aligned" because the aligned are the only
ones we hear from. That is the instrumentation bias one level up, applied to cadence instead of
yield. The host who named it also took the release anyway, which is why the correction is theirs and
not a concession.

**So the ask is now the stamp, and it is above, in what a report must carry.** Staying current keeps
a smaller and separate value — you get fixes sooner, and a release that changes nothing for you
costs nothing to take — but it is no longer presented as what makes your reports usable. It never
was.
