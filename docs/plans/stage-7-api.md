# Stage 7, api lane: Plans d'achat

Written on 2 January 2027 by the api thread. The stage's index is `docs/plans/stage-7.md`.

The founder, 2 January 2027, 02:33 UTC: "You can start stage 7 now". The scope is `docs/MILESTONES.md`, Stage 7, "api". Its sources: spec §2, §7, §8, §19, §21, §29, §37 (P01 to P07); ux §09, §10, B15, B32 to B35, M23, W04, S05, UX04, UX13; ai §9.1 to §9.3, §18.2's fifth item; cat §8.1, §10.1, §10.2; T1, T6, T7, T9, T10, T12, T13, T16 to T19, T24, T28 to T30, T46, T54, T55, T59, T64 to T66, T71 to T73; ADR-085, ADR-095, ADR-106, ADR-113; FQ61, FQ67, FQ78, FQ173 to FQ175, and FQ178 to FQ186, asked with this plan.

**Plan only.** Nothing here is built before this plan merges. The money stays the simulated partner's (T44).

**What it adds.** A buyer says which product they want, at what price, and where it can be collected. Others join for free, each with their own zones among the plan's. A shop that sells the product near them reads how many they are, and may answer with a Plan d'offre, the one Stage 6 built. Each buyer then decides alone. **Wanting binds nobody and moves nothing:** no money, no stock, no place (T29).

## 1. Where it starts

- **Plans d'offre are whole:** published, joined, paid, closed, collected. An answer to a Plan d'achat is one of them, and nothing of its price, its stock or its money changes here.
- **One predicate says which shop may see a demand** (`app.matching_registrations`, T65). It knows two features, `requests` and `daily_prices`; Plans d'achat are the third.
- **The switch `buying_plans` exists** (0013), in Studio's S14. Nothing reads it yet.
- **What's missing:** the Plan d'achat itself, its members and their zones, the shop's reading of a demand, the link between the two plans, its moderation.

## 2. The records

| Table | What it holds | What never changes |
|---|---|---|
| `app.buying_plan` | The product (a published family or exact variant, and its version), its required details, the condition, the price hoped for, for one piece; the locality; the creator and the name they agreed to show; when it started and when it ends; the state (`open`, `closed`, `removed`) and since when | Everything but the state and its end (FQ180) |
| `app.buying_plan_zone` | The plan's zones | All of it |
| `app.buying_plan_member` | One row for a buyer and a plan, for good: in it or not, since when, its version | Whose it is |
| `app.buying_plan_member_zone` | That buyer's zones for this plan, replaced together | |
| `app.buying_plan_proposal` | One row for a Plan d'achat and a Plan d'offre that answers it, and when | All of it (ADR-111) |
| `app.buying_plan_report` | Who reported the plan, why, when, and the decision that settled it, once | What was reported |
| `app.buying_plan_decision` | What Studio decided, for how many reports, by whom, when and why: kept as it is, or removed, which is once and for good | All of it |

- **The creator is the first member,** in the publication's own transaction (P01). One list of zones is asked, and it's both the plan's and theirs, for good: everyone reads it, and they agreed to that. They neither change it nor leave their plan: they close it (FQ180).
- **The end is read from the clock** (T1, T55): a plan is open while its state is `open`, and now is before its end. No job closes it, so a late worker never leaves one open.
- **No free text.** The product comes from the catalog. The one thing a person writes is their first name, already on their account (B03). The body carries it as the page showed it: if the account's has changed since, or if it holds a phone number, a link or an address (T13), the publication is refused, naming it. A plan keeps the name it was published with.
- **A private request never becomes a plan by itself,** and no budget is ever copied (P05, T8).
- **Counts are read, never stored** (ADR-112): a plan of a thousand members is one short read of an index, and no counter can drift from the rows.

## 3. Who reads what (T6, T9, T12)

