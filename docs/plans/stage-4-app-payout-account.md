# Stage 4, app slice 5: the account that receives a shop's payouts (M18 / Compte de versement)

Branch `app/st4-payout-account`. The stage's plan is `docs/plans/stage-4-app.md`: this is its section 4, row 5. Written on 25 December 2026 on the api lane's draft of the contract's second part, over slice 4 (`docs/plans/stage-4-app-shop-money.md`).

**Sources:** ux §16 (M18), §17, §22; spec §18, §32; FQ129 (its default); T1, T6, T7, T13, T14, T20, T21, T34, T42, T44, T47 to T54. Frame: handoff 7's F10, with D1 and D6 of its check (`docs/design/handoff-7/check.md`).

**What it needs from the api lane:** the second part of Stage 4's contract on `main` (`api/st4-contract-shops`): `getPayoutAccount`, `requestPayoutAccountCode`, `changePayoutAccount`. The server answers them once `api/st4-payout-account` is in.

## What a shop sees

- **The way in.** « Argent de la boutique » gets one line under its sums, « Compte de versement », for whoever reads that page: the owner and the finance role.
- **« Compte de versement ».** One account: its network and its last two digits, « Vérifié », « Vérification en cours » or « Refusé », one sentence when payouts wait for something, and when it was given, so that an owner sees a change they didn't make. Whoever follows several branches of the shop reads « Un seul compte pour toutes les boutiques de l'entreprise. »: the page stands under one of them.

| The account | What the payouts wait for |
|---|---|
| verified, the 72 hours passed | nothing: no sentence |
| verified, before | Aucun versement avant le 11 décembre à 10 h. |
| being checked, before the 72 hours | Vos versements attendent cette vérification, et au moins jusqu'au 11 décembre à 10 h. |
| being checked, after | Vos versements attendent cette vérification. |
| refused: the partner said it isn't in the verified name, it couldn't pay it since, or Mon Bro corrected the name since; the answer doesn't say which | Vos versements attendent, car ce compte ne peut pas les recevoir. Il faut l'enregistrer de nouveau, ou en choisir un autre. |

- **« Changer de numéro »** (« Ajouter un numéro » for a first one) is there for an owner alone. The finance role reads the page without it. An owner who can't give one yet reads why in its place: « Votre boutique doit d'abord être vérifiée. » (no verified name), or « Aucun réseau mobile money n'est disponible pour le moment. » Before the change, one sentence says its cost: a code by SMS, then payouts that wait for the check, and 72 hours at least.
- **The change, in two steps:**
    1. the network, the number and whose account it is, « Le propriétaire » or « La boutique »: nobody types a name. With one network or one name, it's chosen already. « Recevoir le code » sends it.
    2. the code, over the new account written in full, network, number and whose name it's in, to read once more. The code goes to the owner's own number, whose last two digits are shown, never to the new one. « Confirmer ce numéro » makes the change and comes back to the account, which now says what its payouts wait for.
- **« Modifier ce numéro »,** and Android's Back, return to the first step with what was typed. The code isn't tied to the account, so « Continuer » sends no other while it still works.
- **An answer that never came:** the server may have made the change. So the same one alone can be sent again, « Réessayer », with nothing to edit; or « Voir le compte actuel », and Android's Back, lead to the account, which is read again and says what stands. Never another number typed over one the server may already have.
- **What's refused:** a code that's wrong or too old, on its field and in the same words (T21); a network or a name no longer offered, on its own field, the page read again; too many tries, whose wait counts down and holds that request alone (a wait before another code leaves the one received to use). The first refused field takes the focus.
- **Offline:** the account as last read, with its hour, its button off. What's typed stays, but the code, which goes when another tab is chosen (T13).
- **Another role:** « Accès à l'argent de la boutique refusé », and nothing is asked of the server.

## How it's built

