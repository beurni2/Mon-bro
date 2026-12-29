#### 2026-12-29 01:21 UTC · app · app/st6-product-photos · PR none

**Did:** A product's own page shows its 1 to 5 photos, the main one first (`docs/plans/stage-6-app-product-photos.md`; `apps/mobile/src/ui/CatalogPhotos.tsx`): a pack's prices (B11), a Plan d'offre (B16), a search's first page (B06) and « Vérifier le produit vendu » (M07). Several are in a row under the name, small, with how many there are; a press opens one large in the sheet the shops' own photos open in, and « Photo suivante » goes round them. One stays where the frame has it, and opens too. Lists and cards keep the main one. Four Lab states. PR #522's merge recorded: `28521eb31`, 15:02 UTC on 28 December 2026, under the founder's message of 09:04 UTC and on the coordinator's go.

**Why:** The founder, on 29 December 2026: « also make it be a product can take 1-5 photos ». ux §03 asks for a gallery and a tap to see larger. The page loads small copies alone, and the sheet the one looked at (T52); each keeps « exacte » or « représentative » (T71).

**Verified:** The whole suite passed before the review's corrections (5,622 tests), and after them every file they touch did (2,248), with the photos' own (21). The copy lint and Prettier pass. With the server's contract laid over the branch for a check, then taken out again (`api/st6-product-photos` at `8b43123a1`): the types and ESLint pass, and the contract's « photos » examples go through the app's guards (`tests/api-shapes.test.ts`, 65). One fresh review before this push: ten points, all corrected or answered (the plan's "Review"). `main` after PR #522 (`28521eb31`): `ci` 52321443307, the `app` run 52321443243 and deploy-dev 52321443343 passed.

**Not verified:** The types on this branch alone: they need the contract on `main`, so this push's `ci` can't pass, and it's stopped; the push is for the `app` run's pictures. The app's pictures. A product with several photos on `dev`, or on a phone; TalkBack and VoiceOver.

**Decisions and questions:** Agreed with the api lane: `images` on the plan's page, a pack's prices and the entry read alone, never in a list; a plan's photos are those of the version it sells (T72). Built from components: the four states are named for the next handoff.

**Next:** The pictures read beside the frames; `main` taken in once the contract is on it; `ci`, then the PR.
