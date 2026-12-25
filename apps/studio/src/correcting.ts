// What Studio's pages send to correct Mon Bro's accounts (S12, S07; spec §16, §17; FQ127; T9, T43): a correction
// proposed, or decided by somebody else; never a sum, an account or an order. src/corrections.test.ts tests it.
import { textOf } from "./cases.ts";
import { cleanReason } from "./command.ts";
import { CORRECTION_KINDS, KINDS_OF, type Corrected, type CorrectionKind } from "./corrections.ts";
import { oneOf } from "./reading.ts";

export const DECISIONS = ["approve", "refuse"] as const;
export type Decision = (typeof DECISIONS)[number];
export const decisionOf = (value: unknown): Decision | null => DECISIONS.find((one) => one === value) ?? null;

/** What the page holds: the kind chosen, why, and, for a payment taken back, what its shop will read. */
export interface Typed {
  readonly kind: CorrectionKind | null;
  readonly reason: string;
  readonly shopMessage: string;
}
export type Missing = keyof Typed;
export const NOTHING_TYPED: Typed = { kind: null, reason: "", shopMessage: "" };
export const typedOf = (value: {
  readonly kind: unknown;
  readonly reason: string;
  readonly shopMessage: string;
}): Typed => ({
  kind: oneOf(CORRECTION_KINDS)(value.kind),
  reason: value.reason,
  shopMessage: value.shopMessage,
});

type Body<T> = { readonly ok: true; readonly body: T } | { readonly ok: false; readonly missing: readonly Missing[] };

/** What a proposal sends: what happened and why, and no sum, account or order (T43). */
export function proposalBody(
  about: Corrected,
  { kind, reason: typed, shopMessage }: Typed,
): Body<{ readonly kind: CorrectionKind; readonly reason: string; readonly shop_message?: string }> {
  const offered = kind !== null && (KINDS_OF[about] as readonly CorrectionKind[]).includes(kind) ? kind : null;
  const reason = cleanReason(typed);
  const message = about === "case" ? textOf(shopMessage) : undefined;
  if (offered !== null && reason !== null && message !== null) {
    return { ok: true, body: { kind: offered, reason, ...(message === undefined ? {} : { shop_message: message }) } };
  }
  return {
    ok: false,
    missing: [
      ...(offered === null ? (["kind"] as const) : []),
      ...(message === null ? (["shopMessage"] as const) : []),
      ...(reason === null ? (["reason"] as const) : []),
    ],
  };
}
