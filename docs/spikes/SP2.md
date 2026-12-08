# SP2: the low-end phone

**State:** done on 2026-12-08 on GitHub's Android emulator only. The founder has no Android phone (an iPhone only) and no tester has been found yet, so no real phone was timed (FQ32). Plan: `docs/plans/stage-0-sp2.md`. Owner: the app lane (`docs/MILESTONES.md`, "Lanes"). Measured by four runs of a temporary workflow, `sp2-try`, set up like the `app` workflow's screenshot job, on `app/st0-sp2-check`, a branch that never merges. Its APK is `main` at `5f6c737` plus the spike's probe. Each run's log, as text, is on the `evidence` branch at `app/st0-sp2-check/<sha>/sp2/log.md`. Times are UTC.

| Run | Commit | When | Link |
|---|---|---|---|
| 1 | `360d74c` | 17:33 to 17:52 | https://github.com/beurni2/Mon-bro/actions/runs/48119658822 |
| 2 | `9aa9458` | 18:01 to 18:23 | https://github.com/beurni2/Mon-bro/actions/runs/48125280653 |
| 3 | `ce2d385` | 18:26 to 18:44 | https://github.com/beurni2/Mon-bro/actions/runs/48130231568 |
| 4 | `6a1e08a` | 19:15 to 19:40 | https://github.com/beurni2/Mon-bro/actions/runs/48139846305 |

## What it measures

`docs/MILESTONES.md`'s SP2 row, against spec §33's first pilot target: a useful Home within 3 seconds at p75 on a 2 GB Android throttled to 1.5 Mbps and 250 ms round trips, and the first viewport's compressed public data and thumbnails within 250 KB. The report names what dominates: the bundle, the images or the API.

Stage 0's Home is the Lab state `B04-peu-d-offres` (B04 / Peu d'offres, from handoff 1's frames, with the fixtures); Bienvenue, a new guest's first screen, is `B01-nouvel-invite`. Each was opened 20 times, after 2 starts not counted, from its link (`am start -W -a android.intent.action.VIEW -d monbro://lab/<id> com.monbro.app`), with the app force-stopped and the system's caches dropped (`echo 3 > /proc/sys/vm/drop_caches`, as root) before each start.

- **The order mattered.** In runs 1 to 3 the caches were dropped first and the app stopped after, so the last start's process was still alive when the caches dropped. The kernel keeps the pages a live process maps, so the app's files likely stayed cached: those starts were cold for the process, warm for its files. Run 4 stops the app first, then drops the caches, and records the cache's size (`Cached:` in `/proc/meminfo`) after the drop. That size stayed at 538,668 to 984,192 kB (other processes' mapped files), so whether the app's own files left the cache can't be read from it; run 4's starts were slower than run 3's, which fits a colder cache but is within the runs' own spread (below).
- **The Lab's route isn't the app's own launch.** A link to a Lab state renders the state inside the root layout. The app's own launch goes through `app/index.tsx`, which waits for the stored session to be read (`SessionProvider`, `readSession` from the secure store) and then shows Bienvenue or redirects a signed-in buyer to `/accueil` inside the buyer's tabs. That wait and that redirect aren't in these times.
- The app is the APK the `app` workflow builds, built for the emulator's x86_64. `app.json` names no update address, so nothing is fetched at start. The root layout's `finishSignOut()` makes a request only when a sign-out is waiting, which a fresh install never has.

