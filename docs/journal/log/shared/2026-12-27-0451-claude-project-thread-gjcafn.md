#### 2026-12-27 04:51 UTC · shared · claude/project-thread-gjcafn · PR none

**Did:** Corrected what a third fresh review found in the corrections, read at `d0342db`. A migration waits a second and a half for a lock (`db/migrate.ts` `GIVES_WAY`): Postgres ends an autovacuum that's in the way a second after the wait began, so 0.9 seconds never got past one. A model call's charge left for after the reply no longer pauses the queue: each further try goes behind what already waits (`after-reply.ts` `nowOrAfter`), and a server that closes logs each piece it leaves. A call recorded again is the same row and charged once (`ai/budget.ts` `recordUsage`), so `undone` isn't needed and is gone. The deadlock's test no longer depends on who looks for it first.
**Why:** `docs/GITHUB.md`: corrections that change a lot are read again.
**Verified:** Types of the API and the tests; unit tests `after-reply`, `src/db`, `ai/budget`, `worker-loop` (39); on Postgres, `migrations` and `ai-budget` (20) and the charges in `guidance-messages` (5). The reviewer's probe, a connection cut or silent just after an answer's commit was sent, left two usage rows before and leaves one now. `ci` passed on `d0342db` (52055763613).
**Not verified:** `ci` on this commit: it runs on the push. `dev` through Supabase's pooler.
**Decisions and questions:** None.
**Next:** `ci`, the pull request, the founder's card, the coordinator's slot.
