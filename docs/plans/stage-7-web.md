# Stage 7 (web): a Plan d'achat's public page, and Studio's view of it

Branch `web/st7-plan`. Lane: web. Written on 2 January 2027 by the web thread, over `main` at `90e9bc0ab`, on the founder's word of 02:33 UTC that day: "You can start stage 7 now". The stage's index and the server's plan are `docs/plans/stage-7.md` and `docs/plans/stage-7-api.md` (the api lane's), the app's is `docs/plans/stage-7-app.md`.

**Plan first:** nothing here is built before the founder approves it.

## 1. Goal

A Plan d'achat is a buyer's: which product people want, at what price, where they can collect it. Others join for free; shops answer with their own Plans d'offre; each buyer then decides alone. `docs/MILESTONES.md`, Stage 7, gives the web three things:

1. **Its public page (W04).** Someone receives a link on WhatsApp, opens it without an account, and understands in a few seconds what is wanted, by how many people, at what price they hope for, what shops already offer, and that joining costs nothing.
2. **The picture** the link shows in the conversation.
3. **Studio's view (S05):** the plans buyers started, and those somebody reported, with the decision to keep or remove one.

Sources: spec §7, §8, §19, §21, §29 · ux §09, §10, §21, §27 (W04, S05) · studio §8.4, §8.5 · brand p6 and its template `Mon_Bro_Share_Buying_Plan` · ai §9 · handoff 9 (B33 / Détail, B33 / Clôturé) · ADR-066, ADR-073, ADR-084, ADR-106, ADR-113, ADR-116. Invariants: T1, T6, T7, T9, T12, T13, T16, T44, T47 to T54, T66, T71 to T73.

**The founder's standing rules shape every page:** "very simple and easily understandable" (23 December 2026), and the design rules of 29 December: the photo first, large type, no yellow behind a price, one filled button, each thing said once.

**Wanting isn't paying.** « 47 acheteurs intéressés » have paid nothing, and « Prix souhaité » is a price nobody sells at. No page may let either be taken for the other thing: that's the rule behind most choices below.

## 2. Where it starts

- **The public site** reads a plan d'offre and a shop on the server with nothing but `Accept`, picks each field by name (T9), keeps nothing, and gives one missing page for an unknown, a private or a malformed address (T7). W04 uses the same pieces: `apps/site/src/api.ts`, `proxy.ts`, the photo card, `app/plan-price.tsx`, the share button, the picture's drawing. The shop page's plan card (`app/boutique/[public_id]/parts.tsx` `PlanRow`) moves to a file of its own and learns to say its shop and zone, which `ShopPlan` leaves out today.
- **Studio** has, in « Assistance », « Signalements », with four lists: Demandes, keyed by the request, with a decision of its own; Avis, Messages and Détails, keyed by the report, which share one form. And « Activité du marché », with « Plans d'offre » (S06).
- **No frame.** W04 has none: handoff 9 left it to this lane, to build with its words. It's older than the founder's redesign and than ADR-106, so W04 is drawn from the page the app lane now draws for B33, in the app's current look, and from W01. Studio waits for no frame (ADR-066).

**What leans on Stage 5, and what stands in**

| Needs Stage 5 | Meanwhile |
|---|---|
| « Rejoindre le plan » from the link, and a link that opens the app | One sentence says where to join, as on W01 (FQ144). No button that does nothing |
| Gate C's check on store builds | Tries on `dev`, in the browser and in Expo Go |

## 3. The pages

### W04, the public page: `/plan-achat/<id>`

The address says the feature, beside `/plan-offre/` (T66). It's shared, so it never changes; the id is the plan's only one, random (`pa_…`).

