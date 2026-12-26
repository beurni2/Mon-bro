// What the page that corrects Mon Bro's accounts has to show (S12, S07; spec §16, §17; FQ127; T38, T41, T43), made on
// Studio's server from what the API says is open now: a correction that waits for somebody else comes first; then those
// that may be proposed; else nothing, and what's waited for. Words and whole sums alone reach the browser.
import {
  effectLines,
  freedAlike,
  freedLines,
  proposedIn,
  type Correcting,
  type CorrectionKind,
} from "../../../../src/corrections.ts";
import { payoutHref } from "../../../../src/payouts.ts";
import { refundHref } from "../../../../src/refunds.ts";
import { t } from "../../../../src/strings.ts";

/** One correction offered: what happened, and what it would change. */
export interface Choice {
  readonly kind: CorrectionKind;
  readonly name: string;
  readonly lines: readonly string[];
  /** The partner's written answer has to be attached first. */
  readonly needsProof: boolean;
}
/** The refund or the payout the partner has to answer about first. */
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
      /** What each of them would free, when it's the same for all. */
      readonly freed: readonly string[];
      /** Where the partner's written answer is attached. */
      readonly proofHref: string;
      /** Whether the shop reads a message once it's approved. */
      readonly withShop: boolean;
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
      /** What has to come first, whoever proposed it; null when nothing does. */
      readonly waitsFor: WaitsFor | null;
    }
  | { readonly act: "giveBack"; readonly version: number; readonly amount: string }
  /** Nothing to do now: no correction, or, on « Rendre cet argent », no money to give back. */
  | { readonly act: "none"; readonly waitsFor: WaitsFor | null; readonly giveBack?: true };

export function waitsFor({ waitsFor: wait }: Correcting): WaitsFor | null {
  if (wait === null) return null;
  const { id, reference } = wait;
  return wait.kind === "refund"
    ? {
        said: t("corrections.record.waitsRefund", { reference }),
        href: refundHref(id),
        open: t("payouts.held.openRefund", { reference }),
      }
    : {
        said: t("corrections.record.waitsPayout", { reference }),
        href: payoutHref(id),
        open: t("differences.page.openPayout", { reference }),
      };
}

/** What's to be done about the corrections of a record at `version`. */
export function correctionJob(
  correcting: Correcting,
  {
    version,
    proofs,
    proofHref,
    withShop,
    when,
  }: {
    readonly version: number;
    /** Whether proofs are attached to the record. */
    readonly proofs: boolean;
    readonly proofHref: string;
    readonly withShop: boolean;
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
      waitsFor: waitsFor(correcting),
    };
  }
  const { options } = correcting;
  if (options.length === 0) return { act: "none", waitsFor: waitsFor(correcting) };
  const alike = freedAlike(options);
  return {
    act: "propose",
    version,
    choices: options.map(({ kind, effect, needsProof }) => ({
      kind,
      name: t(`differences.correction.kind.${kind}`),
      lines: [...effectLines(kind, effect), ...(alike === null ? freedLines(effect) : [])],
      needsProof,
    })),
    freed: alike ?? [],
    proofHref,
    withShop,
  };
}
