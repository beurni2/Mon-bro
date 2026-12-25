#### 2026-12-25 09:35 UTC · app · app/st4-speed-check · PR none

**Did:** a measuring branch that never merges, on SP2's model (`docs/spikes/SP2.md`), for Gate B: the Lab's route logs when a page is first laid out and painted (`apps/mobile/app/lab/[state].tsx`), and `tools/ci/speed_steps.py` starts five pages cold on two emulators (Android 15 with 2 cores; Android 12 with 2 GB): B04, B11, B28, M08's long list, M18. `.github/workflows/speed.yml` runs it. The branch leaves out the other workflows, so its push starts neither `ci`, nor `app`, nor a deploy.

**Why:** Gate B's report gives the measured times of Stages 3 and 4's pages (`docs/plans/stage-4-app.md`, section 4).

**Verified:** the typecheck of `apps/mobile`. This first run tries the scripts; the report's times come from a run on Stage 4's last merge.

**Not verified:** the run itself. An emulator's times are a floor, not a 2 GB phone's (SP2; FQ32).

**Decisions and questions:** None.

**Next:** read the run's two result files; then run it again on `main` once `app/st4-shop-cases` has merged, for Gate B's report.
