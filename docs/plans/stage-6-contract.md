# Stage 6, the contract: api slices 2a, 2b and 2c

Written on 27 December 2026 by the api thread, beside the api lane's plan (`docs/plans/stage-6-api.md` sections 2 to 8). It declares the Plans d'offre in `packages/contracts`, with their examples, so the app and web lanes build on the mock while the api lane builds the routes. Its sources: spec §10 to §13, §18, §19, §30, §32, §33; ux §11, §12, §20; T1, T7, T9, T10, T16 to T19, T28, T30 to T37, T39, T41, T54, T66; ADR-078; FQ51, FQ131 to FQ143.

Nothing here serves a request: each new operation is in `services/api/src/routes.ts` `PLANNED`, with the slice that builds it, and answers as a path the API doesn't serve until then.

## 1. Part 1, `api/st6-contract-buyer`

Seven operations:

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `listCampaigns` | `GET /v1/campaigns?zone_id=…` | anyone | `api/st6-plans-read` |
| `getCampaign` | `GET /v1/campaigns/{campaign_id}` | anyone | `api/st6-plans-read` |
| `getMyCampaign` | `GET /v1/me/campaigns/{campaign_id}` | the buyer | `api/st6-plans-read` |
| `listMyParticipations` | `GET /v1/me/participations` | the buyer | `api/st6-plans-read` |
| `createCampaignQuote` | `POST /v1/campaigns/{campaign_id}/quotes` | the buyer | `api/st6-join` |
| `joinCampaign` | `POST /v1/campaigns/{campaign_id}/participations` | the buyer | `api/st6-join` |
| `cancelParticipation` | `POST /v1/participations/{participation_id}/cancellation` | the buyer | `api/st6-leave` |

- **One plan, one shape for whoever reads it.** `Campaign` is what a guest, the public page (W01) and a buyer read. A buyer's own place is beside it, in `MyCampaign`, never inside it, so the public answer can't carry one (T9). The three numbers a shop reads aren't there: a buyer reads the confirmed places, how many there are, and whether every place is taken for now (`full_for_now`; T10).
- **The plan's id is random and opens its public page** (`pl_…`), as a shop's reference does. A guessed one answers as one that doesn't exist (T7).
- **`suspended` is one answer for every cause,** beside the state and `full_for_now`: nobody reads a shop's trouble in its plan (A14).
- **Every amount is the server's** (T38, T39): each price with how many buyers it takes, the one in force, what's missing for the next, the lowest, the highest, what is paid now, what is left at the shop at today's price and at most. `provisional_xof` goes once the plan is decided, and `final_xof` comes, so one is never read as the other (T37).
- **A plan may hold ten prices in the contract, and four on the server** (FQ131): changing the limit changes no app.
- **A quote holds nothing.** It names the terms by their hash, and joining sends back that hash and the maximum as it was read (T33, A11). Joining again, from any phone and with any key, gives the same place and the same payment back (F01), and says so (`resumed`), so the app doesn't open the partner's page by itself for a buyer who may have just paid on another phone.
- **Two new error codes,** both 409: `QUOTE_STALE` (ask for another quote and show it again, its box unticked) and `CAMPAIGN_FULL` (no place now). Each has its words in `packages/contracts/strings/shared.errors.json`.
- **A place and its payment are two things.** `state` and `ended_because` say what became of the place, and never change once it ended; `payment_state` and the amounts say what became of the money since. So a place that ended while the partner hasn't answered still says not to pay again (T35), and a place already confirmed keeps its state while its payment is looked at again.
- **The partner's page** is `pay_url` in the payment's own read, once the partner has given it, and only while the payment is `pending` and its place `paying`: it's gone from the end of the five minutes, the close, the buyer's leaving or the partner's answer, though the payment may still be checked (T35).
- **The buyer's fees** (none in the pilot) don't come back once their payment has given a place: no refund gives them back until the partner's contract says so (`docs/plans/stage-4-contract.md`). So `back_if_cancelled_xof` is the product's money, whole, and the page says beside it that the fees stay paid. A payment that gives no place comes back whole, fees included (`services/api/src/money/paid-orders.ts`). It's said before the buyer accepts, on the plan's page and in the quote (spec §13).
- **The buyer's own place and payment are looked at first** when they ask for a quote or join: « Rien n'a été débité » (`QUOTE_STALE`, `CAMPAIGN_FULL`) is never the answer to someone whose payment isn't settled.
- **Why a payment was refused isn't said yet** (ux §13, « Voir le motif » when there is one): the partner's reasons come with its contract, and then an optional field.
- **A plan's pictures, product and place** are frozen at publication (T72). The pickup gives the days too.
- **« Vers 18 h 10 »:** `result_expected_at`, always given, and `decided_at` once it's so (FQ137).
- **A shop's public page** gives its open plans (`campaigns`, B31, W03): optional until every client reads it.
- **Three formatters for every client,** in `packages/domain/src/format`: a day (`formatDay`), an hour (`formatTime`) and both (`formatDayTime`), in the branch's time (T48), at the web lane's ask.

