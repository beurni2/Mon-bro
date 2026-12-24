# Stage 3, the contract: api slices 2a, 2b and 2c

Written on 24 December 2026 by the api thread, once the founder approved the api lane's plan (PR #326, 02:46 UTC). It declares Le Prix du Jour's operations in `packages/contracts`, with their examples, so the app and web lanes build on the mock while the api lane builds the routes (`docs/plans/stage-3-api.md` sections 3 and 4). Its sources: spec §6, §14, §28; ux §08; cat §9; T1, T2, T4, T8, T9, T11, T19, T20, T54, T64, T66, T72.

Nothing here serves a request: each new operation is in `services/api/src/routes.ts` `PLANNED`, with the slice that builds it, and answers as a path the API doesn't serve until then.

## 1. Part 1, `api/st3-contract-prices`

Seven operations:

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `listDailyProducts` | `GET /v1/daily-prices?zone_id=…` | anyone | `api/st3-compare` |
| `compareDailyPrices` | `GET /v1/daily-prices/{variant_id}?zone_id=…` | anyone | `api/st3-compare` |
| `listBranchPrices`, `confirmBranchPrices` | `GET`, `POST /v1/branches/{branch_id}/prices` | staff with `confirm_prices` | `api/st3-confirm-prices` |
| `followDailyPack` | `POST /v1/studio/catalog-entries/{entry_id}/daily-follows`, with `If-Match` | Studio's admin | `api/st3-followed-packs` |
| `previewDailyPackStop`, `stopDailyPack` | `POST /v1/studio/daily-pack-stop-previews`, `/v1/studio/daily-pack-stops` | Studio's admin | `api/st3-followed-packs` |

- **One price, one shape** (`DailyPrice`): its id and version, the shop, the amount, `confirmed_at`, `expires_at`, and whether one can be reserved. The comparison's rows, B10's lowest price and Accueil's are the same object, and the shop's page shows the same price with the same id (FQ51). A price's version moves with whatever is said of it: a confirmation, an unavailability, a withdrawal. So every amount names its shop and its time (T4).
- **The shop behind a public price** is its page's public id, its name and its zone (`DailyPriceShop`): not the branch's own id nor its merchant's (T9, T16).
- **The zones are the caller's,** sent with each read, once each (`zone_id=a&zone_id=b`, 1 to 100: a buyer's Mes zones hold 50, and a search adds others): a guest compares without an account, and a search's extra zones change no Mes zones (T17, T19).
- **An old price reaches no buyer:** a pack with no current price is listed without one. `range` is absent then, never zero.
- **The comparison answers for a pack it can't compare:** `followed` false and no price, with `merged_into` when Studio merged it, so an old link explains itself. One never published answers NOT_FOUND.
- **How many shops could be asked** isn't here: that read is signed in and limited, in part 2.
- **The shop's list** (`BranchPrice`) keeps the last the shop said, in stock or not (`availability`), with its amount and times once they've expired, for the shop alone. A line that doesn't count says why in one code, the first that applies: what has to change in Mes produits first, then what a new confirmation settles, then the stock (the app lane's ask). When Mon Bro withdrew a price, the line keeps saying why (`withdrawal`) past the 24 hours, until the shop says something new of it: otherwise a shop that opens its list the next day would never learn it.
- **When none of the branch's prices can reach buyers,** the list says so once (`hidden_reason`), and confirming answers STATE_CONFLICT with nothing written, as an offer does at a branch that's no longer eligible.
- **A confirmation** is the lines chosen, each in stock at an amount or unavailable, each at the version read (0 for a first price, which can only be an amount: a line never priced has nothing to take down). A refused row carries the line as it is now. Nothing the phone says is a time (T1). A confirmed line may still not reach buyers, when Mes produits says the product is out of stock or no unit is free: its answer says so.
- **Studio:** `StudioCatalogEntry.daily_pack` says whether a variant is followed and what it lacks to be, by attribute (`DailyPackGap`); `listStudioCatalog` filters on it (the web lane's asks). `DailyPackUse` counts what rests on a followed pack, in the stop's preview, the archive's and the merge's; a count is absent until the slice that builds what it counts. Prices, requests and alerts change all day, so applying a preview compares the registrations alone; otherwise a followed pack could never be stopped, archived or merged.
- **Following a pack moves its entry's version,** and stopping too, as any change to its record does, so a page read before a colleague's change can't undo it. What the entry states, and its published version, don't change.

**Changed, all optional,** so no other lane's typed fixture breaks: `PublicStorefrontView.prices` and `price_count`; `BranchDashboard.prices_to_confirm` (the lines last confirmed in stock whose 24 hours have passed or that Mon Bro withdrew; absent when none of the branch's prices can reach buyers); `StudioCatalogEntry.daily_pack`; `daily_pack` in the archive's and the merge's previews.

**Differences from the plan's section 4:** its `previewDailyPack` is `previewDailyPackStop`, because following needs no preview: the entry already says what it lacks. A public catalog entry doesn't say whether it's followed: no page asks for it.

`searchVariants` stays until Studio's merge page no longer calls it (the web lane's `web/st3-followed-packs`).

## 2. Part 2, `api/st3-contract-inquiries`

