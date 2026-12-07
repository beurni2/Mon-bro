# Stage 0 · api lane · Studio sign-in in the contract

Branch `api/st0-signin-contract`, from `main` at `f21a3b6`; PR #9. A contract fix asked for by the web lane's slice 9 reviews, through the coordinator, on 2026-12-07. Slice 5 waits on Supabase `monbro-dev`, so this goes first.

## Sources

Spec §32 (Studio is for staff: "Case-scoped access … Staff MFA … least privilege"; "Limit OTP attempts and resends"); T13 (no secrets or personal data in logs); T21 (answers never say whether an account exists; Studio staff sign in with a second factor); ADR-008; ADR-031 (the contract as TypeBox data).

## What changes

| Where | Change | Why |
|---|---|---|
| `verifySignInCode` | The code is checked first, against the installation that asked for it, before anything about the number is looked up: a wrong code, or one from another installation, answers CODE_INVALID and counts as a try; expired, replaced, used or out of tries, CODE_EXPIRED; the same for every number. Then: `client: app`, a session (and the account on first sign-in); `client: studio`, the second factor's step for staff, never a session, its token bound to the installation; for anyone else, a right code verified with `client: studio` is spent and answers FORBIDDEN, with no account and no session. When the number's tries run out, its code stops working (CODE_EXPIRED) and a new one waits for the limit's window (RATE_LIMITED); these answers are the same for every number too | The contract made an account and a session for anyone signing in to Studio, which Studio had to sign out, and a failed sign-out left the session live (spec §32's least privilege). Checking the code before the number keeps wrong codes from listing staff numbers |
| `requestSignInCode` | `CodeRequest` takes `installation_id` (optional until Studio sends it: "Landing beside Studio's shell"), and the code is bound to it. Every number gets its code, with the same answer, as before. Limits per number and per installation, as before | The contract promised per-installation limits with no installation in the body |
| `enrollSecondFactor`, `verifySecondFactor` | The token, a secret never logged, works only from the installation that verified the code (`SecondFactorEnrollmentRequest` gains `installation_id`, optional until Studio sends it): from another, UNAUTHENTICATED. Only after that is the Studio role checked again at each step: revoked since, FORBIDDEN. The enrolment's secret never outlasts the token. Each enrolment call answers a new secret and voids an unverified earlier one. The `ops` staff-grant script opens the enrolment window, resets and unlocks | A token that leaked through a log would otherwise be a full Studio sign-in during the enrolment window (binding doesn't help against someone who has the whole browser's cookies). In the pilot the founder is the only admin, so "another admin" can't be the path |
| `installationId`, `Client`, `SignInStep`, `CodeChallenge`, `CODE_INVALID`, `CODE_EXPIRED`, `FORBIDDEN` | Descriptions: the installation id is the client's own hint (the limits per number apply whatever it says), never logged beside a phone number or a token, kept with a code only while its limits last; each use says what it's bound to | One place says each rule |
| `verifySignInCode`'s fixtures | `second_factor_enrollment`: `enrollment_required: true` | Studio's enrolment step needs a fixture (`Prefer: example=second_factor_enrollment`) |

Tried and dropped, after the second review: sending a `studio` code only to staff. `client` is a field anyone can send, so a `studio` code request would have needed decoy challenges, equal timing through an outbox that can't hold a code stored only as a hash, and its own limits, or it would become a way to lock numbers out. Studio adds no new way to send SMS: `POST /v1/auth/code` is public anyway.

## Landing beside Studio's shell

The web lane's PR #8 merged first, and its smoke tests (`apps/studio/e2e/signin.spec.ts`, run by `ci`'s `web-smoke` step against this mock) send no `installation_id` on the code request or the enrolment. Requiring it here would turn `main` red, and Studio can't send it before the contract has it, since the mock refuses unknown fields. So both fields are optional in the contract until the web lane's next PR sends them, and the api lane makes them required in the contract no later than slice 6's routes, which register these same schemas (ADR-031): the contract and the API never disagree. Meanwhile the contract already says that a code asked for without an installation never verifies, and that a token sent without one never works. The fixtures' times also stay where Studio's tests read them: the second factor's tokens and the enrolment's secret all expire at 08:50, so the secret never outlasts its token.

