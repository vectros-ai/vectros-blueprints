# @vectros-ai/blueprints

[![npm](https://img.shields.io/npm/v/@vectros-ai/blueprints)](https://www.npmjs.com/package/@vectros-ai/blueprints)
[![license](https://img.shields.io/npm/l/@vectros-ai/blueprints)](https://www.apache.org/licenses/LICENSE-2.0)

The Vectros **blueprint** format + the curated bundled library.

A **blueprint** is a versioned, reviewed bundle for one use case: a schema
set + a **least-privilege** AccessProfile + a service principal + optional
seed data, all with stable identifiers so applying it twice converges
instead of duplicating. [`@vectros-ai/cli`](https://www.npmjs.com/package/@vectros-ai/cli)
`bootstrap` applies them to provision a ready-to-use data model + a narrow
`ssk_*`.

This package is **data + types + structural validation only**. It contains
**no enforcement**: the security boundary — the scope gate that bounds a
blueprint's requested scopes to data-plane-only — lives in the CLI binary
(the trust boundary), because blueprints are untrusted
input.

**Where to read what.** This README is the format reference: every element a
blueprint can declare and the rules this package checks. The authoring loop
(`init`, `validate`, `plan`, `bootstrap`, `blueprint apply`) and an annotated
example are in
[`@vectros-ai/cli`'s AUTHORING.md](https://www.npmjs.com/package/@vectros-ai/cli);
the docs site's [Blueprints guide](https://docs.vectros.ai) explains what a
blueprint is for and walks through one.

## What a blueprint contains

A blueprint is one YAML or JSON document. Its top-level elements:

| Element | Required | What it declares |
|---|---|---|
| `name`, `version`, `description` | yes | The blueprint's stable id (also its idempotency key), its version and a one-line description. |
| `contextId` | yes | The app context everything is provisioned into. `contextName` and `companyName` are optional display names. |
| `schemas` | no | The data model: one entry per record, document, user or entity type, with its fields, lookups and settings. See [`schemas`](#schemas). |
| `accessProfile` | yes | The least-privilege scope of the key `bootstrap` mints for the blueprint. See [Access](#access-accessprofile-roles-and-related-elements). |
| `servicePrincipal` | yes | The service principal that key is bound to (`externalId`, `displayName`). |
| `seed` | no | Sample records and documents to create. See [`seed`](#seed). |
| `roles`, `fragments`, `roleAssumable` | no | Named, reusable scope rules for your users, and what a role holder may assume. |
| `scripts`, `triggers` | no | Stored script source, and rules that run a script when a record is written or on a schedule. |
| `agents` | no | Stored agents: a model, a system prompt, tools, limits and a budget per name. Needs `formatVersion: 2`. |
| `issuers`, `identityProjectionClaims` | no | Trusted identity providers for token exchange, and which of their claims become access-profile values. |
| `connectors` | no | The app context's hosted MCP connector (at most one): what an MCP client such as Claude can reach, and the identity provider its members sign in with. See [`connectors`](#connectors). |
| `namespaces`, `identities` | no | Entity namespaces to register, and named principals other elements can reference. |
| `inputs` | no | Values supplied at install time and used as `${{ inputs.<name> }}`. See [Inputs](#inputs). |
| `include`, `stacks` | no | Part files for a blueprint split across files, and named groups of them applied one at a time (see `composeBlueprint` under [Exports](#exports)). |
| `formatVersion` | no | The format the file is written in; absent means 1. |

A minimal blueprint declares the four required identifiers, one schema, an
access profile and a service principal:

```yaml
name: my-app
version: 1.0.0
description: A minimal example app.
contextId: my-app

schemas:
  - typeName: note
    displayName: Note
    indexMode: HYBRID
    fields:
      - { fieldId: title, fieldType: string, required: true, searchable: true }
      - { fieldId: body, fieldType: string, searchable: true }

accessProfile:
  allowedActions: [records:r, records:c, records:u, search:r, schemas:r]

servicePrincipal:
  externalId: my-app
  displayName: My App
```

## Using the package

```ts
import {
  BUNDLED_BLUEPRINTS,
  getBlueprint,
  parseBlueprintJson,
  type Blueprint,
} from '@vectros-ai/blueprints';

const tm = getBlueprint('task-management');    // a bundled Blueprint, or undefined for an unknown name
const mine = parseBlueprintJson(jsonText);     // parse + validate untrusted JSON (throws on bad shape)
```

## Exports

- `Blueprint` + field/schema/seed types — the format.
- `parseBlueprint(input)` / `parseBlueprintJson(json)` — structural (zod)
  validation of an already-parsed object / a JSON string; throws `BlueprintValidationError` on a malformed shape.
- `BLUEPRINT_FORMAT_VERSION` / `assertSupportedFormatVersion(input)` — the newest blueprint `formatVersion` this
  package reads (`2`), and the check that refuses a newer one with an upgrade message; `parseBlueprint` runs it first.
- `resolveBlueprintInputs(raw, supplied?)` / `InputsDeclSchema` / `BlueprintInputError` / `deriveSuffix(contextId)` —
  install-time `inputs:` substitution (see [Inputs](#inputs)). It returns the document with the `inputs:` block removed,
  ready for `parseBlueprint`, and throws `BlueprintInputError` (with structured `issues`) on a declaration, value or
  reference problem.
- `composeBlueprint(root, parts, stackFiles?)` / `readIncludeDirective(root)` / `mergeStacks(stacks, names)` /
  `BlueprintCompositionError` / `BLUEPRINT_PART_KEYS` / `BLUEPRINT_ROOT_ONLY_KEYS` / `ROOT_STACK` / `parseIssuePath(path)` —
  composing one blueprint from a root document and the part documents its `include:` lists, for a blueprint split across
  files. Pure: the caller reads the files and supplies a line locator per file. Lists concatenate and maps combine with no
  overrides (a name declared in two files is refused with both locations), a part may declare only `BLUEPRINT_PART_KEYS`,
  and the result's `locate(path)`/`declaredAt(message)` give the `file:line` an issue comes from. With `stacks:`, the result
  also says what each stack declares. Run `resolveBlueprintInputs` and `parseBlueprint` on the composed document as on a
  single file; `parseBlueprint` itself still refuses `include` and `stacks`.
- `resolveBlueprintIdentities(...)` / `collectIdentityReferences(value)` / `BlueprintIdentityError` — resolve the
  `${{ identities.<name> }}` references of a blueprint's `identities:` block to concrete principal ids.
- `contextNameOf(blueprint)` — the app-context display name; `MCP — <name>` when `contextName` is
  omitted.
- `companyNameOf(blueprint)` — the deploying organization's display name, or `undefined` when
  omitted. Unlike `contextName` (the author's fixed name for the app), `companyName` varies per
  install (typically from an `${{ inputs.x }}` value) and brands platform-sent correspondence such
  as invite emails, alongside `contextName`.
- `CONNECTOR_TOOL_NAMES` / `CONNECTOR_READ_ONLY_TOOL_NAMES` / `CONNECTOR_CUSTOM_TOOL_PREFIX` / `connectorNeedsRootKey(c)` —
  the Vectros MCP tools a connector can expose, the ones that only read data, the prefix reserved for custom tools, and
  whether a connector's `posture` and `toolAllowlist` expose a tool that writes data (which only a root API key may set).
- `isRestrictedToDomainName(value)` — whether a string is a valid issuer `restrictedToDomain` (a
  lowercase ASCII DNS name), for a tool that takes the value from elsewhere, such as a command-line
  flag.
- `BUNDLED_BLUEPRINTS` / `BLUEPRINT_NAMES` / `getBlueprint(name)` — the
  curated library: `task-management` (the minimal authoring exemplar),
  `agentic-sdlc` (a whole-SDLC system of
  record for an AI dev team: eleven schemas — nine curated (split by content vs
  structure) — ADRs, designs, references, runbooks, and post-mortems as
  **documents**; controls, conventions, gotchas, and a glossary as **records** —
  linked into a **cross-surface** knowledge graph, with hybrid search + grounded
  `rag_ask`, plus a private `memory` tier for per-principal working memory and a
  store-only `candidate` schema that holds proposed memories until they are verified
  (it is never indexed, so no search or grounded answer can return one); see
  [`guides/agentic-sdlc.md`](guides/agentic-sdlc.md) and the drop-in agent prompt
  [`prompts/agentic-sdlc-agent.md`](prompts/agentic-sdlc-agent.md)),
  `second-brain`, and `clinical-intake` (the PHI/sensitive-field exemplar).

## The format, element by element

### `schemas`

Each `schemas` entry declares one type: `typeName` (immutable once applied), `displayName`, `indexMode`
(`HYBRID`, `SEMANTIC`, `TEXT` or `NONE`; a record schema with none is never indexed, a document schema with
none is refused), `allowedSurfaces` (`record` by default) and its `fields`.

#### Fields

`fields[]` describes the record's payload. `externalId` is the record's built-in identifier,
and `userId` and `scopes` are its ownership keys; the platform rejects these three, and `partnerUserId`, as payload
keys on a record or document, so never declare one as a field. `vectros blueprint validate` and `plan`
refuse a field with one of these names on a schema for records or documents.

Names that start with `vectros`, in any letter case, are kept for platform fields
(`RESERVED_FIELD_NAME_PREFIX`, `hasReservedPlatformPrefix`). `parseBlueprint` still loads a
blueprint that declares one, so an older type can be read and torn down; `vectros blueprint
validate` reports it, and the platform refuses such a name when a schema adds it.

A schema's `fields[]` carry, beyond the basics (`fieldId`, `fieldType`,
`required`, `searchable`, `filterable`, `enumValues`, `description`):

- **`validation`** — server-enforced rules: `minLength` / `maxLength` / `min` / `max` / `pattern` /
  `email` / `url` / `phone` / `step` / `multipleOf` / `minItems` / `maxItems` /
  `required`. Strict — an unknown rule key is an authoring error.
- **`renderHints`** — `label` / `widget` (`text|textarea|select|date|checkbox`) /
  `order` / `section` / `helpText` / `displayField` (mark the record's headline
  column — mark at most one per schema; the platform does not enforce one, and the reference UI uses the first by `order`). Authored per-field; the CLI loader pivots
  them into the schema-level keyed map the platform expects.
- **`sensitive`** (boolean, default false) — marks a field as PHI/PII. The
  platform redacts it from logs/audit/errors **at write time** (destroyed before
  the audit snapshot — not reversible masking), blind-indexes it for lookups,
  **excludes it from the search index**, and masks it in responses unless the token
  carries the `s` reveal scope for the record type. The bundled `clinical-intake`
  blueprint is the exemplar. (A field that is both `sensitive` and `searchable` is
  refused: the platform answers `400` at schema creation, and `validate`/`plan` do not
  catch it, so never declare the pair.)

#### Schema-level settings

A schema additionally accepts:

- **`expectedScopeDims`** — advisory: the ownership dimensions (bare namespace names, or `userId`)
  every role's `dataScope` clause should cover for this type. The CLI lint warns when a clause
  grants `r`/`u`/`d` on the type but its `dataScope` names only some of them, since reads, unlike
  creates, never require full-dimension coverage (deliberate platform behavior). No runtime
  effect.
- **`lookupFields`** — each entry is a bare field name (`"status"`), an object
  `{ fieldName, unique?, rangeEnabled?, sortBy?, allowOverflow? }` (one field),
  or an object `{ fieldNames, sortBy?, allowOverflow? }` (a **composite**: 2-3
  fields matched together at once — see below). The index shape is
  **migration-locked** — from the lookup's first save, whether or not the type has
  records, you cannot change it, even by removing and re-adding the field(s) — so
  choose deliberately:
  - `unique` enforces a uniqueness constraint. Single-field lookups only.
  - **equality (default) vs. `rangeEnabled`** — equality for ids/foreign keys/
    status enums/categories; `rangeEnabled` (ordered `from`/`to`, plus `prefix`
    on a `string` field, billed at the range rate) for values you query as an order (**dates, sequences,
    scores, versions**). Order follows the declared `fieldType`: `number` fields order
    numerically, `date` and `instant` fields chronologically, while strings are compared after
    URL encoding, so letters, digits and `. - * _` sort in plain byte order (`1.10` before
    `1.9`), a space sorts as `+`, and any other character (punctuation, accented and other
    non-ASCII text) sorts before them, and an ordinal enum (`low…urgent`) sorts
    alphabetically — leave those as equality. Single-field lookups only — a composite is an exact-match
    index over its fields; declare the range lookup separately.
  - **7-slot budget** — each schema has 7 fast equality slots, taken by its equality
    and composite lookups in declaration order and never freed when a lookup is
    removed (range lookups use an index entry, not a slot; ownership ids + `externalId` ride
    their own); a new equality or composite lookup past the 7 needs `allowOverflow`
    (a higher-cost secondary index).
  - `sortBy` sets the equality-lookup listing order (`createdAt` default,
    `lastUpdated`, or a declared field), and is also what `sortFrom`/`sortTo`
    narrow against. The sorted field may be optional: records carrying no value
    for it are listed ahead of those that do, and are never inside a bounded
    window. Both `sortBy` and the sorted field's **type** are migration-locked,
    and an `array`/`object` field cannot be a `sortBy` target. Valid on a
    composite too: queried with fewer values than it declares, a composite returns
    groups (see below), and `sortBy` orders records inside the innermost group.
  - **Sensitive fields may be equality lookups** (HMAC blind index → exact
    find-by-value without the value in the clear in the index), but never `rangeEnabled`
    (a hash is not orderable), and no `sortBy` may name a sensitive field. This
    applies per-field even inside a composite.
  Max 10. Do **not** list a reserved identifier (`externalId` or an ownership id) —
  those have first-class finders, so the platform rejects redeclaring them as
  schema lookups; a composite may not carry one in any position either.

  **Composite (conjunctive) lookups** — `{ fieldNames: ['status', 'area'] }` matches
  on *all* of the listed fields at once: "every record where `status` is `open`
  **and** `area` is `billing`", exact and complete, in the declared field order.
  2-3 fields; a 1-element list is rejected (it is not a spelling of the plain
  `fieldName` form — declare that instead). **Order is significant and
  migration-locked**: a query may match a leading run of the list (the first
  field alone, the first two together, …) but never a later field by itself —
  declare a separate lookup for that. `unique` and `rangeEnabled` are refused on
  a composite; `sortBy` and `allowOverflow` are still available. Queried with fewer values
  than it declares, a composite returns records grouped by the unspecified fields, in
  declaration order: for each, records with no value for it first, then one group per
  value compared as text after URL encoding (so `10` before `9`), with `sortBy` inside the
  innermost group; `order=desc` reverses the whole result, groups included. **Record-only**:
  a schema declaring a composite must set `allowedSurfaces` to exactly `['record']`
  (or omit it — the loader defaults to `['record']`) — the platform's composite
  index has no document/user/entity reader.
- **`inline`** (per field) — keep the field in the record's primary storage when the payload is stored out of line
  (a large record, or a `LARGE_PAYLOAD` storage profile), so it appears in list and lookup
  projections without `includePayload`. It is also what makes an otherwise-ordinary field
  **projectable into a trigger script**: a rule's `fields` may name a field only if it is `inline`,
  `filterable`, or a lookup field (a leg or its `sortBy` target). Cannot be combined with `sensitive` — a sensitive field is
  blind-indexed and masked, so a readable copy would defeat it. The platform also refuses, with
  a `409`, to remove whatever keeps a field projectable while a live trigger rule still projects it
  — dropping its `inline` flag, its `filterable` flag, or the lookup that carried it.
- **`capabilities`** — `{ auditHistory, triggersEnabled }`. `auditHistory` defaults to `true` on the
  platform when omitted; surface it to make the audit posture self-documenting. `triggersEnabled`
  defaults to `false` and is the opt-in a schema must declare before a trigger may fire on its
  records — the two are independent, so turning audit history off does not turn triggers off.
  It also takes `ttlEligible` (records may carry `expiresAt`), `strict` (a
  payload key the schema does not declare is refused), `validateReferences` (default on) and
  `readAccessLog`. A declared block is laid over the live capabilities: one the block leaves out
  keeps its live value, and `false` turns one off.
- **`storageProfile`** — `STANDARD`, `LOW_LATENCY` or `LARGE_PAYLOAD`. Left out,
  the stored value is kept. Not `LARGE_PAYLOAD` with a public view in mode `record`.
- **`recoveryWindowDays`** — how many days a replaced or deleted copy of the type's
  stored objects is kept for recovery: `0` (no recovery copy: a replaced or deleted object is removed by the next lifecycle run, usually within a day or two), `35`, `90`, `180` or `365`. Left
  out, the stored value is kept (a new type inherits its app context's, then the
  account's, then 35). A value shorter than the one the type has (or would inherit)
  can be set only by the account owner: the apply fails on that schema, and the owner
  sets the value in the developer portal.
- **`ocr`** — on a document type: `on` or `off`, whether scanned pages and images are read with OCR when an
  upload does not say. Each page read is charged, and without this setting an indexed document is read. Left
  out, the stored value is kept. Needs platform 1.1.0 or later.
- **`excludeFromPersonExport`** — `true` leaves the type's records and documents out of a
  person's data export (the account owner can still include them in one export). Needs the
  platform's provisioning capability, so the apply writes it in its own step under the
  bootstrap credential pinned to the app context, which may change this one setting and
  nothing else. In the default app context the apply reports the difference instead, and the
  account's root API key can set it. A customization (`basedOn`) is left out when its base is,
  whatever it declares. Left out, the stored value is kept.
- **`backfill`** — `true` to start a backfill of the type's existing records when `apply` changes the schema in a way that leaves them owing one. Default `false`. A backfill is charged per record it checks (platform 1.1.0 or later) and per record it changes.
- **`itemType`** — on an `array` field only: the element type (`string`,
  `number`, `boolean`, `date`, `instant`, or `object`). `fieldType: string[]` is the same as `fieldType: array` with
  `itemType: string`, and likewise `number[]`, `boolean[]`, `date[]`, `instant[]` and
  `object[]`.
- **`fields`** — on an `object` field, or an `array` field with `itemType: object`: the
  fields inside the object, each with `fieldId`, `fieldType` and optionally `required`,
  `validation` and `enumValues`, at most 4 levels deep and 100 inside one top-level field. Each
  declared value is checked on write and read back in its declared type; keys you do not
  declare are kept. A nested field cannot be `searchable`, `filterable`, `inline`,
  `sensitive` or a reference, and cannot set `documentTypes`, `geocode`,
  `validation.minItems` or `validation.maxItems`.
- **Reserved field names** — the platform keeps `partnerUserId`, `userId`, `scopes` and
  `externalId` out of a record's or document's payload, so a field with one of these names on a
  `record` or `document` schema can never hold a value. `RESERVED_FIELD_NAMES` lists them; the
  parser accepts such a field, and the CLI's `validate` refuses it.
- **`filterable` field ids must not shadow the platform's search-index keys** for a surface the
  schema binds to; `validate`/`plan` report the collision the platform would reject mid-apply.
  Reserved: `tenantId`, `owner_id`, `folderId`, `rootFolderId`, `recordType` for `record`, plus
  `model_type` and `title` for `document`. An `entity`-only schema reserves nothing, non-filterable
  fields are unaffected, and `status` is never reserved.
- **`active`** — whether the schema accepts new records (inactive schemas reject
  creation). Defaults to active.
- **`userId` / `scopes`** — schema-level ownership defaults: the principal `userId`
  plus `scopes`, namespaced parent edges as `<namespace>:<value>` (at most two
  namespaces). Each namespace, `org` and `client` included, must be registered in
  the app context before a write adds one of its values: declare it under
  `namespaces` (with `entityBacked: false` for a free-form label), or `vectros
  blueprint validate` warns (`undeclared-namespace`) and, unless the account already has
  it, the apply is refused at that
  step. With a scoped token these must be consistent with the profile's `dataScope`.
- **`basedOn`** — id of an existing schema this one *customizes*, mirroring the
  platform's `basedOn` schema field. Required when a schema named `typeName`
  already exists in this context under a **different** owner (a create that
  omits it in that case is rejected with a `400`); omit when this is the first
  schema under that name (it becomes that name's shared base, and must then be
  ownerless — no `userId`/`scopes`). Points directly at the base (one hop) and
  is immutable once set. The bundled loader's own re-apply of the *same*
  blueprint never needs this — it reconciles server-side by owner — this field
  is for a schema that intentionally customizes a base another owner defined.
- **`fileProfile: PUBLIC_MEDIA`** (with optional `mediaKinds`, `maxBytes`,
  `contentTypes`) — makes a document schema a public-media type, for images. It needs
  `allowedSurfaces: ['document']`, is never indexed, and cannot use `basedOn`;
  `mediaKinds` is `['image']`, `maxBytes` at most 26214400 (25 MiB; above 10485760 needs platform 1.1.0 or later), and
  `contentTypes` a subset of `image/jpeg`, `image/png`, `image/webp`,
  `image/gif`. Leaving the profile, or any of the three settings, out of a later
  apply keeps the stored value; the three settings are refused offline without
  the profile declared beside them, even for a type already stored with it.
- **`documentTypes`** on a field of type `asset` (one image) or `assets` (up to
  20) — the public-media document types the field accepts. Required on both and
  allowed only on them; an asset field cannot be sensitive, searchable, an enum
  or a reference, and is declared only on a base schema. Its images
  are public only while the record is public under a `publicView` that serves
  the field.
- **`geocode`** on a field of type `geo` — `{ from: [...] }` names the fields
  of the same schema that hold its address (at most 10, distinct, each `string`,
  `enum` or `number`, never `sensitive`). The platform looks up the field's
  location after each write that changes the address; a record carries its
  progress in `geocodeStatus`. Record schemas only (refused offline on a schema
  whose `allowedSurfaces` include `document`).
- **`appContext`** (top level) — the app context's own settings:
  `description`, `readAccessLogDefault`, `meteringAxis`, `principalBurstLimit`,
  `principalUsageCap`, `allowSelfErasure`, `selfErasureGraceDays`, `excludeUntypedFromPersonExport`
  (leaves the context's documents with no schema, and its folders, out of a person's data export), `allowSelfExport` (lets a signed-in end user export their own data),
  `selfExportMasksSensitive` (masks sensitive fields in that export), `selfExportReadyEmail`
  (`false` stops the email telling the user that export is ready; on by default),
  `selfExportReadyEmailOptional` (`true` lets one export request turn that email off; off by default),
  `recoveryWindowDays`. A create
  sends each one declared; a re-apply updates each declared setting that differs. A
  `recoveryWindowDays` shorter than the context's (or, on a create, the account's) fails the
  apply: only the account owner may shorten it, in the developer portal. `allowSelfErasure`,
  `selfErasureGraceDays`, `excludeUntypedFromPersonExport`, `allowSelfExport`,
  `selfExportMasksSensitive`, `selfExportReadyEmail` and `selfExportReadyEmailOptional` are changed under the bootstrap
  credential, which holds the provisioning capability they need.
- **`publicView`** — makes the type's records readable without signing in,
  mirroring the platform's schema `publicView`: `mode` (`projection`, the
  default, copies only the listed `fields`; `record` makes every declared field
  public), and optionally `publishWhen` (`{ field, in }`: only records whose field holds
  one of the values are public) and `search`. The `publishWhen`
  field must be a filterable `string`, `enum`, `number` or `boolean` field that is
  not sensitive and is a lookup field of its own, and each value must have its
  type (for an `enum`, be one of its `enumValues`); `validate` checks this offline. Declared on a base schema only,
  with `allowedSurfaces` omitted or `['record']`; a field that is sensitive or a
  reference can never be public. `null` removes the view; leaving the key out
  keeps the stored one. Publishing needs the account's public access, which
  the account owner switches on in the developer portal under **Public access**.
- **`erasedWith`** lists the subjects a record or typed document of this type is erased
  with: `userId`, `scope:<namespace>` (an entity-backed namespace), or several, at most
  three with at most two namespaces. When any one of them is erased, every record and
  typed document of the type that carries it is deleted, even if it also carries another
  owner. Declare it on a base schema; its customizations (`basedOn`) follow it. A public
  type (`publicView`) must declare it. A new record or typed document must carry a value
  for every listed dimension, and an update cannot remove one. `null` removes it;
  leaving the key out keeps the stored one.

  A `projection` view may list a `geo` field and must then say how precisely
  it is public in `publicView.geoPrecision`: `{ <field>: 'exact' }`, or a whole
  number of meters from 100 to 100000, the minimum edge of the grid cell whose
  center the public copy holds (the record itself keeps the exact location).
  Changing a published precision, in either direction, counts as making more
  data public.

  `publicView.cacheSeconds` (a whole number of seconds, 0 to 86400; 0, or
  omitted on a first declaration, never caches) lets the edge serve the type's public answers from its
  cache for that long; taking a record down purges the cached answers that held
  it. `purgeListsOnChange: true` also purges the cached answers that held a record when it changes while it stays
  public, within the public budget and an hourly cap. A record that newly becomes public shows in a cached list or
  search when its cached copy expires. A view declared without one of them keeps the live value on a
  re-apply (`vectros blueprint apply` reads it first), so caching set elsewhere
  is not reset. Changing either needs the `public-publish` capability.

### What account deletion removes

When a user deletes their own account (with `allowSelfErasure` on), or you erase a user with the erasure API, Vectros deletes what that user solely owns in the app context: the records, documents and folders that carry the user's stamp and no other owner's (a folder that still holds a kept item, or a type other records still use, is kept), and the user's access to the context. When a user deletes their own account, their identity record is deleted too (platform 1.1.0 or later), unless they still have access or data in another app context. An item that also carries another owner's stamp (an organization, a client or any other scope) is shared, and it is kept. By default it still names the user as an owner. To remove the user as an owner, send `retainedRows: clearAttribution` with the erasure request (platform 1.1.0 or later); for self-deletion, the account owner makes the same choice in the developer portal. The content is kept either way. By default the user's version and audit history is kept, with only the fields your schemas declare `sensitive` redacted. An erasure request can remove it instead with `auditDisposition: purge`. For self-deletion, choose **Delete** under *History when a user deletes their own account* in the developer portal (**Settings**, compliance retention).

Design your types with this in mind:

- **A person's own data** (their profile, their preferences, their private notes): declare `erasedWith: [userId]` on the type, and the person's deletion removes its records even when an organization's stamp is on them too.
- **A public type** declares `erasedWith` (it is required there): its records are deleted with any one of the listed owners.
- `erasedWith` applies to records and typed documents. Folders and untyped documents follow the rule above.
- **A private type that an organization also reads** (a membership, a sign-up with contact details): its records carry the organization's scope as well as the user's, so they are kept when the person deletes their account. If they hold personal data the person expects to be removed, delete them yourself, for example from your server when the deletion completes, or tell your users they are kept, or declare `erasedWith: [userId]` on the type so the person's deletion removes them.
- **Data an organization owns:** stamp it with the organization, not with one staff member, or that person's deletion takes it with them.

### Access: `accessProfile`, `roles` and related elements

`accessProfile` is the scope of the key `bootstrap` mints: an `allowedActions` list of
`resource:ops` grants, with an optional `dataScope` that narrows which owners' data it reaches.
The CLI refuses control-plane resources here (its scope gate), so the key stays data-plane only.
The `accessProfile.dataScope` value lists accept a **`null` sentinel** — e.g.
`{ "scope:org": ["org_x", null] }` grants `org_x`'s records **plus** tenant-level
(owner-less / shared) records. Omitting `null` restricts the key to the listed
owners only. Keys are `userId` (the principal), namespaced `scope:<ns>` scopes, and `"*"`, a default rule for
every dimension the clause does not name (a dimension named in the same clause takes precedence; quote it in YAML,
`"*":`, since a bare `*` starts a YAML alias). Each `scope:<ns>` key,
`scope:org` and `scope:client` included, must name a namespace registered in the app context, so declare it under `namespaces`.

A blueprint may also declare top-level **`roles`**: a map of `roleId` → ordered scope clauses (each
an `allowedActions` list with an optional `dataScope`). Unlike `accessProfile`, roles are
identity-agnostic rules you bind to a principal *after* bootstrap with `vectros access grant
--principal <p> --context <c> --role <roleId>`; `bootstrap` provisions them but binds them to no
one. (The bundled `agentic-sdlc` ships an `editor` role for joining your own user to its context, to
browse and curate its knowledge base in the app.) Role clauses pass the same data-plane scope gate
as `accessProfile`.

Instead of an inline `allowedActions` clause, `accessProfile` may declare
**`roleIds`** — a list of one or more roles this SAME blueprint declares in
`roles`, composed additively: the effective grant is each named role's own
clauses, concatenated in the order listed (never merged, so each clause keeps
meaning exactly what its own author wrote). `allowedActions`/`roleIds` are
mutually exclusive — exactly one of the two — and a `roleIds`-composed profile
carries no `dataScope`/`capabilities`/`assignableRoles` of its own; author those on the
referenced roles instead. Every id must resolve to a role declared in this
blueprint, and no id may repeat:

```yaml
accessProfile:
  roleIds: [case-handler, hr-admin]
roles:
  case-handler:
    - allowedActions: [records:r:case, records:u:case]
  hr-admin:
    - allowedActions: [records:r:hr]
```

A composition over the scope-size limit is refused (`400`).

A top-level **`fragments`** map (name → `dataScope`) saves repeating one `dataScope` across role
clauses: a clause references one with **`dataScopeRef`** instead of an inline `dataScope` (never
both). It is resolved to the literal `dataScope` before the CLI loader or the wire payload sees it,
and is never provisioned itself:

```yaml
fragments:
  ownOrg:
    "scope:org": ['${{ self.scope.org }}']
roles:
  case-handler:
    - allowedActions: [records:cru:case]
      dataScopeRef: ownOrg
    - allowedActions: [search:r]
      dataScopeRef: ownOrg
```

A top-level **`roleAssumable`** map (a sibling of `roles`) names, per `roleId`, which values a
holder of that role may become via `POST /v1/auth/token/assume`; every key must be a role declared
under `roles`. Its grammar is narrower than `dataScope`'s: every key is a namespaced `scope:<ns>`
(never `userId`), and no value may be `null` (`/assume` always requests one concrete value). Values
are a literal, `${{ under.self.userId }}`, or `${{ member.scope.<namespace>[:level] }}`:

```yaml
roleAssumable:
  hr-admin:
    "scope:org": [org_engineering, org_sales]
roles:
  hr-admin:
    - allowedActions: [records:r]
```

`accessProfile` and each role clause may also carry **`assignableRoles`**: a roleId allow-list
limiting which named roles that clause may compose into a delegated AccessProfile (`roleIds`). It
narrows which roles the clause can hand out, not how much data it reaches. Omitted means no
restriction; an empty list is rejected. At most 20 entries in the platform's roleId grammar, no
duplicates, not resolved against this blueprint's `roles` (a clause may name a role already in the
context). Once a clause carries it, it can compose only the roles it names, so list every roleId it
still needs *before* adding it.

**`capabilities`** — a list of platform capability names (distinct from the
schema-level `capabilities` above), e.g. `capabilities: ['member-lifecycle']`.
It goes in exactly three places: on `accessProfile`, on a clause of a role under
`roles`, and on a `triggers` entry. A top-level `capabilities:` is rejected, and an
`accessProfile` or trigger entry that composes roles through `roleIds` carries none of
its own, so author them on the referenced role's clause.
This package validates the SHAPE only (non-blank, no duplicates, lowercase
kebab-case, no `'*'`) — it deliberately does not know which names are actually
grantable, since that set is a platform property. **This field parses and
validates; it does not, by itself, cause anything to be granted.** Whether it
has any effect depends on the tool applying your blueprint. `@vectros-ai/cli`
forwards it as the platform's `granted_capabilities`, and its scope gate admits only
`member-lifecycle`, `delegate-principal-stamp` and `mcp-connect`; any other name is refused before anything
is created.

### `scripts` and `triggers`

A blueprint may declare a top-level **`scripts`** map (script name → declaration) carrying the
source a trigger's `scriptRef` runs. A rule's `scriptRef` is checked when the rule is declared, so a
rule naming a script with no versions in the target context is refused.

```yaml
schemas:
  - typeName: intake
    displayName: Intake
    capabilities: { triggersEnabled: true }
    fields:
      - { fieldId: status, fieldType: string, inline: true }
scripts:
  notify-assignee:
    # The source ships INLINE. There is no `path:` — see below.
    source: |
      // A script is a plain (classic) script: its last expression is the result,
      // and `input` is a global. `export`, a top-level `return` and `await` are syntax errors.
      ({ notified: input.recordId });
    # Optional, and DESCRIPTIVE only — nothing validates a firing against it.
    declaredInputContract: "{ recordId: string, record: { status: string } }"
triggers:
  on-intake-update:
    firingSource: { schemaName: intake, event: UPDATE }
    # A script this blueprint ships is referenced as `latest`, never pinned — see below.
    scriptRef: { name: notify-assignee, version: latest }
    fields: [status]
    allowedActions: [records:r:intake]
```

- The map **key is the script's name** — the same name a `scriptRef.name` resolves against. 1–64
  characters of letters, digits, `_` and `-`.
- `source` — **required**, non-blank, at most 300,000 UTF-8 bytes. This package does not parse it, and
  the platform stores it as written. The CLI's `blueprint validate`, `plan` and `apply` compile it and
  refuse a syntax error; otherwise a syntax error first shows when the version runs, as a script error
  from the rule that dispatched it.
- `declaredInputContract` — optional, at most 50,000 UTF-8 bytes. It documents the input shape for a
  human reading the blueprint; nothing enforces it.
- `inputSchema` — optional: the input contract the platform enforces on every call of the version, in
  the platform's small JSON Schema dialect (a root `{ type: object }`; `type`, `description`, `enum`;
  `properties`, `required`, `additionalProperties` on objects; `items` on arrays; at most 5 levels and
  16,384 bytes). `validate` checks it with the platform's rules.
- `optInOperations` — optional: the operation names this version declares. The platform decides which names a version may
  declare. This package checks that each entry is a non-empty string and that the list is not longer than the platform
  accepts; the platform's own check is the authority.
- `destinations` — optional: the destinations (by alias) this script may call: a lowercase letter, then 1 to 39
  lowercase letters, digits or `-`, each listed once. Not part of the version. It is checked, never granted:
  an account owner approves each script version for each destination (`vectros scripts approve`, or the
  developer portal), and `vectros blueprint apply` reports every declared destination the applied version
  is not approved for, with the exact command that approves it.

**There is no `path:`, by design.** A shipped script runs under its trigger's grant, so keeping the
source inside the reviewed bundle keeps what runs inside what was reviewed.

**You cannot declare a version, and a trigger on a shipped script must use `version: latest`.** The
platform assigns versions (auto-incrementing per name, each immutable), so a blueprint declares only
the current source. A pin would name a version the blueprint cannot know it produced, and after an
edit of `source` the pinned rule would keep running the old code silently. A `scriptRef` naming a
script this blueprint does **not** ship may still pin a version.

**Re-applying an unchanged blueprint pushes nothing.** An apply reads the name's current version
first and only stores a new one when `source`, `declaredInputContract`, a declared `inputSchema` or `optInOperations` actually
differs (an `inputSchema` left out is not compared; an `optInOperations` left out is the empty list), so a
repeated apply does not accumulate versions or silently re-point a `latest` rule at code identical to
what it was already running. Editing `source` pushes one new version, which every `latest` rule then
picks up.

A blueprint may also declare a top-level **`triggers`** — a map of trigger name → declaration,
each naming a schema event or a schedule that invokes a versioned script under an explicitly
declared grant.
**A declared trigger FIRES.** A record write on a schema that opts in via
`capabilities.triggersEnabled` dispatches the rule's script, which runs asynchronously in a sandbox
under the grant declared here — so a trigger's `allowedActions`/`dataScope`/`capabilities`, or the
roles its `roleIds` composes, are live authority. Author the grant as narrowly as you would any
other credential's, and review it the same way. Applied per-context like `roles`/`accessProfile`,
not in the bootstrap phase. A grant naming a control-plane resource (`keys`, `profiles`, `users`,
`app-contexts`, `access-log`, `scripts`, `agents`, `public-keys`, `migrations`, any op) or the bare wildcard `*` additionally requires the
applying credential to hold the `trigger-control-plane-grant` capability — no bundled blueprint
declares one, and this is refused by default. `@vectros-ai/cli` goes further: its scope gate
admits data-plane grants only, so `vectros bootstrap` and `vectros blueprint apply` refuse
such a trigger whatever the credential holds. Each entry:

```yaml
schemas:
  - typeName: intake
    displayName: Intake
    # A schema fires triggers only when it opts in.
    capabilities: { triggersEnabled: true }
    fields:
      # `inline` is what makes a field projectable into a trigger script.
      - { fieldId: status, fieldType: string, inline: true }
roles:
  case-worker:
    - allowedActions: [records:u:intake]
triggers:
  on-intake-create:
    firingSource: { schemaName: intake, event: CREATE }
    # Quoted: a version is a string, and bare 3 is a YAML number.
    scriptRef: { name: notify-assignee, version: '3' }
    # Projects nothing — the script still receives input.recordId.
    fields: []
    roleIds: [case-worker]
  on-intake-update:
    firingSource: { schemaName: intake, event: UPDATE }
    scriptRef: { name: notify-assignee, version: latest }
    fields: [status]
    # `fields` needs a matching READ: records:r covering the firing schema's type,
    # and that clause's dataScope may use only ${{ input.* }} placeholders, never a literal.
    allowedActions: [records:r:intake, records:u:intake]
    dataScope: { "scope:org": ["${{ input.scope.org }}"] }
    manifest: [records.get, records.update]
```

- `fields` — **required** — the record fields projected into the script's `input.record`, and on an
  `UPDATE` firing into `input.previous` (the same fields as they were before the write). On a
  `DELETE` firing `input.record` carries them from the deleted record, which is the only way a script
  sees anything of it. **`fields: []` is the "project nothing" declaration** — the script still gets
  `input.recordId` — and it is required rather than defaulted so that projecting nothing is
  something you state rather than something you get by forgetting the key.

  An entry may name only a field the schema keeps **inline**: declared `inline: true`, or
  `filterable: true`, or used as a lookup field — either a leg of one or its `sortBy` target — and
  never one marked `sensitive`. `parseBlueprint`
  checks this against the schema in the same blueprint, so a mistake is an authoring error rather
  than a `400` partway through an apply. `record` and `previous` together are capped at 224 KB
  serialized; a firing that exceeds it is not run.

  ⚠️ **A rule that declares any `fields` must be able to READ what it fires on.** Its grant must hold
  a `records:r` clause covering the firing schema's type — **a grant with no read at all is
  rejected** — and that clause may not carry a *literal* `data_scope` constraint. A
  `${{ input.userId }}` or `${{ input.scope.<namespace> }}` placeholder is fine, because it resolves
  to the firing record's own value. Grant only the read the rule needs: the credential declaring the
  trigger must itself hold whatever the rule asks for, so a broad read here demands a broad
  credential.

- `firingSource.schemaName` + `firingSource.event` (`CREATE`/`UPDATE`/`DELETE`): the schema event
  that runs the script; `schemaName` must be a `typeName` this blueprint declares.
- `scriptRef.name` + `scriptRef.version`: the script to run. `version` is an exact version as a
  string (`'3'`; an unquoted number is rejected) or `"latest"`, which resolves to the current
  version when the trigger fires. A script this blueprint ships accepts only `latest` (see above);
  the example pins `'3'` because it names a script the blueprint does not ship.
- A grant: `roleIds` (each a role this blueprint declares) **or** an inline
  `allowedActions`/`dataScope` pair, the same either-or shape as `accessProfile`. The script runs
  under it, never under the applier's authority, so scope it to what the trigger needs.
- `manifest` (optional) — a list of host-object verbs (e.g. `records.get`) further narrowing what
  the script may call, on top of whatever the grant above would otherwise permit. Never widens it.
- `dataScope` values may use `${{ input.<dim> }}`, a stamped dimension of the record that fired the
  trigger; it is valid **only** in a trigger's `dataScope`. Conversely `${{ self.* }}`,
  `${{ under.self.* }}` and `${{ member.* }}` would resolve against the trigger's own principal, so they
  are refused in a trigger's grant, inline or in a role its `roleIds` composes; such a role still
  works for an `accessProfile`.

**A trigger can run on a schedule** instead of a record change. Needs platform 1.1.0 or later.

```yaml
triggers:
  morning-digest:
    schedule: { cron: '0 8 * * MON-FRI', timezone: America/New_York }
    scriptRef: { name: digest, version: latest }
    fields: []
    allowedActions: [records:r:shift, records:c:digest]
```

- `schedule` takes the same `cron` and `timezone` as `POST /v1/triggers`, and replaces `firingSource`. `parseBlueprint` checks only
  that `cron` has five fields and that `timezone` is not empty; the platform checks the rest when the blueprint is applied.
- `fields` must be `[]`, and the grant cannot use `${{ input.* }}`: no record fires the rule.
- `paused` (optional) stops the rule with `true` and starts it again with `false`, on every apply. Left out, a paused rule stays
  paused.
- A trigger cannot change between a record event and a schedule: delete the trigger, then apply again.

**Removing a trigger de-provisions it when you pass `--prune`**, to `vectros bootstrap` or to `vectros blueprint
apply` (without `--prune` neither deletes anything, and the trigger stays live). Its rule and
access profile are deleted; its service principal is kept, so re-adding the trigger reattaches to
the same identity. Only a trigger this blueprint created is removed: its stored `provisionedBy`
marker must equal the blueprint's `name` and its service principal must be the one this blueprint
would create for that trigger name; any other trigger, marked or not, is never touched. Both are
stored markers, not verified identities, so a file reusing another blueprint's `name` can remove
that blueprint's triggers: keep each `name` unique. Removing any other entry (a schema and its
records, a role) deletes nothing, since something this blueprint cannot see may use it.

**Removing a script does NOT de-provision it**: every stored version stays, since the stored source
is the only copy and there is no second factor to pair with the blueprint marker as a trigger has.
The platform refuses (`409`) to delete a version a live trigger rule references, pinned or as the
current `latest`, so re-point or remove the trigger first. An unreferenced version only costs
storage; remove one with `vectros scripts delete` after `vectros scripts list`.

**Pushing onto a script name you don't own is refused.** A name whose current version another
blueprint pushed is refused outright (use a different name). A name with no marker (hand-pushed, or
pushed before markers existed) is refused unless the operator passes `--allow-script-adoption` to
`bootstrap` or `vectros blueprint apply`, which a blueprint cannot declare for itself; the
platform's own authorization still applies: where the current version records who pushed it, only that caller, or the
account's root API key, can push onto an unmarked name, and an account owner's login is not an exception. A name this
blueprint owns, or a new one, needs neither. See the CLI's AUTHORING.md for the full mechanism.

### `issuers` and `identityProjectionClaims`

A blueprint may also declare top-level **`issuers`** — trusted third-party IdP
issuers to register for BYO-IdP token exchange, each `{ issuerId, issuer, jwksUri,
audience, contextId, subClaim?, emailClaim?, userinfoUri?, restrictedToDomain?, selfSignupPolicies?, capturedClaims?, acceptedIdTokenClientIds?, authorizedParties? }`.
A re-apply replaces the issuer's whole `selfSignupPolicies` list with the one the blueprint declares, including each entry's `additionalRoleIds`: declare every additional role in the blueprint, or the next apply removes it.
Deleting an app context retires the issuerId of an issuer whose users signed in through it. A later apply that registers it with a different issuer, jwksUri, audience or subClaim stops at the issuer step. The app context stays.
`issuer`, `jwksUri` and, when set, `userinfoUri` must be `https://` URLs in printable ASCII whose
host is only letters, digits, dots and dashes with an optional port: no userinfo (`@`), percent-encoding,
bracketed IPv6 literal or non-ASCII host (write an internationalized domain in its punycode `xn--` form).
This package rejects any other value when the blueprint is parsed, validated or planned, before an
apply starts. `restrictedToDomain` names a domain already verified for your account (verified once, in
the developer portal) and is written as a lowercase DNS name such as `acme.com`, never a URL: it scopes
the registration to that domain — a token matches only when its `hd` claim equals it. Google Workspace emits
`hd` natively; other identity providers need a claims-mapping rule that emits a claim named exactly `hd`, and
a token without a matching one is not matched at all, so scoping an issuer whose users sign in without it
locks them out. An unverified domain fails the
apply (`400`); the issuer takes sign-ins only while the domain stays verified.
Omitting it on a re-apply leaves an existing scope unchanged. A scope is removed only
from a registration that already holds the unrestricted `(issuer, audience)` pair, which one created with a domain
normally does not: `vectros issuers update --clear-restricted-to-domain` is refused for it. To get an unrestricted
issuer, delete the scoped one, declare a new one without `restrictedToDomain`, and verify it with
`vectros issuers verify`. A context holds one active issuer, and an issuer that any user has been created or
matched through cannot be deleted; in that case declare the new issuer under a different app context. An issuer declared WITHOUT it starts
`pending_verification` and accepts no token until you prove you control the identity
provider: `vectros bootstrap` or `vectros blueprint apply` (`@vectros-ai/cli` 0.23.0 and later) still finishes and exits `0`, prints the challenge and the command that answers it
(`vectros issuers verify`) at the end of its output, and exits `4` for a pending issuer only when given `--require-verified-issuers`. A tenant is capped at 50 registered issuers. Unlike `schemas`/`accessProfile`/
`roles` (applied under a per-context token), issuers are applied in the loader's
**bootstrap-token phase**, alongside app-context/service-principal creation —
tenant-wide provisioning config that needs the bootstrap credential's owner-only
authority, not an ordinary context-scoped one. An `(issuer, audience)` pair
is claimed platform-wide, so it must be unique across all accounts, not only yours (scoped to
the domain when `restrictedToDomain` is set; a pair without a domain is claimed when you verify it,
and a collision surfaces there) — use a distinct `audience` per environment/
context sharing one IdP account.

Each entry's **`contextId` must equal the blueprint's own `contextId`**. An issuer
is a trust anchor — whoever controls its `jwksUri` can mint identities your tenant
accepts — so a blueprint may only attach one to the context it actually provisions.
One IdP account serving several contexts therefore needs one entry per context,
each in that context's own blueprint; that is no extra work, since the
`(issuer, audience)` uniqueness rule already forces a separate entry per context.

**`acceptedIdTokenClientIds`** lists other client ids an ID token from this identity provider may be addressed to, for an app's in-app account deletion (`/v1/me/erasure`) when the registration's `audience` is an API rather than the app (Auth0, for example): up to 10, each non-blank, at most 255 characters, each once. Leaving it out of a later apply keeps the stored list; an empty list keeps only `audience`.

**`authorizedParties`** lists the client ids allowed to request tokens for this registration (platform 1.1.0 or later): a token's `azp` claim must be one of them. Self-signup with Google needs `restrictedToDomain` or `authorizedParties`. With personal Microsoft accounts it needs `authorizedParties`. GitHub Actions and gitlab.com cannot have self-signup. Same limits as `acceptedIdTokenClientIds`. Leaving it out of a later apply keeps the stored list; an empty list accepts any client.

**`capturedClaims`** names additional OIDC claims — beyond `emailClaim`, which keeps its own field —
to read from this issuer's tokens on every successful exchange and store as your tenant's golden
identity-provider-asserted copy for the signed-in user. Not a fixed set: name whatever your provider
actually asserts. Each is read from the verified token first, falling back to `userinfoUri` (when
configured) only for names still missing. Omit to capture nothing beyond email. At most 20 entries
of at most 64 characters; a duplicate is rejected rather than deduplicated.

The top-level **`identityProjectionClaims`** declares which captured names are projected, read-only,
onto access profiles in this app context; capturing and projecting are separate opt-ins, and a name
no issuer captures never fills. Each sign-in to this context brings the
member's projection in line with the list and the provider's current claims (changed values updated,
new names added, removed or no-longer-asserted names removed). A name removed
from the list is also left out of every profile read at once; a member who never signs in here keeps
their values for the names still declared, and an invited member has none until they accept and sign in. Omit to leave the
declaration unchanged; an empty list projects nothing. A re-apply updates the declaration, and
`blueprint plan` shows each name added or removed (a rename shows as both). Like `issuers`, it
applies in the **bootstrap-token phase**, whose credential carries the provisioning capability it
needs.

### `connectors`

At most one entry: the app context's hosted MCP connector, which lets an MCP client such as Claude reach the context
over the web while its members sign in with your identity provider.

```yaml
connectors:
  - name: Support desk            # what members see when they connect
    posture: readOnly             # the default; 'full' exposes every tool
    toolAllowlist: [record_get]   # tools added on top of the posture
    idp:
      type: oidc
      oauthClientId: 0f3c2a8e-1b7d-4c55-9a61-2d4e8f0b7c19
      clientType: confidential    # or public
      scopes: [openid, email, profile, offline_access]
```

`contextId` may be given and must equal the blueprint's. `status` (`active` or `disabled`) is optional; omitted, the
apply leaves the connector's status alone. `idp.mode` is `byo` (the only mode), and `idp.audience`, when set, must equal
the audience of the context's registered issuer, which must be active before the connector can be created: until then the apply
finishes without the connector and prints what to run once the issuer is active.
`toolAllowlist` names Vectros MCP tools (`CONNECTOR_TOOL_NAMES`); a name starting with `x_` is
reserved and refused. An omitted `posture` is `readOnly` and an omitted `toolAllowlist` is empty, so a re-apply converges on
what the file says.

Three things are never in a blueprint, and the apply never does them:

- **The client secret.** `idp.clientSecret` is refused. Set it after the apply with `vectros connector set-secret`, which
  reads it from a hidden prompt or standard input.
- **A change only the account's root API key may make**: `posture: full`, a tool that writes data
  (`connectorNeedsRootKey`), and turning on or changing the sign-in of a connector that exposes one. The apply runs under
  the sign-in's provisioning credential, so it refuses such a change before writing anything (or, when the connector does not
  exist yet and the context has no active issuer, finishes without it) and names the `vectros connector create` or `update` command to run with
  the root key.
- **A different OAuth client.** `idp.type`, `idp.mode` and `idp.oauthClientId` cannot change in place: a different
  client needs a new connector, with a new url.

Removing the entry leaves the connector in place. The apply prints the connector's url and its IdP callback URI, which
the OAuth client must register as its redirect URI.

### `namespaces`

A blueprint may also declare top-level **`namespaces`** — entity-namespace
registrations, each `{ namespace, specificityRank, entityBacked?, membershipRecordType?,
membershipTargetField?, membershipLevelField?, membershipLevels?, tenantWide? }`. Like
`issuers`, these are applied in the loader's **bootstrap-token phase**, alongside
app-context/service-principal creation. Every declared namespace is **owned by the
blueprint's own `contextId` by default**.

- `namespace` — 2-32 chars, a lowercase letter first, then lowercase letters/digits/
  `_`/`-`. A closed set of words is rejected as reserved (`user`, `record`, `document`,
  `entity`, `self`, `tenant`, `context`, `scope`, `versions`, `lookup`) — `org`/`client`
  are NOT in that set: they're reserved namespace names, not built-ins, registered the
  same way as any other. Signup does not register them: an account has `org` and `client`
  only once it registers them (for example by declaring them here). Accounts created before
  signup stopped registering them may still hold the registrations it made, at `specificityRank` 1000 (`org`)
  and 2000 (`client`); a rank must be unique across the account, so a registration of
  yours needs a different rank wherever those registrations exist. A context-owned registration
  shadows a tenant-wide one of the same name for this context's own callers.
- `specificityRank` — an integer `0..1_000_000`, this namespace's position in the
  account's specificity order (breaks ties when a caller holds two scope dimensions
  at once). Must be unique among this blueprint's own namespaces. `vectros blueprint
  apply` and `blueprint plan --tenant` (CLI 1.0.0 or later) also read the account's
  registrations it is checked against (the tenant-wide ones, and for a context-owned
  namespace its context's own; including `org`=1000 and `client`=2000 where an account
  holds them) and stop before writing anything when the rank is already in use.
- `entityBacked` (optional) — when `true`, every value in this namespace must resolve
  to an existing identity entity; when `false`/omitted, values are free-form strings
  validated by grammar only. The namespace itself must still be registered (this
  declaration does that) before any write adds one of its values.
- `membershipRecordType` + `membershipTargetField` — optional, together: the record type and field
  holding grants of this namespace's values. The type must be one this blueprint declares under
  `schemas:`. It grants nothing by itself: a role opts in with `${{ member.scope.<namespace> }}` in
  its `dataScope`.
- `membershipLevelField` + `membershipLevels` — optional, declared together: the
  field naming a grant's level (so the same user can hold different levels in
  different values of this namespace) and the complete set of level labels allowed.
- `tenantWide` (default `false`) — register tenant-wide (visible to every context in the account).
  The applying credential needs owner-only authority, and the CLI requests it only with
  `--allow-tenant-wide-namespaces`.

Registration is **not idempotent server-side**: a re-apply matching the live registration converges,
but one that disagrees fails rather than overwriting it. A `tenantWide` namespace already registered
by another blueprint or by hand fails unless adopted with `--adopt-tenant-wide-namespace` (every declared setting must match, except that
membership levels may be added when the namespace keeps its membership records in the blueprint's context).

### `identities`

A blueprint may also declare a top-level **`identities`** — a map of local name →
principal declaration, each `{ kind, externalId, displayName?, metadata? }`. It
names principals the blueprint expects to exist so other fields can *reference*
them, without the blueprint creating a person-specific credential itself:

- `kind` — `user` (the fixed principal surface) or an entity namespace (`org`,
  `client`, or one you registered) — the same value set `vectros identity create
  --type` accepts.
- `externalId` — your stable id for the principal. Resolution is idempotent by
  this value (ensure-exist), the same posture as `servicePrincipal`.
- `displayName` (optional) — an entity's `name`; for a `user` (which has no
  first-class `name` field) it's folded into `payload.displayName` instead.
- `metadata` (optional) — a JSON object merged into the principal's `payload`.

Reference a declared identity anywhere a principal id is valid — a schema's
`userId`/`scopes`, an `accessProfile`/role `dataScope` or `identityOverrides`,
seed-record ownership — with a **`${{ identities.<name> }}`** token. For example,
an `identityOverrides` entry that stamps every record the service key writes as
owned by a declared `team` identity:

```
identityOverrides: { "scope:org": "${{ identities.team }}" }
```

Resolution runs in its own pass, after the app context, service principal and declared `namespaces`
exist (an identity in a declared namespace needs it registered) and before issuers and the
in-context load (schemas, access profile, key, seed), so it is not in `BLUEPRINT_FIELD_PHASES`.
Every declared identity is ensured to exist under the bootstrap credential, referenced or not. A
`user` (like `servicePrincipal`), or an entity in a tenant-wide namespace, is tenant-placed and
survives `context destroy`; an entity in a namespace the blueprint declares lives in the blueprint's
context and is erased with it. Each token is then replaced by the bare (unprefixed) principal id. A
`user` identity defaults to `HUMAN` (the blueprint's `servicePrincipal` is the separate SERVICE
credential).

`validate`/`plan` refuse, offline, a token naming an undeclared identity and a dotted property
access such as `${{ identities.team.externalId }}` (only the whole id can be referenced). A declared
name must be letters, digits and underscore, not starting with a digit (`demoOrg`, not `demo-org`);
others are refused the same way.

### Loader phases

`BLUEPRINT_FIELD_PHASES` (exported) maps each top-level field to `'bootstrap'` or `'in-context'`;
`vectros blueprint plan` derives its phase annotations from it. `identities` is not in it (see
above).

### `agents`

A blueprint may declare a top-level **`agents`** — a map of agent name → definition — for the stored
agents it needs (`/v1/agents`). It requires `formatVersion: 2`, so a tool that predates the format
refuses the file instead of misreading it.

```yaml
formatVersion: 2
name: intake
version: 1.0.0
description: Intake records with a triage agent.
contextId: intake
schemas: []
accessProfile:
  allowedActions: [records:r, records:c]
servicePrincipal:
  externalId: intake-principal
  displayName: Intake
agents:
  intake-triage:               # the key IS the agent's name: 1-64 letters, digits, '_' and '-'
    description: Summarizes a new intake record and flags missing fields.
    model: claude-sonnet-5-5
    system: You triage intake records. Be concise.
    tools:
      - { name: records_get }
      - { name: records_create, allowWrites: true }   # a tool that changes data needs allowWrites ...
    limits: { maxToolCalls: 10, maxWrites: 2 }         # ... and limits.maxWrites of at least 1
    budget:
      maxInferenceCents: 100                           # per run
      periods:                                         # optional: what all its runs may spend per period
        - { period: DAY, maxInferenceCents: 2000 }
        - { period: MONTH, maxInferenceCents: 20000 }
```

Each entry is the **current** definition for that name; the platform keeps the versions. Applying an
unchanged blueprint writes nothing, and editing an entry writes the next version. Nothing is edited in
place, so every earlier version stays readable. `validate` checks the section offline against the
platform's limits: at most 50 tools, each named once; `limits.maxWrites` of at least 1 when a tool has
`allowWrites: true`; `limits.maxToolCalls` not set to 0 when tools are listed; and the name and length
rules.

A tool entry can instead offer a stored script: give it a `script` (`{ name, version }`, the same reference a trigger carries, `version` a version number as a string or `latest`) and, optionally, a `description` for the model (1 to 1,024 characters, on a script tool only). The script version must declare an `inputSchema`; a tool on a script the blueprint ships must use `latest` (a blueprint rule, as for triggers, because the blueprint cannot know which version number its source lands on; the platform itself also accepts a pinned version), and `validate` refuses one whose shipped entry declares no `inputSchema`. The tool's `name` is its own and must not be a catalog tool's or start with `vectros_`. Saving the agent needs a credential allowed to run the script (`scripts:x`), and a run executes it under the run's caller's own credential; the platform checks both.

`budget.periods` caps what all of the agent's runs may spend per `HOUR`, `DAY`, `WEEK` or `MONTH`
(calendar periods at UTC-05:00, the clock of the monthly bill), at most one cap per period; `validate`
refuses a period cap below the per-run budget (each run reserves its whole per-run budget while it runs, so
such a cap could never admit one) and a longer period's cap below a shorter one's (it would make the shorter
cap unreachable). A period name is checked for its shape only, as `authority` is. A run counts in the periods it
starts in, and a run that would go over a cap is refused by the platform with `AGENT_BUDGET_EXHAUSTED`. `authority` (whose identity the agent's tool calls run with) is checked for its shape only, an
upper-case name such as `CALLER`, which is the only value the platform accepts. The model, the
tool names and the minimum budget are checked by the platform when the blueprint is applied.

An entry with a `providerAlias` runs the agent on your own model provider (platform 1.1.0 or later): the alias of one of your provider
configurations, exactly as stored. `model` is then the provider's own model id, up to 200 characters, which
Vectros does not check, and `validate` refuses a `budget` and the `rag_ask` tool. The applying credential also
needs `inference:r`. An entry replaces the whole definition, so leaving `providerAlias` out of an agent that
had one moves the agent to a platform model, which `model` must then name.

Writing an agent needs the `agents:c` scope on the credential that applies the blueprint, and
`agents:u` and `agents:r` as well whenever the agent already exists, even when its definition is unchanged. Those are not scopes to put in the
blueprint's own `accessProfile`: `agents` is a control-plane resource, so the scope gate refuses it
there. An agent that already exists with no blueprint mark (made by hand) is not written over unless the operator passes
`--allow-agent-adoption`, and another blueprint's agent never is. Removing an entry from `agents` deletes nothing; an agent is
retired through the API. Whether
and how a tool applies the section is up to the tool; `@vectros-ai/cli` creates each agent after the
roles, scripts and triggers, and its `vectros agents` command group reads and writes the same API.

### `seed`

`seed` lists sample items to create, each with a `surface` (`record` or `document`), the `typeName` of a
declared schema, and a stable `externalId` (the idempotency key, and the value another seed's `reference`
field resolves against). A record seed carries its payload in `fields`; a document seed carries `title` and
non-empty `text`, and may carry `fields`. Optional `scopes` (at most two `namespace:value` entries) set the
item's ownership; `[]` makes it private to the seeding principal. Each namespace a seed's `scopes` names must
be registered (declared under `namespaces`, or already held by the account). `vectros bootstrap` creates the seed
unless you pass `--no-seed`; `vectros blueprint apply` creates it only with `--seed`.

## Inputs

A blueprint can declare a top-level `inputs:` block and use its values in any string with `${{ inputs.<name> }}`:

```yaml
inputs:
  companyName: { type: string, required: true, description: The deploying organization }
  retentionDays: { type: number, default: 30 }
contextId: intake
contextName: ${{ inputs.companyName }} intake
```

- Each input declares a `type` (`string`, `number` or `boolean`) and may declare `required`, `default` and `description`.
  Input names are identifiers (letters, digits and underscores, not starting with a digit).
- A token that is a whole value keeps the input's type (a `number` input stays a number); a token inside a longer string
  is substituted as text.
- `${{ vectros.context }}` is the blueprint's `contextId` and `${{ vectros.suffix }}` is a short stable token derived from
  it, for names that must not collide when you install the blueprint in several contexts of one tenant. `contextId` itself
  must be a literal.
- With the CLI, supply values with `--set name=value` (repeatable) or `--values <file>`; `--set` wins over `--values`, which
  wins over the declared `default`. An unknown input, a missing value with no default, or a value of the wrong type is
  reported as an error before any request is sent. Write `$${{` for a literal `${{`. Inputs are `${{ inputs.<name> }}` (with an `s`); `${{ input.<name> }}` is a different placeholder, resolved by the platform for a trigger's `dataScope`, so a mistyped `input` passes this step and is rejected afterwards unless it sits inside a trigger's `dataScope`.

## Authoring

To add a bundled blueprint to this package's source, drop a `src/blueprints/<name>.ts`
exporting a `Blueprint` default, import it in `src/index.ts` and add it to `BUNDLED_BLUEPRINTS`.
The bundled-library test guards that every blueprint parses;
the CLI's scope-gate test guards that every bundled blueprint stays
data-plane-only. The bundled `task-management` blueprint is the
heavily-commented exemplar — copy it to start.

**`fieldType` must be a platform-supported type** — one of `string`, `number`,
`boolean`, `date`, `instant`, `enum`, `array`, `object`, `reference`, `geo`, `asset`,
`assets`, or an array form (`string[]`, `number[]`, `boolean[]`, `date[]`, `instant[]`,
`object[]`).
The format keeps `fieldType` a free-form string for forward-compat, so an unsupported
value parses fine but **fails with a `400` at schema creation** on a live apply; the CLI's
`validate`, `plan` and `lint` report it as an error first. The bundled-library tests include
a `fieldType` allowlist guard so this fails at PR time, not on apply.

**Authoring a `reference` field.** A field with `fieldType: 'reference'` declares a typed
link to another record. The blueprint format carries these extra authoring keys:

- `targetTypeName` (**required**) — the `typeName` the link points at.
- `targetSurface` (**required**) — which surface the target lives on: a fixed
  surface (`record` | `document` | `user`) or an entity-backed **namespace**
  (`org`, `client`, or one you registered). The same `typeName` can exist on more
  than one surface, so this disambiguates which lookup resolves the link. The value
  set is data-driven (namespaces are tenant-defined), so it is a free string, not a
  closed enum. (A reference field without it is rejected when the blueprint is parsed, and so is
  `entity`, which names a schema's bind surface rather than a target: name the entity's namespace
  instead.)
- `targetField` (optional) — the field on the target used to resolve the link; defaults
  (platform side) to the target's `externalId` / lookup key when omitted. Must name a
  **unique** lookup on the target type.
- `cardinality` (optional) — `one` (default) or `many`.

```ts
{
  fieldId: 'authorId',
  fieldType: 'reference',
  targetTypeName: 'author',
  targetSurface: 'record',
  targetField: 'externalId',
  cardinality: 'one',
}
```

Write-time existence of the target **is** enforced by default — a referencing record can
only be written once its target exists (so seed the target first). There is no
reverse-reference index on this surface; to query "which records reference X", add the
reference field to `lookupFields` as an equality lookup. The bundled `agentic-sdlc`
blueprint is the exemplar (a `decision`'s `supersedes` field links to the `decision` it
replaces).

## Testing a blueprint

Blueprints are tested **like code**, in two layers:

1. **Change-time (every PR, no creds):** the `@vectros-ai/cli` unit suite runs every
   `BUNDLED_BLUEPRINT` through the harness core (snapshot → apply → assert → teardown)
   with a fake client, plus the structural + scope-gate + `fieldType` guards here. A
   new blueprint the loader can't provision fails here.
2. **Live credential proof (one-time, on a new/changed blueprint):**
   `vectros blueprint-test <name> --tenant test` against your tenant (apply → assert a real `ssk_*`
   ping → created-only teardown). Needs a bootstrap token — see the `@vectros-ai/cli`
   docs.

> ⚠️ Applying a blueprint that declares its **own new `contextId`** requires a bootstrap
> token with authority to **create** that app-context. A token pinned to an existing
> context can't create a new one, so the apply step will fail — bootstrap into an existing
> context, or use a token with context-creation authority.

## Security & trust

Vectros enforces per-customer, fail-closed isolation and least-privilege scoped keys, with a
tamper-evident audit and version history. See the
[compliance and trust guide](https://docs.vectros.ai/guides/operations-trust/compliance).

## License

Apache-2.0. See the LICENSE file.
