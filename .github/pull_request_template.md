## What and why

<!-- Two or three lines. The stage, lane and slice, e.g. "Stage 2 · api · requests". -->

## Sources and invariants

<!-- The sections touched in the build spec (docs/mon-bro-build-spec-v1.md), the UI/UX spec (docs/mon-bro-uiux-spec-v1.md) and the brand guide, the screens, and every invariant this change touches (docs/INVARIANTS.md), e.g. "spec §4, §5; ux §06; B06 to B09 · T8 T9 T26 T54". -->

## Plan

<!-- Before building: the approach, the tests you'll write first, the risks. Keep it short. -->

## How it was verified

<!-- Tests added or changed, CI, privacy-matrix rows, leak-scanner results, money and concurrency tests, snapshots, device checks. Say plainly what you could not verify. -->

## Evidence

<!-- Links to screenshots, contact sheets or MP4s on the evidence branch, the branch's Expo Go link from app-preview, and the App Store Connect or Android build if there is one. -->

## Design handoff

<!-- If this slice needs states that have no final frame: the handoff, in one code block (docs/DESIGN-HANDOFF.md). Otherwise "None". -->

## Risks and open questions

<!-- Anything the founder should know. New questions also go in docs/QUESTIONS.md. -->

## Review

<!-- The independent review (docs/GITHUB.md): each finding, and whether it was fixed (with the commit) or answered (with the reason). -->

- [ ] Reviewed by a fresh subagent that hadn't seen the work
- [ ] Privacy and security review too, if this touches authorization, identity, the database, time, idempotency, files, caches, tokens, notifications, public pages or share images
- [ ] Money and concurrency review too, if this touches payments, refunds, the journal, settlement, campaigns, holds, the close or stock
- [ ] Every finding fixed, or answered here with a reason
- [ ] `ci` green on the last push (once it exists)
- [ ] The journal: an entry for each commit, the state rewritten, the audit map and this PR's row up to date; since ADR-037's split, each entry its own file in `docs/journal/log/<lane>/` and the rest in your lane's `docs/journal/<lane>.md`, before it in `docs/JOURNAL.md` (`python3 tools/ci/journal_check.py --branch` passes)

## Ready for the founder

<!-- Filled in when the review is done and `ci` is green (once it exists): what changed, the evidence, what the review found (fixed / answered), the risks, and what you need from the founder. -->
