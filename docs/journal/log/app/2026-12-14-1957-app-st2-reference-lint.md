#### 2026-12-14 19:57 UTC · app · app/st2-reference-lint · PR none

**Did:** Answered a fresh subagent's review of `16a4e50`: no must-fix. Two nits fixed: the header comments of `apps/mobile/src/screens/Publish.tsx` and `src/screens/Leads.tsx` still said the frames' « Recherche RCH-4827 » isn't drawn, although PR #150 draws the reference; and this file's state no longer gives a time for `main`'s `app` run that came after the commit. The should-fix belongs to the follow-up, already in Next: `src/api/shapes.ts`'s `isOptional(value.reference, …)` in `isIntent`, `isIntentSummary` and `isLeadBase` would accept an answer without a reference once the contract's type says it has one, so they become required checks once the api lane's change merges.

**Why:** The review is the loop's step before the PR (`docs/GITHUB.md`).

**Verified:** The reviewer ran typecheck and ESLint with `main`'s contract and with the api lane's (`cce05b7`): clean both ways; with the parent's `leads.ts` under the api lane's contract, ESLint fails at the two old lines, so this branch is what fixes them. It found no other place in `apps/mobile` that fails once `reference` is required. `pnpm run format:check` clean; comments only in code.

**Not verified:** None.

**Decisions and questions:** None.

**Next:** `ci`; the PR; the founder's card; then tell the api lane it is on `main`.
