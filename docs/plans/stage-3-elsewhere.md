# Stage 3, slice 4b: the same prices on Accueil and on a shop's page (B04, B31)

Branch `app/st3-prices-elsewhere`, from `main` once slice 4a (`app/st3-compare`) is on it. It goes out only when the server answers on `dev` (the api lane's `api/st3-compare`), because Accueil is the first page everyone opens: before that it would say « Impossible de charger les prix » to all of them. The plan of the stage: `docs/plans/stage-3-app.md`, section 4.

**Sources:** ux §04 (B04), §27 (B31); spec §6, §18; cat §9.1; T1, T2, T4, T7, T9, T14, T17, T19, T48 to T53, T64, T66; FQ51; ADR-067. Frames: handoff 6's F01 with D8 of its check, and F20 (the web's page of a shop) for B31's lines.

## What a buyer sees

- **Accueil:** « Le Prix du Jour » and « Comparer », then two packs at most: the title, « 3 boutiques · dès 14 000 F », « Prix le plus bas confirmé aujourd'hui à 08:40 ». A line opens that pack's prices; « Comparer » opens them all. « Bientôt » keeps « Les bons plans » alone, as F01 draws it.
- **No price in the zones:** « Aucun prix récent dans tes zones. », once, and « Comparer » stays (T53). A pack with no price isn't shown.
- **A guest** sees those of the zones kept on the phone. With no zone: « Choisis tes zones pour voir les prix des boutiques. » and « Choisir mes zones ».
- **A shop's page:** « Le Prix du Jour », « Prix en boutique », then its prices, the latest confirmed first: the exact pack, the price, « En stock · confirmé aujourd'hui à 08:40 » and « Comparer », which opens that pack in the buyer's own zones. Three at first, then « Voir tous les prix », as the shop's public page does. A shop with no price says nothing of them.

## How it's built

- **Accueil's read** (`src/api/daily.ts` `homePacksQuery`, `src/daily/useHomePrices.ts`): `listDailyProducts` with `limit=2`, a read of its own, so Accueil asks for little on a weak connection (spec §33) and doesn't wait for it: the green card is there first. It reads only while Accueil is in front.
- **The 24 hours** (T1, T2): the same judge as B10 and B11 (`src/daily/dayWords.ts` `counts`, the server's clock). A price past its last instant says « Prix à actualiser » on Accueil, where the next one isn't known, and leaves the shop's page; each page then reads the server again, once.
- **« Aucun prix récent » is said from an answer** (`src/daily/read.ts` `noneIsKnown`): the last one, or one less than ten minutes old. An older copy of the phone's can't tell what shops confirmed since: while it's read again the page says « Chargement des prix… », and if it can't be, « Impossible de charger les prix ». B10 and B11 follow the same rule, in this slice.
- **Without a connection** (T52): Accueil's two packs as last read, with « Ces prix ont pu expirer. »; each says when it was confirmed. « Réessayer » stands there once: Accueil's « Hors connexion » panel has it when it shows, and it reads the prices too. Kept on the phone: public, the same for everyone in those zones. A shop's page stays in memory only: which shops a buyer opened is theirs (T14).
- **A shop's prices** (`src/api/storefront.ts`, `src/requests/shopWords.ts`): five fields of the public projection, listed one by one (T9): the price's id, the pack, the amount, when it was confirmed, its last instant. Absent until the server gives them, and the page is then as it is today.
- **Shared, not copied:** Accueil's line is B10's (`PackLine`), without the photo; the read again at a price's end is one hook (`src/daily/read.ts`); Mes zones are read in one place (`src/daily/zones.tsx` `useMyZones`).

## Decided here

- One shop's price reads « Prix confirmé aujourd'hui à 08:40 », not « le plus bas ».
- « Comparer » on a shop's page is a link beside each price, not the whole line: the price is the shop's, and the link is about the others. When the page was opened from that very pack's comparison, it goes back there, with the zones added.
- The prices stand above « Opportunités de cette boutique », which keeps the Plans d'offre.
- B04 / Peu d'offres becomes Accueil on a day without any price.

## Tests

`tests/home-prices.test.tsx` (Accueil over the fake API), `tests/shop.test.tsx` (the shop's page), `tests/day-words.test.ts` (the words and the last instant), `tests/api-shapes.test.ts` (the contract's own example with prices, and what's refused), `tests/api-cache.test.ts` (what the phone keeps), `tests/screens.test.tsx` (nothing on Accueil that doesn't answer a touch).

## The Lab

Two new states, B04 / Prix du Jour and B31 / Plusieurs prix; B04's three others and B31 / Fiche now have their prices.

## Review

One fresh subagent read the slice on 24 December 2026: 2 must-fix, 3 should-fix, 4 small, all settled.

- **Must-fix:** Accueil's copy wasn't among the prices dropped when the phone's clock was set back (the prices kept on the phone are now one list, `PERSISTED_PRICES` in `src/api/keys.ts`, which `src/api/cache.ts` reads); « Aucun prix récent » was said from an old copy.
- **Should-fix:** nothing on Accueil read the prices again after a failure; « Comparer » on a shop's page lost the comparison it came from; the tests had none of the above.
- **Small:** « Comparer » beside a price is centred on it; « Ces prix ont pu expirer. » isn't said when no amount shows; a shop's page is read again when it comes back older than half a minute; three comments.
- **Kept:** a price the contract doesn't describe refuses the shop's whole page, as every guard does. So a real shop with prices is checked on `dev` before the merge.

## Not verified before the branch is pushed

The real server, the Android shots at 390 and 320 points and 200 %, and Home's time to show on the emulators (spec §33) with one read more.