## For slice 6 (`api/st0-identity`)

- Tests: wrong, expired and rate-limited codes at `client: studio` answer the same status and body (apart from `request_id`) for a staff number, a buyer's number and a number with no account; a right code verified with `client: studio` for a non-staff number answers FORBIDDEN and writes no account and no session; a code, or a second factor's token, from another installation fails, and so does one sent with no installation; a code request or an enrolment without `installation_id` answers 422 `INVALID_REQUEST`, and a code or token bound to no installation never verifies (no installation never matches any installation); a role revoked between the code and the second factor answers FORBIDDEN, and a token from another installation answers UNAUTHENTICATED before the role is looked at.
- The staff-grant `ops` script grants a Studio role to a phone number, creating its account if it has none, since Studio's sign-in creates none. It opens the enrolment window (slice 6 sets its length: hours, not days), resets a second factor and unlocks an account.
- How the per-number limits recover (a time window, and the `ops` script clearing them), and how a staff member still signs in while someone else is using up their number's tries or codes, with a test: today anyone can ask for codes for the founder's number and spend its tries.
- The limits' values, and a guard on SMS costs. An overall cap that refuses everyone would let one attacker stop every sign-in, and mobile networks put many phones behind one address, so slice 6 weighs an alert, a generous per-address limit for direct callers, or both, and records the choice. Any address limit must not put all of Studio in one bucket: Studio's server makes every Studio call, so it would be recognised (over Fly's private network, or by a credential of its own) and left to Studio's own limits.

## Not changed

- **S01's localities and zones by name.** `StudioOverview` gives counts. S01 ("Overview and geography") lists localities; that comes with Stage 1's Studio geography slice.
- **FORBIDDEN's French message** ("Ce compte n’a pas le droit de faire cette action.") is shared by every FORBIDDEN; Studio's sign-in uses its own copy.

## Tests first

- `contract.test.ts`: "take a code request with the installation it's bound to, optional until Studio sends it (T21)"; "take the second factor's token with the installation that verified the code, optional until Studio sends it (T21)" (both also check that the field's description says when it becomes required); "show an enrolment secret that never outlasts the second factor's token"; "are promised at sign-in: the code checked first, FORBIDDEN with no account, the role checked again" (the contract's promises; the API's tests come in slice 6); the E.164 test sends an installation id.
- `mock.test.ts` (Prism): the enrolment fixture on request; FORBIDDEN on `/v1/auth/verify` on request; a code request, and an enrolment, whose installation id isn't one answer 422 `INVALID_REQUEST` (one without it is taken until the field is required).
- `openapi:write`, then `openapi:check`.

## Effect on the web lane

- Studio sends its per-browser installation id on the code request, the verify and both second-factor calls (the code request and the enrolment call add it; the api lane makes both required once they do, and no later than slice 6's routes).
- A right code for a non-staff number answers FORBIDDEN, with no session to sign out. Studio treats a `signed_in` answer to a `studio` verify as a failure (the contract never sends one; Prism's default example for `/v1/auth/verify` is `signed_in`, so ask for `Prefer: example=second_factor`).
- Studio's server sees its callers' addresses and the API doesn't. The contract keeps no limit per address. If slice 6 adds one for direct callers and leaves Studio's server out of it, Studio must limit its sign-in calls per caller's address and per number before calling the API, or its public sign-in page becomes the unlimited way to text any number; otherwise Studio passes on the caller's address with a credential of its own and the API applies the same limit. Slice 6 says which, with the web lane.

The coordinator relays it.
