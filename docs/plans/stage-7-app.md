# Stage 7, app lane: Plans d'achat, for the buyer and the shop

Written on 2 January 2027, on the founder's words of 02:33 UTC that day: « You can start stage 7 now ». **Nothing of it is built before the founder approves this plan.** The stage's index is `docs/plans/stage-7.md`, the server's plan `docs/plans/stage-7-api.md`; the web lane writes its own (W04, S05).

Sources: spec §7, §8, §29; ux §09, §10 (B15, B32 to B35, M23); ai §9.1 to §9.3; cat §10.1; T8, T9, T12, T16 to T19, T28, T29, T44, T52 to T54, T65, T66, T73; scenarios UX04, UX13; tests P01 to P07, whose proofs are the server's.

The pictures are `docs/design/handoff-9/dessins-acheteur.jpg` (pages 1 to 8) and `dessins-boutique.jpg` (9 and 10).

## 1. In one paragraph

A buyer says which product people want, at what price, and where it can be collected. Others join for free, each with their own zones among the plan's. A shop that lists the product near them answers with a Plan d'offre, the one Stage 6 built. Each buyer then decides alone whether to pay. **Wanting binds nobody:** no money, no stock, no place (T29).

## 2. Why the pages are drawn again

Claude Design's handoff 9 came back on 28 December 2026, complete (`docs/design/handoff-9/check.md`). Since then the founder redesigned the Plans d'offre and asked for every page to be simpler. Its frames have the look and some of the words from before, so they say what each page must do, and the pages take today's parts (ADR-088's rule, ADR-114).

| Since handoff 9 | What it changes here |
|---|---|
| The photo first, one large amount, white cards (ADR-086, ADR-088, ADR-091) | Every page |
| A plan's price in three amounts at most (ADR-106) | The shops' answers are the lines of « Les bons plans », without « Maximum » or the deposit |
| The price follows pieces, a buyer may take several (ADR-095, ADR-098) | « Acheteurs intéressés » still counts people; nobody is asked how many pieces they want |
| As many zones as the buyer wants (ADR-113) | A plan's zones too: the same list, « Tout sélectionner », names shortened past four |
| Espace Pro in four tabs (ADR-108) | The shop reads Plans d'achat on Accueil; the Demandes tab is gone |
| One Plan d'offre at a time for a product and an address (FQ175) | FQ185, below |

## 3. What a person sees

**A buyer**
1. **Les bons plans, second side** (B15). Each card: the photo, the product, « Plan lancé par Ben », « Prix souhaité », « 47 acheteurs intéressés », how many shops answered. Those they started or joined come first, whatever their zones are now, as joined Plans d'offre do: « Mon plan », « Plan rejoint ». Then the others of their zones, the newest first. « Créer un Plan d'achat ».
2. **Creating starts with the product** (B32), by the catalogue's search Trouve-moi ça already has, in Les bons plans' own scope (T66). If an open plan wants the same product in one of their zones, « Un plan existe déjà » shows it at once, before anything is typed: open it, or « Créer mon propre plan ». Nothing joins by itself (ai §9.2). A product the catalogue doesn't have: the page that proposes one, as today.
3. **One page to fill:** the condition, « Prix souhaité », where to collect (their zones, ticked already), then « Tout le monde verra » with the name shown, the price and the zones, « Jamais ton numéro. », and « Publier le Plan d'achat ».
    - **The name** is the account's first name; without one, the page asks for it. Publishing under that sentence is the consent (T12).
    - **The zones** are both where the plan can be answered and where its creator can collect (spec §29).
    - **Zones beyond theirs** ask the server again: a plan that now fits is one line above the button, « Un plan existe déjà », which opens it.
    - Past the server's limits (three started a day, five open, one per product), the page says which, and keeps what was typed.
    - A guest fills the page, signs in at the button and comes back to it as it was (T19).
