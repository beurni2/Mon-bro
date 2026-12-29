#### 2026-12-29 10:58 UTC · web · web/st6-who-follows · PR none

**Did:** The fresh read's points. Merging a followed duplicate says that shops give their price on the product kept unless its record is incomplete or Studio stopped it, and that what buyers asked for stops only while that product isn't followed (`apps/studio/strings/studio.json` `catalog.entries.daily.duplicateLeaves`, `duplicateAsked`). After a follow, the page says what it brought. « Suivis » with none and the page to follow hold for a record that lacks something and for a product no shop sells. Two tests more in `e2e/daily-pack.spec.ts`: a stopped product whose record lacks something, an answer without `followed_by`.

**Why:** ADR-090 changed what those sentences said (T47).

**Verified:** `apps/studio`: the whole browser suite on the commit before (1,060 tests in three parts, all passed), then `daily-pack`, `catalog` and `whole` on this one; 1,738 unit tests, `tsc`, eslint, prettier, the copy lint.

**Not verified:** `ci`; `dev`, which needs a sign-in.

**Decisions and questions:** None.

**Next:** `ci` green, the PR.
