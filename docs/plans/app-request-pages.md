# The app: a request's pages follow what happens, and lose nothing

Branch `claude/buyer-pages-179843419514874`, repairs to what's built. Sources: ux §06 (B06, B08, B09), §22 and §04, T1, T7,
T10, T14, T51, T52, T54.

## The rules

1. **« Ma recherche » in front finds out by itself.** The request and its conversations are read again every half-minute
   while the page is the one in front, the app too, and the request is « En cours »: the rhythm of a conversation, a
   reservation and a plan (`FOLLOW_MS`, `src/plans/follow.ts`). Under another page, in the background, or once the request
   is over, nothing is read. Shown again, both are read again when the copy is older than half a minute.
2. **What it becomes is said once.** To a screen reader, « 1 offre reçue » or « 2 offres reçues » when offers come, never
   when one leaves, and that the time is up. What the buyer does to the request there says so already, so it isn't said twice.
3. **A request ends at its last instant on every page that shows it** (T1): Recherches, « Ma recherche », its offers and
   « Ajouter des zones » count from the server's time in the answer, moved on by the phone's clock (`useServerNow`), as the
   offers, the prices and the reservations already do. Nothing is read for that. Zones whose answer was lost before that
   instant can still be asked about after it: they may have been added.
4. **What's written to a shop and not sent is there on return.** Per request and branch, whether the conversation is
   opened from the offer or from the request (`src/requests/keptWords.ts`). In the page's memory cache alone: never on the
   phone (T14), and gone at sign-out.
5. **A message whose answer never came is still said so on return,** its words held, and « Réessayer » sends the same one
   under its delivery id: it lands once (T10, T54). Left while it's on its way, it may have arrived, so it reads the same
   until its answer comes. Refused on its merits, the words stay and the next try has a new id. An answer settles its own
   message alone: one that comes after another send of the same message was answered, or once other words were written,
   changes nothing of them. Open twice, or turned to another shop, the page shows the conversation's own words.
6. **A photo still being checked holds « Continuer »,** as it already holds « Enregistrer » in « Modifier ma recherche »:
   it goes with the request, or the buyer takes it out. A photo never goes missing unsaid (ux §06).
7. **A page of the account's own, opened by its address, sends a guest to its tab** (`src/nav/OwnPage.tsx`): a request and
   what's under it, « Réserver » to Recherches; a reservation, a receipt, « Mon avis » and a case to Moi. Nothing of it is
   asked of the server.
8. **« Retour » always leads somewhere:** « Numéro perdu » to sign-in and a guest's zones to Accueil (or Moi, from its
   tab) when nothing is beneath, the zones once saved too.

No new words, no new page, no new package.

## What stays as it was

- A conversation's own reads (every half-minute), its reports, and who may read or write one.
- The server decides every end: a command on a request that ended meanwhile is still refused there.
- The conversations in Espace Pro keep nothing yet when the page is left: the next repairs' slice.

## Tests

`tests/mine.test.tsx` (it learns, says it once, stops when it's not in front or is over; the last instant on the page and
in the list), `tests/compare.test.tsx` and `tests/manage.test.tsx` (the last instant), `tests/threads.test.tsx` (words
kept, by shop; a send left in doubt; one left on its way; one refused; two sends of one message, whichever ends first; the
page open twice, or turned to another shop), `tests/foreground.test.tsx` (the app away), `tests/compose.test.tsx` (the
photo), `tests/own-pages.test.tsx` (guests, someone signed in, « Retour »). Each rule's test fails on the code before.

## The review

A fresh reader at `7557f76`, corrected: two sends of one message could each settle the memory, so a later message in doubt
could go under two ids, the field could stay locked and empty, or words written since be lost; « Réessayer » on zones did
nothing once the request had ended; an offer that left was said as one that came; and a later read of the request lost its
time when a command's answer came after it.
