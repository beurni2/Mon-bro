#### 2026-12-31 06:09 UTC · app · app/st6-mes-boutiques · PR none

**Did:** « Mes boutiques », the founder's specification of 31 December 2026, in the app (`docs/plans/stage-6-app-mes-boutiques.md`):
- Accueil has one entry to the shops; « Les boutiques » lists those of the buyer's zones (B36); a shop's page is redrawn, with « Suivre la boutique », « Les bons plans » and « Produits » (B31); « Mes boutiques » shows what changed at the shops followed, and the shops (B37).
- Espace Pro has « Mon audience » and « Mon QR code » (M24, M25).
- 32 Lab states, their inventory rows, ADR-100, FQ164.
- The journal records PR #592's merge (`a7b6e417b`, 03:41 UTC; on `main` `ci` 52895731029, `deploy-dev` 52895730932 and `app` 52895730995 passed) and the founder's own reservation of 3 pieces on `dev` at 04:12 UTC.

**Why:** The founder asked for it at 05:16 UTC, « very simple, easily understandable and navigable », and approved its drawing at 05:32 UTC without the row of four shortcuts; at 05:36 UTC they chose no phone number on a shop's page.

**Verified:** 302 of the 304 tests of the nine suites nearest the change pass (the two others are named below), and 38 more suites over the changed pages passed (3,642 of 3,646 tests, the four that described the former page corrected since). Types, lint and copy lint clean. Every new page read at 390 and 320 points and at 200 % in a browser.

**Not verified:** Against the server: its answers aren't in the contract yet, so their types are provisional (`src/api/shapes.ts`), and two tests of `tests/api-shapes.test.ts` (`getPublicStorefront`, `listMyFavourites`) fail until the api lane's branch is merged in. On the emulator, on a phone and on `dev`; TalkBack and VoiceOver. No independent review yet.

**Decisions and questions:** ADR-100; FQ164, with its defaults. It amends T62's « public general-purpose merchant listings », FQ52 and the storefront's « never its registered products »: the rulebook's lines change in their own PR.

**Next:** The api lane's contract merged in and the provisional types replaced; the independent review; `ci`, the pictures read; the founder's card.
