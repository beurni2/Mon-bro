# Stage 0 · api lane · Studio sign-in in the contract

Branch `api/st0-signin-contract`, from `main` at `f21a3b6`; PR #9. A contract fix asked for by the web lane's slice 9 reviews, through the coordinator, on 2026-12-07. Slice 5 waits on Supabase `monbro-dev`, so this goes first.

## Sources

Spec §32 (Studio is for staff: "Case-scoped access … Staff MFA … least privilege"; "Limit OTP attempts and resends"); T13 (no secrets or personal data in logs); T21 (answers never say whether an account exists; Studio staff sign in with a second factor); ADR-008; ADR-031 (the contract as TypeBox data).

## What changes

| Where | Change | Why |
|---|---|---|
| `requestSignInCode` | `CodeRequest` requires `installation_id` and `client`; the code is bound to both. A `studio` code goes only to Studio staff: for any other number nothing is sent, with the same answer in the same time (the SMS goes out through the outbox). Limits: per number for every request, counted alike for every number; an `app` request also per installation and against an overall hourly cap on codes sent; a `studio` request never by address | The contract promised per-installation limits with no installation in the body. Studio's public sign-in page could otherwise text any number, every call reaching the API from Studio's one address, where an address limit would lock every operator out. Staff-only codes take Studio out of SMS abuse, and the overall cap bounds the app's |
| `verifySignInCode` | The code is checked first, against the installation and client that asked: a wrong code, or one from another installation or client, answers CODE_INVALID and counts as a try; expired, replaced, used or out of tries, CODE_EXPIRED; the same for every number. Only then: `app`, a session (and the account on first sign-in); `studio`, the second factor's step, never a session, its token bound to the installation. A right `studio` code for a number no longer staff is spent and answers FORBIDDEN, with no account and no session | The contract made an account and a session for anyone signing in to Studio. Checking the code before the number keeps staff numbers from being listed by wrong codes |
| `enrollSecondFactor`, `verifySecondFactor` | The token works only from the installation that verified the code (`SecondFactorEnrollmentRequest` gains `installation_id`); from another, UNAUTHENTICATED. Each enrolment call answers a new secret and voids an unverified earlier one; the admin sees the enrolment in Studio's staff list | A token leaked from a cookie or a log would otherwise be a full Studio sign-in during the enrolment window |
| `installationId`, `Client`, `SignInStep`, `CODE_INVALID`, `CODE_EXPIRED`, `FORBIDDEN` | Descriptions: the installation id is the client's own hint, never logged beside a phone number, kept with a code only while its limits last; each use says what it's bound to | One place says each rule |
| `verifySignInCode`'s fixtures | `second_factor_enrollment`: `enrollment_required: true` | Studio's enrolment step needs a fixture (`Prefer: example=second_factor_enrollment`) |

## For slice 6 (`api/st0-identity`)

- Tests: wrong, expired and rate-limited codes at `client: studio` answer the same status and body (apart from `request_id`) for a staff number, a buyer's number and a number with no account; a `studio` code request for a non-staff number sends nothing and writes no account; a right `studio` code from a revoked operator answers FORBIDDEN and writes no session; a code or a second factor's token from another installation fails.
- The staff-grant `ops` script grants a Studio role to a phone number, creating its account if it has none, since Studio's sign-in no longer creates one. It opens the enrolment window; slice 6 sets its length (short: hours, not days) and records it.
- The values of the limits and the overall cap, and whether the app's requests also need a per-address limit (mobile networks put many phones behind one address, so it would have to be generous).

## Not changed

- **S01's localities and zones by name.** `StudioOverview` gives counts. S01 ("Overview and geography") lists localities; that comes with Stage 1's Studio geography slice.
- **FORBIDDEN's French message** ("Ce compte n’a pas le droit de faire cette action.") is shared by every FORBIDDEN; Studio's sign-in uses its own copy.

## Tests first

- `contract.test.ts`: "take a code request only with the installation and the client it's bound to (T21)"; "take the second factor's token only with the installation that verified the code (T21)"; "are promised at sign-in: staff-only codes, the code checked first, FORBIDDEN with no account" (the contract's promises; the API's tests come in slice 6); the E.164 test sends both fields.
- `mock.test.ts` (Prism): the enrolment fixture on request; FORBIDDEN on `/v1/auth/verify` on request; a code request without the installation or the client, and an enrolment without the installation, answer 422 `INVALID_REQUEST`.
- `openapi:write`, then `openapi:check`.

## Effect on the web lane

- Studio's code request sends `installation_id` (its per-browser id) and `client: "studio"`; its verify and second-factor calls send the same id; its enrolment call adds it.
- A non-staff number gets no SMS at Studio; one whose role was revoked gets FORBIDDEN after the code. Studio needs no sign-out workaround, and treats a `signed_in` answer to a `studio` verify as a failure (the contract never sends one; Prism's default example for `/v1/auth/verify` is `signed_in`, so ask for `Prefer: example=second_factor`).

The coordinator relays it.
