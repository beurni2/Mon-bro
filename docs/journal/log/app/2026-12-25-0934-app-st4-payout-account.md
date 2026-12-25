#### 2026-12-25 09:34 UTC · app · app/st4-payout-account · PR #383

**Did:** opened PR #383 at `28ec53da6`. The pull request's number is in `docs/journal/app.md` (sections 1 and 4) and in the progress file, with `main`'s runs on PR #380's merge.

**Why:** the journal names each pull request once it's open (`docs/GITHUB.md`), and the merge's record waits for its runs.

**Verified:** `ci` 51761927507 green at `28ec53da6`, 3,907 tests of the app among them. On `main` at `f8337fde9`: `ci` 51761540056 green, and `deploy-dev` 51761540343 green on its second run: `deploy-site`'s checkout had timed out after 5 minutes on GitHub's network, before any step of the deploy, and that one job passed when run again (the coordinator held the merges meanwhile). No code changed since that run: a journal-only commit

**Not verified:** the `app` run 51761927484 and its screenshots, still going when this was written; `dev`, whose server answers none of these calls yet; the SMS itself; TalkBack and VoiceOver on a phone.

**Decisions and questions:** none new. The founder's message of 08:34 UTC on 25 December approves the recommended merges for the hours that follow, so this one needs no decision card of its own.

**Next:** the screenshots read beside handoff 7's F10, the branch's Expo Go link, the merge on the coordinator's go; then `app/st4-shop-disputes`.
