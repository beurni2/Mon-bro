# Stage 0, slice 10 (app): the release build

Two branches, both from `main` at `32907e1` (slice 9, the app's shell). Lane: app. Written on 8 December 2026 by the app thread.

1. `app/st0-release-app`: what the app itself needs for a release build. App files only, so it needs no freeze.
2. `app/st0-release`: the `app-release` workflow and its steps (`.github/`, `tools/ci/`), under a freeze declared through the coordinator (T58; `docs/MILESTONES.md`, "Lanes"). It changes nothing else but `docs/DECISIONS.md`, `docs/LIMITATIONS.md` and the journal (`ci`'s guard 1), so this plan, written in the first branch, covers both.

## Goal

`docs/plans/stage-0.md`, slice 10: "`app-release`: the iOS upload to App Store Connect, Apple's processing state read back (FQ26), and an Android APK". Done: "A build in App Store Connect with Apple's state printed."

Sources: `docs/TECH-DESIGN.md` section 2 ("The `app-release` workflow, run by hand": an archive uploaded with the API key, its processing state read until Apple decides, Apple's reason printed if it holds the build; "Production builds leave [the Lab] out, and `app-release` checks that"), section 10 (`app-release`: "Checks that a production build holds no Lab and no fixtures"), section 11 (the key in env `release` only); FQ24 (Google Play, Stage 5), FQ26 (TestFlight invitations don't go out yet); ADR-034 (the Maven-mirror retry stays out of release builds); the founder's setup (`docs/plans/stage-0.md` section 5, item 6: the bundle id `com.monbro.app`, the app record "Mon Bro", the key "Mon Bro CI" as `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` in env `release`). Tadayo's `ios-release.yml` and `tools/ci/ios_release_steps.py` (beurni2/tadayo at `9e4fda0`, ADR-018) for the two-job shape, read, never run.

## Part 1: the app (`app/st0-release-app`)

- **The Lab leaves production bundles** (`apps/mobile/metro.config.js`). Slice 9 hid the Lab in a production build (`LAB_ENABLED` is false with `EXPO_PUBLIC_MONBRO_ENV=prod`), but its route (`app/lab/`), its registry (`src/lab/`) and the fixtures (`fixtures/`) were still bundled. With `EXPO_PUBLIC_MONBRO_ENV=prod`, Metro's `resolver.blockList` now also holds those three folders, so they're out of Metro's file map: Expo Router's route list (a `require.context` over `app/`) has no `lab` route, and nothing else in the app imports them (an import would fail the build, which is the point). Expo's own two blockList entries are kept. Any build without that variable (Expo Go previews, the `app` workflow's APK, `pnpm start`) keeps the Lab as before.
- **The release check** (`apps/mobile/scripts/release-check.mts`). Reads an `expo export --source-maps` folder, or one bundle a native build embeds (with its `.map` beside it when there is one), and fails if a source map names a file under `apps/mobile/app/lab/`, `apps/mobile/src/lab/` or `apps/mobile/fixtures/`, or a bundle holds one of the Lab's marks: `lab-ready-`, or any string literal of eight characters or more in `fixtures/lab.ts` (its shops, zones, product and order number; read from the file's text, so the check runs no app code). A Hermes bundle keeps ASCII strings as bytes and others as UTF-16 at any offset, so each bundle is read four ways. With `--lab` it checks the opposite over a build that keeps the Lab, that every mark and a Lab source are found, which proves the check can see what it looks for.
- **On every push** (`scripts/test-app.mts`, `pnpm test:app`, `ci`'s `app` step): after the Expo Go check, the release check runs with `--lab` over the export Expo Go loads, then over a second export of both platforms made with `EXPO_PUBLIC_MONBRO_ENV=prod`. The second export adds about 20 seconds.
- **The release version** (`app.json`): `0.1.0`, from `0.0.0`. Apple reads it as `CFBundleShortVersionString`, and whether App Store Connect takes an all-zero version isn't documented; `0.1.0` is a valid first version either way. `runtimeVersion` follows the SDK (`sdkVersion` policy), so Expo Go previews don't change.
- **Lint**: `eslint.config.js` lints `apps/mobile/metro.config.js` as CommonJS with Node's globals, the way Metro loads it and Expo's documentation writes it.
- **Tests** (`apps/mobile/tests/release-check.test.ts`, 12): made-up exports and lone bundles, clean and with each kind of finding (a map's Lab source; a mark as bytes, as UTF-16 at an even and an odd offset, and as UTF-8), no bundle, no map, assets and metadata not read, `--lab` passing and failing, the marks read from a made-up file and from the app's fixtures, and the command's exit codes (0, 1, 2).
- **Not in this slice**: the Android adaptive icon. Expo's `android.adaptiveIcon` takes PNG layers, and the brand delivers its Android layers as vector drawables (`design/reference/brand/icons/android/res/drawable/`); the session has no SVG rasterizer, and TECH-DESIGN section 2 leaves "the app's own icon and name" to the store builds of Stage 5. The APK uses `icon.png` (the brand's 1024 icon) as Expo makes it. iOS's icon is that same file, which has no alpha channel, as App Store Connect requires.

## Part 2: the workflow (`app/st0-release`, under a freeze)

`.github/workflows/app-release.yml`, run by hand on a chosen branch (`workflow_dispatch`), thin, its logic in `tools/ci/app_release_steps.py` with its tests (`tools/ci/app_release_steps_test.py`). Inputs: `environment` (`dev`: a release build with the Lab; `prod`: `EXPO_PUBLIC_MONBRO_ENV=prod`, no Lab, checked, and the only kind uploaded, so nothing of the Lab reaches Apple; both point at `dev`'s API until `prod` exists) and `upload` (off: a dry run that touches nothing at Apple). One run at a time, never cancelled once begun.

- **ios-build** (GitHub's macOS image with the Xcode that SDK 58 needs, on its standard runner; the label confirmed from actions/runner-images and listed in `.github/actionlint.yaml` if actionlint doesn't know it; no secret): install, `expo prebuild --platform ios`, CocoaPods, `xcodebuild archive` signed ad hoc with the build number `<run number>.<run attempt>`, then the checks on the archive: the bundle id `com.monbro.app`, the version from `app.json`, the build number, the icon, and the release check over the embedded `main.jsbundle` (with no Lab in a `prod` build); the archive packed as one tar for the next job.
- **ios-sign** (only with `upload`, only for `prod`; a fresh runner; env `release`): unpacks the tar as data, checks it again, exports it for App Store Connect with automatic signing through the API key (`-allowProvisioningUpdates` with the key's file, id and issuer; the team read from App Store Connect's record of the bundle id), uploads it, then reads the build's processing state through App Store Connect's API (a JWT signed with ES256 from the key) until Apple has decided, and prints the state, or Apple's reason if it holds the build (FQ26). The key is written to a file only for the commands that need it, and every line printed is redacted.
- **android** (Ubuntu): the universal APK, `assembleRelease` for every ABI, with the release check over its `index.android.bundle`, attached to the run. Signed with the debug key that `expo prebuild` writes: an APK to install by hand, not for a store. The signed App Bundle waits for Google Play's upload key (Stage 5, FQ24). Gradle runs without the Maven-mirror retry (ADR-034).
- **ADR-034's rule**: `tools/ci/app_steps.py`'s `gradle` gets the Google-mirror retry only when asked (`retry_mirror=True`, off by default), and only `app.yml`'s shots job asks for it, with a test.
- **The first upload** creates the distribution certificate and profile that Apple keeps for the team, so it waits for the founder's yes in the app thread; the dry run comes first. Apple's state (or error) printed by that run is slice 10's evidence, quoted in the journal and in Gate 0's report.

## Snapshots

None: part 1 changes no screen, and the `app` workflow's run on the branch shows the Lab unchanged.

## What was decided here (the PR flags each)

- Two branches for one slice, because the workflow's freeze and guard 1 keep `.github/` and `tools/ci/` apart from the app's files.
- The Lab is left out by Metro's blockList, not by a module swap or a route filter: the folders are simply absent from a production build's file map, so nothing of them can be bundled, and the check proves it from the bundle's own source maps and bytes.
- The release version is `0.1.0`.
- The Android adaptive icon waits for Stage 5.