- `src/api/payoutAccount.ts`: the read, the code, the change; the answer's fields listed one by one (T9). A state this version doesn't know reads as being checked, never as verified. `src/api/shapes.ts`: the guards; a number longer than two digits is refused as an answer (T13). `src/api/cache.ts`: the read goes when the right to it goes; nothing of it is kept on the phone (T14).
- `src/pro/accountWords.ts`: every word of the page. The 72 hours end by the server's time now (T1).
- `src/pro/AccountFlow.tsx`: the page, and the change. **The whole number and the code live in the form's state and leave in one request;** no query, no storage and no message holds them, and the command's key is held beside a mark of the body, not the body (T13). A change whose answer was lost is sent again as it was, and made once (T54). A read begun before the change is dropped, so that it never brings the last account back.
- `src/screens/PayoutAccount.tsx`: `AccountPage`, `AccountNumber`, `AccountCode`. Routes: `app/pro/ventes/compte/index.tsx`, `changer.tsx`.
- **D6:** the filled button is in the bar at the foot. **D1:** Espace Pro's five tabs stay.

## Words no source gives

For the founder to read in the pull request. F10 and the stage's plan give the page's names and « Vérifié ». New here: « Enregistré le … », the table's five sentences, « Refusé », « Aucun numéro pour le moment. », « Ajouter un numéro », « Nouveau numéro », « Numéro mobile money », « Titulaire du compte », « Le compte doit être au nom vérifié par Mon Bro. », « Le propriétaire », « La boutique », « Nous vous enverrons un code par SMS. Vos versements attendront la vérification du nouveau numéro, et au moins 72 heures. », « Un seul compte pour toutes les boutiques de l'entreprise. », « Aucun réseau mobile money n'est disponible pour le moment. », « Au nom du propriétaire », « Au nom de la boutique », « Modifier ce numéro », « Voir le compte actuel », « Confirmer ce numéro », and what each refusal says (`strings/pro.json`, `account`).

## Tests

- `tests/account-words.test.ts`: F10, the table line by line, and the 72 hours to the second.
- `tests/payout-account.test.tsx`: the flows over the fake API: the change from end to end; the whole number and the code in one request and nowhere else; the finance role without the button, even by its address; the manager, the clerk and the cashier refused with nothing asked; a first account; a shop not verified; each answer missing; back to correct without another SMS; another code after the server's wait; a code refused, then accepted; a lost answer sent again under its key, nothing typed over it, and the account read instead; a late read of the last account; two presses; too many tries, with and without a wait, for the code and for the change; each field the server refuses; an owner no longer one; another shop; the simulation's label; offline and failing.
- `tests/api-shapes.test.ts`: the contract's examples, answers refused, and planted values kept nowhere.

## The Lab

16 states: the account: as drawn, none, a shop not verified, the finance role's, being checked, before the 72 hours, refused, opening, failed, offline; the new number, and one to correct; the code, one refused, too many tries, no answer.

## After the independent review

One fresh subagent read the slice, with throwaway tests over the fake API: 2 must-fix, 6 should-fix, 10 small. It found the number and the code in the change's request alone, and nobody but an owner able to change the account.

- **Must-fix, fixed:** after a lost answer, an owner could type another number and read « Le code est incorrect ou expiré » while the first one stood. « An answer that never came », above, is new.
- **Must-fix, fixed:** a read begun before the change could bring the last account back on the screen.
- **« Réessayer » skipped the form's checks,** and a name withdrawn while the code was typed left « Confirmer ce numéro » doing nothing: both go back to the field, and say so.
- **Refused fields were silent for a screen reader:** each takes the focus, a group of choices included, and the form drawn again too.
- **A limit without a wait held the page for good,** and leaving the step dropped a real one: both fixed.
- **An owner could find no button and no reason;** « Refusé » didn't say why; the 72 hours and the shop's other branches weren't said before the change: said now.
- **Small, fixed:** the button's words once the code has expired; the account's page twice under Back; the shop's check taken back, read at once; the holder on the code's step; the key held beside a mark; the code gone with the tab; the number on one line; the tests' gaps; the Lab's finance header.
- **Answered:** a phone clock set back an hour stretches « Renvoyer dans … » for sign-in too, whose helper this is (`src/signin/clock.ts`). The server still decides, and it's a follow-up of its own.
