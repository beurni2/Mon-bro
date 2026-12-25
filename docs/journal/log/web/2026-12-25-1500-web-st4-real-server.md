#### 2026-12-25 15:00 UTC · web · web/st4-real-server · PR none

**Did:** Corrected what reading Paiements against the api lane's own server found (`docs/plans/stage-4-web-real-server.md`). A reference of ours is found however it's typed, « A8HV 2NZE » too (`apps/studio/src/payments.ts` `referenceOf`); the partner's goes exactly as given. In the money pages' history (`app/(studio)/finances/history.tsx`), what Mon Bro held no longer repeats the sum and the time of the partner's word above it, and that time is said only where it doesn't read as ours. A debit nobody asked for, or the second of two, starts with « Débit signalé par le partenaire », not « Paiement créé ». The test that pressed « Vérifier le statut » on such a debit presses it on a payment whose answers disagree: the server will say `can_check: false` there with `api/st4-refunds`.

**Why:** Slice 7b of `docs/plans/stage-4-web.md`. The pages had only been tried on the contract's mock, which doesn't send what the server sends.

**Verified:** On one machine, never `dev`: `main` at `6ac138654`, its API, worker and simulated partner on Postgres, and Studio's build: 17 made-up payments and the script `money`'s acts, read as an administrator, a finance member and a support member; the search's limit; each answer to « Vérifier le statut »; every page of Studio opened. Then `tsc`, `eslint`, the unit tests (1,548), the copy lint, `format:check`; 64 browser tests of the money pages and the fixtures' check against the contract. Review: two fresh reviews, the second of what the first corrected; every point corrected (a word of the partner's could lose its sum; a partner's reference could be rewritten).

**Not verified:** Remboursements, Versements, Relevés, Différences and the line on what waits against the real server, until the api lane serves them. PR #398 is on `main` (`580fc1229`): its `ci` (51803416565), `web` (51803416553) and `deploy-dev` (51803416594) on `main` were running at this commit.

**Decisions and questions:** Reading a page again after the browser's Back is set aside: built three times, reviewed each time, and its gain is small against a creation's key (T54). Told the api lane that `can_check` was true where the server has nothing to ask; it corrects it in `api/st4-refunds`.

**Next:** `ci` and `web` green, the PR, the coordinator's go; then each money page read the same way as its server slice lands, and `web/st4-gate-b` on `dev`.
