# A piece the shop can't supply (`api/st6-not-supplied`)

Stage 6's slice 8b, first part (`docs/plans/stage-6-api.md` sections 7 and 9; spec §12, §13; F12; FQ140), by the api thread, over the ends of 7d and the counter of 8a. A plan succeeded, a buyer paid and waits for their piece, and the shop hasn't got it: it broke, or was lost. From here the shop says so on that sale (« Je ne peux pas fournir », M16), and the buyer has their money back at once.

## 1. What's added

| What | Where |
|---|---|
| `reportPurchaseNotSupplied`, in the contract since `docs/plans/stage-6-contract.md` | `services/api/src/campaign-not-supplied.ts` |
| A place ended by its shop's word, as by its buyer's | `campaign-places.ts` `endPlace`, which `cancelParticipation` uses too |
| Who said it, why and when | migration 0096, `app.not_supplied` |
| A manager reads the purchases the branch's plans made (`listBranchPurchases`, `getBranchPurchase`), to find the one to say it of | `purchases.ts` `mayRead`; `authz/decide.ts` `branch.purchases` |
| A case's decision, once the shop has said it | `studio-decisions.ts` `endsNow` |

The contract keeps its operations and its fields. It had said already that a manager reads these purchases; only the words on a case's preview are new.

## 2. Who may say it, and of what

Whoever may publish the branch's plans (FQ140: the owner, or a manager), for one purchase at a time, with a reason of 300 characters at most. The others at the shop get FORBIDDEN; anyone else, or a purchase of another branch, NOT_FOUND (T7).

- **Of a purchase still to hand over,** its last day passed or not (FQ135). One handed over or ended answers STATE_CONFLICT.
- **Only of one a plan made.** For any other, no money went through Mon Bro: its buyer reports the pickup (B30).
- **A shop that may publish no more may still say it:** a suspension is no reason to keep someone's money.
- **An open case doesn't stop it.** The buyer needn't wait for a decision to have their money. The case holds nothing any more, and what Studio had read of it before no longer stands. Read again, it can only be closed as given back, which moves nothing more: nobody may say any more that the piece was supplied, and there's nothing left to ask the shop (FQ128).

**A manager finds it.** They may publish the branch's plans without confirming its pickups (FQ35), so they read the purchases its plans made, and no other: any other reads as one that isn't there, and the list leaves it out. They still confirm no pickup.

## 3. What it does, in one transaction

1. The buyer's place ends, `not_supplied`, and their order with it (T34).
2. All that's left of what they paid for the product is owed back. A price difference already on its way isn't counted twice: both together make what they paid, never more (F12, T39). The shop's share of that sale is gone.
3. The purchase reads ended on every page: nothing to pay, no code, nothing to hand over.
4. The reason is kept with who gave it and when. **Mon Bro alone reads it:** no answer, no event and no log carries it, to the shop itself included (T9).

The others keep their place, and the final price doesn't move (T36).

Then the worker gives the unit back to the shop's stock, by the job of 7d: it covers first what the shop is short of, else it's free again. So a piece broken or lost must also be recorded as such (`recordStockMovement`), or it would be sold again.

**Who reads why it ended.** Its buyer, and everyone at the shop who reads the purchase, a cashier too: the shop itself said it (7d's section 2).

## 4. When something else happens at the same moment

The plan's lock comes first, then the order's, as for every end of a place (T24, ADR-079). A handover, a case, its decision and the partner's word all wait for the order too, so one of them comes first and the other finds what it left:

- handed over first: nothing can be said of it any more (STATE_CONFLICT);
- said first: the counter finds that it ended, and hands nothing over;
- the partner took the payment back first: it has ended already, and nothing is owed;
- said twice with the same key: the same answer. By two people at once: one of them reads that it has ended.

## 5. What the database keeps (0096)

One row for each place that ends so, with its purchase, at the instant it ends. A place can't end `not_supplied` without it, and it can't be written for any other. It's never changed or removed.

## 6. Tests

- `tests/src/pro/campaign-not-supplied.test.ts`, over the routes: a deposit; a full payment whose price difference was already leaving; the last day passed, for a shop that's restricted; who may say it; the purchases it can't be said of; each race of section 4, both ways; an open case, asked of the shop or not, until Studio closes it; the reason, looked for in every answer the buyer and the shop read.
- `tests/src/counter/purchases.test.ts`: a manager of a branch without a plan lists nothing, and each of its purchases reads as missing.
- `tests/src/db/plan-purchases.test.ts`: 0096 alone, with rows written by hand.
- `tests/src/pro/campaign-random.test.ts`: the shop of a plan drawn at random now fails to supply some.
- The privacy matrix's rows of the new route and of the two reads, for each role.

## 7. What the next slices take from here

- **The rest of 8b:** Mon Bro's own case for each piece not supplied or not collected (FQ135, FQ140), whose new kinds the web and app lanes must read before a page can show them. What a saving says once money went back (B27) is done: `docs/plans/stage-6-savings.md`. Until that case exists, nobody at Mon Bro reads the reason, who gave it or when, but in the database: it comes before « Paid joins » opens to real buyers.
- **9, `api/st6-studio`** (`docs/plans/stage-6-studio.md`)**:** S06 counts the pieces not supplied apart from the other ends.
