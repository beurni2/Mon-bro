#### 2026-12-24 08:05 UTC · web · web/st2a-redesign-close · PR none

**Did:** Put `docs/LIMITATIONS.md` back as it is at this branch's own base, `a56a191f6`.

**Why:** Corrects the last commit (`b444c820f`) and its entry: PR #332 had just merged, so the file taken from `main` held its new row, and the trial merge with PR #334 that the entry calls clean still conflicted there.

**Verified:** Trial merges, GitHub's way, with `main` at `296cce636` and with PR #334's head (`f7799827d`): both clean. The journal's checks, `log_numbers.py`, `format:check`.

**Not verified:** The browser suite on this commit, which changes documents only: `ci` runs it.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's card.
