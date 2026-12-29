#### 2026-12-29 05:51 UTC · app · app/st6-plans-redesign · PR #553

**Did:** The shop's own field « Prix de départ · facultatif » in M13, now that the server takes it (`main` at `6fba8fb62`, PR #552, taken in by the merge before this commit). `starting` in `src/pro/planForm.ts` goes as `starting_xof`; its two refusals name the price it's judged by; a draft kept without the field is read as having none (`src/pro/planDrafts.ts`). « Voici ce que l'acheteur verra » and the shop's own plan (M14) have it crossed out; « Refaire un plan » takes it up. `src/api/shapes.ts` refuses one that isn't above the highest price; the kept cache starts afresh (`BUSTER` "17"). A refusal of a draft says « plus en vente » only when it's about the product.

**Why:** The founder's ask of 04:37 UTC on 29 December 2026 (« i want people to the 15000 F as the original starting price ») and their answer at 04:40 (its normal price, up to double: FQ154). Without the field, only a plan from before could show one.

**Verified:** 262 tests of the form, its drafts, its words, the shop's plan and the answers' shapes pass; the whole suite (5,680) passed with the field before the review's corrections. Types, lint and copy lint pass. The pictures of `357d4fd25` (`app` run 52453552062) read at 390 and 320 points and at 200 % text: against those of `f16e6cfff`, only Accueil, the Plans d'offre and the shop's plan pages changed. A fresh review of the field: five points, corrected (`docs/plans/stage-6-app-redesign.md`, « Review »).

**Not verified:** The pictures with the field: this push's `app` run. The field against `dev`, until its deploy with PR #552 ends.

**Decisions and questions:** The words a shop says out loud never fill the starting price; when they name it, the prices heard are left to the shop. The api lane is asked to read « prix de départ » apart from the first price.

**Next:** `ci` and the pictures of M13 and M14, the PR's text, then the founder's approval at the head and the coordinator's slot.
