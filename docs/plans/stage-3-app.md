# Stage 3, app lane: Le Prix du Jour, alerts, favourites and savings

Written on 24 December 2026 by the app thread, once the founder had started Stage 3 (01:20 UTC, by card in the project chat: "Start Stage 3 now"). The api lane keeps the index, `docs/plans/stage-3.md`, and its own plan, `docs/plans/stage-3-api.md`; the web lane writes `docs/plans/stage-3-web.md`.

The scope is `docs/MILESTONES.md`, Stage 3, "app": finding a pack (B10), comparing its prices (B11), asking for one (B12), alerts (B25), favourites (B26), savings (B27), and Espace Pro's price list (M08) and price answer (M09). The exit: "Debby sees a fresh price expire, gets a private answer and can distinguish it from a public quote." It ends in Gate B, with Stage 4.

**The founder's standing rule shapes every page** (23 December 2026, 01:53 UTC): the buyer's app and Espace Pro must be "very simple and easily understandable", not "overly design". Each thing is said once, in a shopper's words, with few choices on a page. Section 2 says what that removes here.

## 1. Where it starts

- **What the app has:** the catalog search with its photos and labels (B05), zones added for one search (B07), guided words and voice (Stage 2A), Mes produits and its batch commands with one key per send (M07), the shop's counted stock (M11), reservations and pickup (B22 to B24), the shop's page (B31), and an offline copy kept by whitelist (`apps/mobile/src/api/keys.ts` `PERSISTED`). Accueil names Le Prix du Jour under « Bientôt ».
- **What the server has:** the switch `daily_prices`, the activity a verification permits (`confirm_daily_prices`), the staff right `confirm_prices` (owner, manager, sales clerk) and the 24-hour window (`packages/domain/src/time/windows.ts`). No price, no route yet. A reservation takes only an offer as its source until this stage.
- **Frames:** B11 / Plusieurs prix and M08 / Confirmer mes prix (handoff 0), and the price card inside B04 / Suite and B31 / Fiche. They came before the founder's rule; handoff 6 draws the first two again.
- **The Lab's room:** 489 states of the 520 that `tools/ci/app_steps.py` allows. Stage 3 adds about 60, so slice 2 makes room.

## 2. What a person sees, kept simple

**A buyer**
1. Accueil shows « Le Prix du Jour » with two packs and their lowest price, in place of the line under « Bientôt ».
2. « Comparer » opens one list: the packs Mon Bro follows, with their lowest price in the buyer's zones. Typing or speaking shortens the list. Each brand and size is its own line, so nobody has to answer a question before comparing.
3. A pack opens its shops: name and zone, price, when it was confirmed, and one button on each, « Réserver » when the shop has counted stock, else « Voir la boutique ». One plain line above says « 3 boutiques · 14 000 à 15 000 F CFA ».
4. With no price, one button on the same page: « Demander le prix ». One sentence says how many shops will be asked, in which zones, and that they see neither name nor number (a guest reads it without the number, then signs in). No page in between.
5. A shop's private answer reads « Réponse privée de Maison Awa », with its hour, until when it holds, and « Réserver » on the same terms. A second shop's answer comes below it. It never sits among the shops' prices; a quiet link leads back to them.
6. « Mes prix demandés » and « Mes alertes » are two lines under Recherches' list, « Favoris » and « Mes économies » two lines in Moi. Each line appears once it holds something, and a pack's page says where to find what was just kept or asked.

**A shop**
1. Accueil's « À faire maintenant » gains « 2 prix à confirmer » and « 1 prix demandé ».
2. « Confirmer mes prix », in Boutique beside « Mes produits » and « Stock de la boutique »: one line per product, with its last price, whether it's in stock and until when buyers see it. Tick those that hold, one button confirms them. A price that changed is typed on its own line.
3. A price asked for shows in Demandes, in its own section. The answer is one amount and « Répondre à ce client ». Once it's sent, « Publier aussi comme prix en boutique » opens a page of its own, with its own confirmation.

**Left out on purpose,** for the founder to see with this plan:
- the price per kilo or litre (spec §6 calls it optional);
- an end time to choose on a private answer, a quantity on an alert, filters on short lists, a detail page for a saving;
- **words and voice in the shop's price list** (ai §8.3 allows them and doesn't ask for them): the list holds only the shop's own followed products, it shortens as they type, and a price is a number. The api lane leaves that mode out of its Stage 3 too;
- a second way to an alert, on a page with no price;
- plans among favourites, which come with the plans (Stages 6 and 7).

**One place that differs from a specification:** spec §18 puts the shop's prices under Offres. They go in Boutique, where Mes produits and the stock are, because a price is confirmed on a product the shop sells.

## 3. The rules that shape it