| Who | What |
|---|---|
| Anyone, W04 included | The product, its photos, its details, the condition; the price hoped for; the first name shown; every open zone of the plan; how many want it; how many offers answer it, and those offers as anyone reads them; until when; whether it takes anyone new, without the cause |
| A member, the creator included | The same, their own zones, for each offer whether its shop is in them and whether they take part in it, and that the plan is theirs |
| A branch that T65's predicate admits | The product, the condition, the price, the name, until when; how many still want it, and how many of them in its own zone and in each other zone of the plan, all from one snapshot; which of its products fit; its own answer |
| Any other branch | What anyone reads |
| Studio (support, administration) | What anyone reads; the creator by the masked reference a reported request has; the offers; the reports, without who sent them; what was decided, by whom, when and why. No member, no zone of a member |

- **The one person named is always counted,** in every zone of their plan, whether they have bought or not, until it ends. Otherwise a zone at zero would tell every shop that Ben has bought (T9). So a branch's figures can be one too many, never one too few; and a branch the predicate admits always has somebody to answer, since the predicate is given the plan's open zones. None of those counts is ever 0 while the zone is open.
- **Three words, each defined once,** in one function that every read, check and test uses:
    - **interested:** in the plan now. « 47 acheteurs intéressés » counts all of them;
    - **has paid:** has a place the partner confirmed, and that hasn't ended, in an offer that answers this plan, read at that instant as Stage 6 reads its places (`placesAt`, `app.campaign_says`), without waiting for a job. Given back, cancelled or refunded, they count again. A payment the partner announced and that nobody has read yet isn't one (ADR-109);
    - **still wants it,** for a branch: the creator, and whoever is interested, hasn't paid and has at least one of their zones open. A branch's two figures count these alone (T65, ai §9.3), and its page doesn't show the public count beside them.
- **A live offer** is open or about to open by the clock, not cancelled, and on a shop's page that's public. One that takes nobody new for a time is live: listed, counted, and its branch's one answer.
- **Paid, and never « being paid ».** A place held for its five minutes still counts as someone who wants the product: a figure that dropped at once would tell a shop what is being paid at its rival (T10).
- **What the figures let someone work out, and is accepted** (ADR-112). The specification wants each zone's count, zero included (spec §8), and those who paid left out (ai §9.3). So a zone's count says how many people would go there, without who. And the public count less a shop's says how many of the others have bought, which no page names.
- **That a plan was reported is Studio's alone:** no other reader gets it, nor anything that moves with it.
- **Planted for the scanner:** a member's name, zones, phone and account; who reported the plan, and that somebody did; a member's private request with its budget. None may be found anywhere, and the creator's account nowhere outside Studio's masked reference.

## 4. The commands

Each reads the clock after its locks (T1). « Key » is an idempotency key, « version » is `If-Match` on what the caller read (T54).

