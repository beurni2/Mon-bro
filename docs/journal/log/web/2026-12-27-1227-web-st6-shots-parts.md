#### 2026-12-27 12:27 UTC · web · web/st6-shots-parts · PR none

**Did:** Cut the `web` workflow's long job in parts, side by side (`.github/workflows/web.yml`, `tools/ci/web_evidence.py`). `parts` finds the touched apps, as before, and names the parts of their smoke tests: `ci`'s own (`PARTS`, `tools/ci/ci_steps.py`: four for Studio, one for the site). `shots` runs each in a job of its own through `ci`'s step (`Steps.part`), which also refuses a skipped test. `sheets` puts them together (`join`) and makes nothing unless each part came, once and no other, the parts of each app ran every one of its tests once (`Steps.parts_problems`, which now takes the parts wanted), each app has screenshots, and no two parts took one of the same name; then the contact sheets, as before. `publish` changed only in what it waits for.

**Why:** The coordinator asked for it at 12:21 UTC: Studio's 982 smoke tests take 23 minutes one after another, and the job had reached its 30-minute limit. `main`'s run 52104037901 (`166cf6724`) was cut there and its screenshots lost; its tests had all passed in `ci` (52104037856), which runs them in the same parts.

**Verified:** `web_evidence_test.py` (71 tests, the joining's refusals among them), `ci_steps_test.py` (150), `app_steps_test.py` (117) and `ai_eval_steps_test.py` (9), whose scripts share these files; `yamllint` on the workflow. A fresh review of the change: nothing to fix first, four smaller points, all fixed (`docs/LIMITATIONS.md`'s job name, the session's command for the api lane's file in the state's « For the orientation », the matrix's values passed through the environment, a test with two screenshots); 27 deliberate faults planted in a copy, each one in the joining caught.

**Not verified:** The workflow on GitHub: this commit's push is its first run. Its screenshots are to be compared by name with a whole run's, 1,730 of Studio and 144 of the site (run 52104702780, `api/st6-pool` at `c2e40d5`).

**Decisions and questions:** The same parts as `ci`'s, from the same list, so that one number changes both; no longer limit instead, which the next slices would reach again. `docs/TECH-DESIGN.md` section 10's `web` row says one read-only job takes the screenshots: a documents PR corrects it. Also recorded here: PR #461 is on `main` since 10:29 UTC (`903e014fd`), `ci` and `deploy-dev` green.

**Next:** Compare the first run's screenshots, then the PR.
