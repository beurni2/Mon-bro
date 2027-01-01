# Stage 6: Mes boutiques, the server's part

Api lane, 31 December 2026. The founder, the same day at 05:16 UTC: « now i want this implemented and make sure it is very simple, easily understandable and navigable. i do not want confusing things », with a specification, « Mon Bro V1, Mes boutiques ». Three pages for buyers: **Les boutiques** (the shops of my zones), **Boutique** (one shop's page), **Mes boutiques** (the news of the shops I follow, and all of them). Nothing for a shop to write: « No social media feed requiring merchants to create content. » In Espace Pro, **Mon audience** and the shop's link and QR code. « No separate messaging system. No new bottom navigation tab. »

Sources: that specification (its proposals on tables and routes are its author's « proposed V1 implementation decisions »; this repository keeps its own); spec §6, §12, §18, §20, §21; W03, B26, B31, M02, M04; T1, T2, T6 to T10, T13, T16 to T19, T24, T28, T46, T54, T62, T66, T73; FQ42, FQ51, FQ88, FQ89, **FQ163**; ADR-045, ADR-056, ADR-092, **ADR-099**. The app's pages are the app lane's; the public page, the QR code and its page to print, and Studio's page the web lane's, by its own decision.

## What exists already, and is used as it is

| The specification asks                 | What does it                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Follow a shop, no approval, per branch | A shop kept in Favoris: `saveFavourite`, `removeFavourite`. One row for each buyer and branch            |
| The shop's page                        | `getPublicStorefront`, the same for the app and the web                                                  |
| « Baisse de prix » from real prices    | Each change of a price of the day is already kept with its time (`app.retail_quote_version`)             |
| « Nouveau plan d'offre »               | A plan's own publication (`app.campaign`)                                                                |
| The shop's page to complete            | The branch's own page in Espace Pro (`updateBranch`)                                                     |
| Notifications                          | The outbox and the notices of Stage 3. A push needs the app from a store (T61), so it comes with Stage 5 |

## The calls

| Operation                                                             | What it does                                                                                                                |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `listStorefronts` (new, public)                                       | The shops of the zones asked, each with its zone, what it sells and its first photo                                         |
| `getPublicStorefront` (changed)                                       | `categories` by name, `products` (what the shop has now), `product_count`, and `presentation`: what the shop says of itself |
| `listMyFavourites` (changed)                                          | `type`, for the packs alone or the shops alone; a shop with its `categories` and its first `photo`                          |
| `listMyShopNews` (new)                                                | « Actualités »                                                                                                              |
| `recordStorefrontVisit` (new, public)                                 | One more visit in the shop's day, and nothing of who                                                                        |
| `getShopAudience` (new)                                               | « Mon audience »: four totals, for the owner and the manager                                                                |
| `getBranch`, `updateBranch` (changed)                                 | `presentation`: what the shop says of itself, for its staff to read, for the owner and the manager to change                |
| `getShopRecording`, `reportShopDetails`, and Studio's reports (wider) | The same calls as for a product's own words (ADR-092), for what a shop says of itself                                       |
| `listStudioPriceDrops`, `showStudioPriceDrop` (new)                   | The prices cut by more than half that wait for Studio, and showing one to the shop's followers                              |
| `getStudioOverview` (changed)                                         | `price_drops`: how many wait, for whoever reads them                                                                        |

## Five slices

1. **`api/st6-boutiques`:** this plan, the whole contract and its mock, then finding shops, the shop's page and following. No migration.
2. **`api/st6-boutiques-news`:** the news, migration `0111`.
3. **`api/st6-boutiques-audience`:** visits and audience, migration `0112`.
4. **`api/st6-boutiques-presentation`:** the shop's short text and voice, migration `0113`, with the web lane's part of Studio's report.
5. **`api/st6-price-drops`:** Studio's price drops to look at, migration `0114`, in one pull request with the web lane's page.

## The rules of slice 1

- **Which shops are listed:** those whose page guests can open (`app.branch_published`) and that take buyers now: the zone and the locality open, neither the branch nor its merchant suspended. One a buyer follows and that closed stays in « Mes boutiques » with its `standing`, until they take it off themselves.
- **In what order:** the shops with a price that counts now or an open plan, then the others; each by name, then id. The same for everybody, and never by how many follow them, which nobody but the shop reads (T73).
- **The search and the categories' filter are the phone's:** the app reads the zones' shops once and looks through their names and categories itself, as it does Le Prix du Jour's packs, so it answers while one types and without a connection. The server has no words to read, and no model (T68).
- **What a shop has now** (`products`): the packs it registered, new, that have a price that counts now or that it says it has: in its list, by its last price, or by the units it counts. None that ran out by its own count. « Indisponible » said among its prices holds for its day, as a price does, then until the shop gives a price or confirms the product in its list, so an older « disponible » doesn't bring it back, nor do its own words saved alone, nor units received while the list already says « disponible ». One Studio's check didn't find at the counter waits for the shop's next price (T73). Only those Le Prix du Jour compares, so that each line opens a page where there's a price to read or to ask for: a shop's first price opens one (ADR-090), or Studio does. Those with a price first, then by title. The first hundred, with how many there are. Never how many pieces (T10), and nothing of used goods, each of which is its own object (FQ163).
- **A price is the same everywhere:** the one Le Prix du Jour compares, by its rule alone (`./authz/prices.ts`), with the same id, so the app opens the same product page. Past its 24 hours the product stays, without a price: never an old one (T2).
- **A shop closed to buyers** lists no product and no price. Its page still opens and says it (FQ42); a plan of its there says that it takes nobody new, as today (A14).

## The rules of the news (slice 2)

- **Nobody writes one, not even the server.** The page is worked out as it's read, from what's already kept: every change of a price with its time (`app.retail_quote_version`), the shop's list, its stock's movements, its plans. The shop's list alone kept only what it says now: the migration adds when it first said a product was there, since when it's out, and when it came back.
- **A price drop** is a changed amount under the one just before it, and under the lowest amount at which, or under which, that shop's price of that pack counted for six hours in the thirty days before: that's the one it's lowered from. A price counts from its confirmation to the next one, to a check that takes it down, or for its twenty-four hours, whatever the list or the units said then; and the hours add up from the lowest amount: a price asked three hours each evening is one the shop asks. It must also have counted six hours at that amount or above: one asked for an hour is never what another is lowered from. So confirming again says nothing, nor does a price raised to be cut, and an amount typed wrong for a while is never what another is lowered from. When a check of Studio's found another amount than that one at the counter, nothing is said. A price typed far too low for a minute hides the real drop that follows: the safe side. A drop is listed only while its price counts and hasn't changed since.
- **A new product** is one the branch has for the first time, dated from the first word that says so: « disponible » in its list, its first price, or its first units. One only listed, « à confirmer », isn't news yet, whenever it was listed. One a shop took off and listed again keeps its first day, and so does one it had under a product Studio merged into this one since. One its list said out before it was ever there isn't new for having a price; once the shop has it, it's dated from that price, which came first. One that ran out since stays, said so. A shop that lists its two hundred products the day it joins makes three lines.
- **Back in stock** is one the shop was without for six hours or more, by its list, by « Indisponible » among its prices, or by its units, and has now by all three together, as its page says. A first « disponible » is no return. When two of them say so at different times, the last one is its time: a product back in the list on Monday, with its price said on Tuesday after « Indisponible », is Tuesday's news.
- **One line for a product,** its latest news: one that came back at a lower price is a price lowered.
- **A new plan** is one published, with its state as it is now, ended or cancelled included.
- **Few:** fourteen days, and at most three of a kind for one shop on one day, the last with how many more. Twenty prices lowered at once are three lines.
- **Private both ways:** the news names no buyer; a shop never learns who follows it. It's made from the shops followed as it's read: following shows what a shop did lately, no longer following takes all of it off at once.
- **Asked again on each read:** nothing of a shop that takes no buyers now, of a product it took out, or of a price that ended.
- **More than half off** isn't shown until Studio says so: most often a zero forgotten (slice 5).

## The rules of the audience (slice 3)

- A visit adds one to the branch's day: the page's, or a product's opened from it. Nothing else is kept: no account, address, phone or cookie, and not which product. Whoever works for the merchant, at any of its branches, isn't counted when signed in; a session that lapsed is told so, and the app renews it and sends the visit again.
- Reading a page counts nothing: only the call the app or the page makes once it's shown, so the robots that open links for WhatsApp's pictures don't count.
- « Mon audience » says how many follow the branch, how many of those started this month, the month's visits and products opened. It changes no order anywhere (T73).

## The rules of the presentation (slice 4)

- **What a shop says of itself is what it says of a product** (ADR-092, `docs/plans/stage-6-shop-details.md`): a note of 300 characters, a recording of 30 seconds, or both, recorded and checked by the same calls, reported by the same button, judged by Studio in the same place. A row of `app.product_details` is now a product's or a branch's.
- **It's written with the shop's page** (`updateBranch`), whole at each save, with the branch's version: a page read before is refused, whoever changed it since, Studio included. The owner and the managers there write it; the rest of its staff read it. It doesn't bring the address back to Studio, who judges where the shop is.
- **No phone number in the note** (T13): the founder chose « No number for now », and this is where one would come back. The rule is the shop's name's, but for what a few lines hold and a name doesn't: the sizes of a list, hours, amounts (`givesPhoneNumber`, which the app asks too, to say why). No link or address either, as for a product. A number said aloud is what the report is for.
- **Buyers read and hear it on the shop's page alone:** while guests can open it and the shop takes buyers: neither while it's suspended, as its photos (FQ89), nor while its zone or its city is closed (FQ166; `docs/plans/stage-6-small-server.md`). The list of shops, a price, an offer and a plan never carry it. The recording is asked for when someone presses it, never with the page, by an address of ten minutes (T14). Someone who heard it just before a suspension, or a change of the shop's, can still report it for a day.
- **A recording is said of one thing:** a product's can't become the shop's, nor the other way round.
- **Hidden by Studio,** it's gone from the page and from its address at once, with any other the shop had with the same words or the same recording. Its products' words stay, even the same ones: each was reported or it wasn't. The shop reads that it was taken off, and may say something else.

## The rules of the price drops Studio looks at (slice 5)

- **Which:** a price drop as the news works it out, cut by more than half. By half or less, it's told at once. Worked out as it's read, by the same query as the news (`services/api/src/price-drops.ts`), so Studio reads the « before » a follower would.
- **Studio decides one thing: show it.** An administrator who sees it isn't a mistake shows it to the shop's followers; support reads the list (as FQ121). Not showing it is doing nothing: there's no « refuse », and nobody has to come back to it. The price stands in Le Prix du Jour either way: it's the shop's.
- **It's that amount that's shown,** by its version: confirmed again unchanged, it stays shown, and it's one line in Studio before that. Its next amount is judged by itself: held if it's cut by more than half from a price that counted six hours, this one included, and told at once if not (FQ163).
- **It leaves the list by itself:** shown; its price ended, changed or was taken down by a check; the shop out of it; its prices no longer reaching buyers, a suspension included; or fourteen days after it was lowered.
- **The followers read it as any other,** dated from when the shop lowered it, while its price counts. A drop shown late takes its place in the past, not at the top.
- **Kept:** that an administrator showed that amount, who and when (`app.price_drop_shown`), for good, with its line in Studio's trail. The shop isn't told, and Studio isn't told who follows it, nor how many.

## Tests first

- `packages/contracts/src/contract.test.ts`: every new answer's fields, whole; no buyer in what a shop reads, no count of followers in what a buyer reads.
- `tests/src/requests/boutiques.test.ts` (new): the list's zones, order, pages and categories, a shop closed, suspended or not published; the page's products (priced, without a price, run out, « Indisponible » among its prices, not found by a check, used, taken out, merged, past a hundred); a price's last second and the next; following, a shop closed after, the filter by `type`.
- The privacy matrix and world for every operation and role; the scanner's lists for each new field.
- The news and the audience, in their slices: what makes one and what doesn't, twice at once, the thirty days, the six hours, the last second of a price, a plan that ends, a shop suspended; the totals, the staff not counted, nobody kept.

- `tests/src/studio/price-drops.test.ts` and `tests/src/db/price-drops.test.ts` (new): half and more than half; shown once, replayed, at another amount; confirmed again before and after; out, corrected, ended; the list's order and pages; who reads, who shows, who counts.
- `tests/src/pro/shop-presentation.test.ts` (new): the note, the recording or both; the same, not sent, emptied, with another change of the shop; a number, a link, nothing to read; a recording not ready, another branch's, another person's, a product's; two pages at once; who reads and hears it, before the page is published, suspended, after a change; the reports, kept, hidden with what says the same, and while a save is under way.

## Not in it

- A second way to keep a shop, a public number of followers, likes, comments or posts.
- A shop's phone number, in the app or on the web, and the specification's « Contact »: asked « Show a shop's phone number on its public page? », the founder chose « No number for now » (31 December 2026, 05:36 UTC). Buyers see the address and the hours (T13).
- A shop's logo as a field of its own: its first photo is its image (FQ163).
- « Produits consultés » by product: a total only.
- A push, and its choices (« Notifications de mes boutiques »): with the store's app (T61).