4. **The plan** (B33, B34), one page for all its moments. Before joining: the product, « Prix souhaité », how many want it, the zones, its last day, the shops' answers, « Rejoindre le plan » with « Aucun paiement pour rejoindre ce plan. » above it.
5. **Joining** asks one thing: « Où peux-tu retirer le produit ? », the plan's zones, ticked where they're also the buyer's. With no zone in common, or none chosen yet, nothing is ticked and the button waits. These zones count for this plan alone (T18). The phone keeps the page through sign-in (T19). Someone who comes by a shared link joins the same way: the zones they tick are their acceptance.
6. **Joined:** their zones with « Modifier », the answers in their zones, then « Hors de tes zones », each part in the order the shops answered (T73). None yet: « Aucune proposition de boutique pour le moment ». One that's full says so; one that ended or was cancelled leaves the list, as in « Les bons plans ». One they paid for says « Tu participes », only once the partner has confirmed it (T34). Quietly, « Partager » and « Quitter le plan », which asks once and says that what was paid to a shop doesn't change.
7. **A shop's answer opens its Plan d'offre,** the page that exists. In a zone the member hasn't accepted for this plan, « Je participe » first asks « Ajouter Ouaga 2000 à ce plan ? », with the address. A shop whose zone isn't among the plan's any more gets today's question about its address. « Garder mes zones » changes nothing. Checkout keeps Stage 6's pages. Someone who already paid one shop for this plan may still take part in another, by the same review and payment: the plan's page says « Tu participes » on the first, so it's never by mistake. One offer still gives a buyer one place (T32).
8. **Their own plan:** « Partager mon plan », and quietly « Fermer mon plan ». It's never edited: its creator closes it and starts another. Its zones are its creator's for good, so they have neither « Modifier » nor « Quitter le plan », and no count can be matched to their name. A closed one says « Plan fermé » first, and its page stays readable (T16). Seven days after its end, or once its last offer is over if that's later, it leaves the plans of those who were in it and the creator's first name goes: « Plan lancé par un acheteur ». A member may still change their zones, to accept an offer that goes on; the shops' offers go on while they're open (P06). One removed by Mon Bro says « Plan retiré » to its members. Anyone signed in but its creator has a quiet « Signaler », as on a shop's details.
9. **Accueil says a shop answered** a plan they started or joined, in a zone they accepted for it (spec §29), in one line that opens the plan. It leaves once the plan is opened: the phone keeps the time of the last answer it showed, as the server gave it (T1). This stands in for the push of Stage 5.

**A shop**
1. **Accueil,** under « Demandes de clients », its own part « Plans d'achat »: the product, the condition, « Prix souhaité », « 38 acheteurs à Gounghin ». Only for a shop T65 lets read it: approved, in one of the plan's zones, listing that product in that condition. Never mixed with the requests (T66).
2. **The plan** (M23): « 38 acheteurs peuvent retirer à Gounghin, sur 47 intéressés ». Both are the shop's own counts, without who has already paid for an answer to this plan (T65), so the second can be lower than the public one. « Voir les autres zones » opens the count of each, with « Le même acheteur peut compter dans plusieurs zones. » No buyer's name but the creator's (T12).
3. **« Créer un Plan d'offre »** opens the two pages that exist, with the product chosen; several that fit are offered as a choice, each with what it opens. If the one chosen, in that condition, already has a plan running at this address, the button is « Proposer mon plan en cours » (FQ185); a full one can be proposed, one stopped by Mon Bro or by the shop's new address can't, and the page says why. Who may publish a plan may answer (T20); the others read without a button.
   - If the Plan d'achat ended while the shop was writing, the form says so and can publish the Plan d'offre without it.
4. **Once answered,** the page says so and opens its plan.

## 4. What is left out, on purpose

- **« Mes plans » as a page of its own** (B35; ux §09 has three views). The plans come first in their side of the tab; what was paid is there on the other side, in Mes réservations and in Mes paiements. FQ184.
- **A separate page to review before publishing** (B32 / Publier): what everyone will see is on the page itself, above the button.
- A quantity or a private maximum for each buyer (cat §10.1, ai §9.1): the pieces are chosen at checkout.
- « Le prix souhaité est atteint » on an answer (spec §29): both amounts are on the page.
- **« Les plans d'achat » as a part of Accueil** (T53's order): Accueil has the line of an answer, and the tab has the plans. It can come once the founder has lived with the tab.
- **The buyer's own sorts of the answers,** which FQ61 gave: they come when a plan has more answers than a screen holds (FQ182).
- Sorting the tab's list, filters, searching the plans by words; guided creation by AI (its switch stays off).
- A chat in a plan, the members' names, a counter that moves.

## 5. The rules that shape it

- **Wanted is never shown as sold.** « Prix souhaité » is on pale coral, the brand's ground for a Plan d'achat (KD7), on its own page alone, and never on sunshine. « Acheteurs intéressés » and « pièces réservées » are never one figure.
- **The app counts nothing:** every count, the shop's included, is the server's (T12, T65).
- **« Simulation — aucun argent réel »** stands over every list that holds a paid offer (T44).
- **Zones are replaced with a version** (T18): someone who changed them on another phone reads the new ones and chooses again.
- **What the phone keeps** (T52): the list and the opened plans as last read, with the hour, and an unfinished plan for its account alone. Joining, leaving, publishing and answering wait for the connection and say so.
- **One key for each write** (T54): a second press publishes or joins once.
- **Nothing crosses features** (T66): a plan wanted is never suggested from a request, nor a price of the day on it.

