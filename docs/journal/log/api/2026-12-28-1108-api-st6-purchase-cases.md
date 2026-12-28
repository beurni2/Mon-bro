#### 2026-12-28 11:08 UTC · api · api/st6-purchase-cases · PR none

**Did:** `tests/src/pro/paying.ts` `heard()`: the tests' worker counts the jobs already due before it says that it never comes to rest, and allows 100 more from there. It allowed 100 in all.

**Why:** `ci` 52278307800 failed in `database-2`: `campaign-admit.test.ts` "ends the place and its count before the close, and Mon Bro owes nothing (F10)". Its file's earlier tests leave plans that end while the clock moves on, and that test is the first to let the worker do everything. The job each unclaimed purchase now has, `purchase.uncollected`, eighteen of them there, took the file past 100. The server was right: each job was done once, and none came back.

**Verified:** in the session: the failure played again after two of the files that ran before it, with the first hundred jobs counted (twenty-five closes, nineteen purchases sold and eighteen uncollected among them); then every file of the plans, of the sample buyers and of the script `money` with the correction.

**Not verified:** on `dev`: « Participations payantes » stays off there, until the founder's own yes.

**Decisions and questions:** none new.

**Next:** `ci`, the pull request, its merge on the founder's approval and the coordinator's go; then the guided search's sentence for a plan.
