#### 2026-12-25 22:54 UTC · web · web/st4-owner-name · PR none

**Did:** S03 writes down the owner's name as on the identity document (`recordVerifiedOwnerName`, `verified_names`), for the administration alone. « Approuver » takes it as an optional field; once the shop is let in, « Enregistrer le nom du propriétaire » and « Corriger… » send it by itself, with a note, after a check that says which name it replaces and what follows (`src/verification.ts` `stepBody`, `boutiques/[id]/steps.ts`, `flow.tsx`). It shows with the shop's information, beside the shop's own verified name when that differs (`record.tsx`). A history step marked `recorded` has its own words and is never taken for the decision (`lastEvent`). Support reads that a name was written down, not the name, nor that one is missing. And what holds a shop's money for lack of an account says « La boutique n'a pas de compte de versement utilisable pour l'instant. »: « n'est pas vérifié » was untrue in the 72 hours after the partner checks it.

**Why:** Slice 7h of `docs/plans/stage-4-web.md`: a shop can be paid on an account in its owner's name only once Studio has read that name (FQ129; spec §18, §32).

**Verified:** On one machine, never `dev`: PR #413 (`e46e33780`) on Postgres with migration 0065, and Studio built with this change. A name written down, corrected and put back; an approval that carries one; two operators at the same version, the second read again with its words kept; the page as support reads it; and a payment's page with a sale handed over: held with no account, ready once an account in the owner's name served, held again after that name was corrected, ready once it was put back. 1,557 unit tests; 97 browser tests of Boutiques, of the payouts, of « Décider », of Paiements and of the fixtures against the contract, then 130 of a send repeated and 118 of every form before the last sentences changed. A fresh review: no leak, no lost or doubled command; three sentences made exact, the approval's note asks not to write the name, a test sample's times and four comments corrected.

**Not verified:** On `dev`. An account given in Espace Pro by a signed-in owner: here its row was written by hand. PR #412 is on `main` (`7b52da530`): its `ci` (51851624368), `web` (51851624414) and every job of its `deploy-dev` (51851624332) on `main` are green.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then the api lane's payouts read against the real server.
