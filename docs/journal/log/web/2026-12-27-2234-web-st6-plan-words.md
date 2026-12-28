#### 2026-12-27 22:34 UTC · web · web/st6-plan-words · PR #485

**Did:** Studio knows three words of Plans d'offre before the server sends them.
- Two kinds of case the server will open by itself: `purchase_not_collected`, « Achat non retiré à temps » (FQ135), and `purchase_not_supplied`, « Produit non fourni par la boutique » (FQ140). The list and the case's page read them, say that Mon Bro's server opened them, and never say that they concern an account (`src/support.ts` `PLAN_KINDS`, `src/cases.ts` `aboutMoney`, `openedByServer`).
- One reason for a refund: `plan_cancelled`, « Plan annulé par Mon Bro » (S06; `src/payments.ts`).
- The list of cases can't be asked for the two kinds yet, by its choice or by an address: the API refuses them until its contract has them (`ASKED_KINDS`).

**Why:** The api lane asked, so that its contract can gain them: Studio refuses a whole answer that holds a value it doesn't know. Slice 7 of `docs/plans/stage-6-web.md`.

**Verified:** `tsc`, ESLint, Prettier, the copy lint, 1,666 unit tests; and the same with the three words added to the contract in the session, then taken out. The browser specs of cases, refunds and payments. A fresh review: an address that named one of the two kinds broke the list, and the case's page said it concerned an account; both fixed, with four smaller points.

**Not verified:** The two cases on a page in the browser: the mock serves no value its contract lacks. `ci` on this commit.

**Decisions and questions:** The tests that hold Studio's lists to the contract, value for value, name the three words known ahead of it. Whether finance alone reads the two kinds: asked of the api lane.

**Next:** `ci` green, `main` merged in once PR #483 is there, the founder's approval; then what the two cases' pages show, with the contract's examples.
