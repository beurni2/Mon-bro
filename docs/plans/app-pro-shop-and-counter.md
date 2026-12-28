# The app: which shop a page is about, and a counter that says what happens

Branch `claude/espace-pro-179843648912538`, repairs to what's built in Espace Pro. Sources: spec §8, §14, §18; ux §16, §22,
§26; T7, T20, T25, T48, T51, T52, T54; FQ146.

## The rules

1. **A page says which shop it's about, even with two in one zone** (T20). « Maison Awa · Gounghin » is enough while the
   business has one shop there. With another in the same zone, each is named by its own name, without the business's in
   front of it: « Maison Awa · Marché ». One place decides it, `src/pro/place.ts` `shopPlace`, for the header, « Changer de
   boutique » and its questions, the team and its invitations, a count, a handover, a conversation, a product proposed and
   what's published. A shop the person is only invited to counts too.
2. **Two shops of a business in one zone can't have the same name.** « Ajouter une boutique » and « Fiche de la boutique »
   refuse it on the name's field: « Votre autre boutique à Gounghin porte déjà ce nom. Ajoutez par exemple sa rue ou son
   marché. » A shop that Mon Bro refused may be added again as it was (FQ146), and a try whose answer was lost is sent
   again as it was (T54). The server takes both names, as it always did: nothing of a shop already there changes.
3. **What ends alone goes alone.** A conversation or a sale that isn't there any more takes nothing else of the shop with
   it: its lists stay, to be read offline (T52). What the phone holds of requests, one by one, goes with a conversation,
   and what's on the screen of it is read again (T7). The person's own shops are read again at once: if this one is no
   longer theirs, everything of it goes, as before (T20). A list not found, or anything refused, still empties the shop.
4. **Offline, « Confirmer la remise » and « Rechercher » say why they wait,** in words on the page, as Espace Pro's other
   forms do: « Hors connexion : rien ne peut être envoyé pour le moment. »
5. **What takes a form's place is said to a screen reader, once** (ux §22): « Remise confirmée », « Remise non confirmée.
   Vérifiez la vente avant de recommencer. », the receipt already recorded, « Remise suspendue », « Vente terminée », and the
   form that comes back once the sale was checked; what a search found, or that it found nothing; « Invitation
   enregistrée », « Accès retiré », « Invitation retirée »; and an availability that didn't go through.

One new sentence, the refusal of rule 2. No new page, no new package, nothing asked of the server.

## What stays as it was

- Two shops of one business in one zone that already have the same name read alike, by their zone, until one is renamed.
- The server doesn't refuse the same name: two people adding a shop at the same minute could still do it.
- A wrong code sends a screen reader back to its field, which says why, as before (T25).

## Tests

`tests/place.test.ts` and `tests/same-zone.test.tsx` (rules 1 and 2), `tests/api-cache.test.ts`, `tests/threads.test.tsx`
and `tests/lead-thread.test.tsx` (rule 3), `tests/counter.test.tsx` (rules 4 and 5), `tests/staff.test.tsx` and
`tests/products.test.tsx` (rule 5). Each rule was broken on purpose, 36 ways, and a test fails each time.
