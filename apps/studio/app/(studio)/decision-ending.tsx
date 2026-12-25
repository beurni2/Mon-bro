// How a decision's last send ended (studio §15), over the actions and beside what was typed: no
// answer, so it may have been recorded; the record changed or decided meanwhile, with the words typed
// when they can't be sent any more; or a refusal, with its reference. An earlier send still in doubt
// is said under any of them (T54).
import type { ReactNode } from "react";

import { t, type StringKey } from "../../src/strings.ts";
import { StatusPanel } from "./status.tsx";

/** Why a send didn't go through. */
export type DecisionProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "changed" };

/** A send's own words: perhaps recorded, for want of an answer; or not recorded. */
export interface Words {
  readonly unknownTitle: StringKey;
  readonly unknown: StringKey;
  readonly refusedTitle: StringKey;
}
const DECIDING: Words = {
  unknownTitle: "review.unknownTitle",
  unknown: "review.unknown",
  refusedTitle: "review.refusedTitle",
};
const ASKING: Words = {
  unknownTitle: "review.askUnknownTitle",
  unknown: "review.askUnknown",
  refusedTitle: "review.askRefusedTitle",
};

export function DecisionEnding({
  problem,
  conflict,
  asking,
  words = asking ? ASKING : DECIDING,
  doubt,
  changedTitle,
  changed,
  typed,
}: {
  readonly problem: DecisionProblem | undefined;
  /** The record takes no decision now: another was recorded, or it changed under this one. */
  readonly conflict: "decided" | "changed" | null;
  /** A question to its sender, which is no decision. */
  readonly asking: boolean;
  /** What the send is called, when it's neither a decision nor a question. */
  readonly words?: Words;
  /** An earlier send got no answer. */
  readonly doubt: boolean;
  readonly changedTitle: string;
  /** What the page did about a record that changed and still waits. */
  readonly changed: ReactNode;
  /** The words typed. */
  readonly typed: readonly string[];
}) {
  const earlier = doubt ? <p className="strong">{t("common.earlier")}</p> : null;
  if (conflict !== null) {
    const kept = typed.map((text) => text.trim()).filter((text) => text !== "");
    return (
      <StatusPanel
        tone="neutral"
        title={conflict === "decided" ? t("review.decidedTitle") : changedTitle}
        level={3}
        role="alert"
        titleId="result-title"
      >
        <p>{t(doubt ? "review.maybeYours" : "review.notSaved")}</p>
        {kept.length === 0 ? null : (
          <div>
            <h4>{t(doubt ? "review.typedInDoubt" : "review.typed")}</h4>
            {kept.map((text, index) => (
              <p key={index} className="kept-text">
                {text}
              </p>
            ))}
          </div>
        )}
      </StatusPanel>
    );
  }
  switch (problem?.kind) {
    case undefined:
      return earlier;
    case "unreachable":
      return (
        <StatusPanel tone="neutral" title={t(words.unknownTitle)} level={3} role="alert" titleId="result-title">
          <p>{t(words.unknown)}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel tone="neutral" title={changedTitle} level={3} role="alert" titleId="result-title">
          {changed}
          {earlier}
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : words.refusedTitle)}
          level={3}
          role="alert"
          titleId="result-title"
        >
          {/* The earlier send may be another action's: only this one is known not to have gone. */}
          {earlier ?? <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}
