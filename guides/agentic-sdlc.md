# Guide — the `agentic-sdlc` blueprint

`agentic-sdlc` is a bundled blueprint: a **whole-SDLC system of record**
for an AI development team. It provisions **eleven schemas**: nine curated ones
split by content vs structure — `decision` (ADRs), `design`, `reference`,
`runbook`, and `postmortem` as **documents** (the markdown body is the artifact);
`control`, `convention`, `gotcha`, and `term` (glossary) as **records** (the typed
fields are the artifact) — linked into a **cross-surface knowledge graph** and
recalled by hybrid search + grounded `rag_ask`, plus a private **`memory`** tier
(§5) for the per-principal working memory an agent keeps for itself. This guide
takes you from bootstrap to a populated, queryable KB, and to wiring an agent to
use it day-to-day.

> Companion: [`prompts/agentic-sdlc-agent.md`](../prompts/agentic-sdlc-agent.md) —
> the drop-in agent orientation prompt (the recall-before-acting / capture-after
> loop). Apply this guide to stand the KB up; apply that prompt to make an agent
> use it.

## 1. What you get

- **11 schemas — 9 curated (content vs structure) + a private `memory` tier and its
  staging area.** The prose artifacts — `decision` (ADR), `design`, `reference`,
  `runbook`, `postmortem` — are **documents** (the markdown body is searched +
  answered over). The structured artifacts — `control`, `convention`, `gotcha`,
  `term` — are **records** (typed fields, exact-queryable). The tenth, **`memory`**
  (§5), is a per-principal private record type — an agent's own working memory,
  isolated by the `member` role. The eleventh, **`candidate`** (§5), holds memories
  an agent has *proposed* but not yet verified; it is **store-only**, so an
  unverified claim can never surface in search.
  Every item has a stable `externalId`, so re-ingesting never duplicates: an
  unchanged item is returned as-is, and re-ingesting **edited** source with
  `upsert: true` overwrites it in place — the KB is *rebuildable* and *syncable*.
- **A cross-surface knowledge graph** — typed `reference` edges where **records
  point at documents** (`control.verifiedBy` → the `runbook` that proves it;
  `convention.establishedBy` / `term.relatedDecision` → the `decision` behind them)
  and **documents point at documents** (`decision.supersedes`,
  `design.relatedDecision`, `runbook.bornFrom` → a `postmortem`). Provenance is
  navigable, not just searchable.
- **A least-privilege key** — `records:r/c/u`, `search:r`, `schemas:r`,
  `inference:r`, `documents:r/c/u`, `folders:r/c`. No hard delete: knowledge is
  superseded/retired via a reversible status flip (and `documents:u` re-ingests an
  edited body to keep the KB in sync with its source), so the audit trail stays intact.
- **An `editor` role for you, the human** — the key's data-plane scope plus hard
  delete (`records:d` / `documents:d` / `folders:d`), ready to bind to your user so you
  can browse and curate the KB in the app (see "Browse it as yourself" below). A human
  curator can permanently remove genuine strays; the agent key only archives.
- **Range/sort on every artifact's date**, a governance `control` that records its
  own evidence, a `convention` with distinct rule/why/howToApply fields, and a
  glossary `term` with a `unique` exact-lookup.

## 2. Quickstart — install, sign in, provision

Install the public CLI, sign in once (browser), and provision the context + the eleven
schemas + a scoped key (and wire your MCP client).

**Bash (macOS / Linux / Git Bash):**

```bash
npm i -g @vectros-ai/cli
vectros login                                          # one-time, browser sign-in
vectros bootstrap --tenant live --blueprint agentic-sdlc --no-seed --yes
vectros whoami                                         # confirm tenant + scoped key
```

**PowerShell (Windows):**

```powershell
npm i -g "@vectros-ai/cli"
vectros login                                          # one-time, browser sign-in
vectros bootstrap --tenant live --blueprint agentic-sdlc --no-seed --yes
vectros whoami
```

`bootstrap` provisions the context + schemas + a least-privilege `ssk_*`, stores it in
this machine's OS credential store (or an encrypted file where none is available),
and safe-merges an entry naming only that non-secret alias into your **Claude
Desktop** config; use `--client code` for **Claude Code**, or `--no-merge` to emit
the snippet without writing a file. Restart your MCP client to load it.

