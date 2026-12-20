#### 2026-12-19 08:23 UTC · app · app/st2a-offer-guidance · PR none

**Did:** Recorded PR #219's merge: squash-merged as `1f4bc82` at 06:37 UTC on 2026-12-19 at the founder's approval of `f001401` by decision card (06:36 UTC) and the coordinator's go; `main`'s `ci` 50455317936, `deploy-dev` 50455317918 and `app` 50455317942 passed on it. Built Stage 2A slice 6 on the fake API (`docs/plans/stage-2a-app-offer-guidance.md`): a new offer's composer opens a `merchant_private_offer` session for the branch and the lead (`src/api/offerGuidance.ts`, `src/pro/offerGuide.ts`); M06 / Décrire l'offre sends the shop's words as one message; M06 / Offre préremplie draws each value the form can take « À confirmer » in its own field (`src/pro/offerGuided.ts`, `src/screens/OfferGuide.tsx`, `src/screens/Offers.tsx`); M06 / Explication; the form as built with one line whenever the guidance can't serve. The form takes an exact validity and warranties up to 60 months (`src/pro/offerWords.ts`). Six Lab states; four inventory rows built from components.

**Why:** The app lane's Stage 2A plan, slice 6 (ai §3, §7.2, §12; T67: the model proposes, the shop confirms each value, `createOffer` alone sends).

**Verified:** `tsc --noEmit`, eslint, the copy lint (7 files, 0 findings), `pnpm run format:check`; `tests/offer-guide.test.tsx` (22) and `tests/offer-guided.test.ts` (5) after the last change; the whole app suite before it (76 suites, 2 249 tests, all passed).

**Not verified:** the Lab's shots (the `app` run on push); `dev` (every `offer-guidance` path NOT_FOUND until the api lane's slice 5).

**Decisions and questions:** Guidance only for a new offer: a revision, a kept draft or an opening offline gets the form as built. Every valid draft value waits « À confirmer », whatever its source. « Modifier » shows the field's control holding the value; « Retirer » shows it as a new form has it (no « Retiré » or « Rétablir »). One background answer at the preview carries the four values. Explication uses the app's own sentence: the catalog holds no approved attribute explanation (the api lane to be told). No note field (M06 has none; F27 draws one).

**Next:** a fresh subagent's review, the fixes, `ci`, the PR, the shots against F26 to F29 and F34, the founder's card.
