# Stage 4, app slice 6b: a shop contests a decision, or opens a case (M19 / Recours, M19 / Nouveau dossier)

Branch `app/st4-shop-cases`. The stage's plan is `docs/plans/stage-4-app.md`: this is its section 4, row 6b. Written on 25 December 2026 over slice 6a (`docs/plans/stage-4-app-shop-disputes.md`) and the contract's second part (`614a12a16`).

**Sources:** ux §15, §26 (M19); spec §17, §18; T6, T7, T9, T13, T14, T20, T42, T47 to T54; FQ71, FQ128. F12 of handoff 7 draws « Contester cette décision » and its line. No frame shows the rest: built from slice 6a's components and B30's form.

**What it needs from the api lane:** `appealBranchCase` and `createBranchCase`, and `case_id` on a blocked sale: all in the contract on `main`. The server answers them from `api/st4-disputes`. Until then dev has no list of cases, so the restricted shop's « Contacter l'assistance » leads to the site's help, as today.

## What a shop sees

- **« Contester cette décision »** under a decision against the shop, with « Vous pouvez contester cette décision une seule fois. » (F12). It opens one field, « Pourquoi contestez-vous cette décision ? », and « Envoyer mon recours ». Words alone: the contract takes no photo here.
- **After it.** What was sent, « Mon Bro relit votre recours. », and « La décision s'applique en attendant. »: an appeal moves no money (FQ128), and the shop shouldn't think that it stops the refund. The decision stays over it. Photos can still go by « Ajouter une précision ». Mon Bro's answer comes under the same decision, as « Réponse à votre recours ».
- **« Contacter l'assistance » on « Bloqué »**, under a sale that has no case yet, beside why it's held. A sale held only by what holds them all (the payout account, the restriction) has no way of its own: that reason is said once, over the sales, and asking about one of them wouldn't help.
- **« Contacter l'assistance » on a restricted shop's page** (F27) opens a case about the restriction, where it led to the site's help. When one is open already, it leads there.
- **The page (M19 / Nouveau dossier):** what it's about, « Votre message », a photo if they have one, where the answer will be read, and « Envoyer mon message ». Then the case itself takes its place, and Back leads where it was opened: « Bloqué », or Boutique.

## Who does what (T20)

| | Contest a decision | Open one about a blocked sale | Open one about the restriction |
|---|---|---|---|
| Owner | yes | yes | yes |
| Manager | yes | no: « Bloqué » is the owner's and Finance's | no: the restriction's page is the owner's |
| Finance | no | no | no |
| Sales clerk, cashier | no | no | no |

The contract also lets a manager open a case about a sale or the restriction, and Finance about a payout. Neither has a page of theirs to do it from: sales paid online reach the counter in Stage 6, and the stage's plan names a sale, a blocked sum and a restriction.

## One case at a time

The server refuses a second open case about the same thing. The app then reads the list again, leads to the open one, says « Votre message n'est pas parti : un dossier est déjà ouvert. Envoyez-le ici. », and has the words there, in the field of a precision, under whatever was already being written in it. When Mon Bro's question waits on that case, the page says « Votre message n'est pas parti : répondez d'abord à la question de Mon Bro. »: the words are never taken for the answer, and their field opens after it. When no open case is found, or when the two texts can't go together (more than 1,000 characters, two photos, or a try whose answer isn't known), the page stays, says that nothing was sent, and keeps the words.

What a send did is said once, from this phone's memory, never from an address: coming back to the case doesn't say it again.

## How it's built

- `src/pro/writing.ts` (new): what slice 6a's page did to send an answer, now shared by the three things a shop writes: an answer or a precision, an appeal, a first message. Its rules are 6a's: one key for every try, a lost try held as it was, what's written kept in memory alone (T14, T54). An answer, a precision and an appeal each have their own draft and their own key, and only one field is open at a time: a send closes its own field, never another's. Leaving the page for the case waits until the person is on it: nobody is pulled out of another tab.
- `src/api/shopCases.ts`: `contestShopCase`, `openShopCase`; `src/pro/caseWords.ts`: `mayOpenCase`, the appeal's lines, `newCaseOf`; `src/pro/CasesFlow.tsx`: `SaleCaseScreen`, `RestrictionCaseScreen`, `useWaysToCases`; `src/screens/ShopCases.tsx`: `NewCasePage`. Routes: `app/pro/ventes/nouveau-dossier.tsx`, `app/pro/boutique/assistance/nouveau.tsx`.
- The two commands answer the whole case, which is kept and read again. A new case also has « Bloqué » read again, where its sale then leads to it.

