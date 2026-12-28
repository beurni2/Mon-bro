# The app: a shop with hundreds of products opens its lists as fast as a small one

Branch `claude/long-lists-179846838412878`, a repair to what's built in Espace Pro. Sources: spec §33; ux §22; M07 (Mes produits), M08 (Confirmer mes prix), M11 (Stock), M16 (Ventes, Réservations).

Mes produits, Confirmer mes prix, Stock, Ventes and Réservations de la boutique drew each of their cards as the page
opened, seen or not: some seven thousand views for a shop with three hundred products, on a telephone with 2 GB of memory.

## The rule

- **A long list draws its first twenty cards, and twenty more each time the page's foot is less than two screens away**
  (`apps/mobile/src/ui/Growing.tsx`). They're there before the reader is, so nothing says that they're coming. Cards read
  since the page opened are laid out before the foot is looked for again, so a search emptied ten times draws no more.
- **What was drawn stays,** in the same place: the page never jumps, and going back up costs nothing.
- **The card that's open is there wherever it is:** a price found by a search keeps its form once the search is emptied, and
  every card before it is drawn too.
- **A screen reader's focus scrolls the page as a finger does,** so the next cards come for it too. In Réservations, a
  section's title comes with its first card: moving from title to title doesn't reach one that isn't drawn yet.
- **Counts, sums and « Tout sélectionner » are the whole list's,** as before: only the drawing waits. « Simulation » is said over
  the cards only when it's true of them all, drawn or not.
- A page without such a list doesn't listen to its scroll.

Ventes' cards are also those of the Caissier's home (M04) and of a plan's sales, which follow the same rule.

Every page already scrolls as one body with its header, its search field and its dock (`src/ui/Screen.tsx`). React
Native's own `FlatList` would be a second one inside it, and would take cards away behind the reader, who may have a
field open there.

## Not in it

- « Demandes » draws each request a branch may still answer. The same component can serve it once a zone has hundreds.
- The history of a stock line and a catalogue search come a page at a time from the server already.
- The buyer's lists: a person has a few searches, prices and reservations, not hundreds.

## Tests

`apps/mobile/tests/growing.test.tsx`: when the next cards come, and when they don't; a page higher than its first cards; a
list that comes later, shortens or is made anew; a card open far down; the five pages with ninety cards each. Each rule was
broken on purpose, 25 ways, and a test fails each time. Two older tests read their page to its end before they count its
lines (`tests/body.ts`).

## The review

A fresh reader, corrected: a list made anew at the height where the last one had grown never went on; the height of the page
before made the foot look near, so Ventes opened on forty cards and each search emptied drew twenty more; a price form
taken away by an emptied search came back later and took a screen reader's focus; two tests would have passed with
everything drawn at once.
