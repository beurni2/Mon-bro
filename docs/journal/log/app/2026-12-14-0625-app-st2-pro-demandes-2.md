#### 2026-12-14 06:25 UTC · app · app/st2-pro-demandes-2 · PR #147

**Did:** Gave each badge's words room on Android. `src/ui/Card.tsx`: `Badge` now ends its words with a space (`BADGE_ROOM`) instead of the hair space, and centres them (`styles.badgeText`). The simple line-break strategy is gone and `keepShortWords` stays. F18's test in `tests/leads.test.tsx` checks the words, the room and the centring.

**Why:** The shots of `fdfc7c2` (`app` run 49220302985) read « À reconfirme »: the last letter was lost at 320 and 390 points and at 200 %. On `shots/M05-a-reconfirmer-bas-390.png` the pill is 313 pixels, so the text box is 247 pixels. HarfBuzz gives 245.7 pixels for these words in Source Sans 3 SemiBold. So Android's line breaker counts them more than 1.3 pixels wider than its measure, and the hair space's 0.84 pixels can't cover that. A space is 0.2 em (8.4 pixels at 100 %). It is measured with the words and hangs past the line's end, and centring splits that room on both sides.

**Verified:** Undoing the room, the centring or `keepShortWords` each fails F18's test. `CI=1 npx jest`: 1 342 tests in 47 suites, all passed; typecheck, ESLint and the copy lint clean. The trial merge with `main` at `9e631ac` (the web lane's PR #146) is clean: typecheck and 1 342 tests on the previous commit, and `main` touches nothing under `apps/mobile`.

**Not verified:** The fix on Android, until this commit's `app` run shoots it. Pills grow by 0.2 em, 2.8 points at 100 %.

**Decisions and questions:** None.

**Next:** This commit's shots of `M05-a-reconfirmer-bas` and the contact sheets, linked in PR #147; `ci`; `mergeable_state`; the founder's card.
