# Stage 0, slice 8b: `dev` on Supabase and Fly, and the `ops` scripts

Lane: api. `docs/plans/stage-0.md` section 3, slice 8b ("`dev` on Supabase and Fly in Paris through the session pooler; the `ops` workflow (migrate, seed, dev clock, Supabase probe, staff grant)"; done when "`ops` migrates and seeds `dev`; the probe passes; the founder's staff grant made").

## Two PRs, because of guard 1

Guard 1 (`tools/ci/ci_config_guard.py`, T58) lets a branch that changes `.github/` or `tools/ci/` change nothing else but the logs. So slice 8b is two PRs, as Tadayo's slices 10a and 10b were (ADR-018):
1. **`api/st0-ops-scripts`** (this plan, no freeze): the database link through Supabase's session pooler with TLS pinned to Supabase's root, and `tools/ops`, the scripts `ops` runs, with their tests. Nothing runs against `dev` yet.
2. **`api/st0-ops`** (a CI-configuration PR, under a freeze the coordinator declares): `.github/workflows/ops.yml` and `tools/ci/ops_steps.py`, with their tests. Once it merges, the founder adds the secrets below and `ops` runs on `main` against `dev`, step by step.

The Fly deploys, `fly.toml` and the web apps' images are slice 8c's (`api/st0-deploy-dev`).

