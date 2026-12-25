#### 2026-12-25 14:50 UTC · app · app/st4-buyer-failed · PR none

**Did:** when the server fails while the phone is connected, five of the buyer's pages shown as last read now say so, with the time of the last answer and « Réessayer »: Mes recherches (its requests and its suggestions), Mes réservations, « Ma réservation », a conversation and a suggestion. A conversation says it for older messages that don't come too, in Espace Pro as well. Mes économies and Mes favoris say that they couldn't load « tes économies » and « tes favoris », no more « les prix ». One new Lab state, `B08-service-indisponible`. Recorded PR #396's merge (`76e9bd810`, 14:33 UTC) and `main`'s runs after PRs #394 and #396.

**Why:** the same fault as PR #396's, on the buyer's side: a buyer waiting for an offer or a reply took yesterday's page for today's (T52). `docs/plans/stage-4-app-shop-money.md`, its last section.

**Verified:** the app's 4,287 tests, `tsc`, ESLint, Prettier and the copy lint; `tests/server-down.test.tsx` opens each page with the server down, then back, then with nothing arriving, and covers the suggestions alone, a conversation's older messages on both sides, and the savings; six deliberate faults, one in each rule, each caught. One fresh review before this commit: its points are fixed or answered (the plan's last section).

**Not verified:** a server that really fails, on a phone; the Android screenshots, which this push starts.

**Decisions and questions:** two new sentences, « Impossible de charger tes économies » and « Impossible de charger tes favoris », on the model of « tes paiements ». « Réessayer » shows nothing while it reads, as offline.

**Next:** `ci` and the `app` run on this commit, the pull request, the shots, its approval, its merge; then Gate B's section on `dev`, once a payment can be made there.
