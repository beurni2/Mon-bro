// What the page that corrects Mon Bro's accounts has to show (S12, S07; spec §16, §17; FQ127; T38, T41, T43), made on
// Studio's server from what the API says is open now: a correction that waits for somebody else comes first; then those
// that may be proposed; else nothing, and what's waited for. Words and whole sums alone reach the browser.
import { effectLines, freedAlike, freedLines } from "../../../../src/correction-lines.ts";
import {
  ownProposal,
  proposedIn,
  type Corrected,
  type Correcting,
  type CorrectionKind,
  type Wait,
} from "../../../../src/corrections.ts";
import { paymentHref } from "../../../../src/payments.ts";
import { payoutHref } from "../../../../src/payouts.ts";
import { refundHref } from "../../../../src/refunds.ts";
import { t, type StringKey } from "../../../../src/page-strings.ts";

/** What some corrections ask for first: the partner's written answer, or what shows whose money came in (FQ149). */
const proofWords = (kinds: readonly CorrectionKind[]): string =>
  t(`corrections.needsProof.${kinds.includes("own_money") ? "money" : "answer"}`);

/** One correction offered: what happened, and what it would change. */
export interface Choice {
  readonly kind: CorrectionKind;
  readonly name: string;
  readonly lines: readonly string[];
  /** What has to be attached first, in words; null when nothing has. */
  readonly proof: string | null;
}
/** The refund, the payout or the payment the partner has to answer about first. */
export interface WaitsFor {
  readonly said: string;
  readonly href: string;
  readonly open: string;
}

export type Job =
  | {
      readonly act: "propose";
      readonly version: number;
      readonly choices: readonly Choice[];
      /** The same, once for all of them, when each needs one. */
      readonly proof: string | null;
      /** What each of them would free, when it's the same for all. */
      readonly freed: readonly string[];
      /** Where it's attached. */
      readonly proofHref: string;
      /** Whether a message goes with it: what the shop reads once it's approved, or the case's end when it has none. */
      readonly withMessage: boolean;
    }
  | {
      readonly act: "decide";
      readonly version: number;
      readonly correctionId: string;
      readonly name: string;
      readonly lines: readonly string[];
      readonly by: string;
      readonly at: string;
      readonly reason: string;
      readonly shopMessage: string | null;
      /** The record has proofs to read first. */
      readonly proofs: boolean;
      /** Somebody else proposed it (FQ127), and nothing has to come first. */
      readonly canApprove: boolean;
      /** This operator proposed it: they may only take it back. */
      readonly own: boolean;
      /** What has to come first, whoever proposed it; null when nothing does. */
      readonly waitsFor: WaitsFor | null;
    }
  | { readonly act: "giveBack"; readonly version: number; readonly amount: string }
  /** Nothing to do now: no correction, or, on « Rendre cet argent », no money to give back; `soon`, when there will be. */
  | { readonly act: "none"; readonly waitsFor: WaitsFor | null; readonly giveBack?: true; readonly soon?: string };

/** What has to come first, in the words of what's corrected. */
const WAIT_WORDS = {
  case: {
    refund: "corrections.case.waitsRefund",
    payout: "corrections.case.waitsPayout",
    payment: "corrections.case.waitsPayment",
  },
  difference: {
    refund: "corrections.record.waitsRefund",
    payout: "corrections.record.waitsPayout",
    // Never sent for a difference: its own words are a case's.
    payment: "corrections.case.waitsPayment",
  },
} as const satisfies Readonly<Record<Corrected, Readonly<Record<Wait["kind"], StringKey>>>>;

export function waitsFor(about: Corrected, { waitsFor: wait }: Correcting): WaitsFor | null {
  if (wait === null) return null;
  const { id, kind, reference } = wait;
  const said = t(WAIT_WORDS[about][kind], { reference });
  if (kind === "refund") return { said, href: refundHref(id), open: t("payouts.held.openRefund", { reference }) };
  return kind === "payout"
    ? { said, href: payoutHref(id), open: t("differences.page.openPayout", { reference }) }
    : { said, href: paymentHref(id), open: t("differences.page.openPayment", { reference }) };
}

/** What's to be done about the corrections of a record at `version`. */
export function correctionJob(
  about: Corrected,
  correcting: Correcting,
  {
    version,
    proofs,
    proofHref,
    soon = null,
    viewer = null,
    when,
  }: {
    readonly version: number;
    /** Whether proofs are attached to the record. */
    readonly proofs: boolean;
    readonly proofHref: string;
    /** When there will be something to decide, said while there's nothing. */
    readonly soon?: string | null;
    /** The operator's own name, on a case: whether the proposal is theirs. */
    readonly viewer?: string | null;
    readonly when: (at: string) => string;
  },
): Job {
  const waiting = proposedIn(correcting);
  if (waiting !== null) {
    const { id, kind, effect, by, proposedAt, reason, shopMessage, canApprove } = waiting;
    return {
      act: "decide",
      version: waiting.version,
      correctionId: id,
      name: t(`differences.correction.kind.${kind}`),
      lines: [...effectLines(kind, effect), ...freedLines(effect)],
      by: by === "" ? t("refunds.list.team") : by,
      at: when(proposedAt),
      reason,
      shopMessage,
      proofs,
      canApprove,
      own: ownProposal(about, correcting, waiting, viewer),
      waitsFor: waitsFor(about, correcting),
    };
  }
  const { options } = correcting;
  if (options.length === 0) {
    return { act: "none", waitsFor: waitsFor(about, correcting), ...(soon === null ? {} : { soon }) };
  }
  const alike = freedAlike(options);
  return {
    act: "propose",
    version,
    choices: options.map(({ kind, effect, needsProof }) => ({
      kind,
      name: t(`differences.correction.kind.${kind}`),
      lines: [...effectLines(kind, effect), ...(alike === null ? freedLines(effect) : [])],
      proof: needsProof ? proofWords([kind]) : null,
    })),
    proof: options.every(({ needsProof }) => needsProof) ? proofWords(options.map(({ kind }) => kind)) : null,
    freed: alike ?? [],
    proofHref,
    withMessage: about === "case",
  };
}
