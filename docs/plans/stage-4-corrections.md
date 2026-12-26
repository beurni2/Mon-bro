# Stage 4, slices 9b and 9c: what a person may do about a difference

The api lane's plan for slices 9b and 9c (`docs/plans/stage-4-reconciliation.md` section 1; the contract is `docs/plans/stage-4-contract.md` section 3). Spec §15, §16, §17, §19; ux S12; F13; T7, T9, T14, T24, T34, T35, T38 to T43, T54; FQ125, FQ127; ADR-077.

## 1. Each step, a pull request

| # | Branch | What | Migration |
|---|---|---|---|
| 1 | `api/st4-give-back` | « Rendre cet argent »: money nobody asked for, or of another sum than asked, goes back to whoever paid it. One person starts it: no sum is typed, and the money can only go where it came from | 0071 |
| 2 | `api/st4-corrections` | A correction of a difference, which one person proposes and another approves (FQ127): what our books take of the partner's side, or that ours is right | 0072 |
| 3 | `api/st4-case-corrections` | The same for a payment taken back (S07): its shop bears it, or it's lost | the next |

The partner's late word (`api/st4-late-evidence`) and the measures then take the next numbers.

## 2. Giving back money nobody asked for

- **What may go back** is worked out in one place, for the read and for the command: `givesBackXof` (`services/api/src/money/give-back.ts`), the contract's `give_back_xof`. All of these at once:
  - the difference is open and about a payment, and we recorded nothing of it: a debit nobody asked for, or one of another sum than asked;
  - the partner says what our debit says: once, and that sum, and no line of its statements has another sum for it;
  - its payment is still to be examined for that reason, and neither its record nor that of the payment it repeats is being asked. One whose record says otherwise, or that was taken back, may not be there to give;
  - for a debit nobody asked for, whose record can't be asked: the partner's last word still says that it took that sum (`deniedUnasked`, `services/api/src/money/payments.ts`), whichever payment of ours it names it for: such a word is kept in that debit's own history too (`hearOfNobody`, `money/payment-word.ts`). If it denies it after the step, the refund doesn't leave, and one the partner refused can't be made again;
  - no statement has it, or a part of it, going back, and no other difference says that the partner may hold less of its payment than we count: its refund would wait for that one.
- **A line of a statement is about the debit it is**, before the payment whose reference it gives back (`paymentAbout`, `money/about.ts`): that's where the two sides are compared.
- **It's all of the debit.** The command sends a reason and nothing else (T39, T43).
- **In one transaction** (T54): what the difference is about is locked as its own words lock it (order, debit, payment and its repeats; ADR-077), then the difference, then the clock is read. The journal then owes the money back (`unexplained_owed_back`), which makes its refund; the payment is `confirmed`, with no place (T35); the difference gets its two steps, `given_back` and `settled`; the trail says who and why.
- **The refund leaves like any other** (T39 to T41): the same instruction, sent once, asked about until the partner confirms it. For a debit nobody asked for, it names the partner's own reference of that debit and no shop.
- **An order whose payment took another sum** waits again: its buyer may pay the sum asked. Until then « Payer » finds the first payment.
- **A payment of ours that the partner later named that same debit for** can't have it: it's nobody's, and has gone back. Once its record says so again, it ends with nothing taken (`endedElsewhere`, `services/api/src/money/payment-word.ts`), and its buyer may pay again. Giving the money back has that record asked at once.
- **The database says so too** (0071): a difference given back is about money that came in once, in one payment we never recorded as an order's, and at the commit the journal owes all of that money back because of that difference.
- **A known limit:** the buyer of such a payment isn't shown the refund of the debit, since nobody can say that it was theirs. Studio's page of the difference has it.

**Also here, what 0070 missed:** what a shop gave back of its debt, which a message told and its day's statement leaves out, opened no difference, since the message counted as the partner's word beside the statement (`gapsOfDebt`, `services/api/src/money/differences.ts`). Now only a statement stands for a statement there, as it does for a payment, a refund and a payout. A word of another sum, or of one nobody could count, still shows at once.

What waits for `api/st4-late-evidence`:
- a statement whose line has more than the payment we recorded (the rest would have to be recorded first, then given back);
- a refund that stays due because the partner denied its debit after the step: our books still owe it, and only the partner's evidence can end it;
- a debit nobody asked for that a message denied and a later statement has all the same: until the partner says it again in a message, it isn't offered.

## 3. Corrections

`docs/plans/stage-4-contract.md` section 3 has the table of what each difference offers. This is how the server does it (`services/api/src/money/corrections.ts`).

**What each kind does.** Every sum is worked out at the server; the command sends a kind and a reason (T43).

