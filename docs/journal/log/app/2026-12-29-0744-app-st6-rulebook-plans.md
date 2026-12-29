#### 2026-12-29 07:44 UTC · app · app/st6-rulebook-plans · PR none

**Did:** The rulebook takes what ADR-086 decided. `docs/INVARIANTS.md`: T4 (a plan's card may say its last day alone, its page the days to collect; the hours in full at checkout), T28 (the price, how low it can still go, its maximum once it's below it; the upfront amount left to the page), T48 (« 14 000 F » for a plan's prices; « Payer mon acompte » with its sum above it), T49 (sunshine marks an opportunity and the best price). `docs/QUESTIONS.md`: FQ7 decided, « acheteurs confirmés » on a buyer's pages. `docs/DESIGN-HANDOFF.md`: its table of the handoffs, up to the ninth. This entry also records PR #556: squash-merged as `843c9df6f` at 07:43 UTC on 2026-12-29 at `92bf9f63f`, on the founder's card in the app lane's thread.

**Why:** `docs/MILESTONES.md`, "Lanes": the rulebook documents change only in their own PRs. ADR-086 was approved with PR #553, and its later words with #556.

**Verified:** Each line read against ADR-086, the app's strings and the founder's mockups: « 0 sur 10 acheteurs confirmés » is in both screens of `accueil-et-plan.png`, and a shop's own plan still says « paiements confirmés » (`strings/pro.json`).

**Not verified:** `main`'s runs on `843c9df6f`, still going.

**Decisions and questions:** No new decision: each line says what the founder approved with PRs #553 and #556, or drew in their mockups.

**Next:** A fresh review, `ci`, the PR, then the founder's approval at the head.
