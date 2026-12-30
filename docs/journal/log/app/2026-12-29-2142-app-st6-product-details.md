#### 2026-12-29 21:42 UTC · app · app/st6-product-details · PR none

**Did:** Built a shop's own details on a product (`docs/plans/stage-6-app-product-details.md`). On its page in Espace Pro (M07): « Autres détails · facultatif », 300 characters, and « Enregistrer votre voix », 30 seconds, heard, recorded again or deleted before the page's one button sends them. For buyers, under each shop's price in Le Prix du Jour (B11) and on its offer (B09): the shop's words, « Écouter la boutique » and « Signaler ». In a shop's search, the general product's name (« Savon ») under a product's, when its name doesn't say it. A reservation's card says to a screen reader that its photo is « représentative » (T71). Sixteen new states in the Lab.

**Why:** The founder's words of 29 December 2026, 19:41 UTC, and their choice at 19:50, « Build it, shown at once » (ADR-092, FQ157).

**Verified:** The suites the change touches pass: 2,557 tests of the app's before the contract reached main, 481 of them again on it; ci runs them all. `tsc`, ESLint, Prettier and the copy lint pass. Two fresh reviews, one of privacy alone, found one must-fix (a second « Arrêter » while the file was ending lost the recording), eleven should-fix and nine small ones; both read the corrections again and found two should-fix and seven small ones more. All corrected. Eleven of the faults were put back one at a time, and a test failed on each. Looked at in the session's browser at 390 and 320 points and at 200 % text.

**Not verified:** The microphone and the sound on a real phone: the founder's try in Expo Go. On `dev`: the server's part isn't there yet, so this branch merges after it.

**Decisions and questions:** Once « Enregistrer » is pressed, the save goes on if the page is left; another branch chosen stops it (T20), and a save not known to be done is said on Mes produits. A phone number in the note is said and stays (FQ157). PR #573 merged as `8f24b1b24` on the founder's approval of 20:08 UTC; on `main`, `ci` 52604124002 and `migrate` and `deploy-api` of `deploy-dev` 52604124064 passed.

**Next:** `ci` and the `app` run, an Expo Go link, the PR, the pictures, the founder's card.
