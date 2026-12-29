#### 2026-12-29 11:24 UTC · web · web/st6-who-follows · PR #565

**Did:** The points of a fresh read of the last fixes. « Suivis » with none says that a shop's price doesn't bring back a product Studio stopped (`apps/studio/strings/studio.pages.json` `catalog.entries.daily.none`); what buyers asked for « reste suspendu » while the product kept isn't followed (`studio.json` `duplicateAsked`); `e2e/catalog.spec.ts` asserts the whole of the merge's first sentence.

**Why:** ADR-090: a product Studio stopped takes no shop's price. The merge's new sentence was asserted only in its unchanged half.

**Verified:** `apps/studio`: `daily-pack` and `catalog` specs, all passed; `tsc`, prettier, the copy lint. The pictures of `8320bfb` read on the evidence branch at 1280, 390 and 200 % text: right.

**Not verified:** `ci` on this commit; `dev`, which needs a sign-in.

**Decisions and questions:** None.

**Next:** `main` merged in, since the contract changed there (#566); `ci`; the merge after the app's #564.
