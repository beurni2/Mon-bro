#### 2026-12-29 02:49 UTC · app · app/st6-product-photos · PR none

**Did:** A second fresh review, of the last two commits alone, and its six points corrected: a first price for the plan's minimum alone says « 3 acheteurs » and no longer « 1 acheteur » (`src/plans/planWords.ts` `tierOf`); a minimum too high says « c'est le nombre de pièces » only when it is, and « 30 au plus. » when the stock or the most any plan may have comes first (`src/pro/planForm.ts` `minimumWords`); each price refused for the minimum says « Il en faut plus que 3, votre minimum. Jusque-là, seul votre premier prix compte : corrigez-le si besoin. », true on every row; too many prices say how many the plan may have (`tableWords`); one price alone is read only from the plan's minimum, and never from a shop's draft (`src/api/shapes.ts` `areSteps`).

**Why:** `docs/GITHUB.md` (every change is read by somebody who hasn't seen it). The sentences of the previous commit weren't true in every case the server can send. T31, T48.

**Verified:** Types, ESLint, Prettier and the copy lint pass. `tests/plan-form`, `plan-editor`, `plan-words`, `api-shapes` and `shop-plan` pass, 235.

**Not verified:** The refusals from the server itself: they come with `api/st6-highest-price`.

**Decisions and questions:** None.

**Next:** `ci` on this push, then the PR.
