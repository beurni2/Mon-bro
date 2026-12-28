// S07's decision about what a shop supplied (spec §17; FQ71, FQ125, FQ128; T9, T32, T38, T43): what each end would
// move, as previewStudioCaseDecision answers it (StudioCaseDecisionPreview); the choices the page offers, each
// with what it does in words; what an administrator types; and the body it sends. Every sum is the preview's:
// none is typed, nor worked out here. The page is app/(studio)/assistance/dossiers/[id]/decider;
// src/case-decision.test.ts tests this.
import { formatAmount } from "@monbro/domain/format";

import { saleSaid, type MoneySide } from "./case-money.ts";
import { PRODUCT_ENDS, TEXT_MAX, textOf, type ProductEnd } from "./cases.ts";
import { clip, REASON_MAX } from "./command.ts";
import { HOLD_REASONS, type HoldReason } from "./payments.ts";
import { amount, each, flag, idOf, instant, may, must, oneOf, record, whole } from "./reading.ts";
import { t } from "./strings.ts";

/** The two ends of a decision. */
const DECISIONS = ["supplied_as_agreed", "given_back"] as const;
type Decision = (typeof DECISIONS)[number];

/** What an administrator chooses: one of the two ends, or, when the buyer contests « Remis comme convenu », to
 * keep it and answer them. */
export const CHOICES = ["supplied_as_agreed", "given_back", "keep"] as const;
export type Choice = (typeof CHOICES)[number];

/** One end, and what it would move (StudioCaseEnd). */
export interface CaseEnd {
  readonly decision: Decision;
  readonly refundXof: number;
  readonly shopLosesXof: number;
  readonly shopOwesXof: number;
  /** A payout with this sale is on its way: the decision waits for the partner's word (ADR-077). */
  readonly waitsForPayout: boolean;
  /** What else would still hold the shop's money. */
  readonly stillHeldBy: readonly HoldReason[];
}

/** Why giving the money back isn't open yet: the shop has to be asked, a first time or again once a decision came
 * before its answer; or it still has time to answer. */
export const WAITS_FOR = ["shop_question", "shop_answer"] as const;
export type WaitsFor = (typeof WAITS_FOR)[number];

export interface Preview {
  readonly id: string;
  readonly ends: readonly CaseEnd[];
  readonly givenBackWaitsFor: WaitsFor | null;
  readonly expiresAt: string;
  readonly serverTime: string;
}

function pickEnd(value: unknown): CaseEnd {
  const end = record(value);
  return {
    decision: must(end["decision"], oneOf(DECISIONS)),
    refundXof: must(end["refund_xof"], amount),
    shopLosesXof: must(end["shop_loses_xof"], amount),
    shopOwesXof: must(end["shop_owes_xof"], amount),
    waitsForPayout: must(end["waits_for_payout"], flag),
    stillHeldBy: each(end["still_held_by"], (reason) => must(reason, oneOf(HOLD_REASONS)), HOLD_REASONS.length),
  };
}

/** A preview for `caseId`; null for another case's, or one Studio can't read whole. */
export const pickPreview = (value: unknown, caseId: string): Preview | null =>
  whole(() => {
    const preview = record(value);
    const ends = each(preview["ends"], pickEnd, DECISIONS.length);
    must(preview["case_id"], oneOf([caseId]));
    return {
      id: must(preview["preview_id"], idOf),
      ends,
      givenBackWaitsFor: may(preview["given_back_waits_for"], oneOf(WAITS_FOR)),
      expiresAt: must(preview["expires_at"], instant),
      serverTime: must(preview["server_time"], instant),
    };
  });

/** One choice the page offers: its effects, a line each. */
export interface Offer {
  readonly choice: Choice;
  readonly lines: readonly string[];
}

/** What becomes of the shop's money when the case no longer holds it: its 48 hours run from the decision, or from a pickup
 * still to come (FQ125). `kept`, the decision that its buyer contests stands: that starts no hours. They ran from it, from a
 * later pickup, or from what was decided since of another report of that sale (FQ145), which may hold that money too: the
 * preview says none of it. A case that held nothing (`holdsShare`) changes nothing of them. */
function shopKeeps(
  { sale, holdsShare }: Pick<MoneySide, "sale" | "holdsShare">,
  stillHeldBy: readonly HoldReason[],
  kept = false,
): readonly string[] {
  if (sale?.share.state === "none") return [t("cases.decide.shopNone")];
  if (sale?.share.state === "paid") return [t("cases.decide.shopPaid")];
  if (sale?.share.state === "in_payout") return [t("cases.decide.shopInPayout")];
  if (stillHeldBy.length > 0) {
    return [
      t("cases.decide.shopHeld"),
      // Never this case, which wouldn't hold it any more.
      ...stillHeldBy.map((reason) => t(reason === "dispute" ? "cases.money.otherCase" : `payments.hold.${reason}`)),
    ];
  }
  if (holdsShare === false) return [t("cases.decide.shopUnchanged")];
  if (sale?.collectedAt === null) return [t("cases.decide.shopFreeAfterPickup")];
  return [t(kept ? "cases.decide.shopFreeKept" : "cases.decide.shopFree")];
}

function shopLoses({ shopLosesXof, shopOwesXof, waitsForPayout }: CaseEnd): readonly string[] {
  if (waitsForPayout) {
    return [t("cases.decide.shopMayOwe", { amount: formatAmount(shopOwesXof) }), t("cases.decide.waitsForPayout")];
  }
  return [
    ...(shopLosesXof === 0 ? [] : [t("cases.decide.shopLoses", { amount: formatAmount(shopLosesXof) })]),
    ...(shopOwesXof === 0
      ? []
      : [t("cases.decide.shopOwes", { amount: formatAmount(shopOwesXof) }), t("cases.decide.refundWaits")]),
  ];
}

