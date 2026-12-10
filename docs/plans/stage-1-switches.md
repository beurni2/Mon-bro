# Stage 1, api lane: feature switches, and Studio's merchants and operators (`api/st1-switches`)

Written on 10 December 2026 by the api thread, after the staff PR (#75, `cd20e1d`) went live on `dev` (deploy-dev run 48617900685: migration 0012 applied, the Supabase probe's 65 checks passed). It's slice 7's second PR (`docs/plans/stage-1-api.md` section 8; the first was `docs/plans/stage-1-staff.md`). The web lane's S14 waits for it on `dev`: its pages are built on the mock (`apps/studio/app/(studio)/parametres/interrupteurs/`).

## 1. What it builds

- **Migration 0013** (`db/migrations/0013_switches.sql`), expansions only (T59):
    - `app.feature_switch`: a feature's state at one scope (the contract's `FeatureSwitch`): its key (the five of `FeatureKey`), its scope (`locality`, `zone`, `merchant`, `branch`), the scope's row by a foreign key in the one column its scope names (`locality_id`, `zone_id`, `merchant_id` or `branch_id`) and again as `scope_id`, whether it's on, its version (1 when made, one more at each change), and when it was made and last changed. One per key and scope. Kept, never deleted (spec §26): a change flips `enabled` and raises the version by one, and nothing else about it ever changes (a trigger).
    - `app.feature_switch_preview`: a switch previewed in Studio, for the operator who made it, until it expires: what it asks, the switch's version it was counted against (0 when there's none yet) and the impact it counted.
    - `app.feature_switch_change`: the history (spec §19: actor, reason, preview, effective time; S14's audit trail and rollback path): one per preview and per switch version, with the scope's name and, for a branch, its zone as they were (T59: the record keeps what was shown, `FeatureSwitchChange.scope_name`). Append-only; the operator has no foreign key, so the history outlives the account.
    - `app.feature_available(key, branch)`: whether a feature is open at a branch (the contract's `FeatureScope`): its locality's switch on, and no switch off on its zone, its merchant or itself. A locality with no switch is closed; a narrower scope with none closes nothing. Later stages' routes and matching ask it through `decide` (T6); nothing in Stage 1 offers a switchable feature yet.
    - `app.branch_suspended(branch)`: Stage 1's suspended branch (`docs/plans/stage-1-api.md` section 8): every one of the five features switched off at the branch or at its merchant. No new activity; existing access kept.
    - `app.fold(text)`: text as the API folds it (`services/api/src/catalog-text.ts` `fold`: no case, no accents, runs of anything else one space), for searching business names.
    - The audit trail's and the outbox's checks take the new action, target types and event (`feature_switch.on`, `feature_switch.off`; `merchant`, `branch`; `feature_switch.changed`).
- **The routes** (`services/api/src/studio-switches.ts`), all Studio admin's (the contract's `studioRoles`; anyone else FORBIDDEN before anything is looked up, T7):
    - `listFeatureSwitches`: every switch set, by feature in the contract's order, then from the widest scope to the narrowest, then by the scope's name; each with the scope's name now, and a branch's zone (`scope_zone`).
    - `previewFeatureSwitch`: the switches' lock shared; the clock; the scope looked up (none of that kind with that id: NOT_FOUND naming `scope_id`); paid joins turned on outside `dev`: PAID_JOINS_LOCKED (T44; no partner's evidence can be recorded before Stage 6, so the API has no other test yet); a switch that already reads as asked (a set one in that state, or none where none already means it: off at a locality, on at a narrower scope): INVALID_REQUEST naming `enabled` (the web lane's "Changement déjà en place", agreed on 2026-12-09); otherwise the impact counted and the preview written, for ten minutes, as geography's are.
    - `applyFeatureSwitch` (idempotent, T54): the receipt; the switches' lock whole; the clock; the policy; another operator's preview, or none, NOT_FOUND naming `preview_id`; paid joins turned on outside `dev` again PAID_JOINS_LOCKED; expired, or the switch's version moved since, or the impact counting differently now (the error's own words: "what it counted changed since"), PREVIEW_STALE; otherwise the switch made or flipped, the history row, the audit event and an outbox event together. 201 `FeatureSwitchChange`.
    - `listFeatureSwitchChanges`: newest first, paged by the change's id.
    - `listStudioMerchants`: every merchant, by business name in French order then id, each with its branches by name (`BranchRef`); `q`'s words each start a word of the folded business name ("awa" finds "Maison Awa", "electro" finds "Wend Électronique"). Nothing of a merchant's verification, owner or staff.
    - `listStudioStaff`: every account with an active Studio role: its roles, its name if it has one, its number's last two digits (T13), whether its second factor is enrolled, and its last Studio sign-in (its newest Studio session's start).
