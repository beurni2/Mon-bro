#### 2026-12-30 21:56 UTC · app · app/st6-stock-in-products · PR none

**Did:** Corrected what a fresh, independent review found at `2554915cb` (two to fix first, four that should be, seven small ones):
- What was typed on a product's page could be lost by counting after « Retirer des unités ». The history keeps where it was opened from (`src/pro/StockFlow.tsx`, `retour` through `/ecart`); one opened from elsewhere counts on the count's own page and comes back, a Plan d'offre being written among them.
- « Rien à régler » was said of the copy kept on the phone: now only of a stock just read (T52).
- « À régler » on Mes produits is for whoever may count (`src/pro/shelfWords.ts`), beside « En pause », « Stock épuisé » or « Plus au catalogue ».
- « Entre-temps… » only beside a box that held something before the product was read again (`src/pro/ProductPageFlow.tsx`, `besides`); a read that fails on the way back is tried again the next time.
- No « Historique du stock » where the server lists no line: out of the catalog, none left.
- `tests/fake-api.ts` takes a count below what's promised, as the server does.
- `tests/product-details.test.tsx`: the test on a recording made before new or used is chosen sells the product both ways, since a page opens on the only condition sold. It had failed in `ci` 52845301588 (`mobile`).

**Why:** The review, and `ci` on `2554915cb`.

**Verified:** The suites that touch these pages: 260 and 195 passed (two of `server-down` corrected, then its 11 on these pages), 344 after the last edit. Types, lint, copy lint. Three pages looked at in the session at 390 and 320 points and at 200 % text.

**Not verified:** On the emulator, on a phone and on `dev`; TalkBack and VoiceOver.

**Decisions and questions:** ADR-096 and the plan say where a count is made, and that the morning's round over many products is given up with the list. None for the founder.

**Next:** `ci` and the `app` run, the PR, the pictures, the founder's card.