| Operation | What it checks |
|---|---|
| `POST /v1/buying-plans`, key | Signed in with a first name (T19); the switch in that city; a published product with its approved photo (FQ67); the details a request on it would take, no number among them as long as a telephone's (T13); the price, in whole francs, in a request's bounds; the zones open, in the buyer's city, one at least (ADR-113 has no low limit); the limits of FQ179 |
| `PUT /v1/buying-plans/{id}/membership`, version | Joining, or changing one's zones: at least one, among the plan's and open (T18). The version is what's theirs in the plan, 1 for someone who was never in it, so that the phone sends back what it read. Joining asks that the plan take people. A member changes their zones until the plan is removed, even once it has ended, since its offers go on and may ask for one. The creator's are the plan's: STATE_CONFLICT. The same zones sent again answer the same, whatever the version; those of them still open, which is all a phone reads, too, when sent with an older one |
| `DELETE /v1/buying-plans/{id}/membership`, version | One member less, in every count at once, at any time. What they paid a shop isn't touched (P04). The creator closes instead: STATE_CONFLICT |
| `POST /v1/buying-plans/{id}/closure`, key | The creator alone, an open plan. Nobody new joins or answers; the offers already made go on (P06) |
| `POST /v1/buying-plans/{id}/reports`, key | Anyone signed in but its creator, shops included; one open report for a person and a plan; the reasons and the limit of a shop's details (20 in ten minutes). One removed already, for whoever still reads it: STATE_CONFLICT |
| `publishBranchCampaign`, key, with an optional `buying_plan_id` | Stage 6's own publication, whole, and the answer's own check below |
| `POST /v1/branches/{branch_id}/buying-plans/{id}/proposals`, key, with a `campaign_id` | The branch's own Plan d'offre, live, and not stopped by Studio, with its shop restricted or closed to Plans d'offre, or by a new address (FQ185), and the same check |
| `createCampaignQuote`, key, with an optional `buying_plan_id` | For a member of a plan this offer answers: the shop's zone must be among theirs for that plan, otherwise `ZONE_NOT_ACCEPTED`, naming the zone, and the app asks « Ajouter … à ce plan ? » (T18, UX13). Once it is, the quote asks nothing more about zones. « Payer » reads it again: a zone taken out since makes the quote `QUOTE_STALE`, as a change of Mes zones does today. In every other case the quote is today's, with its own question about the address, and says nothing of the plan: someone who isn't a member, a shop that has moved out of the plan's zones, a zone closed, a plan removed, another plan, an id that names nothing (T7) |
| `decideStudioBuyingPlan`, key and version | Administration alone, on a plan with an open report: keep, or remove, with a reason, the reports read and the version. Keeping settles those named; removing settles them all, and is final. That version moves with a report, a decision or a removal alone, never because somebody joins or a shop answers, and is nowhere outside Studio. An administrator who sees a plan nobody reported reports it from the app, as for a shop's words: Studio gains no new right (the founder's Studio specification, §8.4) |

**The answer's own check,** one function for both ways:
- the staff member holds `publish_offers` at that branch;
- the predicate admits the branch for that plan now, and the product sold is one of those it takes, in the condition asked (P02). Its feature is `buying_plans`, with that switch, and its activity `offer_plans`, the one Plans d'offre ask for; what else the shop lacks to publish is said where it is today;
- no other live offer of that branch answers this plan: one address, one answer at a time. When it ends, another may come.

A plan this branch can't answer now, whatever the reason (ended, switched off, another zone, no such product, no such plan), answers `NOT_FOUND` naming `buying_plan_id` (T7). The shop's form isn't lost: it may publish without answering. A second answer is a `STATE_CONFLICT`.

**FQ175 stays as it is:** one Plan d'offre at a time for a product at an address. That's why a shop may answer with the one it already runs, and one Plan d'offre may answer several Plans d'achat. Answering changes none of its terms (T31).

**Limits** (FQ179): three plans started in twenty-four hours, five open, one open for the same product, which is the same catalog entry as it reads now: a family and one of its variants are two. They're counted under the account's lock. One refusal, `BUYING_PLAN_LIMIT`, says which limit, in this order: the plan already open for that product, five open, or three started, with when the next may start. Joining, leaving and changing zones take one of the account's turns in ten minutes, as quotes do.

**Two refusals are new** in the contract: `BUYING_PLAN_LIMIT` and `ZONE_NOT_ACCEPTED`.

## 5. The reads

One audience for each read, as for Plans d'offre (T9): public ones carry nothing of who asks, and « mine » are under `/v1/me/`.