Use `--tenant test` instead to provision into the **test tenant** first (useful for a
dry-run before committing to your live tenant). There is no default.

### Browse it as yourself — grant your user access

`bootstrap` provisions the context and a scoped key for your **agent** (the MCP
server), but it does **not** join **you** — the signed-in human — to the new
context. So when you open the data-plane app the context switcher won't list it
yet: the app shows only contexts your user holds access in, and bootstrap grants
your user none by default. Do this once so you can browse and curate the KB
yourself. `bootstrap` already provisioned an **`editor`** role in the context
(read + write + hard delete — the agent key's data-plane scope plus `records:d` /
`documents:d` / `folders:d`, so a human curator can permanently remove strays where the
agent only archives); bind it to your user two ways:

- **In the admin app (easiest):** go to **Access → Contexts → `agentic-sdlc` →
  Profiles → Create profile**, pick **yourself** (users list by email), choose the
  **`editor`** role, and save.
- **From the CLI:** `--principal me` resolves to your own user, so no id lookup is
  needed:

  ```bash
  vectros access grant --principal me --context agentic-sdlc --tenant live --role editor
  ```

  (Prefer an explicit id? `vectros identity list --type user` lists every tenant
  user's id + email; your principal is `usr_` + the id next to your email.) Reopen
  the data-plane app and `agentic-sdlc` now appears in the switcher with your data.

### Seeds

This blueprint ships **without bundled seeds** — it provisions the eleven schemas +
the scoped key, and you fill it from your own corpus (next section). So the context
starts clean; there's no synthetic data to remove. (If you fork a blueprint that
*does* ship seeds and want a clean production context, `vectros bootstrap
--no-seed` provisions the schemas + key and skips the seed step.)

## 3. Ingest your corpus

There are two ingest paths, by surface — both driven by the **ingest agent**
(point it at your source files with the
[orientation prompt](../prompts/agentic-sdlc-agent.md); an LLM maps your
semi-structured docs to the right type far better than a brittle parser, and it's
idempotent by `externalId`).

### Documents — the prose artifacts (ADRs, designs, references, runbooks, post-mortems)

These keep their markdown **body as-is**; the agent fills the typed metadata and
ingests via `document_ingest` against the matching schema:

```text
document_ingest:
  title:    <the document's title — intrinsic; documents don't repeat it as metadata>
  text:     <the raw markdown file — the body is the artifact>
  schemaId: <the bound `decision` (or design/reference/runbook/postmortem) schema id>
  externalId: <a stable slug — a later sync finds the document by it>
  payload:  { summary, status: "accepted", area: "search",
              tags: ["..."], date: "YYYY-MM-DD" }   # metadata only; + refs, e.g. supersedes
```

Scope later searches to one type with `contentTypes: ["documents"], typeName:
"decision"` — `typeName` narrows documents and records alike (equivalently
`filters: { recordType: "decision" }`), plus more `filters` for `area`/`tags`.

### Records — the structured artifacts (controls, conventions, gotchas, terms)

These are typed fields, not prose — the agent extracts the fields and calls
`record_create` per item (e.g. a `convention`'s distinct rule/why/howToApply, a
`control`'s evidence + `verifiedBy` runbook, a `term`'s unique key + definition).

A one-shot backfill is that agent looped over your `docs/`/ADRs/memory; an ongoing
sync re-runs it on change, re-ingesting edited source with `upsert: true` (on
`document_ingest`, and on `record_batch_write` for records) so the same `externalId`s
overwrite in place (a plain re-create returns the existing item unchanged, so use
`upsert` to propagate edits). Cross-surface edges (a record's
reference to a document) resolve by the target's `externalId`, so ingest the
referenced documents before the records that point at them.

### Throttle the backfill — it's rate-limited

A bulk backfill is exactly the workload that trips the API's **per-minute rate
limit**. Two things to know:

- The limit is **per tenant**, counts **writes + searches** (read-only `GET`s are
  exempt), and is **shared across all of a tenant's keys** — so don't try to go
  faster by running parallel ingests under different keys; they share one bucket.
- The **free tier allows 200 writes and searches per minute**; higher plans allow more.
  Check your plan's exact limit in the API rate-limits documentation.