| Kind | When | What our books take | What the partner's word then does |
|---|---|---|---|
| `keep_ours` | The partner has less than we recorded, or more of money that left | Nothing, but for a refund or a payout still waiting, of which it says another sum: it's confirmed at our sum, at the partner's own moment | Said again, it opens nothing, and a later statement that says it reads « réglé » |
| `match_payment` | A payment of more than was asked, while its order still waits for it | `unexplained_matched`: what was asked pays the order, the rest goes back to its buyer | The same |
| `partner_fee` | Money that left for nothing of ours, or a refund or a payout made for more, once its statements have it | `partner_fee`, of what's above ours | It's on our side from then on: less of it is a difference, and more is too |
| `loss` | The same, and a refund or a payout sent twice | `money_out_lost`, a new event of `packages/domain/src/money/posting.ts`: out of what the partner holds, into the losses. A refund's is on its own debit, so what the buyer had by mistake counts as given back to them (T39) | As a fee |

- **`keep_ours` needs the partner's written answer**, attached to the difference: without it the option says `needs_proof`, and proposing it answers STATE_CONFLICT. The database asks for it too.
- **Nothing is offered before the statement of its day has been compared,** but `match_payment`, which is about money we recorded: a message, or the partner's record, may still say otherwise.
- **Only what its statements have is a fee or a loss:** all of it, both of a movement made twice, and as long as the partner's last word doesn't say otherwise, of a refund of nobody's too. For what a message alone says when the statement of its day lacks it, our side kept is the only answer.
- **Of money that isn't what we asked beside a refund or a payout, our side kept is the only answer until the partner's statements have our own movement, whole:** it may be that very money, or the rest of it, whatever two people settled of ours meanwhile. Nothing is confirmed by it, and what waits for its money waits on.
- **A refund or a payout that waits, and that came in parts,** differs even when its parts add up to what we asked: two people say that it's whole, and it's confirmed.
- **Nothing is offered** for money that came for nothing of ours, but `match_payment` and giving it back.
- **`loss` isn't offered while another refund of the same payment is owed**: what its buyer had by mistake may be a part of it, which is for the partner's late word.
- **What was corrected before isn't offered again.** When the partner then says still more, only what's above is.

**What it would do is shown first, and that's what's done.** `effect` has each sum, the order a payment would pay, and `frees`: each sale the difference holds, with whatever would still hold it, read from the shares' own query as if the difference were settled (`salesMoney`, `money/shares.ts`).