## Settled with the api lane, and a known limit

- `case_id` stays on a blocked sale only until its case is resolved, or while its appeal waits (the api lane, 25 December; its contract's part 3 says so). So a sale held by something else afterwards has « Contacter l'assistance » again, and this page needs nothing for it.
- A first message whose answer was lost is kept, with its key, in this phone's memory alone: closing the app loses it. If it had arrived, its case is under « Assistance »; if not, it's written again. T14 keeps it off the disk.

## Words no source gives

For the founder to read in the pull request: « Pourquoi contestez-vous cette décision ? », « Votre recours est envoyé. », « Mon Bro relit votre recours. », « La décision s'applique en attendant. », « Votre recours · … », « Réponse à votre recours · … »; « Votre message », « Vous lirez la réponse dans Boutique, sous « Assistance ». », « Envoyer mon message », « Votre message est envoyé. », « Votre message n'est pas parti : un dossier est déjà ouvert. Envoyez-le ici. », « Votre message n'est pas parti : répondez d'abord à la question de Mon Bro. », « Rien n'a été envoyé : la situation a changé entre-temps. », « Cette vente n'est plus bloquée. », « Impossible d'afficher cette vente ».

## Tests

- `tests/shop-cases.test.tsx`: contesting (once, words alone; contested by someone else meanwhile; a lost answer; the page left; Annuler and Back; a question waiting on the same case; Finance) and opening (from a blocked sale with a photo; from the restriction; who may; a sale that isn't blocked; one open already, with and without something written there; a lost answer; the page left; offline; never read; signing out). Every test of slice 6a runs unchanged over the shared sender, but for the list's words of a contested case.
- `tests/case-words.test.ts`, `tests/api-shapes.test.ts`: the contract's own examples of both commands.

## The Lab

13 new states of M19. `M19-decision`, `M19-decision-argent-a-rendre` and `M18-bloque` change.

## After the independent review

One fresh subagent read the slice against these sources, privacy (T6, T7, T9, T14, T20) and one send per message (T54) included. It found no leak and no message sent twice. One point had to change, five should, and five were small; all are fixed.

1. **Must fix: a case found already open pulled the person out of another tab.** Tabs stay mounted, so the answer of a slow send moved whatever was on screen. The page now waits until the person is back on it, and Back then leads where the case was opened from.
2. « Votre message est envoyé. » was carried by the address, so an old address said it again: it's said once, from memory, and dropped with the branch or the right to read its cases.
3. The words of a refused first message went into the field that answered Mon Bro's question: they have a precision's own draft, and the question is answered first.
4. A send closed whatever field was open when its answer came: each closes its own.
5. While a decision was being contested, Mon Bro's question stood over the appeal's field: it's hidden until the field closes. Once contested, the page says so even while a question waits.
6. The restricted shop's way led nowhere until the list of cases was read: it opens the page at once, and a case already open is found by sending.
7. Small: « Bloqué » offers the way only where the server has cases; a case led to while its decision is contested says both; the plan's words on drafts; a refusal's words leave with their field; an appeal's words don't outlive a conflict.

The tests it asked for are in `tests/shop-cases.test.tsx`: the restriction's page refused to Finance and to a cashier by its address, the open case matched to the sale, the page left before a refusal, a draft dropped after a conflict, Back while a send is on its way, the focus back on « Contester cette décision », another sale at the same page, and a server without cases.

Then 60 deliberate faults, one at a time. The tests caught 49 at once; nine more have a test since: a case open about something else, or this sale's own once it's over; another status of the shop than restricted; what a refusal said leaving with the next try; the focus on the field that opens; words kept apart between an answer and an appeal, or dropped once nothing more can be written; the note of a send dropped with the right to read the case, or when the page was left. The last two broke nothing, because those lines did nothing: they're gone.
