# The app: an owner has a shop's new address checked

Branch `app/st6-address-check`, after the founder's answer to FQ146 of 27 December 2026 (« No, check it first »): an address
a shop adds once its file has been sent meets no buyer until Studio has checked it. The server's part and its rules are in
`docs/plans/stage-4-branch-check.md`. Sources: spec §2, §18; ux §16 (M02, M03, M04); FQ146; T1, T6, T13, T14, T20, T48, T52,
T53, T54.

## The rule

- **One place.** Boutique already says where the business's file stands. At a shop added since, it says where that shop's own
  check stands instead, until it's approved. No new tab, no new way to look for.
- **The owner is never left waiting for nothing.** A shop just added opens on this page. As long as it's the owner's turn (to
  send, or something asked), it's the first line of Accueil too.
- **Whoever works there knows why nothing comes in:** their role's page says the shop isn't verified yet. What Studio asks,
  and why, stays the owner's (T9).

## The page, by state

| `Merchant.branch_checks[].state` | What it shows |
|---|---|
| `to_send` | What Studio will look at, to check and correct: the address, the zone, the hours, the façade's photo. « Envoyer pour vérification » |
| `submitted` | En examen, and when it was sent |
| `needs_information` | Studio's words, a field for each thing asked (the address, the zone, the hours, the photo, a document), « Renvoyer les éléments demandés » |
| `rejected` | Studio's reason, and « Ajouter une boutique »: a refusal is final for the address, which may be added afresh |
| `approved`, or none | The business's own page. If the business's file asks something about a shop, it's never answered from an address approved by its own check: the page names the shop to choose |

- Until it's approved, one line says what it means: « En attendant, elle ne reçoit pas de demandes. Vous pouvez préparer ses
  produits et son stock. » The ways to the products, the stock, the prices, the fiche and the team stay.
- When the business's file waits for an answer too, a line names the shop to choose for it.
- A business refused shows its own page: nothing can be sent for a shop of it, and Accueil doesn't ask for it.
- What was typed for the business's file stays while an added shop is looked at.
- When the phone's copy of the business is from before the shop was added, it's read again first. It's never shown as
  approved meanwhile. A copy kept by an earlier version of the app, which can't say it, is dropped (`BUSTER` "9").

## Sending

- As the business's file is sent again (`docs/plans/app-send-again.md`), whose code it shares (`src/pro/branchAnswers.ts`):
  the business is read just before, and the branch if something goes on it; what someone changed elsewhere is shown and never
  written over (another photo put there meanwhile is said first, and the one picked replaces it only at the next press); the
  address, the zone and the photo go in one write; then the document; then
  `POST /v1/branches/{branch_id}/check-submissions`, its key kept for every retry of the same request: an answer to a later one
  is another send. The business's file does the same.
- A photo picked for something no longer asked doesn't go.
- A read of the business begun before the send is dropped once its answer is there, and the business is read again after.
- Sent, answered or asked again from another phone meanwhile: nothing goes, and the page shows where it stands.
- What else the server says is missing (VERIFICATION_INCOMPLETE) is offered too, on the shop as it is now.
- Another shop chosen, or the session over, while a file goes up: nothing more is written or sent for it (T20, T13); the file
  already on its way isn't attached to anything, and the server deletes it (FQ40).
- A document chosen after the page has closed is deleted from the phone at once (T14).
- Offline the button waits with its reason, and nothing goes by itself later (T52).

## The zone

- It's chosen again with M01's picker, among its city's open zones: here, and on the business's file when Studio asks for it
  (`BranchChange.zone_id`). So M02 now answers all nine things Studio can ask.
- A zone that has closed is said on it at once. When another shop of the file has one, the page names that shop.
- The server refuses it once the address was judged or has answered a buyer: said on the zone, which shows again as it was.
  The rest can still be sent.
- Another city's zone can't be chosen: one city is open for the pilot, and an address in another city is another shop.

## New words

For the owner:

- « Faites vérifier cette boutique », « À envoyer », « L'équipe Mon Bro vérifie chaque boutique avant de la montrer aux
  acheteurs. », « Envoyer pour vérification »
