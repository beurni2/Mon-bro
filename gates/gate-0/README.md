# Gate 0: Stage 0, foundations and spikes

The founder passed Gate 0 on 2026-12-08 at 20:06 UTC, in the app thread: "Gate 0 passed you can start stage 1". The answer came before the report was finished; the report records the evidence the gate rests on.

- `gate-0.pdf`: the report (14 A5 pages, readable on a phone), written by the api lane from `main` at `dd5b9f2`.
- `web/`: the web lane's part, as it handed it over (`web-part.md`, Studio's screenshot on `dev` after the second factor, the site's and Studio's pages at 390 and 1280 points, and their contact sheets).
- `logs/`: what the report quotes:
  - `probe-deploy-dev-48138951744.txt`: the Supabase probe on `dev` after `4d723c2`'s deploy, all 24 checks passed;
  - `privacy-ci-48149145840.txt`: `ci`'s `privacy` step on `main` at `dd5b9f2`, 33 tests passed;
  - `rules-branches-main.json` and `ruleset-28895005.json`: `main`'s protection, read back on 2026-12-08;
  - `classic-protection-403.json`: the classic branch-protection endpoint's answer to a session.

The spikes' reports are `docs/spikes/SP1.md`, `SP2.md` and `SP3.md` on `main`; their pictures and logs are under `app/st0-sp1/`, `app/st0-sp2-check/` here. The Android screenshots the report shows are under `main/5f6c737/app/`. Recorded in `docs/GATES.md` by `api/st0-gate-0`.
