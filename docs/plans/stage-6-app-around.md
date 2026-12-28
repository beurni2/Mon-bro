# Stage 6, app lane, slice 11: other plans where a buyer already is, and « Partager »

Branch `app/st6-around`. Screens B04 (« Plan en cours »), B16, B20, B31 and M14. The plan it follows is `stage-6-app.md` (slice 11, approved on 26 December 2026). It needs `app/st6-shop-plan` on `main`, the api lane's `api/st6-plans-read` (the plans of a zone, and a shop's plans on its public page) and W01 answering on `dev`.

## What a buyer sees

- **Accueil:** « Les bons plans » has the plans they take part in, then others of their zones, two in all, the soonest to close first. Each is on « Bons plans »'s own line: what it is, its shop, the price now with its maximum (T28; D16 of the handoff's check), what's paid now, how many have paid, until when. « Voir tout » leads to the rest. A guest has those of the zones they chose.
- **A shop's page:** a section « Plans d’offre » under its prices of the day, with the first three and « Voir tout ». Its lines don't name the shop again.
- **« Partager »** on a plan's page opens the phone's own share sheet. It's the page's button for someone who takes part (« Partager pour payer moins » as long as a lower price remains, « Partager » once the lowest is reached: D20), and a quiet line under the conditions for anyone else, whose button is to join.

## What a shop sees

« Partager le plan », the button of its plan's page (M14) while buyers can join it or it's about to open.

## How it holds

- **What's shared** is the product, its condition and warranty, its shop with the zone, « Simulation — aucun argent réel » while no money is (T44), and its public page's address, one a line (T9), the same from a buyer and from the shop: not who shares it, not whether they take part, not how many have paid. No price either: a message is read long after it was sent, and the page has the price of now (T28).
- **Accueil offers what can be joined now:** not a plan that's full, suspended or not open yet; those stay on « Bons plans », which says why.
- **One of theirs isn't offered as another.** Which are theirs is read first, and again as long as another is shown; when that can't be read any more while the zones' plans can, no other is shown. One whose payment is being checked is Accueil's payment, not a plan twice (T34, T35). One they've left is another's again: its own page says when they can join.
- **A section apart** (T66): on a shop's page its plans never mix with its prices of the day, and nothing here looks at a request or a search.
- **The end is the server's clock's** (T1): a plan past its end leaves Accueil and the shop's page, which then read the server again.
- **Nothing is read for nothing** (T53): Accueil and a shop's page are read again every 30 seconds only while they have one that can be joined, or one of theirs, in front; the zones' plans aren't asked for when two of theirs fill the place.
- **An older copy says its age** (T52): once for both parts of Accueil's section, the older's; and on a shop's page with a plan, from a minute old and for as long as no answer comes, as a plan's own page does.
- **A shop's page has its own plans alone:** one that names another shop is left out, and one this version can't read doesn't take the page away.
- **One filled button at a time:** while « Annuler ma participation » is asked in the page, « Partager » isn't there (D10).

## Two rules of the server that follow

- **A purchase whose money came back saved nothing** (B27; A13, T45), a part of it as the whole: after it was collected, money goes back only for a product returned or never received. The page says « 1 000 F CFA remboursés » and no saving. The app already read such an answer; its example and its tests follow. The contract's own example still leaves the saving for a part, and is read until the api lane changes it. What comes back is never more than what was paid.
- **While a plan is checked, fewer buyers may get their money back than count for its price** (M14; T36): one whose payment the partner took back since the close still counts, and has their money already. The page takes the server's number for that state alone, and asks that the sum be what each of them paid for the product. The question before « Annuler le plan » says how many it goes back to; with nobody left to pay back, « Il s’arrête pour de bon. » alone. Once the plan is over, the page counts those the money goes back to by the sum, not all who counted.

## Difference from the frames

F01 (Accueil) draws the price alone; the build adds its maximum and what's paid now, as « Bons plans » does (D16). No frame draws a shop's page with its plans: it's built from B15's line and the page's own sections.

## New words

« Partager », « Partager pour payer moins », « Partager le plan », and for a screen reader « Voir tous les Plans d’offre de la boutique ».

## Tests

- `tests/around.test.tsx`: Accueil's others, for a buyer and a guest; a shop's page; what's shared, when it's there and when it isn't.
- `tests/shop-plan.test.tsx`: what the shop shares, and the states with nothing to share.
- `tests/shop-words.test.ts`: what the app takes of a shop's page and its plans (T9).
- `tests/mine.test.tsx`: the exact list of what Accueil reads.
- `tests/api-shapes.test.ts`, `tests/saved-words.test.ts` and `tests/saved.test.tsx`: the two rules of the server.

## Review

Two fresh reviews, one of the whole and one for privacy and money. Nothing private leaves the phone. Corrected, each with its test:

- A shop's page showed an old plan's price without its age for a minute and a half, then its notice came and went at each new try.
- What's shared of a simulated plan didn't say that no money is real; and the shop's message had the warranty, the buyer's didn't.
- One of theirs, joined from another phone, could go on being offered as another.
- Accueil gave their list's age to a plan of the zones read just now, and went on reading for a plan that's full.
- « Simulation » could stand for a plan the shop's page no longer shows.
- Two rules had no test that proved them: « Partager » once the lowest price is reached with places left, and the older of the two ages.

A third fresh review read the two rules of the server. Corrected, each with its test: the question said « Personne n'a encore payé » where someone had; a sum that didn't match its buyers was read; a plan that's over said its money goes back to a buyer who had it already; more money back than was paid was read.

Left as it is: Accueil reads the same list as « Bons plans », up to a hundred plans, though it shows two. One copy serves both pages, and a pilot has few plans; to measure once there are many.

Not checked here: the share sheet itself, on a phone; a real plan's public page, opened from a message. W01 is on `dev`, where no plan is published yet: there's nothing to share before there's a page to open.
