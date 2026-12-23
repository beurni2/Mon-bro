// What a sign-in step's form shows after its server action (app/connexion/actions.ts), and the copy
// for an answer that isn't the step's success. Kept apart from the actions so it can be tested.
import type { ApiResult } from "./api.ts";
import { duration } from "./format.ts";
import { t, type StringKey } from "./strings.ts";

/** A message, which field it belongs to, and what the operator typed there, which the field
 * keeps (ux §03: forms retain input after failure). `locked`: the account is locked, so the step's
 * form can't be sent again (ux §03: a blocked action shows why it's blocked). `retryAfter`: the
 * server's wait after too many tries, in seconds. */
export interface StepResult {
  readonly message?: string;
  readonly field?: "phone" | "code";
  readonly notice?: string;
  readonly typed?: string;
  readonly locked?: boolean;
  readonly retryAfter?: number;
}

/** The copy for a wrong code: with tries left, with one, with none or unknown; and when locked. */
export interface Wrong {
  readonly one: StringKey;
  readonly many: StringKey;
  readonly none: StringKey;
  readonly locked?: StringKey;
}

/** The copy for an answer that isn't the step's success. A wrong code with no tries left, where the
 * step has a lock, is the lock: the contract's `attempts_left` counts the tries before it. */
export function failure(result: Exclude<ApiResult<unknown>, { ok: true }>, wrong?: Wrong): StepResult {
  if (result.kind === "unreachable") return { message: t("signin.unavailable") };
  const { code, attempts_left, retry_after_seconds } = result.error;
  if (code === "RATE_LIMITED") {
    if (wrong?.locked) return { message: t(wrong.locked), locked: true };
    const retryAfter = retry_after_seconds ?? 60;
    return { message: t("signin.rateLimited", { time: duration(retryAfter) }), retryAfter };
  }
  if (wrong && (code === "CODE_INVALID" || code === "TOTP_INVALID")) {
    const field = "code" as const;
    if (attempts_left === 0 && wrong.locked) return { message: t(wrong.locked), locked: true };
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

/** The code field's new value, from what it held and what it holds now. Its caret stays at the end
 * (app/connexion/forms.tsx), so digits typed or pasted into a full field come after its six: they
 * start a new code. After "Ce code est incorrect", the next code can be typed straight away. */
export function nextCode(previous: string, typed: string): string {
  const digits = typed.replace(/\D/gu, "");
  if (previous.length === 6 && digits.length > 6 && digits.startsWith(previous)) return codeDigits(digits.slice(6));
  return codeDigits(digits);
}
