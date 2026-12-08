# Stage 0, slice 8c: `deploy-dev`, and the site's and Studio's images

Lane: api. `docs/plans/stage-0.md` section 3, slice 8c ("`deploy-dev` on every push to `main`: migrate, the three Fly deploys, the probe"; done when "a merge to `main` deploys `dev` and the probe passes").

## Two PRs, because of guard 1

1. **`api/st0-deploy-files`** (no freeze): what the deploys run and deploy, with its tests: `infra/api/fly.toml`; the site's and Studio's images and `fly.toml` files in `infra/site/` and `infra/studio/` (TECH-DESIGN section 3 gives `infra/` to the api lane); `tools/ops`'s `deploy` script and the web images' check. Also the records slice 8b left for the next api branch: PR #23's merge and the probe's passing run.
2. **`api/st0-deploy-dev`** (CI configuration): `.github/workflows/deploy-dev.yml`, a `deploy` job in `.github/workflows/ops.yml` to run a deploy by hand, and their steps in `tools/ci/`. Under one freeze with slice 10b (`api/st0-require-targets`), as two PRs back to back, after the app lane's slice 10 freeze lifts (the coordinator, 2026-12-08 10:38 UTC).

Depends on the web lane: `output: "standalone"` and `outputFileTracingRoot` (the repository's root) in `apps/site/next.config.ts` and `apps/studio/next.config.ts`, their files, asked through the coordinator on 2026-12-08. PR 1 merges after theirs.

Sources: spec §33; `docs/TECH-DESIGN.md` sections 1, 3, 8, 10 and 11; ADR-005, ADR-018 (Tadayo's `.github/workflows/deploy-dev.yml`, `tools/ci/deploy_dev_steps.py`, `tools/ops/src/deploy-branch.ts`, `deploy-files.test.ts`, `fly.toml` at `9e4fda0`), ADR-024, ADR-033, ADR-035; T15, T57, T58; `docs/plans/stage-0-image.md` ("For slices 8b and 8c"), `docs/plans/stage-0-ops.md`.

## What was checked on 8 December 2026

- **Fly's registry.** An image tagged `registry.fly.io/<app>:<tag>` is pushed after `fly auth docker`, which writes the token into Docker's configuration, then deployed with `fly deploy --app <app> --image registry.fly.io/<app>:<tag>` (docs.fly.io/blueprints/using-the-fly-docker-registry). The documents don't say whether an app's deploy token may push to its app's repository; the first deploy shows it (section 6).
- **What flyctl deploys.** flyctl 0.5.28 resolves `--image` through Fly's API (`internal/build/imgsrc/remote_image_resolver.go`, `ResolveImageForApp`) and gives the Machines `<tag>@<digest>` (`resolver.go`, `DeploymentImage.String`). So the deploy reads each started Machine back and checks its image's digest is the one pushed, the one checked, as Tadayo's `deploy-branch` does.
- **Next's standalone output** (Next 16.5's own documents, `next/dist/docs/app/api-reference/config/next-config-js/output.md`): `.next/standalone` with its own `server.js`, which serves `public` and `.next/static` once they are copied beside it; `PORT` and `HOSTNAME` choose where it listens; with `outputFileTracingRoot` above the app, files keep their place under that root (`.next/standalone/apps/site/server.js`); a `.env` the build reads is copied in, so the image's context has none. `next start` with standalone output only warns (`next/dist/server/next.js`), so the web lane's smoke tests are unchanged.

## 1. `fly.toml`, one per app

Each in Paris (`primary_region = "cdg"`), `[http_service]` with `force_https`, a health check Fly's proxy routes by, a `[[vm]]` of `shared-cpu-1x` and 512 MB, and only public values in `[env]` (T57; the secrets are the ones `ops` staged in slice 8b). No `[build]`: the image comes from the registry, by tag, and is checked by digest after.
- **`infra/api/fly.toml`** (`monbro-api-dev`): port 8080; check `GET /v1/health` (the contract's `getHealth`, in the privacy matrix); `MONBRO_ENV = "dev"`; one Machine always running (`min_machines_running = 1`), since the app's Home needs it within 3 seconds; no command of its own, so the image's `node --disable-sigusr1 src/server.ts` runs. The worker group joins with its first job (TECH-DESIGN section 8).
- **`infra/studio/fly.toml`** (`monbro-studio-dev`): port 3000; `MONBRO_API_URL = "https://monbro-api-dev.fly.dev"` (the contract's `dev` server); `MONBRO_STUDIO_COOKIE_KEY` is the staged secret (ADR-033); check `GET /connexion`, the sign-in page, which reads only the request's cookies: it answered 200 in the session with the API at a closed port.
- **`infra/site/fly.toml`** (`monbro-site-dev`): port 3000; check `GET /`.
- Studio and the site may stop when idle (`auto_stop_machines = "stop"`, `auto_start_machines = true`, `min_machines_running = 0`): `dev` pays for what it uses. The API doesn't.

## 2. The site's and Studio's images

`infra/site/Dockerfile` and `infra/studio/Dockerfile`, each with its `Dockerfile.dockerignore` (the root `.dockerignore` lets nothing in), built from the root like the API's:
- the API's base, by the same digest, for `linux/amd64`; pnpm from the same checked tarballs;
- a build stage: the workspace's files and the manifests the app needs, `pnpm install --frozen-lockfile --filter monbro --filter "@monbro/<app>..."` (the root's TypeScript and Node types for the build's type check), the app's and its packages' sources, `pnpm --filter @monbro/<app> build` with `NEXT_TELEMETRY_DISABLED=1`; then `public` and `.next/static` copied beside the standalone `server.js`, and any `.env*` removed;
- a run stage: only `.next/standalone`, owned by root, run as `node`; `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=0.0.0.0`; working directory `/app/apps/<app>`, `CMD ["node", "--disable-sigusr1", "server.js"]`.

Their check (`tools/ops/src/web-image.ts`, run by `deploy` and testable alone), as the API's `scripts/image.ts` does: the configuration (`docker image inspect`): the user `node`, the base's `docker-entrypoint.sh`, the command above, the working directory, port 3000 alone, `NODE_ENV=production`, no variable with a secret's kind of name; what it holds (a listing run with no network): no `.env*` file or test, every file root's and none anyone may write, no dev tool's package folder (`vitest`, `@playwright`, `eslint`, `typescript`, `prettier`, …), and `server.js` where the command starts; then the image, run with test values only (Studio: a random cookie key and an API at a closed port), answers its health path with 200 within 60 seconds and stops on SIGTERM within 10 (exit 0 or 143), and is removed whatever happened. The base's digest equal to the API's is `deploy-files.test.ts`'s.

## 3. `tools/ops`'s `deploy`

`node tools/ops/src/main.ts deploy --app api|site|studio`, in this order, each step stopping the rest on failure, nothing printed but statuses, names, digests and, when a step fails, the last 20 lines its program wrote, through the redactor (T57):
1. the checkout is clean, git ignores no file where the image's context reads (the `!` paths of `infra/<app>/Dockerfile.dockerignore`, less what its own rules drop), and its `HEAD` is the commit named in `GITHUB_SHA` (the workflow's), so the image is the commit's;
2. no image is left under the local tag (`monbro-<app>:build`), then the image is built (the API's through `services/api/scripts/image.ts`, which also checks it; the others with `docker build --file infra/<app>/Dockerfile .`, then `web-image.ts`'s check);
3. `flyctl auth docker` with that app's token only (`FLY_API_TOKEN_API`, `_SITE`, `_STUDIO`), with `HOME` and `DOCKER_CONFIG` a folder of the run's, removed at the end; the login must then be in that folder's `config.json`, with no credential helper named;
4. tags the image `registry.fly.io/monbro-<app>-dev:sha-<commit>-run-<GITHUB_RUN_ID>-<GITHUB_RUN_ATTEMPT>`, pushes it, and reads the pushed digest. A tag is never pushed twice, so Fly's API can't answer for it from a cache with another push's image (rebuilding a commit gives another digest: Next's build id);
5. `flyctl deploy --config infra/<app>/fly.toml --app monbro-<app>-dev --image <that tag> --remote-only --ha=false --wait-timeout 10m0s`, under a 15-minute limit. `--remote-only` has flyctl resolve the image through Fly's API alone, never the local daemon, which it prefers when `CI` is set;
6. reads the Machines back (`flyctl machines list --json`): there is at least one, and every one, started or stopped, has that digest, else it fails naming the Machine. flyctl updates a stopped Machine and leaves it stopped (v0.5.28's `shouldSkipLaunch`), and the site and Studio stop when idle;
7. asks the app's public health path over HTTPS until it answers 200, which starts a stopped Machine, or fails;
8. lists the Machines again: every one has the digest and at least one is started.
`fly.ts` gains the exact argument lists it runs, compared argument by argument, tested against the recording fake, as slice 8b's are. `docker` runs through `spawn.ts` with an environment of its own (no token: only `DOCKER_CONFIG` once logged in).

## 4. `deploy-dev` (PR 2)

On a push to `main`, after `ci` on that commit is green (Tadayo's `wait-ci`), in the environment `dev`, one run at a time (a newer run waits; GitHub keeps one waiting): `ops migrate`, then `deploy --app api`, `deploy --app studio`, `deploy --app site`, then `ops supabase-probe`. Each step holds only its own secrets. By hand, `ops` gains `deploy` with the input `app`.

## 5. Tests first

- `tools/ops/src/deploy-files.test.ts`: each `fly.toml` read against its Dockerfile and the repository (the app names `ops` made, `cdg`, the ports the images expose, the health paths that exist, `[env]` names only from an allowlist and no secret-like name, no `[build]`, no command override for the API); each Dockerfile's base digest the API's, `USER node`, the command; each `.dockerignore` an allowlist.
- `tools/ops/src/deploy.test.ts`: against fakes of `git`, `docker`, `flyctl` and HTTP: the refusals (a dirty checkout, `HEAD` not `GITHUB_SHA`, an unknown app), the argument lists, one token per app and only to `flyctl`, the digest read from the push and compared with each started Machine's, a Machine on another digest failing, the health wait's end.
- `tools/ops/src/web-image.test.ts`: the check's refusals on made-up `docker inspect` answers and listings.
- Built for real in the session: both images (with the proxy's certificate, as `docs/LIMITATIONS.md` says for the API's), each checked, and seven broken ones refused.

## 6. Not verified until PR 2 runs on `main`

A deploy token pushing to Fly's registry; flyctl's deploy of a pushed tag; the Machines' digests as Fly's API reports them, for stopped Machines too; the three hosts' health over HTTPS; that GitHub's runner has no Docker credential helper (the login check fails the deploy if it has). Deploying `<tag>@<digest>` would pin the image in flyctl's own call, but whether Fly's API resolves that form isn't documented, so the deploy uses a fresh tag and checks the digest after. If the token can't push, the fallback is Fly's builder (`fly deploy --remote-only`), with the image it made checked after by digest, and an ADR.

## 7. PR 1 as built and verified (`api/st0-deploy-files`)

- **The images**, built in the session from copies that trust the proxy's certificate (`docs/LIMITATIONS.md`, as for the API's), with the web lane's standalone setting applied locally while its PR #24 was open: the site's (407 MB, its app 38 MB) answered `/`, `/conditions` and `/aide` with 200 and an unknown path with 404; Studio's answered `/connexion` with 200 and `/` with 303; each stopped on SIGTERM with 143. `checkWebImage` passed both, and refused seven images made to break it: run as root, a `.env` file, a `vitest` folder, another command, a file anyone may write, `SESSION_KEY` set in the image, a file another user owns. Matching Next's own `typescript` folders by name alone was a false positive, so dev tools are found by their package folder under `node_modules`.
- **Tests** (`pnpm --filter @monbro/ops test`, 217 at `00fce52`; after the review, section 8): `deploy.test.ts` 17, `deploy-files.test.ts` 34, `web-image.test.ts` 16, with `fly.test.ts` (the deploy's argument lists, `DOCKER_CONFIG`, the timeout) and `run.test.ts` (an unknown app, an option given twice). Planted and caught: in `deploy.ts`, the digest comparison, the none-started check, the folder's removal, the clean-checkout and `HEAD` checks, the health wait, a token in Docker's environment, the redirect rule (caught once the test read the option); in the files, a `[build]` section, a secret in `[env]`, another health path, another port, another base digest, an extra allowed path, `USER root`, a missing manifest, another region.
- **Found while testing:** `parseArgs` keeps the last of an option given twice, so `deploy --app api --app site` would have deployed the site. Every script now refuses an option given twice (`run.ts` `optionsOf`).
- **The web lane's notes** (relayed 2026-12-08 11:05 UTC; `docs/PROGRESS.md`'s web section): the server path, the copies beside it, `HOSTNAME=0.0.0.0`, and no `.env*` in the output. Each is in the Dockerfiles above and in their check.

## 8. Review (PR 1)

One fresh reviewer (privacy, security and general), given the diff and the sources, of `00fce52`. No leak found: each token reaches only flyctl for its own app, and no image or `fly.toml` holds a secret. Each finding, and what was done:
1. **(high) Both Dockerfiles copied `apps/<app>/next-env.d.ts`, which `.gitignore` ignores:** a fresh checkout lacks it, so the site's and Studio's builds would stop on the runner. The session's builds worked only because a local build had written it. Fixed: the copies and their allowlist lines dropped (`next build` writes the file); `deploy-files.test.ts` now requires every source of the three images to be a file git tracks, or a folder holding one (planted back, caught); `deploy` refuses a checkout where git ignores a file the context would read.
2. **(high) flyctl updates a stopped Machine and leaves it stopped** (v0.5.28's `shouldSkipLaunch`, read): with the site and Studio stopping when idle, every deploy after the first would have failed "no Machine is started", and a stopped Machine on an old image wasn't checked. Fixed: every Machine, started or stopped, must have the pushed digest, and at least one must exist; after the health path answers (which starts one), a second listing must show one started, all on the digest (section 3).
3. **(low) A re-run of a commit pushed the same tag with a new digest,** which a cached answer from Fly's API could resolve to the earlier one (flyctl's own comment, "Web can cache even tag@digest"). Fixed: the tag carries the run and its attempt, so no tag is pushed twice.
4. **(low) A failing build or deploy said only its exit code,** and `why()` kept flyctl's first lines, its progress. Fixed: the last 20 lines a failing step wrote are printed, through the redactor.
5. **(low) The registry login's place was assumed:** a credential helper would keep it outside the folder, and flyctl writes `$HOME/.docker/config.json` if it can't run `docker`. Fixed: flyctl's `HOME` is the run's folder and `DOCKER_CONFIG` its `.docker`, the same file either way; the login must be in it, with no helper named.
6. **(low) A stale `monbro-<app>:build` could be pushed.** Fixed: the tag is removed before the build, and the deploy stops if an image is still there; a test ties `LOCAL_TAG.api` to `scripts/image.ts`'s `TAG`.
7. **(nit) `**/.*` will drop Stage 5's `.well-known/` link files** from the site's image. Noted below for that change.
8. **(nit) flyctl resolves the image through Fly's API only because `CI` doesn't reach it.** Fixed: `--remote-only`, in `deployArgs` and the allowlist.
9. **(nit) `allowed()` compared joined strings,** so `["auth docker"]` passed. Fixed: argument by argument, tested.
10. **(nit) A `find` that couldn't read a folder never failed the image's listing.** Fixed: the listing runs as root, and its errors go to the lines the check reads, where an unknown line fails it.
11. **(nit) `docs/PROGRESS.md` said "every Machine" when the code checked started ones.** True now (finding 2).

Also found while fixing: `contextRules` let `!../x` through (its `..` check read `!..`); its test caught it, fixed. Nine planted mutations of the new guards, each caught.

## 9. PR 2 as built and verified (`api/st0-deploy-dev`, PR #28)

Written after the merge, in slice 11's branch, as guard 1 kept PR 2 to CI configuration.

- **Three `ops` scripts, not one.** Section 4 planned one `deploy` script with an `app` input. PR 2 built `deploy-api`, `deploy-studio` and `deploy-site` instead, each `node tools/ops/src/main.ts deploy --app=<app>` (`tools/ci/ops_steps.py` `Script.arguments`), each holding only its own app's deploy token. So no job ever holds two apps' tokens, and an input can't pick the wrong one.
- **`check-commit` first in every job** (`tools/ci/deploy_dev_steps.py`, added after the two reviews): with the job's token alone and `actions: read`, before anything is installed or any secret read. It refuses unless the commit's `ci` run on `main` passed and the commit is `main`'s head. It asks for the head on every run by hand, every re-run and every attempt of `deploy-dev`'s `migrate`; only a push's first attempt of the jobs after `migrate` skips that question (`AFTER_MIGRATE`). So an older run or re-run can't put older code back on `dev`, and `ops` by hand runs only from `main`'s head once its `ci` passed.
- **Limits.** Every step before a script's has its own `timeout-minutes` (checkout 5, check 2, check-commit 6, setup-node 5, setup-pnpm 5, install 10, setup-flyctl 5: 38 in all). A deploy's job has 125 minutes, since `deploy.ts`'s own limits add up to about 83 (`ops_steps_test.py` `DeployLimitsTest`). The probe needs `migrate` and `deploy-site`, and runs whenever `migrate` passed.
- **On `dev`.** The merge's run, `deploy-dev` 48099430479, passed every job in 10 minutes. `check-commit` read `main` with a read-only token; `migrate` had nothing to apply; each image was built, checked, pushed with its own app's token and deployed; every Machine ran the pushed digest; each health path answered 200 over HTTPS (Fly gave the apps their addresses on this first deploy); the probe passed 24 of 24. PR #29's merge ran it again green (48113415023).

## Not in this slice

The worker (its first job); `prod` and `deploy-prod` (Gate D); the founder's domain (FQ15); the web images in `ci` on every branch (after slice 10b, in its own CI-configuration PR). Stage 5's app-link files in the site's `public/.well-known/`: the site's allowlist drops every dotfile (`**/.*`), so that change adds an explicit exception and a test.
