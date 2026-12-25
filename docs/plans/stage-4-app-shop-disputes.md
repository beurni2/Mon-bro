# Stage 4, app slice 6a: a shop answers a dispute (M19 / Preuves, M19 / Décision)

Branch `app/st4-shop-disputes`. The stage's plan is `docs/plans/stage-4-app.md`: this is its section 4, row 6a. Written on 25 December 2026 on the contract's second part (`614a12a16`).

**Sources:** ux §15, §26 (M19); spec §17 to §19; T1, T6, T7, T9, T13, T14, T20, T34, T38, T42, T44, T47 to T54, T71; FQ71, FQ128. Frames: handoff 7's F11 and F12, with D1 and D6 of its check (`docs/design/handoff-7/check.md`), and F09's « Voir le dossier ».

**What it needs from the api lane:** `listBranchCases`, `getBranchCase`, `addBranchCaseMessage`, `case_questions` in `getBranchDashboard`, `case_id` on a blocked sale, and `createUpload` for `case_evidence`. All are in the contract on `main`. The server answers them from `api/st4-disputes`; until then the app reads the contract's mock. On dev the list answers NOT_FOUND until then: « Assistance » isn't there, and the branch's other copies stay.

## What a shop sees

- **Three ways in.** On Accueil, « 1 question de Mon Bro », second under « À faire maintenant »: the shop has two days to answer. On a blocked sale, « Voir le dossier ». In Boutique, « Assistance », once the branch has a case this person may read; until then nothing is there.
- **« Assistance »** lists the branch's cases, those whose question waits first: the product and its sale, or the payout, and one line that says what waits: « Répondez avant le … », « Délai de réponse passé », « … à rendre au prestataire », or where the case stands.
- **The question (F11).** What the customer reported, in one of our own sentences; the sale; the sum held during the examination; Mon Bro's question, the answer's field, a photo if they have one, and until when. Once the time has passed, the page says that an answer still counts until Mon Bro decides.
- **After the answer.** « Votre réponse est envoyée. », then what was written in its order, and « Mon Bro examine ce dossier. ». « Ajouter une précision » opens the same field again, while the server says they may add.
- **The decision (F12).** Its title says what it means for the money, then the sum, the day, and what Mon Bro wrote. A case closed with nothing decided about the money says « Dossier terminé » and « Terminé le … », never « Décision ». A sale whose money had already been paid out says what's to give back and the reference to give with it (FQ128), in the words of « Argent de la boutique »; once the partner says it came back, its day (T34). Mon Bro may ask about that money on the decided case: the question and its field then stand under the decision.
- **Looked at again:** the money blocked again, « Mon Bro examine de nouveau ce dossier. », and the decision before it. Nothing says who asked for it.

## Who reads what (T20)

| | A sale's case | A payout's case |
|---|---|---|
| Owner | yes | yes |
| Manager | yes | no |
| Finance | no | yes |
| Sales clerk, cashier | no, and nothing is asked of the server | no |

The server decides; the app filters again by the role held now, so a case or a list in memory from before a role changed shows no more than the role allows, and « Voir le dossier » isn't offered on « Bloqué ». Accueil's count, a number alone, may still be the former role's until Accueil is read again, each time it shows. **Accueil now asks the server for the finance role's counts too**: it had nothing to read there before. Its one line stands over « Argent de la boutique ».

## What never reaches the shop

The customer's words, photos, name and phone, the refund's own reference, Studio's notes: the contract sends none of them, the app copies each field one by one (T9), and nothing on the page says that the customer wrote or sent anything. The shop's own photos are a count: their signed addresses aren't kept, even in memory (T14). Both reads are in memory only.

## How it's built

- `src/api/shopCases.ts`: the reads and the answer; `src/api/shapes.ts`: the guards; `src/api/cache.ts`: both leave with the last right to read them. A kind, a problem, an end or a step a later version adds has honest words of its own, or no line.
- `src/pro/caseWords.ts`: every word. The time to answer is judged by the server's clock now (T1). `src/pro/CasesFlow.tsx`: the flow. `src/screens/ShopCases.tsx`: `CasesPage`, `ShopCasePage`. Routes: `app/pro/boutique/assistance/index.tsx` and `dossier.tsx`; `app/pro/ventes/dossier.tsx`, the same page over « Bloqué », so Back leads to the money.
- **One answer (T54).** One key for each body. An answer whose reply was lost stays as it was, and goes again under the same key; nothing else can be written until its fate is known. After each answer the case is read again, because a replay says how it was then. If the case moved on meanwhile, the page says that nothing was sent, and shows where it stands. What's written waits in memory while the page is closed, with the key of a send whose answer isn't known, and goes with the session or the right to read the case (T14, T20).
- **The photo** goes through `src/requests/evidence.ts`, as a buyer's does, with the shop's own upload (`createUpload`, `case_evidence`). It's never drawn. One photo a time.

