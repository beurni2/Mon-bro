#### 2026-12-25 05:02 UTC · app · app/st4-app-downloads · PR none

**Did:** `tools/ci/app_steps.py`: `download` asks for Maestro's archive again after 15, 45 and 90 seconds when GitHub answers 403, 408, 429 or a 5xx, or when the connection is cut or silent for a minute; `install_maestro` uses it, and still checks the SHA-256 once. `TRIGGERS` and `.github/workflows/app.yml`: `design/reference/**` no longer starts the `app` workflow. ADR-075: its approval, and both changes as an update; one paragraph that git's union merge had left under ADR-075 is back under ADR-074. One row in `docs/LIMITATIONS.md`. The journal records PR #368's merge.

**Why:** the first run on `main` with six emulators (`app` 51723754231, `9284e63db`) lost the job `shots (390-200, 1)` to « HTTP Error 403: Forbidden » at that download (04:35:19 UTC), and `sheets` makes nothing unless every job passed. Handoff 7's three pushes on `app/st4-plan` each started a run that could change no screenshot.

**Verified:** `python3 tools/ci/app_steps_test.py`: 117 tests pass; 11 faults put back in `app_steps.py`, each caught. One fresh subagent, with 24 mutations of its own and local servers for the errors: no must-fix, 3 should-fix (no time limit on a silent connection; two sentences of the ADR that said too much), 4 small, all fixed or answered. Nothing the app ships reads `design/reference`: `test_the_app_ships_nothing_of_the_design_references`.

**Not verified:** a real 403 from GitHub, asked again: the tests raise the same errors. `ci` and the branch's own `app` run, still to run.

**Decisions and questions:** a damaged frame that replaces one the Lab names is no longer met by its own pull request's `app` run, only by the next one that shoots; `lab.test.ts` gets a check that opens each frame with `app/st4-payments`, since this kind of pull request changes no app code (T58). `docs/TECH-DESIGN.md` section 10's `app` row follows in a documents pull request.

**Next:** its pull request, the founder's approval at its head, its merge on the coordinator's go.
