# SP2: the low-end phone

**State:** done on 2026-12-08 on the `app` workflow's Android emulator only: nobody on the project has an Android phone (the founder has an iPhone), so no real phone was timed (FQ32). Plan: `docs/plans/stage-0-sp2.md`. Owner: the app lane (`docs/MILESTONES.md`, "Lanes"). Measured by three runs of a temporary workflow, `sp2-try`, on `app/st0-sp2-check`, a branch that never merges; each run's log, as text, is on the `evidence` branch at `app/st0-sp2-check/<sha>/sp2/log.md` (`360d74c`, `9aa9458`, `ce2d385`). Times are UTC.

## What it measures

`docs/MILESTONES.md`'s SP2 row, against spec §33's first pilot target: a useful Home within 3 seconds at p75 on a 2 GB Android throttled to 1.5 Mbps and 250 ms round trips, and the first viewport's compressed public data and thumbnails within 250 KB. The report names what dominates: the bundle, the images or the API.

Stage 0's Home is the Lab state `B04-peu-d-offres` (B04 / Peu d'offres, from handoff 1's frames, with the fixtures); Bienvenue, a new guest's first screen, is `B01-nouvel-invite`. Each was opened cold 20 times, after 2 starts not counted, from its link (`am start -W -a android.intent.action.VIEW -d monbro://lab/<id> com.monbro.app`), with the app force-stopped and the system's caches dropped (`echo 3 > /proc/sys/vm/drop_caches`, as root) before each start: the coldest start there is. The app is the APK the `app` workflow builds (the JavaScript inside it, compiled by Hermes; `app.json` names no update address, so nothing is fetched at start).

- **Tap to painted:** from the `START u0` line Android writes to `logcat` when it takes the link, before the app's process exists, to the probe's line, written in the first animation frame after the state's first layout (`onLayout`, then `requestAnimationFrame`); both times read from `logcat -v epoch`. This is the first useful Home.
- **Native start:** tap to painted, less the time from React Native's start (`performance.rnStartupTiming.startTime`) to painted. It is Android making the process and loading the app's native libraries and Expo's modules, until React Native begins.
- **Bundle:** `rnStartupTiming.endTime - startTime`, Hermes loading and running the bundle. React Native 0.88 gives `initializeRuntimeStart` and `executeJavaScriptBundleEntryPointStart` within 17 ms of `startTime` (equal in most starts), so nothing splits it further.
- **First render:** from `endTime` to the state's first layout: the root layout, its fonts (inside the APK), the route and the screen.
- **`am` TotalTime:** Android's own time to the activity's first frame, the splash screen, not Home.

## Results: Home (B04)

20 cold starts each, in milliseconds. "Shaped" means netem on the runner's link, which didn't reproduce the profile (Network, below); Home makes no request, so it doesn't change Home's times.

| Emulator (what took effect) | Run | Tap to painted p50 / p75 / p95 | Native start p50 / p75 | Bundle p50 | First render p50 | `am` TotalTime p75 |
|---|---|---|---|---|---|---|
| Android 15, 2 cores, 2.5 GB | 2 (48125280653) | 2564 / **2933** / 3222 | 1801 / 2057 | 370 | 187 | 2125 |
| Android 15, 4 cores, 3.8 GB | 2 (48125280653) | 1924 / **2177** / 2328 | 1320 / 1452 | 395 | 193 | 1548 |
| Android 15, 2 cores, 2.5 GB, shaped | 3 (48130231568) | 1599 / **1897** / 2145 | 930 / 1278 | 254 | 136 | 1198 |
| Android 12, 2 cores, 2 GB, shaped | 3 (48130231568) | 1358 / **1544** / 1817 | 970 / 1128 | 138 | 140 | 930 |

The native start was 64 to 74% of Home's time at p50 (B01: 61 to 80%).

Bienvenue (B01), tap to painted p50 / p75 / p95: 1664 / 1878 / 2166 and 1312 / 1382 / 1651 (run 2, 2 then 4 cores); 1070 / 1133 / 1352 and 908 / 947 / 1372 (run 3, Android 15 then Android 12).

Run 1 (48119658822, `360d74c`) didn't time from the tap. Its two emulators, with the same settings in effect (Android 15, 2 cores, 2.5 GB), gave Home 686 and 584 ms at p75 from React Native's start to the first layout, and `am` TotalTime p75 2001 and 1333 ms.

| Also measured | Result |
|---|---|
| The viewport's bytes from the network | **0 with the fixtures**, by the code: Home (`apps/mobile/src/screens/Home.tsx`) gets its name and zones as props, shows no image, and makes no request; the fonts are in the APK. The probe's count of `performance.getEntriesByType("resource")` was 0 in every start, but it stayed 0 after the network check's three `fetch` calls too, so it proves nothing (`docs/LIMITATIONS.md`) |
| The bundle | 2,278,480 bytes of Hermes bytecode (`assets/index.android.bundle`) |
| The APK | 34,756,125 bytes, built for the emulator's x86_64 alone; a phone's build (arm64) and Stage 5's store build differ |
| Home's memory after the start | 71,391 to 75,178 kB total PSS (`dumpsys meminfo com.monbro.app`), across the six emulators |

