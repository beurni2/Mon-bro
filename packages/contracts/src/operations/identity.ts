// Stage 0's operations: health, signing in, and the buyer's own profile (spec §2, §28, §32;
// ADR-008; T19, T21).
import type { Operation } from "../operation.ts";
import * as s from "../schemas/identity.ts";

export const IDENTITY_OPERATIONS: Operation[] = [
  {
    id: "getHealth",
    method: "get",
    path: "/v1/health",
    summary: "Check the API and its database",
    description:
      "Answers 200 when the API and its database answer, and 503 with no body when the database doesn't. Public, and carries nothing but the server's clock.",
    public: true,
    unavailable: true,
    ok: { status: 200, json: s.Health },
  },
  {
    id: "requestSignInCode",
    method: "post",
    path: "/v1/auth/code",
    summary: "Send a sign-in code by SMS",
    description:
      "Sends a six-digit code through the SMS adapter (ADR-008), stored only as a hash and bound to the installation and the client that asked. With `client: studio`, the code goes only to a number that is Studio staff: for any other number nothing is sent. The answer, and the time it takes, are the same whether or not the number has an account or is staff: the SMS goes out through the outbox (T21; ux §04). A new code replaces the number's last one, and the resend timer is the server's. Codes, resends and wrong tries are limited per number, across codes, counted alike for every number (spec §32). An `app` request is also limited per installation, and counts against an overall hourly cap on the codes sent, which bounds SMS costs. A `studio` request texts only staff, so it's limited per number only, and never by Studio's server's address, which every Studio call shares. Past a limit, RATE_LIMITED. In `dev`, only listed test numbers receive a code.",
    public: true,
    body: s.CodeRequest,
    ok: { status: 202, json: s.CodeChallenge },
  },
  {
    id: "verifySignInCode",
    method: "post",
    path: "/v1/auth/verify",
    summary: "Verify the code: sign in, or go on to the second factor",
    description:
      "The code is checked first, against the installation and the client that asked for it. A wrong code, or one sent from another installation or client, answers CODE_INVALID with the tries left for the number, and counts as a try; a code that's expired, replaced, already used or out of tries answers CODE_EXPIRED. These answers are the same for every number, staff or not, with an account or without (T21; spec §32). Only after a right code is the number looked up. With `client: app`: a session, and the account on first sign-in. With `client: studio`: the second factor's step for Studio staff, never a session, its token bound to this installation (T21). A `studio` code goes only to staff, but if the number's Studio role was revoked since, the right code is spent and answers FORBIDDEN, with no account and no session, the same whether or not the number has a marketplace account (spec §32).",
    public: true,
    body: s.CodeVerification,
    ok: { status: 200, json: s.SignInStep },
    errors: ["FORBIDDEN", "CODE_INVALID", "CODE_EXPIRED"],
  },
  {
    id: "enrollSecondFactor",
    method: "post",
    path: "/v1/auth/second-factor/enrollment",
    summary: "Start enrolling the TOTP second factor",
    description:
      "For Studio staff without a second factor yet (ADR-008; T21), only within the enrolment window an admin opens when granting the Studio role: outside it, or for an account that already has a second factor, STATE_CONFLICT, and a reset goes through another admin, never through SMS alone. Answers the secret as an `otpauth://` link, shown once; each call answers a new secret, and an earlier one not yet verified stops working. The enrolment finishes when its first code is verified, and Studio's staff list shows it to the admin (`second_factor_enrolled`). An expired or spent token, or one sent from another installation than the one that verified the code, answers UNAUTHENTICATED.",
    public: true,
    body: s.SecondFactorEnrollmentRequest,
    ok: { status: 200, json: s.SecondFactorEnrollment },
    errors: ["UNAUTHENTICATED", "STATE_CONFLICT"],
  },
  {
    id: "verifySecondFactor",
    method: "post",
    path: "/v1/auth/second-factor/verify",
    summary: "Verify the second factor and sign in to Studio",
    description:
      "Answers a Studio session, which lasts 12 hours from this step. A wrong code, or one already used in its time step, answers TOTP_INVALID with the tries the account has left; failures are counted per account across sign-ins, and past the limit the account is locked until an admin unlocks it (RATE_LIMITED). An expired or spent token, or one sent from another installation than the one that verified the code, answers UNAUTHENTICATED (T21).",
    public: true,
    body: s.SecondFactorVerification,
    ok: { status: 200, json: s.SignedIn },
    errors: ["UNAUTHENTICATED", "TOTP_INVALID"],
  },
  {
    id: "refreshSession",
    method: "post",
    path: "/v1/auth/refresh",
    summary: "Refresh a session",
    description:
      "Swaps a refresh token for a new session, bound to the same installation. The old refresh token stops working: a retry with it from the same installation within 30 seconds, as on a weak connection, gets the same new session again; any other reuse, or a use from another installation, revokes the whole session and answers UNAUTHENTICATED (ADR-008). A Studio session can't be refreshed past its 12 hours.",
    public: true,
    body: s.RefreshRequest,
    ok: { status: 200, json: s.Session },
    errors: ["UNAUTHENTICATED"],
  },
  {
    id: "signOut",
    method: "post",
    path: "/v1/auth/sign-out",
    summary: "Sign out",
    description:
      "Revokes the caller's session, its access and refresh tokens together. The app then clears its per-account caches.",
    ok: { status: 204 },
  },
  {
    id: "getMe",
    method: "get",
    path: "/v1/me",
    summary: "Read my profile",
    description:
      "The signed-in person's own profile, with Mes zones (B03, B29). Phone numbers show only their last two digits (T13).",
    ok: { status: 200, json: s.Me },
  },
  {
    id: "updateMe",
    method: "patch",
    path: "/v1/me",
    summary: "Change my name or interests",
    description:
      "Changes the name or the optional interests (B03, B29). The city and Mes zones change at `PUT /v1/me/zones`.",
    versioned: true,
    body: s.MeChange,
    ok: { status: 200, json: s.Me },
  },
  {
    id: "replaceMyZones",
    method: "put",
    path: "/v1/me/zones",
    summary: "Set my city and Mes zones",
    description:
      "Replaces the city and Mes zones together (spec §28). They apply to future browsing and new requests only: existing requests, plan memberships and reservations keep their snapshots (spec §2; T17). An inactive locality answers LOCALITY_NOT_ACTIVE; a zone that isn't active or isn't in it, ZONE_NOT_ACTIVE.",
    versioned: true,
    body: s.MyZonesChange,
    ok: { status: 200, json: s.Me },
    errors: ["LOCALITY_NOT_ACTIVE", "ZONE_NOT_ACTIVE"],
  },
];
