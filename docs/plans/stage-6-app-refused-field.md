# The app: a refused field keeps its error in view

Branch `app/st6-refused-line`, a small repair found on the pictures of « Photo et présentation » (PR #601) and of « Que cherches-tu ? ». Sources: ux §03 (the first invalid field is focused and its error announced), ux §02 (« Sticky actions respect safe areas, keyboard and large text »); rules T47 and T51.

## What was wrong

A press on the page's button finds a field to correct: the field takes the cursor and its error is said aloud, but the phone itself only brings the field into view. On a small phone (320 by 640 points), at 200 % text or once the keyboard is up, the line under it, which says what's wrong, stayed under the button. Groups of choices and boxes to tick had their own way already (`BringToTop`).

## What it does now

- When a field takes the focus because it's refused, the page moves no more than it takes to show the field whole: its label, what's typed and its error, 12 points above the button. A field already whole in view doesn't move.
- The keyboard then takes its room: the page looks again each time it loses height, until the person scrolls, goes to another field or puts this one right. The keyboard closing moves nothing.
- A field taller than the room left shows its foot, where the error is.
- A field in a sheet never moves the page under it.

One place does it: `InView` (`apps/mobile/src/ui/a11y.ts`), set by `Screen` and asked by `useFocusOnError`, so a text, number, phone or code field has it each time it takes the focus because it's refused. No word, no screen and no rule changes.

« Photo et présentation » and a product's page also give the focus to a text that the server alone refuses; before, only what the page itself refused took it.

## Left as it is

The forms that don't count their presses (a shop's registration, its fiche and hours, the team, the counter, the stock, preferences, sign-in, a code) give a refused field the focus when its error appears, and not again at a second press with the same error still there. That was so before; it goes with the accessibility pass of `docs/MILESTONES.md`.

## Tests

`apps/mobile/tests/in-view.test.tsx`: a text, a phone and a code field under the button come up by what's missing; one in view stays; one left above comes back down; the keyboard coming and closing, a taller field, no room at all, a scroll by hand, another field, a field put right, a page left at once; a sheet; a Lab page opened at its foot. `presentation.test.tsx` and `product-details.test.tsx`: a text the server refuses takes the focus. Each part of the code taken out in turn fails one of them.

## After the independent review

A fresh reviewer read the change: ten findings and one doubt. Fixed: the page came back to the refused field while another one was typed in; a tall field left above didn't come back; a page with no room scrolled past the field; the keyboard closing could move the page; a block brought to the top now ends the watch; the two texts the server refuses; the tests' lint and types. Said above: the forms that don't count their presses. The doubt, a picture taken before the page has moved, is looked at on the `app` run's pictures.

## Pictures

No new state. The states drawn as after a refused press (`M20-presentation-a-corriger` first) show the error at 320 points and at 200 %; the others must not change.
