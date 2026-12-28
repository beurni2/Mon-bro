# Stage 0, slice 8a: the API's image

Branch `api/st0-image`, from `main` at `c99c498`. Lane: api. `docs/plans/stage-0.md` section 3, slice 8a ("The API's and worker's image (ADR-024)"; done when it builds in `ci`).

## Goal

One image that Fly runs as `monbro-api-dev` from slice 8b on (`docs/TECH-DESIGN.md` section 8), built and checked in `ci` on every branch:
- `infra/api/Dockerfile` (`docs/TECH-DESIGN.md` section 3 puts Dockerfiles in `infra/`), built from the repository's root;
- its allowlist, `infra/api/Dockerfile.dockerignore`, so the context holds only what the image copies;
- `services/api`'s `build` script, `node scripts/image.ts`, which builds the image and checks it. `ci`'s `web` step runs every workspace package's `build` script (`tools/ci/ci_steps.py`, TARGETS), so `ci` builds it from this slice on without a change to `tools/ci/` (no freeze).

Sources: ADR-003, ADR-018 (Tadayo's `Dockerfile`, `.dockerignore` and `tools/ops/src/deploy-files.test.ts` at `9e4fda0`), ADR-024; T57, T58; `docs/TECH-DESIGN.md` sections 1, 3, 8 and 11.

Also in this PR, from slice 7: section 2's "Starting a workflow through REST" row is answered (it works, run 47913203071); guard 1 kept it out of slice 7's CI-configuration PR. ADR-034 (reserved through the coordinator), which records `app`'s departures from `docs/TECH-DESIGN.md` section 10's row, and that row's rewrite go in their own docs PR (`api/st0-adr-034`), because `docs/MILESTONES.md` "Lanes" changes a rulebook document only in a PR of its own (the review's finding; ADR-032's PR #13 is the precedent).

## Versions, read on 8 December 2026

| Tool | Pinned | Why |
|---|---|---|
| Node | `node:26.14.0-trixie-slim@sha256:0266f6c9…1389` | Docker Hub's official image, the newest 26.x and the session's own Node; Debian 13 slim. The tag is for the reader, the digest for the build (the index digest, which covers Fly's x86-64). `.nvmrc` names the major (26), which `ci` and the workflows follow; the image moves by hand, in a PR of its own, when Node's patch moves |
| pnpm | 12.26.0 | The root `packageManager`; its two tarballs checked against `pnpm-lock.yaml`'s integrity, as `ci`'s `setup-pnpm` does |
| Docker | 29.9.3 in the session; GitHub's `ubuntu-24.04` runner's own in `ci` | BuildKit reads `<Dockerfile>.dockerignore` beside the Dockerfile in place of the root's |

**Moved on 28 December 2026** to `node:26.15.1-trixie-slim@sha256:a74d6378…c27e`, in the three images (`infra/api`, `infra/site`, `infra/studio`). Node asks every 26.x to move to 26.15.1 ([its notice of 17 December](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)), and 26.15.0 was a security release too ([9 December](https://nodejs.org/en/blog/release/v26.15.0)). A session's own Node was 26.15.1 already; `ci`'s was 26.13.1, since `setup-node` asked for « 26 » takes the release its runner holds. The workflows name the whole release since that day (`tools/ci/toolchain.py` `NODE_VERSION`).

## The image

- **Two stages, one base, for x86-64 Linux.** Both stages name `--platform=linux/amd64`, Fly's machines' platform, so the checked `@pnpm/exe.linux-x64` binary is the one that runs; `deps` runs it by its installed path (`/usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm`), never a `pnpm` found on `PATH`. `deps` installs pnpm from its checked tarballs, copies the workspace's files and the manifests of `@monbro/api` and the workspace packages it needs (today `@monbro/contracts`), and runs `pnpm install --frozen-lockfile --prod --filter "@monbro/api..."`: production dependencies only, from the lockfile. The image copies `deps`'s `/app` once (pnpm's symlinks make a workspace import resolve to a folder outside `node_modules`, where Node strips types), then `services/api/src`, `packages/contracts/src` and `packages/contracts/strings` (the contract's error messages, which `errors.ts` imports).
- **No test code, no dotfiles.** The allowlist leaves out `**/*.test.ts`, `**/testing.ts` (the fake clock, fixed keys and the recording SMS adapter), `**/node_modules` and `**/.*`. A root `.dockerignore` of `*` makes the context empty for a builder that reads only the root's file, so it fails closed. The staff-grant script (`src/ops/`) and `src/db/migrate.ts` ship: they're the API's own code, read no secret by themselves, and `ops` runs them from the runner. The fixtures under `src/` are synthetic.
- **As `node`, read-only.** Everything copied belongs to root; `USER node` comes after the last copy. Mon Bro's API needs no root at all, so Tadayo's `setpriv` drop (made for its worker's photo decoder) isn't taken.
- **The command.** `node --disable-sigusr1 src/server.ts` from `/app/services/api`, `NODE_ENV=production`, port 8080 (server.ts's default), run by the base's own `docker-entrypoint.sh`. ADR-024 names the entry `server.ts`, so `src/main.ts` is renamed in this slice. `--disable-sigusr1` keeps a signal from opening the inspector; `fly.toml` must keep it if it ever overrides the command (slice 8b). On Fly, Fly's init is PID 1; in plain Docker, server.ts's own SIGTERM handler closes the server and the pool.
- **The worker** (ADR-024) has no job until the worker's first one (sign-in's cleanup, before `prod`), so it has no entry yet: it joins this image as a second command and a second process group then, with no new image.
- **No configuration inside.** `DATABASE_URL`, `SESSION_KEY`, `TOTP_KEY` and `DEV_TEST_CODES` come from Fly's secrets (slice 8b); the image sets only `NODE_ENV` (T57).
- **For slices 8b and 8c:** the image holds no migrations (`db/` isn't copied); `ops` and `deploy-dev` run them from the runner, as `ci` does. `services/api/src/db/connection.ts` accepts only a loopback database today; slice 8b opens it to Supabase's session pooler with TLS checked against Supabase's root (as Tadayo's `packages/domain/src/db/ssl.ts`). What runs on Fly must be what was checked: `deploy-dev` builds with `scripts/image.ts`, checks, pushes and deploys that image by its digest, or, if Fly's remote builder builds it, checks the context it sends and the image it made (the root `.dockerignore` keeps a builder that ignores `Dockerfile.dockerignore` from sending anything).
- **The base's digest.** It moves by hand: when Node's patch moves, and when Docker rebuilds the same tag for a Debian fix. A scheduled check that the digest is still the tag's newest comes before `prod` (Stage 5), not in Stage 0.
- **The `web` step needs Docker from this slice.** `ci` runs on GitHub's runner, which has it. In a session, `python3 tools/ci/ci_steps.py web` (or `pnpm -r run build`) needs the Docker daemon started (`sudo dockerd &`) and the session's proxy (`docs/LIMITATIONS.md`); `pnpm --filter '!@monbro/api' -r run build` builds the rest without it. The ratchet (`ci_steps.py`) now expects `(web, @monbro/api, build)`, so the build can't be dropped from `ci` without a CI-configuration PR.

## Tests first

`services/api/src/image.test.ts` (Vitest, adapted from Tadayo's), reading the files:
- one base, pinned by digest, at `.nvmrc`'s major, for both stages;
- pnpm only from the lockfile's tarballs, and no other command in either stage;
- the manifests copied before the install are exactly the API's and its workspace dependencies' (from `pnpm-workspace.yaml` and each `package.json`);
- the image copies pnpm's tree once, then each needed package's `src`, nothing from another package;
- every relative import in the copied code lands in something copied, and none is a test double;
- `USER node` after the last copy, `NODE_ENV=production`, the command, the port;
- no secret, key, password or environment file named, and no `ADD`;
- exactly the instructions each stage has, in order, and every manifest copied before the install;
- no `ENTRYPOINT` of its own, and every relative import found, side-effect imports too;
- the allowlist is exactly what the Dockerfile copies, then the four exclusions, and lets in nothing of `docs`, `design`, `db`, `tests`, `apps`, `tools`, `infra`, `.git`, `.github`, `.claude` or `.env`;
- the root `.dockerignore` is `*` alone;
- `services/api`'s `build` is `node scripts/image.ts`.

`services/api/scripts/image.ts`, after the build, runs the image with no network and no configuration (each run limited to two minutes) and fails unless: its user is `node` and its entrypoint and command are exactly the pinned ones; it runs as uid other than 0, at the Dockerfile's Node; `app.ts` (every route's module) loads; a bare start refuses for want of `DATABASE_URL` and opens no inspector; no `*.test.ts` or `testing.ts`, no file but TypeScript, JSON and YAML outside `node_modules`, no dotfile and no dev tool (Vitest, Prism, ESLint, TypeScript, Prettier, `@types`) is inside; no file under `/app` is writable; and the image's settings name no secret.

## Run it and look at it

In the session (Docker 29.9.3; the session's proxy needs the build's `deps` stage to trust its certificate, so the session builds a copy of the Dockerfile with two lines added to `deps` only, `/tmp`, never committed; `docs/LIMITATIONS.md`):
- the image's size, user, settings and content, and `node scripts/image.ts check <tag>`;
- each check made to fail once, on an image derived to break it (root, a test file, a writable file, a secret setting, another command);
- against Docker's Postgres 17.11, bootstrapped and migrated as `ci` does, with the dev clock made: `GET /v1/health` answers 200 with the database's time, `POST /v1/auth/code` with a `dev` test number answers 202, and `docker stop` ends it with exit 0.

## Not in this slice

The Fly apps, `fly.toml`, secrets and the `ops` workflow (8b); `deploy-dev` (8c); the web apps' images (8b and 8c, `docs/PROGRESS.md`); the worker's entry (its first job).

## Review

Two fresh reviews of `29edd0d` (general; privacy and security), every finding fixed or answered (`docs/JOURNAL.md` section 4.1, PR #17):
- **Fixed:** ADR-034 and the `docs/TECH-DESIGN.md` row out to their own PR; a root `.dockerignore` of `*`; pnpm run by its checked path, both stages for `linux/amd64`; the entrypoint and command pinned and checked; dotfiles left out and any stray file refused; the entry renamed `server.ts` (ADR-024); the tests' order, instruction-list and side-effect-import checks; each run inside the image with a time limit and a larger buffer; the plan's notes above (the `web` step needs Docker, the ratchet, deploying what was checked, the digest's refresh).
- **Answered:** `@types` matched by name fails closed (a runtime package named so would be refused, never let through); the staff-grant script and `migrate.ts` ship on purpose; signal handlers set after the pool opens are enough under Fly's init and Docker's own; the mirror's opt-in and `app-release`'s exclusion go in ADR-034's consequences.
