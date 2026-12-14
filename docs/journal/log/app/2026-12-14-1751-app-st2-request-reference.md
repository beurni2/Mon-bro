#### 2026-12-14 17:51 UTC · app · app/st2-request-reference · PR none

**Did:** Recorded PR #149's merge (`8a6ddd0`) and `main`'s runs on it. Showed the request's short reference (FQ48; the api lane's PR #148) where handoff 3's frames draw « Recherche RCH-4827 »: B07's « Recherche publiée » and « Envoi en double » (`src/screens/Publish.tsx`), B08's request page (`src/screens/Request.tsx`), M05's list as a badge, its detail's version line and a closed lead (`src/pro/leadWords.ts`, `src/screens/Leads.tsx`). A screen reader hears it letter by letter (`src/ui/reference.ts`; `Badge`'s `spoken`). `src/api/shapes.ts` refuses a malformed one; `src/api/leads.ts` keeps it with a lead. The fake API draws one at publication; the Lab's and the tests' typed fixtures carry one. The plan's section "The request's short reference" in `docs/plans/stage-2-app-requests.md`.

**Why:** The shop and the buyer need one short label to say to each other, at the counter or to support, that names neither the buyer nor the budget (T8) and opens nothing (T7). The api lane keeps the field optional until the app's typed fixtures carry it.

**Verified:** Nine tests failed before the code (the guard, F19, F18, F17, F18's M05 line, F16 and F21, B08's line, F25's line). Undoing each part fails a test: the two guards, `ownLead`, the spelling, F18's words, F21's line, B08's line. `CI=1 npx jest`: 1 361 tests in 48 suites, all passed; typecheck, ESLint, the copy lint and the Expo Go check clean. On `main` at `8a6ddd0`: `ci` 49346408211 and `deploy-dev` 49346408198 passed; `app` 49346408263 was still running.

**Not verified:** The screens on Android until this branch's `app` run shoots them; the reference on `dev`, until the founder publishes a request there.

**Decisions and questions:** B07's preview (F15) draws a reference too, but a request has none before it is published, so the preview shows none. Recherches' list draws none, so the buyer's list keeps none on the phone. The Lab uses « RCH7-K4TX »: the frames' « RCH-4827 » doesn't match the contract's pattern.

**Next:** Push; `ci`; the `app` run's shots against the frames; a fresh review; the PR; the founder's card; then tell the api lane the fixtures carry it.
