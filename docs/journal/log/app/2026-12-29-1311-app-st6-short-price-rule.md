#### 2026-12-29 13:11 UTC · app · app/st6-short-price-rule · PR none

**Did:** `docs/INVARIANTS.md` T48 says what the app writes: a price of the day may be « 14 000 F » where it stands in a list (Le Prix du Jour's lists, Accueil, Favoris, a shop's page); the page of one pack's prices, an alert and a reservation keep « F CFA ». An audit row for it.

**Why:** Handoff 6 drew the short form in the lists of packs and on Accueil (`docs/design/handoff-6/brief.md`; PR #341), and ADR-088's shop page took it (PR #562), while T48 named a Plan d'offre alone. The rulebook and the app must say the same thing.

**Verified:** Every use of the short form in `apps/mobile/src` was read: a Plan d'offre, or one of these lists. `tests/day-words.test.ts` and `tests/saved-words.test.ts` pass (17). `main` at `8b36325dd` (PR #569) has its runs going, `ci` 52527396419 and `deploy-dev` 52527396408; at `10ad346d9` (PR #567) `ci` 52520454635 and `deploy-dev` 52520454528 passed.

**Not verified:** Nothing else: no code changes.

**Decisions and questions:** The founder decides: a rule of theirs changes, so it goes on a card, not under their word of 09:39 UTC on merges. One fresh review found Favoris missing and the source misnamed; both corrected.

**Next:** `ci`, the PR and the founder's card. Then what the founder finds on their first plan on `dev`.
