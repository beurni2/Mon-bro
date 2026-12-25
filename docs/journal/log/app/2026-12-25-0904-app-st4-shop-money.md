#### 2026-12-25 09:04 UTC · app · app/st4-shop-money · PR #380

**Did:** opened PR #380 at `5fa46cfa0`, which has `main` at `af98dd105` (PR #377) merged in: its two conflicts were import lists of the Lab (`apps/mobile/src/lab/registry.tsx`), both kept, and the lane's own journal and progress files, written again over `main`'s. The pull request's number is in `docs/journal/app.md` (sections 1 and 4) and in the progress file, with `main`'s runs on PR #377's merge.

**Why:** the journal names each pull request once it's open (`docs/GITHUB.md`), and the merge's record waits for its runs.

**Verified:** `ci` 51758803899 green at `5fa46cfa0`, 3,827 tests of the app among them. The `app` run 51749568217 at `83f32d1` (the slice before `main` was merged in): its 48 new shots read at 390, 320 and 200 % text beside handoff 7's F08 and F09, nothing cut; of the others, only the finance role's Accueil changed, as planned. On `main` at `af98dd105`: `ci` 51757535861 and `deploy-dev` 51757535856 green, every job. A journal-only commit: no test run again, since no code changed.

**Not verified:** the `app` run 51758804054 on the merged head, still going when this was written; `dev`, which has no such money until the api lane's settlements; TalkBack and VoiceOver on a phone.

**Decisions and questions:** none new. The founder's message of 08:34 UTC on 25 December approves the recommended merges for the hours that follow, so this one needs no decision card of its own.

**Next:** this head's `ci`, the branch's Expo Go link, the merge on the coordinator's go; then `app/st4-payout-account`.
