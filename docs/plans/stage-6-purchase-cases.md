# A purchase nobody collected, or that the shop can't supply: Mon Bro's own cases (`api/st6-purchase-cases`)

Stage 6's slice 9b (`docs/plans/stage-6-api.md` sections 7 and 9; spec §13, §17; S07, M19; FQ128, FQ135, FQ140), by the api thread, over 8b and 9. A plan's buyer paid online, so their purchase never lapses: past its last day it reads `late` and waits. From here somebody at Mon Bro looks at it. And when a shop says that it can't supply a piece, somebody at Mon Bro reads why.

## 1. What's added

| What | Where |
|---|---|
| The two cases: opened, and the first one ended by itself | `services/api/src/purchase-cases.ts` |
| Their rows, and what each may become | migration 0098 |
| The worker's `purchase.uncollected` and `purchase_case.end` | `worker-loop.ts`; queued by `campaign-purchases.ts` and `campaign-places.ts` `nothingLeftToCollect` |
| The first one decided for its buyer | `studio-decisions.ts`; `side-state.ts` `decidedElsewhere` |
| The second one closed | `studio-support.ts` `resolveStudioSupportCase` |
| The words the shop reads when the first ends by itself | `strings/pro.cases.json` |

The contract gains two case kinds, one kind on the shop's side (`not_collected`) and `StudioNotSupplied`; `message` becomes optional in the two commands that end a case, and absent from what they leave, for a case whose buyer doesn't read it.

## 2. A purchase nobody collected (`purchase_not_collected`; FQ135)

**It opens by itself at the end of its last day,** by a job queued when the purchase was made. If it was collected or ended by then, there's nothing to open. Mon Bro reads it with the payment, the plan and the account (S07). The shop reads its own side of it (M19, `not_collected`): that sale, and what Mon Bro writes to it.

**Nothing is held and nothing is decided alone.** The code still works, the shop may still hand the piece over, and nobody loses a deposit without a person's decision (T43). It ends in one of three ways:

- **Handed over:** the case ends by itself a moment after, and the shop reads that its customer came.
- **Its money goes back by anything else** (the partner took it back, the shop couldn't supply it, its buyer's own case was decided for them): it ends by itself too, and the shop reads that the sale ended without its customer, and nothing about the piece: it may be the shop that hasn't got it.
- **An administrator gives the money back,** once the shop was asked and has answered, or had its two days (FQ128). It's the only decision there is: nobody may say that a piece still at the shop was supplied, nor leave its money to the shop. The place ends, all that's left of the payment is owed back, and the unit goes back to the shop's stock. The shop reads the decision and may contest it, as any.

**Its buyer's own case comes first.** While a problem with the shop that the buyer wrote about that sale goes on (a `payment_problem` that holds its money: not supplied, asked more, defective, different), this one isn't opened: the worker looks again every hour. If the buyer writes once it's open, their case decides, and this one can't be: `can_decide` is false and a decision answers STATE_CONFLICT. Once theirs finds for the shop, this one can be decided again, until they contest it. A question of the buyer's that holds nothing changes nothing here (FQ130).

## 3. A piece the shop can't supply (`purchase_not_supplied`; FQ140)

**It opens in the transaction that ends the purchase,** at the same instant, with what the shop said: its reason, the name of who said it if they gave one, and when (`not_supplied`). The money left already, so there's nothing to decide. The shop has no side in it.

An administrator closes it with an internal reason. `message` isn't sent: nobody outside Studio reads this case.

## 4. Who reads them

- **Support, finance and administration,** as every case about money (FQ71). Only an administrator ends one.
- **Nobody follows or ends one about their own money** (FQ150): whoever made that purchase, or holds a role at that shop, reads it and does no step of it (`caseActor`).
- **Never their buyer** (T7): it isn't in their list, and its address answers as one that doesn't exist. Their purchase and their payment tell them what they need to know. The case names their account so that whoever at Mon Bro has to reach them can (S04), with the trace that this leaves (T56).
- **The shop reads the first one's side,** by whoever manages the branch, and never the second: what it said isn't given back to it (T9).

No event leaves for their buyer: a push about a case is for a buyer who has one. The first one's shop has those of any side of its own (`branch_case.opened` and the rest), with ids alone (T46).

## 5. When two things happen at once

A case's lock comes before its order's (ADR-077). So what ends a purchase, under the order's lock, never touches its case: it queues the job that ends it. Between the two, the case reads `can_decide: false`, and any preview made before is worth nothing. A handover and a decision at the same moment both take the order: the second finds that it's over (STATE_CONFLICT).

## 6. What the database keeps (0098)

- A case nobody collected is opened only for a purchase still to hand over, once its last day has passed, for its own buyer, with its shop's side, one at a time.
- It ends only once the piece was handed over or its money went back, whatever wrote it. Its one decision is `given_back`.
- A case not supplied is opened only for what a shop said, at that instant, and once for good.
- Neither carries words for its buyer.

The migration queues the job of every purchase that waits already, on its own last day.

**Known limits:**

- During the minute when this server and the one before it both run (T59), what the older one does knows nothing of these cases: a purchase it makes, or a piece it hears isn't supplied, has none (S06 counts the late pickups and the pieces not supplied all the same); and a handover it makes leaves its case open, though nothing can be decided there any more. « Paid joins » is off everywhere until after this slice, so there is none.
- After a decision of this kind, a buyer whose own case had found for the shop may still contest that one, as after any end of a sale. Their money went back already, and nothing goes back twice.
- An end signed by nobody, or by an operator, is what the server writes; the database checks whose it is on the case itself, not again on each step.

## 7. Tests

- `tests/src/pro/purchase-cases.test.ts`, over the routes: opened at the last instant, for whom, and for nobody else; collected in time; given back before that day; handed over after; the buyer's case before it, after it, found for the shop and contested; given back once the shop answered, or didn't, and contested by it; the payment taken back; not supplied; the handover at once with the worker's look, and with the decision, both ways; support opening the buyer's account through it; proofs on both; each rule of 0098 alone, and what it queues for purchases made before.
- `services/api/src/authz/decide.test.ts`: who reads each kind.
- `packages/contracts/src/shop-money.test.ts`: the examples of both, and the shop's side beside Studio's.
- The privacy matrix's rows of the cases, with what the shop said planted: Studio alone reads it.

## 8. What the next slices take from here

- **The web lane** drops the words it had ahead of the contract, and shows what the shop said. `money.decision` is the last one made about that payment, in any case: it isn't this case's own.
- **The app lane** has words for the shop's side `not_collected` (M19).
- **Stage 5's push** may tell a buyer that their last day is near: this slice tells them nothing.
