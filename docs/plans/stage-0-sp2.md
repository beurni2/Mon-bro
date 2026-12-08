# Stage 0, slice 11 (app): SP2, the low-end phone

Branch `app/st0-sp2`, from `main` at `5f6c737`. The report is `docs/spikes/SP2.md`. `docs/plans/stage-0.md` gives SP2 to the app lane, on the `app` workflow's emulator.

## Goal

`docs/MILESTONES.md`'s SP2 row, against spec §33's first pilot target: Home's skeleton with the fixtures, on the emulator's 2 GB Android profile throttled to 1.5 Mbps and 250 ms round trips, and on a real low-end phone if the founder or a tester has one. Measured: the first useful Home (target 3 seconds at p75) and the first viewport's compressed public data and thumbnails (target 250 KB). The report names what dominates: the bundle, the images or the API.

## What Stage 0 has to measure

- Home is B04 / Peu d'offres, built from handoff 1's frames, with the fixtures, as the Lab state `B04-peu-d-offres` (`apps/mobile/src/lab/registry.tsx`). Bienvenue, a new guest's first screen, is `B01-nouvel-invite`. A Lab state opens cold from `monbro://lab/<id>`.
- With the fixtures, Home asks the network for nothing, and its fixtures show the labelled missing photo (FQ19), so its viewport's bytes from the network are 0 and the throttled network can't change its time. The spike checks that (no resource entry, step 3) rather than assumes it. The 250 KB target is measured again once Home reads the API, in Stage 1 or 2; the report says so.
- So Stage 0's first useful Home is the app's own start: the native start, Hermes loading the bundle, and the first render. React Native 0.88 gives the phases to JavaScript as `performance.rnStartupTiming` (`startTime`, `initializeRuntimeStart`, `executeJavaScriptBundleEntryPointStart`, `endTime`), on the same clock as `performance.now()`.

## How

1. **A check branch that never merges**, `app/st0-sp2-check`, from this one. It holds the spike's code alone, so nothing of it reaches `main`:
    - a probe in `app/lab/[state].tsx`: on the state's first layout, one log line `SP2 <id> useful=<ms> runtime=<ms> bundle=<ms> end=<ms>`, each time since `rnStartupTiming.startTime`, and the count of `performance.getEntriesByType("resource")` (the requests made so far);
    - `tools/ci/sp2_steps.py`: in the emulator, 20 cold starts of each state (`am force-stop`, then `am start -W -a android.intent.action.VIEW -d monbro://lab/<id> com.monbro.app`), the probe's line read from `logcat`, `am start`'s own `TotalTime` (the first frame) beside it; p50, p75 and p95; the APK's size and its bundle's (`assets/index.android.bundle`); Home's memory after the start (`dumpsys meminfo com.monbro.app`, total PSS); all of it as JSON and Markdown for the report;
    - a temporary workflow, `.github/workflows/sp2-try.yml`, run by a push to that branch alone, with no secret and `contents: read`: the APK built as `app.yml`'s `shots` job builds it, without the Maven mirror's retry (ADR-034: that's for the shots alone), then `reactivecircus/android-emulator-runner` (pinned like `app.yml`'s) with `ram-size: 2048M`, `cores: 2`, and `-netspeed 1500:1500 -netdelay 125:125` in its options (the emulator's delay is one way, so 250 ms a round trip), then `sp2_steps.py`; its results as the run's artifact. Whether `-netspeed` and `-netdelay` still act on API 35's emulator, whose traffic goes through its virtual Wi-Fi, is unchecked: a timed fetch from the probe's build checks it, and the report says what it found.
    - Because no PR carries the workflow and it never reaches `main`, it needs no freeze (`docs/MILESTONES.md`, "Lanes": a freeze before every workflow PR). If the spike shows a measurement worth keeping on every push, that becomes its own CI-configuration PR, under a freeze, later.
2. **This branch** holds the plan, the report and the journal, and merges.
3. **A real phone**, if the founder has an Android phone: the APK from `app-release` (a debug-signed universal APK, attached to a dry run's run), installed by hand, timed with a stopwatch from the tap to Home, five cold starts; or, if installing an APK isn't something the founder wants, Expo Go's preview, which adds the bundle's download and isn't the store app's start. The founder's steps go in the thread.

## What the emulator can't say

Its x86_64 processor, on GitHub's runner, is much faster than a low-end phone's ARM cores, and 2 GB of memory doesn't slow a processor. So its times are a floor, not a 2 GB phone's: the report says so, and the real phone (step 3, or a tester's at Gate 0) decides. `docs/LIMITATIONS.md`'s 2026-12-02 row already says it.

## Done when

`docs/spikes/SP2.md` holds the two states' p50, p75 and p95 with their phases, the requests counted, the bundle's and APK's sizes, Home's memory, whether the network flags acted, what dominates, and the real phone's times if there was one; the check run's link; the PR merged; `app/st0-sp2-check` deleted.
