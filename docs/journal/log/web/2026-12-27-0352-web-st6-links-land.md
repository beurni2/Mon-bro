#### 2026-12-27 03:52 UTC · web · web/st6-links-land · PR none

**Did:** A link to Studio opens the page it names.
- **Signed in:** the session's cookie is SameSite=Strict, so a link followed from a message arrives without it and led to the sign-in. `apps/studio/proxy.ts` now answers such a request with a page that asks for the same address again, from Studio itself, once (`__Host-mb_reopened`, 10 seconds); « Ouvrir la page » stands there for a browser that doesn't go on by itself.
- **Not signed in:** the page asked for is kept, sealed, 30 minutes at most (`__Host-mb_asked`), through the number, the code and the authenticator, and opened after them. Only Studio's own pages are kept (`src/asked.ts` `ownPage`). A sign-out forgets it.
- `/connexion` opened with a live session goes on to Studio.
- ADR-033 has an update that says what this lets another site do, and what it doesn't.

**Why:** A link sent between two people of Studio, or kept in a note, led to « À traiter » at best (studio §15). The founder's corrections before Stage 6's building.

**Verified:** 1,590 unit tests, one of which reads every route file and fails on a page that acts as it's opened; the browser tests of the sign-in, the overview and a cut connection, with a link followed from another site; `tsc`, ESLint, Prettier, the copy lint. A fresh security review, nothing blocking: no address that acts as it's opened may be asked for again; the page asked for is dropped at a sign-out and after 30 minutes; only Studio's own pages, read again once resolved.

**Not verified:** On an iPhone's Safari: the founder taps a link once it's on `dev`.

**Decisions and questions:** ADR-033's update, for the founder's answer with the PR.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
