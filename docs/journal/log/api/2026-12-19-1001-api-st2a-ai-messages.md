#### 2026-12-19 10:01 UTC · api · api/st2a-ai-messages · PR none

**Did:** `ci` run 50472286044 on `24a5aa9` failed in `apps/mobile`'s jest: 39 suites couldn't load `packages/domain/src/text/contact.ts`, because its `LINKS` was made from `MESSAGING.source`, and the app's Babel rewrites a `u` literal's source for Hermes (the cut pattern became invalid). `EMAILS` and `LINKS` are now written out as their own literals beside `EMAIL` and `MESSAGING`, with a comment saying why. Recorded the limit in `docs/LIMITATIONS.md`.

**Why:** `withoutContactDetails` lives in `packages/domain`, which the app imports for T14's warning, so every module-level pattern there must also be valid under the app's build.

**Verified:** In the session: `apps/mobile`'s jest 2 207 of 2 207 (74 suites); `packages/domain` `src/text` 13; prettier and eslint on the file. The two literals checked against `EMAIL`'s and `MESSAGING`'s text by a script (the same pattern, global, and `\S+` for `\S`).

**Not verified:** `ci` on this commit: in the PR.

**Decisions and questions:** None.

**Next:** `ci` green, then the PR and the founder's card.
