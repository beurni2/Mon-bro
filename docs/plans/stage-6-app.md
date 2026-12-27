# Stage 6, app lane: Plans d'offre, from the first look to the pickup

Written on 26 December 2026 by the app thread, once Stage 4's server was built. The founder's words of 10:04 UTC that day: "once stage 4 concludes, skip stage 5 and start stage 6". Stage 5 (store builds, push, links) comes later; section 1 says what stands in for it. The api lane writes its own plan and the stage's index, the web lane its own; until the index exists, this file and `docs/MILESTONES.md`, Stage 6, are what there is.

The scope is Stage 6, "app": the tab « Bons plans » (B15), a plan's page, joining and paying (B16 to B21), its pickup (B23, B24), and in Espace Pro the editor (M13), the plan's page (M14, M15), Ventes and the counter (M16, M17). Plans d'achat and « Mes plans » (B32 to B35, M23) are Stage 7's.

**Nothing of this stage merges before the founder passes Gate B,** this plan included.

**No real money moves** (T44). Every payment goes through the simulated partner on `dev`, and every page with an amount paid online says so.

**The founder's standing rule shapes every page** (23 December 2026, 01:53 UTC; ADR-067): "very simple and easily understandable". Section 2 says what that removes.

## 1. Where it starts

- **What the app has:** the tab « Bons plans » with its two empty lists (B15); a payment's page from the first second to the last refund, its card on Accueil, Mes paiements (B28), help and disputes from a payment (B30, M19); Mes réservations, the pickup and its code, the receipt, reviews and Mes économies (B22 to B24, B27); the shop's stock, which already counts « Dont 30 pour un Plan d’offre », its products, sales, counter and money (M07, M11, M16 to M18), and « Créer un Plan d’offre », closed until plans open to the shop (M02).
- **What the server has:** the payment partner's adapter and its simulated edition, attempts, refunds, the journal and payouts (Stage 4). No campaign, quote, place or close: all of that is the api lane's Stage 6.
- **Frames:** handoff 8, 17 frames, received and checked (section 9).

**What Stage 6 leans on in Stage 5, and what stands in**

| Needs Stage 5 | Meanwhile | Comes with Stage 5 |
|---|---|---|
| A push at the close, for a refund, before the pickup (T46) | Accueil and the plan's page say it when they're opened. No page promises a message | The pushes and their preferences |
| A link that opens the app (W01 to B16) | « Partager » sends the public page's address (W01, the web lane's); it works in the browser | The app opens on the plan |
| Coming back from the partner's page by itself | The partner's page opens over the app and the person closes it. The app then asks the server, never the page (T34) | The return address |
| Store builds | Expo Go | Gate C on store builds |

Gate C asks for store builds and for Plans d'achat (`docs/MILESTONES.md`), so it can't be held at the end of this stage. Stage 6 ends in tries on `dev`.

## 2. What a person sees, kept simple

**One page for a plan, from the first look to the pickup.** Its top changes with where the buyer stands. After the close, the result takes the ladder's place. So B16, B20 and B21 are one page, and B19 is Stage 4's payment page.

**A buyer**
1. **Bons plans** (B15): the plans of their zones, the soonest to close first. On each line: the photo, the product, the shop and its zone, « Prix collectif provisoire » and « Maximum », what is paid now, « 17/30 paiements confirmés », until when. A plan they joined comes first and says « Tu participes », whatever zones they choose later.
2. **The plan** (B16): the photo, the product with its condition and warranty, the shop. The price now; « Encore 3 pour atteindre 12 000 F CFA »; the ladder, from how many buyers which price, the current one marked. Until when, when to collect, and what happens with too few buyers. Then « Je participe · 3 000 F CFA ». Quietly, « Les conditions du plan » and « Partager ».
3. **Before paying** (B17), one page: the product, what is paid now, what is left to pay at pickup today and at most, where and until when to collect, until when they can cancel. One box, never ticked for them, which names the maximum. « Payer 3 000 F CFA » waits for the box and says so.
    - A guest signs in first and comes back to the same plan (T19).
    - A shop outside the buyer's zones: its address, then one question, whether they can collect there, for this plan alone (T18).
    - A plan that changed meanwhile says what changed and unticks the box (T33).
