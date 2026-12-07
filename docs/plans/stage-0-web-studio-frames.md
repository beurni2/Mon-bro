# Stage 0 (web): Studio's sign-in and overview from handoff 1's frames, with PR #9's contract

Branch `web/st0-studio-frames`, from `main` at `ae54939` (PR #9, Studio's sign-in in the contract). Lane: web. Written on 7 December 2026 by the web thread.

## Goal

Three follow-ups to slice 9 (`web/st0-shells`, PR #8), in one PR:

1. **The shared formatter.** Studio's dates come from `@monbro/domain/format` (PR #7, T48), and `apps/studio/src/format.ts` keeps only `duration`.
2. **PR #9's contract.** Studio sends `installation_id` on all four sign-in calls (`requestSignInCode`, `verifySignInCode`, `enrollSecondFactor`, `verifySecondFactor`). FORBIDDEN from the code's verify (a number that isn't Studio staff) and from the second factor's two calls (the role revoked since the code) ends the sign-in with "Ce compte n’a pas accès à Founder Studio." A `signed_in` answer to a Studio verify, which the contract no longer gives, is refused and nothing is kept: the sign-out workaround goes.
3. **The frames.** S01 / Connexion and S01 / Bureau are built from handoff 1's F46 and F47 (Claude Design's delivery `Mon_Bro_Design_Handoff_1.zip`, SHA-256 `7e2b1508…dce960`, checked in `/mnt/project-files/design/handoff-1/check-draft.md`). The delivery enters the repository through the app lane's design PR (`docs/DESIGN-HANDOFF.md`, "How frames come back"), so this PR cites the frames by name and puts its snapshots beside them on the evidence branch.

Sources: spec §19, §32; ux §01, §02, §03, §19, §22, §23, §27 (S01); the contract at `ae54939`; handoff 1's `LIRE-MOI.md` §1 (Studio's second factor). Invariants: T1, T9, T13, T21, T47, T48, T49, T50, T51.

## S01 / Connexion, from F46

F46 draws the third step. Its pattern carries to the first two:
- **A forest panel** on the left from 960 points (380 points wide): the wordmark in cream, "Founder Studio", "Accédez aux opérations Mon Bro.", the three steps ("1 · Numéro de téléphone", "2 · Code reçu par SMS", "3 · Code de l’application d’authentification", the current one marked `aria-current="step"` and in bold), and "La session Studio s’ouvre après la validation des deux codes." Narrower, the panel is a band with the wordmark, the name and the line; "Étape n sur 3" carries the step.
- **The step**, on the right: its title, "Étape n sur 3 · …", then cards.
    - Step 1: "Connexion à Founder Studio"; the number, with "+226" labelled for screen readers as now.
    - Step 2: "Vérifier votre identité"; "Code reçu par SMS", the masked destination, the code, "Vérifier le code", the resend and its wait, "Modifier le numéro".
    - Step 3: "Vérifier votre identité"; the card "Code du téléphone vérifié" with "Code envoyé au +226 •• •• •• 27" and "Modifier le numéro"; the card "Application d’authentification" with "Saisissez le code actuel à six chiffres de votre application.", the code, "Vérifier et ouvrir Studio" and "Besoin d’aide pour votre second facteur ?"; below, "Terminez la vérification avec votre application d’authentification." The enrolment is the same step, titled "Configurer le second facteur", with the key inside the second card.