- **A price lasts 24 hours, read by the server's clock** (T1, T2; A06). While the comparison is open, a row leaves at its last instant, the count and the range follow, a screen reader is told, and the page reads the server again. A withdrawn price leaves at the next read with the same line, which never says why. When the last one goes, « Demander le prix » takes its place.
- **One exact pack** (T64; CAT-07). A comparison holds one published variant that Studio follows: same brand, grade, pack and unit. Another pack is another line of the list, never a row among the shops. Once Studio stops following a pack, its prices leave and every page that names it says it's no longer followed.
- **Whose price, where, since when** (T2, T4; KD6). Each amount names its shop and zone and its confirmation by day and hour. « Prix le plus bas confirmé » speaks of the shops shown, never of the city (cat §9.1).
- **A private answer stays private** (T11; A07). It reaches the one buyer it was written for, and never the comparison, Accueil's prices, the shop's page, an alert or another buyer. Only the separate confirmation makes a public price. The two use two components, so a page can't be handed the wrong one.
- **Only shops that sell it hear of it** (T65). The app filters nothing; it shows what the server lists.
- **Le Prix du Jour alone** (T66; FQ51). No request, offer or plan beside a price, and no way from an empty list to Trouve-moi ça or a plan. ux §08's "or Trouve-moi ça" and spec §6's campaign beside a retail price give way to the December specifications. What's left for a product nobody follows is « Proposer ce produit » (FQ68).
- **What a shop reads of a buyer** is when they asked, never a name, a phone, a budget or another shop's price (T8, T10; FQ48).
- **Four intentions, four words** (spec §20; A12). A favourite keeps, an alert watches, a reservation holds a unit, a price request asks. No page suggests that an alert or a favourite keeps stock or asks a shop anything.
- **Savings need proof** (T45; A13): a collected purchase, against a dated price for the same pack and condition, net of fees. A budget is never the reference.
- **Offline** (T52): the last comparison reads with its time and « Ces prix ont pu expirer. » Reserving, asking and saving an alert wait for the connection. A private answer, a favourite and a saving stay in memory only.

## 4. The slices, in order

