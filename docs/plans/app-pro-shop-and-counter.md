# The app: which shop a page is about, and a counter that says what happens

Branch `claude/espace-pro-179843648912538`, repairs to what's built in Espace Pro. Sources: spec §8, §14, §18; ux §16, §22,
§26; T7, T20, T25, T48, T51, T52, T54; FQ146.

## The rules

1. **A page says which shop it's about, even with two in one zone** (T20). « Maison Awa · Gounghin » is enough while the
   business has one shop there. With another in the same zone, each is named by its own name, without the business's in
   front of it: « Maison Awa · Marché ». One place decides it, `src/pro/place.ts` `shopPlace`, for the header, « Changer de
   boutique » and its questions, the team and its invitations, a count, a handover, a conversation, a product proposed and
   what's published. A shop the person is only invited to counts too. In a sentence, after « à » or « pour », the zone
   comes first: « Maison Awa à Gounghin (Marché) » (`shopIn`).
2. **Two shops of a business in one zone can't read alike.** « Ajouter une boutique » and « Fiche de la boutique »
   refuse such a name on its field: « Ce nom ressemble trop à celui de votre autre boutique à Gounghin. Ajoutez par exemple
   sa rue ou son marché. » What's compared is what a page would show, not the letters typed: « Maison Awa · Marché » and
   « Marché » are the same shop's name to a reader. A shop that Mon Bro refused may be added again as it was (FQ146), and a
   try whose answer was lost is sent again as it was (T54). The server takes both names, as it always did: nothing of a
   shop already there changes.
3. **What ends alone goes alone.** A conversation or a sale that isn't there any more takes nothing else of the shop with
   it: its lists stay, to be read offline (T52). What the phone holds of requests, one by one, goes with a conversation,
   and what's on the screen of it is read again (T7). The person's own shops are read again at once, whether or not the
   phone held that sale before: if the shop is no longer theirs, everything of it goes, as before (T20), and so it does
   when they can't be read, since nobody knows. A list not found, or anything refused, still empties the shop.
4. **Offline, « Confirmer la remise » and « Rechercher » say why they wait,** in words on the page, as Espace Pro's other
   forms do: « Hors connexion : rien ne peut être envoyé pour le moment. »
5. **What takes a form's place is said to a screen reader, once** (ux §22): « Remise confirmée », « Remise non confirmée.
   Vérifiez la vente avant de recommencer. », the receipt already recorded, « Remise suspendue », « Vente terminée », and the
   form that comes back once the sale was checked; what a search found, or that it found nothing; « Invitation
   enregistrée », « Accès retiré », « Invitation retirée »; and an availability that didn't go through. What's said is
   what's shown, by the time of the server's answer (T1); nothing is said over another tab, only back on the page.

One new sentence, the refusal of rule 2. No new page, no new package, nothing asked of the server.

## What stays as it was

- Two shops of one business in one zone that already have the very same name read alike, by their zone, until one is
  renamed. Any other pair a page would show alike reads by its whole names.
- The server doesn't refuse the same name: two people adding a shop at the same minute could still do it.
- A wrong code sends a screen reader back to its field, which says why, as before (T25).

## Tests

`tests/place.test.ts` and `tests/same-zone.test.tsx` (rules 1 and 2), `tests/api-cache.test.ts`, `tests/threads.test.tsx`
and `tests/lead-thread.test.tsx` (rule 3), `tests/counter.test.tsx` (rules 4 and 5), `tests/staff.test.tsx` and
`tests/products.test.tsx` (rule 5), `tests/plan-counter.test.tsx` (a plan's sale that's over). Each rule was broken on
purpose, 52 ways, and a test fails each time.

## The review

A fresh reader at `c8c3a77`, corrected: a sale opened for the first time by someone who had lost the shop left its lists on
the phone; two names could read alike though they differ; after a check, a screen reader heard the form's title for a sale
that had ended, « Remise non confirmée » for one that was gone, an earlier search's answer, or an outcome while another tab
was in front; the same sentence could be said twice; a name's refusal stayed after another zone was chosen; and a button's
hint repeated what the page now says.
