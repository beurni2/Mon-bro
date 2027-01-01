# Places in a Plan d'offre: a payment heard in time keeps its place, and places nobody pays for

Shared, 1 January 2027. Two things about the same five minutes. One is a repair: a payment the partner told us of while the place was its buyer's keeps it, however late the server reads that word (ADR-109). The other is the founder's answer of the same day on the rules proposed to them (FQ174): **three places taken in one plan and not paid, then an hour's wait; two unpaid at once over all plans; and a shop's own people can't join its plan.**

Sources: that answer; spec §11, §12, §15, §16, §27; B17, B18; T1, T9, T24, T32 to T37, T46, T54, T56, T59; F02, F05, F15; ADR-042, ADR-079, ADR-095; `docs/plans/stage-6-join.md`, `stage-6-admit.md`, `stage-6-close.md`.

## A payment heard in time

A place is its buyer's while its five minutes run. The partner's signed message reaches our route, which keeps it and answers (spec §15); the worker reads it after. Until now the place went by the worker's moment; now it goes by the message's.

- **« In time »** is the instant our route kept the message, `partner_message.received_at`, by the database's clock: before the place's five minutes ended, and before the plan's close.
- **Only a message that says the payment is confirmed counts** (`said ->> 'status' = 'confirmed'`, for this payment's reference, its signature already checked). One that says the payment waits or was refused proves nothing, nor does one that only says something changed. Money we hear of later, by a check or a late message, keeps the rule of `stage-6-admit.md`: a free place, or the money goes back (F05).
- **While such a message waits,** the place's pieces are among those being paid: a quote, « Payer », the plan's page and the count of free places see them taken (`app.proof_waiting`, migration 0116). No new word on any screen: it's still « en vérification ».
- **Once the worker reads it,** the amount, the currency, the account and the reference are judged as ever (T34). If they match, the place is confirmed, with the instant it was proven (`participation.proven_at`), even after the five minutes, even after the close, even with new joins stopped meanwhile. If they don't, the place is over as before, and its pieces are free.
- **Whatever is heard first.** If the partner takes the money back after the close, and we hear that before the message is read, the place ends with the instant it was proven written too: its buyer counted, and nobody else's price moves (spec §12, F10).
- **The plan's list at the close** (`app.places_at_close`) takes a place by the instant it was proven, or by the message that waits. So a close that comes before the worker waits for it in its ten minutes, as it does for any place still being paid (FQ142); and past them, up to twenty minutes more, while a message that says one of them was paid is here and not applied yet. That's longer than a failed message takes to be tried again, or a stopped worker's work to be taken over. After that the plan is decided for the others.
- **The database holds it too:** `keep_participation` refuses a `proven_at` that no waiting message bears out, and counts those pieces in the plan's capacity.
- **One edge stays:** our route reads the clock, then writes. A « Payer » that lands between the two, just as the five minutes end, can take the last pieces. Then the first buyer gets their money back, as spec §11 says (F05); never two buyers for one piece. Whoever took them is confirmed once that first message is read: until then the database refuses it, and the worker tries again.

Migration 0116 only adds (T59). The server before it goes on working on it: a place it confirms has no `proven_at`, and is listed by `confirmed_at` as before. While a message waits past the five minutes, that server would still show its pieces free, and « Payer » for them would fail until the message is read; nothing is sold twice. On `app.participation` it adds one column with no default and replaces one trigger's function, so nothing is rewritten.

## Places nobody pays for

| What | The server answers | The buyer reads |
|---|---|---|
| A fourth place in a plan, three having ended unpaid with less than an hour between one's end and the next | 409 `PLACE_LIMIT`, `retry_after_seconds`, until an hour after the last one ended | « Tu as commencé 3 fois à participer à ce plan sans payer. Réessaie dans 42 minutes. » |
| A third place at once, two of other plans being in their five minutes, unpaid | 409 `PLACE_LIMIT` | « Tu as déjà 2 paiements en cours dans d'autres plans. Réessaie dans quelques minutes. » |
| Someone who works at the plan's shop, at any of its addresses, in any role | 403 `FORBIDDEN` | « Ce plan est celui de ta boutique. Tu ne peux pas y participer. » |

- **A try** is a place that ended without being paid: refused by the partner, left to run out, or given back first. One that was paid, then left, isn't, nor one whose money the partner took for another shop.
- **Two at once** are places that wait for money now. One the partner told us was paid isn't, though the worker hasn't read it yet; nor is one of a plan that has ended since.
- **The quote says it first,** so nobody fills the page in for nothing; « Payer » judges it again, under the locks.
- **Who has a place, or a payment not settled, is told so before any of this** (T35): they may have paid.
- « Payer » locks the account after the shared locks and before the plan, in T24's order, so two at once are counted one after the other.
- **60 quotes and « Payer » in ten minutes** for one account, all plans together (`campaign_places`), then 429 `RATE_LIMITED`, before anything is looked up, which says nothing of any place: far above what one person does. A retry under a key already answered takes no turn.
- No plan is changed by it, and nobody who has a place loses it: the staff of a shop who joined its plan before keep their place.

## The app

`failureOf` reads `PLACE_LIMIT` as its own kind. « Confirmer ma participation » (B17) says each of the three where it already says that no place is free, with « Revenir au plan ». The minutes are those the server gave: coming back to the page asks again. After a lost answer, a 403 still says that we don't know (T34). Three states for the Lab, made of what the page has: `B17-acheteur-non-eligible`, which the inventory had listed, `B17-trois-essais` and `B17-deux-a-payer`.

## Tests

- `tests/src/db/participations.test.ts`: the column, the list and the capacity, straight at the database.
- `tests/src/pro/campaign-admit.test.ts`, « a word that reached us in time, and waits for the worker »: past the five minutes, with new joins stopped, over a close read late, with another sum, taken back before it's read or after, a close that waits for it and for how long, at the edge, and told after.
- `tests/src/pro/campaign-join.test.ts`, « places taken and not paid » and « the shop's own people »; F02 and the rest adapted to the new limits.
- The privacy matrix, by every role: the shop's own people and the turn on both routes, a third place at once on « Payer ».
- The app: `apps/mobile/tests/joining.test.tsx`, `paying.test.tsx`.
