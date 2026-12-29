#### 2026-12-29 05:00 UTC · api · api/st6-starting-price · PR none

**Did:** `starting_xof`, optional, in a draft's terms, the preview's words, the terms' hash, a plan's row (migration 0105), and a plan's line and page for buyers, guests, its shop and Studio. `judged` refuses one at or under the plan's highest price, or above twice it. `startingOf` gives a plan with a deposit published before its price for fewer buyers than its minimum, within the same limit. The contract, its examples, INVARIANTS T28, ADR-087, FQ154 and `docs/plans/stage-6-starting-price.md`. Two descriptions of the contract say « Prix provisoire », the app's shorter words. Also, for the repairs' thread, the documents that say when the check `watch` starts since PR #551, and its rows in `docs/journal/shared.md` (T58 keeps them out of a CI pull request).

**Why:** the founder, 29 December 2026, 04:37 UTC: « and i want people to [see] the 15000 F as the original starting price »; and at 04:40, on which price a shop may show: « Its normal price, up to double ».

**Verified:** in the session, on Postgres: a plan's drafts, publication, reads, joins, close, random plans, end and public page, Studio's reads, and the database's own checks; the whole privacy step, with a starting price of its own on each planted plan; the contract's checks, lint and types; the site's, Studio's and the app's tests of a plan on the new examples. A fresh reader found it in no amount; the nine points are corrected, the main one being that a plan from before could show a price above twice its highest.

**Not verified:** on `dev`, before its deployment: the founder's plan with 15 000 beside its 14 000. The law's own text on comparison prices (FQ154, with counsel).

**Decisions and questions:** ADR-087, proposed, approved with this pull request. FQ154, answered by the founder.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go; then the founder's plan read on `dev`, and the app and web lanes told.