4. **« Les conditions du plan »:** seven short answers in French made from the plan's own terms: the maximum, the provisional price, the deposit, what is left to pay, the end, cancelling, the refunds (ai §10.3's explanation keys, T73). No question to type, no answer written by a model.
5. **The partner's page** (B18), then the payment's page (B28 / En attente). It never offers to pay twice. Once the partner has confirmed: « Ton acompte est confirmé. Tu participes ! », and the plan's page. After a payment that failed for certain, the plan's page offers a new one, on a new quote.
6. **While the plan runs** (B20): the same page, what was already paid, « Partager pour payer moins » as long as a lower price remains; quietly « Annuler ma participation », which says what comes back before it asks.
7. **At the close** (B21): « Vérification des derniers paiements », ten minutes or less, then « Prix final », what is left to pay at the counter or what comes back, and « Voir mon retrait » (B23). Or « Minimum non atteint », and what comes back. A refund is told by its payment's own words (T34, T41).
8. **A pickup missed** isn't a lost deposit (T43). The page says that the time to collect has passed, that nothing is decided yet, and how to reach Mon Bro (FQ135).

**Where a buyer finds a plan they joined.** While it runs: first in « Bons plans » and on Accueil. Once it has succeeded: in « Mes réservations », with everything else they collect. Whatever became of it: from « Mes paiements ». So the api lane sends the running plans apart from the purchases, and a purchase exists from the close.

**Where they get help.** One way, on the plan's page and at the pickup: « Obtenir de l'aide », which opens the case of their payment (B30), because that is where the money is.

**A shop**
1. **Offres** holds its plans, the running ones first, beside its private offers (spec §18; the frames of M14 and M15). « Créer un Plan d’offre » is there, and on a product in Mes produits. A shop that can't create one yet reads why, as it does today in Boutique: the server says whether it can (spec §18).
2. **Three short pages** (M13): how many pieces and the fewest buyers; the price for one buyer, one to three lower ones, and what is paid now; the end and the days of collection. The third page then shows what buyers will see, the least the shop receives for a piece, that buyers may cancel until the end, and publishes. What can't be published says why, on its field (T31). What was typed is kept on the phone until it's published or dropped.
3. **The plan's page** (M14, M15): the price now, how many have paid, are paying, are free; « Partager le plan »; quietly « Annuler le plan », and on a cancelled one, a way to start another from the same terms. Then the close, the final price, what was paid online and what is left to collect.
4. **Ventes** lists its buyers' purchases with the others (M16). The **counter** (M17) says what was paid online and what is left to collect, 0 F CFA when all of it was paid.
5. **A shop that can't supply** a buyer after the close says it on that sale, with a reason. It names what goes back to the buyer before it asks, and the money leaves at once (T39). The api lane asks the founder who may do it; its default is the owner or the manager, one buyer at a time.

**A shop suspended while its plan runs** (A14): the plan takes nobody new. Whoever has a place keeps it, with their payment, their page and the way to help. The close goes on. The buyer's page says that the plan takes nobody new, never why.

