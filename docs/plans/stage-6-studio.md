# Studio's part of a Plan d'offre (`api/st6-studio`)

Stage 6's slice 9 (`docs/plans/stage-6-api.md` sections 7 and 9; spec §12, §19, §30, §33; FQ143), by the api thread, over every slice before it. The contract has had S06's three operations since `docs/plans/stage-6-contract.md` section 3. From here they answer: Studio reads the plans, and an administrator stops one's new places, lets them start again, or cancels it.

## 1. What's added

| What | Where |
|---|---|
| `listStudioCampaigns`, `getStudioCampaign`, `decideStudioCampaign` | `services/api/src/studio-campaigns.ts` |
| What Mon Bro decided of a plan, kept in order | migration 0097, `app.campaign_decision`; `campaign-decisions.ts` |
| One way to page plans, for a shop's list and Studio's | `campaign-list.ts` |
| Why a plan was stopped or cancelled, for its shop | `campaign-view.ts` `branchCampaignOf` |
| « Mon Bro cancelled » on the money that goes back | `RefundReason` gains `plan_cancelled` |
| The payments to check and the cases of one plan | `campaign_id` on `listStudioPaymentsToCheck` and `listStudioSupportCases` |
| A payment's plan, and how many running plans sell a product before it's archived | `StudioPaidOrder.campaign_id`; `catalog-publish.ts`, `affected.campaigns` |

In the contract, `cancelled_at` on a plan's line and `unsettled` on its page are new and optional.

## 2. What the page says

- **Counts, and nobody's name** (T9, T13). The only name on it is the operator's who decided something. Support, finance and administration read it, and each reading is in the audit trail.
- **What it says adds up.** The plan is held for the moment the page is read, so nobody joins, pays or leaves, and nothing ends, between two of its numbers (T24, ADR-079). So the places paid, those to check and the others by reason always make the list at the close, and the pieces kept, sold and given back always make its places. Whoever joins at that moment waits a few milliseconds.
- **What a cancellation would give back** counts those who still have money there. Between the close and the decision they can be fewer than those who paid: when the partner takes a payment back in those minutes, its buyer still counts for the price (T36) and has their money already.
- **`late`** is a plan that closed and isn't decided a minute after the hour its price was expected (spec §33; FQ142). The server's clock alone says it.
- **`unsettled`** counts the places that the end of the plan hasn't reached yet: their money isn't owed back, or their purchase isn't made. The worker settles each one and never gives up, so a number that stays above 0 for minutes is the only sign that something is wrong. Before, only its log said so.
- **`short`** is how many of the pieces the shop counts on are missing, and is said only while the plan still has some to hand over.

## 3. What an administrator decides (FQ143)

Each decision has a reason of 300 characters at most, and is made under one key (T54).

- **Stop.** Nobody new can take a place. Whoever has paid keeps theirs, whoever is paying may finish, and the close goes on as planned. Everyone reads « suspended », never why (A14); its shop reads the reason and when.
- **Resume.** Places can be taken again. Its shop isn't told why it's possible again; the reason stays in Studio.
- **Cancel,** until the plan is decided, after its close too. It's the same end as its shop's own cancellation (`docs/plans/stage-6-leave.md`): every place ends, all the money goes back whole, and the pieces are the shop's again. The refund says that Mon Bro cancelled, not the shop. A payment that lands after the end goes back as one that came too late, as for any plan. Its shop reads why it was cancelled. Since January 2027 it also says what was read of it, and is refused when it would give back more (`docs/plans/stage-6-studio-site.md`).

Stopping a plan already stopped, resuming one that isn't, stopping or resuming one that has closed, and anything once it has ended answer STATE_CONFLICT. No price, date or place can be changed (T36).

A plan its shop can't sell any more, because the shop is restricted or a switch is off, reads « suspended » as well. That's another cause: resuming the plan doesn't lift it.

**While this version is being deployed,** for a minute or two, an older server still runs beside it: it doesn't know of a stop, and would say that the shop cancelled. So nothing is decided in Studio during that deployment, the first time.

## 4. What the database keeps (0097)

- Decisions are numbered from 1 for each plan and never changed or removed. A stop and a resume take turns until the close, and nothing is decided once the plan has ended.
- A cancellation by Mon Bro and the plan's end are written together: neither can be there without the other, and they carry the same person and the same instant.
- `plan_cancelled` joins the reasons why an order ends and why money goes back.

## 5. Who reads what (T7, T9)

| What | Who |
|---|---|
| The plans, their three numbers, their pieces, their close and what was decided | Support, finance and administration |
| Stop, resume, cancel | Administration alone; the two others FORBIDDEN. Nor whoever holds a role at that shop, whichever, while they hold it, or has a place in the plan, paid or being paid (FQ150): FORBIDDEN naming the plan, asked again once its lock is held (`money/whose.ts` `moneyOfPlan`) |
| `your_part` | That operator alone, whatever their role in Studio, on the plan's page: another person decides, and they still read it all |
| Why it was stopped or cancelled | Studio, and whoever follows the shop's plans on that plan's page (its owner, its managers, its finance) |
| That Mon Bro cancelled it, never why | Its buyers, on their place and on their refund |
| Who decided | Studio alone |

## 6. Tests

- `tests/src/pro/studio-campaigns.test.ts`, over the routes: the list's order and pages; each role; a plan's page while it runs, at its close, once decided and after its purchases; each act, out of turn, with the same key twice, by two administrators at once, against the close and against someone joining; a page read while the partner's word lands; what the shop, a buyer and anyone else read of it; the filters by plan; an archived product's count.
- `tests/src/db/plan-decisions.test.ts`: 0097 alone, with rows written by hand.
- `packages/contracts/src/studio-campaigns.test.ts`: the page's fields, and that its numbers add up in every example.
- The privacy matrix's rows of the three routes, and of a plan Mon Bro stopped or cancelled as its shop, its buyers and anyone read it. The reason is looked for in every one of those answers.

## 7. What's left for later

- The shop is told of a stop or a cancellation by an event (`campaign.stopped`, `campaign.resumed`, `campaign.cancelled`); the message it makes comes with Stage 5's notifications.
- `plan_cancelled` is a new word in a list that Studio's pages and the app read as closed: both read it before this slice merges (the web lane's PR #485, the app lane's `app/st6-follow-ups`). They must also accept a cancellation that gives back to fewer buyers than have paid, while a plan is being checked.
- Mon Bro's own cases for a piece not collected or not supplied (FQ135, FQ140): `api/st6-purchase-cases` (`docs/plans/stage-6-purchase-cases.md`).
