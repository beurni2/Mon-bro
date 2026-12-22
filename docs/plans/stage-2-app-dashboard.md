# Stage 2, app lane, slice 8d: Espace Pro's Accueil (M04)

Part 8d of slice 8 (`docs/plans/stage-2-app-pickup.md`, "Four parts, four PRs"; `docs/plans/stage-2-app.md`, slice 8), on `app/st2-pro-dashboard`, from `main` at `bd5acfd` (PR #264 merged). It also pays slice 8b's follow-up: the variant and the condition on Ventes' cards, which the api lane's PR #198 made possible.

## Sources

- spec §18 (Espace Pro, the staff's roles: Caisse confirms pickups alone; Finance reads money, none of the branch's day), spec §14 (the counter: the reference finds the order, the buyer shows the code last), spec §22 (first use, errors, offline).
- ux §16 (M04: "upcoming pickups, operational exceptions and unhandled requests" first, then the commercial actions; "Respect branch staff permissions"), ux §01 (Espace Pro's five tabs), ux §04 (plain words, one action per panel).
- The known differences KD11 (pickups, exceptions and unanswered requests before the commercial actions; the tab bar) and KD15 (the products' names in capitals) in `design/reference/INVENTORY.md`.
- The contract (`packages/contracts/src/operations/counter.ts`): `getBranchDashboard`, `BranchDashboard` (`branch`; `pickups_due`, `on_hold`, `stock_exceptions`, `unanswered_leads`, `offers_to_reconfirm`, each absent without its right; `server_time`), counts alone, naming no buyer; `BranchPurchaseSummary.product` (`OfferProduct`, from PR #198).
- Frames: handoff 0's F19 (`design/reference/screens/M04-tableau-de-bord.png`), handoff 2's F12 and F49 (`M04-rien-a-traiter.png`, `M04-rien-a-traiter-200.png`), handoff 3's part 2 F01 (`M04-caissier.png`) and F30 (`M16-a-remettre.png`, the card's line).
- T2 (server time at read), T6, T7 and T20 (the role's rights, checked by the server at every read), T8, T9, T13 (no budget, no buyer, no code), T47 to T53.

## Where it lives

- `src/api/dashboard.ts`: `shopCounts` (the whitelist of what the phone keeps: five counts, each a number or null, and the server's time), `branchDashboardQuery`. Its guard is `isBranchDashboard` (`src/api/shapes.ts`): a count is a whole number of 0 or more, or absent.
- `src/api/keys.ts`: `keys.branch(id, "dashboard")`, kept on the phone for reading offline (T52). The cache's buster, « 8 » since slice 8.6e, already drops the purchases kept without their product's words.
- `src/pro/homeWords.ts`: `todosOf`, `someUnread`, `homeViewOf`, `readsEverything`, `countsReadAt`.
- `src/pro/fresh.ts` `useReadOnReturn`: a branch's list read again when its tab shows anew, once its copy is old. Ventes and Réservations already did; Demandes, Offres and the stock now do.
- `src/pro/HomeFlow.tsx` (`ProHome`) holds the reads and the ways out; `src/screens/ProHome.tsx` (`Dashboard`, `CounterDashboard`) only draws. `app/pro/accueil.tsx` opens it.
- `src/api/purchases.ts` `shopPurchase`: `attributes` and `condition` beside the title; `src/pro/counterWords.ts` `productLine`, one line for Ventes' cards, Accueil's and M17.
- `src/pro/CounterFlow.tsx` `SalesHome`: Ventes' filter now comes from the address (`?filtre=held`), so a line of Accueil opens the right one.

## The screens

- **M04 / Tableau de bord (F19).** « Tableau de bord », « À traiter », then one line for each thing that waits, with how many: « Retraits en attente · 2 » (Ventes, « À remettre »), « Ventes contestées · 1 » (Ventes, « Contestés »), « Exceptions à vérifier · 1 » (Boutique's stock), « Demandes sans réponse · 3 » (Demandes), « Offres à reconfirmer · 1 » (Offres), and « Dernière actualisation » by the server's time. Then « Actions commerciales » with « Répondre aux recherches ».
- **M04 / Rien à traiter (F12, F49).** When every count the role reads is 0: the panel, and « Dernière actualisation » by the server's time.
- **M04 / Caissier (F01).** For someone whose only task there is the counter: the role, « Votre comptoir », « Retraits à remettre » with the next three purchases as Ventes draws them (F30's card), « Vérifier un retrait » and « Ouvrir le comptoir », then « Voir les ventes de la boutique ».
- **Finance.** Holds none of the five rights: « Rien à traiter pour le moment » without F12's line (which names what this person won't see), no action, and nothing is asked of the server.
- **Offline or failed with a copy kept:** the counts or cards kept, under the stale panel with the time of the last refresh. **With none kept:** the panel « hors connexion » or « indisponible » with « Réessayer »; the commercial actions stay, since they are ways to other pages. **First read:** « Chargement… ».
- **« Revenir à mes achats »** stays under both, as before: the frames draw no way back to the buyer's side but Android's Back, and iOS has none.

## The rules the code follows

- **A line shows only above zero and only for a right held now (T20).** The server leaves out a count the role can't act on; the app checks the right again on the copy it kept, so a copy from before a role changed shows no more than the role allows.
- **Which view** comes from the rights, not from a role's name: a right to answer requests or adjust stock reads the dashboard; the counter's right alone reads « Votre comptoir »; neither reads Finance's.
- **Fresh each time it's looked at.** Tabs stay mounted, so the counts are asked again whenever Accueil comes back in front (a read under way isn't doubled). A line reads the list it opens again with it, so the list is never from before the count beside it.
- **« Rien à traiter » is said only of counts that were read.** A right given while the page is open has no count in the copy: it's read at once, and until it's there the page says « Chargement… », or why the read stopped.
- **Where Back leads after a line.** Each tab keeps its own pages (ux §01): a purchase or a request left open in the tab a line opens is still beneath the list, and Android's Back returns to it, read afresh and with no code typed, then to its list. Every link of the app from one tab to another does the same.
- **A right lost** takes its lines at once; once none of the three is held, the copy itself goes (`src/api/cache.ts` `NEEDS`).
- **Nothing private.** Counts and Ventes' card fields alone, no buyer, code or budget: neither on screen nor in what the phone keeps, and nothing in an accessibility label that isn't on the line.
- **A branch lost** (its access taken away while the page is open) is handled as everywhere in Espace Pro (`useLost`): the context is read again and the page leaves it.

## Differences from the frames, and why

- F19's lines carry no number, and it draws three whatever waits. Here each line has its count, and a line with nothing isn't drawn: F12 is F19's page with none. F12's « Dernière actualisation » is under the lines too (T52: a copy kept says when it was read).
- Two lines are added: « Ventes contestées » (the board F32 draws has no other way to be noticed) and « Offres à reconfirmer » (T26: the buyer changed the request since, and the offer answers its old version until the shop reconfirms it). The contract counts both.
- « Créer un Plan d’offre » and « Confirmer mes Prix du Jour » come with Stages 6 and 3, which build them.
- F12's line is said only to someone who'll see all three things it names.
- F01 says « Saisissez le code présenté au comptoir pour votre boutique. » The counter asks for the reservation's reference first and the code last (spec §14; slice 8b), so the line says so.
- F01 draws one purchase; up to three are shown, the soonest deadline first, and the rest are in Ventes.
- F01 and handoff 3's D2 draw three tabs for a cashier. Ux §01 lists five and hides none by role: five stay, and Offres now answers « Accès aux offres refusé » to a role that can't answer requests, as Demandes does (FQ104).
- F30's line « Taille M · quantité 1 » now names the variant's card attributes and the condition: « 43 pouces · Smart TV · Wi-Fi · Neuf · quantité 1 ». M17's line is the same one.

## New words (for the PR)

« Ventes contestées », « Offres à reconfirmer », « Retrouvez la réservation par sa référence, puis saisissez le code présenté au comptoir. », « Accès aux offres refusé », « Les offres sont traitées par les rôles qui peuvent répondre aux recherches. » The others are the frames' own: « Retraits en attente », « Exceptions à vérifier », « Demandes sans réponse », « Votre comptoir », « Retraits à remettre », « Vérifier un retrait », « Voir les ventes de la boutique ».

## Tests first

- `tests/home-words.test.ts`: the five lines in order, none at zero, none without its right (on a copy that has the count); the view for each set of rights; when F12's line is true; the last refresh, short on screen and whole when heard.
- `tests/pro-home.test.tsx`: the lines and where each leads; the counts asked again each time Accueil shows; nothing to do; a cashier's page, its ways out and its empty state; Finance asks for nothing; offline from the copy kept; a failed first read and « Réessayer »; what the phone keeps.
- `tests/api-shapes.test.ts` (the contract's own examples pass the guards; a purchase without its product doesn't), `tests/api-cache.test.ts` (kept, by the whitelist), `tests/counter-words.test.ts` and `tests/counter.test.tsx` (F30's line; the filter from the address, kept by « Revenir aux ventes »), `tests/offers.test.tsx` and `tests/pro.test.tsx` (Offres refused without the right), `tests/screens.test.tsx` and `tests/lab.test.ts` (the Lab's states).

## The Lab's states

`M03-acces-refuse-offres`; `M04-tableau-de-bord` (F19), `M04-tableau-de-bord-complet`, `M04-rien-a-traiter` (F12, F49), `M04-hors-ligne`, `M04-indisponible`, `M04-chargement`, `M04-finance`, `M04-caissier` (F01), `M04-caissier-bas`, `M04-caissier-rien`, `M04-caissier-hors-ligne`. Those without a frame go in the next handoff.

## Not in this part

- Any push or badge on a tab: Stage 5 (T61).
- Studio's review notices for the shop (S13's messages): the slices that own them.

## After the independent review

A fresh reviewer read the diff against the sources and ran throwaway tests. One must fix: Demandes, Offres and the stock kept an earlier visit's list, so « Demandes sans réponse · 1 » could open « Aucune demande pour le moment »; the lists are now read again with the line, and when their tab shows anew. Five should fix: « Rien à traiter » said of a count never read; Ventes' filter lost by « Revenir aux ventes »; what Back does after a line, now tested and written above; counts shown with no time while they're read again; two wrong facts in this plan. Nits: the counts leave the phone once no right to them is left; two comments; four missing tests (the cashier offline, their first read stopped, a right given meanwhile, Back after a line).

Kept as it is: the owner's « Réessayer » waits for the connection when the phone says it has none, as in Demandes and Offres; only the counter's own pages ask whatever the phone says (slice 8b).
