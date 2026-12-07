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
      "Sends a six-digit code to the number through the SMS adapter (ADR-008), stored only as a hash. The answer is the same whether or not the number has an account; attempts and resends are limited, and the resend timer is the server's (spec §32; T21; ux §04). In `dev`, only listed test numbers receive a code.",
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
      "Creates the account on first sign-in. A right code answers a session, or, for Studio staff signing in to Studio, the second factor's step (T21). A wrong code answers CODE_INVALID with the tries left; an expired or spent challenge answers CODE_EXPIRED (spec §32).",
    public: true,
    body: s.CodeVerification,
    ok: { status: 200, json: s.SignInStep },
    errors: ["CODE_INVALID", "CODE_EXPIRED"],
  },
  {
    id: "enrollSecondFactor",
    method: "post",
    path: "/v1/auth/second-factor/enrollment",
    summary: "Start enrolling the TOTP second factor",
    description:
      "For Studio staff without a second factor yet (ADR-008; T21). Answers the secret as an `otpauth://` link, shown once; the enrolment finishes when its first code is verified. An expired or spent token answers UNAUTHENTICATED; an account that already has a second factor answers STATE_CONFLICT.",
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
      "Answers a Studio session. A wrong code answers TOTP_INVALID with the tries left; an expired or spent token answers UNAUTHENTICATED (T21).",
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
      "Swaps a refresh token for a new session. The old refresh token stops working; reusing it, or using it from another installation, revokes the whole session and answers UNAUTHENTICATED (ADR-008).",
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
