#### 2026-12-16 05:00 UTC · app · app/st2-threads-report · PR none

**Did:** Part 6d, part 1: « Signaler ce message » under each of the other side's messages that isn't hidden in B09 / Conversation and M06 / Conversation, a closed thread's too, on the contract's `reportThreadMessage` (`src/api/threads.ts`, `src/api/shapes.ts` `isReportReceipt`). Its panel under the message asks why (« Pourquoi signales-tu ce message ? », Espace Pro in vous), the five reasons in Studio's words (FQ34's default extended), a note needed for « Autre motif », says the other side won't know, and sends one report under its key; once received, the thanks, then « Message signalé » for the session, the ids kept in memory under the thread's key (`src/api/keys.ts` `reported`). `src/requests/reportFlow.ts` holds it for both sides, `src/screens/Thread.tsx` draws it. Eight Lab states built from components, their inventory rows, F35's and F27's rows noting the button, the plan's 6d sections, and the fake API's `reportAnswer`. PR #168's merge (`bd9666f`) and PR #169 recorded.

**Why:** Spec §19 lets each side report the other's message to Mon Bro; the api lane's PR #158 put `reportThreadMessage` on `dev`, and the web lane's slice 8 reads the reports in S04. A report nobody knows the end of must not turn into a second report, since the server makes one for each key (T54).

**Verified:** `npx tsc --noEmit -p .`, `npx eslint .`, the copy lint and `CI=1 npx jest` in `apps/mobile` pass (56 suites, 1 609 tests, the new `tests/thread-report.test.tsx` 12 among them). A fresh subagent reviewed it before this commit; its must-fix and five should-fix are fixed (the plan's "6d: what the independent review changed"). `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch`, `log_numbers.py` pass.

**Not verified:** The shots of the eight states (this commit's `app` run); TalkBack and VoiceOver on a phone; a report on `dev`.

**Decisions and questions:** The reasons and the words are built from components and FQ34's default, for the next handoff. A report in doubt holds its panel until « Réessayer » settles it; leaving the screen drops it, as it drops a message's words.

**Next:** `ci` and the shots; the PR, its number, and its card once PR #169 has merged and `main` is merged in here.