function linesOf(end: CaseEnd, money: Pick<MoneySide, "sale" | "holdsShare">): readonly string[] {
  if (end.decision === "supplied_as_agreed") {
    return [t("cases.decide.noRefund"), ...shopKeeps(money, end.stillHeldBy)];
  }
  // A payout on its way has this sale, so its shop owes something of it, unless a decision made before gives it all (FQ145).
  if (end.waitsForPayout && end.refundXof === 0 && end.shopOwesXof === 0) return [t("cases.decide.waitsAfterAnother")];
  return [
    end.refundXof === 0
      ? t("cases.decide.nothingLeft")
      : t("cases.decide.refund", { amount: formatAmount(end.refundXof) }),
    ...shopLoses(end),
  ];
}

/** What may be chosen now: the preview's ends and, for a buyer who contests a decision, to keep it. Of a purchase nobody
 * collected (`uncollected`; FQ135), whose piece is still set aside, that it may be sold again too. */
export function offersOf(
  preview: Preview,
  { sale: asRead, holdsShare }: Pick<MoneySide, "sale" | "holdsShare">,
  contested: boolean,
  uncollected = false,
): readonly Offer[] {
  const sale = saleSaid(
    asRead,
    preview.ends.some((end) => end.waitsForPayout),
  );
  const money = { sale, holdsShare };
  const ends = preview.ends.map((end) => ({
    choice: end.decision,
    lines: [...linesOf(end, money), ...(uncollected ? [t("cases.decide.soldAgain")] : [])],
  }));
  if (!contested) return ends;
  // What else holds the shop's money, but this case.
  const others = (sale?.share.reasons ?? []).filter((reason) => reason !== "dispute" || holdsShare === false);
  return [{ choice: "keep", lines: [t("cases.decide.noRefund"), ...shopKeeps(money, others, true)] }, ...ends];
}

/** What the form holds. */
export interface Typed {
  readonly choice: Choice | null;
  /** What became of a product already handed over, when its money goes back. */
  readonly product: ProductEnd | null;
  /** Null when the buyer isn't written to, and it isn't asked: of a purchase nobody collected (FQ135). */
  readonly message: string | null;
  readonly shopMessage: string;
  readonly reason: string;
}
export const NOTHING_TYPED: Typed = { choice: null, product: null, message: "", shopMessage: "", reason: "" };

export type Missing = "choice" | "product" | "message" | "shopMessage" | "reason";

const kept = (value: unknown, max: number): string => (typeof value === "string" ? clip(value, max + 100) : "");

/** What a form sent, each text kept to a little more than the contract takes, so one too long is refused as such. */
export const typedOf = (fields: {
  readonly choice: unknown;
  readonly product: unknown;
  readonly message: unknown;
  readonly shopMessage: unknown;
  readonly reason: unknown;
}): Typed => ({
  choice: oneOf(CHOICES)(fields.choice),
  product: oneOf(PRODUCT_ENDS)(fields.product),
  // A form that doesn't ask for it has no such field.
  message: typeof fields.message === "string" ? kept(fields.message, TEXT_MAX) : null,
  shopMessage: kept(fields.shopMessage, TEXT_MAX),
  reason: kept(fields.reason, REASON_MAX),
});

/** What a choice sends: a decision as previewed (StudioCaseDecision), or the answer to the buyer's appeal that
 * keeps the first one (StudioCaseAnswerAppeal), which the shop isn't written to. */
export type DecisionBody =
  | {
      readonly operation: "decideStudioCase";
      readonly body: {
        readonly preview_id: string;
        readonly decision: Decision;
        readonly product?: ProductEnd;
        readonly message?: string;
        readonly shop_message: string;
        readonly reason: string;
      };
    }
  | {
      readonly operation: "resolveStudioSupportCase";
      readonly body: { readonly action: "answer_appeal"; readonly message: string; readonly reason: string };
    };

/** Whether a choice asks what became of the product: handed over, and its money goes back (FQ128). */
export const asksProduct = (choice: Choice | null, handedOver: boolean): boolean =>
  choice === "given_back" && handedOver;

/** The body of what was typed, or what it lacks: nothing is then sent. */
export function decisionBody(
  typed: Typed,
  previewId: string,
  handedOver: boolean,
): { readonly ok: true; readonly value: DecisionBody } | { readonly ok: false; readonly missing: readonly Missing[] } {
  const { choice, product } = typed;
  const silent = typed.message === null && choice !== "keep";
  const message = textOf(typed.message ?? "");
  const shopMessage = textOf(typed.shopMessage);
  const reason = textOf(typed.reason, REASON_MAX);
  const missing: readonly Missing[] = [
    ...(choice === null ? (["choice"] as const) : []),
    ...(asksProduct(choice, handedOver) && product === null ? (["product"] as const) : []),
    ...(message === null && !silent ? (["message"] as const) : []),
    ...(choice !== "keep" && shopMessage === null ? (["shopMessage"] as const) : []),
    ...(reason === null ? (["reason"] as const) : []),
  ];
  if (missing.length > 0 || choice === null || reason === null) return { ok: false, missing };
  if (choice === "keep") {
    if (message === null) return { ok: false, missing: ["message"] };
    return {
      ok: true,
      value: { operation: "resolveStudioSupportCase", body: { action: "answer_appeal", message, reason } },
    };
  }
  if (shopMessage === null) return { ok: false, missing: ["shopMessage"] };
  return {
    ok: true,
    value: {
      operation: "decideStudioCase",
      body: {
        preview_id: previewId,
        decision: choice,
        ...(asksProduct(choice, handedOver) && product !== null ? { product } : {}),
        ...(message === null ? {} : { message }),
        shop_message: shopMessage,
        reason,
      },
    },
  };
}
