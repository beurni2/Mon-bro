// The corrections of Mon Bro's accounts on Studio's server and in its pages (spec §16, §17, §19; ux §20; S12, S07; F13;
// FQ127; T9, T34, T38, T40 to T43): what may be proposed for a difference with the partner or for a payment it took
// back, what each would do, and those proposed. The fields the pages show are picked from the contract's answers and
// checked, so a field the contract adds later never reaches a page unread (T9). Every sum is one the API gave:
// nothing here adds or subtracts (T38), and none is ever sent (T43). src/corrections.test.ts tests it.
import { formatAmount } from "@monbro/domain/format";

import { HOLD_REASONS, pickPlace, type HoldReason, type Place } from "./payments.ts";
import {
  amount,
  each,
  flag,
  idOf,
  instant,
  may,
  mayText,
  must,
  oneOf,
  operatorOf,
  ours,
  record,
  text,
  versionIn,
  whole,
} from "./reading.ts";
import { ownDecision } from "./operators.ts";
import { t, type StringKey } from "./strings.ts";

// ---- The contract's closed lists ----

export const CORRECTION_KINDS = [
  "keep_ours",
  "match_payment",
  "partner_fee",
  "loss",
  "own_money",
  "shop_bears",
] as const;
export type CorrectionKind = (typeof CORRECTION_KINDS)[number];
export const CORRECTION_STATES = ["proposed", "approved", "refused", "outdated"] as const;
/** The contract's, and « annulée »: refused by whoever had proposed it. */
export type CorrectionState = (typeof CORRECTION_STATES)[number] | "withdrawn";
/** What may be proposed for a difference, and for a payment the partner took back. */
export const KINDS_OF = {
  difference: ["keep_ours", "match_payment", "partner_fee", "loss", "own_money"],
  case: ["shop_bears", "loss"],
} as const satisfies Readonly<Record<string, readonly CorrectionKind[]>>;
/** What a correction is about. */
export type Corrected = keyof typeof KINDS_OF;
export const correctedOf = (value: unknown): Corrected | null =>
  value === "difference" || value === "case" ? value : null;

/** The contract's most sales one correction frees. */
const FREES_MAX = 200;

// ---- What one would do ----

/** A sale whose money a correction would stop holding. */
export interface Freed {
  readonly reference: string;
  readonly place: Place;
  readonly shareXof: number;
  /** What would still hold it. */
  readonly stillHeldBy: readonly HoldReason[];
}
/** What a correction would do to our accounts, each sum the server's (T43). */
export interface Effect {
  readonly amountXof: number;
  /** What would go back to the buyer. */
  readonly refundXof: number;
  /** What would come off the shop's share, and what it would have to give back. */
  readonly shopLosesXof: number;
  readonly shopOwesXof: number;
  readonly lostXof: number;
  /** What nobody would bear yet. */
  readonly leftXof: number;
  /** Of a refund or a payout that still waits for the partner's word: our sum, which it's then confirmed for. */
  readonly confirmsXof: number | null;
  /** The order a payment would be counted for, by its reference. */
  readonly order: string | null;
  readonly frees: readonly Freed[];
}
function pickFreed(value: unknown): Freed {
  const freed = record(value);
  return {
    reference: must(freed["reference"], ours),
    place: pickPlace(freed["branch"]),
    shareXof: must(freed["share_xof"], amount),
    stillHeldBy: each(freed["still_held_by"], (reason) => must(reason, oneOf(HOLD_REASONS))),
  };
}
function pickEffect(value: unknown): Effect {
  const effect = record(value);
  return {
    amountXof: must(effect["amount_xof"], amount),
    refundXof: must(effect["refund_xof"], amount),
    shopLosesXof: must(effect["shop_loses_xof"], amount),
    shopOwesXof: must(effect["shop_owes_xof"], amount),
    lostXof: must(effect["lost_xof"], amount),
    leftXof: must(effect["left_xof"], amount),
    confirmsXof: may(effect["confirms_xof"], amount),
    order: may(effect["order"], (order) => must(record(order)["reference"], ours)),
    frees: each(effect["frees"], pickFreed, FREES_MAX),
  };
}

/** A correction that may be proposed now. */
export interface Option {
  readonly kind: CorrectionKind;
  readonly effect: Effect;
  /** What shows it has to be attached first: the partner's written answer, or whose money came in. */
  readonly needsProof: boolean;
}
export function pickOption(value: unknown): Option {
  const option = record(value);
  return {
    kind: must(option["kind"], oneOf(CORRECTION_KINDS)),
    effect: pickEffect(option["effect"]),
    needsProof: must(option["needs_proof"], flag),
  };
}

/** What the partner has to answer about first (ADR-077): a refund or a payout of the same sale, or, on a case alone, the
 * payment it took back. */
export interface Wait {
  readonly kind: "refund" | "payout" | "payment";
  readonly id: string;
  readonly reference: string;
}
export function pickWait(value: unknown): Wait {
  const wait = record(value);
  return {
    kind: must(wait["kind"], oneOf(["refund", "payout", "payment"])),
    id: must(wait["id"], idOf),
    reference: must(wait["reference"], ours),
  };
}

