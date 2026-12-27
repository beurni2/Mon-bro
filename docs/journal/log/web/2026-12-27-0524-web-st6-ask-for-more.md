#### 2026-12-27 05:24 UTC · web · web/st6-ask-for-more · PR none

**Did:** Studio asks a shop again for the name, the phone number, the categories and the hours too (S03): eight of the contract's nine items, all but the zone.
- `apps/studio/src/verification.ts`: `ITEMS_OF` says what may be asked, of a shop and of one address; `ITEMS` is gone.
- The form's line says the zone alone can't be asked for yet.
- One row of the inventory updated.
- Records PR #449: merged on 2026-12-27 at `7e99bdf98` on the founder's decision card (04:46 UTC); main's `ci` (52058668425) and every job of its `deploy-dev` (52058668435) are green.

**Why:** Studio asked for four items only, since the app could send no other again (PR #442). The app lane's PR #448 (`a5f78965c`) sends eight.

**Verified:** 1598 unit tests; the browser tests of the shop's file and of an address's check on the mock; `tsc`, ESLint, Prettier, the copy lint. One fresh review: one thing to fix, the refusal's line, which still named an address, a photo and a document alone. Also corrected: the order and one address's list are now proven, and a file whose zone was asked for earlier is tested.

**Not verified:** On `dev`, with a real file: asking a shop is a decision only the founder makes there.

**Decisions and questions:** None.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
