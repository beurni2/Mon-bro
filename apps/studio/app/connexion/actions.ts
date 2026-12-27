"use server";
// Studio's sign-in, one server action per step (spec §32; ADR-008; T21): the phone code, then the
// TOTP second factor, enrolling it first when the account has none. Each action calls the API from
// Studio's server, with this browser's installation id on every call (the code and the second
// factor's token are bound to it), and keeps what the next step needs in an HttpOnly cookie
// (src/session.ts). The answers carry only the step's copy: never a token, a code or the full
// phone number. A number without Studio's role, or whose role was revoked since its code, ends the
// sign-in with "Ce compte n'a pas accès à Founder Studio." (FORBIDDEN).
import { tokens } from "@monbro/design-tokens";
import { formatDateTime } from "@monbro/domain/format";
import { redirect } from "next/navigation";
import QRCode from "qrcode";

import {
  call,
  type ApiResult,
  type CodeChallengeBody,
  type EnrollmentBody,
  type SignedInBody,
  type SignInStepBody,
} from "../../src/api.ts";
import {
  installationId,
  keepSecondFactor,
  keepSession,
  keepSignIn,
  mockCookie,
  secondFactorState,
  signInState,
  takeAsked,
} from "../../src/cookies.ts";
import { field } from "../../src/form.ts";
import { burkinaNumber, PHONE_LENGTH, sixDigits } from "../../src/phone.ts";
import { endSession, revoke } from "../../src/sign-out.ts";
import { failure, type StepResult } from "../../src/steps.ts";
import { t } from "../../src/page-strings.ts";

/** The enrolment's key, shown once to its owner (the contract's SecondFactorEnrollment). */
export interface EnrolmentResult extends StepResult {
  readonly qrSvg?: string;
  readonly secret?: string;
  readonly until?: string;
}

async function sendCode(phone: string): Promise<ApiResult<CodeChallengeBody>> {
  return call<CodeChallengeBody>("requestSignInCode", {
    method: "post",
    path: "/v1/auth/code",
    body: { phone, installation_id: await installationId() },
    mock: await mockCookie(),
  });
}

/** Step 1: the number, then the SMS code is sent. */
export async function requestCode(_previous: StepResult, form: FormData): Promise<StepResult> {
  const typed = field(form, "phone").slice(0, PHONE_LENGTH);
  const phone = burkinaNumber(typed);
  if (phone === null) return { message: t("signin.phone.invalid"), field: "phone", typed };
  const result = await sendCode(phone);
  if (!result.ok) {
    if (result.kind === "error" && result.error.param === "phone") {
      return { message: t("signin.phone.invalid"), field: "phone", typed };
    }
    return { ...failure(result), typed };
  }
  await keepSignIn(phone, result.data);
  redirect("/connexion");
}

/** Step 2, again: a new code to the same number, once the server's resend timer allows it. */
export async function resendCode(): Promise<StepResult> {
  const state = await signInState();
  if (state === null) return stepExpired();
  const result = await sendCode(state.phone);
  if (!result.ok) return failure(result);
  await keepSignIn(state.phone, result.data);
  return { notice: t("signin.code.resent", { suffix: result.data.phone_suffix }) };
}

/** Step 2: the SMS code. Studio staff go on to the second factor; anyone else is refused
 * (FORBIDDEN), with no account and no session (T21). The contract never answers a session to a
 * Studio verify: if one came, it is revoked at once and nothing of it is kept. */
export async function verifyCode(_previous: StepResult, form: FormData): Promise<StepResult> {
  const typed = field(form, "code").slice(0, 12);
  const code = sixDigits(typed);
  if (code === null) return { message: t("signin.code.invalid"), field: "code", typed };
  const state = await signInState();
  if (state === null) return stepExpired();
  const result = await call<SignInStepBody>("verifySignInCode", {
    method: "post",
    path: "/v1/auth/verify",
    body: { challenge_id: state.challenge_id, code, installation_id: await installationId(), client: "studio" },
    mock: await mockCookie(),
  });
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "FORBIDDEN") return notStaff();
    if (result.kind === "error" && result.error.code === "CODE_EXPIRED") {
      return { message: t("signin.code.expired"), field: "code", typed };
    }
    const wrong = {
      one: "signin.code.wrongOne",
      many: "signin.code.wrongMany",
      none: "signin.code.wrongNone",
    } as const;
    return { ...failure(result, wrong), typed };
  }
  if (result.data.step !== "second_factor") {
    await revoke(result.data.session.access_token);
    return notStaff();
  }
  await keepSecondFactor({
    token: result.data.second_factor_token,
    phone_suffix: state.phone_suffix,
    enrollment_required: result.data.enrollment_required,
    expires_at: result.data.expires_at,
    server_time: result.data.server_time,
  });
  redirect("/connexion");
}

/** Step 3a, for an account without a second factor: its TOTP key, shown once. */
export async function startEnrolment(): Promise<EnrolmentResult> {
  const state = await secondFactorState();
  if (state === null) return stepExpired();
  const result = await call<EnrollmentBody>("enrollSecondFactor", {
    method: "post",
    path: "/v1/auth/second-factor/enrollment",
    body: { second_factor_token: state.token, installation_id: await installationId() },
    mock: await mockCookie(),
  });
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "STATE_CONFLICT") return { message: t("signin.enrol.closed") };
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") return stepExpired();
    if (result.kind === "error" && result.error.code === "FORBIDDEN") return notStaff();
    return failure(result);
  }
  const uri = result.data.otpauth_uri;
  const secret = new URL(uri).searchParams.get("secret") ?? "";
  const qrSvg = await QRCode.toString(uri, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: { dark: tokens.color.ink, light: tokens.color.surface },
  });
  return {
    qrSvg,
    secret: secret.replace(/(.{4})/gu, "$1 ").trim(),
    until: formatDateTime(result.data.expires_at, { now: result.data.server_time }),
  };
}

/** Step 3: the authenticator's code, which also finishes an enrolment. */
export async function verifySecondFactor(_previous: StepResult, form: FormData): Promise<StepResult> {
  const typed = field(form, "code").slice(0, 12);
  const code = sixDigits(typed);
  if (code === null) return { message: t("signin.secondFactor.invalid"), field: "code", typed };
  const state = await secondFactorState();
  if (state === null) return stepExpired();
  const result = await call<SignedInBody>("verifySecondFactor", {
    method: "post",
    path: "/v1/auth/second-factor/verify",
    body: { second_factor_token: state.token, totp_code: code, installation_id: await installationId() },
    mock: await mockCookie(),
  });
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") return stepExpired();
    if (result.kind === "error" && result.error.code === "FORBIDDEN") return notStaff();
    const wrong = {
      one: "signin.secondFactor.wrongOne",
      many: "signin.secondFactor.wrongMany",
      none: "signin.secondFactor.wrongNone",
      locked: "signin.secondFactor.locked",
    } as const;
    return { ...failure(result, wrong), typed };
  }
  // A session this browser already held is revoked, not just overwritten.
  await endSession();
  await keepSession(result.data.session);
  // On to the page that was asked for before the sign-in, when there was one.
  redirect((await takeAsked()) ?? "/a-traiter");
}

/** A step whose cookie has expired: back to the number, saying why. */
async function stepExpired(): Promise<never> {
  await endSession();
  redirect("/connexion?motif=etape");
}

/** A number without Studio's role, at the code or since it: back to the number, saying so. */
async function notStaff(): Promise<never> {
  await endSession();
  redirect("/connexion?motif=refus");
}

/** Back to the number, forgetting the steps so far. */
export async function restart(): Promise<null> {
  await endSession();
  redirect("/connexion");
}
