#### 2026-12-29 20:28 UTC · web · web/st6-clear-names · PR none

**Did:** The name Studio proposes for a new product starts with its general product's name, then its brand and reference, what the category requires and its pack (`apps/studio/src/new-product.ts` `nameOf`). A reference that repeats the brand is written once, as is a value the general product's name states. ADR-093; FQ158 with the founder's answer; section 5 of `docs/plans/studio-photos-and-search.md`. Also recorded: PR #574 merged at 19:56 UTC as `36aa77189`.

**Why:** Read on `dev` on 2026-12-29: the founder's first soap and sugar are named « SN Citec citec » and « sossuco sossuco », which says neither what they are nor lets a search find them by « savon » or « sucre ». Asked on a card, they chose « Yes, and clearer names » (20:21 UTC).

**Verified:** `apps/studio`: 1,742 unit tests; `add-product.spec.ts` and `proposal-editor.spec.ts`, whole; `tsc`, eslint, prettier, the copy lint. A fresh subagent ran about 60 names: a required size could be taken for a letter of the brand (« Levi's », S) and left out; fixed, with a test.

**Not verified:** `ci`; Studio's whole browser suite, left to it; the page on `dev`, which needs the founder's sign-in.

**Decisions and questions:** ADR-093. FQ158, answered: a branded product may have no reference; its server is the api lane's. The names already published stay until the founder changes them. One expectation of `add-product.spec.ts` changed on purpose: a product without a brand carries what its category requires, « Télécommande · 32 pouces ».

**Next:** `ci` green, its PR, its merge.
