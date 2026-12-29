#### 2026-12-29 22:17 UTC · api · api/st6-shop-details · PR none

**Did:** The server of ADR-092: migration `0108` (a set of details for each change, tied to a registration; an offer's version names the one it was sent with; reports; a recording among the uploads); `product-details.ts` (what each reader is told, what a save keeps), `shop-details.ts` (the four operations of a shop and its buyers), `authz/shop-details.ts` (who may hear or report), Studio's four in `studio-moderation.ts`, and `media/sound.ts` (a recording written again with its sound alone). `holdsLink` and `tidyNote` are in `packages/domain/src/text`, for the app too. T24's order gains the details.

**Why:** the founder, on 29 December: let a shop « put other details he want to tell the buyers or add an audio recording option […] so buyers can tap and listen », shown at once.

**Verified:** in the session, on Postgres: `tests/src/catalog/shop-details.test.ts` (35: each save and refusal, two at once, who hears one at each moment, reports, Studio's decision), `tests/src/db/shop-details.test.ts` (8), the offers', prices', uploads' and upgrade's own; `services/api/src/media/` and `packages/domain/src/text`; the whole privacy matrix and leak scanner, with the eight operations' rows. The five tests written for the review's points fail over the code before it. A second fresh reader read the corrections: the locks and the trigger hold; the address check refused ordinary sentences and prices (« Bon état.Ci dessous les tailles », « 5000.fr »), corrected with those as tests (`packages/domain/src/text/contact.test.ts`).

**Not verified:** nothing on `dev`, and no recording from a phone yet: the app's pages come next.

**Decisions and questions:** ADR-092 has an update line (T24's order). FQ157 stands on its default.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then tell the app and the web lanes.
