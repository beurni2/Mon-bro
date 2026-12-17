#### 2026-12-17 22:17 UTC · app · app/st2-pickup-code · PR #191

**Did:** The Lab's B22 / Ma réservation and B22 / Boutique suspendue now dock « Voir mon retrait », as the app does while a reservation is to collect: `src/lab/registry.tsx` `reservationPage` gives `onPickup` for the state `reserved`, as `src/requests/ReserveFlow.tsx` does. `tests/screens.test.tsx` (« B22's status cards ») checks the dock on five B22 states. B22 / Boutique suspendue's inventory row says « Voir mon retrait » is built.

**Why:** The `app` run of `4344d76` (50158900035) showed B22's two states to collect without F43's docked « Voir mon retrait », so the shots didn't show what the app shows. B23's eleven states matched F44 to F48 but for the differences on their rows, with nothing cut at 320 points or at 200 %.

**Verified:** Two of the five new cases fail with the Lab's change taken out. In `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint src app tests fixtures`, the copy lint, `CI=1 npx jest` (65 suites, 1 891 tests). At the root: `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** This commit's `app` run, which shoots B22 with the dock.

**Decisions and questions:** None.

**Next:** This commit's `app` run: B22 / Ma réservation and B22 / Boutique suspendue beside F43 with « Voir mon retrait »; then the PR's Evidence, `mergeable_state`, a trial merge with `main` and the founder's card.
