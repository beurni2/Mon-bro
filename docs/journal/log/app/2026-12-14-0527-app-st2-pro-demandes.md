#### 2026-12-14 05:27 UTC · app · app/st2-pro-demandes · PR #145

- **Did:** Kept « À reconfirmer » whole on its badge. `src/ui/Card.tsx`: `keepShortWords` joins a word of one letter to the next with a no-break space, and `Badge` uses Android's simple line breaking. Tests: `tests/badge.test.ts` (new); F18's test in `tests/leads.test.tsx` checks the badge's words and strategy.
- **Why:** The shots of `ad54963` (`app` run 49213902912) showed every other badge whole after the hair space, but « À reconfirmer » still read « À ». That happened at 320 and 390 points and at 200 %, though its pill was as wide as its words. HarfBuzz measures Source Sans 3 SemiBold's words the same whole and in parts, with no kerning across the space and no ligature, so the break comes from Android itself. French typography leaves no one-letter word at a line's end, so the break after « À » goes.
- **Verified:** Undoing either change fails F18's test. `CI=1 npx jest`: 1 342 tests in 47 suites, all passed. Typecheck and ESLint clean.
- **Not verified:** The fix on Android: this commit's `app` run shoots it.
- **Decisions and questions:** None.
- **Next:** This commit's shots of `M05-a-reconfirmer-bas`; links in PR #145's Evidence; `ci`, `mergeable_state` and a trial merge; the founder's card.
