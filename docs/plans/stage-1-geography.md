# Stage 1, api slice 3: geography, the buyer's profile and the command path

Branch `api/st1-geography`, from `main` at `8922859` (planned from `411328d`; the web lane's PR #41 merged in between, touching none of this slice's files). Lane: api. `docs/plans/stage-1-api.md` section 4; the index `docs/plans/stage-1.md`.

## Goal

The geography people choose from and Studio runs, the buyer's city, Mes zones and interests, and the command path every later write takes (T54). After it, the app lane can build B03 and B29 against `dev`, and the web lane S01's geography.

Sources: spec §2, §19, §25, §26, §28, §31; ux §04, §27, B03, B29, S01; T1, T6, T7, T9, T13, T15, T17, T19, T54, T55, T59, T60; ADR-004, ADR-031. No new dependency.

## The command path (T54)

`services/api/src/command.ts`, used by every write from here on:
1. **The receipt** (an operation that takes an `Idempotency-Key`): reserved first, under the caller's account, the operation and the key, with a SHA-256 of the method, the path and the body in canonical JSON. A key already stored with the same hash answers the stored answer, byte for byte; with another hash, IDEMPOTENCY_MISMATCH. A second request with the same key waits on the first's row and then reads its answer. A missing or malformed key is INVALID_REQUEST naming `Idempotency-Key`.
2. **The version** (`If-Match`), read under the record's lock.
3. **The locks**, in one order: the account, then the geography's lock (Stage 1's commands); T24's stock order joins with slice 6. The geography's lock is a transaction advisory lock (`lockGeography` in `services/api/src/command.ts`, key "monbro:g"), shared by a read that must not see a change commit midway, taken whole by a change.
4. **The clock**, sampled after the locks (T1).
5. **The policy**, asked of the authorization module again, with the object's facts (T6).
6. **The write**, with its audit event (a Studio change) and its outbox events (T55), in the same transaction.
7. **The receipt's answer**, stored, then the commit.

A refusal writes nothing, its receipt included, so a retry is judged afresh. Migration 0005 adds `idempotency_record`, `audit_event` (append-only: actor, action, target, reason, request id, time; it outlives the account, so no foreign key to it) and `outbox_event` (T55's fields: event id, type, aggregate and its version, `occurred_at`, correlation id, schema version, a payload of ids only, and `published_at` for Stage 5's dispatcher). Stage 1 writes events and sends nothing (FQ12).

## Migration 0005 (`0005_geography_commands.sql`)

