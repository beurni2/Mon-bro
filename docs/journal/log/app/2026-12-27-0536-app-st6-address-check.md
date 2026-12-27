#### 2026-12-27 05:36 UTC · app · app/st6-address-check · PR none

**Did:** The app's side of the check of one address (FQ146). An address added since the shop's file was sent opens, in Boutique, on its own page: what's to give (a photo of the front, a document), « Envoyer », what Studio asks for and its reason, being looked at, refused, then the shop's page once approved (`apps/mobile/src/pro/AddressCheckFlow.tsx`, `src/screens/AddressCheck.tsx`, `src/api/pro.ts` `sendBranchCheck`). Accueil's first line sends the owner to it; a member of the team reads that the shop isn't verified, never why. What's answered about a branch is now one piece used by both pages (`src/pro/branchAnswers.ts`), with the zone's picker, so that the file's page answers all nine things Studio can ask for. A shop approved by its own check names the shop from which the file is answered. 12 Lab states, their inventory rows, `docs/plans/app-address-check.md`. The journal records the merge of PR #448.

**Why:** The founder's « No, check it first » of 2026-12-27 01:24 UTC; spec §2, §18; ux §16; T1, T9, T13, T14, T20, T48, T52, T53, T54.

**Verified:** Types, ESLint, Prettier and the copy lint clean; `tests/address-check.test.tsx` (70), `send-again`, `api-cache`, `lab`, `pro` and `storefront`, all passed (293 in all). Two fresh reviews, one of them of privacy and access: 1 blocking finding and 8 should-fix, all fixed with a test each. 65 faults planted one at a time in the final code: 59 noticed by a test in the end, three led to simpler code, three are held by a second rule.

**Not verified:** On `dev`, or on a phone: only the mock's shapes and the tests' own server. The pictures are to come. Studio's side of the same check is on `main` (PR #449), and the two were not tried together.

**Decisions and questions:** None new. Two shops of one zone, one refused, look the same in « Changer de boutique »: `GET /v1/me/pro` doesn't say which; asked of the api lane.

**Next:** `ci`, the PR, its pictures read, the founder's card, the coordinator's slot. PR #451 goes first; `main` is merged in after it.