| Read | What it answers |
|---|---|
| `listBuyingPlans` | The open plans with one of the zones asked, the newest first, then id, by page. With `entry_id`, those for that product, its family or a variant of it: the check for a plan that exists already, asked once the product is chosen. It doesn't say which ones the buyer is in: the phone knows them from `listMyBuyingPlans`, as it does for Plans d'offre. Public |
| `getBuyingPlan` | One plan, for a guest in the app and for W04. Public |
| `listBuyingPlanProposals` | The live offers that answer it, each as a line of « Bons plans », in the order the shops answered (T73, FQ61), by page, with how many there are. Public |
| `getMyBuyingPlan`, `listMyBuyingPlanProposals` | The same two for someone signed in: their zones and version, whether the plan is theirs; for each offer, whether its shop is in those zones and whether they take part in it |
| `listMyBuyingPlans` | Those I started or joined, whatever my zones are now: open ones, and ended ones for the while below. With the time of the last offer in my zones for that plan, so that Accueil can say that a shop answered |
| `listBranchBuyingPlans`, `getBranchBuyingPlan` | M23, by T65's predicate: the line with the branch's own count; the page with each zone's count, the branch's products that fit, each with its running Plan d'offre if it has one, and the answer already given. Once the plan ends, both answer as if it weren't there; the shop follows its answer on its own Plan d'offre's page |
| `listStudioBuyingPlans` | Studio's list of the plans, open or ended |
| `listStudioBuyingPlanReports`, `getStudioBuyingPlan` | S05: the reported plans, one line each, to decide or decided; and one plan, as in section 3. An ended plan can still be reported and removed. Reading them leaves no trace in the audit trail, as for a reported request: what's there is public or counted, and the offers are on their line in S06, without their page. Each decision is in it |

- **After its end,** a plan stays among « mine », and keeps its creator's first name, for seven days, or as long as one of its offers is live if that's longer. Then it leaves those lists, and the name goes, so that nobody's first name stays public for ever. The page itself stays, W04 included: an old link still says what became of it (T16). Participations and receipts have their own pages (P06).
- **A plan removed** is there for its members and its creator alone, who read that it was removed, and `NOT_FOUND` for everyone else.
- **The buyer's own sorts of the offers,** which FQ61 gave, wait until a plan has more answers than a screen holds (FQ182).
- **The offers are Stage 6's:** the same line, the same whitelist, never a second way to read a Plan d'offre. Participations stay in `listMyParticipations`.
- **Two features stay out** (T66): a Plan d'achat is shown in « Bons plans », on its own pages, on Accueil for its members, and to the shops of T65. Trouve-moi ça and Le Prix du Jour never name one.
- **Nothing is sent to a phone** until Stage 5. Accueil says it when it's opened.

## 6. What changes around a plan

| Event | What becomes of it |
|---|---|
| Its thirty days pass, or its creator closes it | Nobody new joins or answers. Its page stays (section 5), with its offers; its members may change their zones, to accept one of them, or leave |
| The switch `buying_plans` is off | Nobody starts, joins or answers one, and shops no longer read any. Buyers still read them, change their zones, leave and close. Offers go on |
| Its product is merged | It reads as what the product became, as a request does |
| Its product is archived | Nobody joins or answers (FQ78). What exists stays |
| One of its zones closes | The zone leaves its pages and counts nobody. If Studio opens it again, it comes back with the choices made. With none open, nobody joins |
| A shop moves, or its product is withdrawn from sale | The demand leaves that shop's list at once. Its offer, already made, goes on |
| Someone who works at a shop starts or joins one | They count as any buyer. They still can't pay at their own shop (FQ174) |
| An offer ends | It leaves the list and the count. Whoever paid keeps their own page |
| A buyer's place ends without a purchase | They count again for the shops as someone who wants the product |
| Studio removes it | Nobody finds it, joins it or answers it any more; its members read « Plan retiré », for the same while; its public page answers as one that never was. The shops' offers don't change, and still take buyers |
| Its creator's account is deleted (Stage 8) | The plan closes, and its name goes: the contract says it may be absent |

Studio's pages before a product is archived or merged, and before a zone is closed, say how many open Plans d'achat it touches. A Plan d'offre's page in S06 says which Plans d'achat it answers.

## 7. Locks (ADR-112)

