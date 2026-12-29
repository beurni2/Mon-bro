#### 2026-12-29 02:36 UTC · app · app/st6-product-photos · PR none

**Did:** Two sentences on a shop's « Créer un Plan d'offre », asked by the api lane for the server's next rule (`src/pro/planForm.ts`): a price for no more buyers than the plan's minimum is told it's the first one, and a minimum that leaves no piece for a lower price says so with the plan's pieces. A refusal now goes when any of what it was about has changed: the pieces for the minimum, the minimum for such a price.

**Why:** `api/st6-highest-price` goes in after this branch: a draft's second price will have to ask for more buyers than the minimum. « Il faut au moins 4 » would have made a shop keep the price nobody can pay, and « c'est le nombre de pièces » would be false. T31, T48, M13.

**Verified:** Types, ESLint, Prettier and the copy lint pass. `tests/plan-form`, `plan-editor` and `plan-say` pass, 67, three of them new.

**Not verified:** The refusals from the server itself: they come with its branch.

**Decisions and questions:** None. The form's first price still says « 1 » acheteur: it becomes « à partir du minimum » in a small branch after the redesign (`app/st6-plans-redesign`).

**Next:** `ci` on this push, then the PR.
