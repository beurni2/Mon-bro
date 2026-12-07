# Stage 0, slice 3: the workspace, the design tokens and the copy lint

Written on 7 December 2026 by the api thread, as the one session. Branch `api/st0-workspace`, from `main` at `f1a4c4e`. Not CI configuration: nothing under `tools/ci/`, `.github/`, `.claude/` or `.yamllint.yaml` changes (T58).

## Goal

`ci` runs its workspace steps for real: `setup-pnpm`, `install`, `lint`, `typecheck`, `format`, `copy-lint`, `unit` and `audit`. The other package steps (`openapi`, `db-tests`, `privacy`, `app`, `web`, `web-smoke`) still pass empty, each naming the slice that brings its script.

Sources: `docs/plans/stage-0.md`, slice 3; `docs/MILESTONES.md`, Stage 0, "The repository" and "The design tokens"; `docs/TECH-DESIGN.md` sections 1, 3 and 9; `docs/mon-bro-uiux-spec-v1.md` "French copy and status rules" (ux §23); `docs/mon-bro-brand-guide-v1.md` and `design/reference/brand/tokens/mon_bro.json`. Invariants: T47, T48, T58, T62.

## What it builds

1. **The root workspace.**
    - `package.json`: `packageManager: pnpm@12.26.0`, `engines.node` `>=26.0.0 <27`, and the root scripts `lint` (`eslint .`), `typecheck` (each package's), `format:check` (`prettier --check .`) and `lint:copy` (the copy lint's command line, run by Node's own TypeScript).
    - `pnpm-workspace.yaml` in the strict form `tools/ci/ci_steps.py` reads: `packages/*` for now.
    - `pnpm-lock.yaml`, with pnpm's own tarballs pinned in its first document.
    - `.nvmrc` naming 26.
    - `tsconfig.base.json` (strict, as Tadayo's), `eslint.config.js` (typescript-eslint's `strictTypeChecked`), `.prettierrc.json` and `.prettierignore`.
    - The tools and their versions are ADR-029.
2. **`packages/design-tokens`** (`@monbro/design-tokens`).
    - `scripts/generate.ts` reads `design/reference/brand/tokens/mon_bro.json` and writes `generated/tokens.ts` (TypeScript for the app) and `generated/tokens.css` (CSS variables for the web apps, named like the founder's `mon_bro.css`). Both files are committed.
    - Its test checks that every value in both files equals the founder's JSON, that every JSON value is in both, and that the committed files are exactly what the generator writes now.
3. **The copy lint**, in `packages/domain/src/copy/` (`@monbro/domain`), over every string file (ADR-028).
    - A string file is a JSON file in a `strings/` folder, named for its audience: `buyer` (the buyer app and the public pages), `pro` (Espace Pro), `studio` (Founder Studio) or `shared` (copy used by more than one). Any other file in a `strings/` folder, at any depth, fails the lint.
    - Its rules (`docs/MILESTONES.md`, Stage 0):
        - the product names exactly (T47), with FQ27's default: Plan d’achat, Plan d’offre and Prix du Jour may also be all lower case mid-sentence (never at the start of a string, a line or a sentence), as the UI/UX spec's own strings write them (since replaced: the founder answered FQ27, always capitalised; ADR-030);
        - tu for buyers and vous for shops and Studio (T47);
        - each status's words only under its own keys: `participation.confirmed`, `refund.confirmed` and `price.final` (T34, T37, T41);
        - a no-break space before "!", "?", ":" and ";", and no amount or currency typed into a string (T48);
        - nothing outside V1 (T62).
    - Today no string file exists, so `pnpm lint:copy` reads none and passes. The app and web lanes add theirs from slice 9.

## Tests first

- `packages/domain/src/copy/rules.test.ts`: each rule passes on the UI/UX spec's own strings (ux §23's table, "Ton acompte est confirmé. Tu participes !" under its key) and fails on near misses ("Plan d'Achat", "Espace pro", "MonBro", "Tu participes" outside its key, "vous" for a buyer, "tu" for a shop, a plain space before "?", "15 000 F CFA" typed in).
- `strings.test.ts`: which paths are string files; reading nested keys; a non-string value, an array, an unknown audience and invalid JSON each fail.
- `cli.test.ts`: the command line in a scratch git repository: no string file, a clean file, a file with findings (exit 1, each finding printed with its file, key and rule).
- `packages/design-tokens/tokens.test.ts`: as in "What it builds", item 2.

## Risks

- The tools' newest versions don't all fit together: typescript-eslint 8.74 accepts TypeScript below 6.1, so TypeScript stays on 6.0 (ADR-029).
- The app lane may need pnpm's hoisted linker for React Native (`docs/TECH-DESIGN.md` section 3). `pnpm-workspace.yaml` may only hold `packages` and `allowBuilds` (`tools/ci/ci_steps.py`, `PNPM_SETTINGS`), so that setting would be a CI-configuration PR. Slice 7 checks it against Expo's monorepo guide for SDK 58.
- Copy typed directly into the apps' code, outside string files, escapes the copy lint. ADR-028 gives the app and web lanes a lint rule against it in slice 9.

## The Expo SDK (risk R1)

- The App Store's Expo Go: 58.0.8, read by the founder on his iPhone on 6 December 2026.
- Google Play's: **open**. Its listing can't be read from the session (`play.google.com` doesn't resolve here; `docs/LIMITATIONS.md`); the founder can read it on an Android phone (`docs/plans/stage-0.md` section 5, item 9). expo.dev/go offers Expo Go for SDK 58 only, for Android and iOS, and Android's installs from there.
- So the App Store's version decides, as `docs/plans/stage-0.md` section 1 says: **Expo SDK 58**, pinned when the Expo project arrives (slice 7's check branch, then slice 9).

## Done when

`ci` is green on the branch with the workspace steps running for real, the PR is reviewed, and every finding is fixed or answered.
