# Stage 4, api slice 8c: what a shop reads of its money

Branch `api/st4-shop-finances`, migration 0067. It builds M18 on the server: a branch's money, its blocked sales, its payouts, and the shop's question about one. Its sources: spec §12, §16, §17, §18, §20; ux §16 (M18, M19); T1, T6, T7, T9, T13, T20, T24, T32, T34, T38, T42 to T44, T54, T55; FQ23, FQ71, FQ124, FQ125, FQ128, FQ129; ADR-057, ADR-077; `stage-4-settlements.md`; `stage-4-contract.md` section 2; the app's pages, `stage-4-app-shop-money.md`.

No money moves here. Everything is read, but for the shop's question, which is a case (M19).

## 1. What it gives

| Piece | File |
|---|---|
| `getBranchFinances`, `listBranchBlockedSales`, `listBranchPayouts`, `getBranchPayout` | `services/api/src/branch-money.ts` |
| The sums, the blocked sales and the payouts in SQL, shared with Studio's S11 | `services/api/src/money/payout-reads.ts`, `shares.ts` |
| A case about a payout: `createBranchCase` with `about.type: payout`, and its reading by the shop and by Studio | `branch-cases.ts`, `shop-side.ts`, `studio-support.ts` |
| What a case may be about | `db/migrations/0067_payout_cases.sql` |

## 2. Who reads what

- **`view_settlements` at that branch** reads the four pages: its owner and its finance role. The branch's other staff are refused, and to anyone else the branch isn't there (T7). Another branch's payout is missing, even to the owner of both, because the path names the branch (T20).
- **Never the customer** (T9): no name, number, words, payment reference or network of theirs; nor the partner's own references or status, nor who at Mon Bro sent a payout.
- **Never the account's number** (T13): a payout has its account's network and two digits.
- **`case_id` on a blocked sale** is for whoever may open that case: an owner or a manager. A finance role reads why a sale is blocked, and has no way into its case (FQ71).

## 3. The branch's sums

One statement at one moment gives them all, so no sale is in two.

| Sum | What's in it |
|---|---|
| `ready_xof` | The sales payable now, whether or not a payout being prepared has them |
| `on_its_way_xof` | Those of a payout sent that reads `sent` or `to_verify`, which the partner may have paid already |
| `waiting_xof` | Those not collected, or whose 48 hours aren't over |
| `blocked_xof` | Those held, less what the partner took back: nothing of it is there any more |
| `at_partner_xof` | The four together |
| `paid_out_xof` | The payouts that read `paid` |
| `undecided_xof` | What customers paid for sales without a final price |
| `to_give_back_xof` | The refunds of this branch's sales the partner hasn't confirmed, a second debit's too; not one closed because the payment was taken back first |
| `to_return_xof`, `debts` | What the shop still owes for sales decided for their buyer after their payout, each with what came back of it (since `api/st4-paid-decisions`: `stage-4-paid-decisions.md`) |

**A payout received, then contradicted by the partner,** reads `to_verify`, so its sales are « on their way » again and leave « Montant réglé », here and in Studio. Before this slice a sale of it still read `paid` in Studio, while its payout read `to_verify`.

**A payout the partner refused, then says it paid,** reads `to_verify` too, but its sales are blocked with `partner_difference`: they left with no payout, and another could have taken them (`docs/plans/stage-4-settlements.md` section 5).

**A payment whose sum isn't the one asked** is in no sum until Mon Bro has looked into it: nothing says yet whose it is.

**A total may be more than one order's most,** a billion: the contract's sums and a payout's amount go up to a thousand billion, as Studio's totals did already.

**`blocked_for_all`** is what holds every sale of the branch: the account, under the partner this environment has, or `shop_restricted`. It's asked even when the branch has no sale. Without a partner there's no account to check, so only the second is said.

**`shop_restricted` is three things** (T42; spec §16): a shop Studio hasn't approved, one it restricted (S03), and a branch it suspended, alone or with its shop, by switching its five activities off (S14). The payouts merged before this slice (#415) looked at the first two alone; this slice adds the third, for Studio too: a suspended branch's sales are held from the last switch's hour, they leave a payout being prepared, and a sending takes the switches' lock, shared, before any row (ADR-077), so a suspension comes wholly before it or after it.

**A case says what it blocks** (`held_xof`) until a payout has left with its sale: nothing is held after that (F14).

## 4. A blocked sale

- **Which:** one with a reason of its own, from the start; one held only by what holds the whole shop, once its own time has come. So a sale that waits for its pickup isn't there because of the account alone.
- **Every reason,** its own and the whole shop's, and `blocked_since` is the oldest one's: what Studio reads.
- **A payment taken back** isn't there: nothing of it is left at the partner, and the shop has its case.

## 5. A question about a payout

- **Who:** an owner or a finance role, at the branch (`branch.case`, `payout`).
- **About one that was sent.** One still being prepared answers STATE_CONFLICT: its sales may still change or all leave it, and then nobody could read what the case is about. The question then is about a sale.
- **One case not resolved for a payout:** another is refused with STATE_CONFLICT, as for a sale; the shop adds to the first.
- **It holds nothing and moves nothing.** The sales of a payout sent are settled (F14).
- **In Studio** it's a `shop_payout`, one of the cases about money: finance, support and administration read it, with the payout's reference, state and sum. The payout's own page (S11) names it, resolved or not (`StudioPayout.case`). An administrator resolves it, as any case that decides nothing about money.
- **The lock:** the payout's row, then the uploads, as a case about a sale takes its order (T24).

## 6. Tests first

- `tests/src/money/branch-money.test.ts`, on the simulated partner and a fake clock: each sum, alone and together, at the bounds of the 48 hours; two branches of one merchant, and another's; the sums against the pages they're made of; a payout received then contradicted, and one refused then said to be paid; a payment taken back, before and after a payout; a second debit, and one of another sum; a branch suspended; no partner; every reason of a blocked sale, with its date and its case; the pages' order and cursors; the payouts by state; who may.
- `tests/src/money/payout-random.test.ts`: after each step of its made-up runs, a branch's sums add up to its sales, each counted once, and to its pages.
- `tests/src/support/payout-cases.test.ts`: the case about a payout, from the shop's question to its answer, for each role; two at once; one still being prepared; another branch's.
- `tests/src/db/payouts.test.ts`: what the database refuses about it.
- A suspension of the branch, wherever a restriction of the shop was tested (`shares`, `payouts`, `payout-races`): since when it holds, the payout it empties, the sending it makes stale, and the two at once.
- The privacy matrix and its scanner: the four reads for every role, at a branch with blocked sales, one with payouts, and another; and the case about a payout, for its shop and for Studio.