One branch and one pull request each, from `main`, through the usual loop. "Needs" names what the api lane must have on `main` in the contract; until its routes are on `dev`, a slice is built and tested on the fake API, and its pull request says so. The api lane's order is the same (its message of 24 December, 01:22 UTC): the contract in two pull requests, (1) followed packs, the shop's prices, the comparison, the storefront's prices, then (2) price requests, reservations, alerts, favourites and savings; guidance last, with its own contract.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `app/st3-plan` | This plan, handoff 6's brief (`docs/design/handoff-6/brief.md`), FQ108 to FQ116 with FQ120 and FQ122, the app's inventory rows | | The founder's approval; the brief with the founder |
| 2 | `app/st3-lab-room` | **Room for the Lab**, a CI-configuration pull request (T58): `MAX_STATES` from a fresh measure, or the displays split again, never a state dropped | A freeze if it changes a workflow file | `app` green with the Lab as it is |
| 3 | `app/st3-shop-prices` | **M08, Confirmer mes prix,** for a role that holds `confirm_prices` at the active branch (T20). Every followed product the branch registered new, with its last price, whether it's in stock and until when buyers see it; nothing ticked at first, « Tout sélectionner » with the amounts still in view; « Confirmer les 2 prix », unchanged ones included, with one answer per row; a changed price typed on its line; a first price, which has no tick box until it's typed; « Indisponible »; a counted product with no free unit, which buyers don't see, said on its line (FQ111); a price Mon Bro withdrew, with its reason; a lost answer sent again under the same key (T54); no product followed yet, with the way to Mes produits; offline, the list as last read. M04's line. First, because nothing can be compared before a shop confirms | Contract 1: the branch's price list and the confirmation by rows. On `dev`: packs followed in Studio (the web lane's first slice) | M08's states. Tests: nothing is confirmed that wasn't ticked; yesterday's price never counts as today's (T2); a refused row leaves the others confirmed; a second press sends nothing new |
| 4a | `app/st3-compare` | **B10 and B11.** The followed packs with their lowest price, searched by words; a pack's shops with their count and range, by price, then recency, then id, as the server orders them; zones added for this comparison only (T17); a price that expires while the page is open; one price; no price; a pack no longer followed; offline. A guest reads all of it (T19). Until slice 7, each shop has « Voir la boutique » alone | Contract 1: the followed packs for given zones, the comparison | B10's and B11's states. Tests: A06 on a fake server clock; CAT-07; the range and the count equal the rows shown; no private answer among them |
| 4b | `app/st3-prices-elsewhere` | **The same prices on Accueil and on a shop's page.** Accueil's « Le Prix du Jour » leaves « Bientôt »: the server's first two packs with a price in the buyer's zones; with none, « Aucun prix récent dans tes zones. » and the way to the packs (T53). The shop's page (B31) lists its own prices, each with « Comparer » | Contract 1: the same list, the storefront's prices | B04 and B31 with prices, and Accueil on a day without any. Tests: a price past 24 hours is on neither; B31 shows only the public projection's fields (T9) |
| 5 | `app/st3-ask-price` | **B12, asking for a price,** from a comparison with none: one tap, « Demande envoyée aux boutiques concernées. »; pressed again, the same request; no shop to ask, said before anything is sent; the private answers, one block per shop, cheapest first; the price a shop then published; the 24 hours ended without an answer. « Mes prix demandés » under Recherches, and one line on Accueil when an answer came | Contract 2: price requests, created, read and listed | B12's states and B08 / Prix demandés. Tests: A07 on the buyer's side (Ben never reads Debby's answer); one request whatever the presses; the answer in memory only. Gate B's check: a private answer beside a public price, each labelled |
| 6 | `app/st3-answer-price` | **M09, the shop's answer,** in Demandes' own section, with its line on M04: one row per product however many buyers asked (A07); one buyer at a time, the oldest request first (« Client 1 sur 2 »); « Répondre à ce client »; then, once sent, the next client or « Publier aussi comme prix en boutique », a page of its own that says who will see it and for how long; the product no longer registered, the time over, a lost answer | Contract 2: the branch's price requests and their answer | M09's states. Tests: A07 on the shop's side; a private answer never publishes; publishing takes a second confirmation |
| 7 | `app/st3-reserve-price` | **Reserving at a day's price or at a private answer's** (A01): « Réserver » on a row the server says is reservable, or on the answer of slice 5 while it holds; then B22 with one control more, how many, from 1 to 5 (FQ115), the one the request's page already uses (B06); the rest as it is: the server's recheck, a changed or expired price as a fresh review (T27), the stock conflict, the pickup. A shop in a zone added for this comparison is accepted for this reservation alone (T18). A guest signs in and comes back to the same shop and zones | Contract 2: a day's price and a private answer as a reservation's source | B22 / Prix du Jour, with its quantity; a receipt without a warranty line (B24). Tests: A01; a price at its 24th hour refused in the buyer's words; nobody but Debby can reserve at Debby's answer (T11); the total is the server's; a sixth unit can't be asked |
| 8 | `app/st3-alerts` | **B25, Mes alertes:** « Créer une alerte de prix » on a pack's page: the target price, the zones, one button; the list; « Ton prix cible est atteint » with the shop and its time; changed, paused, renewed, deleted; the limit; an alert past its date | Contract 2: alerts and their hits | B25's states but the conditional one (Stage 6). Tests: a hit cleared once its price expired; one hit per shop and amount, the same amount confirmed again the next day not a new one (T46); A12 |
| 9 | `app/st3-favourites-savings` | **B26 and B27, in Moi.** Favoris: a pack or a shop kept from its page, undone at once, with what each is now. Mes économies: the total proved, then each collected purchase with what was paid and its reference, or « Pas de prix de référence ce jour-là. » and out of the total. B27 / Corrigée ou remboursée waits for Stage 4: nothing in this stage undoes a purchase once collected | Contract 2: favourites and savings | B26's and B27's states. Tests: a favourite asks no shop and holds nothing (A12); A13's first half; no budget anywhere |
| 10 | `app/st3-price-guidance` | **Words and voice in B10** (ai §8.1), with B05's components and a session of its own (T66): the pack understood is confirmed by the person; never a price, an estimate or a shop from a model (T67). Without guidance, the search of slice 4a | The api lane's guidance slice and its switch | Tests: a session of Trouve-moi ça never answers here; no amount or shop from a model is ever shown |
| 11 | `app/st3-handoff-6` | The export checked against the brief and brought in (ADR-021), whenever it comes. If it comes before slice 3 starts, each slice is built from its frame the first time | The founder's export | Every frame named, every state `received 6` |

Slices 3 to 7 follow the api lane's order. 8 and 9 can go in either order. 10 can wait without holding Gate B's checks on prices.

## 5. States snapshotted

At 390 points, 320 points and 200 % text, beside their frames, in each slice's Lab: the inventory's rows for B10 to B12, B25 to B27, M08 and M09, with B04, B08, B22, B31 and M04 where they show a price. Each family also gets the loading, empty, refused, unavailable and offline states its page needs, built from the components already approved.

## 6. The founder's questions

In `docs/QUESTIONS.md`, each with a default the work follows until the founder answers.

| | Question | Default |
|---|---|---|
| FQ108 | Does Le Prix du Jour compare used goods? | New goods only |
| FQ109 | What proves a saving? | The lowest current price of another shop, in the buyer's zones, when they reserved |
| FQ110 | How long does a private answer hold? | 24 hours, like a day's price; the shop types only an amount |
| FQ111 | Which shops can be reserved from a day's price or a private answer? | Those with free counted units of that exact pack, new |
| FQ112 | What does an alert watch? | One exact pack, at the price of one |
| FQ113 | How long does an alert live, and how many? | 30 days, renewed in one tap; 10 at most |
| FQ114 | Where does a shop find the prices it's asked for? | In Demandes, in their own section |
| FQ115 | How many units at a day's price or a private answer? | 5 at most, and one reservation held per product and shop |
| FQ116 | What may a guest do? | Read everything; asking, watching, keeping and reserving need an account |
| FQ120 | What does a price that isn't honoured cost the shop? (the web lane's) | It leaves buyers at once; the shop reads why and may confirm again at once; no automatic sanction; reservations already made keep their price |
| FQ122 | Where does a price on a shop's public page lead? (the web lane's) | Nowhere until the store apps exist (Stage 5), then to the app |