**Left out on purpose,** for the founder to see with this plan:
- « Écart avec le prix maximum », a second line for the lowest price and « Solde estimé au retrait » on the plan's first page (ux §11): the ladder says the first two, and the page before paying says the third;
- the lowest price, the warranty and the days of collection on each line of « Bons plans » (ai §10.2 lists them for a plan's card): they're on the plan's page, one touch away;
- sorting and filters in « Bons plans » (ux's B15 has filters, ai §10.2 a sort of the buyer's): FQ134;
- an alert when a plan reaches a price, and a plan among the favourites (A12, B25's conditional state): FQ139;
- a chart, a countdown that moves, the buyers' names, a chat about a plan;
- changing a published plan: FQ136;
- a plan that opens later than its publication, and an end to cancellations before the close (spec §10.1 allows both): M13 asks neither. When the server sends such a date, a buyer reads it;
- the likely number of people who won't come, in what the shop previews (spec §10.2): nobody knows it before the pilot. Fees have their line there the day there are any;
- photos of the shop's own on a plan (ux's M13.1): cat §10.2 gives the approved image, and CAT-08 forbids another;
- a line for running plans on the shop's Accueil (spec §18): there's nothing to do in it, and Offres has them;
- « Une pièce par acheteur » as a setting: it's the rule (T32).

## 3. The rules that shape it

- **Only confirmed payments count, and the count is the server's** (T30, T34). Confirmed, being paid and free are three figures (T37). « Toutes les places sont prises pour le moment » can turn back.
- **« Prix final » belongs to the result alone** (T36, T37). Before it, the price of the moment says « provisoire », the accepted one « maximum », and the ladder's others are what is left to reach. The app closes nothing: past the end it shows the last figures as being checked, and asks the server.
- **A plan's price never goes alone** (T28): wherever a plan has a price, its maximum and what is paid now are beside it, Accueil included.
- **One quote, one attempt, one key** (T33, T54). A second press, or another phone, finds the same payment.
- **Nobody is a participant by the app's word** (T34). Neither the return from the partner's page, nor a tap, nor a hold that ran out confirms or refuses anything (T35).
- **The app works out no amount** (T38, T39): each step's price, how many buyers are missing, both amounts left to pay, the shop's share and its totals are read.
- **The server's clock** (T1): the end of a plan and of its cancellations leave the page at their instant.
- **Kept apart** (T66): no price of the day and no private offer among plans, in a list, a result or a suggestion; no plan among a request's. Accueil and a shop's page have a section for each. Opening « Bons plans » asks no model anything.
- **No budget here.** « Bons plans » asks for none in this stage, so A11's comparison of a budget with a plan's maximum has no page in the app; the api lane tests it. A11's other half is B17: the maximum accepted by the box, the payment authorized apart.
- **A deposit is never said to be lost** (T43): not at a cancellation, not after a missed pickup.
- **What was agreed stays** (T72): a place, its payment and its pickup show the product, the photo and the terms of the plan they were taken on, whatever the catalogue says since.
- **What the phone keeps** (T14, T52): the list and the buyer's own plans as last read, with the hour; a shop's unfinished plan, for its branch alone. Offline, « Je participe » and « Payer » wait and say so. Never kept: a quote, a payment beyond Stage 4's rule, a pickup code (T13).
- **Simulated money says so** (T44), from the `simulated` field of each answer, on every page with an amount paid online.
- **No name either way** (T9, T10): a buyer sees a count, never the others; a shop sees counts, and references at the counter.
- **Who may, in a shop** (T20): the server says who may publish or cancel a plan, and who may read its totals. The app shows neither a button nor a figure the server didn't give.

## 4. The slices, in order

One branch and one pull request each, from `main`, through the usual loop. A slice is built on the fake API as soon as its part of the contract is on `main`; its pull request says when it was tried on `dev`.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `app/st6-plan` | This plan; handoff 8's brief, export and check (`docs/design/handoff-8/`); the inventory's rows; FQ131 to FQ138 | | The founder's approval; 17 states `received 8` |
| 2 | `app/st6-offers` | **B15 and B16, to read.** The list, the plan in each state before joining, « Les conditions du plan ». Accueil's « Bientôt » and a shop page's « Aucun Plan d’offre actif » go, since they'd become false | The plans' list and page | Every state of a plan: under its minimum, running, full for now, closed, cancelled, its shop suspended, outside the buyer's zones, gone. Tests: « Prix final » in no state before the result (T37); free places and the count apart; a price never without its maximum (T28); nothing of Le Prix du Jour or of a request on these pages (T66). UX05's first half and UX07 |
| 3 | `app/st6-review` | **B17, up to the button.** The sign-in and the return to the same plan; the shop outside the zones, address first; the review, its fees when there are any, the box | The quote and its refusals | B17's six states: deposit, full payment, fees, outside the zones, changed quote, a buyer the partner refuses. The last place taken meanwhile (F02). Tests: the box is never ticked by the app; a changed quote unticks it; the plan survives the sign-in (T19). UX05's second half; UX11's review by ear and at 200 % |
| 4 | `app/st6-pay` | **B18 and the return.** Paying, the partner's page, the payment's page, the plan's page once paid; paying again after a failure | Joining, the partner's address, the buyer's place on the plan's page | F01 (two presses, two phones: one attempt), F03 (the app closed before the return), F05 as the buyer reads it, UX06. The partner's page that doesn't open, or never answers. Offline, « Payer » waits. Tests: the return confirms nothing; whoever has a place, or a payment being checked, never sees « Je participe » |
| 5 | `app/st6-participation` | **B20.** My place; cancelling before the end; the buyer's own line on Accueil and in Bons plans | The buyer's running plans, the cancellation | F06 and F08 as the buyer reads them. Tests: what comes back is said before the question; no cancellation after its end, by the server's clock |
| 6 | `app/st6-outcome` | **B21 and B23.** The check of the last payments, the result, the way to the pickup; a pickup missed | The close, the purchase it makes, the code | F07, F09 to F12 and F15 as the buyer reads them, UX08. Tests: each refund state's words and no other's (T41); a balance of 0 asks for no money at the counter; nothing says that a deposit is lost (T43) |
| 7 | `app/st6-editor` | **M13.** The three pages, from a registered product; who may; what stops a publication | Whether the shop may, the draft's check, publishing | T31's refusals each on its field; more pieces than the shop has free (A09); a product without an approved image waits (FQ67); a shop that can't create a plan yet reads why; a draft survives a restart and stays its branch's (T52); a second press publishes nothing twice (T54). P07 as the shop sees it |
| 8 | `app/st6-shop-plan` | **M14 and M15, and the shop's plans in Offres;** cancelling one | The shop's plans, one of them, its cancellation | 24 confirmed, 3 being paid, 3 free (ux's own example); under its minimum; exceptions named with their number. Tests: no buyer's name, network or reference in any answer the app accepts |
| 9 | `app/st6-counter` | **M16 and M17** with a deposit or a full payment; M18's « Plans d’offre en cours » | The counter's amounts, the act of not supplying | The amount to collect is the server's, 0 included; a changed amount is said before the handover, as today (UX09); a pickup missed, as its shop reads it; a piece the shop can't supply (F12): what goes back is said before the question, and a second press sends nothing twice |
| 10 | `app/st6-receipt` | **B24 and B27.** A plan's receipt; a saving corrected by a refund (A13's other half) | The receipt's two payments, the saving's correction | Paid online and paid at the counter apart; the difference given back is never a saving (T45); a correction shown once |
| 11 | `app/st6-around` | **Around a plan.** The others' plans on Accueil (B04 / Plan en cours) and on a shop's page (B31); « Partager » | The shop's plans on its public page; W01's address | What is shared holds the plan's public facts alone, never the buyer's place (T9). UX01, in the browser until Stage 5 |
| 12 | `app/st6-guided-terms` | **M13 in one sentence:** the shop says its terms, the app fills the fields, the shop checks each (ai §10.1) | ai §10.1's route, the evaluation's result | Nothing is published from it; a price the shop didn't say stays empty (T67). Can wait for Stage 7 without holding anything |

Slices 2 to 6 follow the buyer, 7 to 9 the shop; 10 needs a handover with a deposit, so it comes after the counter. Slice 7 can come before 5 if the server's order asks for it: with it, a plan made on one phone can be joined on another.

**« Partager »** appears nowhere before the public page (W01) answers on `dev`. Until then B20 and M14, whose one filled button it is, have none.

A way into a page that a later slice builds isn't shown before that slice. What the founder reports on any earlier try comes first, in its own branch.

At the end: contact sheets, measured times, and one short try on `dev` for the founder: publish a plan, join it, see it close, collect.

## 5. States snapshotted

At 390 points, 320 points and 200 % text, in each slice's Lab. The inventory's rows of this stage: B04 / Plan en cours; B15 to B21; B23 / Rien à payer and Retrait d'un plan; B24 / Prépayé and Remboursement partiel; B27 / Corrigée ou remboursée; B31 with a plan; M11 / Allocation refusée; M13 to M15; M16 and M18 with a plan; M17 / Prépayé and Acompte. Then, with the slice that builds them, each page's loading, offline, refused, missing and failed states, from the components already approved. About 100 states. The Lab holds 685 today and 1,000 at most (ADR-075), so Stage 7 will come close to the limit.

« B15 / Filtres restaurés » stays `spec only` as long as « Bons plans » has no filter (FQ134).

## 6. The founder's questions

Nine, FQ131 to FQ139 in `docs/QUESTIONS.md`, each with a default that this plan follows. The first three are limits the server holds, agreed in their first form with the api lane on 26 December 2026 (22:30 UTC).

| Number | Question | Default |
|---|---|---|
| FQ131 | How many prices a plan has | From two to four |
| FQ132 | What deposit a shop may ask | 20 to 30 % of the lowest price, by 500 F CFA; a little more for some low prices; under 1 500 F CFA, everything is paid at once |
| FQ133 | How long a plan runs, and how long people have to collect | 1 to 14 days; 7 days to collect, from the day after the close, until the shop closes on the last one |
| FQ134 | The order of « Bons plans » | The soonest to close first, with no sort or filter for now |
| FQ135 | A purchase nobody came to collect | Nothing is lost and nothing is decided alone: Mon Bro looks at it |
| FQ136 | Whether a published plan can change | No: the shop cancels it and publishes another |
| FQ137 | What the page says of the hour the price is set | Before, about when; after, the real hour |
| FQ138 | The words no source gives on M13, Claude Design's two included | Ten, listed there |
| FQ139 | An alert or a favourite on a plan | Neither for now |

Three older ones stand behind this plan. FQ7, open: « paiements confirmés » on every plan, deposit or not. FQ30, open: « Dont 30 pour un Plan d’offre » in the shop's stock. FQ67, answered on 11 December 2026: a plan waits for its product's identity and approved image.

**Words.** The frames' and the specifications' own come first. The words they don't give are in FQ138, for M13; every slice's pull request lists any other it adds.

## 7. Risks

- **R1. The ladder misread as a choice of price.** Someone who reads little may think that they pick a line. The current line alone is marked, the maximum is as large as the rest, and the lines aren't buttons. Only tries with shoppers can tell.
- **R2. A deposit taken for the whole price.** Three amounts, each with its name, on the page before paying and on the place after it; the button names the sum it takes.
- **R3. The minutes after the close.** The price isn't final for up to ten minutes. The page says so and reads itself again; no figure is presented as final meanwhile.
- **R4. The partner's page over the app.** It opens in the phone's browser sheet, with no way back of its own before Stage 5. The person closes it; the payment's page is already behind it and asks the server. Slice 4 tries it on the founder's iPhone and on the emulator before anything else is built on it.
- **R5. A count that moves while someone reads.** It's read again every 30 seconds while the page is open, never under a finger: a changed price or a full plan is said, and the button's amount only changes with a new quote.
- **R6. Skipping Stage 5.** Nobody hears of a close without opening the app. During the pilot's preparation that's fine; it must not be before real buyers (Gate C).

## 8. The other lanes

- **api:** its answers of 26 December 2026 (22:30 UTC) to the app's needs, which its own plan will hold: every amount and count said by the server; confirmed, being paid and free as three numbers; a plan's state in a closed list (`scheduled`, `open`, `verifying`, `successful`, `unsuccessful`, `cancelled`), with « full for now » apart; the buyer's place inside the plan's page, one read; the partner's page as an address, on `dev` a page marked « Simulation »; nothing pushed, the count read again every 30 seconds; cancelling until the close unless the shop set an earlier hour, fixed once published; the close's own hour; each refund « à venir » from the close itself. Answered after the review (22:41 UTC): the defaults of FQ131 to FQ139 hold on the server; it says whether a shop may create a plan, or each thing that's missing; a plan whose shop is suspended carries a mark of its own, apart from its state and without the reason; a buyer the partner refuses frees the place at once, and trying again takes a new quote; the page has the expected hour of the price, the close plus ten minutes, and the real one once decided, sooner when every payment has its answer; a place that counted becomes a reservation of a fourth source, so the code, the counter, the receipt and the review stay the ones the app has. Its own questions (how many places a plan has, who may say that a piece can't be supplied, a shop restricted during a plan) are in its plan.
- **web:** the public page (W01) and its share image follow B16's and B21's frames; Studio's view of a plan (S06) needs no frame (ADR-066). « Partager » (slice 11) waits for W01.

