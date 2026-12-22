# Stage 2A, CI: `overrides` in the workspace's settings

Its own CI-configuration PR (T58), under a freeze. A second PR then uses it.

## Why

Two security fixes sit outside the range a dependency's parent allows: `plist` 5.2.2 under `simple-plist` (PR #257) and `css-select` 7.0.0 under `react-native-svg` (PR #284; `docs/LIMITATIONS.md`, 2026-12-21 and 2026-12-22). Only `pnpm-lock.yaml` holds them, so the next `pnpm add`, of any package, brings a vulnerable version back and every lane's `ci` fails at `audit`. pnpm's setting for this is `overrides`, which `tools/ci/ci_steps.py` refuses, since an override can also put other code in a check's place.

## What changes

- `PNPM_SETTINGS` gains `overrides`, in one form alone: `  "<parent>><child>": 1.2.3`, one dependency of one parent, pinned to an exact release.
- Refused, as before: every other form an override can take. That's a package everywhere, a parent at a version, a range, a tag, a removal (`-`), and `npm:`, `file:`, `link:`, `workspace:`, `catalog:` or `$`.
- Refused: a parent that is one of our own packages, by the names in the root's and the workspace's `package.json`. `"monbro>prettier": 1.0.0` would put an old Prettier behind `format:check` whatever `package.json` says, and the step would pass on a badly formatted file (the review's finding).
- As for `packages` and `allowBuilds`, the pnpm steps also ask pnpm for its own reading, and refuse any difference.

## What it can still do

A pin can choose another published release of a package that a dependency uses, as a changed lockfile already can today. It can't choose other code, and the frozen install fails when the lockfile and the setting disagree. Both show in the PR's diff.

## Tests

`tools/ci/ci_steps_test.py`: the accepted form; each refused form, one by one; a pin listed twice; a pin of the root's, a workspace package's and an unscoped package's dependency; pnpm's own reading differing. Eleven loosened copies of the rule each fail them.

## Next

`pnpm-workspace.yaml` takes both pins, with the lockfile's own `overrides:` block, in the PR after this one (guard 1 keeps a CI-configuration PR apart). Tried in the session: only that block of the lockfile changes, and `pnpm add` of another package keeps both fixes.
