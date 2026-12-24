# Stage 3, api slice 3: the packs followed in Le Prix du Jour

`api/st3-followed-packs`, under `docs/plans/stage-3-api.md` section 5 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md` section 1. Its sources: cat §2.2, §9.1, §9.3; ux §27 (S02); spec §6, §19, §26; T1, T6, T7, T8, T9, T24, T54, T57, T59, T64, T66, T72; ADR-071.

It serves three operations, all Studio's administrators' alone (`services/api/src/daily-packs.ts`): `followDailyPack`, `previewDailyPackStop` and `stopDailyPack`; and what other Studio reads say of a followed pack: `StudioCatalogEntry.daily_pack`, `listStudioCatalog`'s `followed` filter, and `daily_pack` in an archive's and a merge's previews. No buyer or shop sees anything of it yet: that's slices 4a and 4b.

## 1. The tables (migration 0049)

- **`app.daily_pack`:** the packs followed now, one row per variant: the variant, since when, and the change that started it. It's the row a confirmation will share and a stop takes whole (ADR-071).
- **`app.daily_pack_change`:** every start and end, append-only: `followed`, `stopped`, `archived` or `merged`, with who, when, the reason and, for a stop, its preview. A trigger keeps the two tables telling the same story: a pack can't be started twice or ended when it isn't followed, and only an active variant (its Stage 1 row, neither archived nor merged) can be followed. The rest of what can be followed is the API's rule (section 2).
- **`app.daily_pack_stop_preview`:** what the operator saw before stopping, for ten minutes, as an archive's preview is kept; a stop names a preview of the same variant.
- **`app.variant_merge_preview`** gains what the duplicate's pack had when the merge was previewed (`source_daily_pack`), null when it wasn't followed; previews made before this migration read as not followed.
- The audit takes `daily_pack.follow` and `daily_pack.stop`, each with its reason; the outbox `daily_pack.followed` and `daily_pack.ended`, with ids alone (T55), which nothing consumes before alerts (slice 7).
- **`app.catalog_suggestion.feature`:** where the buyer suggested a missing product from (section 6).

## 2. Which variant can be followed

One pure rule, `packGaps` in `services/api/src/daily-pack-rules.ts`, read by the entry's page, the list and the command, so they can't disagree:

| Gap | When |
|---|---|
| `unpublished`, alone | never published, archived or merged: nothing else is judged, since a draft may still change |
| `attribute`, one for each | the category's latest published schema requires it and the published version doesn't state it |
| `model_or_size` | branded, with neither a model nor a net content |
| `size` | generic, without a net content |
| `new_condition` | the entry isn't sold new (FQ108's default) |

- It judges the **published** version, never the draft: that's what buyers and shops read.
- A followed pack has no gap to show, whatever its category requires since: a schema that asks for more later doesn't stop a comparison already running, because what identifies the pack hasn't changed (T64).
- Following isn't refused for want of shops: a pack is followed before any shop has registered it, as the pilot will.

## 3. The commands

**`followDailyPack`** (`Idempotency-Key`, `If-Match` on the entry). Locks, in ADR-071's order: the variant `FOR SHARE`, so no merge or archive ends it meanwhile; then the entry, whose version moves, so two follows at once wait for each other there (a pack not followed has no row to lock); the clock after them. Then the policy, the version, and the rule. A family, a variant with a gap, or one already followed answers STATE_CONFLICT. It writes the change, the pack's row, the entry's version, the audit and the outbox event.

**`previewDailyPackStop`** counts and keeps; it locks nothing. A variant that isn't followed answers STATE_CONFLICT; one that isn't there, NOT_FOUND naming `variant_id`.

**`stopDailyPack`** (`Idempotency-Key`). Locks: the variant `FOR UPDATE`, as an archive takes it, so no registration moves while it's compared; the pack's row `FOR UPDATE`; the entry. An expired preview, a pack stopped or started again since, or a different number of registrations answers PREVIEW_STALE; another operator's preview, NOT_FOUND. The pack's row goes; nothing else is written to: registrations, requests, offers and reservations stay as they are (T72).

**The entry's version moves** with each, as the contract says. An archive's preview names the entry's version, so one made before a follow or a stop is stale.

## 4. An archive and a merge end it too

- **An archive** of a followed variant deletes its row and writes an `archived` change with the archive's operator and reason. The pack's row is locked after the variant's and before the entry's.
- **A merge** does the same for the duplicate (`merged`). The pack it joins keeps its own state: if it's followed, the shops moved to it confirm there; if not, nothing is compared, and the preview's count shows what ends.
- **The API's version before this one** knows nothing of these rows, so the migration's check refuses, whole, an archive or a merge of a followed variant there: a moment's 500 on an old Machine during a deploy, or after a rollback until the pack is stopped. Nothing is written by halves.
- Both previews carry `daily_pack` when the entry, or the duplicate, is followed, and applying one compares its registrations.

## 5. What it counts

`DailyPackUse.registrations` is the active registrations of the pack sold new: the shops whose price list will hold it. `prices` comes with slice 4a, `price_inquiries` with slice 5 and `price_alerts` with slice 7; until then each is absent, as the contract says.

## 6. A product suggested from Le Prix du Jour

The app lane asked for it (24 December): « Proposer ce produit » also stands in Le Prix du Jour's search, and each feature's page speaks only of its own (T66). So `suggestCatalogProduct` takes an optional `feature: "daily_prices"`, kept as sent and read back by its buyer and by Studio; absent, the suggestion is Trouve-moi ça's, as every one made before. Studio's correction and the buyer's later answers can't change it, and `answerCatalogSuggestion` doesn't take it. For Studio it says to follow the pack once it's published.

## 7. Tests first

- `services/api/src/daily-pack-rules.test.ts`: each gap, their order, a draft never judged, a followed pack without gaps.
- `tests/src/catalog/daily-packs.test.ts`, through the API on Postgres: a pack followed, read back in the entry and the filtered list, stopped from its preview and followed again, each with its audit, outbox event, change and version; each refusal (a family, a gap, followed already, an old version, no key, a role that isn't an administrator, a preview expired, another's, stale by a registration, applied twice); the same key again, and with another body; an archive and a merge ending it, and their previews; the pack kept across a new published version and a schema that requires more.
- The races on real connections: two follows at once, one wins; a follow against an archive and against a merge, so none leaves an archived or merged variant followed; a stop and a registration, each first in turn; a stop and an archive, so a following ends once; and an archive written past the API's locks, which the database's own check waits for.
- The privacy matrix: the three routes for every role; the reasons read by Studio's administrators alone.
- `tests/src/db/daily-packs.test.ts`: what 0049 refuses whatever the API sends: changes out of order, a stop without its preview, a pack's row without its start or left after its end, an archived variant followed, a stop from another pack's preview, a change rewritten or deleted, a preview rewritten.
- `tests/src/catalog/suggestions.test.ts`: the feature kept, read back, refused in an answer, absent for Trouve-moi ça.
- The migration on a database that already has 0048's data (T59), as the deploy runs it.

## 8. On dev

Once it's live, an administrator follows a pack from S02 when the web lane's `web/st3-followed-packs` is there. Following on `dev` is the founder's to do in Studio; the api lane follows none itself.
