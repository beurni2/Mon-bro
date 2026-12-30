# The app: a shop's own details on a product, written or in its voice

Branch `app/st6-product-details`, after the founder's words of 29 December 2026, 19:41 UTC: « on merchant's boutique espace pro
when tap the name of the product that I added it's [not] showing, it is showing only when I type the marque. And on espace pro
when adding a product to ma boutique add the option where merchant can put other details he want to tell the buyers or add an
audio recording option where merchant can record a few seconds audio of the product details so buyers can tap and listen ».

They saw five screens and chose « Build it, shown at once » at 19:50 UTC. The server's part is `api/st6-search-by-family` (the
search) and `api/st6-shop-details-contract`, then its server (ADR-092, FQ157, migration 0108).

Sources: ADR-092, FQ157; ADR-089 (a shop lists a product on one page); FQ89 (what a shop publishes is public at once); FQ22,
T63 (who hears personal data); FQ60 (30 seconds); T6, T9, T14, T15 (who reads what); T48, T49, T50, T51, T52, T54; T61 (Expo
Go's modules); T71, T72 (an offer keeps what it was sent with); T73 (every shop drawn the same); spec §19 (reports).

## What a shop does (M07, the product's page)

- Under the price and the stock, **« Autres détails · facultatif »**: 300 characters at most, and **« Enregistrer votre voix »**,
  30 seconds at most. Both optional; the page's one button saves everything.
- The recording is listened to, recorded again or taken away before it's kept. Nothing leaves the phone before « Enregistrer »;
  the copy on the phone is deleted once it's saved, replaced, taken away, or the page left.
- A link or an e-mail address is refused in the note, by the server and, before it's sent, by the page, with the same
  `holdsLink` of `packages/domain`: buyers find the shop in Mon Bro. The note goes as the server keeps it (`tidyNote`).
- What looks like a phone number is said under the note, « tout le monde pourra le lire », and stays as written (FQ157).
- A new note or recording takes the place of the old. What's left out of a save that touches them is taken away; a save that
  changes neither says nothing of them, so the price is still saved while the server doesn't take them yet.
- Another condition is another product: its details are its own, and what was typed for one never goes to the other.
- Mon Bro took them off: the box is empty and says so. The same words typed again alone are refused under the note, since
  the server would change nothing.
- **What stops a recording:** the phone refuses the microphone (the way to its settings), a call or another app, a phone that
  can't start it, less than a second. Each is said under the button, the rest of the page stays as typed. A photo opened over
  the page ends the message and keeps it. While it records, nothing is saved: « Arrêter » comes first.
- **Once « Enregistrer » is pressed** it goes on though the page is left, as an offer's photos do. New or used can't be changed
  under it, and another branch chosen meanwhile, on the page or after it, stops it before anything is saved (T20). Its page
  left, a save not known to be done is said on Mes produits.
- **Sending** (`src/api/uploads.ts` `sendRecording`): a signed address for the branch, one `PUT` of the exact bytes, then the
  server's check, waited for a minute at most. One key a recording, so a try whose answer was lost sends it once (T54).

## What a buyer reads and hears

- **In Le Prix du Jour (B11)**, under each shop's price: « Détails de la boutique », its words, « Écouter la boutique » with
  how long it lasts, and « Signaler ». The same for every shop (T73); a shop that says nothing shows nothing. The words are
  drawn as plain text, six lines at most, without the characters that hide or pile up (`plainNote`), and a screen reader says
  whose they are first: they're the shop's, never Mon Bro's.
- **On an offer (B09)**, after its terms: the same, as they were when the offer was sent (T72). Not in the comparison.
- **The sound is asked for at the press** (T52): the page's answer says how long it lasts, never where it is. The server gives
  an address good for ten minutes; the app plays it and keeps it nowhere (T14). One plays at a time; a second press, its end,
  another page or another app stops it. A recording that can't be reached says so and may be pressed again; one that's gone
  says so, and the page's next visit reads what the shop says now.
- **« Signaler »**: the panel of a message's report (spec §19), its five reasons, the shop never told. A guest signs in first and
  comes back to the page, with the zones they were comparing (T19). Studio decides, and can take the details off (the web lane's part).
- **No AI hears a recording**, and nothing of it is written down (T63, FQ22). It's never in a push, a share card or a public page.

## « Savon » under the brand's name

A shop that types « savon » now finds « Citec »: the line says why, « Savon · 200 g », unless the name says it already as whole
words (`src/pro/shelfWords.ts` `foundLine`).

## A reservation's photo, heard

A reservation's card, in Mes réservations and on Accueil, drew « représentative » on a photo of a product like the one reserved,
and a screen reader didn't hear it. It does, as on every other card (T71; `src/screens/MyReservations.tsx`).

## Where it is

| What | Where |
|---|---|
| The page's block | `src/screens/OwnDetails.tsx`, `src/pro/ProductPageFlow.tsx` |
| The shop's recording | `src/pro/ownVoice.ts`, with B05's recorder (`src/requests/recorder.ts`) |
| A sound played | `src/requests/sound.ts`, `src/ui/VoiceNote.tsx` |
| What buyers get | `src/api/shopDetails.ts`, `src/requests/shopSays.ts`, `src/screens/ShopSays.tsx` |
| The report | `src/requests/detailsReport.ts`, over `reportFlow.ts` and `reporting.ts` (taken out of `ThreadFlow.tsx`, unchanged) |

Two new pictograms, « lire » and « arrêter », are drawn with the founder's five screens (`src/ui/Icon.tsx`).

## Words

New, in vous (`strings/pro.json` `products.page.details`), in tu (`strings/buyer.json` `shopSays`) and in neither
(`strings/shared.json` `sound`).

## Lab states

M07-details, -enregistrement, -message, -message-ecoute, -message-supprime, -micro-refuse, -retires, -numero, -a-corriger, M07-produit-non-confirme; B11-details,
-details-ecoute, -details-injoignable, -details-signaler, -details-signales; B09-offre-details.

## Checks

- `tests/product-details.test.tsx`: the save (none, both, a lost answer, a refusal of each kind), the recorder's ends, the
  copies deleted, a second « Arrêter », the page left and another branch chosen under a save, B11 and B09 (nothing asked before the press, one at a time, gone, unheard), the report, a guest's report.
- Each fault the two reviews found was put back, and a test failed on it.
- The five approved pictures against the app's at 390, 320 and 200 %.
- On a phone, by the founder: the microphone, the sound itself, TalkBack or VoiceOver over « Écouter ».
