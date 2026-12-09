# Stage 1, slice 9 (app): Stage 0's states from handoff 2's frames

Written on 8 December 2026 by the app thread, from `docs/plans/stage-1-app.md`, section 2, slice 9, and `docs/design/handoff-2/check.md`. Branch `app/st1-frames`, from `main` at `9803be3`, fast-forwarded to `64d4b77` (the api lane's PR #42) before its first commit.

## Goal

The twelve states Stage 0 built from components, or from a frame handoff 2 redrew, rebuilt from handoff 2's frames, and both tab bars wrapped at 200 % as handoff 2 answered its question 2. No endpoint: every state reads what the app already has, and the Lab shows each from its fixtures.

| Frame | State | What changes |
|---|---|---|
| F01 | B01 / Invité de retour | "Bon retour sur Mon Bro !" in place of handoff 1's "Heureux de te revoir !" (T47). Still the Lab's only: slice 3 puts it on the real launch. |
| F02 | B02 / Numéro / Hors ligne | The failure panel: "Connexion impossible", "Ton numéro est conservé. Vérifie ta connexion puis réessaie.", "Dernier essai · 2 décembre à 08:40", and "Réessayer" in the panel, which sends the number again. "J'ai perdu mon numéro" below. The dock and the terms lines step aside, as F02 draws. |
| F03 | B02 / Numéro / Trop d'essais | The wait's panel on the neutral surface with the clock: "Trop d'essais. Réessaie dans 00:42." (or "… plus tard." with no wait from the server), "Le renvoi sera disponible à la fin du délai indiqué." while a wait runs; "Recevoir mon code" below it, disabled while the wait runs; "Modifier mon numéro", which puts the focus in the number field. No dock, no terms lines. |
| F04 | B02 / Code / Indisponible | "Vérification indisponible", "Le service des codes est indisponible pour le moment. Ton code saisi est conservé sur cet écran. Réessaie plus tard.", "Dernier essai · …", "Réessayer" (verifies the code kept again); then "Modifier mon numéro" and "Besoin d'aide ?". No dock, no resend while the panel shows. |
| F05 | B02 / Vérification interrompue / Sans lien | Built since Stage 0 (`resumed` without a kept link); a Lab state from this slice. |
| F06 | B08 / Aucune recherche | "Tes recherches et les réponses des boutiques apparaîtront ici.", with the buyer's zones under it. |
| F07 | B15 / Aucun plan dans tes zones | "Les bons plans", "Plus on est nombreux, moins on paie.", the segment, then "Aucun Plan d'offre dans tes zones", "Élargis tes zones pour voir les Plans d'offre disponibles." and the zones, under F07's tag. |
| F08 | B15 / Aucun plan d'achat | "Aucun Plan d'achat pour le moment", "Les Plans d'achat apparaîtront ici." and the zones. |
| F12 | M04 / Rien à traiter | "Tableau de bord", "À traiter", "Rien à traiter pour le moment" with D6's line, "Actions commerciales" with "Répondre aux recherches" (to Demandes). |
| F13 | M05 / Aucune demande | "Demandes", "Aucune demande pour le moment", "Les recherches adressées à cette boutique apparaîtront ici.", the branch. |
| F14 | M06 / Aucune offre | "Offres", "Aucune offre pour le moment", "Vos offres privées et vos Plans d'offre apparaîtront ici.", the branch, "Voir les demandes" (to Demandes). |
| F17 | M16 / Aucune vente | "Ventes", "Aucune vente pour le moment", "Les ventes et les retraits de cette boutique apparaîtront ici.", the branch, under F17's receipt. |
| F48, F49 | Both tab bars at 200 % | The buyer's four in two rows of two, Espace Pro's five in three then two, each item at least 80 points high (the frames' `.zoom .navitem`), the labels at the phone's size. |

## How it's built

- **The tab bars (`src/ui/TabBar.tsx`).** The bar measures each label unseen, in bold, at the phone's text size, as Stage 0's did. When the widest fits one item of a single row, the bar is one row. Otherwise it wraps: two columns for four items, three for five (`tabColumns`), each item growing to fill its row, so Espace Pro's second row has two halves (F49). A label that still overflows its column shrinks with the others, as Stage 0's did, never below 0.6. The column count is read at the phone's size only, so it never flips back and forth while a label shrinks; a new text size or width measures again from the start. Each item keeps its icon, label, weight and the active bar (2 points down when wrapped, as `.zoom .navitem.on:before`), and at least 48 points in both directions (T51).
- **B02's failures (`src/screens/SignInNumber.tsx`, `SignInCode.tsx`, `src/ui/Card.tsx`'s `FailurePanel`).** A failure that stops the step takes the dock's place, as F02 to F04 draw: offline or the service down gives the critical panel with "Dernier essai" and "Réessayer"; a rate limit gives the wait's panel and the step's main button under it. The machine (`src/signin/machine.ts`) keeps, with a failure, when it happened (`failedAt`) and what failed (`failedAction`: sending the number, verifying the code, or asking for a new code), so "Réessayer" repeats exactly that, and the panel's line says what was kept: the number for a send or a new code, the code for a verification.
- **"Dernier essai".** The phone's clock when the try failed, in branch time with `packages/domain`'s `formatDateTime` ("2 décembre à 08:40", FQ29), the shared formatter's first use in the app (`@monbro/domain` becomes the app's dependency, a workspace package with no native code: T61). The try never reached the server, or the server didn't answer it, so there's no server time to give; the time decides nothing (T1). The Lab shows the fixtures' "now".
- **The code's cells (`src/ui/CodeField.tsx`).** An empty cell shows a dash and a typed digit a dot, as the frames' own script writes them (handoff 1's F05 to F09 and handoff 2's F04 and F05: `value[i] ? '•' : '–'`), and as handoff 2's `LIRE-MOI.md`, section 3, says: "la présentation masquée de handoff 1 pour le code acheteur". Stage 0 showed the digits; Studio keeps them (handoff 2's answer to question 3). The screen reader still hears how many digits are typed, never which.
- **The empty states.** `Searches`, `Plans` and Espace Pro's tabs (`src/screens/Pro.tsx`) take the zones or the branch to name under each panel; the app passes none until slices 3 to 5 bring them, and the Lab passes the fixtures (Ben's zones; Maison Awa · Gounghin). Espace Pro's header in the Lab names Maison Awa and Gounghin, as F12 to F17 draw. M20 / Aucune boutique keeps its Stage 0 build: slice 5 rewords it by state (D3).
- **New strings** in `strings/buyer.json` and `pro.json`, with the copy lint; the Stage 0 strings these replace go.

