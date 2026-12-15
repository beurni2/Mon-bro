# Stage 2, slice 5k: the pickup key (`api/st2-pickup-key`)

The api lane's slice 5k (`docs/plans/stage-2-api.md` sections 2 and 8, risks R2 and R9). Sources: spec §14 (the pickup code: "a keyed digest for verification and a separately encrypted copy"), §32 (secrets kept securely); T13, T57; `docs/plans/stage-0-ops.md` (the `ops` scripts, `keys`); `docs/TECH-DESIGN.md` section 11.

## 1. Why first

Slice 5 keeps each pickup code as a keyed digest and an encrypted copy (T13), under a server key of its own, `PICKUP_KEY`, apart from the sign-in's `SESSION_KEY` and `TOTP_KEY`, so that a new sign-in key never voids a code (slice 5 derives two subkeys from it, one per use). The API will refuse to start without it, so it must be on `monbro-api-dev` before slice 5 merges (R9).

`ops keys` makes and stages every key each time it runs: running it again would replace `SESSION_KEY`, `TOTP_KEY` and Studio's cookie key, signing everyone out and leaving every Studio second factor unreadable (its secret is sealed under `TOTP_KEY`), and, once slice 5 is live, `PICKUP_KEY` too, voiding every code. So this slice first changes `keys` to stage only the keys an app lacks.

## 2. What changes

- **`tools/ops/src/fly.ts`:** an app's deploy token may also run `flyctl secrets list -a <that app> --json` (`allowed`), and `secretNames` reads the names from its answer, deployed or staged (flyctl 0.5.28's `internal/command/secrets/list.go`: a list of `name`, `digest`, and optionally `status`, `created_at`, `updated_at`; the digest is a hash, and flyctl never has a value to give). A failed call, or an answer that isn't a list of named entries, `null` included (flyctl writes an empty list as `[]`), stops the run, since a name missing from the list is a key to make.
- **`tools/ops/src/run.ts` `keys`:** both apps' lists first, the API's refused if it doesn't name `DATABASE_URL`, which `bootstrap` stages before any key (a list without it isn't the app's, and would have every key replaced); then a key is made (32 random bytes, base64url, checked as the API reads it) for each of `SESSION_KEY`, `TOTP_KEY` and `PICKUP_KEY` that `monbro-api-dev` lacks, and for `MONBRO_STUDIO_COOKIE_KEY` if `monbro-studio-dev` lacks it; every key made differs from every other; each app's are staged in one `secrets import --stage`. It says which keys it kept and which it staged, never a value. An app that lacks none gets no call. Nothing is made or staged unless both lists answered.
- **Rotation** stays out: no option replaces a key that's there. When one is needed, it is its own option, with its own PR. Rotating `PICKUP_KEY` would void every live code, so it would never be part of `keys`.
- **`services/api/scripts/image.ts`:** `SECRET_LIKE` names `PICKUP_KEY`, so an image whose settings name it fails its check (T57); so do the Dockerfile test's (`services/api/src/image.test.ts`) and the web images' (`tools/ops/src/web-image.ts`). `docs/plans/stage-0-ops.md`'s `keys` row says what it does since this slice. `tools/ci/ops_steps_test.py`'s comment on `keys` stays as it is until a CI-configuration PR (T58).
- No workflow change: the `keys` job's inputs and tokens are as they were (`tools/ci/ops_steps.py` `SCRIPTS["keys"]`). No API change: slice 5 reads the key.

## 3. Tests first (`tools/ops/src/fly.test.ts`, `tools/ops/src/run.test.ts`)

- The allowlist: `secrets list -a <app> --json` for that app's token alone, argument by argument; no other order, app or verb (`unset`).
- `secretNames`: names from deployed and staged entries; `[]` none; `null`, an object, an entry named `Name` or with an empty name, text that isn't JSON, and an empty answer refused; a failed call says why; the organization's token refused.
- `keys` on fresh apps: both lists, then every key staged with its app's token, the values only on standard input, the names in what it says, no value anywhere it prints.
- `keys` on `dev` as it is today (`SESSION_KEY`, `TOTP_KEY` and the cookie key there): `PICKUP_KEY` alone made and staged; run again, no key made and no import at all.
- A missing token, a failed or unreadable list, an API list without `DATABASE_URL`, a key the API wouldn't take, or two keys alike, within one app or across both: nothing staged on either app.
- One app's import failing: the API's failing, Studio's is never tried; Studio's failing after the API's staged, a second run keeps the API's and makes only Studio's.

## 4. The run on `dev`

Once merged, from `main`'s head after its `ci` passed, under a `dev` claim and with the founder's yes: the `ops` workflow with `script=keys`. Expected: "kept SESSION_KEY, TOTP_KEY on monbro-api-dev", "staged PICKUP_KEY on monbro-api-dev", and nothing staged on Studio. The key is applied at the API's next deploy; the API ignores it until slice 5 reads it. No one is signed out.

## 5. Order of commits

1. This plan, the journal recording PR #158's merge and runs, the change and its tests.
2. The fresh review's fixes, if any; the PR's number.
