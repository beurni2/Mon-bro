// Signing in and the buyer's own profile (spec §2, §32; ux §04; B02, B03, B29; ADR-008; T19, T21).
// The API is its own identity provider: a code by SMS, then a short-lived access token and a
// refresh token bound to the installation (the app's, or a Studio browser's); Studio staff add a
// TOTP second factor.
import Type from "typebox";

import {
  displayText,
  id,
  input,
  instant,
  LocalityRef,
  MOST_ZONES,
  phoneNumber,
  phoneSuffix,
  serverTime,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";

const installationId = (use: string) =>
  Type.String({
    format: "uuid",
    description: `The installation's own id, made once: by the app when it's installed, by Studio for each browser, kept in its cookie. The client chooses it, so it's a hint: the limits per number apply whatever it says. Never logged or sent to analytics beside a phone number or a token (T13); kept with a code only while the code's limits last. ${use}`,
  });

const sixDigits = (description: string) => Type.String({ pattern: "^[0-9]{6}$", description });

export const Client = named(
  "Client",
  "Where the person is signing in: the app (buyer and Espace Pro) or Founder Studio. A right code verified with `client: studio` goes on to the second factor for Studio staff, never straight to a session, and answers FORBIDDEN for anyone else; only a Studio session reaches `/v1/studio/` (T21).",
  Type.Enum(["app", "studio"]),
);

export const CodeRequest = named(
  "CodeRequest",
  "Ask for a sign-in code by SMS.",
  input({
    phone: phoneNumber(),
    installation_id: installationId("The code is bound to it: verify from the same installation."),
  }),
);

export const CodeChallenge = named(
  "CodeChallenge",
  "A code is on its way. The answer is the same whether or not the number has an account or is Studio staff (T21).",
  Type.Object({
    challenge_id: id("The challenge to verify the code against."),
    phone_suffix: phoneSuffix(
      "The last two digits of the number the code went to, for the masked destination (ux §04).",
    ),
    expires_at: instant("When the code stops working."),
    resend_available_at: instant("When a new code can be asked for: the resend timer is the server's (T21)."),
    server_time: serverTime(),
  }),
);

export const CodeVerification = named(
  "CodeVerification",
  "Verify the code.",
  input({
    challenge_id: id("From the code's answer."),
    code: sixDigits("The six digits the SMS gave."),
    installation_id: installationId(
      "The installation that asked for the code. The session, or the second factor's token, is bound to it.",
    ),
    client: Client,
  }),
);

export const Session = named(
  "Session",
  "A session: a short-lived access token, sent as `Authorization: Bearer`, and a refresh token that's replaced at each refresh (ADR-008). Both are secrets, never logged (T13): the app keeps them in the device's secure storage; Studio's web server keeps them in an HttpOnly cookie, never in the page's JavaScript. A Studio session ends 12 hours after its second factor, refresh or not; then the second factor is asked again.",
  Type.Object({
    access_token: Type.String({ minLength: 1, description: "The bearer token." }),
    access_expires_at: instant("When the access token stops working: refresh before."),
    refresh_token: Type.String({
      minLength: 1,
      description: "Used once, at `POST /v1/auth/refresh`, which answers a new one.",
    }),
    refresh_expires_at: instant("When the refresh token stops working: then sign in again."),
    server_time: serverTime(),
  }),
);

export const SignedIn = named(
  "SignedIn",
  "Signed in.",
  Type.Object({ step: Type.Literal("signed_in"), session: Session }),
);

export const SecondFactorNeeded = named(
  "SecondFactorNeeded",
  "The code was right, and this Studio sign-in needs the second factor: enrol first when `enrollment_required` (T21).",
  Type.Object({
    step: Type.Literal("second_factor"),
    second_factor_token: Type.String({
      minLength: 1,
      description:
        "Proves the code was right, for the second factor's calls only, from the installation that verified it. A secret, never logged (T13): Studio's web server keeps it in an HttpOnly cookie, never in the page's JavaScript.",
    }),
    enrollment_required: Type.Boolean({
      description: "True until the account has a second factor: enrol at `POST /v1/auth/second-factor/enrollment`.",
    }),
    expires_at: instant("When the token stops working: then sign in again."),
    server_time: serverTime(),
  }),
);

export const SignInStep = tagged(
  "SignInStep",
  "What follows a right code: a session for `client: app`, the second factor for `client: studio`.",
  "step",
  [SignedIn, SecondFactorNeeded],
);

export const SecondFactorEnrollmentRequest = named(
  "SecondFactorEnrollmentRequest",
  "Start enrolling a TOTP second factor.",
  input({
    second_factor_token: Type.String({ minLength: 1 }),
    installation_id: installationId("The installation that verified the code: the token works only from it."),
  }),
);

export const SecondFactorEnrollment = named(
  "SecondFactorEnrollment",
  "The TOTP secret to add to an authenticator app, as a link its QR code holds. Shown once, to its owner; never logged (T13).",
  Type.Object({
    otpauth_uri: Type.String({
      pattern: "^otpauth://totp/",
      description: "An `otpauth://totp/` link: SHA-1, six digits, 30 seconds.",
    }),
    expires_at: instant("Verify a first code before this, or enrol again. Never later than the second factor's token."),
    server_time: serverTime(),
  }),
);

export const SecondFactorVerification = named(
  "SecondFactorVerification",
  "Verify the second factor's code, which also finishes an enrolment.",
  input({
    second_factor_token: Type.String({ minLength: 1 }),
    totp_code: sixDigits("The authenticator app's six digits."),
    installation_id: installationId("The installation that verified the code. The Studio session is bound to it."),
  }),
);

export const RefreshRequest = named(
  "RefreshRequest",
  "Refresh a session.",
  input({
    refresh_token: Type.String({ minLength: 1 }),
    installation_id: installationId("The installation the session is bound to."),
  }),
);

export const Me = named(
  "Me",
  "The signed-in buyer's own profile: their name, their city and their zones (Mes zones), open and archived. The phone shows only its last two digits (T13).",
  Type.Object({
    id: id(),
    phone_suffix: phoneSuffix(),
    display_name: opt(Type.String({ description: "Absent until the person gives a name (B03)." })),
    locality: opt(LocalityRef),
    zones: Type.Array(ZoneRef, {
      description:
        "Mes zones that are open: the default for browsing and new requests. Changing them changes no existing request, plan membership or reservation (T17).",
    }),
    archived_zones: Type.Array(ZoneRef, {
      description:
        "Zones the person chose that are no longer open for new activity: Studio archived the zone or closed its locality (spec §2, A14). The app offers replacements: in Mes zones (B29) while another zone is open, or by asking for a city and zones again (B03) when none is, since the profile is then incomplete. They leave this list when Mes zones are next saved (`PUT /v1/me/zones`), which takes only open zones. Existing requests, memberships and reservations keep their snapshots (T17).",
    }),
    interest_category_ids: Type.Array(id(), { description: "Optional interests, by category (B03)." }),
    profile_complete: Type.Boolean({
      description:
        "True once the person has a name, a city and at least one open zone (ux §04). It turns false again when Studio archives the last of them or closes the city (`archived_zones`).",
    }),
    version: version("The profile's version: `PATCH /v1/me` and `PUT /v1/me/zones` take it in `If-Match`."),
    created_at: instant("When the account was created."),
  }),
);

export const MeChange = named(
  "MeChange",
  "Change the name or the interests. The city and the zones change together, at `PUT /v1/me/zones`.",
  input(
    {
      display_name: opt(
        displayText(
          60,
          "The person's name. No shop sees it; a buying plan shows its creator's name only with their consent (spec §7, §29; T12).",
        ),
      ),
      interest_category_ids: opt(Type.Array(id(), { uniqueItems: true, maxItems: 50 })),
    },
    { minProperties: 1 },
  ),
);

export const MyZonesChange = named(
  "MyZonesChange",
  "Replace the city and Mes zones (spec §28). Every zone is active and in that locality.",
  input({
    locality_id: id(),
    zone_ids: Type.Array(id(), { minItems: 1, maxItems: MOST_ZONES, uniqueItems: true }),
  }),
);

export const Health = named(
  "Health",
  "The API and its database answer.",
  Type.Object({ status: Type.Literal("ok"), server_time: serverTime() }),
);
