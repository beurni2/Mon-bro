# Stage 0, slice 8a: the API's image

Branch `api/st0-image`, from `main` at `c99c498`. Lane: api. `docs/plans/stage-0.md` section 3, slice 8a ("The API's and worker's image (ADR-024)"; done when it builds in `ci`).

## Goal

One image that Fly runs as `monbro-api-dev` from slice 8b on (`docs/TECH-DESIGN.md` section 8), built and checked in `ci` on every branch:
- `infra/api/Dockerfile` (`docs/TECH-DESIGN.md` section 3 puts Dockerfiles in `infra/`), built from the repository's root;
- its allowlist, `infra/api/Dockerfile.dockerignore`, so the context holds only what the image copies;
- `services/api`'s `build` script, `node scripts/image.ts`, which builds the image and checks it. `ci`'s `web` step runs every workspace package's `build` script (`tools/ci/ci_steps.py`, TARGETS), so `ci` builds it from this slice on without a change to `tools/ci/` (no freeze).

Sources: ADR-003, ADR-018 (Tadayo's `Dockerfile`, `.dockerignore` and `tools/ops/src/deploy-files.test.ts` at `9e4fda0`), ADR-024; T57, T58; `docs/TECH-DESIGN.md` sections 1, 3, 8 and 11.

Also in this PR, from slice 7: ADR-034 (reserved through the coordinator) records `app`'s departures from `docs/TECH-DESIGN.md` section 10's row, which is rewritten; and section 2's "Starting a workflow through REST" row is answered (it works, run 47913203071). Guard 1 kept both out of slice 7's CI-configuration PR.

## Versions, read on 8 December 2026

| Tool | Pinned | Why |
|---|---|---|
| Node | `node:26.14.0-trixie-slim@sha256:0266f6c9…1389` | Docker Hub's official image, the newest 26.x and the session's own Node; Debian 13 slim. The tag is for the reader, the digest for the build (the index digest, which covers Fly's x86-64). `.nvmrc` names the major (26), which `ci` and the workflows follow; the image moves by hand, in a PR of its own, when Node's patch moves |
| pnpm | 12.26.0 | The root `packageManager`; its two tarballs checked against `pnpm-lock.yaml`'s integrity, as `ci`'s `setup-pnpm` does |
| Docker | 29.9.3 in the session; GitHub's `ubuntu-24.04` runner's own in `ci` | BuildKit reads `<Dockerfile>.dockerignore` beside the Dockerfile in place of the root's |

## The image

- **Two stages, one base.** `deps` installs pnpm from its checked tarballs, copies the workspace's files and the manifests of `@monbro/api` and the workspace packages it needs (today `@monbro/contracts`), and runs `pnpm install --frozen-lockfile --prod --filter "@monbro/api..."`: production dependencies only, from the lockfile. The image copies `deps`'s `/app` once (pnpm's symlinks make a workspace import resolve to a folder outside `node_modules`, where Node strips types), then `services/api/src`, `packages/contracts/src` and `packages/contracts/strings` (the contract's error messages, which `errors.ts` imports).
- **No test code.** The allowlist leaves out `**/*.test.ts`, `**/testing.ts` (the fake clock, fixed keys and the recording SMS adapter) and `**/node_modules`.
- **As `node`, read-only.** Everything copied belongs to root; `USER node` comes after the last copy. Mon Bro's API needs no root at all, so Tadayo's `setpriv` drop (made for its worker's photo decoder) isn't taken.
- **The command.** `node --disable-sigusr1 src/main.ts` from `/app/services/api`, `NODE_ENV=production`, port 8080 (main.ts's default). `--disable-sigusr1` keeps a signal from opening the inspector. On Fly, Fly's init is PID 1; in plain Docker, main.ts's own SIGTERM handler closes the server and the pool.
- **The worker** (ADR-024) has no job until the worker's first one (sign-in's cleanup, before `prod`), so it has no entry yet: it joins this image as a second command and a second process group then, with no new image.
- **No configuration inside.** `DATABASE_URL`, `SESSION_KEY`, `TOTP_KEY` and `DEV_TEST_CODES` come from Fly's secrets (slice 8b); the image sets only `NODE_ENV` (T57).
- **For slices 8b and 8c:** the image holds no migrations; `ops` and `deploy-dev` run them from the runner, as `ci` does. `services/api/src/db/connection.ts` accepts only a loopback database today; slice 8b opens it to Supabase's session pooler with TLS checked against Supabase's root (as Tadayo's `packages/domain/src/db/ssl.ts`). Fly's builder must read `Dockerfile.dockerignore`: slice 8c checks the context it sends, or adds a root `.dockerignore` if not.

## Tests first

`services/api/src/image.test.ts` (Vitest, adapted from Tadayo's), reading the files:
- one base, pinned by digest, at `.nvmrc`'s major, for both stages;
- pnpm only from the lockfile's tarballs, and no other command in either stage;
- the manifests copied before the install are exactly the API's and its workspace dependencies' (from `pnpm-workspace.yaml` and each `package.json`);
- the image copies pnpm's tree once, then each needed package's `src`, nothing from another package;
- every relative import in the copied code lands in something copied, and none is a test double;
- `USER node` after the last copy, `NODE_ENV=production`, the command, the port;
- no secret, key, password or environment file named, and no `ADD`;
- the allowlist is exactly what the Dockerfile copies, then the three exclusions, and lets in nothing of `docs`, `design`, `db`, `tests`, `apps`, `tools`, `infra`, `.git`, `.github`, `.claude` or `.env`;
- `services/api`'s `build` is `node scripts/image.ts`.

`services/api/scripts/image.ts`, after the build, runs the image with no network and no configuration and fails unless: it runs as `node` (not uid 0), at the Dockerfile's Node; `app.ts` (every route's module) loads; a bare start refuses for want of `DATABASE_URL`; no `*.test.ts` or `testing.ts` and no dev tool (Vitest, Prism, ESLint, TypeScript, Prettier, `@types`) is inside; no file under `/app` is writable; and the image's settings name no secret.

## Run it and look at it

In the session (Docker 29.9.3; the session's proxy needs the build's `deps` stage to trust its certificate, so the session builds a copy of the Dockerfile with two lines added to `deps` only, `/tmp`, never committed; `docs/LIMITATIONS.md`):
- the image's size, user, settings and content, and `node scripts/image.ts check <tag>`;
- each check made to fail once, on an image derived to break it (root, a test file, a writable file, a secret setting, another command);
- against Docker's Postgres 17.11, bootstrapped and migrated as `ci` does, with the dev clock made: `GET /v1/health` answers 200 with the database's time, `POST /v1/auth/code` with a `dev` test number answers 202, and `docker stop` ends it with exit 0.

## Not in this slice

The Fly apps, `fly.toml`, secrets and the `ops` workflow (8b); `deploy-dev` (8c); the web apps' images (8b and 8c, `docs/PROGRESS.md`); the worker's entry (its first job).
