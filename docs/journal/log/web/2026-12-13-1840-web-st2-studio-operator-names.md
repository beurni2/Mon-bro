#### 2026-12-13 18:40 UTC · web · web/st2-studio-operator-names · PR none
**Did:** `apps/studio/e2e/photos.spec.ts` "S02 / Photo retirée…" (from PR #131) reads the revocation's server-action answer through the route (`page.route` with `route.fetch`, then `route.fulfill`), as `e2e/support.spec.ts` `actionAnswers` does, instead of `waitForResponse(…).text()`; the same check (`nothingOfTheLibrary`) on the same answer, now once the page says "Image retirée".
**Why:** `60df370`'s `ci` (49145786217) failed there: "Response body is not available for a response that was navigated away from". The action calls `refresh()` on success, and the browser may drop a streamed answer's body once the page moves on; it passed on `main` and locally, so the read was racy.
**Verified:** `e2e/photos.spec.ts` three times in a row on a fresh build (45 passed); ESLint and Prettier on it.
**Not verified:** `ci` on this push (next).
**Decisions and questions:** None.
**Next:** `ci` and `web` on this push; then the PR and the founder's card.