The web lane's three others, on Studio's checks of prices (FQ118, FQ119, FQ121), are its plan's; their text is in `docs/QUESTIONS.md` with these, so that the two plans can merge in either order.

## 7. Risks

- **R1. An empty comparison at first.** Prices exist only when shops confirm them each day. M08 must take seconds for a shop with twenty products: ticked in one gesture, nothing typed when nothing changed.
- **R2. A price that expires under the buyer's thumb.** The row leaves by the server's time; « Réserver » pressed at that instant is refused by the server, and the page says that this price is no longer current.
- **R3. A private answer read as a public price,** or the reverse: different words, a different place, two components; the privacy review of slices 5 and 6 checks each field.
- **R4. No notification before the store switch** (T61, Stage 5): an answer or a target price is seen when the app is opened. No page promises a message.
- **R5. Weak phones.** A comparison of 30 shops, measured in the `app` workflow against spec §33's budget, as Accueil is.
- **R6. Stage 2 and 2A corrections** from the founder's two tries go in their own branches between slices, first.

## 8. The other lanes

- **api:** spec §6 and §20 in `docs/plans/stage-3-api.md`. It answered the app's twelve needs on 24 December. What it shaped: B10's list and Accueil's two packs are one read; how many shops would be asked is a read of its own, for a signed-in buyer, so nobody can poll what shops registered; one alert per buyer and pack; the shop's words and voice left out; « Publier aussi comme prix en boutique » is M08's confirmation, a second command after the private answer; a buyer gets one refusal for a price that changed, expired or was withdrawn, with no reason.
- **web:** the packs followed (S02) before slice 3 is tried on `dev`; the checks of prices (S05), whose reason the shop reads in M08; the shop's prices on its public page (W03), one frame in handoff 6. Studio's pages follow the redesign specification, without a frame (ADR-066).

## 9. Design handoff 6

`docs/design/handoff-6/brief.md`: 20 frames in one block: 12 for buyers, 7 for Espace Pro, 1 for the public page. The other states are built from these pages and the components. There is no handoff 5: it asked for frames of pages that the founder's simplification has since changed, and the app's own screenshots are their reference (ADR-067's note on handoffs 5 and 6: 6 is redrawn on the simpler pages, 5 has nothing left to ask).

## 10. What's needed from the founder

1. The approval of this plan, with its defaults or other answers.
2. Handoff 6 pasted into Claude Design with the picture of today's pages beside it, and its export attached in the app thread.
3. On `dev`, once slices 3 and 4 are there: a few packs followed in Studio, and prices confirmed from their own shop, with the steps in each pull request.

## 11. Review

One fresh subagent read the first draft of this plan, the brief and the questions against the specifications on 24 December 2026 (01:27 to 01:32 UTC): 6 must-fix, 11 should-fix, 3 small, all fixed or answered.
- **In the brief:** the shop's pages were set after the answer they show being typed; two frames mixed moments that never exist together; a waiting request named a pack the two shops drawn sell; amounts and targets were missing for the designer; « Publier aussi » was offered before the answer had gone, so a shop couldn't tell what each button sent.
- **In the plan:** the count and range of a comparison (spec §6) had gone without a word; no page let a buyer choose how many; the shop's list confirmed « En stock » without showing it; several answers to one request, an empty day on Accueil and a counted product with no free unit weren't described; the comparison's slice was too large.
- **Kept, with its reason:** the « Dès … » lines name no shop, because they stand for several and the pack's page has their hours; Accueil's two lines say when the lowest price was confirmed.
