#### 2026-12-18 22:24 UTC · web · web/st2a-ai-switch-words · PR #210
**Did:** Recorded the PR's number, [PR #210](https://github.com/beurni2/Mon-bro/pull/210) (opened at 22:24 UTC, assigned to the founder), its review in section 4, and `main`'s runs on `77445e6` (PR #205's merge), all green.

**Why:** Section 4's row and the state name the open PR (CLAUDE.md, "The journal").

**Verified:** `ci` (50398738811) and `web` (50398738836) green on `7e9418d`; on `main` at `77445e6`, `ci` (50395210740), `app` (50395210714) and `deploy-dev` (50395210804) green; `format:check`; `journal_check.py --branch` and `--all`.

**Not verified:** `ci` on this commit; `app` (50398738854) on `7e9418d`, running.

**Decisions and questions:** None.

**Next:** `ci` green; `mergeable_state` clean and a trial merge; the founder's card at this head; merge on their yes and the coordinator's go; tell the coordinator, so the api lane widens `FeatureKey` and `FeatureScope` and adds `AI_LOCKED`.
