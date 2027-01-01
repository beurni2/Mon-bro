# What a plan saved its buyer (`api/st6-not-supplied`, second commit)

Stage 6's slice 8b, second part (`docs/plans/stage-6-api.md` section 7; spec §20; B27; A13; T45; FQ109), by the api thread, over the purchases of 7b, the counter of 8a and the refunds of Stage 4. « Mes économies » already lists a plan's purchase with what was paid. From here it says what it saved, as for any other purchase, and what came back since.

## 1. What it's measured against

FQ109 says it for every purchase: the lowest price another shop had confirmed for the same pack, new, in the buyer's zones, at the moment they reserved. For a plan that moment is when the plan's one price becomes theirs and their reservation is made, a few moments after the close: `campaign-purchases.ts` `makePurchase` calls the same `keepReference` as the three other ways to reserve.

- **Not when they joined.** Nobody knew the price then, a day's price lasts 24 hours, and a plan may run 14 days.
- **The zones** are Mes zones and the plan's own branch's, as for a day's price: a plan has no request.
- **Its own shop's price** never counts, nor one whose day is over, nor another condition (0055 refuses them too).

The saving is that price less the plan's final price, recorded once at the handover (`keepSaving`, unchanged). The price difference given back is the buyer's own money: it's never part of what was paid, nor of what came back.

## 2. Once money went back

A case decided for the buyer after the handover says that the product was returned or never received, and gives back what they paid through the partner (FQ128). A purchase whose product the buyer doesn't have saved nothing (spec §20). « Mes économies » then says, on that purchase:

| What the partner confirmed | `refunded_xof`, `corrected_at` | `saved_xof` |
|---|---|---|
| Nothing yet | Absent | As recorded |
| What was paid through the partner: the deposit, when the rest was paid at the counter; or the whole | The sum, and when | 0 |

What was paid stays as it was (T59). The total adds up `saved_xof` as each purchase says it, but for those paid with the simulated partner's money: each says its own under « Simulation », and nobody saved real money there (T44, T45).

**Nothing is written again.** The record made at the handover never changes; what came back is read beside it, from the refunds themselves, once the partner confirmed them (T34). So a refund counts once whatever is sent twice, and no second record can disagree with the first.

**A payment the partner took back** isn't a refund of ours: until a case is decided, the purchase and its saving stay as they were, even if the partner took back the whole. Decided for its buyer, the purchase saved nothing, though no refund of ours will ever say so: their money is with them already, and the product isn't. Finance follows that money (`docs/plans/stage-4-disputes.md`).

## 3. Who reads it

Its buyer alone, as before. The two fields are in the contract since Stage 6's; they enter the buyer's whitelist here (T9). The contract gains one example, a purchase given back whole.

## 4. Tests

- `tests/src/pro/campaign-savings.test.ts`, over the routes, with the simulated partner: the total, which leaves a plan's purchase out beside one paid at a counter; another shop's price when the plan is decided, not when they joined; the plan's own shop's price, and one whose day is over; a price difference given back before the handover and after it; a deposit given back, before and after the partner says so, which it says twice; everything given back; one given back beside another that isn't, page by page; a purchase nothing measures.
- `tests/src/counter/savings.test.ts` and `tests/src/db/savings.test.ts`, unchanged: the three other ways to reserve do what they did.
- The privacy matrix's rows of `getMySavings`, for each role.
