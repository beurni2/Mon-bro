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

`node tools/ops/src/main.ts deploy --app api|site|studio`, in this order, each step stopping the rest on failure, nothing printed but statuses, names and digests (T57):
1. the checkout is clean and its `HEAD` is the commit named in `GITHUB_SHA` (the workflow's), so the image is the commit's;
2. builds the image (the API's through `services/api/scripts/image.ts`, which also checks it; the others with `docker build --file infra/<app>/Dockerfile .`, then `web-image.ts`'s check);
3. `flyctl auth docker` with that app's token only (`FLY_API_TOKEN_API`, `_SITE`, `_STUDIO`), tags the image `registry.fly.io/monbro-<app>-dev:sha-<commit>`, pushes it, and reads the pushed digest;
4. `flyctl deploy --config infra/<app>/fly.toml --app monbro-<app>-dev --image <that tag> --ha=false --wait-timeout 10m0s`, under a 15-minute limit;
5. reads the Machines back (`flyctl machines list --json`): each started one runs that digest, else it fails naming the Machine;
6. asks the app's public health path over HTTPS until it answers 200, or fails.
`fly.ts` gains the exact argument lists it runs, tested against the recording fake, as slice 8b's are. `docker` runs through `spawn.ts` with an environment of its own (no token: `flyctl auth docker` writes Docker's configuration in a temporary `DOCKER_CONFIG`).

## 4. `deploy-dev` (PR 2)

On a push to `main`, after `ci` on that commit is green (Tadayo's `wait-ci`), in the environment `dev`, one run at a time (a newer run waits; GitHub keeps one waiting): `ops migrate`, then `deploy --app api`, `deploy --app studio`, `deploy --app site`, then `ops supabase-probe`. Each step holds only its own secrets. By hand, `ops` gains `deploy` with the input `app`.

## 5. Tests first

- `tools/ops/src/deploy-files.test.ts`: each `fly.toml` read against its Dockerfile and the repository (the app names `ops` made, `cdg`, the ports the images expose, the health paths that exist, `[env]` names only from an allowlist and no secret-like name, no `[build]`, no command override for the API); each Dockerfile's base digest the API's, `USER node`, the command; each `.dockerignore` an allowlist.
- `tools/ops/src/deploy.test.ts`: against fakes of `git`, `docker`, `flyctl` and HTTP: the refusals (a dirty checkout, `HEAD` not `GITHUB_SHA`, an unknown app), the argument lists, one token per app and only to `flyctl`, the digest read from the push and compared with each started Machine's, a Machine on another digest failing, the health wait's end.
- `tools/ops/src/web-image.test.ts`: the check's refusals on made-up `docker inspect` answers and listings.
- Built for real in the session: both images (with the proxy's certificate, as `docs/LIMITATIONS.md` says for the API's), each checked, and seven broken ones refused.

## 6. Not verified until PR 2 runs on `main`

A deploy token pushing to Fly's registry; flyctl's deploy of a pushed tag; the Machines' digests as Fly's API reports them; the three hosts' health over HTTPS. If the token can't push, the fallback is Fly's builder (`fly deploy --remote-only`), with the image it made checked after by digest, and an ADR.

## 7. PR 1 as built and verified (`api/st0-deploy-files`)

- **The images**, built in the session from copies that trust the proxy's certificate (`docs/LIMITATIONS.md`, as for the API's), with the web lane's standalone setting applied locally while its PR #24 was open: the site's (407 MB, its app 38 MB) answered `/`, `/conditions` and `/aide` with 200 and an unknown path with 404; Studio's answered `/connexion` with 200 and `/` with 303; each stopped on SIGTERM with 143. `checkWebImage` passed both, and refused seven images made to break it: run as root, a `.env` file, a `vitest` folder, another command, a file anyone may write, `SESSION_KEY` set in the image, a file another user owns. Matching Next's own `typescript` folders by name alone was a false positive, so dev tools are found by their package folder under `node_modules`.
- **Tests** (`pnpm --filter @monbro/ops test`, 217): `deploy.test.ts` 17, `deploy-files.test.ts` 34, `web-image.test.ts` 16, with `fly.test.ts` (the deploy's argument lists, `DOCKER_CONFIG`, the timeout) and `run.test.ts` (an unknown app, an option given twice). Planted and caught: in `deploy.ts`, the digest comparison, the none-started check, the folder's removal, the clean-checkout and `HEAD` checks, the health wait, a token in Docker's environment, the redirect rule (caught once the test read the option); in the files, a `[build]` section, a secret in `[env]`, another health path, another port, another base digest, an extra allowed path, `USER root`, a missing manifest, another region.
- **Found while testing:** `parseArgs` keeps the last of an option given twice, so `deploy --app api --app site` would have deployed the site. Every script now refuses an option given twice (`run.ts` `optionsOf`).
- **The web lane's notes** (relayed 2026-12-08 11:05 UTC; `docs/PROGRESS.md`'s web section): the server path, the copies beside it, `HOSTNAME=0.0.0.0`, and no `.env*` in the output. Each is in the Dockerfiles above and in their check.

## Not in this slice

The worker (its first job); `prod` and `deploy-prod` (Gate D); the founder's domain (FQ15); the web images in `ci` on every branch (after slice 10b, in its own CI-configuration PR).