Eighteen operations:

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `countPriceInquiryShops` | `POST /v1/price-inquiry-counts` | a signed-in buyer, limited | `api/st3-inquiries` |
| `createPriceInquiry`, `getPriceInquiry`, `listMyPriceInquiries` | `POST /v1/price-inquiries`, `GET /v1/price-inquiries/{inquiry_id}`, `GET /v1/me/price-inquiries` | the buyer who asks | `api/st3-inquiries` |
| `listBranchPriceInquiries`, `answerPriceInquiry`, `withdrawPriceAnswer` | `GET /v1/branches/{branch_id}/price-inquiries`, `POST …/{inquiry_id}/answers`, `POST …/price-answers/{answer_id}/withdrawal` | staff with `confirm_prices` | `api/st3-inquiries` |
| `listMyPriceAlerts`, `createPriceAlert`, `updatePriceAlert`, `deletePriceAlert` | `/v1/me/price-alerts` | the buyer | `api/st3-alerts` |
| `listMyFavourites`, `saveFavourite`, `removeFavourite` | `/v1/me/favourites` | the buyer | `api/st3-favourites` |
| `getMySavings` | `GET /v1/me/savings` | the buyer | `api/st3-savings` |
| `listStudioPriceChecks`, `getStudioPriceCheck`, `recordStudioPriceCheck` | `/v1/studio/price-checks` | Studio: support reads, an administrator records (FQ121) | `api/st3-price-checks` |

- **A private answer has its own shape** (`PriceAnswer`), in its buyer's inquiry alone; the shop's own copy (`BranchPriceAnswer`) is in the shop's list and commands alone. A test says which operations may answer each, so neither can reach a comparison or a shop's page (T11; A07). A price published since stands beside the answers as a `DailyPrice`, never among them.
- **The zones asked in are named,** as in the comparison, so what the page showed is what's asked. Asked again while it's open, the same inquiry answers, with any zone added.
- **What a shop reads of a buyer** is when they asked, by an inquiry's id that opens nothing else (T7, T8, T10).
- **The shop's row carries its own price line** (`BranchPrice`), so « Publier aussi comme prix en boutique » is `confirmBranchPrices` at the version read, a second command.
- **A count of what lasts 24 hours says when the first of what it counts ends** (`counted_until`, `answers_until`; the app lane's ask): the first price to end may not be the lowest one's, so a page left open or read offline stops saying « 3 boutiques » in time (T2). It's beside each count of shops (a pack in the list, the comparison, a price asked for, a pack kept), a shop's own count on its page, and each count of private answers. Before that time, a count is only what it was at `server_time`.
- **« Mes prix demandés » holds the last inquiry for each pack,** with its zones, `answered` to tell « Sans réponse » from an answer that no longer holds, how many answers hold, and how many shops have published a price since: a buyer nobody answered in private may still have a price to read (ux B12). Asking again hides nothing: an answer given to the request before still shows while it holds.
- **Asking and counting share one limit,** since a refusal to ask says what a count of zero does.
- **All of a buyer's alerts come in one answer,** ten at most, with the limit, so the page knows before anything is sent whether a pack already has one or the list is full.
- **`DELETE`** appears in the contract for the first time (an alert, a favourite): it answers 204, takes no key, and sent again finds nothing.
- **Studio's figure** is counts, not a percentage: 17 honoured and 3 at another amount are « 17 sur 20 », the products not there apart (spec §35). A price the shop confirmed again unchanged between the visit and its recording is still the one checked, so a result against it takes it down.
- **A command's answer carries `server_time` beside what it left** (`PriceAnswerResult`, `PriceAlertResult`, `FavouriteResult`), so a retry's answer read hours later can be judged (T1).
- **One refusal more,** `NOT_FOLLOWED`. `BranchDashboard` gains `price_inquiries`, optional.

**Left for a third part, `api/st3-contract-reserve`: a reservation's two new sources** (plan section 4; ADR-072), with `PRICE_STALE`. A reservation then has no request or offer when it's made at a price, and a receipt no warranty; the app's readers require all of them today, so making them optional would fail its typecheck. The app lane loosens its two readers first. Nothing waits for it before the app's slice 7 and the api's slice 6.

## 3. Tests first

- `packages/contracts/src/contract.test.ts`: every endpoint's rules for the seven operations (217 now); the fields of each new answer pinned at every depth, the public ones without a branch's own id; only the two reads are a guest's; the examples' range, count and order are their rows', in the comparison, B10's list and the shop's page, no price in them is past its 24 hours, and no two shops share a price's id; every line of the shop's list agrees with itself (what the shop said, whether it counts, why not, a withdrawal); a confirmation takes 1 to 50 lines, whole amounts, a version, and no time.
- **Part 2,** in the same file: 235 operations; the eighteen new answers' fields pinned; which operations may answer a private answer, its shop's copy, a target and a saving; the examples agree with themselves (an answer's 24 hours, one row per pack, an alert reached by a price that counts, spec §20's subtraction, a price honoured never taken down); the bodies refuse a time, a budget and a fraction of a franc.
- `packages/contracts/src/mock.test.ts`: the mock answers each with its default example.
- `services/api/src/app.test.ts`: each is planned, none registered.
- `apps/mobile/tests/api-shapes.test.ts` (the app lane's) passes on the new examples.
