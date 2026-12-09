# Progress: the app lane

The short view of the app lane: done, in progress, next, blockers. Only the app lane edits it (ADR-037). The full view is the journal: `docs/journal/app.md`.

- **Done:** started on 2026-12-08 at 00:49 UTC, once slice 7 (PR #16) merged.
    - Slice 12, PR #18, merged at 01:43 UTC (`be482d2`): handoffs 0 and 1 in `design/reference/` (the deliveries, 84 frames, 22 component sheets, the inventory, the two checks, FQ30).
    - Slice 9, PR #22, merged at 10:13 UTC (`32907e1`): the Expo app at SDK 58 (B01, B02 and Accueil from handoff 1's frames, the tabs' Stage 0 states, Espace Pro's switch, sign-in on the contract, the Lab with 33 states, the Expo Go check).
    - Slice 10, PR #25 (`c1c5a35`, production builds without the Lab, checked on every push; version 0.1.0) and PR #27 (`5d95c4e`, the `app-release` workflow; ADR-036). From `main`, after the founder's yes: Mon Bro 0.1.0, build 2.1, uploaded to App Store Connect, Apple's state VALID (run 48096526730).
    - Slice 10's record, PR #30, merged at 17:20 UTC (`5f6c737`): the upload in the journal, TECH-DESIGN's `app-release` rows per ADR-036, FQ31 answered (iPhone builds declare only exempt encryption).
    - Slice 11's SP1, PR #33, merged at 18:32 UTC (`9b679b7`): the preview loop proved on the founder's iPhone (`docs/spikes/SP1.md`).
    - Slice 11's SP2, PR #34, merged at 20:02 UTC (`dd5b9f2`): on the emulator alone (no Android phone, FQ32), Home painted within 3 s at p75 on the six emulators timed from the tap, a floor; the native start dominates (`docs/spikes/SP2.md`).
    - Gate 0 passed by the founder at 20:06 UTC; Stage 1 started.
    - Stage 1's plan, PR #36, merged at 20:56 UTC (`91876cf`): `docs/plans/stage-1-app.md` (eight slices), handoff 2's brief for all three lanes (54 frames), FQ34. The founder sent handoff 2; its export came back at 21:17 UTC and passes the app lane's draft check (54 of 54 frames, six small differences, none blocking).
    - Slice 2, PR #40, merged at 23:30 UTC (`ecda336`): the data layer in `apps/mobile/src/api/` (one client for the contract, the shared token refresh, the contract's errors, commands with their idempotency key, the persisted cache, the Lab's client that never sends), reviewed for privacy and security.
    - Slice 8, PR #43, merged at 23:47 UTC (`9803be3`): handoff 2's delivery as it arrived, its 54 frames in `design/reference/screens/`, the inventory, `docs/design/handoff-2/check.md` (D1 to D7).
    - Slice 9, PR #45, merged at 02:15 UTC on 2026-12-09 (`ffa959e`): twelve Stage 0 states rebuilt from handoff 2's frames (B01 / Invité de retour, B02's four refusals, B08, B15's two, M04 to M16) and both tab bars wrapped at 200 %.
    - Slice 3, PR #48, merged at 21:41 UTC on 2026-12-09 (`7711dbd`): B03 after a first sign-in (first name and city, zones, optional interests), landing where the buyer was going (T19); F14 and F15; a guest's choices kept on the phone, offered back once; B01 / Invité de retour on the launch.
- **In progress:**
    - slice 4, `app/st1-home-moi` (`docs/plans/stage-1-app-home-moi.md`): Accueil, Recherches and Bons plans with the buyer's name and zones; Accueil offline with its last refresh (F20); Moi (F09) and Moi, invité (F10) with a guest's zones on the phone; Mes préférences (F16) for the first name and Mes zones; the question before leaving with changes (F17); recovery needed (F18) as a Lab state. 425 tests pass in the session; next, the `app` workflow's shots, a fresh review, the PR.
- **Next:** slice 4's shots beside the frames, its review and PR, the founder's card; then slices 5 to 7 as the api lane's endpoints land (Espace Pro's routes are on `dev` since its PR #47).
- **Needs from the other lanes:** api: its Stage 1 endpoints on `dev`, in the order the plan lists (until then the app builds on the fixtures and the mock); api: a recovery route and an answer that says an account needs one, before B29 / Récupération nécessaire leaves the Lab (spec §32); the founder: Ouagadougou opened in Studio's Géographie page (S01), so B03 and a guest's zones work on `dev`.
