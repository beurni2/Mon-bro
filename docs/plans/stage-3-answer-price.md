# Stage 3, app, slice 6: a shop answers a price request (M09)

Branch `app/st3-answer-price`, after `app/st3-ask-price`. The stage's plan is `docs/plans/stage-3-app.md` §4, row 6. It needs the api lane's contract part 2 on `main`, and its server on `dev`, before it goes out.

**Sources.** Spec §6 (« A privately negotiated answer belongs solely to the intended buyer »; Demander le prix), §18 and §35 (A07); ux §16 (M07–M09: « When replying to Demander le prix default to “Répondre à ce client”. Explicit “Publier aussi comme prix en boutique” starts a separate public confirmation. »); T1, T2, T8, T10, T11, T20, T52, T54, T65; FQ110, FQ114; ADR-067. Frames: M04 / Prix à confirmer, M09 / Prix demandés, Au client, Réponse envoyée, Publier aussi en boutique (handoff 6; differences D1, D2, D3, D12, D13, D16).

## What a shop sees

1. **Accueil (M04).** One more line, « 1 prix demandé », the last of « À faire maintenant ». It counts products, not buyers, and opens Demandes.
2. **Demandes.** A short section « Prix demandés » above the buyers' requests: one line per product, however many buyers ask (A07): its name, « 2 clients demandent ce prix », « Jusqu’au 4 décembre à 10 h » (the first of them to stop waiting). Once each has an answer, the line says « Réponse envoyée » in their place, so an answer can still be found. No line, no section.
3. **« Prix demandé »**, the page behind a line. One buyer at a time, the one who asked first: « Client 1 sur 2 · demandé aujourd’hui à 10 h », « Votre prix », « Seul ce client verra ce prix, pendant 24 heures. », and one button, « Répondre à ce client ». With one buyer, « Demandé aujourd’hui à 10 h » alone.
4. **Once sent,** the same page says « Réponse envoyée à ce client · 13 800 F CFA », and offers « Répondre au client suivant » when somebody still waits, « Publier aussi comme prix en boutique », and « Retirer cette réponse ».
5. **« Publier un prix pour tous »**, a page of its own: the product, « Prix en boutique » with the shop's own last price, never the private amount, « Tous les acheteurs le verront dans Le Prix du Jour pendant 24 heures. », « Publier ce prix » and « Annuler ». It's M08's confirmation of one line, a second command. Back on the product's page, « Prix en boutique : 14 500 F CFA » and until when stand where the way to publish was.

## Readings chosen

- **Correcting an answer is taking it back.** The contract lets a shop answer again or take an answer back. The app has one way: « Retirer cette réponse ». The buyer no longer reads it, waits again, and the form for them is there again. So a mistyped price has a way out before anyone reserves at it, without a second form. No frame draws it.
- **The other answers that hold** are listed at the page's foot, « Vos réponses »: which client, how much, until when, each with « Retirer ». Without it an answer could only be corrected in the minute it was sent. Taking one back there leaves the page with its client, and the price typed for them.
- **A client whose answer was taken back keeps nobody else waiting:** « Répondre au client suivant » stands under their form, and from then on those never answered come first.
- **« Publier aussi… » shows only when it would do something:** not while buyers already see the shop's price, nor while the product is out of stock in Mes produits or in the counted stock. The shop changes those in Boutique. A price already confirmed that buyers don't see says why: « Les acheteurs ne le voient pas : aucune unité libre dans votre stock. »
- **The field starts empty** for each client. The amount given to one isn't put in front of the next.
- **Nothing of this is kept on the phone.** An answer is private to one buyer (T11), and the list changes by the hour. Offline, what was read in this visit stays on the page and nothing can be sent.

## How it holds

- `src/api/branch-inquiries.ts`: the list, one product's row, an answer, taking one back; each field by name (T9).
- `src/pro/askedWords.ts`: who still waits, whose answer holds, whose turn it is, by the server's time (T1, T2), and the words.
- `src/pro/AskedFlow.tsx`: the section, the page, the publishing. The page holds on to its client: a list read again never moves a typed price to somebody else. Each send is one command under one key until the server answers (T54).
  - No answer: « Ce prix n’est peut-être pas envoyé. », or for a way back « Votre réponse n’est peut-être pas retirée. »; the row is read again, and once it says what was sent stands, that's the outcome.
  - A colleague answered meanwhile: the page says so and shows their answer.
  - The client's 24 hours passed, or the product is no longer this shop's: « Ce client n’attend plus de réponse. », and the next one.
  - Publishing: another price published meanwhile is said, with its amount, before anything goes over it. The page closes by itself only while it's the one shown.
