# Stage 4: a sale reported again after its decision

`claude/reported-again-17983692004992`, on 27 December 2026. One migration, `0083_reported_again.sql`: two indexes and a check, each a little wider. No route; one field more in what Studio reads of a case. Its sources: spec §16, §17; S07, S09, M18, M19, B30; T9, T24, T42, T43; F14; FQ72, FQ125, FQ128, FQ130, FQ145; `docs/plans/stage-4-disputes.md`, whose sections 2, 3 and 7 it amends.

## 1. The rule

A buyer reports a problem with a shop, and the sale's money waits until Mon Bro has decided (T42). Found « Remis comme convenu », it can be paid 48 hours after the decision. The buyer may contest that decision once, and that holds the money again. The buyer may also report the same sale again: something new may have come up, and Mon Bro has to read it.

**The founder's answer (FQ145, 27 December 2026):** that later report is read, and its shop is paid on time, unless Mon Bro asks the shop about it.

| | The sale's money |
|---|---|
| **Reported, not decided yet** | Held |
| **Found supplied as agreed** | Free 48 hours after the decision, or after the pickup if that's later (FQ125) |
| **The buyer contests that decision,** once | Held again, until it's answered |
| **Reported again after that,** once the product was handed over | As it was: that report holds nothing, and its own decision doesn't start the 48 hours again |
| **The shop is asked a question about that later report** | Held from that question until it's decided, then 48 hours |
| **Another decision about that sale is contested:** the later report's own, or one on a report made before the pickup | Nothing more is held, unless its shop was asked about it since the product was found supplied as agreed |
| **The buyer was right after all,** whichever report it is | Given back as for any report (FQ128): out of the shop's share if it's still at the partner; else the shop owes it, and the refund waits for that money. While only the partner can say which, the decision waits, and holds the money from the moment it's made |

Three points the answer leaves open, taken the safest way, each easy to change:

- **A report made before the pickup isn't the first,** even one decided after it. What was looked at then is the sale, not the product, which nobody had yet. The first problem with the product itself, reported once it's in the buyer's hands, holds the money as any first report does. Until Mon Bro has decided one of those, what was decided before the pickup may be contested too, one at a time, and holds the money until it's answered, as it always did.
- **« The buyer's one appeal » is that decision's:** the first, on a report made since the pickup, that finds the product supplied as agreed. An appeal against any other, reported later or before the pickup, is read and answered, and holds nothing by itself.
- **From then on, each decision may be contested once whatever else goes on about the sale,** and in any order. A later report goes on beside them, and takes no one's place. So a payment may have several open cases about its shop: one not decided at most, and those that are contested.

**What each side is told.** Its buyer isn't told that their report holds nothing, and reads nothing of what the shop was asked (T9). If it's decided for them once the shop was paid, they read what any buyer does then: their money comes back when the shop has given it back (FQ128). The shop reads what each case blocks of its money, as before: nothing, for such a report, until the question. Studio is told whether a case holds the money, and that a question will.

## 2. How

