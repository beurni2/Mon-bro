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
    id: "getWorkHealth",
    method: "get",
    path: "/v1/health/work",
    summary: "Check that Mon Bro's own work goes on",
    description:
      "Answers 200 while everything Mon Bro does by itself goes on, and 503 with no body when some of it has been late for half an hour (`getStudioServiceHealth` says what, to administrators), or when the database doesn't answer. For whoever watches from outside; the API itself still answers. Public, and carries nothing but the server's clock.",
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
      "Sends a six-digit code to the number through the SMS adapter (ADR-008), stored only as a hash and bound to the installation that asked (a code asked for without one never verifies). The answer is the same whether or not the number has an account or is Studio staff (T21; ux §04). A new code replaces the number's last one; codes, resends and wrong tries are limited per number, across codes, and per installation, and the resend timer is the server's (spec §32): past a limit, RATE_LIMITED. In `dev`, only listed test numbers receive a code.",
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
      "The code is checked first, against the installation that asked for it, before the number's account or Studio role is looked up. A wrong code, or one sent from another installation, answers CODE_INVALID with the tries left for the number, and counts as a try; a code that's expired, replaced or already used answers CODE_EXPIRED. When the number's tries run out, its code stops working (CODE_EXPIRED) and it can't ask for a new one until its limit's window has passed (RATE_LIMITED at `POST /v1/auth/code`). These answers, and RATE_LIMITED, are the same for every number, staff or not, with an account or without (T21; spec §32). After a right code: with `client: app`, a session, and the account on first sign-in; with `client: studio`, the second factor's step for Studio staff, never a session, its token bound to this installation (T21). For a number that isn't Studio staff, a right code verified with `client: studio` is spent and answers FORBIDDEN, with no account and no session, the same whether or not the number has a marketplace account (spec §32).",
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
      "For Studio staff without a second factor yet (ADR-008; T21), only within the enrolment window that the `ops` staff-grant script opens when it grants the Studio role: outside it, or for an account that already has a second factor, STATE_CONFLICT. A reset goes through that script, never through SMS alone. Answers the secret as an `otpauth://` link, shown once; each call answers a new secret, and an earlier one not yet verified stops working. The enrolment finishes when its first code is verified, and Studio's staff list shows it (`second_factor_enrolled`). An expired or spent token, or one sent from another installation than the one that verified the code, or without one, answers UNAUTHENTICATED; only then is the Studio role checked again: revoked since the code, FORBIDDEN.",
    public: true,
    body: s.SecondFactorEnrollmentRequest,
    ok: { status: 200, json: s.SecondFactorEnrollment },
    errors: ["UNAUTHENTICATED", "FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "verifySecondFactor",
    method: "post",
    path: "/v1/auth/second-factor/verify",
    summary: "Verify the second factor and sign in to Studio",
    description:
      "Answers a Studio session, which lasts 12 hours from this step. A wrong code, or one already used in its time step, answers TOTP_INVALID with the tries the account has left; failures are counted per account across sign-ins, and past the limit the account is locked until the `ops` staff-grant script unlocks it (RATE_LIMITED). An expired or spent token, or one sent from another installation than the one that verified the code, answers UNAUTHENTICATED; only then is the Studio role checked again: revoked since the code, FORBIDDEN (T21).",
    public: true,
    body: s.SecondFactorVerification,
    ok: { status: 200, json: s.SignedIn },
    errors: ["UNAUTHENTICATED", "FORBIDDEN", "TOTP_INVALID"],
  },
  {
    id: "refreshSession",
    method: "post",
    path: "/v1/auth/refresh",
    summary: "Refresh a session",
    description:
      "Swaps a refresh token for a new session, bound to the same installation. The old refresh token stops working. An installation that never had the answer, as on a weak connection, may ask again with it: within 30 seconds it gets the same tokens; later, others, as long as nobody has used those, which then stop working. Any other reuse, or a use from another installation, revokes the whole session and answers UNAUTHENTICATED (ADR-008, ADR-080). A Studio session can't be refreshed past its 12 hours.",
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
