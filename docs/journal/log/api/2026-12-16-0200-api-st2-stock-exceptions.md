#### 2026-12-16 02:00 UTC · api · api/st2-stock-exceptions · PR #167

**Did:** Recorded PR #167's number. Merged `main` in as `f9e1d0e` after the app lane's PR #166 (`48f7141`, 01:37 UTC: M11 takes `uncovered` and `uncovered_delta`). Opened PR #167 at `f9e1d0e`, assigned to `beurni2`; the app lane told. Recorded `main`'s `app` run on `4170c94` (PR #164's merge), green.

**Why:** the PR loop (`docs/GITHUB.md`); the app lane asked that this merge only after its PR #166.

**Verified:** `ci` on `f9e1d0e` green (run 49695191604); root `pnpm run typecheck`, `pnpm run lint` and `apps/mobile/tests/api-shapes.test.ts` (24) clean on the merge; `ci` on `b67f42f` (49670214091) and `82ae657` (49676565527) failed only at that app test, before #166; `main`'s `app` run on `4170c94` (49663752572) green at 23:19 UTC.

**Not verified:** `ci` on this commit; anything of 0028 on `dev`.

**Decisions and questions:** None.

**Next:** `ci` on this commit; `mergeable_state` and a trial merge; the founder's card at this head.
