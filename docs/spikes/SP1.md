# SP1: the preview loop

**State:** running (2026-12-08). Plan: `docs/plans/stage-0-sp1.md`. Owner: the app lane (`docs/MILESTONES.md`, "Lanes").

## What it proves

`docs/MILESTONES.md`'s SP1 row: `app-preview` publishes a branch and the founder opens it in Expo Go, signed in to the account that owns the project, then signs in with a `dev` test number against `dev`; the time from a push to the preview open; a second branch's preview doesn't disturb the first; what Expo Go shows when the SDK doesn't match; the founder's steps for every preview.

## Results

| Check | Result | Evidence |
|---|---|---|
| Branch A (`app/st0-sp1`) published by `app-preview` | pending | |
| Opened on the founder's iPhone in Expo Go, and how | pending | |
| Signed in with a `dev` test number against `dev` | pending | |
| Push to open: the machine's part (T2 − T0), the founder's (T4 − T2) | pending | |
| Branch B (`app/st0-sp1-b`) opened, then A again, each its own | pending | |
| An Android phone | pending | |

## A mismatched SDK (read, not seen)

This repository can't publish one: `tools/ci/app_steps.py preview` refuses a runtime other than Expo Go's SDK (`expo_go_runtime`), and slice 9's Expo Go check holds the app to SDK 58 (T61). Expo's troubleshooting page, "Expo Go version mismatch" (docs.expo.dev/troubleshooting/expo-go-version-mismatch, read on 2026-12-08), says Expo Go then shows "Project is incompatible with this version of Expo Go", or "This project requires a newer version of Expo Go", because each Expo Go holds one SDK. The founder hasn't seen either.

## The founder's steps for every preview

Written once the checks above are done.
