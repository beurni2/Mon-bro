"use server";
// Studio's sign-in, one server action per step (spec §32; ADR-008; T21): the phone code, then the
// TOTP second factor, enrolling it first when the account has none. Each action calls the API from
// Studio's server and keeps what the next step needs in an HttpOnly cookie (src/session.ts). The
// answers carry only the step's copy: never a token, a code or the full phone number.
import { tokens } from "@monbro/design-tokens";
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
  forgetSignIn,
  installationId,
  keepSecondFactor,
  keepSession,
  keepSignIn,
  mockCookie,
  secondFactorState,
  signInState,
} from "../../src/cookies.ts";
import { duration, formatDateTime } from "../../src/format.ts";
import { burkinaNumber, sixDigits } from "../../src/phone.ts";
import { t, type StringKey } from "../../src/strings.ts";

/** What a step's form shows after its action: a message, which field it belongs to, and what the
 * operator typed there, which the field keeps (ux §03: forms retain input after failure). */
export interface StepResult {
  readonly message?: string;
  readonly field?: "phone" | "code";
  readonly notice?: string;
  readonly typed?: string;
}

/** The enrolment's key, shown once to its owner (the contract's SecondFactorEnrollment). */
export interface EnrolmentResult extends StepResult {
  readonly qrSvg?: string;
  readonly secret?: string;
  readonly until?: string;
}

/** The copy for an answer that isn't the step's success. */
function failure(result: Exclude<ApiResult<unknown>, { ok: true }>, wrong?: Wrong): StepResult {
  if (result.kind === "unreachable") return { message: t("signin.unavailable") };
  const { code, attempts_left, retry_after_seconds } = result.error;
  if (code === "RATE_LIMITED") {
    if (wrong?.locked) return { message: t(wrong.locked) };
    return { message: t("signin.rateLimited", { time: duration(retry_after_seconds ?? 60) }) };
  }
  if (wrong && (code === "CODE_INVALID" || code === "TOTP_INVALID")) {
    const field = "code" as const;
    if (attempts_left === undefined || attempts_left === 0) return { message: t(wrong.none), field };
    if (attempts_left === 1) return { message: t(wrong.one), field };
    return { message: t(wrong.many, { attempts: attempts_left }), field };
  }
  return { message: t("signin.rejected") };
}

interface Wrong {
  readonly one: StringKey;
  readonly many: StringKey;
  readonly none: StringKey;
  readonly locked?: StringKey;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function sendCode(phone: string): Promise<ApiResult<CodeChallengeBody>> {
  return call<CodeChallengeBody>("requestSignInCode", {
    method: "post",
    path: "/v1/auth/code",
    body: { phone },
    mock: await mockCookie(),
  });
}

/** Step 1: the number, then the SMS code is sent. */
export async function requestCode(_previous: StepResult, form: FormData): Promise<StepResult> {
  const typed = field(form, "phone").slice(0, 14);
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

/** Step 2: the SMS code. A Studio sign-in by staff goes on to the second factor; anyone else's
 * session is ended at once, since Studio has nothing for them (T21). */
export async function verifyCode(_previous: StepResult, form: FormData): Promise<StepResult> {
  const typed = field(form, "code").slice(0, 12);
  const code = sixDigits(typed);
  if (code === null) return { message: t("signin.code.invalid"), field: "code", typed };
  const state = await signInState();
  if (state === null) return stepExpired();
  const mock = await mockCookie();
  const result = await call<SignInStepBody>("verifySignInCode", {
    method: "post",
    path: "/v1/auth/verify",
    body: { challenge_id: state.challenge_id, code, installation_id: await installationId(), client: "studio" },
    mock,
  });
  if (!result.ok) {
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
  if (result.data.step === "signed_in") {
    await call("signOut", { method: "post", path: "/v1/auth/sign-out", token: result.data.session.access_token, mock });
    await forgetSignIn();
    redirect("/connexion?motif=refus");
  }
  await keepSecondFactor({
    token: result.data.second_factor_token,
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
    body: { second_factor_token: state.token },
    mock: await mockCookie(),
  });
  if (!result.ok) {
    if (result.kind === "error" && result.error.code === "STATE_CONFLICT") return { message: t("signin.enrol.closed") };
    if (result.kind === "error" && result.error.code === "UNAUTHENTICATED") return stepExpired();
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
    const wrong = {
      one: "signin.secondFactor.wrongOne",
      many: "signin.secondFactor.wrongMany",
      none: "signin.secondFactor.wrongNone",
      locked: "signin.secondFactor.locked",
    } as const;
    return { ...failure(result, wrong), typed };
  }
  await keepSession(result.data.session);
  redirect("/");
}

/** A step whose cookie has expired: back to the number, saying why. */
async function stepExpired(): Promise<never> {
  await forgetSignIn();
  redirect("/connexion?motif=etape");
}

/** Back to the number, forgetting the steps so far. */
export async function restart(): Promise<void> {
  await forgetSignIn();
  redirect("/connexion");
}