- **The impact** (`Impact`): the branches the switch reaches (in the locality, in the zone, of the merchant, or the one branch); the buyers whose Mes zones hold a zone with one of those branches, or, for a locality or a zone, the zone itself (a switch at a locality reaches every buyer there, with or without a branch yet); open requests none until Stage 2.
- **The storefront's standing** (`getStorefrontPreview`, `PublicStorefront.standing`): closed when the branch is suspended (`app.branch_suspended`), as when its zone or locality is closed; still published (the contract: "an existing link still explains it and offers nothing").
- **The projections:** `studio` gains `FeatureSwitchList`, `FeatureSwitch`, `FeatureSwitchPreview`, `FeatureSwitchChange`, `FeatureSwitchChangePage`, `StudioMerchantPage`, `StudioMerchant`, `StudioStaffList`, `StudioStaffMember`. The scanner's copies match.
- **No seed.** As with Ouagadougou in S01, the founder opens the features from S14 on `dev`; paid joins stay off there unless the founder turns them on (`docs/plans/stage-1-api.md` section 8). A migration writes no row (0005's note on `ops dev-clock`).

## 2. Tests first

- `tests/src/db/switches.test.ts`, the database's backstops and rules: one scope column per switch, matching its scope and `scope_id`; a key and a scope from the contract's lists; a change flips `enabled` and raises the version by one, and nothing else changes; no delete, no truncate on switches or history; the history never changes; `feature_available` through every combination (no switch; the locality's on; then off at the zone, the merchant, the branch; on at a narrower scope under a closed locality); `branch_suspended` (four off isn't; five off at the branch is; some at the merchant and the rest at the branch is; one turned back on isn't); `app.fold` against the API's `fold` on the same texts.
- `tests/src/studio/switches.test.ts`, against Postgres with the fake clock:
    - who: admin; support and finance FORBIDDEN; an app session FORBIDDEN; a guest UNAUTHENTICATED;
    - the list's order and names, a branch with its zone, and a renamed branch read with its new name while the history keeps the old;
    - previews: each scope; an unknown scope id, and a zone's id given as a locality's, NOT_FOUND; each no-op INVALID_REQUEST naming `enabled`; the impact at each scope; ten minutes; nothing written but the preview;
    - paid joins on with a `prod` app: PAID_JOINS_LOCKED at the preview, and at the apply of a preview made on `dev` (the same database), nothing written; off allowed;
    - applies: the switch made at version 1, then flipped at 2; the history, the audit event and the outbox event; the replay byte for byte; IDEMPOTENCY_MISMATCH; another operator's preview NOT_FOUND; expired (the fake clock); a version moved by another change; a branch added to the zone since; a clock set back before the preview was made; **races with real connections**: a change committing while an apply waits on the switches' lock (`places.ts` `whileLocked`), then PREVIEW_STALE; one preview applied twice at once under two keys, one change and one PREVIEW_STALE; a preview that waits for a change holding the lock, counted after it;
    - `listFeatureSwitchChanges`' order and paging, an unknown cursor INVALID_REQUEST;
    - the storefront's standing: closed once the branch is suspended, and once its merchant is; verified, or restricted, again once one feature is back on at both scopes;
    - `listStudioMerchants`: words, accents, paging, branches with zones, an unknown cursor;
    - `listStudioStaff`: roles together, a revoked role gone, the enrolled flag, the last sign-in, no whole number.
- **The privacy matrix** (`tests/src/privacy/`): `staff.suspended_branch` leaves `PENDING`: a manager at a fourth branch of the world's merchant, in the open zone, with every feature switched off there. Cells in every row; rows for the six routes; the suspended branch's own states in `getBranch`, `updateBranch` and `getStorefrontPreview` (existing access kept). Its name and id are sentinels for the owner, its manager and Studio's admin (the switches' list and history, `listStudioMerchants`); an operator's name for Studio's admin (`listStudioStaff`).

## 3. Decisions and risks

- **One lock for every switch** (`services/api/src/command.ts` `lockSwitches`, an advisory lock like the geography's): switches change rarely and only by Studio's admin, and one lock makes the history's order the order of commits, so a page never skips a change that commits late. Nothing else is taken after it, so it joins no lock order (T24).
- **A switch's scope by foreign key,** so a switch can't name a missing place or shop; the history keeps names, not keys, so it outlives anything.
- **Stage 1's suspended branch is five switches,** not a status of its own: S14's switches are per feature, and enforcement records after approval come in Stage 8 (`docs/plans/stage-1-api.md` section 8). A suspended branch keeps its stock, its staff, its catalog proposals and its fiche: those aren't the five features, and existing access is kept (A14).
- **No new FQ.** The impact's buyers for a merchant or a branch (those whose Mes zones hold one of its branches' zones) is a count's definition, said in the plan and the code.
- **The impact counts what the switch reaches,** not only where a feature's availability would change (the second review's finding 3): the contract's `Impact` is shared with geography's previews, which count reach, and names its buyers "whose Mes zones it touches". A preview that would change nothing already answers INVALID_REQUEST `enabled`.
- **The history is tied to its preview** (after the reviews): a foreign key, and a trigger that refuses a change that isn't its own operator's preview of that switch and state, at the version after the one it counted, while it held (`app.check_change_preview`); previews never change (`feature_switch_preview_kept`). So the history's rows and the previews they name stay together.

