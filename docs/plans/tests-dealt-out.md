# The database's tests, shared out evenly

A cross-lane repair, on 28 December 2026. Tests alone: no route, no table, no screen. Its sources: T58; ADR-074.

`ci` runs the database's tests in parts, side by side, and a merge waits for the slowest. Vitest shares the files out by number, in an order that means nothing: in run 52289789169 one part had 15 minutes 33 seconds of tests and another 6 minutes 58.

- **`tests/src/parts.ts`** deals them out: the longest file first, each to the part that has the least to do so far. It names the 23 files that take 20 seconds or more, with their time in that run; the others take 4 on average. A time that has changed, or a new long file that isn't named, only makes the parts less even: it can't leave a test out.
- **`tests/vitest.db.config.ts`** uses it. Only a run of one part does: a run of them all keeps Vitest's own order, and can still be shuffled (`--sequence.shuffle.files`), which is how `docs/LIMITATIONS.md` shows that no file needs another before it. To shuffle a part, take the line out.
- **With that run's times:** 12 minutes at most in three parts, where it was 15 minutes 33 seconds; 8 minutes 52 seconds in four, where the plain split gives 13 minutes 5 seconds.
- **On GitHub,** in three parts (52295352943): the three jobs took 9 minutes, 9 minutes 44 seconds and 13 minutes 43 seconds, setting up included, on machines of different speeds, where `main`'s took up to 17 minutes 16 seconds.
- **And a chance failure cured:** three letters, « url », looked for in an answer whose ids are drawn at random, were found in one of them (52295336308). The tests look for the field's name with its first quote.
- **No test can go missing.** `ci`'s last job already fails unless the parts ran each file once between them (`tools/ci/ci_steps.py` `parts_problems`), and `tests/src/db/parts.test.ts` checks the dealing itself, in one to five parts and in more parts than there are files.

Not in it: the privacy matrix, one file that runs whole; Studio's tests, whose parts are even already.