The Plan d'achat, then its member, come right before the Plan d'offre in T24's order. Every command that depends on open zones or on a switch first takes those two shared locks, as all commands do today (`lockGeography`, `lockSwitches`); the table says what follows.

| Path | What it locks, in order |
|---|---|
| Starting one | account (its limits), product (shared), then its own new rows |
| Joining, changing zones | Plan d'achat (shared), member. Two phones that join for the first time meet on the one row a buyer and a plan can have: the second waits, then finds it |
| Leaving | member |
| Closing | Plan d'achat |
| Reporting; Studio's decision | Plan d'achat, the reports |
| Answering with a new Plan d'offre | Plan d'achat, then Stage 6's: the new plan, variant, registration, stock line, verification |
| Answering with a running one | Plan d'achat, Plan d'offre, variant, registration, branch and verification (shared, all but the first) |
| « Payer » from a Plan d'achat | account, as today, member (shared), then Stage 6's: the Plan d'offre and the rest |

A hundred people can join at the same time, since they share the plan's row. A closure or an answer waits for those in front of it, then no join passes: whoever joined before is in, whoever comes after reads that it's closed.

## 8. Guidance and search (ADR-110)

Nothing of this stage asks a model. A plan is started from the product search the buyer knows (ADR-097), then a price and zones. Similar plans are found by the product itself. No search box among the plans, and no index of their meanings: a plan has no text of its own, only a catalog entry, whose index exists. The mode `buyer_plan_creation` can come later on the same commands, with its evaluation.

## 9. The slices, in order

| # | Branch | What | Tests | It serves |
|---|---|---|---|---|
| 1 | `api/st7-plan` | This plan, the index, ADR-110 to ADR-112, the questions | | |
| 2 | `api/st7-contract` | Every operation above and its mock, with the frames' plans: Ben's television at 46 then 47, three offers, the shop's 38, 32, 26 and 19 | | B15, B32 to B34, M23, W04, S05, on the mock |
| 3 | `api/st7-buying-plans` | 0120: the plan, its zones, its members; starting, joining, changing zones, leaving, closing; reading one. With it, two leftovers of Stage 6: `starting_xof` leaves the answers (ADR-107), and two test files clean up after themselves | P01, P04's first half, P05; spec §8's 47, 46 and 20 | B32, B33 |
| 4 | `api/st7-plan-lists` | 0121, an index: the list, the plans for one product, mine, the public page | P06 | B15, Accueil, W04 |
| 5 | `api/st7-answers` | 0122: the predicate's third feature; the shop's list, its counts without whoever paid, and its page; answering, both ways; the offers' list | P02, P07; T65's crossings; spec §8's table | M23, B34 |
| 6 | `api/st7-join-from-plan` | 0123: a quote that names the Plan d'achat; the zone asked for | P03, P04; UX13 | B34, B17 |
| 7 | `api/st7-moderation` | 0124: reports, Studio's two lists, page and decision; the counts on S01's and S02's previews; S06's answers | | S05, S06 |
| 8 | `api/st7-sample-members` | An act of the `ops` scripts that adds sample members to a plan on `dev`, named as samples, on the founder's own yes; 0125: a product suggested while starting a plan says so | | The tries: 47 interested |

- The contract goes first, whole, so that the app and the web build everything on the mock.
- **The switch keeps `dev` honest.** `buying_plans` is closed unless somebody opened it in S14, which is read again before slice 3 merges, and stays closed until slice 6 is there: before it, a buyer could pay a shop outside their zones without being asked (T18). Until then the pages are tried on the mock. Nobody but the founder and their test accounts uses `dev`; where real buyers are, the switch waits for slice 7 too, so that a plan can be reported and removed.
- Each slice is small enough for one review.

## 10. Privacy and tests