So pace the ingest: keep writes **well under your plan's per-minute limit** — for
the free tier, roughly one record every couple of seconds is safe (a plain `sleep`
between `record_create` calls is enough); go faster on higher tiers. On an HTTP
**429**, **honor the `Retry-After` header** (seconds until the window resets; the
response also carries `X-RateLimit-*`); if it's absent, back off exponentially with
jitter, then resume. Because ingest is idempotent by `externalId`, a backfill that
pauses or restarts simply converges — it never double-writes.

## 4. Query it

Reach for the most precise tool first: `record_query` for anything *enumerable*
(exact, cheap, compact), then `hybrid_search` to recall by meaning when you don't
know the exact filter — and reason over the returned passages yourself. `rag_ask`
layers a grounded, cited *answer* over document bodies on top, but it consumes
inference balance and may be unavailable on the free tier, so don't make recall
*depend* on it. Scope by type per tool: `hybrid_search` uses `typeName` (which
narrows documents and records alike), `record_query` uses its `type` argument.

Two `hybrid_search` gotchas worth knowing up front: hits carry the matched
text, and the surrounding passage only with `includeContext: true` — start `limit:3` + `uniqueDocuments:true` and
escalate only if needed; and the default `mode:HYBRID` uses `textMode:PHRASE`, so
ask in **natural language, not keywords** — a full-sentence question rides the
semantic leg, and a `textScore` of `0` on the keyword leg is **expected and fine**
(not a failure to fix). Don't shrink to keywords; add `textMode:"OR"` only when you
also want an exact term/id hit.

| You want… | Call |
|---|---|
| "Why did we decide X?" (grounded, cited) | `rag_ask "why did we choose X?"` (answers over document bodies) |
| "Which critical controls are active, and how is each proven?" | `record_query type:"control", field:"criticality", value:"critical"` → keep the `status:"active"` ones → follow `verifiedBy` to the runbook |
| "What's the active rule for area X?" | `record_query type:"convention", field:"area", value:"<area>"` → keep the `status:"active"` ones |
| "Have we hit this failure before?" | `hybrid_search "<symptom>" contentTypes:["documents"], typeName:"postmortem"`; plus `record_query type:"gotcha", field:"area", value:"deploy"` |
| "Define X" | `record_query type:"term", field:"term", value:"X"` (unique lookup) |
| "Latest decisions / search the designs" | `hybrid_search "<topic>" contentTypes:["documents"], typeName:"decision"` (or `"design"`, plus `filters:{ area:"<area>" }`) |
| "What supersedes a given decision?" | document lookup on `decision` by `supersedes:"<externalId>"` |

> **A lookup is an index the schema declares, so what you can ask is fixed at declare
> time — not chosen per call.** `record_query`'s `field` names one declared lookup, plus one
> mode: `value` (exact), `from`+`to` (range), or `prefix`. Ask `list_schemas` with
> `recordType` which lookups a type actually has rather than assuming.
>
> Most lookups here name a **single** field, so a multi-field question over those types is
> answered by looking up the most selective field and narrowing the (small) result set in
> your own code. That is what the second and third rows above do.
>
> One type declares a **combined** lookup: `candidate` over `sessionId` **and**
> `disposition` together, for "what is still unsettled in this conversation" — see §5. Query
> a combined lookup by naming its fields comma-joined, with one value per field in the
> declared order:
>
> ```text
> record_query  type:candidate  field:"sessionId,disposition"  values:["<sid>", "pending"]
> ```
>
> Two things about combined lookups that are easy to get wrong. **You cannot assemble one
> from two independent lookups** — passing a comma-joined `field` only works against a lookup
> the schema itself declared that way, so `candidate`'s separate `disposition` and `sessionId`
> lookups do not combine on demand. And **you may pass fewer values than the lookup declares**,
> matching a leading run of its fields — but the fields you leave out then take part in the
> ordering, so results come back grouped by them rather than as one sequence: for each left-out
> field, records with no value for it first, then one group per value (compared as text,
> so `10` before `9`), and the lookup's sort order inside the innermost group (`order=desc`
> reverses the whole result, groups included). Pass every
> value when you need a single ordered run.
>
> Either way a lookup is an exact index, not a query language: when you want ad-hoc
> multi-field filtering over a searchable type, `hybrid_search`'s `filters` is the tool.

