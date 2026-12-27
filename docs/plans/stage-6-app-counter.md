# Stage 6, app lane, slice 9: a plan's purchase at the counter

Branch `app/st6-counter`. Screens M16 and M17 (handoff 8's F17; its check's D14), M15's way to them and M12. The plan it follows is `stage-6-app.md` (slice 9, approved on 26 December 2026). It needs the shop's part of the contract on `main` (`stage-6-contract.md`, part 2), `app/st6-editor` and `app/st6-shop-plan`.

## What a shop sees

- **Ventes** (M16) lists what its plans sold with its other reservations: the same cards, the amount left to collect, « 0 F CFA » when all of it was paid online. Past its last day, a card says « Dernier jour passé » and stays: its buyer has paid.
- **The counter** (M17) says what to collect, what was already paid online, and the final price those two make. When nothing is left to collect, no receipt number is asked and the box reads « Rien à encaisser : je remets le produit au client. »
- **« Je ne peux pas fournir ce produit »**, last on that page, for whoever publishes plans at the branch. Its page says what goes back to the customer, that the other buyers' price doesn't change, and asks why; only Mon Bro reads the answer. « Arrêter cette vente » ends it. The sale's page then says what goes back, and leads to the stock, because a broken piece is still counted.
- **« Voir les réservations à remettre »** on a plan's page (M15), while some are left: that plan's alone.
- Whoever publishes plans without holding the counter reads those purchases, with no code to type.
- **Réservations** (M12) keeps a plan's reservation past its last day, and opens its page.

## How it holds

- **The server's sums** (T39): what's left is the final price less what was paid online, or nothing once it's over; an answer that says another sum is refused whole. The amount sent with the handover is the one the box was ticked for (UX09).
- **No deadline ends it** (T43, FQ135): neither the board, nor M12, nor an open handover. The server's word or its clock since says that the last day has passed (T1).
- **Who** (T20): the handover is for `confirm_pickups`, as before. Someone who holds only `publish_offers` reads those a plan made; any other is missing to them, like one that never was (T7). « Je ne peux pas fournir » is for `publish_offers` alone (FQ140).
- **Ended once** (T54): one key for one purchase and one reason until the server has judged it, so a lost answer goes again and ends it once. Handed over or ended meanwhile: the page is read again and says so.
- **Why it ended** is said as far as the answer says it (T9): to a cashier, only that it's over.
- **« Simulation »** (T44) is said once on each page that shows a sale paid with the simulated partner's money: the cashier's Accueil, the board, Réservations, a plan's sales, the counter's search, the handover, its receipt and « Je ne peux pas fournir ». The purchase itself says so. Over a list's cards when all are; beside an ordinary sale, in the plan's card alone, never over real money. A card without a sum says nothing.
- **« Remboursé » is written nowhere** (T34): what goes back is said as a sum that returns.
- **Nothing more on the phone** (T13, T52): the kept list says that a plan made a purchase, whether its last day has passed and whether its money is the simulated partner's; no sum paid online, no plan's name, no reason, no code. No buyer anywhere (FQ48).

## Differences from the frame (F17)

- « Prix final » is a third line under F17's two amounts: they are its parts.
- « Je ne peux pas fournir ce produit » isn't drawn; it's a link at the page's end.

## New words

`counter.late`, `counter.handover.ackNothing`, `counter.handover.late`, `counter.over`, `counter.order`, `counter.ofPlan`, `counter.cannot` and `plans.own.sales` in `strings/pro.json`; all listed in the pull request.

## Tests

- `tests/plan-counter.test.tsx`: the handover with a deposit, paid in full and past its last day, also while the page is open; « Je ne peux pas fournir » with its lost answer, two presses, too many tries, a handover meanwhile and no connection; by role; one plan's sales; why a sale is over; M12; « Simulation » once on each page, and never on a sale paid with real money; nothing kept on the phone.
- `tests/counter-words.test.ts`: what each says, by eye and by ear.
- `tests/api-shapes.test.ts`: the contract's examples taken, and each sum that doesn't hold refused.

## Review

Two fresh reviewers read it, one of them for privacy, money and access alone. Corrected before the pull request:

- What ends or hands over a sale now reads every page it moved again, in one place (`src/pro/saleMoved.ts`): the board, Réservations, the plan's own list and page, Offres and the stock. M17 reads its sale again on each return to it.
- An answer lost while a sale was being ended is followed by a read at once; one that ended says so, and what was typed stays for one that didn't. Back waits while it's sent, and a handover on its way hides « Je ne peux pas fournir ce produit ».
- Someone who publishes plans but doesn't hold the counter keeps the plan's sales they're reading when their rights are read again, and never sees an ordinary one (T7, T20).
- « 0 F CFA » is taken only from a sale paid in full online or over; a reason to end only from one that's over; and a receipt's two payments must make the plan's (T39).
- One nobody came for is listed after those still expected, so it doesn't fill Accueil's next three.
- Plainer words: money « revient » to the customer, and the last day passed is said without telling the shop what it may do.

« Simulation » was reviewed by a third on 27 December 2026. Corrected: the cashier's Accueil didn't say it; it stood over a list that also held an ordinary sale; and a sale without the field would have closed the whole counter.