## 6. The slices

One branch and one pull request each, with pictures and the founder's card. Each is built on the mock as soon as the contract is on `main`, and tried on `dev` once the switch is on there. « Plans d'achat » stays as it is today, empty, until slice 2 can be served. **A button appears with the slice that makes it work,** never before.

| # | Branch | What | Needs from the api lane |
|---|---|---|---|
| 1 | this one | The plan, handoff 9's delivery, the drawings, ADR-114, FQ184, FQ185 | |
| 2 | `app/st7-read` | B15's second side, the plan's page to read, its closed and removed states | The contract; the list, the plan, its answers |
| 3 | `app/st7-join` | Joining, the zones, changing them, leaving; Accueil's line | Memberships; mine with the last answer's time |
| 4 | `app/st7-create` | The product, « Un plan existe déjà », the one page, closing it; « Partager » once W04 answers; « Signaler » | Publishing, similar plans, closing; the report |
| 5 | `app/st7-take-part` | The zone asked before checkout; the way back from a payment to the plan | A quote that names the plan |
| 6 | `app/st7-answer` | Espace Pro: Accueil's part, M23, answering with a new plan or the one running. Last, so that no answer exists before a member's zones are asked (T18) | The shop's reads; the answer |

2 to 5 follow one another; 6 can be built beside them and merges last. After 6, the founder's walk on `dev`: start a plan, join from a second account, answer as Debby Shop, add a zone, pay.

States to picture in each: empty, loading, error, offline, denied, each status; 320 points and 200 % text.

**Agreed with the api lane** (2 January 2027, 02:42 UTC; its plan holds the full shapes):
- public reads say nothing of who asks (T9). What's one's own comes from `listMyBuyingPlans`, `getMyBuyingPlan` and `listMyBuyingPlanProposals`, and the app finds its own plans in the public list by their ids;
- plans that want the same product are `listBuyingPlans` with an `entry_id`;
- joining is a `PUT` with `If-Match`, the version `getMyBuyingPlan` gives, also to someone never in it; the same zones sent twice answer the same; leaving sends `If-Match` too;
- `last_proposal_at` counts the answers in the member's zones alone;
- a shop answers through its branch, once for each Plan d'achat; a plan running or a new one write the same link;
- each answer carries the reader's own `participation_state`, if any;
- the shop's page has a count for each open zone of the plan, from the same snapshot, never zero since its creator is counted;
- one switch, `buying_plans`, for the whole feature: off on `dev` until a plan's offer can be paid from it, then on with the founder's yes. Until then the pages are tried on the mock;
- a plan says `takes_members`, without the cause, and `ends_at`;
- a quote names the Plan d'achat, and asks nothing more once the zone is added. A zone taken out before « Payer » is a new review, which asks for it again. A plan that doesn't fit the offer changes nothing in the quote;
- a shop sees an open plan of its zone as long as it's open: its creator is always counted, whether they've paid or not;
- a limit says which one it is, and when the next plan may start or which one is already open.

**Said the same way on the public page** (the web lane): « Neuf ou d'occasion » where either suits the buyer, outside the form; « Plan lancé par un acheteur » once the creator's name is gone, with their account or some days after the end; « Les offres des boutiques restent ouvertes. » only while one of them takes buyers; « Jusqu'au 25 janvier » for the last day. « Partager » sends `/plan-achat/pa_…`.

## 7. Risks

- **A count of one tells that someone wants it** in a zone, never who. The spec accepts it.
- **Nobody hears of an answer** without opening the app, until store builds (Stage 5). Gate C needs them, so Stage 7 can be built and tried, not passed.
- **The same product twice,** once wanted and once sold, on two sides of one tab. The words and the ground differ; the founder's try says whether it's enough.
- **An open plan nobody looks after.** It ends by itself after thirty days; its page shows the date.

## 8. For the founder

Answered on 2 January 2027 at 04:08 UTC, « Yes, these eight », on the api lane's card for all lanes, so this plan stands as written: FQ184 (no « Mes plans » page) and FQ185 (answering with a plan already running).

## 9. Review

One fresh subagent read the plan, ADR-114, the two questions and the drawings on 2 January 2027: 4 must-fix, 12 should-fix, 5 small, all corrected above or answered here.
- **Corrected:** the shop's answers now come after the zone's question (T18); « Prix souhaité » on pale coral in the drawings too; the buyer's own sort, which the plan left out in silence (the founder has since put it off: FQ182); no button before what it opens; the name shown, the guest who creates, the second look for an existing plan, the states without an answer.
- **Settled with the api lane:** a second paid answer to one plan is allowed, by its own review and payment.