- **The matrix** gains each operation, for every role and three more: a member, the creator, a branch T65 admits; in each state: open, ended, ended for long, removed, switched off. No figure, alone or beside another, tells whether the creator has bought: a test plays their purchase and compares every answer a shop reads.
- **T65's crossings,** the ones a request has: another zone, another condition, a missing detail, a paused product, a pending registration, the category alone, another branch of the same shop, a suspended shop. None sees the plan as a shop, in the list, the page or by its id, nor answers it.
- **The way out of an ended plan:** closed, a member without the offer's zone, who adds it, then pays.
- **Races,** on a real database: two phones that join; two hundred that join while the creator closes; a closure against an answer; two staff members who answer with two plans; a zone removed while its buyer pays; a fourth plan started twice in the same second.
- **Counts:** property tests over any order of joining, leaving, changing zones, paying and ending: each count is the number of distinct people the rows say, a person counts once in the total and once in each of their zones, and never twice.
- **The clock:** the thirty days at the microsecond before, at and after, with no worker running.
- **Speed** (spec §33): a city of 2 000 open plans and 50 members each, measured in the session before slices 4 and 5 merge; the shop's list starts from the products it sells, so it doesn't grow with the city's plans. Slice 4's, on a session's machine: with 2 000 open plans, a page of twenty in 11 to 13 ms, those for one product as much; with 3 000 open and some 63 000 people in them, a person's own 300 in 17 and the page of a plan of 3 000 people in 5. The page's plans are chosen first, and only theirs are read whole: reading every plan's line before choosing took 80 to 220. Plans are kept for good: 20 000 ended ones beside the open made it 48, and 11 again with an index on the open plans by their end (0121). Slice 5's, with the same 2 000 open plans of fifty people, a hundred of them for what the shop sells: its list's first twenty in 44 ms, all hundred in 70, and the page of a plan of 3 000 people in 32.

## 11. Risks

1. **A demand that isn't real.** Interest is free, so it says less than a payment. The thirty days, one place a person, a verified number and the limits keep it honest enough; M23 says that each buyer decides alone.
2. **Two plans for one need.** The app shows the one that exists before anything is typed, and stops nobody (ai §9.2).
3. **The same buyer, two offers paid.** Two shops may answer one plan, and a buyer may take part in both, as with any two Plans d'offre: each is their own choice, read and paid apart, and the list says which one they're already in (ADR-112, FQ181).
4. **What `dev` can show.** Forty-seven members need forty-seven accounts: slice 8, on the founder's yes.
5. **Gate C can't be passed yet.** It asks for a push on a store build and a WhatsApp link that opens the app, which are Stage 5's, put off on 25 December 2026. Stage 7 ends in tries on `dev`.

## 12. For the founder

Asked together, on one card of 2 January 2027, with the app's and the web's questions:
- **FQ178.** When a Plan d'achat ends by itself. Default: after thirty days, and its page says the date.
- **FQ179.** How many one person may start. Default: three a day, five open, one for the same product.
- **FQ181.** What joining asks. Default: where the buyer can collect, and nothing else: no number of pieces, no private maximum. It doesn't limit what they buy after, either.
- **FQ182.** AI, search and sorts in this stage. Default: none of them.
- FQ184 (no page « Mes plans ») and FQ185 (answering with a running Plan d'offre) are the app's; FQ186 (a reported plan stays visible until Studio decides) is the web's.

Two defaults that need no answer now: **FQ180,** a published plan isn't corrected, and its creator, whose zones are the plan's, closes it rather than leaves it; **FQ183,** what becomes of a plan that ends, or whose creator, product or zone goes (sections 5 and 6).

Their own yes, later, each on its card: the switch `buying_plans` on `dev`, and the sample members.

## 13. What this plan doesn't build

Messages and links that open the app (Stage 5); an appeal against a removal, which goes through support as a request's does; guided creation, search and a private maximum (ADR-110); a number of pieces wanted; correcting or extending a plan; a shop's own message to members; a ranking of offers (T73); a real partner (FQ21).
