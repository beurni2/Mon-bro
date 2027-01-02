# Stage 6: lists that stay quick with many shops

`claude/quick-lists-1798806510440337`, on 1 January 2027. Migration 0118, which follows 0116 (#617) and 0117 (`claude/plan-address-179880147019417`), so it merges after both; no change to the contract, and none to what any read answers. Its sources: spec §33 (a browse read answers within 600 ms, p95); T2, T6, T11, T65.

## 1. Le Prix du Jour's lines

`app.price_lines` says, for the shops asked, which of their prices count (0050, 0056). Les boutiques, Le Prix du Jour's list, the search among products already listed, a followed shop's news and the price alerts all read it. It looked for every pack Le Prix du Jour follows in every shop: the time was the shops times the packs, whatever they sell.

0118 writes the same rule in another order: the shops' own registrations first (of the packs asked for alone, when some are), then whether Le Prix du Jour compares those packs, each once. The words, their order and the 24 hours are 0056's.

## 2. Who a request reaches

`eligibleBranches` (`services/api/src/authz/eligibility.ts`) asked the one predicate (`app.eligible`, T65) of every shop in the request's zones, about a millisecond each, two or three times for a publication. It now asks it of the shops that have something it could take: a registration in use of the product named, of what it became, of one of its family, or under the category (`couldAnswer`). A shop with none can't be eligible. The predicate still decides alone, for each of them.

`registrationCounts`, which says how many shops have each product a search shows (B05) or the guide proposes, asked every shop for each product: it takes the same step.

## 3. Measured

On one machine, one call at a time, the median. The data is made up: 300 shops, 500 products and 5,100 prices, about the pilot's size; then ten times the shops, 2,000 products and 51,000 prices.

| | 300 shops, before | after | 3,000 shops, before | after |
| --- | --- | --- | --- | --- |
| Les boutiques, three zones | 74 ms | 52 ms | 4,953 ms | 255 ms |
| Les boutiques, all 20 zones | 329 ms | 144 ms | refused after 8 s | 1,302 ms |
| Le Prix du Jour, three zones | 76 ms | 73 ms | 4,919 ms | 307 ms |
| Le Prix du Jour, all 20 zones | 333 ms | 150 ms | not waited for | 1,412 ms |
| Products listed, by words, 20 zones | 110 ms | 98 ms | 1,325 ms | 489 ms |
| How many shops a request reaches, 20 zones | 178 ms | 34 ms | 3,455 ms | 88 ms |
| How many shops have each of 50 products, three zones | 1,200 ms | 103 ms | not measured | 344 ms |
| Publishing a request for a product, 20 zones | 390 ms | 275 ms | 7,279 ms | 742 ms |
| Publishing one in the buyer's words, to a category's shops | 560 ms | 368 ms | 8,070 ms | 4,030 ms |

## 4. Tests

- `tests/src/authz/eligibility.test.ts`: each time a test asks whether the predicate admits a shop, it now checks that the list of everyone it admits says the same: the merged products, the families, the categories and those under them, each term turned off, and a product merged into one of another category than the one sent.
- `tests/src/authz/prices.test.ts`: the shops' lines read whole and read by pack are the same, each once.
- On the measured data, 0056's function and 0118's give the same 5,100 lines. The review tried 1,250 random questions of the first and 2,000 of the second against what they replace: the same answers.
- Every file that reads prices or publishes a request.

## 5. Not in it

- **Thousands of shops over the whole city at once** stay past 600 ms (section 3's last columns). Before the pilot grows that far, a shop's line for Le Prix du Jour would be kept rather than worked out. Publishing in the buyer's own words to a category most shops sell still asks the predicate of each of them.
- **Studio's held sales and the count of them** (`services/api/src/money/payout-reads.ts`) work out every sale not yet paid out, 0.15 ms each: half a second for 3,000, and too long near 50,000. What's held follows from six rules read at the moment, so keeping it is a change of its own: Stage 8's load rehearsal (`docs/MILESTONES.md`).
- **« Demandes »** isn't paged. #616, which merges first, asks the predicate once for each different set of terms there.
