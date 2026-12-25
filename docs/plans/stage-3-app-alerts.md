# Stage 3, slice 8: price alerts (B25, « Mes alertes »)

Branch `app/st3-alerts`, from `main` once slice 7 (`app/st3-reserve-price`) is on it. The contract's alerts are on `main` with the api lane's part 2; it goes out only when the server answers on `dev`. The plan of the stage: `docs/plans/stage-3-app.md`, section 4, row 8.

**Sources:** ux §15 (B25), §08 (B11), §06 (B08); spec §6, §20; T1, T2, T4, T7, T8, T9, T14, T17, T19, T27, T32, T46, T48, T51, T52, T54, T66, T73; A12; FQ112, FQ113; ADR-067. Frames: handoff 6's F09 and F10, with D9 and D10 of its check.

## What a buyer sees

- **On a pack with a price** (B11): « Créer une alerte de prix », under the prices. Once they have one: « Voir mon alerte ». A pack without a price keeps « Demander le prix » alone, as F04 draws it.
- **To make one** (B25 / Créer une alerte): one amount, « Ton prix cible »; under it the lowest price with its hour (D10); where and for how long, « Gounghin et Pissy · pendant 30 jours »; « Créer l'alerte ». The zones are those they were comparing.
- **The list** (B25 / Mes alertes): one block an alert: the pack, « Prix cible · 13 500 F CFA », « Gounghin et Pissy · jusqu'au 1er janvier 2027 ».
- **Reached** (B25 / Prix cible atteint): « Ton prix cible est atteint », the shop, its zone, the amount and its hour, then « Voir le prix », which opens the pack's prices in the alert's zones. It leaves at the price's 24th hour (T2).
- **One alert** (B25 / Mon alerte): another target, « Mettre en pause », « Supprimer l'alerte », which asks first. When Mes zones aren't the alert's, one line puts them in place of them: « Utiliser mes zones : Patte d'Oie et Pissy ».
- **In pause:** « En pause » and « Reprendre l'alerte ». **Over:** « Terminée le 1er janvier 2027 » and « Renouveler pour 30 jours » (FQ113). **On a pack followed no more:** « Le Prix du Jour ne suit plus ce produit. », and only its deletion.
- **To find them again:** one line in Recherches, « Mes alertes · 2 alertes », or « 1 prix cible atteint ». Nothing before the first one.
- **As many as one may keep** (FQ113): said before anything is typed, with « Voir mes alertes ».
- **A guest** signs in and comes back to the form, with the zones they were comparing. Nothing is made in their place (T19).

## How it's built

- `src/api/alerts.ts`: the four commands and the list, their fields listed one by one (T9). Memory only: `keys.alerts` isn't in `PERSISTED`, and no shop ever reads a target (T8).
- `src/daily/alertWords.ts`: what an alert comes to at the server's time. It's over at its last instant and its price leaves at its own, whatever was read; the page then reads the server again.
- `src/daily/AlertFlow.tsx`: the pages. One key for every try to make an alert, and `If-Match` on every change (T54). When a command is refused or its answer is lost, the list is read again and judged before a word is said: made as asked, the list opens; otherwise the page says what stands and what's typed stays. Refused for too many tries, nothing was done and nothing is read again.
- Every change ends on the list and is said once aloud, unless another page has come in front. A pack that already has an alert sends its form to the list: there's one alert a pack.
- One alert's own page asks for no comparison: the phone keeps those, with their zones, and this page is the buyer's alone.
- A price that reaches a target while the list is open is announced once; the same shop at the same amount, confirmed again, isn't news (T46).
- `src/nav/destination.ts`: the form joins the places a sign-in may come back to, by a pack's id alone. No list or alert of anyone does.

## Decided here

- **No notification is promised.** « Quand un prix l'atteint, tu le vois dans Recherches. » A push comes with the store build (Stage 5).
- « Mettre en pause » pauses and nothing else: an amount half typed isn't kept.
- An alert's zones change in one touch, to Mes zones, and aren't picked one by one: Mes zones is where zones are chosen.
- Renewing shows only once an alert is over: before that, its end is far and the button would be one choice more.
- Nothing on Accueil: Recherches has the line.
- An alert holds nothing, asks no shop anything and is never shown to one (A12): the page says neither, since nothing on it suggests it.
- F10's campaign target (« conditionnel ») comes with Stage 6 (T28).

## Words not in the frames

