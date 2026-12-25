# Stage 3, api slice 9: Mes économies

`api/st3-savings`, under `docs/plans/stage-3-api.md` section 11 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md`. Its sources: spec §20, §28; ux §15 (B27); T1, T2, T7, T9, T24, T32, T45, T54, T59, T64, T72; FQ108, FQ109; ADR-071; A13's first half.

It builds the contract's `getMySavings` (`services/api/src/savings.ts`), and what it needs from two commands: the evidence kept as a buyer reserves, and the saving recorded at the handover. No job, no event, no log line says what a buyer saved.

## 1. What a saving is

- **The reference** (FQ109's default): the lowest price that counted as the buyer reserved, for the same pack, new, at **another merchant's** shop. Their own merchant's other branches are the same shop to them. Of two alike, the latest confirmed, then by id, as the comparison lists them.
- **Where it's looked for:** where the buyer would have gone. For an offer, the zones of their request; for a price of the day or a private answer, Mes zones and the shop's own.
- **Whichever feature the purchase came from.** The saving is the buyer's own record of what they paid, on their own page; it shows nothing of Le Prix du Jour in another feature's results (T66).
- **The saving:** that price for the units collected, less what was paid with its fees, or 0 when that isn't more. Spec §20's example: 15 000 elsewhere, 10 000 and 200 of fees paid, 4 800 saved.
- **Without a reference** the purchase is listed with what was paid, and stays out of the total: a used item, a pack Le Prix du Jour doesn't compare, or none that counted elsewhere. A budget is never one.

## 2. The tables (`0055_savings.sql`)

- **`app.price_reference`**, one for a reservation that has one: the price and the version its shop said, whose row says the amount and the confirmation for good (0050), and the shop's name and zone as its page gave them then. The database takes only another merchant's price of the same pack, in stock, confirmed less than 24 hours before the reservation, for an item reserved new; or, less than a minute after its time, one confirmed as it was being made (section 3).
- **`app.saving`**, one for a collected purchase that has a reference: the two amounts, their difference, the time of the handover, and `calculation` 1, this rule's number. The database checks each against the evidence and the redemption.
- **Neither ever changes** (T45, T59). A correction after a refund is Stage 6's (A13's second half; `docs/plans/stage-4-api.md` section 8).
- **A reservation made before this** has no reference, so its purchase stays out of the total: nothing is guessed afterwards.

## 3. The two commands

- **`createReservation`**, whatever it's made at, keeps the reference last of its own rows (`keepReference`, called by `keepReservation`), at the reservation's own time. If a shop confirmed one of these prices after that time, it reads the clock once more, as every read of prices does (`atOneTime`): the price that replaced one counts, not a dearer shop's. Only the shops that ever said a price of the pack are looked at, since the stock line is locked meanwhile.
- **`redeemPurchase`** records the saving with the receipt (`keepSaving`), in the same transaction, so there's one, whatever is sent again (T54, A13).
- **Locks** (ADR-071): the saving after the pickup credential, by its own insert, and T24 names it. The evidence is the reservation's own row, which no other command waits for.
- **Neither can refuse its command.** Without a reference there's none. A reference whose total for the units passes T32's bound, another shop's slip, proves nothing, so the purchase is listed without one: a shop's mistake never stops another's counter. And neither answer says a reference was kept: the buyer reads it in Mes économies, once collected.

## 4. The page

- The total is of every purchase, not the page's. The contract's bound on one amount doesn't hold it, since it's a sum: this slice takes that bound off. Then each purchase collected, the last first, then by id, as its receipt says it: the product, the branch and the amounts as they were (T59, T72).
- The reference names the shop by its public page's id, its name and its zone then, its price and when it was confirmed. It was anyone's to read that day.
- For the buyer alone. No shop learns that a sale was measured against its price, nor against whose its own was.
- A cursor is the last purchase shown, read at its place. One that names none of theirs collected is `INVALID_REQUEST`, whatever it names (T7).

## 5. Tests

- `tests/src/counter/savings.test.ts`: each way to reserve through to the page; each thing that isn't evidence; the evidence unmoved by what shops say after; the handover sent twice at once; a price replaced as the buyer reserves; the pages and the total.
- `tests/src/db/savings.test.ts`: what the database refuses, whoever writes.
- The privacy matrix plays the operation for every role, with a purchase measured against another shop's price.

## 6. Left for later

- A refund's correction, which changes a total once (A13's second half): Stage 6.
- One shop's mistaken price can be the only one elsewhere, and so the reference. Studio's price checks (slice 10) take such a price down, for the reservations after it.
- A price counts with one unit left, and is taken for every unit collected, as the contract says. FQ109's answer may bound it.
