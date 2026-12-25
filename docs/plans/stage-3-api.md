# Stage 3, api lane: Le Prix du Jour, alerts, favourites and savings

Written on 24 December 2026 by the api thread, once the founder chose « Start Stage 3 now » (the project chat's card, 01:20 UTC). The scope is `docs/MILESTONES.md`, Stage 3, "api". Its sources: spec §6, §14, §20, §26, §28, §31, §35; ux §08, §15, §16, §19; cat §9; ai §3, §8; T1 to T4, T6 to T9, T11, T17 to T20, T22 to T24, T28, T45, T46, T54, T59, T64 to T67, T72; ADR-042, ADR-045, ADR-053, ADR-071 and ADR-072 (new). The index, `docs/plans/stage-3.md`, holds what crosses lanes.

**Plan only.** Nothing here is built before this plan merges, and nothing is built on ADR-071 or ADR-072 before the founder answers them.

**The exit it works toward:** "Debby sees a fresh price expire, gets a private answer and can distinguish it from a public quote."

## 1. Where it starts

- **What `main` has of it:** the switch `daily_prices` by locality, zone, merchant and branch (migration 0013); the activity `confirm_daily_prices` a verification permits (0006, 0008); the capability `confirm_prices` for an owner, a manager and a sales clerk (`services/api/src/authz/capabilities.ts`); the 24-hour window as a pure function (`packages/domain/src/time/windows.ts` `quoteIsCurrent`, `quoteExpiresAt`); a variant's comparison identity (`app.variant.equivalence_key`).
- **What it builds on:** Mes produits' registrations with their condition and availability (0018), the eligibility predicate, which 0019 left ready for a second feature ("Demander le prix … give it their switch and activity"), the stock ledger and its lapsed holds (`stock-ledger.ts`, `reservation-holds.ts`), reservations and the counter (0027 to 0029), the public storefront (`storefront.ts`), Espace Pro's counts (`dashboard.ts`), Stage 2A's AI module.
- **What it must loosen:** a reservation requires a request and an offer (0027), and so do the commands and the receipt around it (section 9), so a price can't be reserved yet; A01 waits for it since Stage 2.

## 2. The rules, and where each is kept

- **A price counts in one place.** Whether a price counts now is one SQL rule, `app.prices_counted`, asked only through a new module of the authorization code, `services/api/src/authz/prices.ts`, as `app.eligible` is asked through `eligibility.ts` (T6). The comparison, B10's list, Accueil, the storefront, alerts, an inquiry's published answers, a reservation's recheck, a saving's reference and Studio's checks all ask it. A price counts when all of these hold, at the server's time (T1):
    - `confirmed_at ≤ now < confirmed_at + 24 h` (T2), whatever any job has done;
    - the shop said it's in stock, and Studio hasn't withdrawn it;
    - its pack is followed in Le Prix du Jour, published, neither archived nor merged, and its latest version still allows new;
    - the branch holds an active registration of it, new, not marked unavailable;
    - the merchant's verification permits `confirm_daily_prices`, the branch isn't suspended, `daily_prices` is on there, its zone and locality are open;
    - its stock line, if the branch counts it, has a free unit, lapsed reservations given back first; a line never counted says nothing, so the shop's word stands;
    - in a public read, the branch's page is published: one added since Studio's decision isn't yet (FQ88).
- **One exact pack** (T64; CAT-07). A price belongs to one branch and one published variant, new (FQ108's default). Another pack, grade or brand is another entry, never a row beside it.
- **A private answer has its own table, projection and words** (T11; A07). No code path copies an answer into a price: publishing is the shop's own confirmation, a second command.
- **Only a shop that sells it hears of it** (T65). An inquiry is a demand like a request: the predicate takes the feature as a parameter, `daily_prices` as its switch and `confirm_daily_prices` as its activity, never a second function. At the shop, reading and answering take `confirm_prices`.
- **One price, one identity** (FQ51). A price carries the same id and version in the comparison, B10's list, Accueil, the storefront, an alert's hit and a reservation.
- **Le Prix du Jour alone** (T66; FQ51). No read of this stage names a request, an offer or a plan, and no Stage 2 read names a price, but for the storefront, a branch's own page, and Mes économies, which belongs to Moi (FQ109).
- **Nothing private in a public read** (T9). An inquiry's author, zones and count of askers elsewhere, an alert's target and a private answer are in no public, competitor's or Studio list projection. The leak scanner gets a planted value for each.

## 3. The slices, in order

One branch and one pull request each, from `main`, through `CLAUDE.md`'s loop, with the privacy review of `docs/GITHUB.md` on every slice that adds a read, and the stock review on slice 6. Each slice writes its own short plan first.

| # | Branch | What | Migration | Done when |
|---|---|---|---|---|
| 1 | `api/st3-plan` | This plan, the index, ADR-071, ADR-072 | | The founder's approval |
| 2a | `api/st3-contract-prices` | The contract, part 1: followed packs, the shop's prices, the comparison, the storefront's prices (section 4) | | The mock answers it; the app and web lanes told |
| 2b | `api/st3-contract-inquiries` | The contract, part 2: inquiries, a reservation's source, alerts, favourites, savings, Studio's checks (section 4) | | The same |
| 3 | `api/st3-followed-packs` | Studio follows a pack, or stops (section 5) | 0049 | A pack followed on `dev` from S02 |
| 4a | `api/st3-confirm-prices` | The shop's price list and its confirmation (section 6) | 0050 | M08 on `dev`; A06's first half; each row's outcome |
| 4b | `api/st3-compare` | The comparison, B10's list and Accueil's prices, the storefront's prices (section 7) | | A06, CAT-07; B10, B11 and W03 on `dev` |
| 5 | `api/st3-inquiries` | Demander le prix, the shop's list and its private answer (section 8) | 0051 | A07; B12 and M09 on `dev` |
| 6 | `api/st3-reserve-price` | Reserving at a day's price or a private answer (section 9) | 0052 | A01; the last unit's race; B22 and M12 on `dev` |
| 7 | `api/st3-alerts` | Alerts and their hits (section 10) | 0053 | A12; B25 on `dev` |
| 8 | `api/st3-favourites` | Favourites (section 10) | 0054 | A12; B26 on `dev` |
| 9 | `api/st3-savings` | Savings, with their evidence kept at the reservation (section 11) | 0055 | A13; B27 on `dev` |
| 10 | `api/st3-price-checks` | Studio's checks of sampled prices (section 12) | 0056 | S05 on `dev` |
| 11 | `api/st3-price-guidance` | Words and voice in B10 (section 13), contract first, in two or three parts | 0057 | ai §8.1 on the test adapter; the evaluation's new cases |

Slices 3 to 6 follow the app lane's order, so each screen moves to `dev` soon after it's built on the mock. 7 to 10 can change places if a lane needs one sooner. 11 comes last, and Gate B's checks on prices don't wait for it.

**`searchVariants` is retired** in the first slice that touches the contract once nothing calls it, as Studio's two unused lists were (`docs/plans/stage-2-retire-studio-reads.md`). The app stopped with PR #322 and Studio's merge page (S02) with the web lane's PR #339, so it goes in `api/st3-studio-search` (`docs/plans/stage-3-studio-search.md`).

## 4. The contract (2a, 2b)

Names are the contract's, to be settled in the slices. Every time-sensitive answer carries `server_time`.

- **Part 1:**
    - `listDailyProducts` (public, `zone_id` once or more, `q`, `category_id`): the followed packs, each with its card, and in the zones given the lowest current amount, when that one was confirmed and until when it counts, and the number of shops with a current price. Those with a price first, then by title and id. Accueil reads its first rows. A pack without a price is listed without one, never with an old one.
    - `compareDailyPrices` (public, one variant and the zones): the pack with its version and photo, the lowest and highest amounts, the number of shops, and each row: its price's id and version, the branch with its zone and public page, the amount, `confirmed_at`, `expires_at`, and whether it can be reserved now (never before slice 6). By amount, then the latest confirmation, then id (spec §6). A merged pack names the one it became; one that isn't followed says so.
    - `listBranchPrices` (the branch, `confirm_prices`): each registration of a followed pack, its last amount and availability, `confirmed_at`, `expires_at`, whether it counts now and if not why (24 hours passed, unavailable, no unit counted, withdrawn with Studio's reason), and the price's version, 0 if never priced.
    - `confirmBranchPrices` (the branch, `confirm_prices`): 1 to 50 rows of variant, amount, availability and expected version under one `Idempotency-Key`, answered row by row: confirmed, or refused with its reason (a version that moved, not followed, no longer registered). One refused row stops no other.
    - `PublicStorefront` gains the branch's current prices, the latest confirmed first; a catalog entry says whether it's followed; `BranchDashboard` gains, with `confirm_prices`, the prices to confirm.
    - Studio: `previewDailyPack`, `followDailyPack`, `stopDailyPack`, the followed state and counts on `listStudioCatalog` (with a filter) and `getStudioCatalogEntry`, and what an entry lacks to be followed, by attribute.
- **Part 2:**
    - `countPriceInquiryShops` (signed in, limited as `countCatalogRegistrations` is, 60 in 10 minutes): how many shops would be asked for a pack in these zones. It's apart from the public comparison, so nobody can poll which products shops registered; a guest reads it once signed in, which asking needs anyway (FQ116).
    - `createPriceInquiry`, `getPriceInquiry`, `listMyPriceInquiries`; `listBranchPriceInquiries` (one row per pack, its askers oldest first, by reference), `answerPriceInquiry`, `withdrawPriceAnswer`; the dashboard's count of packs asked for without an answer.
    - `ReservationCreate.source` becomes a union: `offer`, `daily_price` or `price_answer`, each with its id and version; `Reservation` and its summary carry the source, and the request and the offer only for `offer`; a receipt's warranty becomes optional, absent when the shop stated none, as for a price.
    - Alerts, favourites and savings: `createPriceAlert`, `updatePriceAlert`, `deletePriceAlert`, `listMyPriceAlerts`; `saveFavourite`, `removeFavourite`, `listMyFavourites`; `getMySavings`.
    - Studio's checks: `listStudioPriceChecks` (the day's, and those done, with the two counts), `getStudioPriceCheck`, `recordStudioPriceCheck`.
- **Two refusals of their own,** as the app and web lanes asked: `NOT_FOLLOWED` (a pack Le Prix du Jour doesn't follow, or no longer), and `PRICE_STALE` (the price moved, reached 24 hours or was withdrawn since the buyer read it: one code, no reason). Other refusals are the existing ones.
- **Limits** answer 429 before the command, with `retry_after_seconds`, as the app lane was promised.

## 5. Slice 3: the packs followed

Studio's administrators choose the packs Le Prix du Jour compares (cat §9.3), from S02.

- **Which variant can be followed:** published, not archived or merged, allowed new, stating every attribute its category's schema requires, and either a brand with its model or its net content, or generic with its net content. If something is missing, the preview names it: a more exact entry is needed, never a guess.
- `app.daily_pack` holds the packs followed now, `app.daily_pack_change` every start and stop with who, when and why. Following isn't a new version of the entry: it changes nothing of what the product is.
- **Stopping writes to nothing else.** Current prices leave, open inquiries close and alerts stop watching because each read asks the predicate. The preview counts them and names no buyer: registrations from this slice, then prices, inquiries and alerts, each count added by the slice that builds it (4a, 5, 7), here and in the merge's and the archive's previews. Reservations keep their terms (T72). Following the pack again within the day brings back what hasn't passed its time, since nothing was erased.
- **A new version** of the entry changes none of what identifies it (T64), so the pack stays followed.
- **A merge** (S02): the duplicate stops being followed and its prices stop counting; the shop, whose registration moved, confirms on the pack kept, if that one is followed. Alerts, favourites and inquiries read as the pack it became. The merge's preview says so. A buyer with an alert on each of the two packs keeps both; their favourites show the pack once.
- **An archive** ends the same way; its preview counts the same things.

## 6. Slice 4a: the shop's prices

- `app.retail_quote`: one row per branch and variant, with its version, its present amount, availability, `confirmed_at`, and the catalog version it was confirmed on (T72). `app.retail_quote_version`: every confirmation, unavailability and withdrawal, append-only, with who and which request (spec §26, `quote_history`).
- **A confirmation** takes, per ADR-071: the variants and the followed packs `FOR SHARE`, the registrations `FOR NO KEY UPDATE` (a first price has no row of its own to wait on), the prices `FOR UPDATE`, several in code-point order; the clock after them (T1). Each row confirmed gets a new version and the same `confirmed_at`, unchanged amounts included. Nothing else ever sets it: no job, no midnight, no edit of the catalog (T2).
- **The version its amount last changed at** is kept beside it, so that a price confirmed again unchanged isn't news to an alert (section 10).
- **Unavailable** takes the price out at once and keeps the row and its amount for the next day. It says nothing in Mes produits, whose own availability answers requests; the two are named apart.
- A role without `confirm_prices`, a branch of another merchant or a suspended one answers as Stage 2's commands do (T7, T20).
- `price.confirmed` goes to the outbox, with ids alone.
- **Tests first:** 08:59:59 and 09:00 on a fake clock (A06); two people confirming the same row at once (one wins, the other reads what it is now); a row refused beside one confirmed; the same key again, and with another body (409); a cashier, another branch's clerk, a revoked grant.

## 7. Slice 4b: the comparison

- Three public reads, for a guest as for a buyer, with the zones given (T17, T19): they save nothing and change no Mes zones.
- The range and the count are computed from the rows returned, in the same statement, so they can't disagree.
- "Le prix le plus bas confirmé" is of the shops shown, never of the city (cat §9.1): the contract's words say it too.
- **Tests first:** a price leaving at its instant, with the range and count following it (UX03); two shops with the same 5 L oil and a different brand beside them (CAT-07); equal amounts ordered by recency, then id; a private answer planted beside public prices, in none of the reads; a price of a closed zone, a suspended branch, an archived pack; the scanner on each read as a guest, a competitor and a buyer.
- **Speed:** p95 under `docs/TECH-DESIGN.md` section 12's 600 ms with 200 packs, 300 branches and 5 000 current prices, measured on Postgres in the slice.

## 8. Slice 5: Demander le prix

- **An inquiry** names a followed pack and the buyer's zones, for 24 hours (FQ25). The account's row serializes one buyer's asks: asked again while open, the same inquiry answers, and zones added are added to it, the window unchanged (T17's way with a request).
- It's refused while a current price counts in those zones (ai §8.2), and when no shop could answer, so the app never says "sent" to nobody. `countPriceInquiryShops` comes with this slice, from the same predicate.
- **The shop's side:** one row per pack, however many asked (A07), its askers oldest first, each by a reference; no name, no phone, no zones and no count of other shops asked. A shop that pauses the product, or whose zone no longer matches, stops seeing it at once (T65).
- **A private answer** is an amount for one unit, for one asker, for 24 hours by the server's clock (FQ110's default), with a version; the shop may answer again or withdraw it. Only that buyer reads it, labelled with the shop and the time, and with whether it can be reserved now, on section 9's rule. Several come cheapest first, then the latest, then by id, as in the comparison.
- **Publishing** is `confirmBranchPrices`. Open inquiries the price concerns then read that public price as such, never as a private answer.
- **Telling shops** (spec §6): `price_inquiry.opened` records, once per pack, branch and open window, the branches to tell. Nothing is pushed before Stage 5; the counts and lists show it.
- **Tests first:** A07 to the letter; Ben and a second shop reading Debby's answer by its id (both `NOT_FOUND`); a double tap; an inquiry answered at its last instant and after it.

## 9. Slice 6: reserving at a price (ADR-072)

- The source is an offer as today, a day's price or a private answer, each at the version reviewed. The recheck runs under the locks: the price still counts; or the answer still holds, is this buyer's, and the predicate still admits its branch for that pack (a branch suspended since, a product paused, a zone closed or a pack no longer followed makes nothing new: FQ46); the amount, the branch and free units; else `PRICE_STALE` or `STOCK_CONFLICT`, and the buyer reviews again (T27).
- **What can be reserved:** a pack whose stock the branch counts, with free units (spec §14; FQ111's default). Otherwise the row says it can't, and the app shows « Voir la boutique ».
- **How much:** 5 units at most, one reservation held per buyer, branch and pack at these prices (FQ115's default), and five in all, across every shop (FQ117's default, `RESERVATION_LIMIT`): the shop never agreed to a quantity, as it does in an offer, and nobody answers first.
- **Where:** a branch outside the buyer's zones needs that branch's zone accepted in the command (T18).
- Then the same reservation: the ledger's movement, the deadline (FQ47), the purchase, the pickup code, the counter, the receipt, the review. A request is touched only when the source is an offer.
- **What leans on a request and an offer today, each to handle:**
    - `app.reservation`'s three required columns, `app.keep_reservation` (0027) and the commit's check `app.check_reservation_whole` (0029, then 0032 and 0035), which refuses a reservation without its request;
    - `receiptOf` (`purchases.ts`), which reads the warranty in the offer's version;
    - the cancellation (`reservations.ts`), the handover (`purchases.ts`), a case's opening (`support-cases.ts`) and its resolution (`studio-support.ts`), which lock the request first; `reservation-holds.ts`'s event, which names it.
- **The migration** is an expansion (T59): the source's columns with `offer` as their default, so the code still running while it deploys keeps inserting; the three columns relaxed; a check that each source has exactly its own fields; no row changes. Once a reservation exists at a price, the API can't go back to a version before this slice: said in its PR, and `daily_prices` stays the way to stop.
- **Tests first:** A01 with an account made in between; the last unit between two buyers, one at a price and one with an offer; a price at its 24th hour between the preview and the reservation; another buyer reserving at Debby's answer; every Stage 2 path of a reservation, run again for the two new sources (cancel, lapse, handover, a case's hold, a stock exception).

## 10. Slices 7 and 8: alerts and favourites

- **An alert** (FQ112, FQ113 on their defaults): one followed pack, a target for one unit, the zones, 30 days, at most 10 kept; paused, changed, renewed, deleted. Creating one asks nothing of a shop and holds nothing (A12).
- **A hit** is one alert and one shop's amount, recorded once (T46; spec §31, "meaningful version"): the same amount confirmed again the next day is the same hit; another amount at or under the target is a new one. It's made at the alert's creation or change for prices already there, and by the worker on `price.confirmed`. One alert per buyer and pack. A read shows a hit only while its price counts. Stage 5's notifications will send from these rows; nothing is sent before.
- A target is the buyer's alone, as a budget is (T8): no shop, Studio page, log or event carries it.
- The hits of a Plan d'offre's tier wait for Stage 6 (`docs/MILESTONES.md`).
- **A favourite** is a pack or a shop, once per buyer. The list says what each is now: its current price in Mes zones, none, no longer followed, a shop closed for now. Saving twice or removing twice changes nothing more.

## 11. Slice 9: savings

- **The evidence is kept when the buyer reserves,** since a price is gone a day later: for a new item whose pack is followed, the lowest price that counted then at another merchant's shop, with its version, branch and time (FQ109's default). The zones are the request's for an offer, and Mes zones at that moment, with the branch's own, for a price or an answer. From any source, an offer included.
- **The record is made at the handover** (T25): the reference and what was paid with its fees, for the units collected, and the version of the calculation (spec §20). A reference no higher than what was paid makes no saving, and nothing negative is shown.
- A purchase without a reference is listed with what was paid, and stays out of the total (spec §20). A budget is never the reference (T45).
- **A13's other half waits:** nothing in this stage undoes a purchase once collected (a case holds or cancels before the handover, 0032). The correction, once, comes with Stage 6 (`docs/plans/stage-4-api.md` section 8; this plan put it in Stage 4), and A13 completes there; `docs/MILESTONES.md` lists it here.
- **Tests first:** A13's first half (a saving counted once, whatever is repeated); spec §20's worked figures (15 000 F, 10 000 F and a fee of 200 F make 4 800 F).

