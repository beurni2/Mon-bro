#### 2026-12-27 09:56 UTC · web · web/st6-public-plan · PR none

**Did:** The site asks itself for « Service indisponible » at the address its server listens on, not always at `127.0.0.1`: `apps/site/src/config.ts` `ownUrl`, from the two settings the standalone server starts with (`HOSTNAME`, `PORT`), used by `proxy.ts` `answeredUnavailable`.

**Why:** `ci`'s `web` job (52089681386) and the `web` workflow (52089681351) failed on `d1f287be1`: with the service down, two pages answered 200 in place of 503. On GitHub's machines « localhost », where the tests start the site, is only `::1`; the question to `127.0.0.1` found nobody, and the page was served as it was, saying the right words with the wrong code. On `dev` the site listens on every address, so it would have answered 503 there.

**Verified:** The built site started on `127.0.0.2`, its API down: 200 before, 503 after; 503 on `0.0.0.0` and on `localhost` too. 80 unit tests (`src/proxy.test.ts` `ownUrl`), 34 browser tests, `tsc`, ESLint, Prettier.

**Not verified:** On a machine whose « localhost » is `::1`: this one has no IPv6. `ci` on this commit is that check.

**Decisions and questions:** None.

**Next:** `ci` green, the PR, its approval and the merge.
