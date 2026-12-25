# Stage 3 plan: Le Prix du Jour, alerts, favourites and savings → part of Gate B

Written on 24 December 2026 by the api thread, which keeps this index as it keeps `stage-2.md` and `stage-2a.md`, once the founder chose « Start Stage 3 now » on the project chat's card (01:20 UTC). The scope is `docs/MILESTONES.md`, Stage 3. The exit: "Debby sees a fresh price expire, gets a private answer and can distinguish it from a public quote." Each lane's slices, tests, risks and needs are in its own plan; this index holds what crosses lanes.

**Plan first.** No Stage 3 build starts before its lane's plan has merged, on the founder's approval of that plan. What remains of Stage 2A (the language model's test on all 750 sentences, and what it corrects) and of Studio's redesign goes on beside it and comes first where the two meet.

**Who edits this file:** the api thread. Each lane edits only its own plan; a change here goes through the coordinator.

## 1. The three plans

| Lane | Plan | Scope |
|---|---|---|
| api | `docs/plans/stage-3-api.md` | The packs followed; the shop's prices and their confirmation; the comparison; inquiries and private answers; reserving at a price; alerts, favourites, savings; Studio's checks; the guidance's two modes |
| app | `docs/plans/stage-3-app.md`, in its own pull request (`app/st3-plan`) | B10, B11, B12, B25, B26, B27; M08, M09; the prices on Accueil (B04) and on the shop's page (B31); reserving at a price (B22); the stage's questions, FQ108 to FQ116, for all lanes; design handoff 6 |
| web | `docs/plans/stage-3-web.md`, in its own pull request | S02's followed packs, S05's checks of sampled prices, the prices on a shop's public page (W03); the questions on Studio's checks |

## 2. The order across lanes

The app and web lanes build on the contract's mock, from the api lane's two contract slices, so nothing waits for a route. A flow moves to `dev` once the api slice that serves it has merged and deployed; the api lane tells the coordinator each time.

| api slice (in order) | On `dev` it serves | App screens | Web screens |
|---|---|---|---|
| 2a. Contract, part 1 | (the mock) packs, prices, the comparison | M08, B10, B11, B04, B31 | S02's followed packs, W03 |
| 2b. Contract, part 2 | (the mock) the rest | B12, M09, B22, B25 to B27 | S05 |
| 3. Followed packs | Studio follows a pack, or stops | | S02 |
| 4a. The shop's prices | The price list, the confirmation | M08, M04's line | S02's counts of prices |
| 4b. The comparison | The comparison, the list of packs, the storefront's prices | B10, B11, B04, B31 | W03 |
| 5. Inquiries | Demander le prix, the private answer | B12, M09 | |
| 6. Reserving at a price | The two new sources of a reservation | B11, B12, B22, M12 | |
| 7 to 9. Alerts, favourites, savings | Each its own | B25, B26, B27 | |
| 10. Studio's checks | The day's draw, a result, a withdrawal | M08's withdrawn price | S05 |
| 11. The guidance | Words and voice, on the test adapter | B10 | S13 and S14 gain a mode and a switch |

**S02's followed packs come before M08 on `dev`:** a shop's list holds only packs Studio follows. Until the web lane's page is there, the api lane's sample data follows a few.

## 3. Freezes

Each CI-configuration PR goes up alone, under a freeze the coordinator declares (T58). One is known: the app lane's `app/st3-lab-room`, which gives its screenshots room. The api lane needs none.

## 4. Gate B's evidence

Gate B closes Stages 3 and 4 together. From this stage, the founder checks on `dev`, with the dev clock:

| Check | Test | api slice | Screens |
|---|---|---|---|
| A price confirmed at 9 h counts until 8 h 59 min 59 s the next day, and « Demander le prix » takes its place at 9 h | A06; UX03 | 4a, 4b, 5 | M08, B11 |
| Another brand, grade or pack never joins the range | CAT-07 | 4b | B10, B11 |
| Two buyers ask, the shop sees one line and answers Debby alone; Ben reads nothing of it | A07 | 5 | M09, B12 |
| A guest opens a price, signs in and reserves it | A01 | 6 | B11, B22 |
| An alert and a favourite hold nothing and ask nobody | A12 | 7, 8 | B25, B26 |
| A saving counts once, against dated evidence | A13's first half | 9 | B27 |

A13's other half, a refund that corrects a saving once, comes with Stage 6, where a purchase is first paid through the partner (`docs/plans/stage-4.md` section 5; this index put it in Stage 4). Nothing in Stage 3 undoes a purchase once it's collected.

The report carries Stage 2A's evaluation too (`docs/plans/stage-2a.md` section 4).

## 5. What's needed from the founder

| # | When | What | Lane |
|---|---|---|---|
| 1 | Now | **The three plans,** each approved in its own thread. With the api lane's: **ADR-071** (the order in which this stage's records are locked) and **ADR-072** (one kind of reservation, whatever it was made from) | all |
| 2 | With the app and web plans | **The stage's questions,** each with a default that stands until answered | app, web |
| 3 | When the app lane's handoff is ready | **Design handoff 6,** pasted into Claude Design, the export attached in the app thread | app |
| 4 | Once slices 3 and 4a are on `dev` | **Open Le Prix du Jour for Ouagadougou** in Studio's switches (S14), where it's off until then; **choose the packs to follow** (S02); then confirm a few prices from their own shop | web, app |
| 5 | As each flow reaches `dev` | **Try it,** with the steps in each PR | all |

Nothing to add in GitHub, Fly, Supabase, Expo or Cloudflare for this stage.

## 6. What stays outside Stage 3

- Any push or SMS: the lists and counts show what's new, and Stage 5 sends (T61).
- An alert met by a Plan d'offre's tier (Stage 6), and plans among favourites (Stages 6 and 7).
- Price history for buyers, prices per kilo or litre, public shop listings, and anything of Trouve-moi ça or Les bons plans beside a price (T62, T66).
- Used goods in Le Prix du Jour (FQ108's default).
- The AI in a shop's price list, unless the founder asks for it: ai §8.3 allows it and doesn't ask it, and the app lane's plan puts it to them.
