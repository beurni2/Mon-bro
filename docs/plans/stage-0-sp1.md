# Stage 0, slice 11 (app): SP1, the preview loop

Branch `app/st0-sp1`, from `main` at `5f6c737`. The report is `docs/spikes/SP1.md`.

## Goal

`docs/MILESTONES.md`, the spikes table, SP1. On the founder's iPhone, and on an Android phone if the founder has one:
- `app-preview` publishes a branch, and the founder opens it in Expo Go, signed in to the Expo account that owns the project;
- the founder signs in to the app with a `dev` test number, against `dev`'s API (`https://monbro-api-dev.fly.dev`, the app's default: `apps/mobile/src/session/api.ts`);
- measured: the time from a push to the preview open on the phone;
- a second branch's preview doesn't disturb the first;
- recorded: what Expo Go shows when the SDK doesn't match, and the steps the founder follows for every preview from now on.

## How

1. This branch holds only documents (this plan, the report, the journal), so its pushes start `ci` alone. The app it publishes is `main`'s.
2. **Branch A** is this branch. Right after a push, `app-preview` is dispatched on it through REST (`gh api -X POST repos/beurni2/Mon-bro/actions/workflows/app-preview.yml/dispatches -f ref=app/st0-sp1`). Its `expo-go.md` lands on `evidence` under `app/st0-sp1/<short-sha>/app/`.
3. **Branch B**, `app/st0-sp1-b`, never merges: one commit on top of A that changes only Bienvenue's tagline (`welcome.tagline` in `apps/mobile/strings/buyer.json`), adding a first line "Aperçu B" (the plan first said "Aperçu B : cherche mieux.", which would need a no-break space before the colon), with its journal entry. Its commit message carries `[skip ci]`, so GitHub starts no push workflow for it, and `app-preview` is dispatched on it by hand. The two previews then tell themselves apart on the first screen.
4. **The times**, from GitHub's API and the founder's screenshots: T0, the push (`git push` and the commit's time); T1, `app-preview` dispatched; T2, its last job done; T3, `expo-go.md` on `evidence`; T4, the preview open on the phone (the founder's screenshot, with the phone's clock). The report gives T2 − T0 (the machine's part) and T4 − T2 (the founder's part) apart, since the second is mostly when the founder looks.
5. **A mismatched SDK** can't be published from this repository: `app_steps.py preview` refuses a runtime other than Expo Go's SDK (`expo_go_runtime`), and slice 9's Expo Go check holds the app to SDK 58 (T61). So the report records Expo's own documentation of what Expo Go shows, marked as read, not seen, and the founder's steps when Expo Go moves to a newer SDK (`docs/LIMITATIONS.md`, 2026-12-02: the stores' Expo Go runs the newest SDK alone).

## The founder's steps (sent in the thread when both previews are up)

1. On the iPhone, open Expo Go (58.0.8 on 6 December): the Profile tab shows the account that owns the project.
2. Open branch A's preview by tapping its `exp://` link in the thread; if the tap doesn't open Expo Go, paste the link into Safari's address bar. An answer from Expo's staff on Expo's former forum says Expo Go has no list of a project's branches, only the links already opened; the report records what the founder sees. The report records which way works.
3. Screenshot Bienvenue with the phone's clock showing. Then **Continuer avec mon numéro**, one of `dev`'s test numbers (the ones in the `dev` secret `DEV_TEST_CODES`) and its fixed code; screenshot the signed-in Accueil. No code goes in a screenshot.
4. Open branch B's preview the same way: Bienvenue starts with "Aperçu B". Open A again: "Cherche mieux." again.
5. If the founder has an Android phone: steps 1 to 4 with Expo Go from Google Play.

## Done when

`docs/spikes/SP1.md` holds the times, which way of opening worked, the sign-in on `dev`, A and B side by side, the mismatch's reading and the steps for every preview; the founder's screenshots (cropped of anything personal) on `evidence` under `app/st0-sp1/<short-sha>/sp1/`; the PR merged.

## Not in this slice

- SP2, the low-end phone: its own branch, `app/st0-sp2`, and probably a CI-configuration PR under a freeze (the emulator's 2 GB profile and a throttled network).
- Push, links and the store build: Expo Go can't prove them (`docs/LIMITATIONS.md`, 2026-12-02); Stage 5.

## Result (8 December 2026)

Done on the founder's iPhone: `docs/spikes/SP1.md`. Both previews published about a minute and a half after their push; A opened by pasting its link into Safari and signed in on `dev` with a test number; B showed its marker once signed out, as every preview of the project shares one store in Expo Go (B first opened signed in, on Accueil, where the marker isn't). No Android phone. Step 4 above became: close Expo Go, open the link, sign out to see the welcome screen.
