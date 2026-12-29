#### 2026-12-29 09:59 UTC · app · app/st6-reservations · PR none

**Did:** The privacy review's two points are answered. `apps/mobile/src/api/keys.ts` and `docs/LIMITATIONS.md` say that the phone's own image cache can keep a public photo after sign-out, which React Native gives no way to empty. The plan records the review.

**Why:** A shop's page now draws its public photos, so the review `docs/GITHUB.md` asks for public pages and caches was made, by a fresh subagent on `65407b05a`.

**Verified:** Nothing must be fixed: the pickup code is shown no earlier and kept no longer than before, no card's label says more than the card, no answer is kept on the phone, only public copies of a shop's photos reach its page. No code changed but a comment, so the tests of the commit before stand.

**Not verified:** The image cache on a phone: read in React Native's documentation, not seen. The emulator's pictures.

**Decisions and questions:** None. A smaller copy of a shop's photos is asked of the api lane (T52): a page with several loads two of 1,200 points at most before its row slides.

**Next:** `ci`, the pull request, and the pictures against `main`'s.
