#### 2026-12-11 23:44 UTC · web · web/st2-studio-support · PR none
**Did:** `apps/studio/e2e/support.spec.ts` "S04 / Recherche masquée…" reads the page's answer to the search through the route (`actionAnswers`: `route.fetch`, then `route.fulfill`), since `ci` on `43f476c` (run 48896547392) failed there with "Network.getResponseBody: No data found": the browser no longer held the streamed answer's body when the test asked for it. The test also checks that the answer read is the search's (it names B3KD-5RWU). Records that run's other failure, the api lane's `tests/src/db/staff.test.ts` "is accepted or revoked, never both, each once, and keeps its terms" (an unchanged term answered no refusal; green on `main`'s `3d8af21`).
**Why:** A test that reads a streamed body from the browser can fail on a slower runner; reading it at the route is deterministic.
**Verified:** The test passes here twice; ESLint, Prettier and typecheck clean.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** `ci` and `web` green; the PR and the founder's card.
