#### 2026-12-29 06:02 UTC · api · api/st6-starting-words · PR none

**Did:** `tierOf` leaves a price unsure when its words call it a starting, normal or former one; `tiersOf` leaves them all unsure when the shop's words name such a price anywhere, between two signs. « Au début », « au départ », « dès le départ » and « on commence à » are still the first buyers' price, and « stock de départ » says nothing of one. `docs/plans/stage-6-guided-terms.md` and `docs/plans/stage-6-starting-price.md` say it.

**Why:** since ADR-087 a plan has a « prix de départ » that nobody pays, and « 30 pièces, prix de départ 18 000, 15 000 à partir de 10 » was heard as a first price of 18 000, with nothing to check. The app lane's review found it by running the reading.

**Verified:** in the session: 1,152 tests of the AI's reading, 27 of them new, seven of those seen failing before the change; on Postgres, a plan's guided terms and the evaluation's own tests; lint and types. On `dev` at 05:57 UTC, after PR #552: the founder's plan sends 15 000 as its starting price on its page and its line, 14 000 at most, 5 of 10 paid.

**Not verified:** how a live model quotes these names: no case of the evaluation has one, and a run needs the founder's yes.

**Decisions and questions:** None. The reader's points left as they are: « pas de prix de départ » asks once more than needed; « départ » alone, apart from its price, is still the first one; and a name quoted as another thing, with no price beside it, leaves the field empty without a word.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go, after the app's PR #553.
