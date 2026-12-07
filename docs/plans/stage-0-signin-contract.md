# Stage 0 · api lane · Studio sign-in in the contract

Branch `api/st0-signin-contract`, from `main` at `f21a3b6`. A contract fix asked for by the web lane's slice 9 reviews, through the coordinator, on 2026-12-07. Slice 5 waits on Supabase `monbro-dev`, so this goes first.

## Sources

Spec §32 (Studio is for staff: "Case-scoped access … Staff MFA … least privilege"); T21 (answers never say whether an account exists; Studio staff sign in with a second factor); ADR-008; ADR-031 (the contract as TypeBox data).

## What changes

| Where | Change | Why |
|---|---|---|
| `verifySignInCode` (`operations/identity.ts`) | With `client: studio`, a right code for a number that isn't Studio staff spends the code, creates no account and no session, and answers FORBIDDEN, the same whether or not the number has a marketplace account. With `client: app`, unchanged. FORBIDDEN joins its errors | The contract said "Creates the account on first sign-in" for every client, so a Studio sign-in by anyone made a marketplace account and a session that Studio then had to sign out; if that call failed, the session stayed live. Least privilege (spec §32) says Studio gives nothing to a number without a Studio role. Only the number's owner, who just typed its code, learns that it isn't staff; nothing says whether it has an account (T21) |
| `FORBIDDEN` (`errors.ts`) | Its description names the Studio sign-in | One place lists when each code answers |
| `CodeRequest` (`schemas/identity.ts`) | Requires `installation_id` | `requestSignInCode` promises limits "per number and per installation", but its body carried no installation, so requests could only be limited per number. Studio sends a per-browser id, the same it sends at verify; the app sends its installation's |
| `installationId` | Says the app makes it once when installed, and Studio once per browser, in its cookie | Studio has no installation |
| `verifySignInCode`'s fixtures | `second_factor_enrollment`: `enrollment_required: true` | Studio's enrolment step needs a fixture (`Prefer: example=second_factor_enrollment`) |

Not changed, decided for later:
- **A per-IP limit.** The contract's limits are per number and per installation. Studio's server makes every API call, so the API sees one address for all of Studio. Slice 6 decides whether the API also needs a per-address guard against SMS abuse, and if so how Studio passes on its caller's address (an address is personal data: spec §32 keeps it out of telemetry).
- **S01's localities and zones by name.** `StudioOverview` gives counts. S01 ("Overview and geography") lists localities; that comes with Stage 1's Studio geography slice.

## Tests first

- `contract.test.ts`: "take a code request only with the installation's id, so it can be limited per installation (T21)"; "keep a number that isn't Studio staff out at sign-in, with no account and no session (spec §32)"; the E.164 test sends an installation id.
- `mock.test.ts` (Prism): the enrolment fixture on request; FORBIDDEN on `/v1/auth/verify` on request; a code request without an installation id answers 422 `INVALID_REQUEST`; the other code requests send one.
- `openapi:write`, then `openapi:check`.

The API enforces the Studio rule in slice 6 (`api/st0-identity`), whose tests sign in to Studio as a buyer, as a new number and as staff, and check no account row and no session row are written for the first two.

## Effect on the web lane

Studio's `requestSignInCode` call must send `installation_id`; its verify step handles FORBIDDEN with its own S01 copy and no longer needs to sign out a non-staff session. The coordinator relays it.