From the top, while the plan is open:
1. « Plan d’achat » in the header. The product's one to five photos, as on W01, « Photo représentative » when it is one (T71).
2. « Téléviseur 43 pouces », « Neuf · Smart TV · Wi-Fi » (or « D’occasion », or « Neuf ou d’occasion », Studio's words for a buyer who takes either), the condition first as in the app, then the brand if the name leaves it out, and nothing that the name already says; « Plan lancé par Ben ».
3. « Prix souhaité » and « 110 000 F CFA », always together, on the template's pale coral, never in W01's price panel, on yellow or with « dès ».
4. « 46 acheteurs intéressés »: people, never pieces.
5. The plan's zones: four at most by name; past four, the first three and « et 12 autres zones », which opens the whole list without a script (ADR-113). Under them « Jusqu’au 25 janvier », as in the app: a plan ends thirty days after its start, if its creator hasn't closed it (FQ178). On that day, with its hour (T4): « Jusqu’au 25 janvier à 09:20 ».
6. « Aucun paiement pour rejoindre ce plan. », with « Ouvre l’application Mon Bro, puis « Bons plans » et « Plans d’achat ». Choisis l’une des zones de ce plan pour le voir. »: the app lists the plans of the zones chosen. Then « Partager », the one filled button, where the browser can share.
7. « 3 propositions de boutiques »: « Simulation — aucun argent réel » once (T44), then a card for each, in the order the shops answered (T73). It's the shop page's own card, with the shop and its zone in it, since they differ here; the price's words are ADR-106's. Each opens that offer's page: « Voir l’offre », since « ce plan » here is the Plan d'achat. Three at once; « Voir les autres propositions » opens the others in place, without a script. The page asks the server for a hundred, says so when there are more, and doesn't wait long for them: without them the plan stands, and the page says « Propositions indisponibles ». None yet: « Aucune proposition de boutique pour le moment ».
8. When the page was read.

The same page, changed in one place:

| Case | What changes |
|---|---|
| One person, as on the day it starts: its creator, who doesn't leave it | « 1 acheteur intéressé ». No count of nobody: a plan without its creator is a closed one (Stage 8) |
| Nobody can join for now (the contract's one flag) | « On ne peut pas rejoindre ce plan pour le moment. » in place of point 6's words, never why |
| Closed, by its creator or its end date | « Plan fermé », « On ne peut plus le rejoindre. » first; point 6 goes, and the date under the zones. The offers stay listed; over them, « Les offres des boutiques restent ouvertes. » when all of them still take buyers, « Des offres de boutiques restent ouvertes. » for some, « Une offre de boutique reste ouverte. » for one, and nothing for none. Without an offer, the section goes too: no shop can answer it any more. « Partager » only while one does. Seven days after its end, or once its last offer is over if that's later, the server no longer gives its creator's first name: the page, its picture and its link then say « Plan lancé par un acheteur ». So does a plan whose creator's account was deleted, which closes it (Stage 8) |
| Removed by Studio, unknown, or malformed | The site's one missing page, the same for all three (T7). A closed plan keeps its page: an old link still says what became of it (T16) |
| The server doesn't answer, or answers what the page can't read | « Service indisponible » |

**Never there:** who joined, how many want it in each zone, a shop's figures, a request or its budget, how many people reported the plan (T9, T12, T13). Opening, sharing or keeping the link joins nobody, accepts no zone and counts nothing (T16).

**Left out on purpose:** « le prix souhaité est atteint » on an offer (spec §29: the amounts say it); « Hors de tes zones » (a visitor has none); on a Plan d'offre's page, that it answers a Plan d'achat; a list of every Plan d'achat on the web.

### The picture

The founder's own template (`design/reference/brand/templates/Mon_Bro_Share_Buying_Plan`), 1 200 by 630, pale coral panel included: « Plan d’achat », the product, « Plan lancé par Ben », « Prix souhaité » and its amount, « 47 acheteurs intéressés », « 3 propositions de boutiques » when there's one or more, and the hour it was read, « 4 décembre à 15 h · Rejoindre le plan dans Mon Bro », or « Voir le plan dans Mon Bro » whenever nobody can join. What changes from the template, each by a rule: « F CFA » in full (T48); Source Sans 3; the condition under the name when it isn't new, and the brand or the pack when the name leaves it out (T4); « Exemple » gone. Closed: « Plan d’achat · Fermé ».

It shows no shop's price and no payment, so « Simulation » isn't on it: the page says it over the offers. The link's title is « Téléviseur 43 pouces · Plan d’achat lancé par Ben », and its description « Un Plan d’achat réunit des acheteurs qui veulent le même produit. Chacun décide seul. » A messenger keeps both for a long time, so they say what stays true: no amount, no count, no invitation to join.

The founder sees the picture beside the template on the slice's card.

**Messengers read it, search engines never do:** `robots.ts` lets the messengers in, as for the two other pages, and the page asks not to be listed. Unlike them it keeps asking once the site has its own domain (FQ15), since it names a person.

### S05, in « Assistance »

The founder's Studio specification puts these plans in two places, and keeps what goes on apart from what was reported (studio §8.4, §8.5). Each list opens a plan at an address of its own, so that the way back leads to it; the page is written once.

**« Activité du marché », « Plans d’achat »,** beside « Plans d’offre »: what buyers want together, to read. « En cours » (the newest first) and « Terminés ». A line: the product, its condition, « Prix souhaité », « Plan lancé par Ben », how many want it, how many shops answered, since when. Nothing to do there.

**« Signalements », « Plans d’achat »,** beside the four other lists: one line for each reported plan, « À examiner » (the oldest report first), « Décidés », « Tous », with why it was reported and since when. « À traiter » says how many wait. A closed plan can be reported and waits there like an open one, since its page is still public.

**One plan.**
- What everyone sees of it, in W04's order, with the way to its public page, unless it was removed.
- The product's photographs aren't shown again: they are the catalogue's own, and the public page has them.
- The offers made to it (beside a decision five at most, those that still take buyers first, and the way to them all), each opening its page in Studio (S06), which says in return which Plans d'achat it answers, for the roles that may open them: finance reads S06 and not these.
- The account behind it by its masked reference, as on a reported request (T13). Nobody who joined is named, nor their zones: counts alone.
- From « Signalements »: the reports, why, what was added, when, never who (T9); then the decision, or what was decided, by whom, when and why. From « Activité du marché », when a report waits: one line that leads there.

**What an administrator decides,** once somebody reported the plan; support reads (FQ71):
- **« Garder le plan »** settles the reports read on the page and changes nothing for anyone.
- **« Retirer le plan »**, for good. Said before, in plain words: nobody finds it or joins it any more; those who joined read « Plan retiré »; its link says the page is no longer available; no shop can answer it; the shops' offers don't change and still take buyers.

Each is one choice, a reason, a check, one command per press (T54). It's keyed by the plan, as a request's decision is, and names the reports it settles. It's refused when a report came or was decided meanwhile, or the plan was removed; never because somebody joined or a shop answered, which would stop every decision on a busy plan. No timed preview, unlike a request's: no figure changes the choice. What its creator reads in the app follows FQ74's default for a removed request.

**A plan nobody reported can't be removed from Studio:** the Studio specification asks for no new enforcement right (§8.4). Whoever sees a bad one reports it from the app, then decides, as for what a shop says of its products (`docs/plans/stage-6-shop-details.md`).

**A reported plan stays visible until that decision** (FQ186, the founder, 2 January 2027).

### The words elsewhere in Studio

Each comes the day the contract brings it, in whichever branch is open, and never before the server says it:
- **S06:** a Plan d'offre that answers a Plan d'achat says which, with the way to it.
- **S01, S02:** how many open Plans d'achat a zone's closing, a product's archiving or a merge touches (`open_buying_plans`). As the api lane's plan has it: a closed zone leaves the plan's zones, and nobody can join once none is left; an archived product takes nobody new and no new offer; a merged one goes on as what it became.
- **S14:** what turning « Plans d'achat » off stops: nobody starts, joins or answers one; what exists can still be read, left and closed, and its offers go on. Today: « Les nouveaux Plans d’achat seront suspendus. »
- **S13:** nothing. Guided creation waits for a later stage (FQ182).

## 4. The slices, in order

One branch and one pull request at a time, each built on the contract's mock, then read against the api lane's server before `dev`. Slice 4 went before slice 3, which waits for the reports and the removal on `dev`: a page that isn't told how many Plans d'achat a change touches says nothing of them. The server slices named here are the api lane's draft's; its plan, `docs/plans/stage-7-api.md`, has the last word.

| # | Branch | What | Needs (api) | Done when |
|---|---|---|---|---|
| 1 | `web/st7-plan` | This plan, ADR-116, FQ186 | | The founder's approval |
| 2 | `web/st7-public-plan` | **W04 and its picture** | The contract (`api/st7-contract`); on `dev`, the public read (`api/st7-plan-lists`) and the offers (`api/st7-answers`) | Section 6's tests; the founder's approval of the picture, on the slice's card. Then the app lane is told that « Partager » may send the link |
| 3 | `web/st7-studio-plans` | **S05:** the two lists, one plan, the decision; « À traiter »; S06's line | The contract; on `dev`, the reports and the removal (`api/st7-moderation`). It merges after them, so that no page says « indisponible » | No member, no zone choice and no reporter in any answer a page accepts; one command per press |
| 4 | `web/st7-plan-words` | **The words elsewhere:** S01, S02, S14, unless slices 2 and 3 took them | Each field or name | Each new word in French; none shown as unknown |
| 5 | `web/st7-dev` | **Everything on `dev`,** beside the app's tries: the television's example with its sample buyers | The sample members | 47, three offers and the zones read the same on W04, its picture, the app and S05, and what that finds corrected |

What the founder reports on an earlier page comes first, in its own branch.

## 5. States

At 1280, 390, 320 and 200 % text, with axe and the keyboard; W04 also without a script. Each is a row of the inventory, added or filled by its slice.

- **W04:** Plan; Une personne; Neuf ou d'occasion; Aucune proposition; Beaucoup de propositions; Beaucoup de zones; Pas de photo; Impossible à rejoindre pour le moment; Sans nom (a plan ended long ago, or the account deleted); Clôturé, with offers that all take buyers, with one that does among others, with none that does, and without an offer; Partager; Indisponible; Bureau. Its missing page is the site's.
- **The picture:** open, without an offer, impossible to join, closed, a long product name with a long first name.
- **S05:** each list in its choices, and empty; a plan read from the market; a reported plan; a reported plan already closed; support's reading; Garder and Retirer, before, checked and recorded; one already removed; changed meanwhile; no answer; a plan that isn't there; a role that may not; the server that doesn't answer.

## 6. Tests

- **Private stays private** (T9, T12, T13): a member's name, a member's zones, a count by zone, a reporter, a buyer's private request with its budget and a phone number, all planted in the mock's answers, reach neither W04, its data and its picture nor S05. A visitor's cookies and headers are never sent on.
- **Wanting isn't paying:** the wanted price is always beside « Prix souhaité » and never in the plan d'offre's price component; « intéressés » and « pièces réservées » never in one sentence or one sum.
- **Nothing is written** by opening the page, its picture or its share sheet (T16).
- **True sentences:** nothing invites to join when nobody can, on the page or in its picture; the link's description never does; the sentence over a closed plan's offers counts those that still take buyers; « Simulation » whenever an offer runs on the simulated partner.
- **Links** (T7): an unknown, a removed and a malformed address give the same page, byte for byte but for its nonce.
- **Order** (T73): the offers as the server gives them, none put forward.
- **An answer that contradicts itself** (a closed plan one can join, more offers in the list than in the count) is refused rather than half shown.
- **Studio** (T6, T54): who reads and who decides, from the contract's own roles; the same key after a cut; a decision refused when a report came meanwhile, and not when somebody joined; no decision offered on a plan nobody reported; no way to these plans from S06 for finance.

## 7. Risks

- **R1. A wish taken for a price.** Someone sees « 110 000 F CFA » in a conversation and believes a shop sells at it. Hence the label in the same glance, in the picture too, and the number of offers beside it.
- **R2. A person's name in a conversation.** WhatsApp keeps a picture after the plan is closed or removed. The name is the one its creator agreed to show to everyone; the picture has nothing else of them. To take the name out of the picture, the founder only has to say so on slice 2's card.
- **R3. A link that doesn't open the app** before Stage 5: the sentence of point 6, tried by the founder on a real conversation.
- **R4. Studio's pages too heavy.** Every new sentence that only the server writes goes in the file the browser never downloads (`strings/studio.pages.json`); the 206 KB stay (T52).
- **R5. Removing a plan on `dev`** can't be undone: on a sample plan, with the founder's own yes and a `dev` claim.

## 8. The other lanes

- **api:** what this plan reads is in a note given to that thread on 2 January 2027, and agreed the same day: two public reads, the plan (`getBuyingPlan`) and the offers made to it (`listBuyingPlanProposals`, by page, with how many there are), nothing in them of who asks; that it was reported is said to Studio alone; Studio's lists, a page and one decision; a report anyone signed in may send but the plan's creator; a count for « À traiter ». Asked since: that neither a new member nor a new offer moves the version a decision is checked against.
- **app:** the same words in the same order on both sides, and a quiet « Signaler » on the plan's page, without which Studio's list stays empty.

## 9. What's needed from the founder

1. This plan's approval. FQ186 and the other lanes' questions were answered on the api lane's card of 2 January 2027, 04:08 UTC: « Yes, these eight », every default.
2. On slice 2's card: the picture, beside the template.
3. Once it's on `dev`: one link sent on WhatsApp, to see its picture and open it.

## 10. What stays outside

Joining, or anything else written, from a web page (T16); a link that opens the app, and the stores' (Stage 5); a directory of Plans d'achat or a search on the web; appeals and sanctions against a buyer beyond what Studio has today.
