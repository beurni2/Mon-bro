# A Plan d'offre that nobody joined, ended (`api/st6-end`)

Stage 6's slice 4c (`docs/plans/stage-6-api.md` sections 3, 6 and 10), by the api thread, over its publication (`docs/plans/stage-6-publish.md`). Nobody can take a place yet (`api/st6-join`), so no money moves here: a plan ends with no buyer, and its pieces go back to its shop. With it, « Plans d'offre » can be switched on, on `dev`, once the server and its worker both run it: a plan published there ends.

## 1. What's added

| What | Who | What it does |
|---|---|---|
| `cancelBranchCampaign` (`POST /v1/branches/{branch_id}/campaigns/{campaign_id}/cancellation`) | The branch's owner and managers (`publish_offers`) | « Annuler le plan »: ends it for good, at any time until it's decided |
| The job `campaign.close` | The worker, at the plan's close | Decides it: with no buyer, unsuccessful |
| The job `campaign.units` | The worker, once it has ended | Gives its pieces back to free stock |
| `getBranchCampaign`, `listBranchCampaigns` | As before | An ended plan: when, how, and what goes back; the list has those that ended after those that run |

Migration 0081: the table `app.campaign_end`, the two jobs, `campaign.decided` and `campaign.cancelled` in the outbox, and one more case in 0079's rule: a plan's pieces go back only once it has ended.

## 2. One end (T36)

A plan's end is a row of its own, one for each plan, that nothing changes or removes. Whoever ends a plan takes its row's lock first (T24, ADR-079), looks for an end, reads the clock, then writes. So its close and its shop's « Annuler », at the same instant, make one end: the first's. The other finds it ended: STATE_CONFLICT for the shop, nothing to do for the worker.

The row says what happened, how many had paid (none), by which rules (spec §12's version, 1), when, and who cancelled it. The shop's page says that the shop did, never who of the shop. The same transaction writes the event and the job of its pieces.

- **Until it's decided, the clock says where a plan stands** (T1, T3): open until its close, then `verifying`. A late worker leaves it `verifying`, never open.
- **With nobody in it, a plan is decided at once** after its close (FQ142): there's no payment to wait for. The page's `result_expected_at` still says ten minutes, « vers ».
- **A shop that may publish no more may still cancel:** restricted, or its switch off. It takes nothing from anyone.
- **What the slice of the places owes** (`api/st6-join`, 6a): from the first place on, these two ends must refuse a plan that has one, until the slices that count buyers replace them: `api/st6-leave` (6d) for a cancellation, `api/st6-close` (7a) for a close. The database's `campaign_end_of_nobody` only checks the number written.
- **Neither job ever dies** (`NEVER_DEAD`): a failure waits and tries again, since nothing else would give the pieces back.

## 3. The pieces (T22, T23)

They go back by a job of their own and not with the end, because later slices split them between buyers and free stock, one job for each buyer. All of them, once: the ledger refuses a second time, and a job that runs again finds none left. They first make up what the line is short of (spec §9), and go back whatever became of the product (FQ78). Until then a merge of the product stays refused (`UNITS_COMMITTED`).

## 4. The list's cursor

The list has two parts, each with its own order: the plans that run, the soonest to close first; then those that ended, the last first. Two at the same instant are in their ids' order. A plan can end between two pages. So the cursor says which part its plan was in, and finds its place there by an instant that never moves: its close, or its end. No plan is missed. One that ended in between may be seen twice, once in each part.

## 5. Tests

- `tests/src/pro/campaign-end.test.ts`, over the routes and through the worker's own loop: a plan cancelled open, before it opens, once closed, by a shop that may publish no more; its close, a moment early, then at the instant; its pieces back once, making up a shortage, of an archived product; a close and a cancellation at one instant, both ways round; two presses; two workers at one close; the list, with a plan that ends between two pages, and plans that end together.
- `tests/src/db/campaigns.test.ts`: what the database refuses by itself: an end before the close, a second one, a change, pieces given back before the end.
- The privacy matrix: the cancellation for each role, and an ended plan's page and line.
- The scanner's log check now names the fields that hold a planted value, never the value: a planted code met in a request's own random id can then be told from a leak (`docs/LIMITATIONS.md`, 23 December 2026).