**Changed, all optional,** so no other lane's code breaks: `PublicStorefrontView.campaigns`, `Payment.pay_url` and the payment's plan. `PickupPlace` moved between two files of the contract, unchanged.

**What the tests hold** (`packages/contracts/src/campaigns.test.ts`): each example adds up as the domain's own arithmetic does (`packages/domain/src/money/campaign.ts`): the price in force, the next one, the deposit, the balances, what comes back; a public answer has no field of a buyer; a place's state, its reason and its amounts agree. The app lane's own rules pass on them too.

**Reviews.** A fresh subagent read the first draft on 26 December 2026 and the corrected text the same evening; each point is fixed or answered in the pull request.

## 2. Part 2, `api/st6-contract-shop`

Seven operations, all at one branch, for its people:

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `getBranchCampaignReadiness` | `GET /v1/branches/{branch_id}/campaign-readiness` | `publish_offers` | `api/st6-checks` |
| `previewBranchCampaign` | `POST /v1/branches/{branch_id}/campaign-previews` | `publish_offers` | `api/st6-checks` |
| `publishBranchCampaign` | `POST /v1/branches/{branch_id}/campaigns` | `publish_offers` | `api/st6-publish` |
| `listBranchCampaigns` | `GET /v1/branches/{branch_id}/campaigns` | `publish_offers`, `view_settlements` | `api/st6-publish` |
| `getBranchCampaign` | `GET /v1/branches/{branch_id}/campaigns/{campaign_id}` | the same | `api/st6-publish` |
| `cancelBranchCampaign` | `POST …/campaigns/{campaign_id}/cancellation` | `publish_offers` | `api/st6-end` |
| `reportPurchaseNotSupplied` | `POST …/purchases/{purchase_id}/not-supplied` | `publish_offers` | `api/st6-not-supplied` |

- **A draft stays on the shop's phone.** The check (`previewBranchCampaign`) says every problem at once, each on its own field with what would be right (T31), what a piece brings at each price, and what buyers will read. It takes the draft as it's typed: a row half filled, or 0, is a problem on its field, never a refusal. It keeps nothing. The publication names what was read by its hash (`terms_hash`): if the product, the address or the hours changed since, `PREVIEW_STALE`, and the page checks again.
- **The limits are the server's** (`CampaignLimits`; FQ131 to FQ133, FQ141): changing one changes no app.
- **Whether the shop may publish** is one word, `can_publish`. What it lacks is `CampaignEligibility`, which the merchant's answer already has; and for an address with a check of its own, where that stands (`check_state`; FQ146). It's never no without one of the two saying why: a branch suspended alone reads `suspended` too.
- **The three numbers** (T10, T37), paid, being paid and free, are the shop's and Studio's alone. No answer here has a buyer, a phone, a network or a payment (T9, T13). When a purchase ended because its payment was taken back, or by a case, only whoever may read a sale's case is told why (`manage_branches`).
- **The result's amounts are those of the sales that stand** (M15): when one ends without a sale, its part leaves both, so the shop never reads as its own money that went back. The price and the buyers stay the decision's (T36).
- **Why a plan takes nobody new** is said to its shop (`stops`) and never to a buyer (A14).
- **A plan's purchase is an ordinary reservation, of a fourth source** (ADR-078): `ReservationSourceType` gains `campaign`, and the field `campaign` of a reservation or a purchase says the final price, what was paid online and whether its last day has passed. It never lapses, and its buyer can't cancel it any more (T43; FQ135).
- **« Je ne peux pas fournir »** (FQ140) gives a reason that Mon Bro alone reads. A customer's open case doesn't stop it. The unit is released as any reservation's; a piece broken or lost is also recorded as such, or it would be sold again.
- **Cancelling a plan asks its shop for no reason:** handoff 8 has none. Mon Bro gives one when it cancels (part 3).
- **M18's running plans** are `listBranchCampaigns` with `view=running`: the money page has no second list.

