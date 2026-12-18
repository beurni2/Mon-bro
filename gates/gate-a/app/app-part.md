# Gate A: the app lane's part

This part covers `main` at `8b8c1c5` (PR #202, merged at 08:51 UTC on 18 December 2026). The app lane wrote it in the thread "Run Stage 0 app lane", after you passed Gate A at 16:29 UTC that day.

It covers the "app" lines of Stage 2 in `docs/MILESTONES.md`, on the buyer's side and on Espace Pro's:
- **The buyer:** Trouve-moi ça from the catalog (B05 to B09), reservation (B22), the pickup code (B23) and the receipt with its review (B24).
- **Espace Pro:** Mes produits (M07), Demandes (M05), Offres (M06), the stock (M11), Ventes (M12, M16) and the counter (M17).

## In short

- **Built and merged:** 44 Stage 2 pull requests, from #81 (the plan) to #202 (the receipt). You approved each one at its head.
- **Every Gate A check has its screens.** Section 1 has one row per check, with its pictures and the steps you were sent for `dev`.
- **Nothing private stays on the phone where it shouldn't.**
    - The budget appears only on the buyer's own screens. No Espace Pro screen has a place for it.
    - The pickup code is never saved on the phone.
    - What the phone keeps offline is a fixed list of the account's own data.
    - A request a branch may no longer read leaves the screen and the phone.

    Details in section 2.
- **Each write happens once.** A retry after a lost answer uses the same key, so the server acts once (section 3).
- **The tests pass on `main` at `8b8c1c5`** (section 4):
    - 2 010 app tests in 69 suites;
    - the type check, the lint and the copy lint;
    - the Expo Go check, which proves the app uses only modules Expo Go already contains;
    - the release check, which proves the Lab is left out of store builds.
- **The screens:** 368 Lab states, each shot at 390 points, at 320 points, and at 390 with 200 % text. That is 1 104 screenshots on Android's emulator. Each state with a final frame has a picture of the frame beside the build.
- **On `dev`:** `main`'s Expo Go preview at `8b8c1c5`, on the API deployed to `dev` at 09:41 UTC (section 5).
- **Not shown here (section 6):** your own tries on a phone, Android phones, store builds and push, and the app's remaining Stage 2 slices.

## 1. The Gate A checks, screen by screen

These are the checks of `docs/plans/stage-2.md` section 4.
- **The pictures** are the `app` workflow's screenshots on `main` at `8b8c1c5`, each beside its final frame where one exists. They follow section 7.
- **The steps** are the files in the project's `app/dev-tries/` folder, sent to you as each flow reached `dev`.

| Gate A check | The app's screens (Lab states) | PRs | Your steps |
|---|---|---|---|
| Ben's television request, with a private 150 000 F budget; the shops see it without the budget (A03, UX02) | B05 / Résultats: the catalog's product. B06 / Étape 1: the quantity, the budget and the details. B07 / Recherche publiée: the zones and the shops counted, without the budget. B08: the request and its commands. M05 / Liste and Détail: the shop's view, with no budget | #111, #116, #119, #122, #125, #129, #147, #150 | `requests-on-dev.md`, `demandes-on-dev.md` |
| A shop with only an electronics product, or a 32″, a television of unknown Wi-Fi or a used-only one, sees nothing; a branch with the 43″ Wi-Fi in Ben's zone sees it (CAT-01 to CAT-03) | M07 / Variante et état: a registration's variant, condition and availability. M07 / Mettre en pause. M05 shows only the requests the API lists for the branch. A request the branch loses leaves the list | #98, #101, #147, #154 | the api part's section 5, steps 1 to 7 |
| A pending submission grants nothing (CAT-04) | M07 / Produit proposé and En revue: a missing product proposed from Mes produits, with consent. Studio's decision is the web part's | #137 | the api part's section 5, steps 8 to 11 |
| Two shops' private offers, compared on equal terms (A03) | M06 / Rédaction and Aperçu acheteur: one branch's private offer, and what the buyer will see. B09 / Comparer and Offre: the offers in the order received, the same fields on every card, and the conversation with each branch | #157, #160, #165, #171, #173, #175 | `offers-on-dev.md`, `offers-compare-on-dev.md`, `conversations-on-dev.md` |
| The last unit reserved, while a second attempt loses with a clear message (A08) | B22: the review before reserving, then B22 / Rupture de stock (F42): the units gone, how many are left, and the way back to the other offers. B22 / À retirer. M11: the reserved units. M12: the branch's reservations | #162, #166, #178, #182, #185, #193 | `reserve-on-dev.md`, `my-reservations-on-dev.md`, `shop-reservations-on-dev.md` |
| The counter handover with the buyer's code: a wrong branch or code refused, a repeat returning the same receipt (A10, UX09) | B23 / Prêt à retirer: the code. M16: Ventes. M17 / Comptoir, then each outcome: Code invalide, Mauvaise boutique, Déjà remis (the recorded receipt), Remise confirmée | #168, #191, #196 | `pickup-on-dev.md`, `counter-on-dev.md` |
| The receipt | B24 / Payé en boutique: what was paid at the counter, apart from online. B24's review: five scores, once per purchase | #202 | `receipt-on-dev.md` |

## 2. Nothing private stays on the phone where it shouldn't

The app's half of these rules. The API's half is in the api part.

- **T8, the budget stays with the buyer.** Only the buyer's own screens show the budget: B06, B07's preview and « Modifier ma recherche ». B07 counts the shops without it. No Espace Pro screen has a place for a budget. The tests that hold this:
    - M06, `tests/offers.test.tsx`: "an offer above the buyer's budget reads exactly like one within it, sent and afterwards (T8)";
    - B09, `tests/compare.test.tsx`: "an offer above the budget reads as not there, exactly like one that isn't the buyer's (T7, T8)";
    - B07, `tests/publish.test.tsx`: "Publier ma recherche sends the request once, with its budget there alone".
- **T9, every answer is read field by field.** Each guard in `src/api/shapes.ts` accepts an answer only in the contract's shape. Each `own…` function then copies only the fields the screen shows, so nothing else reaches the cache or the screen. `tests/api-shapes.test.ts` checks each guard against the contract's own examples.
- **T13, the pickup code.**
    - B23, `tests/pickup.test.tsx`: "the code is never kept on the phone, and once B23 closes nothing in memory holds it (T13, FQ50)".
    - At the counter, `tests/counter.test.tsx`: "another tab chosen forgets the code and the tick (T13)" and "another branch chosen starts the counter afresh: nothing typed carries over (T13)".
    - A phone number written in a review is refused (`tests/receipt.test.tsx`).
- **T7, what you may not see reads like what doesn't exist.**
    - "a reservation that isn't the buyer's, or isn't there, reads the same (T7)";
    - "another buyer's purchase, or none, reads as gone (T7)";
    - at the counter, "a wrong code reads the same whatever its cause, names no other order, and stays to correct (T25)".
- **T20 and T65, a branch sees only its own demand.** In `tests/leads.test.tsx`:
    - "each refresh replaces the kept copy: a lead the server no longer lists leaves the screen and the phone (T65)";
    - "a role that no longer answers requests keeps no lead on the phone, even still at the branch (T20)";
    - "an answer naming another branch's lead is refused: nothing of it is shown or kept (T20)".
- **What the phone keeps offline** (`tests/api-cache.test.ts`):
    - "PERSISTED lists whole key shapes: the account's own lists and the market's, never a whole kind";
    - "only PERSISTED shapes are dehydrated: never an upload's signed URL, a branch's signed read URL, a search, or a query with no data";
    - the `purgeLostAccess` tests, which remove a branch's leads, reservations and purchases once a role loses the right to them.
- **ai §18.2's sixth item, the screens' half.** The buyer's offer cards state facts only: no badge, no summary, no preferred shop and no « Ce qu'il faut savoir ». No such words exist in `strings/buyer.json`. The test is `tests/compare.test.tsx`, "B08 opens Comparer les offres: receipt order, the same fields on every card, none above the budget".

## 3. Each write happens once (T54)

Every command the app sends carries an idempotency key (`src/api/commands.ts`, `useCommand`). The key is made at the first send and kept until an answer comes back, so a retry can't act twice. Words that change take a new key. The tests:
- **Publishing a request:** "a retry goes under the same key, and its answer reads as Envoi en double".
- **Reserving:** "a lost answer is retried with the same key, and the server makes one reservation (T54)".
- **At the counter:**
    - "handed over but the answer lost: « Vérifier la vente » shows the recorded receipt, and nothing more is sent";
    - "one handed over meanwhile answers with its recorded receipt (STATE_CONFLICT)".
- **The review:**
    - "a lost answer keeps the key, so the retry publishes once; a changed review takes a new key (T54)";
    - "a second press while the first is on its way sends nothing more; published, it is said once".

## 4. Tests and screenshots on `main` at `8b8c1c5`

- **`ci`** ([run 50260529552](https://github.com/beurni2/Mon-bro/actions/runs/50260529552)), job "node" ([`logs/ci-node-8b8c1c5.txt`](logs/ci-node-8b8c1c5.txt)):
    - the app's type check;
    - `test:app`: 2 010 tests in 69 suites passed, in 69 s;
    - the export of the Android and iOS bundles, the Expo Go check and the release check.

    The run's first attempt failed in the database job, on an api test. A pickup code in a test log matched by chance inside a timestamp. The run passed when re-run once. The api lane's PR #203 fixed that check.
- **`app`** ([run 50260529517](https://github.com/beurni2/Mon-bro/actions/runs/50260529517)), green. It took 1 104 screenshots of 368 states on `evidence`, under [`main/8b8c1c5/app/`](https://github.com/beurni2/Mon-bro/tree/evidence/main/8b8c1c5/app). There is a contact sheet per screen family at each size, and a `beside-*.jpg` picture of each state with a final frame, frame and build side by side.
- **The design.** Of `design/reference/INVENTORY.md`'s 443 app states, 311 are built:
    - 146 from their final frame;
    - 165 from handoff 3's components, each marked so, and listed for the next design handoff.

    The others are later stages' states, or Stage 2A's.

## 5. On `dev`

- **The API:** `main` at `8b8c1c5` is on `dev` since [`deploy-dev` run 50260529480](https://github.com/beurni2/Mon-bro/actions/runs/50260529480), green at 09:41 UTC on 18 December.
- **The app:** `main`'s Expo Go preview at `8b8c1c5` ([`app-preview` run 50260598008](https://github.com/beurni2/Mon-bro/actions/runs/50260598008)):
    - paste `exp://u.expo.dev/0c8f1bd7-f51e-4fc9-89b1-7199dea92776/group/3c191962-45a4-43fa-ae3e-8dc5d52c2aa5` into Safari;
    - or scan https://qr.expo.dev/eas-update?projectId=0c8f1bd7-f51e-4fc9-89b1-7199dea92776&groupId=3c191962-45a4-43fa-ae3e-8dc5d52c2aa5.
- **Your steps**, in the project's files under `app/dev-tries/`, in the order each flow reached `dev`:
    - 14 December: `requests-on-dev.md`, `demandes-on-dev.md`;
    - 15 December: `offers-on-dev.md`, `offers-compare-on-dev.md`;
    - 16 December: `conversations-on-dev.md`, `report-on-dev.md`, `conversations-list-on-dev.md`, `lead-thread-on-dev.md`;
    - 17 December: `reserve-on-dev.md`, `my-reservations-on-dev.md`, `shop-reservations-on-dev.md`;
    - 18 December: `pickup-on-dev.md`, `reservation-photo-on-dev.md`, `counter-on-dev.md`, `receipt-on-dev.md`.

    Each try uses your own shop on `dev`, because the sample shops have no phone.

## 6. What this part doesn't show

- **Your tries on a phone.** The steps above went to you as each flow reached `dev`. None was reported back in the app thread before you passed the gate. The screenshots come from Android's emulator, and the flows were run in tests against a fake API that follows the contract.
- **An Android phone.** You have none, and no tester has been named (FQ32). SP2's emulator times are a floor for Home's start, not a phone's time.
- **Store builds, push notifications and links:** Stage 5. Until then the app runs in Expo Go.
- **The app's remaining Stage 2 slices**, which no Gate A check names:
    - M04, Espace Pro's dashboard (slice 8d);
    - the product line on M16 (from the api lane's PR #198);
    - the warranty and fees on the receipt (the api lane's PR #203, merged at 16:30 UTC on 18 December);
    - B31, the public storefront in the app (slice 9);
    - B30, support (slice 10);
    - the photo box's size on five screens.
- **The states built from components.** They wait for design handoff 4, written from the inventory's rows.
- **Stage 2A** (guided composing and voice): its own plan, after this gate.

## 7. Pictures

Each picture shows the build on the left, on Android's emulator at 390 points, from `main` at `8b8c1c5`, and its final frame on the right. A difference between the two is noted on the state's row in `design/reference/INVENTORY.md`.

@@PICTURES@@

## Files

- `app-part.md`: this part.
- `beside/`: the pictures of section 7, copied from `main/8b8c1c5/app/`.
- `logs/ci-node-8b8c1c5.txt`: `ci`'s "node" job on `main` at `8b8c1c5`.
