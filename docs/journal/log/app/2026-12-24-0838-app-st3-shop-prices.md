#### 2026-12-24 08:38 UTC · app · app/st3-shop-prices · PR #335

**Did:** Recorded PR #335: opened at `9a29065`, the founder assigned, watched; the shots of its `app` run read. Fixed what they showed: « Aucun prix à confirmer » lost « confirmer » at 200 % text. The title of every status and failure card (`apps/mobile/src/ui/Card.tsx`) keeps `Room` after its words, as rows and links already do. The Lab's M08 / Modifier un prix shows « 14 300 » as the field does.

**Why:** Android 15 breaks a line by the letters' ink and React Native measures it by their advances, so a last word can go undrawn (`docs/LIMITATIONS.md`, 2026-12-21). The words must be whole at 200 % text (T51, ux §29).

**Verified:** `ci` 51540746975 and the `app` run 51540746979 green on `9a29065`: 1,497 screenshots, 30 of them M08's, read at 390 and 320 points and 200 % text, F14 and F15 beside theirs. Against `main`'s at `296cce6`, only M04's four with « 2 prix à confirmer » differ, as meant, and one text cursor (B06). On this tree: 3,002 of the app's tests, three of them now expecting the room, and a new one for both cards; the type check, ESLint, Prettier.

**Not verified:** The fix on an emulator: this push's `app` run shows it. On `dev`: the server doesn't serve M08's two operations yet.

**Decisions and questions:** None.

**Next:** `ci` green on this commit, the new shots read, the PR's Evidence and Ready sections, the founder's card, the coordinator's go. Once merged, tell the api lane.