## 5. Agent memory — the shared KB plus private memory

The curated types above are the team's **crystallized** knowledge. The `memory`
type is the **working** layer around it, in two ownership tiers — governed by
the platform, never by an app-enforced field:

| Tier | Who reads it | Who writes it | Write it with |
|---|---|---|---|
| **Curated KB** (the types above) | every member (read + semantic recall) | the service key / `editor` | normal ingest |
| **Private memory** | its owner (+ context admins, see the caveat below) | its owner | `record_create memory …` |
| **Candidates** (proposed, unverified) | its owner — read-only (+ context admins) | the bootstrap service key (`ssk_*`) — the runtime that verifies them | the runtime's own `record_create` / `record_update`; **not a member call** |

### Candidates — the staging area in front of `memory`

An agent that distills its own working sessions produces claims faster than it can
check them, and an unchecked claim is worse than none: it is a plausible sentence
that will later be recalled as fact. So a proposal is written as a **`candidate`**,
an agent verifies it, and only then does it become a `memory`.

Two properties make that safe, and both are enforced by the platform rather than by
application code:

- **`candidate` is store-only (`indexMode: NONE`).** It is never indexed, so no
  search and no grounded answer can return an unverified claim under any query. You
  reach candidates by id and by their lookups — which is all a review queue needs.
- **A member reads candidates but never writes them.** A candidate's verdict is the
  *output* of a verification step, so it is written by the runtime that performed
  the check. Editing the verdict by hand would record a conclusion nothing verified.
  Concretely: the credential that creates and settles candidates is the **bootstrap
  service key** (`ssk_*`), which holds untyped `records:c`/`records:u`. A `member`
  key holds `records:r:candidate` and nothing more, so `record_create candidate …`
  from a member credential is denied by design. If the Claude Code memory hooks are
  your verifying runtime, add the `hooks` role:
  `vectros join agentic-sdlc --tenant live --role member --role hooks`. It lets the
  hooks propose and settle that person's own candidates.

Its fields mirror `memory`'s wherever the two overlap (`title`, `body`, `kind`,
`area`, `tags`, `sourceRef`), so promoting a verified candidate is a copy rather
than a translation — nothing the proposer filled in has to be re-derived at the
moment someone is deciding whether the claim is true. The one field with no
counterpart among the mirrored fields is `dest` (`memory` or `doc`): the
proposer's suggestion about which tier the claim belongs in, a question that stops
existing once it is answered. The workflow fields — `sessionId`, `proposedAt`,
`disposition`, `ref`, `resolved`, `origin`, `reopenedWhy`, `revises` — are
candidate-only as well: they describe the REVIEW rather than the claim.

Settling one is a plain field update — `disposition` moves from `pending` to
`stored`, `documented`, or `ignored` — so it is reversible, and a correction is
recorded as a separate candidate linked by `revises` / `supersededBy`.

Three ways to read the queue, matching the three questions actually asked:

```text
record_query  type:candidate  field:"sessionId,disposition"  values:["<sid>","pending"]
record_query  type:candidate  field:disposition              value:pending
record_query  type:candidate  field:proposedAt               from:<iso> to:<iso>
```

The first is the combined lookup — what an agent is shown as it works, and the
reason this type declares one: unsettled *in this conversation*, which neither
single-field lookup answers on its own. The second is the queue-wide view across
every conversation; the third works it by age. `sessionId` alone still has its own
lookup, for "everything this conversation proposed, settled included", because that
one wants a single oldest-first run rather than results grouped by `disposition`.

One thing a combined lookup cannot do, whatever its fields: match the **absence** of
a value. Every leg matches an exact value that is present, so "unsettled and not yet
superseded" is the combined lookup plus a check on `supersededBy` in your own code —
not a third leg.

Enroll a person (or their agent) in one step:

```bash
vectros join agentic-sdlc --tenant live --role member
```

`join` grants the `member` role, issues a key, and stores it in the local
keyring (`vectros switch` flips between identities). A member reads and
semantically recalls the whole curated KB, and gets a **private** memory store
that only they can see: with no shared scope on their key, every `memory` record
they write is owned by them alone.

