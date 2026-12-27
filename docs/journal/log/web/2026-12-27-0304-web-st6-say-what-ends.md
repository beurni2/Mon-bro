#### 2026-12-27 03:04 UTC · web · web/st6-say-what-ends · PR none

**Did:** Studio's check pages say what an act ends and what it leaves.
- **Archiving** (S02; `apps/studio/app/(studio)/catalogue/produits/[id]/archiver/`): counts the reservations held and the units on hand (PR #443's fields); says that open offers end, that units nobody reserved can't be sold or corrected any more, that a reservation goes on, and that an archive is final (FQ78).
- **Merging a duplicate** (S02; `catalogue/fusion/`): « Ce que la fusion retire » counts the registrations removed, apart from those moved, and why; « Demandes et offres ouvertes » counts them and says what becomes of each; how the two products plainly differ stands beside the three checks (`src/catalog.ts` `differences`); units the product kept can't take have their own sentence.
- **Switches, zones and localities** (S14, S01): switching « Trouve-moi ça » or « Le Prix du Jour » off, closing a zone or a locality, says which offers and prices stop at once and that reservations go on (FQ46).
- **The preview before publishing** (S02) shows the photo buyers will see. The public shop page says « Aucun prix en ce moment ». Long words and lists fit narrow pages.

**Why:** The founder's corrections before Stage 6's building (01:21 UTC on 2026-12-27): what can't be undone is said before it's confirmed (T24, T72).

**Verified:** 1,585 unit tests; the browser tests of the catalog, archives, entries, switches, geography, shops and messages; `tsc`, ESLint, Prettier, the copy lint; the pages looked at in 390 and 1280 points. Two fresh reviews, nothing left open: a merge's pack compared by what it holds, never by its container; a shop that keeps selling the product in its other state no longer told to stop; the refusal that says what to do; the differences read with the checks; the offers and prices that end at once, named where a switch or a zone goes off.

**Not verified:** On `dev`, where an archive or a merge can't be undone.

**Decisions and questions:** None. For the api lane, later: refusing a merge across categories or packs; today Studio only says so.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
