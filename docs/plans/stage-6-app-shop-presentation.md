# The app: a shop's photo, its words and its voice on its own page

Branch `app/st6-shop-presentation`, after the founder's specification « Mes boutiques » of 31 December 2026 (05:16 UTC), §9.1: « The
merchant's existing business profile becomes the source of information for the public boutique page. Merchant-editable
information: Boutique name. Logo and business photograph. Business description. Phone number. Opening hours. Physical branch
information. Optional boutique voice presentation. » and « There should be no additional storefront builder. » Its first
sentence rules: « very simple, easily understandable and navigable ». At 05:36 UTC they chose « No number for now » for the phone.

The name, the address and the hours are in Espace Pro already. This branch adds the three that weren't: the photo, a
description, the voice. The server's part is the api lane's (`Branch.presentation`, `PublicStorefront.presentation`, migration
0113); the public page is the web lane's.

Sources: ADR-102, FQ166; ADR-100 (Mes boutiques; a shop's first photo stands for its logo); ADR-092, FQ157 (a shop's words and
voice on a product, whose pieces serve here); FQ89 (what a shop publishes is public at once); T6, T9, T13, T14, T15, T20, T47 to
T54, T61, T63, T73; spec §18, §19.

## What a shop does (M20 / Photo et présentation)

- **One page, one button.** « Fiche de votre boutique » leads to it, between « Modifier les horaires » and « Aperçu public ». The
  photo buyers know the shop by, as they see it; « Présentation · facultatif », 300 characters; « Enregistrer votre voix », 30
  seconds; « Enregistrer ». All of it optional, whoever holds `manage_branches` there (the owner, a manager).
- **The photo** is the first of the shop's. Another takes its place and the ones after it stay. From the gallery or the camera,
  as at the registration; a file that isn't a JPEG or a PNG, or over 10 MB, is refused before anything is sent.
- **The words and the voice** are those of a product's page (`src/screens/OwnDetails.tsx`, `src/pro/voiceBox.ts`): listened to,
  recorded again or taken away before they're kept. What Mon Bro took off is said, and the page starts empty.
- **A phone number is refused here**, with a link and an address: on a product's note it's only said (FQ157), but the founder
  wants no number on a shop's page for now (T13). The page says it before anything is sent, and the server refuses it too.
- **Nothing leaves the phone before « Enregistrer ».** Then the photo and the recording, then one change of the branch, at the
  version the page was read at (T54). A try whose answer was lost sends no file twice. Another branch chosen while the files go
  up stops it (T20).
- **Someone else changed the shop meanwhile:** only its address or its hours, the change is sent again by itself; its photo or
  its words, the page says so as soon as it knows, shows what's there, and keeps what was typed.
- Words typed and not saved come back with the page, in memory only; a photo or a recording not saved goes with it.
- **The page left while it saves:** the photo and the voice go up together, each read before the page can take its copy off the
  phone, and the save goes on. One not known to be done is said on the fiche, until the page is opened again. Saved while another
  tab is in front, the page starts again from what the shop has.
- **What was refused stops there:** a photo or a recording the server won't take is brought into view and said again at the next
  press, and the page never closes as if it had gone.

## What a buyer reads and hears

- **On the shop's page (B31)**, under the card with its address and hours, before its plans and products: its words in quotation
  marks, « Écouter la boutique » with how long it lasts, « Signaler ». The same place and words as the public page, agreed with
  the web lane. A shop that says nothing shows nothing, and one that welcomes no buyer for now shows none of it (the founder's §13).
- **The sound is asked for at the press** and kept nowhere (T14, T52), as on a product.
- **The photo** is the one in the lists, on Accueil and at the top of its page (ADR-100).
- **« Aperçu public »** shows the owner the photo, the words and the voice as buyers will have them; none of a shop closed for now.
  The photo's address there is signed and lasts an hour: it's drawn by the image that keeps nothing on the phone (T14).
- **The phone's copies** of a shop from before this version can't say what it tells of itself: they're dropped once
  (`BUSTER` 21), so that no save made from one takes a voice away.

## Found on the way, in a product's page

The words Mon Bro took off, typed again alone, were refused with « Recommencer », the recorder's button, in place of the reason.
The right sentence was in the strings, under the same name twice: « Mon Bro a retiré ces mots. Écrivez autre chose. » It has its own
name now.

## Tests first

`tests/presentation.test.tsx`: the three together in one change, nothing sent before; nothing changed sends nothing; a
number, a link and an address refused; the voice kept while the words change, then taken away; a conflict on the words and
one elsewhere; a lost answer; words taken off; a file that isn't a photo; the page's quotation marks, its voice asked for at
the press, its report; a closed shop, one that says nothing and one this version can't read; the preview; the page left
while it saves, one that fails then, one that lands under another tab; a refused photo said again; the signed photo kept
nowhere. `tests/product-details.test.tsx` holds the pieces both pages share. The contract's examples pass the guards
(`tests/api-shapes.test.ts`).

States: `M20-presentation`, `M20-presentation-remplie`, `M20-presentation-remplie-bas`, `M20-presentation-a-corriger`,
`M20-apercu-presentation`, `M20-fiche-photo-a-verifier`, `B31-se-presente`.

## After the independent review

A fresh reader found nothing private getting out, and 12 faults, all fixed: the owner's signed photo drawn by an image that may keep
it on the phone (T14); a page left or put under another tab while it saved, which could keep an old start or lose the voice; a
refused photo that a second press passed over; an old copy of a shop that could take its voice away; the preview of a closed shop.
A second reading of the fixes found four more, small, fixed too. Each fix has a test that fails without it.
