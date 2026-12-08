# SP1: the preview loop

**State:** done on 2026-12-08, on the founder's iPhone; no Android phone (the founder has none). Plan: `docs/plans/stage-0-sp1.md`. Owner: the app lane (`docs/MILESTONES.md`, "Lanes"). Evidence: `app/st0-sp1/deda11d/sp1/` on the `evidence` branch (the founder's five screenshots, `sheet.png`, a README). Times are UTC; the screenshots' own times are the phone's, to the second in each file's metadata.

## What it proves

`docs/MILESTONES.md`'s SP1 row: `app-preview` publishes a branch and the founder opens it in Expo Go, signed in to the account that owns the project, then signs in with a `dev` test number against `dev`; the time from a push to the preview open; a second branch's preview doesn't disturb the first; what Expo Go shows when the SDK doesn't match; the founder's steps for every preview.

## Results

| Check | Result | Evidence |
|---|---|---|
| Branch A (`app/st0-sp1`, `deda11d`) published by `app-preview` | Yes: EAS Update group `546bd0bc-719e-41f6-9476-44b5b8a1b15b` on the EAS branch `app/st0-sp1`, runtime `exposdk:58.0.0` | Run 48118004439; `app/st0-sp1/deda11d/app/expo-go.md` on `evidence` |
| Opened on the founder's iPhone in Expo Go, and how | Yes, at 17:34:37, by pasting the `exp://` link into Safari, which handed it to Expo Go. Whether a tap on the link in the thread opens it wasn't tried | Screenshot 1 (Safari's back label in the status bar); the founder's answer at 17:40 |
| Expo Go signed in to the account that owns the project | Yes, by implication: since 12 May 2026 Expo Go loads an EAS Update only for a signed-in account that owns the project or belongs to its organization (Expo's changelog, "Changes to project loading behavior in Expo Go"; `docs/LIMITATIONS.md`, 2026-12-02), and A loaded. The account itself wasn't read on the phone | Screenshot 1 |
| Signed in with a `dev` test number against `dev` | Yes: the founder typed a test number and its code, then reached Accueil, "Bonjour !" (no name set yet). The preview sets no API address, so the app used `dev`'s, its default | Screenshot 2 (17:35:23); the founder's answer at 17:42 |
| Push to open, the machine's part | A: pushed 17:24:58, run created 17:24:59, its update job 17:25:03 to 17:26:18, `expo-go.md` on `evidence` at 17:26:26 (1 min 28 s after the push), the run done at 17:26:30. B: pushed 17:25:41, run created 17:25:45, `expo-go.md` at 17:27:10 (1 min 29 s), done at 17:27:13 | Runs 48118004439, 48118162411; the `evidence` commits |
| Push to open, in all | A: 9 min 39 s, from the push (17:24:58) to screenshot 1 (17:34:37), an upper bound for the open. Of that, 1 min 28 s was the workflow, about 1.5 minutes Claude Code posting the links in the thread (at about 17:28), and about 6.5 minutes from the post to screenshot 1 | As above; the thread |
| A second branch's preview doesn't disturb the first | **Its code, yes; its stored data, no.** Branch B (`app/st0-sp1-b`, `3dfbf60`, never merges) showed its marker "Aperçu B" at 18:08:31, and A, opened again at 18:09:17, showed none: each loads its own bundle. But they share one store: B opened already signed in with the sign-in made on A, and signing out in B signed A out too (screenshot 5 shows A's Bienvenue, which a signed-in start skips). It took three tries: B's first open showed no marker (the founder, 17:42); a second, after closing Expo Go, showed none either (17:47); the third, after signing out in B, did | Screenshots 4 and 5; the founder's answers; B's manifest (below) |
| An Android phone | Not done: the founder has none. Expo Go on Android stays unproven on a phone; the `app` workflow's emulator shows the standalone APK, not Expo Go | The founder's answer at 17:37 |

B's manifest, read from `u.expo.dev` with Expo Go's headers (runtime `exposdk:58.0.0`, platform `ios`), names the EAS branch `app/st0-sp1-b` and a launch bundle other than A's, published from `3dfbf60`, whose `apps/mobile/strings/buyer.json` holds "Aperçu B"; both manifests carry the same `scopeKey`, the project's, which is what Expo Go keys an app's storage by. The session can't download the bundle itself (`assets.eascdn.net` is refused by its proxy: `docs/LIMITATIONS.md`).

## What it found

1. **Every preview of the project shares one store on the phone.** The sign-in made in A's preview opened B's already signed in, and B's sign-out signed A out. So a branch that changes how the session is stored meets another branch's stored session, and a branch's welcome screen only shows after signing out (Moi, then "Me déconnecter").
2. **Pasting the link into Safari works.** GitHub strips `exp://` links from Markdown, so `expo-go.md` shows the link as text; the thread's message showed it as a link too, untried.
3. **About a minute and a half from a push to a link**, when `app-preview` is dispatched at once. It runs by hand (`docs/TECH-DESIGN.md` section 10), so the loop's other waits are when Claude Code dispatches it and posts the link, and when the founder opens it.
4. **Expo Go draws its own tools button** (a blue gear) over the screen's top right, over the app's header, in screenshots 1 to 3; it isn't the app's, and store builds won't have it.
5. **Read, not seen:** whether Expo Go's Home lists a project's branches to open them from. An answer from Expo's staff on Expo's former forum said its Home keeps only links already opened, but screenshot 5 has no Safari back label, so A's last open may have come from Expo Go's own Home. The founder is asked to look; if a list is there, the steps get shorter.
6. **Not isolated:** whether Expo Go must be closed before a second link. The second try closed it and still showed Accueil, because of the shared sign-in; closing costs nothing, so the steps keep it.

## A mismatched SDK (read, not seen)

This repository can't publish one: `tools/ci/app_steps.py preview` refuses a runtime other than Expo Go's SDK (`expo_go_runtime`), and slice 9's Expo Go check holds the app to SDK 58 (T61). Expo's troubleshooting page, "Expo Go version mismatch" (docs.expo.dev/troubleshooting/expo-go-version-mismatch, read on 2026-12-08), says Expo Go then shows "Project is incompatible with this version of Expo Go", or "This project requires a newer version of Expo Go", because each Expo Go holds one SDK. The founder hasn't seen either. If the App Store's Expo Go moves past SDK 58, every preview stops opening until the app moves to that SDK (`docs/LIMITATIONS.md`, 2026-12-02).

## The founder's steps for every preview

1. Claude Code pushes the branch, runs `app-preview` on it, and posts the branch's `exp://` link in the thread, about a minute and a half after the push.
2. On the iPhone, close Expo Go if it's open: swipe up from the bottom, pause, swipe Expo Go away.
3. Copy the link, paste it into Safari's address bar, and let Safari open it in Expo Go. Expo Go must be signed in to the account that owns the project (its Profile tab).
4. The app keeps the sign-in from any earlier preview. To see a branch's welcome screen, sign out: Moi, then "Me déconnecter". To sign in on `dev`, use one of `dev`'s test numbers and its code; no SMS is sent.
5. If Expo Go says the project is incompatible with its version, tell the thread: the app has to move to Expo Go's new SDK.
