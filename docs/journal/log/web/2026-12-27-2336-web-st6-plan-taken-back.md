#### 2026-12-27 23:36 UTC · web · web/st6-plan-taken-back · PR none

**Did:** Studio opens a Plan d'offre whose result is awaited when the partner has given a buyer their payment back since the close (S06).
- `apps/studio/src/plans.ts` `pickPlan`: while the plan is `verifying`, `if_cancelled.buyers` may be below `confirmed`, never above; equal in every other running state.
- « Annuler le plan » (`plans-offre/[id]/act.tsx`): how many paid, what goes back, « Le partenaire a déjà rendu son argent à un acheteur. », then what the others get.
- `design/reference/INVENTORY.md`: S06 / Annulation.
- Records PR #485, merged on 2026-12-27 at 23:29 UTC (`d560fdf14`) at `9580325d6`, on the founder's card of 23:13 UTC.

**Why:** That buyer still counts for the price (T36), and has their money already. Studio asked that both numbers be equal and refused the whole page, just when an administrator may need to cancel. The api lane found it while writing its server's part.

**Verified:** 1,666 unit tests; `tsc`, ESLint, Prettier, the copy lint; the browser specs of S06's acts and of the examples against the contract, with one payment given back, two, and the only one; the pictures looked at. One fresh review, its findings fixed but two.

**Not verified:** Against the real server, which doesn't serve S06 yet. `ci` on this commit.

**Decisions and questions:** Two points of the review answered: Studio doesn't check that the sum is buyers times what each paid, since a refusal would hide the page an administrator needs; and the plan's own page doesn't name the payment given back, whose own page says it (S09). The contract's words on both fields are the api lane's, told to it.

**Next:** `ci` green, the PR, its approval; then S06 against the real server, once the api lane's slice 9 is on `dev`.