> **Keep private data in `memory` (a record), not a document.** The per-principal
> fence is on the `memory` *record* type; the member role's read of the curated
> **documents** is context-wide (unscoped). This blueprint never creates private
> documents, so there is nothing to leak today — but if you extend it, don't put
> private content in a `scopes:[]` document: a member's unscoped `documents:r`
> would read it. Private working data belongs in `memory`.

**What goes in memory.** Private memory is your agent's working layer: episodic
session scratch, low-confidence observations being staged, personal notes across
sessions. A memory *matures by promotion* — when a private note proves durable,
crystallize it into a `convention`/`gotcha`/`decision` (a curated type the whole
team reads). One rule keeps memory accurate: **your issue tracker owns work-item
status; memory owns the context around it** — don't let memory become a shadow
task board.

**Structure axes** on every memory: `kind` (`user`/`feedback`/`project`/
`reference`/`observation`), `area` (the same vocabulary as the curated types),
`agent` (the *role* that wrote it — `pm`, `builder`, `reviewer` — not an
instance id), and `threadId` (your runtime's conversation/session id, for
episodic slices). Isolation lives at the *principal* boundary; sessions and
roles of the same person are distinguished by these fields, not by credentials.

**How the role composes — worth understanding.** Within one clause every
`dataScope` dimension must match (**AND**); a role's clauses combine as a
**union** (any clause grants). The `member` role is two clauses: the curated KB
(type-scoped away from `memory`, so its semantic recall admits only curated
content — never anyone's private memory) and private memory (`${{ self.userId }}`
— your own only). Check any binding before relying on it:

```bash
vectros access explain --principal me --context agentic-sdlc
```

which prints the clauses plus a concrete who-can-see-what matrix.

**One caveat to state plainly:** two context-level principals can see members'
private memory — the **`editor`** role (deliberately unscoped, like any system
administrator) and the **service key** (its access profile is context-wide so
the ingest agent can curate everything). "Private" means *private from other
members*, not from the context's administrators — the same trust model as your
email or file-share admins. Scope either down in your fork if that tradeoff
isn't right for your deployment.

## 6. Customize

This is a starting point — fork it for your org:

- **`area` vocabulary** — swap in your subsystems.
- **Add/remove schemas** — keep what fits; the format is the same as the bundled
  source (`src/blueprints/agentic-sdlc.ts`).
- **Enum vocabularies** — adjust `status`/`severity`/`category` to your lifecycle.
- **Surface (document vs record)** — content-heavy types belong on the document
  surface (`allowedSurfaces: ['document']`), structure-heavy types are records. Add
  a separate type when the *shape* differs, when a distinct first-class type
  strengthens *references*, or when it's a distinct thing humans **browse** — not
  for a near-identical clone (use a filterable field for sub-kinds, as `reference`
  does with `category`).
- **Lookups are migration-locked** — the equality-vs-range choice and the 7 fast
  equality slots per schema are fixed once a schema is live; choose deliberately
  (see the package README § "Schema-level settings", under "The format, element by element").
- **Sensitive fields** — SDLC knowledge generally isn't PHI, so this blueprint
  marks nothing sensitive; if a field needs redaction (e.g. an internal endpoint in
  a post-mortem), mark it `sensitive` (see the `clinical-intake` blueprint).

## 7. Bridging your issue tracker — don't mirror it

Your issue tracker (GitLab, Jira, Linear) and this knowledge base are **two planes
with different jobs** — keep them separate:

- **Tracker = live status** (open/closed, assignee, the board). Volatile; it stays
  the source of truth for *what's in flight*.
- **Knowledge base = durable recall** (why/how/lessons). Stable; the source of truth
  for *what we know*.

Mirroring issues into the KB creates a stale shadow copy and buries your decisions
under issue churn. Instead, **promote by reference**:

1. **When you close out work that carries durable knowledge**, distill it into the
   right type — a settled call → `decision`, a trap → `gotcha`, an outage + lesson →
   `postmortem`, a new rule → `convention`/`control`, a procedure → `runbook`.
2. **Tag it `issue:<id>`** — e.g. `tags: ["auth", "issue:147"]` (`jira:ENG-12` /
   `linear:OPS-9` work the same way). This is the link back to the live item.
