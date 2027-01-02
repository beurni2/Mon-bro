# Stage 7 plan: Plans d'achat and sharing → Gate C

Written on 2 January 2027 and kept by the api lane, as `docs/plans/stage-6.md` is. The founder, 2 January 2027, 02:33 UTC: "You can start stage 7 now".

**Plan first.** No build starts before its lane's plan has merged, on the founder's approval of that plan.

**No real money** (T44). Everything runs with the simulated partner, on `dev`, and says so.

## 1. The three plans

| Lane | Plan | Scope |
|---|---|---|
| api | `docs/plans/stage-7-api.md` | The Plan d'achat, its members and their zones, the shops' counts, the answers, paying from a plan, moderation; ADR-110 to ADR-112; FQ178 to FQ183 |
| app | `docs/plans/stage-7-app.md` | B15's second side, B32 to B34, Accueil's line, M23; ADR-114; FQ184, FQ185 |
| web | `docs/plans/stage-7-web.md` | W04 and its share image; S05; the words of S01, S02, S06 and S14; ADR-116; FQ186 |

## 2. What is settled for the three

The questions of the three lanes were asked of the founder together, on one card of 2 January 2027. They and their answers are in `docs/QUESTIONS.md`: FQ178 to FQ183 with the api's plan, FQ184 and FQ185 with the app's, FQ186 with the web's. The rules the lanes share:

- « Acheteurs intéressés » counts people, never pieces, and never stands beside « pièces réservées » as if the two could be added (T28, T29).
- A plan's price is « Prix souhaité »: nobody sells at it.
- Joining asks where the buyer can collect. Nothing else.
- One address of a shop, one answer at a time to a plan: a new Plan d'offre, or the one it already runs.
- Nobody reads who joined, or where each can collect (T12).
- Seven days after a plan's end, or once none of its offers is open any more if that's later, it leaves the lists of those who were in it, and its creator's first name goes. Its page stays (T16).

## 3. The order across lanes

The app and the web build on the contract's mock, and every page stays on it until the switch `buying_plans` is turned on, on `dev`, by the founder's own yes, once slice 6 is there. The api lane tells the coordinator each time a slice has merged and deployed.

| api slice | App | Web |
|---|---|---|
| 2. The contract and its mock, whole | everything, on the mock | everything, on the mock |
| 3. Starting, joining, zones, leaving, closing | B32, B33 | |
| 4. The lists, the public page | B15, Accueil | W04 and its image |
| 5. The shops' side, the answers | B34, then M23 | |
| 6. Paying from a plan | B34, B17 | |
| 7. Moderation | « Signaler » | S05, S06, S01's and S02's previews |
| 8. Sample members on `dev` | the tries | the tries |

- The app's page for shops comes last of its own, so no shop answers before the app can ask a buyer for the missing zone (T18).
- Before slice 6, a buyer could pay a shop outside their zones without being asked. That's why the switch waits for it; where real buyers are, it waits for slice 7 too.

## 4. What the founder tries on `dev`, at the end

| Try | Test |
|---|---|
| Start a plan for a product; the one that exists is shown first | P01, UX04 |
| Join it from a second phone; twice is once | P01, P04 |
| Answer it from Espace Pro, with a new Plan d'offre, then with one already running | P02, P07 |
| Read, as the shop, how many can collect there | UX13 |
| Open an offer outside one's zones, add the zone, go back without paying: 19 becomes 20 of 47 | P03, UX13 |
| Pay a deposit: the offer's own count moves, the plan's doesn't | P03, P04 |
| Close the plan: nobody joins any more, the offers go on | P06 |
| Open the plan's page on the web, from WhatsApp | W04 |
| Report it, then remove it in Studio | S05 |

## 5. Freezes

None is known.

## 6. What's needed from the founder

- The three plans' approval.
- Later, each on its own card: the switch `buying_plans` on `dev`, and the sample members.

## 7. What stays outside Stage 7

**Gate C itself.** It's held on store builds, with a push and a WhatsApp link that opens the app, which are Stage 5's, put off on 25 December 2026. Stage 7 ends in the tries above; Gate C comes once Stage 5 is built.

Also outside: guided creation and search (ADR-110), a real partner (FQ21).