- `services/api/src/side-state.ts`: `foundBefore`, when the product was found supplied as agreed on another report, made since the pickup, that this one comes after; `comesAgain`, one that does; `sideCounts`, any other, or one whose shop was asked since then, or on which a decision to give the money back waits; `sideHolds`, one that counts and is open; `sideHoldsSince`, from the report or its appeal, or from that question or decision for one that comes again. All is read from the cases themselves at each read; nothing is written on the sale.
- `services/api/src/money/shares.ts`: what holds a sale, and the decision its 48 hours run from: the last one of a report that counts. The payout's preparation, its preview and its sending all ask it, under the sale's lock (F14).
- The question and the payout: `writeToStudioCaseShop` takes the sale's lock as its sending does, so the question comes first and nothing leaves, or the payout has left and the question holds nothing.
- `services/api/src/support-cases.ts`, `anotherGoesOn`: one that comes again keeps nobody from contesting, and nothing keeps its buyer from contesting it. It says so of any that comes again, asked or not: a buyer who was refused only once the shop had been asked would learn that it was (T9).
- `services/api/src/studio-decisions.ts`: what would still hold the money once this case doesn't, another report of the same sale included; and nothing left to give back while another case of the sale has a decision that waits for the same payout to give it (`waiting_decision`, 0069), so that no buyer is promised it twice. `services/api/src/case-decisions.ts` then applies them in the order they were made, so that each case has what its decision promised.
- `services/api/src/shop-side.ts`, `blocks`: of several cases that hold one sale, one alone says the sum to its shop, the first opened, since it's the same money.
- `services/api/src/money/reads.ts` and `branch-money.ts`: a payment leads Studio to the case that holds its sale, if one does; its buyer to the last opened.
- `services/api/src/money/case-money.ts`, `holds_share`: whether the case holds the sale's money, while it's to decide or looked at again. In Studio's whitelist alone.
- `0083_reported_again.sql`: the two indexes that allowed one open case about a sale count only one that isn't decided, so it may be open beside those that are contested; a decision's preview may say that another report still holds the money. A server that doesn't know them writes what it wrote (T59).

## 3. Studio, and the shop's app

- **S07, the case:** « Ce dossier ne bloque pas cet argent : un autre dossier sur cet achat a déjà été décidé « Remis comme convenu ». », under the sum, for as long as the shop's money is still here.
- **« Écrire à la boutique »,** at the box that makes it a question: « Une question bloque l'argent de cet achat jusqu'à la décision. »
- **« Décider »:** « Cette décision ne change rien à l'argent de la boutique. », in place of the 48 hours. When another report of the same sale holds it, « Un autre dossier est ouvert sur cet achat. » To keep a decision that its buyer contests: « Garder la décision ne fait pas repartir les 48 heures : l'argent de la boutique pourra être versé dès qu'elles seront passées, si rien d'autre ne le bloque. »: they may have run from that decision, from a later pickup, or from what was decided since of another report. While another decision that waits gives it all back: « Une autre décision, déjà prise, rend tout cet argent. », and when this one will apply.
- **M19,** once decided for the shop: « Ce dossier ne bloque pas l'argent de cette vente. », true of one that had blocked it and of one that never did. It said « ne bloque plus ».

## 4. Tests first

- `tests/src/support/reported-again.test.ts`, on Postgres: the sale paid on time with a later report open, then given back by the shop once it's decided for its buyer; held from the question, answered or asked again, and its hours after; the hours kept when it's decided with nothing asked, contested or not; the same with its shop asked, before its decision or since; two later reports at once; a report made before the pickup, decided before and after it, and contested once the product was found supplied as agreed, till a decision to give its money back waits there; the first decision contested beside it, before and after the question and in either order with the later one's own; what the shop, Studio and the buyer read of each, and that the buyer's reads don't change with the question or its answer; the money given back while the later one waits; and the question against the payout's sending, in both orders.
- `tests/src/db/disputes.test.ts`: what the two indexes and the check allow, and what they still refuse.
- `tests/src/support/decisions.test.ts`: the older expectation, where a second report held the money; `tests/src/support/waiting-decisions.test.ts`: two decisions about one sale that wait for its payout give the money back once, the first made, which alone promises it.
- `tests/src/privacy/world.ts`: the owning buyer's later report, its shop asked, beside their first decision contested, so every role of the matrix reads both.
- The contract: `holds_share` on each example, and never in what a buyer or a shop reads. Studio: `src/cases.test.ts`, `src/case-money.test.ts`, `src/case-decision.test.ts`, `e2e/cases-money.spec.ts` and `e2e/cases-decide.spec.ts` at 390 and 1280 points, with axe.

## 5. Not in it

- **How many times a buyer may report one sale.** Each report is read; none holds anything by itself. The limits on opening cases are the ones there were.
- **A sale whose shop was already paid:** as before, a report holds nothing, since nothing is here to hold (F14).