## Not in this slice

« Contester cette décision » and a case the shop opens come with slice 6b; until then a contested case can't come from the app. Nothing here pays, gives money back, or marks a debt as returned.

## Differences from the frames

- D1, D6: Espace Pro's five tabs stay, and the button is in the bar at the foot.
- F12's title « Le client sera remboursé » reads « L'argent sera rendu au client »: the copy lint keeps « remboursé » for a refund the partner confirmed (T34, T37).
- « Prendre une photo » stands beside « Ajouter une photo », as on every photo field.

## Words no source gives

For the founder to read in the pull request: « 1 question de Mon Bro »; the titles « Le prestataire a repris un paiement », « L'argent sera rendu au client », « La vente est conforme », « Ce paiement reste à votre charge », « Ce paiement n'est pas à votre charge », « Dossier terminé »; the reasons « L'article n'a pas été remis. », « Un prix plus élevé que prévu a été demandé. », « L'article reçu n'est pas celui prévu. »; « Ce dossier ne bloque plus l'argent de cette vente. », « … rendus au prestataire le … »; « Le délai est passé. Vous pouvez encore répondre tant que Mon Bro n'a pas décidé. », « Délai de réponse passé »; « Ajouter une précision », « Votre précision est envoyée. »; « Rien n'a été envoyé : ce dossier a changé entre-temps. »; and the refusal's two sentences.

## Tests

- `tests/case-words.test.ts`: who reads which; the list; F11 and F12 line by line; each end and its sum; the instant the time to answer passes; a case looked at again.
- `tests/shop-cases.test.tsx`: the three ways in and where Back leads; the five roles, a role taken away with the page open and while writing; another branch's case and an unknown one; the answer with words, a photo, both; a photo that didn't leave, one the server lost; a lost answer sent again; two presses; a case decided meanwhile; the time passing; limits and refusals; offline, stopped, never read; nothing on the phone, and planted values nowhere.
- `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/home-words.test.ts`, `tests/pro-home.test.tsx`, `tests/shop-money.test.tsx` where they change. In the last, the blocked sale's case id is now kept in memory, because the page opens it; it's still never on the phone.

## The Lab

26 new states: 23 of M19, « Assistance » in Boutique (`M02-approuvee-avec-dossier`), the finance role's Accueil with a question (`M04-finance-question`), and the refusal (`M03-acces-refuse-assistance`). `M04-tableau-de-bord-complet` and `M18-bloque` change.

## After the independent review

One fresh subagent read the whole slice, with throwaway tests over the fake API and the contract's combinations. Two must-fix, five should-fix, six small. It found no leak of the customer's words, photos or phone, and no sum worked out by the app.

- **Must-fix, fixed:** a question Mon Bro asks on a decided case, about money to give back, was on Accueil and in the list but not on the page, so nobody could answer it. While the server doesn't have the list yet, opening Boutique would have emptied the branch's other copies on the phone.
- **Should-fix, fixed:** leaving the page while an answer that then fails is on its way lost it without a word: it's kept in memory, and goes again under the same key. « Décision » was said of a case closed with nothing decided. The Lab's money to give back hid « Ajouter une précision ». Rules whose tests noticed nothing when broken have tests that do: another branch's answer, the role on the case's own page and in Boutique's way, a session that ends after a lost answer, an answer that comes back after signing out.
- **Should-fix, answered:** a limit (429) after a lost answer gives the words back to be changed. The server answers a key it has kept before any limit (the api lane's promise, `docs/plans/stage-2-read-limits.md`), so a limit means that the lost try wasn't kept. B30's form does the same.
- **Small, fixed:** « Voir le dossier » after a change of role; a sentence announced twice; « Voici où il en est. », untrue when the case couldn't be read again; « Votre réponse est envoyée. » over a later decision; the title's sentence said twice; a message of the shop's own called an answer.
- **Small, answered:** Accueil's count after a change of role, above.

## What its first screenshots found

On the 78 shots of `944e5bc`, beside F11 and F12, one fault: at 200 % text, « Assistance » wrote « Versement de » and not « Versement de 25 000 F CFA ». Android 15 breaks a line by the ink of its letters, React Native measures it by their advances, and a bold line whose words end at the edge of their box loses the last one (`docs/LIMITATIONS.md`, 2026-12-21). `Room` (`src/ui/Txt.tsx`) goes after those words, as it already did elsewhere: in the shared `RowLink`, and on the bold lines with an amount, a reference, a pack or a date of the payment, money, account and dossier pages. `tests/last-word.test.tsx` checks it on every Lab state of B28, B30, M18 and M19.
