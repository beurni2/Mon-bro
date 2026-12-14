#### 2026-12-14 22:12 UTC · app · app/st2-reference-required · PR none

**Did:** Dropped the app's fallbacks for a request without its short reference, now that the api lane's PR #153 (`4ea7366`) requires it (FQ48). `apps/mobile/src/api/shapes.ts` refuses an `Intent`, an `IntentSummary` or a lead without a well-formed one, which then reads as any answer the app can't read; `OwnLead`, `LeadDetail`, `Published`, F16's card and the fake API carry it always; the words for none (`publish.publishedAt`, `mine.version`, `leads.version`) are deleted; `BUSTER` is « 5 », so leads kept on a phone before are dropped once. The "served without" tests became refusal tests; a cache test drops the old shape. Ten inventory rows noted. A fresh subagent's review and its fixes. Recorded PR #154's merge (`7011d8d`) and `main`'s runs.

**Why:** The plan's follow-up (`docs/plans/stage-2-app-requests.md`), promised to the api lane: a guard that still read the reference as optional would accept an answer the contract now calls malformed.

**Verified:** `CI=1 npx jest`: 1 376 tests in 49 suites passed (`tests/api-cache.test.ts` again after its new check); typecheck, ESLint, the copy lint and `pnpm run expo-go:check` clean. Each guard made optional again fails a test; `BUSTER` back at « 4 » fails the cache test. `main` at `4e4bc68`: `app` 49386357578 passed.

**Not verified:** On `dev` and on a phone. `main`'s `ci`, `deploy-dev` and `app` on `7011d8d` were still running.

**Decisions and questions:** An answer without a reference is unreadable, so a command answered that way keeps its key and says it may have applied (T54), as any malformed answer does. No new FQ.

**Next:** Push; `ci`; open the PR; the founder's card. Once `7011d8d` is on `dev`, the founder's steps to try M05 there.