Sources: spec §32, §33; `docs/TECH-DESIGN.md` sections 1, 3, 8, 10 and 11; ADR-005, ADR-011, ADR-012, ADR-018 (Tadayo's `docs/plans/api-b0-deploy.md`, `api-b0-pooler-ca.md`, `tools/ops/src/` and `packages/domain/src/db/ssl.ts` at `9e4fda0`), ADR-020, ADR-024, ADR-033; T1, T3, T13, T15, T56, T57, T58; `docs/plans/stage-0-schema.md` ("For slice 8b"), `docs/plans/stage-0-identity.md` (the staff-grant script).

## What was checked on 8 December 2026

- **Supabase's session pooler.** The connection string is `postgresql://<role>.<project ref>:<password>@aws-<n>-<region>.pooler.supabase.com:5432/postgres`, copied from the project's "Connect" dialog, "Session pooler". `<n>` is the pooler cluster's index, not part of the region, so the host is read as `aws-<digits>-eu-west-3.pooler.supabase.com` (supabase.com/docs/guides/database/connecting-to-postgres). The shared pooler is IPv4, which GitHub's runners and Fly's Machines have.
- **The pooler's certificate.** Its chain ends at "Supabase Root 2021 CA", the file every project's dashboard links to ("Download certificate"), SHA-256 `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`, valid to 2031-04-26. Tadayo pinned it and has connected through the pooler under the pin since 2026-11-13 (its `docs/plans/api-b0-pooler-ca.md`, section 5). Taken from Tadayo's copy at `9e4fda0`, its fingerprint checked here with `openssl`.
- **Supabase's scoped access tokens.** Account → Access tokens → a token scoped to one project, each permission read-only or read-write. "Data API config: Read only" covers "Get PostgREST service config", which says whether the Data API exposes a schema (supabase.com/docs/guides/platform/personal-access-tokens). Reading the project's API keys needs "API key secrets" too, which would let the token read the service key, so the probe's publishable key is a secret the founder adds instead.
- **Fly's tokens.** The dashboard makes an organization's token (the organization's menu → Tokens) and an app's deploy token (the app → Tokens), so an app must exist before its token; a token can't make another token (docs.fly.io/security/tokens). `flyctl apps create <name> --org <slug>` makes an app with no Machine; `flyctl secrets import --stage -a <app>` reads `NAME=VALUE` lines from standard input and sets them without touching a Machine (flyctl's `internal/command/apps/create.go` and `secrets/import.go`, read on GitHub). The session can't run `flyctl` (`docs/LIMITATIONS.md`), so every call is tested against a recording fake, and the first real call is `ops fly-apps`.

## 1. The API's database link (`services/api/src/db/`)

- `connection.ts` `databaseTarget` accepts two kinds of URL, and only these:
  - a plainly written loopback host, as now (`ci`, the tests, a developer's Postgres), TLS off;
  - Supabase's session pooler in Paris: host `aws-<digits>-eu-west-3.pooler.supabase.com`, port 5432, database `postgres`, user `monbro_app.<ref>` with a 20-letter project reference. The API connects as `monbro_app` and nothing else (ADR-012), so `postgres.<ref>` is refused, as is any other host, region, port or database.
- `tls.ts`, adapted from Tadayo's `ssl.ts`: `supabase-root-2021.crt` beside it; `checkPinnedRoot` refuses anything but exactly that one certificate (an empty file, two certificates, a key, another root with the same name); `poolerTls()` is `{ ca: [root], rejectUnauthorized: true }`, frozen, with no `servername` of its own, so postgres.js checks the certificate's name against the host it dials. A given `ca` replaces Node's whole store, and `rejectUnauthorized: true` beats `NODE_TLS_REJECT_UNAUTHORIZED`.
- The pool stays at 6 (`API_POOL`): in session mode each client holds one server connection, and the project's pool size (15 by default on small computes) must hold the API's 6, a script's 1 and, later, the worker's.
- The image: `services/api/src` is copied whole, so the root goes in with no Dockerfile change; `scripts/image.ts`'s stray-file check admits that one `.crt` by its path.

## 2. `tools/ops` (`@monbro/ops`, a workspace package)

One entry, `node tools/ops/src/main.ts <script> [--option value]`, run by `ops` on the runner. Every script acts on `dev` and nothing else:
- **The guard** (`environment.ts`). The project is `SUPABASE_PROJECT_REF` (20 lowercase letters). The admin URL must be the session pooler's in `eu-west-3` with the user `postgres.<that ref>`; the app's password is 20 to 128 letters, digits and hyphens (what iOS's password generator gives), so it needs no escaping in a URL. The app's URL is built from the admin URL's host, the ref and that password, never typed. The Fly apps are the constants `monbro-api-dev`, `monbro-site-dev` and `monbro-studio-dev`.
- **Fly** (`fly.ts`). A `Fly` is bound to one token and what it is for: the organization's (`FLY_API_TOKEN_ORG`) may list the organizations and the apps and make one of the three apps (`orgs list --json`, `apps list --json`, `apps create <one of the three> --org <slug>`); an app's deploy token (`FLY_API_TOKEN_API`, `_SITE`, `_STUDIO`) may only stage secrets on that app (`secrets import --stage -a <that app>`). Any other argument list is refused before a process starts. `flyctl` gets that token as `FLY_API_TOKEN`, `HOME` and `PATH`, never a shell, and runs in an empty folder of its own, so no `fly.toml` it finds can name an app. Secrets go on standard input as `NAME=VALUE` lines, and a value `secrets import` wouldn't read back as written (a `#`, a quote, a space, a line break) is refused by its name.
- **The database.** `psql` (for `bootstrap`) gets the admin URL's parts in `PG*` variables, with `PGSSLMODE=verify-full`, `PGSSLROOTCERT` set to the pinned root's file and `PGREQUIREAUTH=scram-sha-256` (libpq 16 and later read it; older ones ignore it); the scripts that run as `monbro_app` connect through `services/api/src/db/connection.ts` `connect`, the API's own link, and first check that the connection is `monbro_app`'s. Only `bootstrap` connects with the admin URL; the others read it for the pooler's host, which the project reference alone doesn't give.
- **Output** (`output.ts`). Every line goes through a redactor that knows the secrets by name (each secret variable, a URL's password as written and decoded, each test pair, and every key or URL a script makes) and by shape (connection strings' users and passwords, Supabase and Fly tokens, a SCRAM verifier, 32-byte keys, `+226` numbers but their last two digits). A failure prints an `OpsError`'s message or the API's own (which name no value), and any other error only by its class and codes, never a driver's message, which can quote a row (T13); never a stack.

| Script | Reads | Options | Does |
|---|---|---|---|
| `fly-apps` | `FLY_API_TOKEN_ORG` | `--org <slug>`, when the token sees several organizations | Makes each of the three apps that's missing, with no Machine; says which existed |
| `bootstrap` | `DATABASE_ADMIN_URL`, `DATABASE_APP_PASSWORD`, `SUPABASE_PROJECT_REF`, `FLY_API_TOKEN_API` | none | Runs `db/bootstrap.sql` as `postgres` with the app's password as a SCRAM-SHA-256 verifier (`scram.ts`), so the password reaches no log; the file checks that none of `anon`, `authenticated`, `service_role` and `authenticator` is a member of `monbro_app` (`docs/plans/stage-0-schema.md`, "For slice 8b"); then checks that `monbro_app` logs in, and stages `DATABASE_URL` on `monbro-api-dev`. Every variable is read and checked before anything changes |
| `migrate` | `DATABASE_ADMIN_URL`, `DATABASE_APP_PASSWORD`, `SUPABASE_PROJECT_REF` | none | `db/migrations` as `monbro_app` (`services/api/src/db/migrate.ts`) |
| `seed` | the same | none | `db/seed/*.sql` in order, each in a transaction as `monbro_app`; Stage 0 has none, and it says so |
| `dev-clock` | the same | `--to <instant>` | Makes `app.dev_clock` if missing (`db/dev/dev_clock.sql`), but not on a database whose tables hold rows (a new one would be the clock moved back); with `--to`, moves it forward to that instant, never back and never more than 366 days ahead (T3) |
| `keys` | `FLY_API_TOKEN_API`, `FLY_API_TOKEN_STUDIO` | none | Generates `SESSION_KEY` and `TOTP_KEY` (32 random bytes, base64url) and stages them on `monbro-api-dev`, and `MONBRO_STUDIO_COOKIE_KEY` on `monbro-studio-dev` (ADR-033); prints none of them. Running it again signs everyone out |
| `test-codes` | `DEV_TEST_CODES`, `FLY_API_TOKEN_API` | none | Checks the list as the API does (`readTestCodes`) and stages it on `monbro-api-dev` |
| `staff` | the database's three, `DEV_TEST_CODES` | `--command grant\|revoke\|reset-second-factor\|unlock`, `--number <n>` (the n-th number of `DEV_TEST_CODES`), `--role admin\|support\|finance` | Runs the staff-grant script (`services/api/src/ops/staff.ts`) as `monbro_app`. The number comes from the secret, not from an input, because a workflow's inputs are public in a public repository |
| `supabase-probe` | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_PUBLISHABLE_KEY`, the database's three | none | Below |

**The probe** (T15), from the runner, three layers of named checks; it passes only if all do, and says statuses and counts, never a key or a body:
- the Data API: the Management API's PostgREST configuration exposes no schema (`db_schema` empty, or the platform's stand-in for none, `pg_pgrst_no_exposed_schemas`);
- the database, as `monbro_app`: nothing in `app` is open to `anon`, `authenticated`, `service_role` or PUBLIC (`closedProblems`); none of those roles is a member of `monbro_app`; `authenticator` has no `pgrst.db_schemas` setting of its own;
- the public doors, with the publishable key: first a control, Auth's public settings answering the key (else no door is asked, since a refusal of an unknown key proves nothing); then REST's root and each table of `app`, GraphQL (`{ __typename }`) and Storage's bucket list each answer with a refusal or nothing;
- and, on Supabase, Storage's `buckets` and `objects` have row-level security on and no policy (the database layer).
The Stage 0 probe runs from the runner because nothing on `dev` holds the service key yet: Storage arrives with uploads, and so does `SUPABASE_SERVICE_KEY` on Fly (TECH-DESIGN section 11). The checks that need it (a probe user, a test object) come with it.

## 3. Tests first

- `services/api/src/db/tls.test.ts`: the committed root's SHA-256 is the pinned one; `checkPinnedRoot`'s refusals; `poolerTls` frozen, with exactly `ca` and `rejectUnauthorized`.
- `services/api/src/db/connection.test.ts`: the pooler URL accepted with the pinned TLS; refused: another region, host, port or database, `postgres.<ref>`, a short ref, a query string; loopback unchanged.
- `services/api/src/db/tls-handshake.test.ts`, with no network: a loopback server that answers postgres.js's SSLRequest, with certificates made by `openssl` when the test starts. The StartupMessage arrives only for a chain to the test's root and the right name; refused with no StartupMessage: another root with the same name, a wrong name, a server that offers no TLS.
- `tools/ops/src/*.test.ts`: the guard (each refusal names the variable, never its value); the redactor; `fly.ts` against a recording fake `flyctl` (the argument lists, the token and nothing else in its environment, secrets only on standard input); each script against the fake and a fake database, with its refusals; `scram.ts` against known vectors.
- `tests/src/db/ops.test.ts` (Postgres, as `ci` makes it): `bootstrap.sql` with a verifier from `scram.ts`, then `monbro_app` logs in with the password; the membership check; `seed` and `dev-clock` (made, moved forward, refused backward); the probe's database layer, passing on a clean database and failing on a grant to `anon`.
- Planted mutations of each guard, run once by hand, listed in the PR.

## 4. What the founder does, and when

Nothing until PR 2 (`api/st0-ops`) merges, except, if convenient, steps 1 to 6, which only add GitHub secrets. All go in GitHub → the repository → Settings → Environments → `dev` → Add environment secret, named exactly:

1. `DEV_DATABASE_ADMIN_URL`: Supabase → `monbro-dev` → Connect → Connection string → Method "Session pooler" → copy the URI, and put the database password in place of `[YOUR-PASSWORD]`. If the password has anything but letters and digits, reset it first (Project Settings → Database → Reset database password, Generate).
2. `DEV_DATABASE_APP_PASSWORD`: a new password from the iPhone's password generator (letters, digits and hyphens), used nowhere else. `ops bootstrap` gives it to `monbro_app` and builds the API's URL from it.
3. `SUPABASE_PROJECT_REF`: the 20 letters after `/project/` in the dashboard's address.
4. `SUPABASE_ACCESS_TOKEN`: Supabase → your account → Access tokens → Generate new token, name "Mon Bro ops dev", scoped to `monbro-dev` only, with the one permission "Data API config: Read only", and an expiry of a year.
5. `SUPABASE_PUBLISHABLE_KEY`: Project Settings → API Keys → the publishable key (public by design; kept as a secret only so the workflow reads it like the rest).
6. `DEV_TEST_CODES`: the `dev` test numbers and their fixed codes, as `+22670000001:123456,+22670000002:654321`. No SMS is ever sent on `dev`, so made-up numbers work and keep real ones out; the first is the one `ops staff` makes admin for Gate 0's Studio sign-in.
7. After PR 2 merges, Fly: Fly's dashboard → your organization's menu → Tokens → create an organization token, name "Mon Bro dev setup", the shortest expiry offered → `FLY_API_TOKEN_ORG`. Then I run `ops fly-apps`.
8. Then, for each of `monbro-api-dev`, `monbro-site-dev` and `monbro-studio-dev`: the app → Tokens → create a deploy token → `FLY_API_TOKEN_API`, `FLY_API_TOKEN_SITE`, `FLY_API_TOKEN_STUDIO`. Then delete the organization token in Fly and `FLY_API_TOKEN_ORG` in GitHub.

Then, each run by me through REST (or from the Actions tab, if REST is refused), in order: `bootstrap`, `migrate`, `dev-clock`, `seed`, `keys`, `test-codes`, `staff --command grant --number 1 --role admin`, `supabase-probe`. The dev clock comes before the seeds: it isn't made on a database that holds rows. The Fly secrets are staged for slice 8c's first deploy; the founder types none of them.

Departures from `docs/plans/stage-0.md` section 5, items 4 and 5, which said the names were proposals: `DEV_DATABASE_APP_PASSWORD` replaces a typed `DEV_DATABASE_URL` (the URL is built, so nothing has to be escaped by hand); `SUPABASE_PUBLISHABLE_KEY` and the temporary `FLY_API_TOKEN_ORG` are new; `SUPABASE_SERVICE_KEY` waits for Storage; the Fly secrets are staged by `ops`, not typed.

## 5. Built (PR 1), and what was checked

- `services/api/src/db/`: `tls.ts` and the root beside it, `connection.ts` opened to the pooler; `tls.test.ts`, `connection.test.ts` and `tls-handshake.test.ts`; `services/api/src/index.ts` exports what `tools/ops` uses (the pooler's rules, the pinned root, `readKey`, `readTestCodes`, `errorKind`, the migration runner's `describe`). The image's stray-file check admits the root by its path (`scripts/image.ts`, `image.test.ts`).
- `tools/ops/src/`: `environment.ts`, `fly.ts`, `output.ts`, `spawn.ts`, `scram.ts`, `bootstrap.ts`, `dev-clock.ts`, `seed.ts`, `supabase-probe.ts`, `run.ts` (the nine scripts), `main.ts`, `index.ts`, and the test doubles in `fakes.ts`; seven test files, 122 tests. `tests/src/db/ops.test.ts`: 19 tests against Postgres. `tools/ops` joins `pnpm-workspace.yaml`, and `tests` depends on it.
- Planted mutations, each run once by hand against its tests and each caught: `fly.ts` making any app, staging any value, giving `flyctl` the whole environment; the guard taking any region or any user; the redactor printing numbers whole; a failure printing a driver's message; `bootstrap` sending the password instead of its verifier, or staging before the login check; `staff` taking the number from its argument; the probe without its key control, counting a table's rows as closed, or not reading `authenticator`'s settings; the dev clock made over rows, or moved back; a seed's failure quoting the driver. And in `tls-handshake.test.ts`, a planted `rejectUnauthorized: false` (two tests fail).
- Not verified until `ops` runs on `main` (PR 2): `flyctl` itself (no session runs it, `docs/LIMITATIONS.md`), Supabase's pooler with the pinned root and SCRAM only, the Management API's and the public doors' real answers.

## Not in this slice

The deploys, `fly.toml` and the web apps' images (8c); the worker (its first job); Storage and the service key (uploads); `prod`.