## What dominates

**Neither the bundle, nor the images, nor the API: Android's own start of the app.** The native start took 0.9 to 1.8 seconds at p50 (1.1 to 2.1 at p75); the bundle's run 138 to 395 ms at p50, and the first render 136 to 193 ms. Stage 0's Home has no image and makes no request. So a smaller bundle would win back little today; if a real phone misses the target, the native start is where to look first, on that phone, with Android's own tools (not tried here).

## Against the target

On every emulator, Home was painted within 3 seconds at p75: 1544 to 2933 ms. The slowest, run 2's 2 cores, was 67 ms under it, and over it at p95 (3222 ms). These times are a floor, not a 2 GB phone's: the emulator runs on the runner's x86_64 processor, much faster than a low-end phone's ARM cores, and 2 GB of memory doesn't slow a processor (the Android 12 emulator with 2 GB was the fastest of the four). How much slower a low-end phone is can't be told from here. **So SP2 doesn't show that Home meets the target on a 2 GB phone; a real one decides (FQ32).**

The 250 KB target can't be measured yet: Home's viewport fetches nothing with the fixtures. It's measured again once Home reads the API (Stage 1 or 2), and then a working network shaper is needed (below).

## Network

The network check, in the probe's build opened with `?sp2net=1`: one cold and one warm request to `dev`'s `/v1/health`, then a 306,466-byte file from `raw.githubusercontent.com`, three times per emulator.

| Run, emulator | Shaping | Health cold / warm (ms) | 306 KB download |
|---|---|---|---|
| 1, both (2 cores) | `-netspeed 1500:1500 -netdelay 125:125` on one, none on the other | 742 to 877 (one request) | 3.1 to 4.6 Mbps |
| 2, 2 cores | none (the inbound step failed, and the script removed the rest) | 1165 to 1663 / 318 to 618 | 1.7 to 2.1 Mbps |
| 2, 4 cores | none | 821 to 967 / 184 to 195 | 3.6 to 4.4 Mbps |
| 3, Android 15 | netem, both directions | 802 to 1038 / 272 to 299 | 2.1 to 2.8 Mbps |
| 3, Android 12 | netem, both directions | 1049 to 1101 / 276 to 304 | 2.0 to 2.1 Mbps |

- The emulator's flags changed nothing measurable (run 1: the flagged and unflagged emulators gave the same).
- netem on the runner's link applied without an error, but downloads stayed above its 1.5 Mbps cap, and the warm round trips sat within the unshaped runs'. Its effect can't be seen.
- The unshaped 2-core emulator was as slow as the shaped ones: on two cores, the emulator's own network path limits it.

**So spec §33's 1.5 Mbps and 250 ms profile wasn't reproduced.** Stage 0's Home doesn't need it; Home's API reads will. `docs/LIMITATIONS.md` has the rows and what to try then.

## What it found

1. **The native start dominates.** Three fifths to four fifths of the time before Home shows is Android starting the app, before any JavaScript runs.
2. **The emulator is a floor, and a noisy one.** With the same settings, Home's p75 was 2933 ms in run 2 and 1897 in run 3 (the network can't explain it: Home makes no request; GitHub's runners differ, and the job's log doesn't name the processor). In run 1, two emulators with the same settings differed by half in `am` TotalTime. Within a run, the later starts were faster: Home's median over the last 10 starts was 1258 ms against 1783 for the first 10 (run 3, Android 15), 1221 against 1552 (Android 12), 1717 against 2149 (run 2, 4 cores), perhaps Android compiling the newly installed app in the background (not checked).
3. **Memory and network settings don't all act on GitHub's emulator.** API 35's image raised both the emulator action's `ram-size: 2048M` (run 1) and the emulator's own `-memory 2048` (runs 2 and 3) to 2560 MB ("Increasing RAM size to 2560MB"); `-memory 4096` gave 3.8 GB. Android 12's image (API 31) kept `-memory 2048`: 2,015,572 kB. The network flags, above, did nothing.
4. **No Android phone, and no iPhone timing.** The founder's iPhone opens previews in Expo Go (SP1), which downloads the bundle first, so it isn't the store app's start; build 2.1 on TestFlight can't reach testers yet (FQ26). Spec §33 also names a representative iPhone; that's measured with the store builds of Stage 5.

## What the spike leaves

- **FQ32** (`docs/QUESTIONS.md`): which affordable Android phone measures spec §33's targets. Until one is named, the Android 12 emulator with 2 GB stands in, its times read as a floor.
- When Home reads the API: the 250 KB target, with a network shaper checked first by the probe's timed download.
- The measurement stays off `main`: `sp2-try` and its probe were on `app/st0-sp2-check` alone. If a start-time check is worth keeping on every push, it becomes its own CI-configuration PR, under a freeze.