## 9. Design handoff 8

`docs/design/handoff-8/brief.md`: 17 frames in one block, 11 for buyers and 6 for Espace Pro. The founder sent the export at 06:28 UTC on 26 December 2026, before anything was built. `docs/design/handoff-8/check.md`: every frame, word and amount asked for is there, none to draw again, and 20 differences for the build, D1 to D20.

| Slice | Its frames | Differences to apply |
|---|---|---|
| 2 | B15 / Plans d'offre; B16 / Paliers / Acompte; B16 / Paiement intégral | D1 to D6, D8, D15, D17 |
| 3 | B17 / Acompte / Consentement à donner | D7, D15, D18 |
| 5 | B20 / Acompte confirmé; B20 / Annuler ma participation; B04 / Plan en cours (the buyer's own line) | D2 to D4, D8, D10, D15, D17, D20 |
| 6 | B21 / Prix final / Acompte; B21 / Prix final / Remboursement en cours; B21 / Minimum non atteint; B23 / Retrait d'un plan | D4, D8, D9, D15 |
| 7 | M13 / Produit et stock; M13 / Paliers et paiement; M13 / Conditions et aperçu | D3, D11 to D13, D15 |
| 8 | M14 / En cours; M15 / Réussi | D15, D19 |
| 9 | M17 / Retrait / Acompte | D14 |
| 11 | B04 / Plan en cours (the other plans) | D2, D16 |

Every other state is built from these pages and the components, and marked so in the inventory. If one can't be, its slice writes a handoff.

## 10. What's needed from the founder

1. Gate B: nothing of this stage merges before it.
2. The approval of this plan, with its nine defaults or other answers.
3. Later, on `dev`: a yes before made-up plans and payments are created for their test account.

## 11. Review

One fresh subagent read the first draft of this plan, the check and the questions against the specifications, the invariants and the 17 frames on 26 December 2026 (22:33 to 22:39 UTC): 5 must-fix, 11 should-fix, 5 small, all fixed or answered.
- **What was missing:** a purchase nobody collects, which only the no-show policy can settle (T43; now FQ135); where a shop finds its plans again, though the frames draw them in Offres; half of the states between the review and the payment (a guest, a shop outside the zones, fees, a refusal, a lost last place, a payment that failed); the alert on a plan that `docs/MILESTONES.md` puts in this stage (now FQ139); a shop that can't supply, or is suspended.
- **What was wrong:** the hour of the final price promised as « au plus tard », which the ten-minute check can't keep (FQ137); a deposit « of 20 to 30 % » that reached the whole price of a cheap product (FQ132); a plan's price alone on Accueil (T28; D16); « Partager pour payer moins » where no lower price is left (FQ131, D20); A11 misread; an order of slices that left false sentences on `main` in between.
- **Cut differently:** joining is two slices, and the receipt comes after the counter: twelve slices in place of ten.
