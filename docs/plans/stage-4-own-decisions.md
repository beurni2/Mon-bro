# Stage 4: nobody in Studio decides about their own money

`claude/own-money-decisions-179842027912696`, on 28 December 2026. No migration, no route; one optional field in four of Studio's answers, and one value more in a list. Its sources: spec §15 to §17, §19, §32; S07, S10, S11, S12; T6, T7, T9, T13, T41, T54; F14, F16; FQ127, FQ128, FQ150.

## 1. The rule

**The founder's answer (FQ150, 28 December 2026):** « Yes, for everyone. » Whoever has a part in some money reads everything about it, and another person decides; the founder is no exception.

| A part | Who has it |
|---|---|
| **The buyer's** | Whoever made that purchase |
| **The shop's** | Whoever holds a role at that shop now, whichever: owner, manager, stock, cashier |

| What | Refused to them | Still theirs |
|---|---|---|
| **A case about money** (S07) | Every step: taking it, a note, a message, a question to the shop, a date for the buyer's news, a proof, a decision and its preview, the answer to an appeal, a correction | Reading it |
| **A refund** (S10) | Making another one once it was refused | Reading it, following it, asking the partner about it |
| **A payout** (S11) | Sending it, alone or among others | Reading it, asking the partner about it |
| **A difference with the partner** (S12) | Proposing, approving, refusing or taking back a correction; joining the proof that opens one; giving the money back | Reading it, following it, asking the partner about it |

- **Why reading, following and asking stay:** none moves money or says who's right. What the partner answers is the partner's word, whoever asked (T34).
- **Why every step of a case is refused:** what's written to its shop, when it's asked and what proof is kept all weigh on the decision.
- **The shop's money is every role's:** a cashier isn't paid by a payout, but works for whoever is. A role that ended gives no part any more.
- **A payout has no buyer.** Whoever bought something in it may send it: they receive nothing of it.
- **A difference that's about nothing of ours** (money the partner has and we don't know, or moved with no line) is nobody's: it's settled as before. Once the partner names somebody's payment for such money, it's theirs, as that payment is: giving it back ends their payment. Its refund is theirs too, and so is the case about it.

**What Studio needs, then:** a second person with the right role whenever the one who's there has a part in the money. Nothing waits in silence: the page says so in place of the button.

## 2. How

- `services/api/src/authz/decide.ts`: the action `money.decide`, with `MoneyFacts`, the buyer's account and the shop's merchant; `partIn` says which part an operator has. It's asked after the role, so what a role lacks is refused as before (T6, T7).
- `services/api/src/money/whose.ts`: whose money a case, a refund, a payout or a difference is about, read from the sale itself, and the roles the operator holds at shops, read as they are then (`services/api/src/grants.ts`). Nothing is written anywhere: a role given or ended counts at the next step, even one that waits for its locks.
- Each step asks it **once the locks are held**, in the transaction that would decide: `studio-support.ts` `caseActor`, for every step on a case; `studio-refunds.ts`, `studio-payouts.ts`, `studio-differences.ts`, `studio-corrections.ts`. The refusal is `FORBIDDEN`, naming the record.
- **Among the payouts of the day,** those of their shops stay behind with that reason, `your_shop`, and the others leave. A preview made before they joined the shop sends nothing: it's asked for again (`PREVIEW_STALE`).
- **`your_part`,** `buyer` or `shop`, in `StudioSupportCase`, `StudioRefund`, `StudioPayout` and `StudioDifference`, and since Stage 6's slice 9 in `StudioCampaign` (`docs/plans/stage-6-studio.md`), to that operator alone; absent for everybody else. No other answer has it: no shop, buyer or colleague learns who works where (T9).

## 3. Studio

In place of the steps, one panel, and nothing to press: « Une autre personne doit traiter ce dossier » (« relancer ce remboursement », « envoyer ce versement », « régler cette différence »), then why: « Vous avez fait cet achat. » or « Vous travaillez dans cette boutique. » Among the payouts of the day, under « Ne partent pas »: « Vous travaillez dans cette boutique : une autre personne doit envoyer ce versement. »

- `app/(studio)/another-person.tsx`, on the four records; and on the pages of one step each, opened by their address: « Décider de ce dossier », « Décider qui paie », « Joindre une preuve », « Corriger nos comptes », « Rendre cet argent ». The first doesn't even ask for the decision's preview.
- **A case that waits for nobody** says « Rien à faire sur ce dossier. » instead: once it's resolved, or while its decision waits for a payout. One that ends by itself says so, as to everybody, unless who bears it is still to settle.
- **A difference that waits for nobody** asks for nobody: once it's settled, or while nothing may settle it yet. Its page says neither what may be chosen soon, nor how to join a proof, to whoever won't choose.
- **The pages of one step, opened by their address once nothing is left to do,** show what was decided or go back to the record, as to everybody.
- An operator who joins a shop between reading a page and pressing its button gets the usual refusal, then this panel once the page is read again.

## 4. Tests first

- `services/api/src/authz/decide.test.ts`: each part, each shop role, a role that ended or belongs to another shop, both parts at once, every Studio role.
- `tests/src/support/own-money.test.ts`, on Postgres: each step of section 1, refused to the buyer and to somebody of the shop, then done by another person; what they still read and may still ask; the day's payouts with one of their shop among them, and one joined between the preview and the sending; a role ended, or given while the step waited for its locks: a case, a refund, a payout, a correction, a difference; money taken unasked that the partner then named for somebody's payment, up to its refund.
- The contract: an example of each answer, `your_part` in those alone, its field pinned; the leak scanner's whitelists.
- Studio: `src/cases.test.ts`'s siblings for each reader; `e2e/another-person.spec.ts` at 320, 390 and 1280 points and at 200%, with axe, and nothing asked of the API but to read.

## 5. Not in it

- **A shop's verification, its restriction, a price or a product** decided by somebody who works there; a case about a reservation, where the money is paid at the counter. FQ150 is about money that Mon Bro holds. To ask, if it matters.
- **Stopping, resuming and cancelling a Plan d'offre from Studio** (S06): covered since Stage 6's slice 9 with the same action, for whoever works in the shop or has a place in the plan (`docs/plans/stage-6-studio.md`).
- **Stage 6's cases about a purchase nobody collected** (FQ135) **or a shop can't supply** (FQ140): covered since its slice 9b (`docs/plans/stage-6-purchase-cases.md`).
- **Mon Bro's own money** (FQ149): saying that some money at the partner is what Mon Bro put there is about nobody's sale, so it's nobody's part, though a sale may wait for it. Two people say it, on a proof, as for any correction.
- **What was decided before** stands.
- **Another account of the same person's.** The rule goes by accounts: a purchase, or a role at a shop, under a second number gives no part. Nothing ties two numbers to one person.
- **An invitation to a shop that isn't accepted yet** gives no role there, so no part.
- **For the few minutes of a deployment,** the API is new and Studio isn't: to somebody whose own shop has a payout to send, the sending page says that it can't be read. Nothing leaves, and the new Studio reads it.
- **On `dev`,** the founder's own tries: a test number that isn't in Studio buys, and the founder decides.
