# Simplification, part 2 · A shop answers a buyer on two pages

`app/st2-simple-answer`, the app lane. ADR-067.

The second of the seven parts the founder chose, in that order, on 23 December 2026 ("very simple and easily understandable"). As they read it on the card: "Two pages. First: what the buyer wants in three lines, then your price, the warranty and how long it holds. Then a check of what the buyer will read, and « Envoyer »."

Answering took up to four pages: the request, « Préparer une offre », a page of guidance that asked the shop to write, then a form of nine blocks and a preview. The same product, shop, role, reference and quantity came back on each.

## What a shop sees now

1. **Demandes (M05).** One card per request, the whole of it the way in: the product; what the buyer requires beyond its title; « 1 article · Neuf »; « Expire le … »; a badge when the shop has already answered. The shop's own registration, the reference and the zone aren't on it.
2. **The answer page (M05 and M06 in one).** The request on one card: the product and what's required, how many and in which condition, what's wished for (« Souhaité : 4K »), the buyer's words in quotes, their photo, the expiry, the reference. Below it « Votre offre »: the product it answers with and how many are free here, « Votre prix », the warranty, « Offre valable jusqu'au », « Ce produit est disponible dans cette boutique. ». Photos and fees wait behind « Ajouter une photo ou des frais ». One line, « Décrire mon offre avec mes mots », opens the AI help for whoever wants it.
3. **« Vérifiez votre offre ».** What the buyer will read, the total first, then « Envoyer mon offre ».

A revision and a reconfirmation use the same page and the same check, from the offer's page.

## What doesn't change

- The commands, their keys and retries (T54: a send of unknown end keeps its page until it's settled, whatever the request reads meanwhile), the draft kept per branch and request, the photos' uploads, the server's time and expiry (T1), the refusals and their words' meaning, and what goes to the server: the same body, field for field.
- **T8, T9, T14.** Nothing more of the buyer is read or shown: their words and their photo only where the branch may answer, as before. A buyer's budget isn't in what the app receives.
- **T20.** The active branch is in every header, and named above any button that changes stock or hands goods over. Sending an offer does neither, so the check page names it once, on the card the buyer will read.
- **T22, T23.** « {n} disponibles » is the server's free stock, without what is reserved or in a campaign. A product not marked available in Mes produits says so under its name, because the server would refuse the offer. So does one with no stock counted, or with fewer units free than the request asks for. The shop still confirms the availability for each offer, and afresh when the buyer revises the request under the form or the product no longer matches it.
- **T27.** « Prix unitaire » and « Frais obligatoires » stay apart; the total is on the page when it isn't the price again (several articles, or fees), and always on the check.
- **T65.** Who sees a request, and with which registered product, is the server's answer.
- **T67.** A proposed value still waits for the shop's own confirmation, one by one; « Retirer » gives back what the shop had typed. No session opens before the shop asks for the help.
- **T71, cat §4.1.** A catalog photo keeps its label. A used article needs a photo of itself: the optional part is open from the start for one.
- A request the shop has answered, one paused, ended, expired or out of reach keeps its own page (M05), as before.

## Screens

| State | Before | Now |
|---|---|---|
| `M05-liste`, `M05-liste-etats`, `M05-liste-hors-ligne` | a card with the product, its photo frame, its terms, the registration's rows and a button | one card, one touch |
| `M05-detail` | the request, its exigences one row each, the registration, « Préparer une offre » | the request's card, then the offer's form |
| `M06-redaction` | a page of its own, nine blocks | in `M05-detail`, five fields |
| `M06-photo-ou-frais` (new) | in the form | the optional part, open |
| `M06-reviser` (new) | the same form | the answer page under « Réviser votre offre » |
| `M06-apercu-acheteur` | the price's three rows, the condition, the stock and the shop twice | the total, then only what adds to it |
| `M06-decrire-l-offre`, `M06-offre-preremplie`, `M06-explication`, `M06-guidage-indisponible` | first, before the form | only once asked |
| `M05-a-reconfirmer`, `M05-expiree`, `M05-en-pause`, `M05-deja-repondu` | the request in rows | the request's card, one sentence, the next step |

The offer's own page (« Mon offre ») shows its card the same way: the total first, then what adds to it. Its other parts, conversations and « Offres » keep their pages: part 3 takes their repeated labels.

## Tests

The rules first: `tests/lead-words.test.ts` (what the buyer wants, each thing once; the expiry by the server's time) and `tests/offer-words.test.ts` (the free units, never those held; when the total shows). Then `tests/leads.test.tsx`, `tests/offers.test.tsx`, `tests/offer-guide.test.tsx`, `tests/lead-report.test.tsx`, `tests/lead-thread.test.tsx` and `tests/screens.test.tsx` on the new path. Every command, key, privacy, draft and refusal test keeps its assertions; only the way to a page changes.

## Review

A fresh subagent read the work before its first commit (behaviour, privacy, stock and money, words, accessibility, tests): 2 must-fix, 7 should-fix, 6 nits. Fixed, each with its test:

- a request the buyer revised under the open form kept the box ticked while its words went from one article to three: the box is unticked, the price kept, the change said (`tests/offers.test.tsx` "a request the buyer revises under the form…");
- a product that no longer matched left the form asking for a choice it didn't offer: the one that matches takes its place (`src/pro/offerWords.ts` `registrationOf`; "a product that no longer matches…");
- an offer refused because the request had paused or expired landed on that page with no word of it, and a send of unknown end lost its « Réessayer »: the page says it, and the form stays until the send is settled (`src/pro/LeadsFlow.tsx` `LeadPage`; "an offer refused because the request paused…", "a send nobody knows the end of keeps its page…");
- an iPhone's swipe stayed off on the page that took the form's place;
- « Retirer » on a proposed value erased the shop's own (`tests/offer-guide.test.tsx` "« Retirer » gives back…");
- the proposed price said « Votre prix » when several articles are asked: « Votre prix pour un article »;
- the buyer's words showed on paused, expired and answered requests: only where the branch may answer;
- the free units went away once the AI help proposed the product, and nothing said when they were too few;
- « Préremplir mon offre » did nothing while an earlier message was still on its way ("Décrire left while the words are on their way…");
- the opened photos and fees take the reader's focus; « Une photo est obligatoire en cas de défaut visible. » stands under their button; the check page says « Neuf · en stock », as the buyer reads it; two leftover words.

### Found by the screenshots

`M06-photo-ou-frais`, the first Lab state with a photo picked, showed an empty space where « Photo 1 · prête à envoyer » and « Retirer » belong, twice, on both runs at `8e00161` and `7f2bbe7`. The two stood in one row, on `main` too: a button's words grow to its width, so React Native's layout gave the button the row's whole width and the line none, a column of single letters 600 points tall with nothing of it on the page (`docs/LIMITATIONS.md`, 2026-12-23). « Retirer » now stands under the photo's line (`src/screens/Offers.tsx` `Options`). It was the one such row in the app; `tests/screens.test.tsx` "names every control…" now refuses one in any Lab state, and fails on this state with the old row.

Not changed: the buyer's photo is read again each time the form comes back from the check page. Its address lasts an hour, and the request is read again whenever the app comes back to the front.