« Voir mon alerte », « Mon alerte », « Quand un prix l'atteint, tu le vois dans Recherches. », « Alerte créée. », « Tu as déjà une alerte pour ce produit. » (said aloud as the list opens), « Tu as déjà 10 alertes. Supprime-en une pour en créer une autre. », « Voir mes alertes », « Terminée le … », « 1 prix cible atteint », « 2 prix cibles atteints », « Enregistrer », « Alerte enregistrée. », « Alerte en pause. », « Reprendre l'alerte », « Renouveler pour 30 jours », « Utiliser mes zones : … », « Supprimer cette alerte ? », « Garder l'alerte », « Alerte supprimée. », « La réponse n'est pas arrivée. Réessaie : une seule alerte sera créée. », « La réponse n'est pas arrivée. Réessaie. », « Cette alerte a changé entre-temps. Vérifie-la, puis recommence. », « Rien n'a été enregistré. Réessaie. », « Hors connexion : rien ne peut être enregistré. », « Cette alerte n'est pas disponible. », « Tu n'as aucune alerte. », « Chargement de tes alertes… ».

## Tests

`tests/alerts.test.tsx`: the whole flow over the fake API (what's sent, and that nothing else is: A12; the 24th hour and the 30th day; one key and `If-Match`; lost answers both ways; the limit, by a race too; another buyer's alert; a guest's return; offline; what the phone keeps). `tests/alert-words.test.ts`: the words and the instants. `tests/api-shapes.test.ts`: the contract's examples, and a private answer refused as a hit (T11). `tests/prefs.test.ts`: where a sign-in may come back to. `tests/mine.test.tsx`: Accueil reads nothing more.

## The Lab

Thirteen states: B25 / Prix cible atteint, Créer une alerte, Montant refusé, Non confirmée, Au complet, Mon alerte, En pause, Expirée, Supprimer, Supprimée, Mes alertes, Aucune alerte, Hors connexion. B08 / Recherches et prix gains its line.

## Review

One fresh subagent read the slice and ran it on 24 December 2026, with 49 mutations: 3 must-fix, 4 should-fix, 5 small.

- **Must-fix:** an alert made while the list couldn't be read left the form open and silent, and the next press said that nothing was saved; « Alerte créée. » was said of an alert at another amount, made before a lost answer or on another phone; deleting an alert brought back, until the next read, a price that had just ended (T2).
- **Should-fix:** the button stood at the foot of the page, not under the facts as F09 draws it; an alert's own page read the prices of its zones, which the phone keeps; « Mettre en pause » also saved the amount being typed; a zone closed since left every later press refused.
- **Small:** a price already said could be said again; a change's answer moved a buyer who had opened another page; a signed-out page read the list once more.
- **Kept:** « Mes alertes · 2 alertes » in Recherches, as F07 of handoff 6 draws it. « Voir le prix » opens the choice of zones for a buyer whose last zone Studio closed: there's nowhere to compare in until they choose one.
- Of the mutations no test caught, each that changes what a buyer sees has a test now. Those left are guards that cover each other: the page there to hear an answer, and the page in front.

A second fresh subagent read it on 25 December 2026 beside what `main` had gained since (reserving at a day's price, asking for one, notices brought into view), with the test helper's change below: no must-fix, 1 should-fix, 5 small, all fixed, and nine faults put back on purpose, each caught.

- **Should-fix:** what a press came to could stand beside another button. A save's lost answer showed in the deletion's question, and a deletion's over « Enregistrer ». Each is now beside its own; a wait, which holds them all, is in both.
- **Small:** nothing guarded that the same failure twice is spoken twice, nor showed it on a phone (a test and « B25 / Non confirmée », brought into view by `src/ui/News.tsx`); « Voir le prix » pressed before Mes zones were read lost the alert's zones; the list opened without a word on a pack that already had an alert; the form gave way to « Chargement… » while a lost answer was judged; two inventory rows said what the app doesn't do.
- **Found by the next slice's reading, the same fault here:** a lost answer was said aloud over another page opened meanwhile. It's said once the alert's page is back in front.
- **Kept:** « Envoi… » can last 40 seconds, when neither the command nor the read that judges it is answered (20 seconds each): the page then says what it doesn't know.

## The tests' first start

The router reads all the app's pages at a file's first render, inside its first test's 5 seconds. With no Jest cache yet that alone passes them: `tests/propose.test.tsx` failed 13 of 13 from cold beside two other files, and passed its limit on `ci` too, as the thread on faster merges saw. `tests/fake-api.ts` reads the pages as it's imported, before any test's clock starts, so no limit is raised, and the longer limits of three first tests (`preferences`, `foreground`, `offer-guide`) are gone. From cold, five files side by side, each first test takes 1.2 to 2 seconds.

## Not verified before the branch is pushed

The real server, and the Android shots at 390 and 320 points and 200 %.