**What changes for clients already there,** all served from `api/st6-purchase` on:

- the reservation's source is a closed list that gains a word, `campaign`. Both apps read it before that slice is on `dev`;
- optional fields: `campaign` on a reservation and a purchase, `payment_id` for their buyer;
- `listBranchPurchases` takes `campaign_id`. It lists nothing with it until then, since no purchase comes from a plan;
- a manager who can publish plans without handing pickups over reads the purchases plans made, and no other.

**What the tests hold** (`packages/contracts/src/branch-campaigns.test.ts`): the fields each reader has; the prices, the dates and the sums of every example, by the same checks as the buyers' part (`campaign-examples.testing.ts`); a draft as it's typed; when a purchase says why it ended.

## 3. Part 3, `api/st6-contract-studio`

Three operations, for Studio (S06), all built by `api/st6-studio`:

| Operation | Method and path | Who |
|---|---|---|
| `listStudioCampaigns` | `GET /v1/studio/campaigns` | administration, support, finance |
| `getStudioCampaign` | `GET /v1/studio/campaigns/{campaign_id}` | administration, support, finance |
| `decideStudioCampaign` | `POST /v1/studio/campaigns/{campaign_id}/decisions` | administration |

- **The page has counts, not a roster.** Spec §19 asks for the roster and the confirmation states; T13 keeps who takes part, and their payments, off a page that needs neither. So each place is counted: paid, being paid, free; where its piece is (`stock`); what became of it at the close (`close`) and at the counter (`pickups`). Someone's own purchase is read from their payment or their case, where the reading is audited.
- **The close accounts for every place on its list:** those paid, those not settled yet, and the others by reason, in the words a buyer's own participation uses (`ParticipationEnd`). They add up at every moment, for a plan cancelled after its close too.
- **The stock is said as it is.** The decision moves no piece (`docs/plans/stage-6-api.md` section 6): its jobs do, a moment after. Until then the pieces are `kept`.
- **From a count to what's behind it:** the cases and the payments to check are asked for by plan (`campaign_id` on `listStudioSupportCases` and `listStudioPaymentsToCheck`). Both answer since `api/st6-studio` (`docs/plans/stage-6-studio.md`).
- **The delay at a close** is one flag, `late`: a plan that closed and isn't decided a minute after the hour its price was expected (spec §33; FQ142). The clock alone says it, so a check that never started is late too. The plans not decided are listed the soonest to close first, so a late one comes before the others.
- **Three acts** (FQ143): stop, resume, cancel, each with its reason. No price, date, place or close can be changed (T36). Each answers the plan's page as it is after. What a cancellation would give back is on the page before it (`if_cancelled`), as for the shop's own: there's no separate preview, and the page read again right before the question is the web lane's.
- **The reason of a stop and of a cancellation is read by the shop** (`stopped` and `cancelled.reason` on `BranchCampaign`), never by a buyer (A14). A stop is still said once the plan has closed: it's why nobody else could join. A resume's reason stays in Studio.
- **S03's missing things** are already on the merchant's page: `campaign_eligibility` and each address's check. Nothing is added.
- **« Plan d'offre » on a payment's page** (S09) and on a case's money (S07) is `StudioPaidOrder.campaign_id`, the way to its plan. A refund, a shop's sale and a difference lead to the payment, so to it.
- **Archiving a product** says how many running plans sell it (`CatalogArchivePreview.affected.campaigns`). It changes none of them (T72).

**Said later, with the slice that made it true, or will:** why money goes back when Mon Bro cancels a plan (`plan_cancelled`, a new word of `RefundReason`, since `api/st6-studio`), and the case kinds for a piece not collected or not supplied, with what the shop said of the second, and no words for a buyer who doesn't read the case (since `api/st6-purchase-cases`). A closed list that gains a word breaks a page that doesn't know it, so the web and app lanes read it first.

**What the tests hold** (`packages/contracts/src/studio-campaigns.test.ts`): the page's fields, and that no name but an operator's, no phone, payment or reference is among them; that every place, piece and purchase is counted once; that a plan is late only while it waits past its hour; that a decision always says why and takes nothing else.