## 12. Slice 10: Studio's checks

- **The draw** (FQ118's default): each day the worker draws up to five current prices per open locality, one per shop at most. Everyone who opens the page reads the same list, and nobody picks a shop. A price nobody went to see by its 24 hours leaves the list and isn't counted (one its shop has confirmed again since at the same amount stays for a day after the draw: `docs/plans/stage-3-price-checks.md` section 1), so a check is never late and has no queue in Studio's overview.
- **Three results:** honoured; a different amount asked; unavailable. A shop found closed gets none.
- **A result is always kept, on the price that was drawn,** even if the shop has changed it since or its 24 hours have ended, or a price corrected after the visit would leave the figure. With one of the last two, the price is withdrawn in the same command if the one drawn is still the current one, and the answer says whether it was. The shop reads the result's code as the reason, never the operator's note, and may confirm again at once. No sanction follows by itself, and reservations keep their price (T72).
- **Who** (FQ121's default): an administrator records; support reads.
- Counts for 30 days: honoured among those checked, unavailable apart (spec §35).

## 13. Slice 11: words and voice

- One mode the server binds to its own routes (ai §3; T66, T67): `daily_price_search`, which proposes followed packs only and asks what tells two apart (brand, grade, weight), one question at a time.
- **The shop's mode, `merchant_daily_price`, is left out of this stage.** ai §8.3 says the AI can read a shop's words or voice there, and that structured selection and arithmetic need none: a shop's price list holds only its own followed packs, filtered as it types, and a price is a number. The app lane's plan puts it to the founder; if they want it, it comes as a slice after this one, under `ai_merchant_guidance`.
- It has a switch of its own, `ai_price_guidance`. The budget and limits are Stage 2A's. The voice consent is the account's one.
- No price, shop or estimate ever comes from the model, and none is given to it.
- Like the rest, it answers on the test adapter until the founder says yes to real words (FQ22, FQ93). The evaluation gains ai §18.1's 75 cases of exact packs.

## 14. Tests, privacy and evidence

- **The privacy matrix** gains every route, with a price fresh, exactly 24 hours old, unavailable, withdrawn and not followed; an inquiry open and ended; an answer to this buyer and to another. **The leak scanner's planted values:** a private answer's amount, an alert's target, an inquirer's reference and zones, a check's note.
- **The races,** on real connections: two confirmations of a row; a withdrawal against a reservation; the last unit across the two kinds of source; a stop against a confirmation; two asks at once.
- **Gate B's api part:** A01, A06, A07, A12, A13's first half, CAT-07 and UX03 on `dev`, with the dev clock for the 24 hours.

## 15. Risks

- **R1. Prices need shops every day,** on `dev` too. `ops seed` confirms the sample shops' prices again each time it runs, so a try never starts from an empty comparison.
- **R2. A reservation without a request** touches the counter, cases and stock (section 9's list). Slice 6 runs every existing path for the three sources, and gets the stock review.
- **R3. A public comparison can be copied** by anyone, a competitor included, and asked for in a loop. A public price is public; but about 40 to 50 lists over many zones a second would keep the API's six database connections busy (`docs/plans/stage-3-compare.md` section 4), so a limit by address on public reads is due before the pilot.
- **R4. Studio follows a vague pack,** and two products share a comparison. The rule in section 5 refuses what isn't exact.

## 16. Questions

The app lane's plan (`docs/plans/stage-3-app.md`, its own pull request) puts this stage's questions to the founder for all lanes, and the web lane's those on Studio's checks. This plan builds each on its default and waits for none:

| | Default this plan builds |
|---|---|
| FQ108 | New goods only |
| FQ109 | A saving is measured against the lowest price current at another merchant's shop when the buyer reserved, whichever feature the purchase came from |
| FQ110 | A private answer holds 24 hours |
| FQ111 | A price can be reserved when the branch counts that pack and has a free unit |
| FQ112, FQ113 | An alert watches one exact pack for the price of one unit; 30 days, 10 at most |
| FQ115 | 5 units at most, and one reservation held per buyer, branch and pack, at a price or a private answer |
| FQ116 | Reading prices needs no account; asking, reserving, an alert and a favourite do |

FQ114, where a shop finds the prices it's asked for, changes nothing here. Studio's checks follow the web lane's: how many a day (FQ118), who goes (FQ119), who records (FQ121); and what a price not honoured costs (FQ120), which the app lane's plan asks: here, the withdrawal alone.
