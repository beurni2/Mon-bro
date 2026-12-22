# Stage 2, app lane, slice 10: support (B30)

Row 10 of `docs/plans/stage-2-app.md`, in two parts:

| Part | Branch | What |
|---|---|---|
| 10a | `app/st2-support` (this one), from `main` at `9d899ff` (22 December 2026) | A case about a pickup or a purchase: opened from B22, B23 or B24, its evidence, its page, a precision, the appeal |
| 10b | `app/st2-my-cases`, once 10a is on `main` | Moi's list of the buyer's cases, a case about nothing in particular, B08's « Contacter l'aide » from a removed request |

**Sources:**

- spec §14 (a pickup problem holds the purchase: no handover, the deadline waits), §17 (the case reference, the photos and the statement, the appeal), §32; ux §15 and §25 (B29 and B30: "Reporting from an order carries its reference, evidence and case history").
- Handoff 3's part 1: F51 (`design/reference/screens/B30-joindre-une-preuve.png`), F52 (`B30-envoi-a-reprendre.png`), F53 (`B30-pris-en-charge.png`), F54 (`B30-resolu.png`), F55 (`B30-recours.png`); the ways in: F43 (« Ouvrir un dossier d'assistance »), F44 (« Signaler un problème »), F47 (« Suivre mon dossier »), F49 and F50 (« Obtenir de l'aide pour cet achat »).
- FQ71 (an admin decides), FQ72 (one appeal, nothing undone), FQ73 (the deadline after a hold), FQ90 (a pickup problem beside another case).
- The contract, live on `dev` since the api lane's PR #180: `createSupportCase`, `getSupportCase`, `listMySupportCases`, `addSupportCaseMessage`, `appealSupportCase`, and `createMyUpload` with the purpose `case_evidence`.
- T1, T7, T9, T13, T14, T15, T35 (nothing said about money that wasn't answered), T47 to T54.

## Where it lives

- `apps/mobile/src/api/support.ts`: one whitelist per answer. A case keeps its reference, state, subject, statement, hold, history, resolution and appeal, and **how many** photos it holds: their signed addresses are never kept, shown or cached (T14; no frame shows a photo once sent).
- `src/api/shapes.ts` `isSupportCase`, `isSupportCasePage`; `src/api/keys.ts` `supportCase`, `supportCases`, `caseDraft`: memory only.
- `src/api/uploads.ts` and `src/requests/photo.ts`: the buyer's own photo gains its purpose (`request_photo` or `case_evidence`).
- `app/assistance/nouveau.tsx` (`?reservation=` or `?achat=`) and `app/assistance/[id].tsx`; `src/requests/CaseFormFlow.tsx`, `src/requests/CaseFlow.tsx`, `src/requests/supportWords.ts` (every computed word, pure), `src/screens/Support.tsx` (draws them), `src/ui/Timeline.tsx` (F53's history).

## The screens

**B30 / Joindre une preuve (F51).** « Signaler un problème »; the reservation's card (its reference, the product and the branch, « À payer au retrait », « Aucun paiement en ligne. ») or the purchase's (« Payé au comptoir »); « Que s'est-il passé ? », 1 000 characters; « Joindre une preuve » with « Ajouter une photo » and « Prendre une photo »; « Envoyer mon dossier ». Back keeps what was written and the photo already sent, in memory, for as long as the app is open.

- **The photo goes at once** to the address the server signs for it, as B06's does, and **the case never waits for it**: the photo is added to the case when it's ready by then, and to the case already open otherwise. A pickup problem suspends the handover from the moment the case opens, so a weak connection at the counter doesn't delay it.
- **What sending does** is said before the button: the handover stops and the code can't be used while Mon Bro examines the case.
- **One key for every try** (T54). A lost answer keeps the text as sent, and « Réessayer » sends the same command. A case already open for it, or a reservation that ended meanwhile, is read again and said.

**B30 / Envoi à reprendre (F52).** The case is open and only its photo isn't there: « Ton dossier est enregistré », the statement, « Échec de l'envoi de la photo », « Renvoyer cette photo » (the photo alone, under its own key, then added to the case under its own), « Retirer la photo », « Voir mon dossier ». Leaving lets a photo still on its way go: the case's page then says it isn't there, and that a precision can bring it, for as long as the case has none.

**B30 / Pris en charge (F53).** « Ton dossier {reference} », its state, what it's about, what it means now (« La remise reste suspendue… » only while it holds the reservation), its history, « Ajouter une précision », « Voir la réservation ».

**B30 / Résolu (F54).** What was decided, in the words written to the buyer, when, and its consequences: the money as the server answers it, and the code's end or the new deadline (FQ73). A lifted hold moved no money, so it shows none, and its deadline stays through an appeal, which doesn't put the hold back (FQ72), until the reservation is no longer to collect. « Contester cette décision », once.

**B30 / Recours (F55).** The decision contested, the appeal and when it was sent, « Recours reçu »; once answered, Mon Bro's answer.

**The ways in.** B23 « Signaler un problème » while it can be collected and « Suivre mon dossier » while a case holds it (F44, F47); B22 « Ouvrir un dossier d'assistance » when the shop was suspended (F43) and « Suivre mon dossier »; B24 « Obtenir de l'aide pour cet achat » (F49, F50).

## Tests first

- `tests/support-words.test.ts`: each state and outcome's words; the hold said only while it holds; the history in order, each step named once; money only as answered; the reference carried.
- `tests/support.test.tsx`: from B23 to the case with the reference carried; one key per action; the photo failing alone, sent again alone, the case opened once; the case opened while the photo is on its way; an answer lost; a case already open; the reservation ended; the precision; the appeal once; offline; another's case or none (T7); nothing of it on the phone's storage, and no signed address anywhere (T14).
- `tests/api-shapes.test.ts`: the contract's examples pass the guards; `tests/api-cache.test.ts`: memory only. The purpose `case_evidence` is checked where the photo is sent, in `tests/support.test.tsx`.

## New states

F51 to F55 draw five states. The seventeen others are built from the same components and marked so in `design/reference/INVENTORY.md`, for the next handoff: the photo ready, the purchase's form, an answer lost, a case already open, the reservation ended, the photo still on its way, the case without the photo the buyer left behind, the case sent and not yet taken, the precision, the appeal being written, the pickup that resumes, the appeal answered, and reading (offline with the case as last read, loading, offline with nothing, failed, gone).

## Differences from the frames

- **F51.** The photo's labelled place shows once a photo is there, as on B06; « Prendre une photo » stands under « Ajouter une photo »; a line before the button says that sending suspends the handover and the code.
- **F52.** « Joindre une preuve » still heads the photo, with its privacy line.
- **F53.** The history gives the buyer's own words and those written to them, where the frame sums the case up; the message to the buyer is its own step, « Message de l'assistance ».
- **F54, F55.** One set of step words: « Dossier envoyé » where they write « Dossier ouvert », « Décision enregistrée » where F55 writes « Dossier résolu », and « Historique du dossier » above. The appeal keeps the whole history, and « Ajouter une précision », which the contract takes then.
- **All.** References are the server's (`R3K8-4TXD`), and a photo's place is as high as B06's.
- **B23.** Its dock keeps « Voir ma réservation »; « Voir la boutique » (F44's button) is the link that closes the branch's card, since slice 9.

## New words (handoff 4's D6)

For the founder's reading in the PR; everything else is the frames'.

- **The form:** « Photo prête à être envoyée avec ton texte. »; « Dès l'envoi, la remise est suspendue : ton code ne pourra pas être utilisé pendant l'examen de ton dossier. »; « Envoi de ton dossier… »; « Tu es hors connexion. Tu pourras envoyer quand la connexion reviendra. »; « La réponse n'est pas arrivée. Réessaie : rien ne sera envoyé deux fois. »; « Rien n'a été envoyé. Réessaie. »; « Un dossier est déjà ouvert pour cette réservation » (« pour cet achat »); « Ajoute-y tes précisions : ton texte est conservé ici. »; « Cette réservation n'est plus à retirer. »; « Cette réservation ou cet achat n'est pas disponible. »
- **The case:** « Précision envoyée »; « Message de l'assistance »; « Réponse à ton recours »; « Réponse du {date} »; « {n} photos jointes au dossier. »; « Ta précision »; « Envoyer ma précision »; « Envoi de ta précision… »; « Ta précision est envoyée »; « Annuler »; « Ton retrait peut reprendre »; « Ton dossier est clos »; « Ta précision n'a pas été envoyée : ton dossier a changé entre-temps. Voici son état actuel. » (« Ton recours n'a pas été envoyé : … »); « Ta photo n'est pas dans ton dossier. » (« Tu peux l'ajouter avec une précision. »); « Chargement de ton dossier… »; « Impossible de charger ton dossier »; « Ce dossier n'existe pas ou n'est plus disponible. »
- **The appeal:** « Pourquoi contestes-tu cette décision ? »; « Tu peux contester cette décision une seule fois. »; « Envoyer mon recours »; « Envoi de ton recours… »
- **Heard only:** « Étape terminée », « Étape en cours ».
- **For 10b:** « Recherche {reference} ».

## What waits for 10b

After a hold is lifted, or once a case about a purchase is closed, no screen of this slice leads back to the decided case: B22 and B23 read as any pickup again, and B24's « Obtenir de l'aide pour cet achat » opens a new case. The decision's words and the one appeal are then only on the case's page while it's open. Moi's list of cases (10b) is the way back to every case.

## The review

A fresh reviewer read the slice with the server's code and proved its findings with throwaway tests: no blocker, nothing of a case on the phone's storage, and no case that opens twice. Fixed, each with its test in `tests/support.test.tsx` or `tests/support-words.test.ts`:

- a photo still on its way when the buyer leaves F52, or refused because the case was decided, was lost without a word: the case's page says so;
- a photo that arrived with the case's own answer could stay behind: one rule adds it, whichever came first;
- a lost appeal locked « Ajouter une précision » on the appeal's words: each kind holds its own try, under its own key;
- after a lost answer, the form offered the case that try had opened as another one, or said the reservation had ended: neither shows until the try is settled, and a refusal that judged nothing keeps its key;
- B22 and B23, under the case's page, kept « suspendu » after the hold was lifted: they're read again;
- a replayed answer could put an older state back: the case is read again after each;
- the new deadline disappeared during an appeal: it stays;
- a precision refused because the case was decided didn't say it wasn't sent: it does, and its words wait in the appeal's field;
- an answer that came back after signing out wrote the case into memory again: `useHere` (`src/session/here.ts`) stops it;
- a failed read while online said « Hors connexion »; an online payment would have shown as an amount with no label; the reader's focus was lost when a field opened or closed; two boxes were only as wide as their words.
