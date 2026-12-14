#### 2026-12-14 19:52 UTC · app · app/st2-reference-lint · PR none

**Did:** Recorded PR #150's merge (`b05038f`) and `main`'s runs on it. `apps/mobile/src/api/leads.ts` reads the request's reference through `withReference(reference: string | undefined)` in `ownLead` and `leadDetail`, in place of `lead.reference === undefined ? … : …` on the contract's own type.

**Why:** The api lane's `api/st2-reference` (`cce05b7`) makes `reference` required on `Intent`, `IntentSummary`, `LeadSummary` and `Lead`, and its `ci` lint (run 49373418913) failed on those two lines with `@typescript-eslint/no-unnecessary-condition`, since a required field is never undefined. The helper lints clean whether the contract has the field optional or required, so the api lane can merge `main` into its branch and land it. The app's fallbacks go in a branch of their own once it has.

**Verified:** With `main`'s contract: typecheck and ESLint clean, `tests/leads.test.tsx` and `tests/api-shapes.test.ts` passed (45). With the api lane's `packages/contracts/src/schemas/intents.ts` and `openapi.json` from `cce05b7` copied in, then restored: typecheck and ESLint clean, `tests/api-shapes.test.ts`, `tests/leads.test.tsx`, `tests/publish.test.tsx` and `tests/mine.test.tsx` passed (76). On `main` at `b05038f`: `ci` 49372410809 and `deploy-dev` 49372410673 passed; `app` 49372410592 was still running.

**Not verified:** The whole suite on this commit, until `ci` runs it.

**Decisions and questions:** A small branch of its own, ahead of `app/st2-live-readings`, because the api lane waits on it.

**Next:** `ci`; the PR; the founder's card; then tell the api lane it is on `main`.
