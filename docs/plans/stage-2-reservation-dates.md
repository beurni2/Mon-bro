# Stage 2, after slice 8: when a reservation ended, in the buyer's list (`api/st2-reservation-dates`)

B22 / Mes réservations keeps a history of what was collected, cancelled or expired. `listMyReservations` gave each one its deadline alone: the app could date one that expired, but not one collected, cancelled or resolved. The app lane asked on 2026-12-23. Sources: spec §23 (B22 to B24, "Reservation/account history"); ux B22; T1, T9.

## The contract

`ReservationSummary` gains one field, for the reservation's own buyer alone: **`ended_at`**, absent while it's reserved.

| Its state at the read | `ended_at` |
|---|---|
| `collected` | the handover, the same instant as its receipt's `handed_over_at` |
| `cancelled` | the buyer's cancellation |
| `resolved` | the decision of the case that cancelled it, its `decided_at` |
| `expired` | its deadline |
| `reserved`, held by a case past its deadline too | absent |

An expired reservation reads its deadline, never the later moment its units were released: the reservation ends at its deadline by the server's clock (T1), and a date that depended on the worker would change between two reads.

The app lane first asked for `created_at` too, then designed the card without it, so it was taken out before the pull request: nothing would read it.

`Reservation` and the branch's list don't change: nobody asked, and a shop's view gains nothing (T9).

**The history now comes by when each ended, the last first,** then by id: the card says that date, and a list by when each was reserved would read out of order. The app lane asked the same day. An expired one takes its place by its deadline, before and after its release. À retirer still comes first, the nearest deadline first. The branch's list, which shows no end, keeps its order, the last reserved first. The cursor names the last one shown, read at its place now, as before. No index changes: the order was already worked out from the state as it reads now, over one buyer's reservations.

**One gap, as before:** when the last one shown is still reserved and ends before the next page is asked for, that page goes on from its new place in the history, and the reserved ones between are missed until the list is read again. The app reads one page of 100.

No migration: `app.reservation.ended_at` is there since 0027, whose check keeps it null exactly while the state stored is `reserved`. A handover's is its receipt's time (0029). A case's comes from the one clock its decision reads. An expired one's is the moment of its release, at or after the deadline, which is why the read gives the deadline instead.

## Tests

- `counter/reservations.test.ts`: the list's fields; no date on two reserved, the cancellation's on a third; one lapsed reads its deadline before its release, and after a release that comes a minute later. The history's order, whole and one page at a time: one still reserved, two that expired at one deadline, another made and cancelled before their release, and the release between two pages; and the branch's.
- `counter/purchases.test.ts`: a handover's date, a minute after the reservation's; one a case holds past its deadline has none.
- `support/cases.test.ts`: the case's decision; and one held past its deadline, then resolved by its case or cancelled by its buyer, dated by that later moment.
- The scanner's own copy of the whitelist, and the privacy suite.

## With it, one setting for Studio

At the web lane's ask of 2026-12-23, `infra/studio/fly.toml` gives Studio `MONBRO_SITE_URL`, the public site's address on `dev`: a shop's page in Studio links to its public page, `/boutique/<public_id>` (W03). It's public, as the API's address is (T57). `tools/ops/src/deploy-files.test.ts` lists it and checks that it's the site's own Fly app. Without it Studio says « En ligne » with no link, so the order of the two pull requests doesn't matter.