/** A correction proposed, as whoever reads what it's about sees it. */
export interface Correction {
  readonly id: string;
  readonly reference: string;
  readonly kind: CorrectionKind;
  readonly state: CorrectionState;
  readonly effect: Effect;
  readonly reason: string;
  /** For a payment taken back: what its shop reads once it's approved. */
  readonly shopMessage: string | null;
  /** Who proposed it, and who decided, by their names alone; "" when an account has none. */
  readonly by: string;
  readonly proposedAt: string;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly note: string | null;
  /** It waits, somebody else proposed it (FQ127), and nothing has to come first (`Correcting.waitsFor`). */
  readonly canApprove: boolean;
  readonly version: number;
}
export function pickCorrection(value: unknown): Correction {
  const correction = record(value);
  const state = must(correction["state"], oneOf(CORRECTION_STATES));
  return {
    id: must(correction["id"], idOf),
    reference: must(correction["reference"], ours),
    kind: must(correction["kind"], oneOf(CORRECTION_KINDS)),
    state: state === "refused" && ownDecision(correction["decided_by"]) ? "withdrawn" : state,
    effect: pickEffect(correction["effect"]),
    reason: must(correction["reason"], text),
    shopMessage: mayText(correction["shop_message"]),
    by: must(correction["by"], operatorOf),
    proposedAt: must(correction["proposed_at"], instant),
    decidedBy: may(correction["decided_by"], operatorOf),
    decidedAt: may(correction["decided_at"], instant),
    note: mayText(correction["decision_note"]),
    canApprove: must(correction["can_approve"], flag),
    version: must(correction["version"], versionIn),
  };
}
/** A decision's receipt (StudioCorrection), or null when it isn't one Studio reads. */
export const pickDecided = (value: unknown): Correction | null => whole(() => pickCorrection(value));

/** What may be corrected now, and what was proposed. */
export interface Correcting {
  readonly options: readonly Option[];
  readonly waitsFor: Wait | null;
  readonly corrections: readonly Correction[];
}
/** The one that waits for somebody else; at most one at a time. */
export const proposedIn = ({ corrections }: Correcting): Correction | null =>
  corrections.find(({ state }) => state === "proposed") ?? null;
/** Whether the operator who reads it, by their own name, proposed the one that waits. The API says only that they can't
 * approve it: for a difference, that's its author alone; on a payment taken back, it's everyone while that payment is
 * being checked with the partner, so the name tells them apart. */
export const ownProposal = (
  about: Corrected,
  { waitsFor }: Correcting,
  { canApprove, by }: Correction,
  viewer: string | null,
): boolean => !canApprove && waitsFor === null && (about === "difference" || by === (viewer ?? ""));

// ---- Words ----

const withAmount = (key: StringKey, xof: number): readonly string[] =>
  xof === 0 ? [] : [t(key, { amount: formatAmount(xof) })];

/** What a correction would do, a line for each thing; what it frees is `freedLines`'s. */
export function effectLines(kind: CorrectionKind, effect: Effect): readonly string[] {
  const { amountXof, refundXof, shopLosesXof, shopOwesXof, lostXof, leftXof, confirmsXof, order } = effect;
  const what: readonly string[] =
    kind === "keep_ours"
      ? confirmsXof === null
        ? [t("corrections.effect.keep_ours")]
        : []
      : kind === "partner_fee" || kind === "own_money"
        ? [t(`corrections.effect.${kind}`, { amount: formatAmount(amountXof) })]
        : kind === "match_payment"
          ? [
              order === null
                ? t("corrections.effect.matchNoOrder", { amount: formatAmount(amountXof) })
                : t("corrections.effect.match_payment", { amount: formatAmount(amountXof), order }),
            ]
          : [];
  return [
    ...withAmount("corrections.effect.confirms", confirmsXof ?? 0),
    ...what,
    ...withAmount("corrections.effect.refund", refundXof),
    ...withAmount("corrections.effect.shopLoses", shopLosesXof),
    ...withAmount("corrections.effect.shopOwes", shopOwesXof),
    ...withAmount("corrections.effect.lost", lostXof),
    ...withAmount("corrections.effect.left", leftXof),
  ];
}

/** What becomes of each sale it would stop holding. */
export const freedLines = ({ frees }: Effect): readonly string[] =>
  frees.map(({ reference, place, shareXof, stillHeldBy }) => {
    const about = { order: reference, shop: `${place.shop} · ${place.zone}`, amount: formatAmount(shareXof) };
    if (stillHeldBy.length === 0) return t("corrections.effect.frees", about);
    if (!stillHeldBy.includes("loss_to_cover")) return t("corrections.effect.stillHeld", about);
    return t(`corrections.effect.${stillHeldBy.length === 1 ? "stillHeldByLoss" : "stillHeldByLossToo"}`, about);
  });

/** What every correction offered would free alike, said once; null when they differ, or free nothing. */
export function freedAlike(options: readonly Option[]): readonly string[] | null {
  const [first, ...others] = options.map(({ effect }) => freedLines(effect));
  if (first === undefined || first.length === 0) return null;
  const said = JSON.stringify(first);
  return others.every((lines) => JSON.stringify(lines) === said) ? first : null;
}