- **The code** is one input over six cells, as F46's HTML builds it: it takes the six digits pasted at once (`autocomplete="one-time-code"`), keeps only digits, and the cells show what's typed. Until the page's JavaScript runs, the input itself shows, so the form works without it. After the reviews:
    - the input holds its own value (it isn't a controlled input), so digits typed before the scripts load stay when they do;
    - its caret stays at the end, since the cells hide where it is, and digits typed or pasted into a full field start a new code (`src/steps.ts`, `nextCode`), so after a wrong or expired code the next one goes straight in;
    - a locked account (TOTP_INVALID with no try left, or RATE_LIMITED) disables the field and the button, with "Compte bloqué après trop d’essais. Un administrateur doit le débloquer.";
    - the waiting resend is disabled as F07 draws it: dashed, with its clock.

### Differences from F46 that aren't in D5

- The current step is bold in the forest panel; F46 sets the three at one weight. Bold says which step is current without colour alone.
- With the focus on a wrong code's field, as it is once the message arrives, the focus ring is critical rather than forest, so F46's red frame stays.
- "Besoin d’aide pour votre second facteur ?" has a chevron that turns when the help opens.
- A field's message is in body text (16 points), as every Studio field's message; F46 sets the wrong code's at 14 points.
- Spacings and radii taken from F46's and F47's `style.css` that aren't in the brand's tokens (6, 10, 22 and 28 points; radii of 5, 8, 10 and 99 points; the badge's 3 by 10 points) are kept as the frames give them, for Claude Design to settle with the tokens.

### D5, settled here

- **The wrong-code line.** The design's "Code incorrect ou expiré. Saisissez le code actuel de votre application.", then, when the API gives the tries left, "Il reste 3 essais avant le blocage du compte." (or "1 essai"): the design's words, and the warning that the shell had, since past the limit only the `ops` script unlocks the account (the contract's `verifySecondFactor`).
- **Digits, not dots.** The cells show the digits typed. A TOTP code lasts 30 seconds and works only with the step's token, which Studio's server holds in an HttpOnly cookie bound to this browser's installation (PR #9), so a dot protects nothing; seeing the digits lets the operator check them before a try that counts towards the lock. The founder can ask for the dots.
- **"Besoin d’aide pour votre second facteur ?"** opens a short answer in place (a disclosure), since no recovery page exists: "Sans votre application d’authentification, un administrateur Mon Bro doit rouvrir la configuration du second facteur de ce compte." The contract's `enrollSecondFactor` says a reset goes through the `ops` staff-grant script, never through SMS alone.

## S01 / Bureau, from F47

What Stage 0's contract gives (`getStudioOverview`: roles, the market's counts, two queues' counts, `server_time`) is built in F47's layout:
- the rail with handoff 1's pictograms (from F47's HTML) beside each destination; the destinations not yet built stay under "Pas encore disponibles", never as links (T49);
- the head: "Founder Studio · Marchés", "Vue d’ensemble", "Dernière actualisation · 2 décembre à 08:40", and a "Démonstration" badge whenever Studio's data come from the contract's mock (`MONBRO_MOCK=1`, or no `MONBRO_API_URL` outside production; `src/config.ts`, `showsFixtures`), whose data are the specs' fixtures; `dev` and `prod` settle theirs with slice 8b;
- one tile per queue, as F47 draws them: "Boutiques à examiner" (verifications) and "Catalogue à compléter" (proposed products), each with its count, and "Aucun dossier à traiter" under a zero (ux §19);
- the market's card ("Le marché": open localities, localities not yet open, active branches) and the operator's roles;
- a session the overview refuses, UNAUTHENTICATED or FORBIDDEN (no Studio role left: the overview opens to any of the three), goes to `/deconnexion` (`app/deconnexion/route.ts`), which revokes it at the API, forgets its cookies and shows the sign-in with why. A server component can't change cookies, and the session must not stay in the browser. Pages that need one role, from Stage 1, will have their own "Accès refusé".

### Differences from F47, each waiting on a later contract or stage

| F47 shows | Stage 0 | When |
|---|---|---|
| "Ben · Administration" at the rail's foot | The roles under the title; the overview has no operator name; "Se déconnecter" stays at the rail's foot (F47 has no sign-out) | A name needs the staff list (S14) |
| A third tile, "Demandes de récupération" | Not shown: no such queue in the contract | When S04's queue exists |
| The case under a tile ("Maison Awa · Gounghin") | The count only | S02 and S03, Stage 1 |
| "À traiter en priorité", a table of cases | Not shown | S02 and S03, Stage 1 |
| "Marché · Ouagadougou" with its zones and "Gérer les zones" | The market's counts | S01's geography (F48, F49), Stage 1 |
| "Participations payantes désactivées" and "Voir les interrupteurs" | Not shown | S14, Stage 1 |

## The states and their snapshots

The states of PR #8 stay (`apps/studio/e2e/signin.spec.ts` and `overview.spec.ts`), each at 390, 320, 390 at 200 % and 1280 points, with axe (WCAG 2.2 A and AA) and no sideways scroll. New or changed:
- S01 / Connexion: the second factor with the verified number's card; a wrong code with tries left, with one, and with none; the help opened; the code pasted as "123 456"; a non-staff number (FORBIDDEN at verify); the role revoked at the enrolment and at the second factor (FORBIDDEN); the step's form without JavaScript.
- S01 / Bureau: the overview with the pilot's queues and empty, with the badge; the error, loading and narrow-menu states in the new head; a refused session (401, 403) signed out and revoked.
- After the reviews: a code typed before the scripts load, kept; a new code typed and pasted over a wrong or expired one; a click on a cell leaving the caret at the end; the locked account's disabled form.
- `installation_id` sent on each of the four calls, seen by the test front (`e2e/api-front.ts`), and the same id on all four.

Each 1280 snapshot goes beside F46 or F47 on the evidence branch (ImageMagick), under `web/st0-studio-frames/<short-sha>/`.

## Tests first

- `apps/studio/src/units.test.ts`: the second factor's cookie needs the masked suffix; the code input's digits-only rule.
- The smoke tests above, against the mock (the fixtures `second_factor`, `second_factor_enrollment`, and the error examples). The enrolment test's planted step now outlasts the key's validity (8:50), as PR #9's review asked.

## For the next handoff

F46 draws S01 / Connexion's third step at 1280 points, and F47 the overview at 1280 points. These are built from their pattern meanwhile (`design/reference/INVENTORY.md`, "built from components"), and belong in the next handoff's list of frames:

```
- S01 / Connexion / Numéro: the first step, the phone number with "+226", F46's panel and head. UI/UX spec §27; build spec §32.
- S01 / Connexion / Code: the second step, "Code reçu par SMS", the masked destination, the six cells, "Recevoir un nouveau code" waiting with its time, "Modifier le numéro".
- S01 / Connexion / Enrôlement: the third step for an account without a second factor, titled "Configurer le second facteur": the QR code, the key in groups of four, "À ajouter avant le 2 décembre à 08:50.", "La clé ne s’affiche qu’une fois. Ne la copiez nulle part ailleurs."
- S01 / Connexion / Compte bloqué: "Compte bloqué après trop d’essais. Un administrateur doit le débloquer.", nothing left to send.
- S01 / Connexion / Accès refusé: the first step with "Ce compte n’a pas accès à Founder Studio."
- S01 / Connexion / 320 and S01 / Connexion / 200 %: the third step, narrow and in large text.
- S01 / Bureau / 320 and S01 / Bureau / 200 %: the overview with the rail folded behind "Menu".
Question: should the six cells show the digits or dots (D5 chose digits)?
```
