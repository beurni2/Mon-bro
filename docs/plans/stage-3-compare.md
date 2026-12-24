# Stage 3, api slice 4b: the prices buyers compare

`api/st3-compare`, under `docs/plans/stage-3-api.md` section 7 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md` section 1. Its sources: spec §6, §18, §31, §35; cat §9.1; ux §08 (B04, B10, B11), §18 (B31, W03); T1, T2, T4, T6, T7, T9, T11, T16, T17, T19, T64, T66; FQ51, FQ88, FQ108; A06, CAT-07, UX03.

It serves two public reads, `listDailyProducts` and `compareDailyPrices` (`services/api/src/daily-prices.ts`), and fills three fields of a third, `getPublicStorefront`: `prices`, `price_count` and `counted_until`. No migration. The contract's shapes don't change; `listDailyProducts`'s description now says its packs are those of the categories offered (section 3). Everything asks slice 4a's one rule (`services/api/src/authz/prices.ts`), so a price ends everywhere at the same instant.

## 1. What each says

- **`listDailyProducts`** (B10, B04): every pack Le Prix du Jour compares, those with a price in the zones named first, then by title in French order, then id. Each with its lowest price there, how many shops have one, and `counted_until`, when the first of them ends. A pack nobody priced is listed without a price, and never said to have had one: the buyer can ask for it (slice 5).
- **`compareDailyPrices`** (B11): one exact pack's prices in the zones named, the lowest first, then the latest confirmed, then id (spec §6); the count and the range of all of them; the first hundred listed. A pack no longer compared still answers, `followed` false, without a price, naming the one it was merged into: the last, if that one was merged in its turn, as its own page in the catalog now says too (`mergedInto` in `services/api/src/catalog-entries.ts`; before, both stopped at the first). A family, or an entry never published, answers as one that isn't there (T7).
- **A storefront's `prices`** (B31, W03): the branch's that count, the latest confirmed first, a hundred at most, and the count of all.

**A guest and a buyer read the same.** The zones come with the request and change nothing they saved (T17). A shop is its public page's id, its name and its zone's: no branch id, address, stock or merchant's name (T9, T16).

**`reservable` is false on every price** until slice 6 builds the reservation (the contract's own words).

## 2. One time for each answer

The count, the range and the prices listed come from one statement, so they can't disagree. The server's time is read before it (T1), so a shop may confirm its price again in between. At the earlier time, that price has no confirmation yet: a shop with a price before and after would be missing. The statement says when it saw such a one (`pricesAhead`), and the read is made once more, at a time that has reached it (`atOneTime`).

## 3. Found as the catalog finds

`q` and `category_id` go through `searchCatalog`'s own words (`services/api/src/catalog-search.ts` `matching`, `queryOf`), so B10 finds a pack as the rest of the app does. One consequence: a category Studio no longer offers hides its packs from the list, as from the catalog, while the comparison, opened by an exact pack's link, still answers with its prices, and a shop's page still shows them. To take a pack out of all three, Studio stops following it.

A page's cursor names the last pack, whether it had a price, and the version its title came from. A title published since moves nothing under the reader. A pack whose first price comes, or whose last one ends, between two pages may be seen twice or not at all, as in any list whose order moves.

## 4. Speed

300 shops in 40 zones, 200 packs, 5 000 prices that count, half on lines whose stock is counted and a tenth of all with no unit left, through the API on this session's Postgres, 40 reads each: the list over the 40 zones 120 ms at p95 (159 with words), over 5 zones 29; a comparison over 40 zones 22; a storefront 16. The target is 600 (`docs/TECH-DESIGN.md` section 12). The rule asked line by line took 6.7 s: slice 4a asks it for the whole set. The list over many zones is the dearest: about 40 to 50 of them a second would keep the API's six database connections busy, by that measure. A limit by address on public reads (`docs/plans/stage-3-api.md`, R3) is due before the pilot.

## 5. Tests first

- `tests/src/requests/daily-prices.test.ts`, through the API on a fake clock: a price leaving at its instant, with the count and the range (UX03, A06); the same 5 L oil at two shops with another brand beside it (CAT-07); equal amounts by the latest confirmation, then id; a shop said unavailable, switched off, suspended, or in a zone closed since; a branch added since Studio's decision (FQ88); a pack stopped, archived, merged, or merged into one merged since; more than a hundred prices, the first to end past the hundredth; the pages, across the packs without a price, and between two of one title; words and categories; a cursor that isn't one; the storefront's prices with the comparison's own ids; a price confirmed while it's read, in each of the three.
- The privacy matrix: both new routes for every role, guest included, and the storefront. Prices that ended, at three branches, two fresh ones the rule hides (at a suspended branch, and at a shop not permitted to show prices), who confirmed each, Studio's reason for following a pack, and the title of a variant never published are planted, and found in none of them. The price that counts, and its branch's name, may be read in these three and nowhere else; and the test reads its amount in each, so the scanner had one to find.

## 6. `dev`

`ops seed` gains `db/seed/synthetic_shops_prices.sql`: the sample shops confirm the packs Studio follows, again at each run, since a price lasts a day. It writes nothing while Studio follows none, nor for a pack Studio merged since: nobody gave that amount for the one kept (T64). Two shops of one brand sell the same television, in Gounghin and in Pissy, so a buyer of both zones compares two prices.

To see it, in this order: the founder follows « Hisense 43 pouces Wi-Fi » in Studio (S02), and opens Le Prix du Jour for Ouagadougou (S14); then `ops seed`, on a claim of `dev`.
