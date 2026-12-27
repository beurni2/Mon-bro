# Stage 6, app lane, slice 8: a shop's own plans

Branch `app/st6-shop-plan`. Screens M14 and M15 (handoff 8's F15 and F16; its check's D15, D19), and Offres (M06). The plan it follows is `stage-6-app.md` (slice 8, approved on 26 December 2026). It needs the shop's part of the contract on `main` (`stage-6-contract.md`, part 2) and `app/st6-editor`.

## What a shop sees

- **Offres** has its Plans d'offre over its private offers: those that still run, then the last three that are over, « Voir les plans plus anciens » for the rest. Each says where it stands, its price with its maximum, how many have paid and until when.
- **A plan's page, while it runs** (M14): the price now, « 24/30 paiements confirmés », « 3 paiements en cours », « 3 places libres », what brings the next price, until when. Above them, when there is something to know: it isn't open yet, all its places are taken for now, it takes nobody new and why. When pieces it promised are missing from the stock, a link opens that article for whoever adjusts the stock.
- **Then** (M15): « Vérification des derniers paiements » with about when the price is known (FQ137); « Prix final », the number of buyers, « Déjà payé en ligne », « À encaisser au comptoir », the days of collection, and how many were handed over, are late, are held by a customer's case or didn't end in a sale; or « Minimum non atteint », or « Annulé », with what goes back to the buyers.
- **« Annuler le plan »**, quietly, last: asked in a sheet, as an offer's withdrawal is, with the sum that goes back.
- **« Refaire un plan avec ces prix »** on one that sold nothing: the editor opens with the same terms and none of its days. When another plan is already begun for that product, the button is « Reprendre votre brouillon » and opens it as it was typed; when three others are begun, the page says before the press that this one takes the oldest's place.
- After « Publier », « Voir le plan » opens this page.

## How it holds

- **Who** (T20): the plans are read for whoever holds `publish_offers` or `view_settlements` at the branch, the server's own rule; cancelling, and starting another, for `publish_offers` alone. Someone who only answers requests never asks for them, and sees Offres as before. The way to the stock is for `adjust_stock`.
- **No buyer** (T9, T10): the contract gives none, and no screen has a place for one: figures alone.
- **The server's figures** (T30, T37 to T39): the app adds up nothing. An answer whose three figures aren't its places, whose price isn't the one its confirmed payments reach, or that has a final price without having succeeded, is refused whole. A price is « provisoire » or « final » and never without its maximum while it can move (T28).
- **The server's clock** (T1): past its end, a plan takes nobody and shows no price until the server says what became of it. In front, a page is read again every half-minute, at each of its instants, and on coming back to it; a copy older than a minute says when it was read until then. What it becomes is said by ear.
- **Cancelled once** (T54): the question reads the plan again before it can be confirmed, so the sum it says is what would go back now; if that read fails, it says when its sum was read. One key until an answer is read. After an answer that never came, the sheet says so at once and the plan is read again, which says whether it's cancelled; if it isn't, the next press sends the same key. A plan decided meanwhile isn't cancelled, and the page says what became of it (T36).
- **« Remboursé » is written nowhere** (T34): what goes back is said as a sum that returns.
- **Nothing is kept on the phone** (T52): the plans are in memory alone, for their branch and session.
- **A server without plans yet** answers that it has no such list: Offres shows its private offers as before, and nothing read of the branch is lost.
- A plan already begun for the same product is never replaced by « Refaire un plan avec ces prix ».

## What isn't here

« Partager le plan » (F15's filled button) waits for the public page (slice 11), and « Voir les réservations à remettre » (F16's) for the counter (slice 9). A page whose button isn't there yet has none.

## Differences from the frames

- The maximum and what a buyer pays now are under the price: a price that can move is never alone (T28).
- « Jusqu'au vendredi 4 décembre à 18 h » in place of « Fin aujourd'hui à 18 h » (D19).
- The condition and the warranty are under the title (T64).

## Why Mon Bro stopped or cancelled it

Main's contract (2b, 27 December 2026) gives the shop Mon Bro's own words. Its page says them once, after what happened: while new places are stopped, when Mon Bro cancelled the plan, and, once it's over, under why so few could join. They are Mon Bro's words to the shop, in memory only, and no buyer's page has them.

## New words

Listed in the pull request: `plans.own` in `strings/pro.json`, and « Voir le plan » after « Publier ».

## Tests

- `tests/shop-plan-words.test.ts`: what each state says, by eye and by ear.
- `tests/shop-plan.test.tsx`: Offres by role, the page by state, read again while others pay, the cancellation with its lost answer, its late one and its refusals, another branch, another plan from the same prices, nothing kept on the phone.
- `tests/api-shapes.test.ts`: the contract's examples taken, and each figure that doesn't hold refused.

## Review

Two fresh reviews before the pull request, one of the whole and one of access and money. Nothing private leaked and no sum was wrong. Corrected, each with a test:

- a list the server doesn't have emptied what the app had read of the branch;
- an older copy passed for the present, on the page, in Offres and in the cancellation's question;
- the question stayed locked while the plan was read again after a lost answer;
- « Refaire un plan avec ces prix » opened another draft, or took the oldest's place, without saying so;
- a question or a notice could stay when the page changed plan;
- « Voir le stock » opened a page that waited for an article, and was offered to someone who doesn't adjust the stock;
- private offers waited for the plans; two failures were said twice, with two times;
- « Encore … pour atteindre » was said of a plan that takes nobody new; the exceptions had no noun; a line past its end still gave a count.

With them, the clock that every page reads (`useServerNow`) catches up as soon as a page hidden for a while is back, rather than at its next half-minute.