The phases, from the probe's line and `logcat`:
- **Tap to painted:** from the `START u0` line Android writes to `logcat` when it takes the link, before the app's process exists, to the probe's line, both read from `logcat -v epoch`. The probe writes its line in the `requestAnimationFrame` callback after the state's first layout (`onLayout`). That callback runs just before the frame is drawn, so "painted" stands in for the first paint. This is the first useful Home.
- **Native start:** tap to painted, less the time from React Native's start (`performance.rnStartupTiming.startTime`) to painted. It is Android's process plus the app's own native start: its activity and splash screen, loading React Native's, Hermes' and Expo's libraries and modules, and setting React Native up. It isn't split further: React Native 0.88 gives `initializeRuntimeStart` and `executeJavaScriptBundleEntryPointStart` within 17 ms of `startTime` (equal in most starts). What each mark means is read from its name, not checked in React Native's source.
- **Bundle:** `rnStartupTiming.endTime - startTime`, which by its name is the bundle loading and running.
- **First render:** from `endTime` to the state's first layout: the root layout, its fonts (inside the APK), the route and the screen.
- **Not in a phase:** from the first layout to the next frame's callback, 30 to 50 ms at p50 for Home, but up to 811 ms in one start. So the phases don't add up to tap to painted.
- **`am` TotalTime:** Android's own time to the activity's first frame, the splash screen, not Home.

With 20 starts, p95 is close to the 19th fastest start, so one slow start moves it.

## Results: Home (B04)

