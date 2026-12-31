# Several pieces per buyer in a Plan d'offre

Api lane, 30 December 2026. ADR-095, FQ160. The founder, the same day at 21:09 UTC, in the project's chat:

> on bon plan add the option where merchant can choose the quantity each user can purchase when doing a campaign or offering a bon plan and the option where a buyer can reserve more than one

They chose « Count pieces » at 21:16 UTC on « Lower a plan's price by counting buyers or pieces? », and at 21:27 UTC, in the app lane's thread, on its drawings:

> good but remove the section minimum the pieces reservees, and for the wording ' un acheteur peut en reserver 3 ou plus ' put better simple wordings

Sources: those answers; B15 to B21, M13 to M16, S06, W01; T1, T10, T22 to T24, T28, T31 to T39, T54, T59, T72; FQ131, FQ141, **FQ160**; ADR-079, ADR-085, **ADR-095**. The screens are the app and web lanes'.

## What changes

| | Before | Now |
|---|---|---|
| What a buyer takes | One piece | From one to the most its shop allows, chosen before paying, and not changed after |
| What a plan counts | Buyers | Pieces: its places, what's paid, what's being paid, each price's threshold, « Encore 3 pour… » |
| A minimum | Set by the shop | None: a new plan succeeds from the first piece paid, and its first price holds from one piece |
| What a buyer pays | The deposit or the highest price | That, for each piece, in one payment |
| The final price | One, for everyone | The same: one price for one piece, times the pieces of each |
| Collecting | One piece | All of a buyer's pieces, at once, against one code |

A buyer still has **one place** in a plan (T32), which holds its pieces: one quote, one payment, one code. To change how many, they leave the plan and join again, while it's open. They leave with all of them, and a shop that can't supply says so of the whole purchase.

A plan published before keeps its terms (T31): one piece for each buyer, its minimum, and everyone's money back below it.

## The contract

- `CampaignTerms.max_each`, « Maximum par acheteur »: absent is 1, so an app that doesn't know it publishes what it did. From 1 to the plan's pieces, 50 at most (`CampaignLimits.max_each`, FQ160), and never so many that one buyer could owe more than 1 000 000 000 F CFA, or, with several, pay online more than the partner pays a shop at once: a sale's share is never cut in two (stage-4-payout-ceilings.md). One piece may always be sold, however dear, as before. `CampaignTerms.minimum` absent is 1. It's still taken, from the app of today, until the new one is out.
- `max_each` on every plan. `confirmed`, `places`, `tiers`, `next`, `minimum`, `being_paid` and `free` count pieces.
- `createCampaignQuote` takes `quantity`, 1 without: past `max_each`, INVALID_REQUEST naming it; past what's free, STOCK_CONFLICT with how many this buyer could take, said only when fewer are left than they asked for; none free, CAMPAIGN_FULL. Its body may be left out, as the app of today does: one piece. A quote's amounts are for all its pieces; the price of one is the plan's.
- `Participation.quantity`; its amounts are for its pieces.
- A plan's shop reads people and pieces apart: `if_cancelled.pieces` and `result.pieces` beside `buyers`. What it gives back is `pieces` times what one piece pays online; once a plan ended without a sale, `back_buyers` beside `back_xof` says to how many buyers.
- `quantity` on what a payment is for (`PaymentProduct`) and on the sale a shop's case is about (`BranchCaseSale`): their final prices and amounts are for all the pieces, so a page names how many beside them. Optional until every page reads it. The app lane's review of its own pages found the same gap elsewhere, corrected in a branch of its own (`api/st6-pieces-said`) wherever an answer names a sale's product and its amount: a shop's blocked sale and each sale of its payout (`BranchBlockedSale`, `BranchPayoutSale`); Studio's reads of the same two (`StudioHeldSale`, `StudioPayoutSale`), its refunds (`StudioRefundSummary`, `StudioRefund`), the payments a search finds (`StudioPaymentFound`) and what a support case is about (`StudioSupportSubject`); and a purchase in the buyer's history (`PurchaseSummary`). An offer's and a price's purchases say theirs too.
- A purchase has had a quantity since offers did; a plan's now says its own, with the final price of all its pieces.
- What a shop says or types of its plan (M13's guidance): « à 10 acheteurs » and « à 10 pièces » fill the same rows, and a minimum it still says is heard and not used by the new app. How many one buyer may take isn't among what it hears: « 2 pièces par client » fills nothing, and the shop is asked to check, as before. Its instructions to the model change only with the next paid evaluation (FQ93).

## The database (migration 0110, expansion only)

`campaign.max_each`, `campaign_quote.quantity` and `participation.quantity`, each 1 for everything there. The rules that counted places now add up their pieces: no more taken than the plan has (`keep_participation`), what it ends with and its price (`check_campaign_end`), its roll, the units kept for its buyers (`units_kept`), and what each collects (`keep_reservation`). A quote says its plan's terms for its pieces.

A plan decided from here on keeps « rules 2 » with its end, those that count pieces; 1 counted buyers, and is the same number for a plan of one piece each.

## In which order it goes out

1. This pull request brings the server, and the readers of the three apps with it: the app, Studio and the public pages take a plan of several pieces before any shop can publish one (T59). Studio and the public pages read an answer without the new fields as one piece each. The app's page of a plan, for its shop, asks for them, so the app goes out once this server is on `dev`, and never before it.
2. The app then offers « Maximum par acheteur » and lets a buyer choose how many, in a pull request of its own. An app of before that shows such a plan's pieces, and joins it for one.
3. Until then every plan is of one piece each, and answers what it did.

A command sent again within thirty days gets the answer kept for it (T54), so one given before this release has none of the new fields: they are optional where such an answer can be read, or read as one.

## The rules

- **The last pieces go to one buyer** (T24): under the plan's lock, a place is taken for all its pieces or not at all.
- **A payment that comes once its hold is over** has its place again only while all of its pieces are free (T35, F05). Otherwise all of it goes back.
- **The price** is the tier of the greatest threshold at or below the pieces confirmed at the close (T36). It's still the same for everyone, and never changes.
- **T39 by the piece:** a buyer of q pieces pays q × D now, owes q × (P − D) at the counter, or gets q × (M − P) back.
- **No page says how many another buyer took** (T9, T10): a plan says pieces, and its shop reads people and pieces in all. A buyer who asks for more than what's left is told how many they may still take, as T24 asks (« an explicit conflict and what is still available »). With the public count of paid pieces beside it, that says how many are being paid at that moment, never by whom.

## Tests

First, from the arithmetic above and the races: tests/src/pro/campaign-pieces.test.ts. Then the plan's existing files, unchanged but for what the founder changed: today's plans, at one piece each, must answer what they did.
