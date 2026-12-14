#### 2026-12-14 03:51 UTC · app · app/st2-pro-demandes · PR none

**Did:** Fixed the fresh subagent review of `e30f7dd` (1 must-fix, 5 should-fix, 6 nits). The branch's offer is keyed by the version the lead names: a newer one is shown and the lead read again once, never refetched in a loop (`src/pro/LeadsFlow.tsx`). `src/api/cache.ts` `purgeLostAccess` drops a branch's `leads`, `lead` and `offer` queries once the caller lacks `answer_requests` there (`NEEDS`). The buyer's reference photo is shown with `expo-image` (SDK 58's, in Expo Go, added to `apps/mobile/expo-go.json` and the lockfile) with `cachePolicy="none"` and `contentFit="contain"`. « Voir cette demande, {title} » as the spoken label. F18's panel title at once; F21's note only beside its offer, « Lecture de votre offre… » while it's read; « Demande expirée » on F16's card past the expiry by the list's server time. FQ48 read rightly on the inventory rows and the plan; FQ81 added (reserved by the coordinator): no category filter until a handoff draws it. Nine tests added; the fake API plants the budget, name and phone inside the zone, requirements and matches too.

**Why:** the review: an endless read drains a 2 GB phone and the API; an offline copy a demoted clerk keeps is a leak (CLAUDE.md, "Private means private"); the contract's PrivatePhoto is never cached, and React Native's `Image` keeps a disk cache.

**Verified:** `CI=1 npx jest`: 1 340 tests in 46 suites, all passed; typecheck, ESLint, Prettier, the copy lint and `pnpm run expo-go:check` clean. Undoing each fix fails a test (the offer's version, the loop, which hangs, the purge, the cache policy, the detail's branch gate, `useLost`, the detail's and offer's branch checks, a requirement or match kept whole). `ci` 49204531853 passed on `e30f7dd`.

**Not verified:** the `app` run of `e30f7dd` (49204531917) was running; the image cache on a phone; the routes on `dev`.

**Decisions and questions:** FQ81 (default: no category filter on M05 until a design handoff draws one). The api lane adds a required `reference` to LeadSummary and Lead in its slice 3's first commit and confirmed its signed reads say `Cache-Control: no-store` (14 December).

**Next:** push; the shots beside F16 to F21; the PR (`docs/journal/app.md` section 1, "Next, in order", step 1).