- `src/pro/LeadsFlow.tsx`: each list of Demandes shows as soon as it's read; a slow one never holds or hides the other.
- `confirm_prices` alone opens any of it (T20); another branch chosen closes the page.
- `src/pro/amounts.ts`: the one check of a typed price, for M08 and these pages.

## Tests

`tests/answer.test.tsx`, over the router and the fake API, and `tests/asked-words.test.ts`:
- A07 on the shop's side: two buyers, one line; the first is answered alone, and nothing the shop reads names a buyer;
- a private answer publishes nothing: no price is posted until « Publier ce prix », and its field never starts from the private amount;
- a client's place, time over, answered by a colleague, gone; a lost answer sent again under the same key, or found done;
- taken back: the client waits again, and the next answer goes at the version read; from « Vos réponses », nothing typed is lost;
- publishing: a lost answer, a colleague's price, the page left before the answer comes, the last client gone, the product gone from the list;
- a slow list beside a quick one;
- roles, another branch, offline, and nothing kept on the phone.

Lab: M04-prix-a-confirmer, M09-prix-demandes, M09-au-client, M09-reponse-envoyee, M09-publier-aussi-en-boutique (framed); M09-deux-produits, M09-un-client, M09-client-suivant, M09-vos-reponses, M09-client-parti, M09-reponse-retiree, M09-plus-personne, M09-hors-connexion, M09-publier-sans-reponse (built from components). 536 states in all, of the 580 the workflow takes.

## New words

Beyond the frames': « 1 client demande ce prix », « Réponse envoyée », « Demandé aujourd’hui à 10 h », « Vos réponses », « Client 1 », « Retirer cette réponse », « Retirer », « Réponse retirée. », « Ce client n’attend plus de réponse. », « Plus aucun client n’attend ce prix. », « Revenir aux demandes », « Cette réponse a changé entre-temps. Vérifiez-la. », « Ce prix n’est peut-être pas envoyé. Réessayez. », « Votre réponse n’est peut-être pas retirée. Réessayez. », « Vous ne pouvez plus répondre pour cette boutique. », « Ce prix n’est peut-être pas publié. Réessayez. », « Ce prix a changé entre-temps. Vérifiez-le, puis publiez de nouveau. », « Un autre prix a été publié entre-temps : 14 250 F CFA. Vérifiez le vôtre, puis publiez de nouveau. », « Prix en boutique : 14 500 F CFA. Les acheteurs ne le voient pas : aucune unité libre dans votre stock. » (or « indisponible dans Mes produits »), « Rien n’a été publié : les acheteurs ne voient pas vos prix pour le moment. », « Les prix demandés ne se chargent pas. »

## Review

One fresh subagent, on a copy of its own: 4 must-fix, 6 should-fix, 5 small, and 27 mutations, 15 of which survived. No private amount reached another buyer, was put in front of everyone or was sent twice.
- **Fixed, each with a test:**
  - a publish that ended after the shop had left its page moved it again;
  - Demandes hid the buyers' requests while the prices asked for were slow;
  - a lost take-back spoke of a send;
  - a price published by a colleague was to be checked without being shown;
  - a product gone from the list, or the last client gone, closed the publish page without a word, and lost what was typed;
  - a price that arrived late, after another was typed, was shown without saying so;
  - « Retirer » on one client erased what was typed for another;
  - a client whose answer was taken back kept the others waiting;
  - a price published that buyers don't see looked like a success;
  - two outcomes a screen reader missed;
  - a take-back refused because it was already done marked the client as gone; a client gone still counted in « 1 sur 2 »; « Pas de réponse », on a page where the answer is the shop's, is no longer said; « Annuler » with nothing to cancel is « Revenir aux demandes ».
- **Tests added for what the mutations let through:** the time a copy was read at (T1), another branch's list (T20), publishing offline, the server's count of those waiting, the field held while sending, an older answer over a newer, the focus on the next client's field.
- **Left as it is:** past fifty clients for one product, the row names fifty, so a place may shift by those answered beyond them. The two guards against a second press in the same instant stay unproven by a test: the key is the same, so the server would answer once (T54).
- **Read on the phone shots** (the `app` run 51646906314, at 390 and 320 points and 200 % text): « Ce prix n’est peut-être pas publié. Réessayez. » stood under the field of « Publier un prix pour tous », out of sight behind the bar on a small phone or at 200 %. It stands above the field now, as on the answer's page, and each notice of both pages is brought into view when it comes (`NoticeLine`, `apps/mobile/src/screens/AskedPrices.tsx`; `tests/answer.test.tsx`).
