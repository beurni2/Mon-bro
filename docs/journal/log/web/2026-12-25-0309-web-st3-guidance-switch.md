#### 2026-12-25 03:09 UTC · web · web/st3-guidance-switch · PR #365

**Did:** Recorded this branch's pull request, #365, in the lane's state, its PR table and its progress file.

**Why:** `ci` (51711397878) and `web` (51711397796) were green on `19c5726`, so the pull request could open.

**Verified:** Both runs; the screenshots on `evidence` under `web/st3-guidance-switch/19c5726/web/`; `log_numbers.py`, `journal_check.py --branch` and `--all`. 
- `ci` was green on its second attempt. The first failed in the privacy job (`matrix-demand.test.ts`): "staff.finance's price for an offer (read, fresh) is in the body" of `listStudioPriceChecks`, for support and administration. Read from the code (the log keeps no body): the matrix's three parts share one database, each draws its planted prices from the same 390 625 values without seeing the others' (`untakenDigits`, `tests/src/privacy/world.ts`), and that list shows every part's drawn prices, so two can be equal. The offer was refused and its price never stored. The job was run again once and passed. The api lane agreed and corrects it in `api/st3-studio-search`.
- `main` merged in (`git log` shows the merge); no Studio, site or package file differs from `19c5726`.

**Not verified:** `ci` on this commit, which only changes the journal.

**Decisions and questions:** None.

**Next:** `ci` green on this commit, then its approval and the merge.
