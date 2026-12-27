# Stage 2: Studio's queues by role, and the support cases' pages (`api/st2-overview-queues`)

The web lane's asks 1 and 4 for Founder Studio's redesign (`docs/plans/studio-redesign.md` section 6, PR #293; `docs/mon-bro-studio-redesign-spec-v1.md` section 18, scenario 1), agreed on 23 December 2026. No migration, no route.

## 1. The queues an operator may list (`services/api/src/studio.ts` `getStudioOverview`)

- **Until now** every Studio role got all six counts: finance, which may list none of them, and support, which may not list the missing products. Studio showed each number and hid only the link to a list the role can't read.
- **Now** a queue is in `queues` only when one of the operator's roles may call the operation that lists it, asked of `decide` like any call (`studio.call`, T6). The rule reads each list's own `studioRoles` in the contract, so a list whose roles change takes its count with it.

| Queue | Its list | Who gets the count |
| --- | --- | --- |
| `catalog_proposals` | `listStudioCatalogSubmissions` | admin |
| `verifications` | `listStudioShops` (until 23 December 2026, `listStudioVerifications`, retired: `docs/plans/stage-2-retire-studio-reads.md`) | admin, support |
| `branch_checks` (from 27 December 2026; `docs/plans/stage-4-branch-check.md`) | `listStudioBranchChecks` | admin, support |
| `support_cases` | `listStudioSupportCases` | admin, support |
| `intent_reports` | `listStudioIntentReports` | admin, support |
| `review_reports` | `listStudioReviewReports` | admin, support |
| `message_reports` | `listStudioMessageReports` | admin, support |

- **Left out, never 0:** « 0 » would say there's nothing to do. Finance alone gets an empty list. The contract says so, with a `support` example.
- **The other counts stay for the three roles** (localities, active branches): they're the market's shape, about no person and no queue.
- **Studio shows the same as before:** since PR #299, « À traiter » draws a queue only for the roles that may list it, and says when a role has none (`apps/studio/src/work.ts` `workGroups`). What changes is that the counts it hid no longer leave the API.

## 2. The support cases' next page (`services/api/src/studio-support.ts` `listStudioSupportCases`)

- **Until now** the cursor was the last case's id, and the next page began after that case's place **now**. An operator who resolved the last case of a page, then asked for the next, skipped every case still waiting: the resolved come last.
- **Now** it holds the place the page saw: the case's group in the queue (held, waiting, resolved) and its id, which gives when it opened. The id and the opening time never change, and the group is the one the page saw, so the next page starts where the last one ended, as the shops' files and the reports already do (`studio-verification.ts` `cursorAfter`, `studio-moderation.ts` `cursorOf`). It carries no time, as the contract says of every cursor.
- A case that moves to a later group appears again there, and one that moves to an earlier group is seen at the next reading from the start, as in the other queues.
- A cursor from before the deploy is refused (`INVALID_REQUEST`, `param: cursor`). The page of cases then shows « Dossiers indisponibles » until the operator opens it again; the redesigned one (the web lane's PR #301) goes back to its first page, as the other lists do.

## 3. Tests first

- `tests/src/studio/overview.test.ts`: for each role, the queues given are those whose list answers that role, asked over HTTP; an operator with two roles gets what either may list. `tests/src/pro/studio-branch-checks.test.ts` the addresses to check, and `tests/src/counter/reviews.test.ts` holds the reported reviews' count, the only one no test read.
- `tests/src/support/cases.test.ts`: the last case of a page resolved before the next page is asked for; every other cursor refused; the queue's order as before.
- The privacy matrix: each queue's name in the overview is a planted value, found in any answer to a role that may not list it (`tests/src/privacy/world.ts` `OVERVIEW_QUEUES`, written out rather than read from the contract); a page of cases with its cursor scanned, and a cursor at no case refused.
- `packages/contracts/src/contract.test.ts`: the example.
