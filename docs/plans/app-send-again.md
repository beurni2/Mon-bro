# The app: a shop answers everything Studio asks for

Branch `app/st6-send-again`, after the founder's « Fix them first » of 27 December 2026. Sources: spec §18 (registration,
« needs information »), ux §16 (M02), handoff 1's F21, F25 and F41, T13, T14, T48, T52, T53 and T54.

## The rule

Studio can ask a shop for nine things (the contract's `VerificationItem`). Whatever it asks for, M02 / Informations
demandées has what it takes to answer it, and « Renvoyer les éléments demandés » is there. No item waits for a later
version of the app.

## What the page has for each

| Asked | On the page | Where it goes |
|---|---|---|
| Name | « Nom commercial », the name as it is | `PATCH /v1/merchants/{id}` |
| Number | « Téléphone professionnel », empty, with « Indiquez-le en entier. Celui que nous avons se termine par 27. » under it: the phone never holds the number (T13), so it's typed again | the same write |
| Categories | M01's chips, the shop's own already chosen | the same write |
| Address | « Adresse de retrait » (F25, unchanged) | `PATCH /v1/branches/{id}` |
| Hours | the hours as saved, and « Modifier les horaires », which opens F41's page | that page saves them |
| Zone | the zone as it is, with who to tell when it's the wrong one | nothing: no route changes a branch's zone yet (below) |
| Façade's photo | the photo card (F25, unchanged) | the address's write |
| Documents | a card for each (F25, unchanged) | the submission |

- The order is Studio's order of the items: the fields, then the photo and the documents, as F25 has them.
- The business goes first, then the branch, then the documents, then the submission. Only what changed is written; what
  the shop finds right as it is goes again unchanged.
- **Read before written.** The business is read again before every send, whatever the cache holds, and the branch when its
  address or its photo is about to change. A file sent or decided from another phone meanwhile is changed no more: the page
  shows where it stands. One that Studio sent back again meanwhile isn't sent before the person has seen what's asked now.
- **Nobody's change is written over.** The page remembers what the server had when each answer was begun. If the server
  now has something else, which isn't what was typed either, that answer alone shows what's there now, « La boutique a
  changé entre-temps » is said, and nothing goes before the person has looked; the other answers stay as typed. What
  wasn't touched here is never sent back.
- Each write still has its version (`If-Match`), for a change between the read and the write.
- A retry doesn't send again what the server took: the number and each file are remembered on the page, the name, the
  categories and the address are compared, so a lost answer costs nothing.
- Without a network it fails at once and says so. Nothing goes by itself once the network is back (T52).
- What's missing is said on its item. The first one refused is brought up, takes the focus or is said, on every try (ux
  §03). While something the page starts from is still being read, the button waits; when it can't be read, « Réessayer »
  reads it again.
- **What Studio didn't ask for but the file lacks.** The server judges the whole file, every branch of it. What it says is
  missing is offered too: this branch's photo or hours, or the categories when none of the shop's is offered any more. When
  it's another branch that lacks one, the page names that branch; chosen at the top of the page, it has the same page, with
  what it lacks. The answers about the business and its owner stay; the address and the photo are each branch's own.
- **Another branch or business chosen while it's being sent:** nothing more goes for the first (T20). A document stays the
  one of the branch it was picked at, and nothing typed or picked for one business shows on another's page.
- The number typed is in the page's memory only, and goes with it.

## New words

- « Indiquez-le en entier. Celui que nous avons se termine par {27}. »
- « Zone de la boutique », « Si ce n'est pas la bonne, contactez l'assistance. »
- « Il manque la photo ou les horaires de la boutique {Maison Awa · Pissy}. Choisissez cette boutique en haut de la page pour
  les ajouter. », and for this branch « Il manque encore des éléments. Ajoutez-les, puis renvoyez. »
- « La demande a changé entre-temps. Vérifiez, puis renvoyez. »
- « La zone d'une boutique n'est plus ouverte. Contactez l'assistance. »
- « Une catégorie n'est plus proposée. Vérifiez votre choix. », « Indiquez les horaires. »
- Gone: « Les éléments demandés pourront être envoyés depuis l'application prochainement. » and « Les autres éléments
  demandés… », with the list of the items by name that went with them.

## The zone

The contract's `BranchChange` has no zone (« it keeps its zone »), so neither the shop nor Studio can change one. The api
lane is asked for it while the file is a draft or sent back, before anything is sold there. Until then Studio doesn't ask
for a zone (the web lane's list holds the items the app can answer), and a file already asked for one can be sent again
with the zone shown. One case stays shut until then: a zone closed since, which only another zone can answer. The picker is
M01's, in its own small branch once the server has the route.

## States

`M02-informations-entreprise` (the name, the number, the categories and the hours) and its foot, built from components:
M01's fields, F41's words. No handoff: nothing on the page is new to the brand.

## Tests

`tests/send-again.test.tsx`, 61 tests over the API double, which now has `updateMerchant`: each of the nine items alone,
answered and sent; a request that names nothing; all of them at once with the order of the writes; what's unchanged; the
first refused of each item, twice; each refusal on its item; the lost answers; each change made elsewhere, in the background
or meanwhile; the file sent from another phone, before and between the writes; another branch without its photo; the network
gone in the middle; another branch or business chosen before, between and during the writes; the number kept nowhere; and what's typed kept through the hours' page, the file's and another branch's.

## After the review

A fresh reviewer, with 20 deliberate faults, found four points to fix before merging: a file that stays refused for something
the page doesn't show; an address read at the start and sent back untouched; a file changed after another phone had sent it;
and a conflict on one answer that dropped the others. Reading again before writing, comparing each answer with what it was
begun from, and offering what the server says is missing settle the four, and most of the smaller points: the send that went
on by itself after a cut, what a branch switch lost, « Envoi… » while Espace Pro's access was read again, and the messages
said together. Nine of its faults had no test; each has one, and 23 were planted again on the new code.

A second fresh reviewer looked at privacy and at what goes wrong on a weak network. One point to fix before merging: a send
begun at one branch went on after another was chosen. Six smaller ones: a request that changed meanwhile, a document filed
under the branch chosen last, a closed zone said as something to add, a refused document not brought up, a refusal said
twice, and a photo's refusal said late. All are fixed, each with its test, and 17 more faults were planted: each is noticed.