20 starts each, in milliseconds. Memory is what the emulator was given (the 2560 MB is API 35's own floor: "Network and the emulator's limits", below). "Shaped" means netem on the runner's link, which didn't reproduce the profile; Home makes no request, so it doesn't change Home's times.

| Emulator | Run | Tap to painted p50 / p75 / p95 | Native start p50 / p75 | Bundle p50 | First render p50 | `am` TotalTime p75 |
|---|---|---|---|---|---|---|
| Android 15, 2 cores, 2560 MB | 2 | 2564 / **2933** / 3222 | 1801 / 2057 | 370 | 187 | 2125 |
| Android 15, 4 cores, 4096 MB | 2 | 1924 / **2177** / 2328 | 1320 / 1452 | 395 | 193 | 1548 |
| Android 15, 2 cores, 2560 MB, shaped | 3 | 1599 / **1897** / 2145 | 930 / 1278 | 254 | 136 | 1198 |
| Android 12, 2 cores, 2048 MB, shaped | 3 | 1358 / **1544** / 1817 | 970 / 1128 | 138 | 140 | 930 |
| Android 15, 2 cores, 2560 MB, shaped, app stopped first | 4 | 2174 / **2532** / 2882 | 1636 / 1754 | 334 | 226 | 1680 |
| Android 12, 2 cores, 2048 MB, shaped, app stopped first | 4 | 1617 / **1864** / 2150 | 1150 / 1264 | 236 | 182 | 993 |

The native start was 64 to 74 % of Home's time at p50 in runs 2 and 3, and 71 % in run 4.

Run 1 didn't time from the tap. Its two emulators, with the same settings in effect (Android 15, 2 cores, 2560 MB), gave Home 686 and 584 ms at p75 from React Native's start to the first layout, and `am` TotalTime p75 2001 and 1333 ms.

## Results: Bienvenue (B01)

| Emulator | Run | Tap to painted p50 / p75 / p95 | Native start p50 / p75 | Bundle p50 | First render p50 | `am` TotalTime p75 |
|---|---|---|---|---|---|---|
| Android 15, 2 cores, 2560 MB | 2 | 1664 / 1878 / 2166 | 1364 / 1457 | 167 | 82 | 1538 |
| Android 15, 4 cores, 4096 MB | 2 | 1312 / 1382 / 1651 | 754 / 919 | 226 | 116 | 998 |
| Android 15, 2 cores, 2560 MB, shaped | 3 | 1070 / 1133 / 1352 | 676 / 699 | 204 | 122 | 846 |
| Android 12, 2 cores, 2048 MB, shaped | 3 | 908 / 947 / 1372 | 726 / 759 | 74 | 78 | 672 |
| Android 15, 2 cores, 2560 MB, shaped, app stopped first | 4 | 1462 / 1532 / 1677 | 1080 / 1154 | 214 | 110 | 1179 |
| Android 12, 2 cores, 2048 MB, shaped, app stopped first | 4 | 1210 / 1436 / 1865 | 867 / 983 | 102 | 109 | 771 |

Here the native start was 61 to 80 % of the time at p50 in runs 2 and 3, and 72 to 74 % in run 4.

## Also measured

| What | Result |
|---|---|
| The viewport's bytes from the network | **0 with the fixtures**, by the code: Home (`apps/mobile/src/screens/Home.tsx`) gets its name and zones as props, shows no image, and makes no request; the fonts are in the APK. The probe's count of `performance.getEntriesByType("resource")` was 0 in every start, but it stayed 0 after the network check's three `fetch` calls too, so it proves nothing (`docs/LIMITATIONS.md`) |
| The bundle | 2,278,480 bytes (`assets/index.android.bundle` inside the APK; 2,277,940 in run 1, before the probe's network check) |
| The APK | 34,756,125 bytes (34,755,589 in run 1, 34,756,129 in run 4), built for the emulator's x86_64 alone; a phone's build (arm64) and Stage 5's store build differ |
| Home's memory after the start | 71,391 to 75,178 kB total PSS (`dumpsys meminfo com.monbro.app`), across the eight emulators (74,897 and 74,563 kB in run 4) |

## What dominates

**Neither the bundle, nor the images, nor the API: the native start.** It took 0.9 to 1.8 seconds at p50 (1.1 to 2.1 at p75) on the six emulators timed from the tap; the bundle 138 to 395 ms at p50, and the first render 136 to 226 ms. Stage 0's Home has no image and makes no request. So a smaller bundle would win back little today. If a real phone misses the target, the native start is where to look first, on that phone, with Android's own tools (not tried here).

## Against the target

On the six emulators timed from the tap (runs 2 to 4), Home was painted within 3 seconds at p75: 1544 to 2933 ms. The slowest, run 2's Android 15 with 2 cores, was 67 ms under it, and over it at p95 (3222 ms; 3 of its 20 starts took over 3.2 s). With the app stopped before the caches dropped (run 4), Home took 2532 ms at p75 on Android 15 with 2 cores and 1864 on Android 12 with 2 GB, against 1897 and 1544 in run 3 with the same settings.

These times are a floor, not a 2 GB phone's:
- the emulator runs on the runner's x86_64 processor, much faster than a low-end phone's ARM cores;
- an idle emulator has no memory pressure, while a 2 GB phone running other apps loses its cache and has processes killed, which slows a cold start;
- the Lab's route skips the app's own launch path (above).

How much slower a low-end phone is can't be told from here. **So SP2 doesn't show that Home meets the target on a 2 GB phone; a real one decides (FQ32).**

The 250 KB target can't be measured yet: Home's viewport fetches nothing with the fixtures. It's measured again once Home reads the API (Stage 1 or 2), and then a working network shaper is needed (below).

## Network and the emulator's limits

The network check, in the probe's build opened with `?sp2net=1`: one cold and one warm request to `dev`'s `/v1/health`, then a 306,466-byte file from `raw.githubusercontent.com`, three times per emulator.

| Run, emulator | Shaping | Health cold / warm (ms) | 306 KB download |
|---|---|---|---|
| 1, both (2 cores) | `-netspeed 1500:1500 -netdelay 125:125` on one, none on the other | 742 to 877 (one request) | 3.1 to 4.6 Mbps |
| 2, 2 cores | none (the inbound step failed, and the script removed the rest) | 1165 to 1663 / 318 to 618 | 1.7 to 2.1 Mbps |
| 2, 4 cores | none | 821 to 967 / 184 to 195 | 3.6 to 4.4 Mbps |
| 3, Android 15 | netem, both directions | 802 to 1038 / 272 to 299 | 2.1 to 2.8 Mbps |
| 3, Android 12 | netem, both directions | 1049 to 1101 / 276 to 304 | 2.0 to 2.1 Mbps |
| 4, Android 15 | netem, both directions | 1066 to 1478 / 255 to 384 | 1.7 to 2.1 Mbps |
| 4, Android 12 | netem, both directions | 1002 to 1034 / 223 to 235 | 2.1 to 3.0 Mbps |

- The emulator's flags changed nothing measurable: in run 1, the flagged and unflagged emulators gave the same.
- netem on the runner's link applied without an error, but downloads stayed above its 1.5 Mbps cap, and the warm round trips sat within the unshaped runs'. Its effect can't be seen.
- Why run 2's unshaped 2-core emulator was as slow as the shaped ones isn't known: run 1's two unshaped 2-core emulators downloaded at 3.1 to 4.6 Mbps.
- Memory: API 35's image raised both the emulator action's `ram-size: 2048M` (run 1) and the emulator's own `-memory 2048` (runs 2 to 4) to 2560 MB ("Increasing RAM size to 2560MB"; MemTotal 2,532,416 or 2,532,420 kB); `-memory 4096` gave 4,013,928 kB. Android 12's image (API 31) kept `-memory 2048`: 2,015,572 kB.

**So spec §33's 1.5 Mbps and 250 ms profile wasn't reproduced.** Stage 0's Home doesn't need it; Home's API reads will. `docs/LIMITATIONS.md` has the rows and what to try then.

## What it found

1. **The native start dominates.** Three fifths to four fifths of the time before Home or Bienvenue shows passes before any of the app's JavaScript runs.
2. **The emulator is a floor, and a noisy one.** With the same settings, Home's p75 was 55 % higher in run 2 than in run 3 (2933 against 1897 ms), and 33 % higher in run 4 than in run 3 (2532 against 1897), where the colder cache may count too. The network can't explain it, as Home makes no request; the likely cause is different runner machines, unproven, since all the jobs ran the same runner image (ubuntu-24.04, 20261129.29.1) and the log names no processor. In run 1, two emulators with the same settings were 50 % apart in `am` TotalTime (2001 against 1333 ms at p75).
3. **Later starts were often faster.** Home's median over the last 10 starts against the first 10: 1258 against 1783 ms (run 3, Android 15), 1221 against 1552 (Android 12), 1717 against 2149 (run 2, 4 cores), but 2542 against 2610 for run 2's 2 cores. Bienvenue's got slower in two series (1672 against 1645 for run 2's 2 cores, 922 against 879 for Android 12). In run 4, with the app stopped before each drop, Home's last 10 were faster on Android 12 (1571 against 1747) and barely on Android 15 (2105 against 2194), and Bienvenue's slower on Android 15 (1462 against 1419), faster on Android 12 (1091 against 1381). The causes aren't checked: the app's files staying cached, or Android compiling the newly installed app in the background.
4. **Memory and network settings don't all act on GitHub's emulator** (above). Only Android 12's image runs with 2 GB.
5. **No Android phone, and no iPhone timing.** The founder's iPhone opens previews in Expo Go (SP1), which downloads the bundle first, so it isn't the store app's start; build 2.1 on TestFlight can't reach testers yet (FQ26). Spec §33 also names a representative iPhone; `docs/MILESTONES.md` doesn't place its timing yet.

## What the spike leaves

- **FQ32** (`docs/QUESTIONS.md`): which affordable Android phone measures spec §33's targets. Until one is named, the emulator stands in, its times read as a floor, against its slowest configuration as well as the 2 GB one.
- **The iPhone's timing:** proposed with the store builds of Stage 5, once TestFlight reaches the founder (FQ26); not in `docs/MILESTONES.md` yet.
- When Home reads the API: the 250 KB target, with a network shaper checked first by the probe's timed download, and the app's own launch path (the stored session's read and the redirect) timed instead of the Lab's route.
- The measurement stays off `main`: `sp2-try` and its probe were on `app/st0-sp2-check` alone. If a start-time check is worth keeping on every push, it becomes its own CI-configuration PR, under a freeze.
