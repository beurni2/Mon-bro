// What a sign-in step's form shows after its server action (app/connexion/actions.ts), and the copy
// for an answer that isn't the step's success. Kept apart from the actions so it can be tested.
import type { ApiResult } from "./api.ts";
import { duration } from "./format.ts";
import { t, type StringKey } from "./strings.ts";

/** A message, which field it belongs to, and what the operator typed there, which the field
 * keeps (ux §03: forms retain input after failure). */
export interface StepResult {
  readonly message?: string;
  readonly field?: "phone" | "code";
  readonly notice?: string;
  readonly typed?: string;
}

/** The copy for a wrong code: with tries left, with one, with none or unknown; and when locked. */
export interface Wrong {
  readonly one: StringKey;
  readonly many: StringKey;
  readonly none: StringKey;
  readonly locked?: StringKey;
}

/** The copy for an answer that isn't the step's success. */
export function failure(result: Exclude<ApiResult<unknown>, { ok: true }>, wrong?: Wrong): StepResult {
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

/** The six digits a code field keeps as it's typed or pasted: "123 456" is "123456". */
export function codeDigits(typed: string): string {
  return typed.replace(/\D/gu, "").slice(0, 6);
}
