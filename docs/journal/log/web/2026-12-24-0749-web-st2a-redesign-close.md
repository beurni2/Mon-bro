#### 2026-12-24 07:49 UTC · web · web/st2a-redesign-close · PR none

**Did:** Fixed the one browser test that failed on this branch, « a send that waits stays when a link opens elsewhere » (`apps/studio/e2e/connection.spec.ts`): `opensTab` asks the browser for its tabs instead of waiting for Playwright's `page` event, and now also checks the new tab's address, and that this page kept its own. A row in `docs/LIMITATIONS.md`. Studio itself is unchanged.

**Why:** `web` (51533748030) and `ci` (51533747975) stopped on it on `0c9586102`, 690 of 691 passing. Repeated in the session, it failed 7 times in 46: the browser opened the tab each time, and Playwright sometimes never said so.

**Verified:** That test 90 times of 90, then 40 of 40 as it stands; its whole file 16 of 16; a fresh read of the change, its two remarks fixed; `tsc`, `eslint`, `format:check`. PR #331's runs on `main` (`a56a191f6`): `ci` 51533333214, `web` 51533333129 and `deploy-dev` 51533333138 green.

**Not verified:** The whole suite again in the session: nothing but this test changed since 691 of 691 passed, and `ci` and `web` run it whole on this commit.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's card.
