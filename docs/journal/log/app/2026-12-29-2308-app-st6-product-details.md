#### 2026-12-29 23:08 UTC · app · app/st6-product-details · PR #580

**Did:** Took `main` in at `7dbf75f2e` (PR #582: the server of the shop's details, migration 0108; PR #579). The page's check of a note (`apps/mobile/src/pro/ProductPageFlow.tsx` `save()`) is now the server's own `holdsLink`, and the note goes as the server keeps it, through `tidyNote`: several empty lines are one, characters that show nothing are gone, and a note that shows nothing isn't one.

**Why:** ADR-092: a link is refused in a shop's words. The app knew only messaging and social links until `packages/domain` held the rest; now the shop hears of any link before anything is sent, by the same rule.

**Verified:** `app` run 52627336636 on `d70dede5e` passed; its 2,601 pictures against the run before's: only the pages with a recording differ, at 200 %, and « Enregistrement en cours » and « Écouter la boutique » are whole on Android. `tests/product-details.test.tsx` passed (40 tests), one of them failing when the check knows numbers alone; types, lint and the copy lint passed.

**Not verified:** A save against the server on `dev`; the microphone and the sound on a phone.

**Decisions and questions:** None.

**Next:** `ci` and the `app` run on this head, a fresh reading of the app against the server's part, an Expo Go link and the founder's card.
