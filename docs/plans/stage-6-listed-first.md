# Trouve-moi ça shows what shops already list, first

Api lane, 30 December 2026. The founder, the same day at 21:09 UTC, in the project's chat:

> When a user search an item on trouve moi ça if the item is found and is inferior or equal to the buyer price just show the these listed item and their seller ( merchants does not have to constantly answer buyers requests. buyers requests are sent to merchants when their requested price is below what merchant listed and decides that he wants his request to be sent to merchants, otherwise products in his price bracket or lower are shown to him). And if the requested product is not found give the option so the buyer can send that request to boutiques in that category. […] And also make sure that trouve ça is very easily understandable navigable and very simple, I do not want it to be confusing and overlapping with les prix du jour

Shown the six pages the app lane drew, they chose « Build it this way » at 21:21 UTC; and « Keep it private » at 21:18 UTC, on « Show shops the price a buyer is asking for? ».

Sources: those answers; B05, B06, B09, B11; T1 to T4, T6 to T9, T17, T28, T64 to T66; FQ94, FQ105, FQ108, FQ155, **FQ159**; ADR-041, ADR-051, ADR-090, ADR-092, **ADR-094**. The screens are the app lane's.

## The three cases

| What the search finds | What the buyer sees | What a shop gets |
|---|---|---|
| Products listed at their price or below | Those products, each with its shop, cheapest first; one tap opens it, another reserves | Nothing until a reservation |
| Products listed, all above their price | Where the prices start, and « Envoyer ma demande » | The request, if the buyer sends it: only the shops that have the product (T65, unchanged) |
| Nothing listed | « Envoyer ma demande », to the shops that have the product; or, when none does, to those of its category | The request, if the buyer sends it |

A request goes out only on the buyer's own tap, never from a search.

Two branches: this one, for the search; then the requests to a category, which change T65 and the shapes of a request (section "Next").

## `searchListedProducts` (`POST /v1/listed-product-searches`)

Public, and a POST so that what the buyer would pay is in no address, no history and no log (T8). It writes nothing.

**It takes** `what`, the buyer's words (read as `searchCatalog` reads them, a family's name included) or a catalog entry with its requirements; `quantity`; `max_total_xof`, the buyer's price for the whole quantity, optional; and `zone_ids`.

**It answers**
- `items`: the products listed at that price or below, at most fifty: the product's card, the shop's price as Le Prix du Jour's comparison gives it, and the total for the quantity. By total, then the latest confirmation, then the price's id.
- `count`: how many there are in all.
- `above`: of those above the buyer's price, how many and the lowest total. Never which shop.
- `in_catalog`: whether the catalog has such a product at all.
- `matches`: with nothing at the buyer's price, what a request could name: at most five of the catalog's own cards. The products the shops list above that price come first, each after its family when the words name it too: they're what « il commence à 125 000 F CFA » speaks of, and a request that named another would miss those shops. Then what else the words find.
- `counted_until`: when the first of these prices ends (T2), and `server_time`.

## The rules

- **The same price, by the same rule.** What counts is `app.prices_counted`, the one function Le Prix du Jour reads: confirmed in the last 24 hours, for new goods, by a branch that may sell (T2, T17, FQ108). The price has the same id in both, so its page, its reservation and its report are the ones that exist. A price ends here at the instant it ends there.
- **Nothing else crosses.** An alert, a favourite, « Demander le prix » and Le Prix du Jour's guided search aren't in this answer, and nothing of Trouve-moi ça's is in Le Prix du Jour's (T66, as amended).
- **What the buyer would pay stays with them.** It's compared and forgotten: in no table, log, event or answer, the buyer's own included (T8). Shops can't learn that someone looked.
- **A price above it names nobody.** The buyer reads where prices start, so that « Changer mon prix » means something, and which products those are; the shops that ask more aren't pointed at.
- **Several pieces:** the total for the quantity is compared, and shown. `price.reservable` speaks of one piece, and a reservation takes five at most (FQ115) and checks then what's free. The search doesn't say that a shop has too few: a guest changing the quantity would read its stock.
- **Fifty at most,** the cheapest first, with no second page: past them, the buyer writes something more exact.
- **Used goods aren't listed** (FQ155): there's no price of the day for them. A buyer who wants one sends a request, as today.
- **Words the catalog doesn't know** are counted for Studio's « Mots des acheteurs », as `searchCatalog` does (FQ94): a signed-in buyer's, never a guest's.

## Tests

- `tests/src/requests/listed-products.test.ts`: the whole answer, equal to the comparison's own prices; the quantity; a family and its requirements; a merged product; a shop's own details; a price's last instant and the next; what the catalog knows, doesn't know or hasn't published; Studio's count of unknown words.
- `tests/src/requests/daily-prices.test.ts`: past fifty prices, the first fifty, in order, and the whole count.
- The privacy matrix, for every role: words, an entry, a price of the buyer's own planted as readable by nobody, prices over and hidden, an entry not published, a malformed body.

## Next: a request to a category

For a product no shop has, or one the catalog doesn't know. The founder's direct instruction amends T65's « no category-only fallback »; the branch that builds it rewrites T65.

- The server chooses who gets a request: the shops T65's predicate admits, when there's one; otherwise the shops of the accepted zones with an active, available registration in that category. The buyer reads which, and how many, before sending.
- A request may name what the buyer wrote and a category, in place of a catalog entry.
- A shop answers with one of its own registered products of that category. It reads that the buyer wants it for less than what's listed, when that's why the request was sent, never the amount.
- What a shop may read or answer stays one function in the authorization module, asked everywhere it is today.
