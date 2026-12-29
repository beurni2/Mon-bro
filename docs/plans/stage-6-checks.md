# A Plan d'offre checked before it's published (`api/st6-checks`)

Stage 6's slice 4a (`docs/plans/stage-6-api.md` section 4), by the api thread. The defaults of FQ131 to FQ133 and FQ141 hold until the founder says otherwise. Two reads for M13, and what a shop lacks told wherever its file is shown. Nothing is published: that's slice 4b, which asks the same functions again under its locks.

## 1. What's added

| Operation | Who | What |
|---|---|---|
| `getBranchCampaignReadiness` (`GET /v1/branches/{branch_id}/campaign-readiness`) | The branch's owner and managers (`publish_offers`) | Whether the shop may publish at this address, what it lacks, and the limits a plan has now |
| `previewBranchCampaign` (`POST /v1/branches/{branch_id}/campaign-previews`) | The same | A draft judged: each problem on its own field, the deposit's range, what one piece brings at each price; with no problem, what a buyer will read, and the hash that names it |

Both are reads: no key, nothing kept or told, and no lock but the caller's own grants, shared. The draft stays on the phone. Any other person at the branch gets FORBIDDEN; anyone else, NOT_FOUND, as for a branch that isn't there (T7).

No migration.

## 2. Whether a shop may publish

`services/api/src/authz/campaigns.ts` `campaignEligibility`, the only place that decides it (T6). Three things, each named apart (spec §18):

| Missing | What it asks |
|---|---|
| `settlement_identity` | A payout account the partner has checked, in the name Mon Bro verified (FQ129) |
| `operational_readiness` | The shop's file approved with « Plans d'offre » among its activities |
| `paid_feature` | The zone open, and the switch « Plans d'offre » on at each of its places |

`suspended` when Mon Bro restricted the shop, or switched everything off there. `mayPublish` gives M13 its one word, `can_publish`: nothing lacking, and an address with a check of its own approved (FQ146). That check is said apart, by `check_state`; the publication asks the same function. With paid joins off, a shop may still publish: its plan takes nobody meanwhile (T44).

`getMerchant`, `getStudioVerification` and `getStudioShop` say the same, for any of the shop's checked addresses (any at all while none is), and no longer `not_started`.

## 3. The draft's rules

`services/api/src/campaign-terms.ts`, pure, with the instant, the branch's hours and its free units given.

- **The product:** registered at this branch, sold now, in the catalog, in a condition its published version still allows, with an approved photo (T65, T71; FQ67). What isn't sold is said before a missing photo. A registration of another branch answers as one that never was.
- **The places:** 2 to 1,000, and no more than the branch has free in that condition (FQ141, A09), counting what a reservation past its deadline gives back, as the shop's stock page does.
- **The prices:** two to four, the first from one buyer; buyers rise, prices fall (FQ131, T31), and each price after the first asks for more buyers than the minimum (ADR-085), so a high minimum leaves room for fewer prices. A row half typed, or with a 0, is `missing` on its row; the rows whole are still judged beside each other.
- **The minimum and the warranty:** at least one buyer, and at least one place above it, for a second price; none to sixty months, as an offer's.
- **The payment:** the full price, or one deposit: 20 to 30 % of the lowest price, by steps of 500 F CFA; none under 1 500 F CFA (FQ132).
- **The dates:** open at once, or within 14 days if the shop says when (a limit of the server's, added to FQ133: the app's page doesn't offer it yet), for 1 to 14 days; collected from at most 7 days after the close, for 3 to 14 days; the first and last on days the branch opens (FQ133). A branch's day is a UTC day.
- **A bound is one the shop can take:** a whole minute, a day the shop opens, and places no more than its free units. When what it depends on is refused itself, it's measured from the nearest value allowed; when that's missing, from the earliest and the latest it could be. An earlier end of cancellations is judged only when the shop gave one.
- What can't be read at all (a day that doesn't exist, a deposit with the full price) is INVALID_REQUEST on its field; what isn't allowed is a problem in the answer, with its bound.
- The domain's `scheduleProblems` and `campaignTimeProblems` have the last word: terms with no problem here that they refuse stop the request.

## 4. The hash

It covers what the shop read: the product by its version, its condition and the photo shown, whether money is simulated, and everything the preview says a buyer will read, the address and its hours included. The free units aren't in it: they move with each sale, and the publication counts them again. The publication (4b) names this hash, and refuses if it moved.

## 5. The contract

Part 2's shapes, corrected before any app reads them: `opens_within_days` in the limits; a day's `latest` is its start; two examples whose bounds were wrong.

## 6. Tests

- `services/api/src/campaign-terms.test.ts`: each rule at its bound and just past it.
- `tests/src/pro/campaign-drafts.test.ts`: over the routes, each thing a shop can lack, who may, the preview's answer, the hash with each thing that moves it, the stock by condition, a product paused, unavailable, removed, archived or without a photo.
- The privacy matrix: both reads, at the first branch, the second, a suspended one, a competitor's and one that isn't there. A preview with no problem, whose product shows a photo, is read by the scanner with slice 4b's planted plan.
- The merchants' and Studio's verification tests: `pending` where they said `not_started`.
