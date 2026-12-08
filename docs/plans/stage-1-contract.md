# Stage 1, api slice 2: the contract's gaps

Branch `api/st1-contract`, from `main` at `d72954b`. Lane: api. `docs/plans/stage-1-api.md` section 3; the index `docs/plans/stage-1.md`.

## Goal

Close the gaps the web and app lanes found in the contract before they build Stage 1 on the mock, so that neither keeps a shape of its own: one proposal's read, one code per cause where STATE_CONFLICT had several, the switches' scope names and a merchant picker, the API's environment on Studio's overview, the buyer's archived zones, and a branch's public storefront preview. The two operations the API already serves that gain a field (`getMe`, `getStudioOverview`) serve it in this slice, so `dev` keeps matching the contract.

Sources: spec §2, §18, §19, §28, §29, §32 and A14; ux §01, §27, M20, W03, S02, S14; T7, T9, T13, T17, T22, T44; ADR-004, ADR-031. Handoff 1's F56 (`design/reference/claude-design/handoff-1/editable/F56-s14-interrupteurs.html`) and handoff 2's items 29, 35 and 44.

No new dependency. TypeBox 1.4.8 and Prism 5.16.0, as `packages/contracts/package.json` pins them.

## The changes

1. **`getStudioCatalogProposal`**, `GET /v1/studio/catalog-proposals/{proposal_id}`, admin (as the list), answering `StudioCatalogProposal`. For Studio's deep links (ux §01). `StudioCatalogProposal` gains the decision, each field present once decided: `variant` (made or matched), `reason`, `decided_at`, `decided_by` (an `Operator`). `decideCatalogProposal` answers the same `StudioCatalogProposal`, not the shop's `CatalogProposal`, as `decideVerification` answers `StudioVerification`: Studio reads one shape, and the shop's schema stays the shop's.
2. **Three codes**, each 409, each with its message in `packages/contracts/strings/shared.errors.json` (neither tu nor vous):
    - `PREVIEW_STALE` (`applyGeographyChange`, `mergeVariants`, `applyFeatureSwitch`): "Cet aperçu n’est plus à jour. Refaire l’aperçu avant d’appliquer." (this lane's default for handoff 2's S01 / Aperçu périmé, whose brief describes the state in English; revisited when its frame arrives);
    - `UNITS_COMMITTED` (`previewVariantMerge`, `mergeVariants`; T22): "Fusion impossible tant que des unités sont réservées ou allouées à un Plan d’offre." (this lane's default for handoff 2's S02 / Fusion bloquée, with FQ30's default "Alloué au Plan d’offre"; revisited with the frame and FQ30's answer);
    - `PAID_JOINS_LOCKED` (`previewFeatureSwitch`, `applyFeatureSwitch`; T44): "Activation bloquée. Le partenaire et les preuves requises doivent être validés." (F56's own words).

    STATE_CONFLICT leaves those five operations and stays where a record is already decided or in the wrong state (`decideCatalogProposal`, `decideVerification`, `submitVerification`, `recordStockMovement`'s merged variant, the staff grants, the second factor's enrolment). Its description drops "a preview that's out of date".
3. **`scope_name`** on `FeatureSwitch`, `FeatureSwitchPreview` and `FeatureSwitchChange`: the scope's own name (a locality's or zone's, a merchant's business name, a branch's name), and **`scope_zone`** with a branch, so Studio shows "<name> · <zone>" from its own strings, as with every `BranchRef` (T47). On the switch and its preview, the name now; on a change, the name when it was made, kept with the audit record (T59). Studio's audience only. **`listStudioMerchants`**, `GET /v1/studio/merchants?q=`, admin (S14 is the admin's), a page of `StudioMerchant` (id, business name, branches as `BranchRef`), by name. Its route is slice 7's.
4. **`environment`** on `StudioOverview`: `dev` or `prod`, the API's own (ADR-004), so Studio can say paid joins are simulated on `dev`. The API reads it from `Deps.environment`, which `server.ts` sets from `MONBRO_ENV`, the value the clock was prepared with.
5. **`archived_zones`** on `Me`: the zones the person chose that are no longer open for new activity, because Studio archived the zone or closed its locality (spec §2: "offer affected users replacement choices"; A14). `zones` keeps only the open ones, and `profile_complete` needs one open zone, so it turns false again when the last open one is archived or the city closes: the app then asks for a city and zones again (B03, as F14 / Localité inactive and F15 / Aucune zone show), and offers replacements in Mes zones (B29) while another zone is open. They leave the list when Mes zones are next saved (`PUT /v1/me/zones`, slice 3), which takes only open zones. A field on `Me`, not on the shared `ZoneRef`. No frame draws an archived zone in Mes zones (F16 doesn't), so the app lane writes that state into a handoff (T50). B29 / Récupération nécessaire (F18) is account recovery, which has no route yet (the app lane's plan), not this. `docs/plans/stage-1-api.md` section 3 item 5 is corrected to say so.
6. **`getStorefrontPreview`**, `GET /v1/branches/{branch_id}/storefront-preview`, for the owner or a manager there (M20 / Aperçu public), answering `StorefrontPreview`: `storefront`, a `PublicStorefront`; `published`, whether guests can open it (false until the merchant's verification is approved; until then the storefront shows how it will read once approved); `server_time`. `PublicStorefront` is the whitelist W03 serves from Stage 2 (spec §18: verified branch information, "publish the specific verification achieved"; later stages add their sections): its opaque `public_id` (`/boutique/<public_id>`, docs/TECH-DESIGN.md section 7; T16), the business's name, the branch's name, locality, zone, address, landmark, hours, photos as `StorefrontPhoto` (the public derivative's URL and size, without the shop's photo id), the merchant's `category_ids` (F42 names them), and `standing`: verified (F42's "Boutique vérifiée · Adresse et façade examinées": an approval examined both, since the verification requires them), restricted, or closed (zone or locality closed, branch or merchant suspended; a closed branch stays published so an existing link explains it, spec §21). Never a phone, a member of staff, a document, a verification's correspondence, or the merchant's or branch's own id. The shop's free text there (business name, branch name, address, landmark) refuses phone numbers where it's written, since no number may appear on a public page (T13): the merchant and branch writes say so, and slice 4 builds and tests it. Its route is slice 4's. The app reads it rather than keeping a whitelist of its own (T9). (W03 is the public storefront, ux §27; the app lane's plan says W04, the public buying plan.)

## Tests first

In `packages/contracts/src/contract.test.ts`:
- 55 operations;
- the previews' codes: `PREVIEW_STALE` on the three applies, `UNITS_COMMITTED` on the merge's two, `PAID_JOINS_LOCKED` on the switch's two, and none of the five lists STATE_CONFLICT;
- `PublicStorefront`'s fields are exactly the list above, with no phone, no staff and no document (T9);
- `Me` carries `archived_zones` beside `zones`, both lists of `ZoneRef`;
- the switch schemas carry `scope_name`, and `StudioOverview` `environment`.

The tests that every operation has an example, every error its message and example, every answer open and no unknown key, run on the new operations as on the others. `mock.test.ts` reads every GET from Prism, the three new ones included.

In the API and the database tests:
- `services/api/src/authz/projections.ts` and `tests/src/privacy/scanner.ts` name `Me.archived_zones` and `StudioOverview.environment`;
- `tests/src/identity/me.test.ts`: an archived zone, and a zone in a closed locality, move to `archived_zones`, and `profile_complete` turns false with no open zone;
- `tests/src/identity/studio.test.ts`: the overview says `dev`;
- `services/api/src/routes.ts` plans the three new operations, which `app.test.ts` checks.

Studio's smoke tests (`pnpm --filter @monbro/studio test:smoke`) run before the push: they use `getStudioOverview`'s `pilot` and STATE_CONFLICT for the enrolment only, which stay.

## For the other lanes

Sent through the coordinator once the PR opens:
- web: the five operations' new codes; `decideCatalogProposal`'s new answer and the decision on `StudioCatalogProposal` (`reason` with an accept or a match is an audit note the shop never sees); `scope_name` and `scope_zone`; `environment`; `listStudioMerchants`;
- app: `archived_zones`, and `profile_complete` now false when no chosen zone is open (B03 again), with the archived-zone state for a handoff; `getStorefrontPreview` for M20 (W03, not W04), with `standing` and `published`; the phone-number refusal on the merchant and branch forms (INVALID_REQUEST naming the field).

## Review

Two fresh reviews of `8153090` (general; privacy and security): no high finding.
- **General, 2 medium:** the storefront couldn't carry F42's verified line, the categories or a restricted or closed state (now `standing` and `category_ids`); `profile_complete`'s new meaning and the archived-zone state, unsaid to the app lane and with no frame (now said here, and the app lane's handoff).
- **General, 6 low:** the journal's stale "Next" step, its stage line and test counts, and the index's "B29's recovery" (fixed); "engagées" beside FQ30's "allouées", and the two messages credited to handoff 2 (now this lane's defaults, with FQ30's word); `reason` on Studio's proposal (now says when the shop reads it, and the shop's `CatalogProposal.reason` says rejected only); `scope_name` joining copy and its audit meaning (now `scope_zone`, and a snapshot on a change); `getBranch` still said Stage 7 (fixed).
- **Privacy, 2 medium:** a suspended branch had no place in the storefront's rule (now `standing` closed); the matrix never saw an archived zone, and both buyers shared their one zone (the world now plants each buyer an open and an archived zone of their own, named as sentinels only they may see; with `getMe` changed to read the whole city's zones, the matrix fails on all four).
- **Privacy, 3 low:** the photo id and no `public_id` on the public shape (now `StorefrontPhoto` without an id, and `public_id`); the test pinned only the top level (now every nested field); phone numbers typed into the storefront's free text (refused where written, said in the writes' descriptions, built and tested in slice 4 with a planted phone in an address).
- **Answered:** a closed-locality state in the matrix: both world buyers share one city, and closing it would close it for every row; `tests/src/identity/me.test.ts` covers it against the API.