- No row holds the geography's version: it is the history's greatest version, or 1 before any change (`geographyVersion`). Every Studio change raises it by writing its history row under the whole lock; `listZones` and `listStudioLocalities` answer it. (A one-row table was tried first and dropped: a fresh `dev` would then hold a row, and `ops dev-clock` moves the clock only on an empty database.)
- `geography_preview`: a Studio preview (operator, action, target, the impact counted, the version it was counted against, created and expiry instants). Previews last 10 minutes (this lane's choice; no source names one).
- `geography_change`: the history (spec §19: actor, reason, preview, effective time): action, target, reason, operator, the impact as previewed, the version after it, `effective_at`. Append-only, like `audit_event`: an update, a delete or a truncate is refused (`app.refuse_change`).
- `category` (id, name, parent, active) and `buyer_interest` (the buyer's interests). `category_schema` comes with slice 6.
- Row-level security on every table, with no policy (0001); `migrate` checks it.

## Routes

- **Public** (T19, the `everyone` audience): `listLocalities` (every locality, active first, then by name); `listZones` (an active locality's active zones by name, with the geography's version, read in one statement; an unknown or inactive locality is LOCALITY_NOT_ACTIVE naming `locality_id`); `listCategories` (active categories under active parents, parents first, then by name).
- **The buyer** (`self`): `getMe` reads the interests; `updateMe` sets them (each an active category, else NOT_FOUND naming `interest_category_ids`; an empty list clears them); `replaceMyZones` (`PUT /v1/me/zones`, `If-Match`): the account's row locked, then the geography's lock shared, the clock, the policy, the version; an inactive or unknown locality is LOCALITY_NOT_ACTIVE (`locality_id`), a zone inactive, unknown or of another locality ZONE_NOT_ACTIVE (`zone_ids`). It writes the city, `buyer_zone` and the version, and nothing else (T17); archived choices leave with the save.
- **Studio** (`studio`):
    - `listStudioLocalities` (admin, support): every locality and zone, active or not, with the version; `branch_count` is 0 until slice 4 makes branches.
    - `previewGeographyChange` (admin): the geography's lock shared, the clock; the target must be of the action's kind (else NOT_FOUND naming `target_id`); an action its target is already in (opening an open zone) is INVALID_REQUEST naming `action`, since the contract declares no other code here. The impact: buyers whose Mes zones hold the zone, or a zone of the locality; branches 0 and `affected_branches` empty until slice 4; open requests 0 until Stage 2.
    - `applyGeographyChange` (admin, `Idempotency-Key`): the receipt, the geography's lock taken whole, the version, the clock; another operator's preview, or none, is NOT_FOUND naming `preview_id`; an expired preview, a geography whose version moved, or an impact that counts differently now, PREVIEW_STALE. Then the target's `active`, the version raised, the history row, the audit event and a `geography.changed` outbox event; 201 `GeographyChange`, whose `by` is the operator's id and name.
    - `listGeographyChanges` (admin, support): newest first, by version; the cursor is the last change's id, opaque (an unknown one is INVALID_REQUEST naming `cursor`).
- A zone is open when it and its locality are active. Closing a locality leaves its zones' own state, so reopening it brings them back as they were. `Me` answers a chosen zone that isn't open in `archived_zones` (slice 2).

## Tests first

- `services/api/src/command.test.ts`: the canonical hash (key order, nested values), the key's format, the order of a replay, a mismatch and a refusal's rollback, over the test database.
- `tests/src/db/geography.test.ts`: 0005's constraints: history and audit refuse update, delete and truncate; a category's parent; an interest's account and category; receipts' columns stored together.
- `tests/src/geography/public.test.ts`: the three public reads, as a guest and signed in, with the geography's version; LOCALITY_NOT_ACTIVE; an inactive category or one under an inactive parent left out.
- `tests/src/geography/zones.test.ts`: `replaceMyZones`: the save, the version, the archived choice gone, each refusal, a change touching nothing but the city, `buyer_zone` and the version (T17), and the interests through `updateMe`.
- `tests/src/geography/studio.test.ts`: preview and apply for each of the four actions, with the impact; a replay byte for byte, a changed body (IDEMPOTENCY_MISMATCH), another operator's preview, an expired one (the fake clock past 10 minutes), a moved version and a changed count (PREVIEW_STALE); the history's page and cursor; the audit and outbox rows; a buyer's `Me` after a zone's archive and a locality's close (A14); two applies of one preview racing: one 201, one PREVIEW_STALE.
- **Privacy matrix**: a row per new route, as each role the world makes, with each state above that the matrix can make without moving its clock. The admin who applies the matrix's changes has its name on them, so that name is for Studio's admin and support, the history's readers (an `Operator`); support's and finance's names stay no one's. A zone's name is geography, which S01 lists whole to admin and support, while who chose which zone stays the buyer's: each buyer's own zone names stand in for that buyer's choices, planted for the buyer and for those two roles, and each buyer's id is planted for that buyer alone, so no answer to anyone else can name a buyer beside the zones they chose. The listing cells read their own localities, so no public answer carries a buyer's planted zone. Interests can't be planted the same way: categories are listed whole to everyone (`listCategories`), and the interests are read only on the buyer's own account (`account.own`). The harness gains a query per request and an audience per step (a preview made before an apply is scanned as Studio's). `projections.ts` and `scanner.ts` name the new schemas.

- **The geography's lock**: `tests/src/geography/places.ts` `whileLocked` holds it whole while a save, a preview or an apply waits on it, then commits a change: the save refuses the zone archived meanwhile, the preview counts the buyer who saved meanwhile, and the apply finds its preview stale. Each fails without its lock.

## What the reviews added

- A replay asks the command's policy again before it answers (`Receipt.mayReplay`), so a caller who lost access since gets the refusal (T6, T7); `tests/src/geography/command.test.ts`. A stored answer must never hold a restricted value as it is (a pickup code, a document's reference; T13): the first command that answers one stores it without.
- Names sort by `app.fr`, ICU's French, made by migration 0005, so `ci`, the session and `dev` agree whatever each database's own collation.
- The API refuses a body or query holding U+0000, which PostgreSQL's text can't keep, as INVALID_REQUEST naming its field (`services/api/src/app.ts` `nulField`), instead of a 500.
- Left for later, each in the api lane's "Next" (`docs/journal/api.md`, until ADR-037 the hub's section 1.2): a retention window for receipts with the worker's first jobs; the append-only tables owned by a role other than `monbro_app` (an ADR, as T15 names `monbro_app` the owner); per-role Studio whitelists once a route answers support or finance a schema with admin-only fields; a `public.read` decision with Stage 7's public pages; a category's depth bounded when slice 6 writes categories (the reads look only at the direct parent).

## `dev`

`db/seed/geography.sql`: Ouagadougou with Gounghin, Pissy, Ouaga 2000 and Patte d’Oie, Bobo-Dioulasso without zones, and the fixtures' five categories, by the contract fixtures' ids (geography ids are public, and the app's fixtures then match `dev`), synthetic and labelled (T60). Both localities start closed: the founder opens Ouagadougou from S01 once the web lane's slice 1 is on `dev`. After the merge, with the coordinator's claim on `dev`, `ops seed` from `main` once `ci` has passed.

## For the other lanes

- web: S01's routes are live after the merge; INVALID_REQUEST (`action`) for an action its target is already in; previews last 10 minutes; PREVIEW_STALE also when the impact counts differently at apply.
- app: the three public reads and `replaceMyZones` live after the merge; archived choices leave with the next save; interests take the categories' ids.