3. **Note the `externalId` back in the tracker** ("captured as `adr-token-rotation`")
   — the return link.

Then recall an issue's knowledge with `filters:{ tags:"issue:147" }`, and jump to its
live status via the tag. **Be selective** — most issues (a dependency bump, a
flaky-test fix) promote *nothing*; only the durable why/how/lesson belongs here. That
selectivity is what keeps recall high-signal instead of drowning your decisions in
tracker chatter. The KB never stores status (no open/closed/assignee): status lives
in the tracker, knowledge lives here, and the tag + back-ref are the seam. (No schema
change — every type already has `tags`.)

## 8. Keep it healthy

- **Record the why** — rationale is the most-recalled field; a statement without it
  is a log entry, not knowledge.
- **Supersede, don't delete** — flip `status` so the evolution trail survives.
- **Re-ingest is keyed on `externalId`** — a backfill never double-writes (an
  unchanged item returns as-is), re-ingesting edited source with `upsert: true` (for
  records through `record_batch_write`) keeps the KB in sync, and the KB can be rebuilt from source at any time.

### Keep it in sync with your source — the self-describing marker

If your knowledge lives in a repo (docs, decision records, runbooks) and the KB mirrors
it, the two drift the moment someone edits a file. A durable pattern keeps them together
without a fragile side-index.

**Stamp each mirrored file with its KB id, in the file itself** — a one-line HTML comment
at the top:

```markdown
<!-- vectros-kb-id: ref-data-model -->
# Data model reference
```

- **It's invisible.** An HTML comment renders to nothing in Markdown — on your docs site
  and in the repository view alike — so it never shows on the page, even for files that
  are also documentation-site source.
- **The id travels with the file.** Move or rename the file and the binding is unchanged;
  because references resolve by `externalId`, your cross-links never break.
- **No side ledger to maintain.** The file is self-describing — there is no separate
  path-to-id map to keep in lockstep with every add, move, and rename.

**Sync is then a one-liner:** on change, re-ingest the file under the id in its marker with
`upsert: true` — the body re-indexes while the id, typed fields, and edges stay put. A
merge hook that re-ingests every changed marked file keeps the KB fresh automatically.

**The marker is also your membership signal:** a file belongs in the KB exactly when it
carries a marker, so "add this to the KB" is a one-line edit and unmarked files are simply
never mirrored — the KB stays a curated subset, not a copy of the whole repo.

### The same, for records extracted from a file

Records are *distilled* from a source — a glossary becomes many `term` records, a
conventions doc becomes many `convention` records — so one file maps to many records, and
there's no single line to stamp with one id. Two small conventions keep them in sync
anyway:

**1. Each record carries a `sourceRef`** — the identifier of the file it was distilled from.
So "which records came from this file?" is one query:

```text
record_query  type:term  field:sourceRef  value:<ref>
```

**2. The source file declares itself** with a companion marker that names the record
type(s) it feeds and pins that `ref`:

```markdown
<!-- vectros-kb-records: term ref=glossary.md -->
# Glossary
```

Sync is then symmetric with documents: on a change to a marked source file, read its
marker, query its existing records by `sourceRef`, re-distill, and write each with
`record_batch_write` and `upsert: true`, by its stable `externalId` — refreshing changed ones, adding new headings, superseding any that
disappeared. Because the `ref` is pinned in the marker (not read from the path), moving the
file never breaks the link.

**Two markers, one model:** `vectros-kb-id` marks a file that *is* a KB document;
`vectros-kb-records` marks a file that *feeds* KB records. A file can carry either. With
both, nothing about your KB lives in a separate index — every synced file says what it is,
right in the file.

### Promote durable knowledge into your repo, then the KB

If your agent keeps a private memory or working-notes file, treat it as a **staging area**,
not a second home for knowledge. When a note matures into something durable and shareable,
**promote it one-way** into the right repo doc (a conventions file, a troubleshooting
reference, a post-mortem) — the broadest type that fits — then let the marker + `sourceRef`
sync above carry it into the KB. Once the repo doc is committed and the ingest is confirmed,
collapse the memory note to a one-line pointer at the repo path (and only then — working
notes usually aren't version-controlled). The result: one golden copy per lesson (the repo),
one queryable projection (the KB), and a breadcrumb in memory — never the same prose in three
places.
