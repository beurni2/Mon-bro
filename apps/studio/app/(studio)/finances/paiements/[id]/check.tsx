"use client";
// What's to be done about a payment (S09; ux §19; studio §9.2; T34, T41), beside what's known of it: what's
// wrong, what it means for the buyer and who acts next, then « Vérifier le statut » while the API allows it,
// with what it does and what it never does. What came of asking stands over the button and takes the focus.
// Once the payment is gone, nothing of it stays on the page (T7).
import { useEffect, useRef, type ReactNode } from "react";

import { partnerWords } from "../../../../../src/payments.ts";
import { t } from "../../../../../src/strings.ts";
import { Doing } from "../../../../interrupted.tsx";
import { useStep } from "../../../../use-step.ts";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { checkStep } from "./actions.ts";
import type { CheckState, Ending } from "./steps.ts";

const UNASKED: CheckState = {};

export function PaymentRecord({
  head,
  goneHead,
  record,
  history,
  paymentId,
  trouble,
  troubled,
  canCheck,
}: {
  readonly head: ReactNode;
  readonly goneHead: ReactNode;
  readonly record: ReactNode;
  readonly history: ReactNode;
  readonly paymentId: string;
  /** What's wrong with it, when something is (`troubled`). */
  readonly trouble: ReactNode;
  readonly troubled: boolean;
  readonly canCheck: boolean;
}) {
  const [state, act, pending] = useStep(checkStep, UNASKED);
  const shown = useRef<CheckState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before !== null && state.last !== undefined) document.getElementById("result-title")?.focus();
  }, [state]);

  const last = state.last;
  // Asking and reading take the same roles: refused one, the operator may no longer read the payment (T6).
  if (last?.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation="checkStudioPayment"
          scope="action"
          roles={last.roles}
          reference={last.reference}
          titleId="result-title"
        />
      </>
    );
  }
  if (last?.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("payments.page.notFoundTitle")} role="alert" titleId="result-title">
          <p>{t("payments.page.notFound")}</p>
        </StatusPanel>
      </>
    );
  }
  const aside = troubled || canCheck || last !== undefined;
  return (
    <>
      {head}
      <div className={aside ? "record" : "stack"}>
        {/* What to do comes first, also where it stands under the head (below 1024 points). */}
        {aside ? (
          <div className="record-actions stack">
            {troubled ? trouble : null}
            {last === undefined ? null : <EndingPanel ending={last} />}
            {canCheck ? (
              <form action={act} onSubmit={sendWith(act)} className="stack" aria-labelledby="ask-title">
                <h2 id="ask-title">{t("payments.check.title")}</h2>
                <p>{t("payments.check.about")}</p>
                <input type="hidden" name="payment" value={paymentId} />
                <button type="submit" className="primary" disabled={pending}>
                  <Doing pending={pending} busy={t("payments.check.asking")}>
                    {t("payments.check.submit")}
                  </Doing>
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
        <div className="record-main">{record}</div>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}

function EndingPanel({ ending }: { readonly ending: Exclude<Ending, { readonly kind: "gone" | "forbidden" }> }) {
  const said = (tone: "neutral" | "confirmed" | "critical", title: string, ...lines: string[]) => (
    <StatusPanel tone={tone} title={title} role={tone === "critical" ? "alert" : "status"} titleId="result-title">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </StatusPanel>
  );
  if (ending.kind === "asked") {
    switch (ending.reply) {
      case "answered":
        return said(
          // Green once the payment itself is confirmed: the partner's word alone may be about another sum, or
          // a debit nobody asked for (T34).
          ending.state === "confirmed" ? "confirmed" : "neutral",
          ending.said === null
            ? t("payments.check.answered")
            : t("payments.check.answeredSaid", { said: partnerWords(ending.said) }),
        );
      case "unreachable":
        return said("neutral", t("payments.check.unreachable"), t("payments.check.unreachableBody"));
      case "asked_recently":
        return said("neutral", t("payments.check.asked_recently"), t("payments.check.askedRecentlyBody"));
      case "nothing_to_ask":
        return said("neutral", t("payments.check.nothing_to_ask"), t("payments.check.nothingToAskBody"));
    }
  }
  switch (ending.kind) {
    case "noAnswer":
      return said("critical", t("payments.check.failedTitle"), t("payments.check.failed"), t("common.help"));
    case "refused":
      return said(
        "critical",
        t("payments.check.failedTitle"),
        t("common.notTaken"),
        t("common.reference", { reference: ending.reference }),
        t("common.help"),
      );
  }
}
