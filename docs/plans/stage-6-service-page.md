# Stage 6: Mon Bro says when something it does by itself has stopped

`claude/stopped-work-179845864323609`, on 28 December 2026. One migration (`0100_failing_since.sql`), two reads, one page in Studio. Its sources: spec §33, §34; ADR-066, ADR-073; T1, T6, T7, T9, T13, T55, T59; FQ152.

## 1. What it gives

The worker does what nobody presses a button for: it checks photos, closes a Plan d'offre at its hour, asks the partner what became of a payment, pays shops, tells buyers of a price. When it stopped, or when one of its jobs gave up after ten tries, the log alone said so. Now:

- **Studio's « À traiter » says « Mon Bro a du retard depuis le 2 décembre à 06:10 »,** to an administrator alone, with the way to the page below. Nothing is there while all goes on.
- **« Travail automatique », the first page of « Réglages › Technique »,** says what waits, by what a buyer or a shop misses (« Remboursements », « Photos et documents envoyés »), how much of it and since when. When all is well it's one sentence. It names no job, no code, no error and nobody: whoever repairs it reads the log (T13).
  When something waits, it asks whoever reads it to tell the person who looks after the technique if nothing has moved in an hour: the worker may have stopped, or a cause may need repairing.
- **`GET /v1/health/work`** answers 200 while all goes on and 503 with no body once something is late, so that a check from outside can tell the founder. What watches it is the founder's choice (FQ152) and isn't in this slice.
- **A job that gave up tries again a day later,** ten more times, each day until it's done. Once its cause is repaired, nobody has to start it again.

## 2. What late means

- Due for half an hour and in nobody's hands; or failing for half an hour, counted from its first failure since it last went well (`app.job.failing_since`), whether it still tries or gave up. The ordinary tries of a job take about half an hour, so a short failure says nothing.
- Somebody asked who doesn't answer counts as a failure, though the job asks again in its own time and never gives up: the partner about a payment, a refund, a payout, an account or a day's statement, or no partner where a job needs one. It ends with the first answer, whatever it says.
- A recurring job is made anew for the same subject: one that failed is no longer late once a later one is done, or has waited its turn again with nothing failed.
- One subject counts once in each work, whichever of its jobs wait.
- An evaluation of the models is neither counted nor tried again: whoever asked for it sees its state and asks again, and each run costs money (ADR-062).
- Hours are the database's (T1).

## 3. How

- `services/api/src/late-work.ts` holds the rule once: `lateWork` for the page, `lateSince` for « À traiter » and the check from outside, `ensureSecondTries` for the daily round, which the worker looks at with its other looks (`worker-loop.ts`). `WORK_OF` says which work each kind of job is part of; a new kind doesn't compile until it's there.
- `services/api/src/jobs.ts` keeps `failing_since`: the first failure, crash or silence sets it, a job done or put back to wait clears it. `waitJob` says which of the two a wait is (`HeardFrom`); one that didn't ask, because somebody else just had, leaves it as it was.
- `getStudioServiceHealth` is an administrator's (T6); `getStudioOverview`'s `late_since` is absent for anyone else. Neither carries an error's text, a subject's id or a job's name (T9): the leak scanner's whitelists hold exactly the page's fields, and a planted late job proves that nobody else is told.
- `getWorkHealth` is public. It says well or late and nothing else, on the requests' connections, so it can't hold up the other health check, which Fly asks; questions that come together share one answer.
- The migration only adds a column and two indexes, so that no question reads the whole table, which keeps every job done. Jobs that had failed before it count from their last failure. The worker before this one, which runs for the minutes of a deploy, leaves the column as it finds it: a job counts only if its last word is a failure, and one it gave up is tried again a day later like any other.
- No button starts a job again. The page would then need a command, its reason and its history, for what tries again by itself; and starting something again before its cause is known does nothing.

## 4. Tests first

- `tests/src/studio/service.test.ts`, on Postgres: what is late, from when, and what isn't; a stopped worker, a job that keeps failing, one that keeps stopping its worker, one that gave up, one that meets silence; one subject counted once; what the worker before this one leaves; an evaluation left out; the daily round, from the worker itself, and none when a later job is there; an administrator alone, and the check from outside agreeing with the page at each step.
- In the money's tests, a partner silent about a refund, a payment, an account and a statement: late meanwhile, and no longer once it answers (`refunds.test.ts`, `payment-record.test.ts`, `payout-account.test.ts`, `statements.test.ts`).
- `services/api/src/app.test.ts`: the check from outside when the database is out of reach, and fifty at once sharing one question.
- The privacy matrix (`tests/src/privacy/matrix.ts`) has a row for each of the two operations, and the scanner its shapes.
- `apps/studio/src/service.test.ts` and `apps/studio/e2e/service.spec.ts`: the page late, well and out of reach, the line of « À traiter » for an administrator and for nobody else, 320 points and 200 % text.

## 5. Not in it

- What warns the founder when they don't have Studio open (FQ152), then the check that does it, in its own CI pull request (T58).
- A file that Storage lost before it was checked is looked for again each day, and stays on the page until somebody settles it: the first one that happens says what's to be done with it.
- The log kept longer than Fly keeps it, and a quick way back to the version before: before the pilot.
