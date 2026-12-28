#### 2026-12-28 12:33 UTC · app · app/st6-guided-terms · PR none

**Did:** Slice 12 of `docs/plans/stage-6-app.md`: « Dire mes conditions avec mes mots » on « Créer un Plan d'offre » (M13, `apps/mobile/src/screens/PlanDescribe.tsx`). One session and one message carry the shop's sentence (`src/pro/planGuide.ts`, `src/api/planGuidance.ts`), and the plan's three pages come back filled for it to check (`src/pro/planSaid.ts` `fillOf`, `src/pro/planDrafts.ts` `fillPlan`). PR #514's merge recorded: `a30119497`, 11:29 UTC on 28 December 2026, under the founder's message of 09:04 UTC and on the coordinator's go.

**Why:** ai §4.2, §13.1; T67 to T69. A shop writes about ten terms by hand; one sentence holds most of them. Nothing is published from it: the fields are the shop's own, the server checks each term, and only « Publier » publishes (T20, T67).

**Verified:** 2,115 tests of the app pass here: the words read and put on the pages, the whole step, the contract's examples and every page of the Lab. The whole suite is `ci`'s. Types, ESLint, Prettier and the copy lint pass. Two fresh reviews, one of privacy and the AI rules alone; every point corrected or answered (`docs/plans/stage-6-app-guided-terms.md`, "Review"). The contract on `main` (PR #519, `17c5b3136`) is the one the slice was built on, line for line. `main` after PR #514 (`a30119497`): `ci` 52285710051 and the `app` run 52285710075 passed, and `migrate` and `deploy-api` with them (deploy-dev 52285710036, 11:48 UTC).

**Not verified:** The live reading of a shop's sentence on `dev`, switched off there. TalkBack and VoiceOver on a phone. The pictures: the `app` run follows the push.

**Decisions and questions:** Agreed with the api lane: two prices or more, the first from 1 buyer, are the plan's whole list; otherwise each joins those on the page. « Tout de suite » clears a deposit already written.

**Next:** `ci` on this branch, then its PR.
