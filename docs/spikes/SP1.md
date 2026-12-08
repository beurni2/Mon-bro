# SP1: the preview loop

**State:** done on 2026-12-08, on the founder's iPhone; no Android phone (the founder has none). Plan: `docs/plans/stage-0-sp1.md`. Owner: the app lane (`docs/MILESTONES.md`, "Lanes"). Evidence: `app/st0-sp1/deda11d/sp1/` on the `evidence` branch (five screenshots, `sheet.png`, a README).

## What it proves

`docs/MILESTONES.md`'s SP1 row: `app-preview` publishes a branch and the founder opens it in Expo Go, signed in to the account that owns the project, then signs in with a `dev` test number against `dev`; the time from a push to the preview open; a second branch's preview doesn't disturb the first; what Expo Go shows when the SDK doesn't match; the founder's steps for every preview.

## Results

| Check | Result | Evidence |
|---|---|---|
| Branch A (`app/st0-sp1`, `deda11d`) published by `app-preview` | Yes: EAS Update group `546bd0bc-719e-41f6-9476-44b5b8a1b15b` on the EAS branch `app/st0-sp1`, runtime `exposdk:58.0.0` | Run 48118004439; `app/st0-sp1/deda11d/app/expo-go.md` on `evidence` |
| Opened on the founder's iPhone in Expo Go, and how | Yes, at 12:34 ET (17:34 UTC), by pasting the `exp://` link into Safari, which handed it to Expo Go. Whether a tap on the link in the thread opens it wasn't tried | `1-a-bienvenue-1234-et.png` (Safari's back label in the status bar) |
| Signed in with a `dev` test number against `dev` | Yes: the code screen took the test number's code, then Accueil, "Bonjour !" (no name set yet) | `2-a-accueil-signed-in-1235-et.png`; the founder's answer, 17:42 UTC |
| Push to open: the machine's part | 1 min 32 s for A: pushed 17:24:58 UTC, `app-preview` dispatched 17:25:00, its update job 17:25:03 to 17:26:18, `expo-go.md` on `evidence` at 17:26:30. 1 min 33 s for B (pushed 17:25:41, done 17:27:14) | Runs 48118004439, 48118162411 |
| Push to open: the founder's part | About 7.5 minutes for A, from the link's publication (17:26:30) to the screenshot (17:34, to the minute), most of it until the founder read the thread (the links were posted at 17:28) | The thread; screenshot 1 |
| Branch B (`app/st0-sp1-b`, `3dfbf60`, never merges) opened, then A again, each its own | Yes, at the second try: B showed "Aperçu B" at 13:08 ET; A again, at 13:09, showed none. At the first try B showed Accueil, as A had: the sign-in made on A was still there, and a signed-in start skips Bienvenue, where the marker is | `4-b-bienvenue-signed-out-1308-et.png`, `5-a-bienvenue-again-1309-et.png`; B's manifest (below) |
| An Android phone | Not done: the founder has none. Expo Go on Android stays unproven on a phone; the `app` workflow's emulator shows the standalone APK, not Expo Go | The founder's answer, 17:37 UTC |

B's manifest, read from `u.expo.dev` with Expo Go's headers (runtime `exposdk:58.0.0`, platform `ios`), named the EAS branch `app/st0-sp1-b` and a launch bundle other than A's, published from `3dfbf60`, whose `apps/mobile/strings/buyer.json` holds "Aperçu B". The session can't download the bundle itself (`assets.eascdn.net` is refused by its proxy).

## What it found

1. **Every preview of the project shares one store on the phone.** Expo Go keeps an app's storage per project, not per branch or update: the sign-in made in A's preview opened B's already signed in. So a branch that changes how the session is stored meets another branch's stored session, and a branch's welcome screen only shows after signing out (Moi, then "Me déconnecter").
2. **Pasting the link into Safari works.** GitHub strips `exp://` links from Markdown, so `expo-go.md` shows the link as text; the thread's message showed it as a link too, untried. Expo Go has no list of a project's branches to open them from (an Expo forum answer from Expo's staff); its Home keeps links already opened.
3. **About a minute and a half from a push to a link**, when `app-preview` is dispatched at once; it runs by hand (`docs/TECH-DESIGN.md` section 10), so the loop's real wait is when Claude Code dispatches it and when the founder looks.
4. **Expo Go draws its own tools button** (a blue gear) over the screen's top right, over the app's header; it isn't the app's, and store builds won't have it.
5. **Not isolated:** whether Expo Go must be closed before a second link. The second try both closed it and signed out; closing costs nothing, so the steps keep it.

## A mismatched SDK (read, not seen)

This repository can't publish one: `tools/ci/app_steps.py preview` refuses a runtime other than Expo Go's SDK (`expo_go_runtime`), and slice 9's Expo Go check holds the app to SDK 58 (T61). Expo's troubleshooting page, "Expo Go version mismatch" (docs.expo.dev/troubleshooting/expo-go-version-mismatch, read on 2026-12-08), says Expo Go then shows "Project is incompatible with this version of Expo Go", or "This project requires a newer version of Expo Go", because each Expo Go holds one SDK. The founder hasn't seen either. If the App Store's Expo Go moves past SDK 58, every preview stops opening until the app moves to that SDK (`docs/LIMITATIONS.md`, 2026-12-02).

## The founder's steps for every preview

1. Claude Code pushes the branch, runs `app-preview` on it, and posts the branch's `exp://` link in the thread, about a minute and a half later.
2. On the iPhone, close Expo Go if it's open: swipe up from the bottom, pause, swipe Expo Go away.
3. Copy the link, paste it into Safari's address bar, and let Safari open it in Expo Go. Expo Go must be signed in to the account that owns the project (its Profile tab).
4. The app keeps the sign-in from any earlier preview. To see a branch's welcome screen, sign out: Moi, then "Me déconnecter". To sign in on `dev`, use one of `dev`'s test numbers and its code; no SMS is sent.
5. If Expo Go says the project is incompatible with its version, tell the thread: the app has to move to Expo Go's new SDK.