## Left out, and why (each in the inventory's row)

- The actions for features not built yet, as Stage 0 left them out of B04 rather than show dead ends: "Mes plans", "Élargir la recherche" and "Créer un Plan d'achat" on B15 (with F08's second sentence, "Tu peux aussi réunir les personnes qui cherchent le même produit.", which offers it); "Créer un Plan d'offre" and "Confirmer mes Prix du Jour" on M04. Each returns with the stage that builds it.
- M04's "Dernière actualisation": nothing on the dashboard is read from the server yet (Stage 2's M04 reads its queue).
- "Revenir à mes achats" stays under each Espace Pro tab: the frames draw no way back to the buyer's side but Android's Back, and iOS has none. Recorded for the next handoff.
- The combinations no frame draws take the nearest frame's layout and words (new copy, marked in the inventory): the number step with the service down ("Vérification indisponible", "Le service des codes est indisponible pour le moment. Ton numéro est conservé. Réessaie plus tard."); the code step offline ("Connexion impossible", "Ton code saisi est conservé. Vérifie ta connexion puis réessaie."); a new code that couldn't be asked for (the number's words); the code step under a rate limit (the wait's panel, "Vérifier mon code" under it).

## Tests, written first (`apps/mobile/tests/`)

- `screens.test.tsx`, the tab bar: `tabColumns` (one row when the widest fits; two columns for four, three for five otherwise); the buyer's bar at 390 points with 200 % labels wraps into two columns and Espace Pro's into three, every item at least 48 points (80 when wrapped); at 100 % both stay one row; at 320 points and 200 %, a label wider than its column shrinks every label alike; a new width measures again.
- `screens.test.tsx`, B02: offline on the number shows F02's panel, "Dernier essai" and "Réessayer", which sends again, and no dock button or terms; a rate limit shows "Recevoir mon code" disabled under the panel and "Modifier mon numéro"; the service down on the code shows F04's panel and "Réessayer", which verifies again, and no resend; the cells show a dot for each digit and a dash for each empty cell, and no digit is in the tree.
- `machine.test.ts`: a failure keeps its time and what failed (send, verify, resend); the next send, verification or new code clears both.
- `lab.test.ts`: the new Lab state, every rebuilt state's reference is its frame.

## Snapshots

Every state above, and B04 / Peu d'offres and M04 / Rien à traiter at 200 % with their tab bars, at 390 and 320 points and 200 % text, beside its frame in the `app` workflow's sheets; the 200 % shots beside F48 and F49 in a side-by-side made from the evidence.