## 4. Not in this slice

- **T44 at the reads:** `app.feature_available` answers from the switches alone, whatever the environment. Stages 2 to 7's routes ask it through `decide`, which must refuse `paid_joins` outside `dev` whatever a switch says until a partner's evidence exists (the first review's finding 2); the API refuses turning them on there today.
- **Reasons and T13:** a switch's reason, like a geography change's and a merge's, is checked for length only (`app.is_reason`) and read by Studio's admin alone. Whether reasons should refuse a phone number, as published text does (`holdsPhoneNumber`), is for all of Studio's reasons at once, before `prod`.

Studio roles granted and removed from S14 (the `ops` workflow's staff-grant script does it, the contract's `listStudioStaff`); switches by payment network (T44, with the partner); the routes that offer the features (Stages 2 to 7), each asking `feature_available` through `decide`; buyers' recovery path when a zone closes or a branch is suspended (A14's transactions, Stage 2).

## 5. What the reviews added

Two fresh reviews of `c874af0` (`ci` green there, run 48627331322): privacy and security, no high or medium, 4 low and 3 nits; general and concurrency, no high or medium, 5 low and 4 nits. Fixed in the next commit unless answered here.

- Privacy 1 (a stored change that turned paid joins on, replayed where they're locked, answered 201): `applyFeatureSwitch`'s `mayReplay` asks T44 again; `tests/src/studio/switches.test.ts`'s T44 test replays a planted receipt under a `prod` app (`@monbro/api/testing` `requestHash`).
- Privacy 2 (`feature_available` has no T44 backstop): answered, section 4; the T44 audit row says so.
- Privacy 3 (the suspended branch had states in three rows only): states in `listBranchStock`, `listStockMovements`, `recordStockMovement`, `proposeVariant` and `inviteStaff` (its manager and the owner allowed, everyone else as before); the manager's grant id is the suspended branch's staff's (`world.ts`).
- Privacy 4 (operators' names open to the admin in every answer): a sentinel can name the only operations its readers see it in (`Sentinel.onlyIn`, `scanner.ts`); support's, finance's and a cell's staff member's names only in `listStudioStaff`; `scanner.test.ts` proves an `onlyIn` sentinel elsewhere is a finding for every role.
- Privacy 5 and 6 (a preview could change; the history wasn't tied to its preview): section 3, "The history is tied to its preview"; `tests/src/db/switches.test.ts` "is its own operator's preview applied while it held, and a preview never changes"; the API reads a clock set back before the preview as PREVIEW_STALE, never reaching the backstop.
- Privacy 7 (reasons and T13): answered, section 4.
- General 1 (a `q` of punctuation listed every merchant): nothing matches it, after the policy, as in the catalog's search; tested.
- General 2 (the audit event didn't name the feature): its target is the switch (`feature_switch`), which names the key and the scope; migration 0013's target types drop `merchant` and `branch`.
- General 3 (the impact counts reach): answered, section 3.
- General 4 (the world planted switches before staff grants, the removal locks the other way): planted after the grants.
- General 5 (tests thinner than the plan): the plan's section 2 says what's built; a restricted shop's standing, the preview kept, and merchants of one name paged by id added.
- Nits: `lockSwitches`'s comment says what follows it; the switch's update checks its version again; numbers in the merchant search match whole, as the catalog's do (said in `listStudioMerchants`'s comment); previews stay with the history rows that reference them, so the tests' removal leaves both.