- « La réponse de l'équipe Mon Bro s'affichera ici. »
- « Photo choisie, prête à envoyer. », « Document choisi, prêt à envoyer. », « PDF, JPEG ou PNG, 10 Mo au plus. », « Ajoutez une
  photo de la façade. », « Ajoutez ce document. »: « le dossier » is the business's, never said of one shop
- « Cette boutique a été refusée », « Cette boutique n'a pas pu être vérifiée. », « Elle ne recevra pas de demandes. Vous
  pouvez ajouter la boutique à nouveau. »
- « En attendant, elle ne reçoit pas de demandes. Vous pouvez préparer ses produits et son stock. »
- « Le dossier de votre entreprise attend aussi une réponse. Choisissez {Maison Awa · Gounghin} en haut de la page. »
- On the business's page, at a shop approved by its own check: « Pour répondre, choisissez {Maison Awa · Gounghin} en haut de la
  page. »
- On Accueil: « Faire vérifier cette boutique », « Répondre à l'équipe Mon Bro »
- « La zone de cette boutique ne peut plus changer. Contactez l'assistance. », « La zone de la boutique {Maison Awa · Pissy}
  n'est plus ouverte. Choisissez cette boutique en haut de la page, puis une autre zone. »

For everyone who works there: « Cette boutique n'est pas encore vérifiée », « Elle ne reçoit pas de demandes pour le moment. »,
« Voir sa vérification » (the owner); once refused, « Cette boutique a été refusée », « Elle ne reçoit pas de demandes. »

Changed: « Il manque encore des éléments. Ajoutez-les, puis réessayez. » and « La boutique a changé entre-temps. Vérifiez, puis
réessayez. », which read « puis renvoyez », also said to someone who has never sent anything.

Gone: « Zone de la boutique », « Si ce n'est pas la bonne, contactez l'assistance. », « La zone d'une boutique n'est plus
ouverte. Contactez l'assistance. »

## States

`M02-boutique-ajoutee`, `-a-corriger`, `-hors-ligne`, `-examen`, `-informations`, `-refusee`, `M02-repondre-ailleurs`,
`M03-role-boutique-non-verifiee`, `M03-role-boutique-refusee` and `M04-boutique-a-verifier`, built from components: M01's and F25's fields, M02's status card, F32's page, F19's card. No
handoff: nothing on them is new to the brand.

## For the web lane

Once this is on `main`, Studio may ask for all nine items on a business's file, and for all five on an address's check
(`apps/studio/src/verification.ts`).

## Tests

`tests/address-check.test.tsx` over the API double, which now has `submitBranchCheck` and the zone's rules, and the zone's
cases in `tests/send-again.test.tsx`.

## After the independent reviews

Two fresh reviewers read the first version, one of them for privacy alone.

- **Must fix, one:** at a shop approved by its own check, the business's file could be answered with that shop's photo, zone or
  document, so what Studio had asked about never came. The page now names the shop to choose. It was so before this page, too.
- **Should fix, eight:** « À envoyer » could come back after the send; what went missing after the page was read stayed shown as
  there; what was typed for the business was lost when an added shop was looked at; a key kept from a lost answer could be used
  for Studio's next request, on both pages; Accueil's line at a refused business, and after a send from another phone; a photo no
  longer asked for still went; a document could change shop when its picker was closed without choosing.
- **Smaller, all taken:** what staff read at a refused shop; « Service indisponible » said for a moment, or offline; « le dossier »
  said of one shop; a second Boutique opened over the first; the document chosen too late; the Lab's missing states.
- **Tests:** each point has one, and so does each promise the reviewers found without. Faults were then planted one by one in the
  final code: 65 of them. A test noticed 56, and three more once a test was added for each (an answer about another branch
  already chosen, the answer kept when the business can't be read after, a reason from before shown again). Three showed code that
  could be simpler: one rule for the reads begun before a send, and a read that served nothing taken out. The last three change
  nothing a person can meet: another rule already holds each.

**Known, not here:** a shop refused, then added again, leaves two lines with the same zone in « Changer de boutique »: `GET /v1/me/pro`
doesn't say which one was refused. Asked of the api lane.
