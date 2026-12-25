#### 2026-12-24 21:00 UTC · app · app/st3-reserve-price · PR none

**Did:** Built slice 7 of Stage 3's plan: « Réserver » on a shop's price (B11) and on a private answer (B12), then B22 at that price, from one to five units (`apps/mobile/src/daily/{ReservePriceFlow.tsx,seen.ts}`, `src/requests/useReserving.ts`, `src/api/reservations.ts`, `src/screens/Reservation.tsx`; `docs/plans/stage-3-app-reserve-price.md`), with the limit of reservations held at such prices (FQ117). What became of a press is brought into view and said each time, at an offer too (`src/ui/News.tsx`, shared with M09's pages). Ten new Lab states; the inventory's rows. Recorded PR #350's merge and `main`'s runs.

**Why:** A buyer who found the right price reserves it at that shop (spec §6, §14; A01).

**Verified:** On this tree in the session: all 3,341 of the app's tests, the type check, ESLint, Prettier and the copy lint. Two fresh subagents, with 43 mutations: 15 findings and 2 test gaps, all fixed (the plan's "Review"); no path sent a total, a version or a zone the buyer hadn't seen. Ten faults put back in the notice's part: nine caught, the tenth without effect. On `dev`: on 24 December, after the server's part went live (PR #348), the shop price of the sample Hisense read `reservable: true`, and `POST /v1/reservation-previews`, `POST /v1/reservations` and `GET /v1/me/reservations` answered 401 without an account (served). No unit was held there.

**Not verified:** On an emulator: the `app` run of this push shoots the ten states, and `B22-non-confirmee` as a press leaves it, the one check that Android's scroll reaches the notice. A whole purchase at a day's price on phones, to the counter.

**Decisions and questions:** None new; FQ111, FQ115 and FQ117 stand at their defaults.

**Next:** `ci` green on this commit, the `app` shots read beside F03 and F06 of handoff 6 and F37, F40 and F42 of handoff 3, the PR, its merge.
