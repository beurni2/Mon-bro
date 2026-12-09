# Stage 1, api lane, slice 5s: Storage's script and the probe's Storage checks (`api/st1-storage`)

Written on 9 December 2026 by the api thread, after the founder approved ADR-038 (PR #56, merged as `7d08964`). The first of slice 5's three PRs (`docs/plans/stage-1-api.md` sections 2 and 6): this one, `tools/ops` and the API's bucket settings; 5b, their jobs, under a freeze; then 5, the routes and the worker. No CI configuration here (guard 1, T58).

## 1. What it builds

- **The two buckets' settings, in one place:** `services/api/src/storage/buckets.ts`, exported by `@monbro/api`, so the API (slice 5) and `ops` read the same:
    - `monbro-private`: not public; at most 10 000 000 bytes; JPEG, PNG and PDF. The contract's `UploadCreate.byte_size` maximum and `UploadContentType`'s values, which a test holds it to. Pending uploads, checked copies, verification documents, and photos until their merchant is approved (ADR-010; `docs/plans/stage-1-api.md` section 6);
    - `monbro-public`: public, for the worker's derivatives only; at most 2 000 000 bytes; JPEG. Slice 5's worker may change its size or type, and `ops storage` then puts the new settings in place.
- **`ops storage`** (`tools/ops/src/storage.ts`, `run.ts`), run by hand from `main`'s head once slice 5b gives it a job:
    1. It reads `SUPABASE_PROJECT_REF`, `SUPABASE_SECRET_KEY` (refused unless it is a secret key, `sb_secret_…`; never quoted) and `FLY_API_TOKEN_API`, and holds the key from every line.
    2. It lists the buckets through Storage's API with the key. Its first run on `dev` is ADR-038's check that Storage takes a secret key as `supabase-js` sends it (`apikey`, and `Authorization: Bearer` with the same key); a refusal stops it, with the status.
    3. It makes a missing bucket, or puts a bucket's settings back (public, size, types), then lists again: both as wanted, and no other bucket, or it stops.
    4. Only then it stages `SUPABASE_SECRET_KEY` on `monbro-api-dev` (`stageSecrets`), which reaches the Machines at the next deploy (`ops deploy --app api`).
- **The probe's Storage checks** (`tools/ops/src/supabase-probe.ts` `storageChecks`), exported and tested here, run by `ops supabase-probe` from slice 5, once 5b gives the probe's jobs the key and `ops storage` has made the buckets. Wiring them now would turn `deploy-dev` red at 5b's merge, before anyone could run `ops storage`. In order, each a named check:
    1. the control: the secret key lists the buckets;
    2. no bucket is public but `monbro-public`;
    3. both buckets as `ops storage` makes them, and no other;
    4. a test object (a 1-by-1 PNG under `probe/`, `Cache-Control: no-store`) put in `monbro-private` with the secret key, and read back with it (the controls);
    5. the publishable key can't read it, nor list `monbro-private`; nobody reads it at the public address (`/object/public/…`);
    6. a signed read URL, made with the key for 10 seconds, reads it; 10 seconds after its expiry it no longer does (ADR-010's check against Supabase's CDN);
    7. the test object removed, and gone; tried even when a check before failed.

    No line carries a key, a signed URL or an object's path: statuses and counts only (T57).
- **Supabase Auth's sign-ups** (`signUpCheck`): Mon Bro signs nobody in through Supabase Auth, so its public settings must say sign-ups are off (`disable_signup`), or anyone with the publishable key could make an `authenticated` user. It stands in for the probe user that `docs/plans/stage-0-ops.md` promised (made through Auth's admin API): the database layer already shows `authenticated` holds no grant and no policy, and with sign-ups off no outsider gets that role. It is wired with the Storage checks in slice 5, after the founder turns sign-ups off (a step in that PR).
- `tools/ops/src/output.ts`: `SUPABASE_SECRET_KEY` among the secret variables.

## 2. Tests first

- `services/api/src/storage/buckets.test.ts`: `monbro-private`'s size and types equal the contract's; `monbro-public` is the only public bucket; the ids are Storage's form.
- `tools/ops/src/storage.test.ts`, on a recording `fetch`:
    - the key's form;
    - listing refused (401, 403, a 5xx, no answer): an error with the status, nothing made;
    - nothing there: both made with their settings, sent with the key in `apikey` and `Authorization`;
    - one public that shouldn't be, or a wrong size or type list: its settings put back, and said;
    - both as wanted: nothing sent but the two lists;
    - another bucket there, or a second list that still differs: an error, naming counts, never a name the founder didn't choose.
- `tools/ops/src/run.test.ts` `storage`: the variables; the key held; nothing staged when the buckets fail; staged on `monbro-api-dev` when they pass; no secret in any line (`expectNoSecret`).
- `tools/ops/src/supabase-probe.test.ts` `storageChecks` and `signUpCheck`: a project as it should be passes every check; each fault fails its own check (a second public bucket, a wrong setting, the publishable key reading the object or listing it, the public address serving it, a signed URL still working after its expiry, the removal refused); the removal is tried after a failure; no line carries a key, a signed URL or the object's path.

## 3. Not in this slice

- The jobs (`ops.yml`'s `storage`, the probe's key in `ops.yml` and `deploy-dev.yml`, `tools/ci/ops_steps.py`): slice 5b, under a freeze.
- Wiring `storageChecks` and `signUpCheck` into `ops supabase-probe`: slice 5, with the routes.
- The founder's sign-ups switch: asked in slice 5's PR.