**Two people, two transactions.**
- Proposing locks what the difference is about, then the difference (ADR-077), and moves nothing. One waits at a time; giving the money back isn't offered meanwhile.
- Approving is another person's than its author, else FORBIDDEN naming `decision`; refusing is open to both. It locks the same, then the correction, reads the clock, and works the effect out again. If it would no longer do what was shown, PREVIEW_STALE, and nothing moves.
- It then posts its entry, settles the difference (`settled_by: correction`), and lets what was in doubt go on: a refund or a payout leaves `mismatch`, a payment its record contradicted has that record asked again.
- **A proposal goes out of date** when the difference changes sum, side or subject, when it ends otherwise, or when a sale it frees would be held by less than was said. It reads `outdated` at once; whoever comes next writes it so. A sale that something else holds since, such as its payment being asked about again, changes nothing: it's freed no more than was said. The correction that waits always shows what it would do now.
- **Nobody approves one while something else has to come first** (`options_wait_for`: the partner's word on another refund of the same payment). `can_approve` says no then, as it does to its author.
- **Who may approve** is the authorization module's to say (`correction.approve`, T6).

**What two people settled stays settled.** The same words of the partner's about the same movement, in a message, its record or a later statement, open no difference again (`kept` and `keptAsSaid`, `money/differences.ts`). A later statement that says it names the settled difference, so its day reads as settled, and not as if the two agreed. Anything else it says of it is another difference: what we wrote off is compared as what we recorded is, and money that turns the other way is another movement's.

Two things open again all the same:
- **more that left than ours, kept when it couldn't be written off, once it can:** its statements have it all by then, our own movement too. An approval keeps which it was (`correction.stated`), so that happens once;
- **money nobody asked for, that its statement lacks and that two people say is there:** nobody has said yet whose it is, so it's to give back, or its order's, as any other.

**What's in doubt stays so.** A refund or a payout that two people corrected leaves `mismatch`, by the partner's word, a statement or the correction itself, when nothing differs any more and no other movement it named of it is in progress, in a code nobody mapped, or of another sum than its statements have (`inDoubt`). Our own movement is compared with our sum until a statement has it, so a partner that denies it is heard at once. A movement that its statements have in parts may be told as any of them or as all. An answer nobody could read counts until the next one. One that nobody corrected leaves it by the partner's record alone, once that says what we have, in parts or whole, and nothing else. Our side kept answers for the movements of its own difference alone, and only for a word that's certain: made, refused or never received. Money of ours the partner says came back stays to verify, since what two people settled was about its leaving; another movement that came back left nothing. One it had refused is `refused` again; one still waiting for its money stays to verify.

**What its record no longer has.** Once a refund or a payout is confirmed, a movement that a message told of, that the partner's record has no trace of and that no statement has, is kept as « not received » (`noLonger`, `money/instruction-word.ts`): a later correction of something else doesn't bring it back. That step says nothing of the refund as a whole, so its history in Studio doesn't show it, unless it's about our own movement.

**Our own movement has to be on the statement of its day.** What a message or the partner's record says of it doesn't stand for that statement when it says what we have: it's a difference, `ours_only`. When it says another sum, that sum is the difference.

**What was written off and comes back** closes its loss as it comes. Once more came back than left, all of it is money in that nothing of ours asked for: the difference says that whole sum, and nobody may write it off.

**Money a shop gave back that a message denies** (0068, 0072): once two people settled that it's back, it counts again, so the refund that waited for it leaves and its case ends. Something else said of it since denies it again.

**The database says so too** (0072): two people for each approval, one that waits and one approved a difference, the sum its effect says; at the commit, an approved one posted exactly that, once, and settled its difference, and no fee, loss or matched payment is posted by anything else.

**Known limits, for `api/st4-late-evidence` unless said:**
- a fee or a loss the partner gives back later has nothing to undo it yet: it opens a difference, which only our side kept answers;
- the loss of a refund sent twice while another refund waits;
- a second refund that left and came back, beside ours: ours stays to verify, with no difference open, unless something of it was corrected;
- only sums are compared once something of a refund or a payout was corrected: that the partner's record then says ours went to another shop, in another currency or twice under its own reference, or lists only the others, doesn't hold it. Its record that says ours in parts, when no statement does, is read by its last part: it's a difference, or stays to verify;
- our side kept of a second refund while a third was in progress isn't asked about again once that one failed;
- a word received in the very seconds of an approval is heard after it, as any later one;
- a refund or a payment that the partner says went back, beside our side kept, or a refund of ours that its statement has and that its record then says failed, or made for another sum: it stays to verify, with no difference open, until the partner's record says what its statement does;
- a movement written off that the partner's record then says never left: the loss stays, and its difference reads settled;
- a payout refused and then made: a `loss` for the shares paid twice, as the contract's plan has it;
- a line by which the partner puts its books right under another reference opens its own difference;
- after `keep_ours` on a payment whose record said otherwise, its sale waits until that record has answered once more, a few minutes, and what it would do says so;
- while the partner is asked again about a payment of more than was asked, its `match_payment` reads out of date, and stands again once the answer says the same.

## 4. Tests

**The corrections:**
- `tests/src/money/corrections.test.ts`: each kind to the franc, with the partner saying the same again, then something else; what isn't offered; two people; the same key, another, an old version; what makes one out of date; two approvals at once, and an approval as the partner takes the payment back, each first.
- `tests/src/money/corrections-again.test.ts`: the partner says something else after a correction, or in another order: a statement that has what only a message had, whichever comes last; a refund or a payout that came back or never left; a refund made under another reference; words that deny what a statement has; what a record settled before, or no longer has; our own movement missing from the statement of its day, or not whole, and what else the partner says of it then; a later day; parts that add up, of one that waits and of one that left; what its record says of ours otherwise than a statement.
- `tests/src/money/corrections-random.test.ts`: one refund or payout, the partner's word on three movements in any order, now and then for another sum or in parts, and two people who settle what's open at any moment: an approval always leaves fewer open, our own movement is on a statement once its day's is here or a difference says so, and in the end nothing stays in doubt. In half of the stories only fees and losses are settled, and the sums agree to the franc.
- `tests/src/money/statement-random.test.ts`: two people correct whatever the made-up weeks left open, or refuse to, and later statements put some of it right or bring some money back. In the end the two accounts differ by exactly what's still open and what was kept of our side, and each sale freed is held by exactly what was said.
- `tests/src/money/corrections-after.test.ts`: what a correction leaves in doubt, and what the partner says after it: more or less of what was written off, a loss only a message tells of, what two people kept once a statement says it, money that turns the other way or came back, a third refund in progress, a payment whose record disagrees, two refunds answered with other sums, one refused or gone back beside the other, money that came for nothing of ours and that a statement left out, a refund on its way that comes first, a second payment of the same order, a shop's money denied.
- `tests/src/db/corrections.test.ts`: what 0072 refuses.
- The privacy matrix: both commands for every role; a correction refused and one that waits, their words planted, for finance and administration alone. The harness has two rules more (`tests/src/privacy/harness.ts`): a FORBIDDEN given after the lookup, as a correction's own author gets, must name its field, and is a finding for a role that the route lets in nowhere.

**The give-back:**

- `tests/src/money/give-back.test.ts`: both kinds of such money, whole, once, with their refunds; the order paid again; the same key, another, and an old version; what isn't offered: a payment of ours, another sum in the statement, money taken back or denied since, whichever payment of ours it's named for, a record that disagrees or hasn't answered, for it or for the payment it repeats, a refund's difference; the payment that named the debit; the partner's word after; a refused refund whose money the partner then denies.
- `tests/src/money/statement-random.test.ts`: finance gives back what it may, at any moment of the made-up months.
- **Races:** two people; a person and the partner's taking back, each first.
- `tests/src/db/give-back.test.ts`: what 0071 refuses.
- `tests/src/money/statements.test.ts`: what a shop gave back, left out by its statement though a message told of it, then in a later one; and more than it owed, which nobody could count.
- The privacy matrix: the command for every role, on each difference its world holds: a debit nobody asked for, a payment of another sum, one still held, a fee, a refund, a payout; its reason planted, for finance and administration alone.
