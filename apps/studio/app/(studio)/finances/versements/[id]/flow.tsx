"use client";
// What's to be done about a payout (S11; spec §17; ux §20; studio §9.1, §9.2; T34, T41, T43), beside what's known of
// it: what's wrong and what it means for the shop; then the one next step the API allows, the way to its last look
// before it's sent, or « Vérifier le statut » once it was. What came of asking stands over the form and takes the
// focus. Once the payout is gone, or the role, nothing of it stays on the page (T6, T7).
import { formatDateTime } from "@monbro/domain/format";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { t } from "../../../../../src/strings.ts";
import { useStep } from "../../../../use-step.ts";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { AskedPanel, AskForm } from "../../ask.tsx";
import { askStep } from "./actions.ts";
import type { AskState, Ending } from "./steps.ts";
import { WhatNext } from "./what-next.tsx";

const UNASKED: AskState = {};

/** Whether the partner was asked and answered, so that the form starts empty; else its reason serves again. */
const isDone = (ending: Ending): boolean =>
  ending.kind === "asked" && ending.reply !== "unreachable" && ending.reply !== "asked_recently";

export function PayoutRecord({
  head,
  goneHead,
  record,
  history,
  payoutId,
  trouble,
  sending,
  canCheck,
}: {
  readonly head: ReactNode;
  readonly goneHead: ReactNode;
  readonly record: ReactNode;
  readonly history: ReactNode;
  readonly payoutId: string;
  /** What's wrong with it; null when nothing is. */
  readonly trouble: ReactNode;
  /** The way to its last look before it's sent; null when it can't be. */
  readonly sending: ReactNode;
  readonly canCheck: boolean;
}) {
  const [state, act, pending] = useStep(askStep, UNASKED);
  const { last } = state;
  const shown = useRef<AskState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || last === undefined) return;
    document.getElementById(last.ending.kind === "missing" ? "field-check-reason" : "result-title")?.focus();
  }, [state, last]);
  // How many questions the partner answered: each one starts the form anew (adjusted during render, React's own
  // pattern).
  const [{ seen, done }, setDone] = useState({ seen: state, done: 0 });
  if (seen !== state) setDone({ seen: state, done: last !== undefined && isDone(last.ending) ? done + 1 : done });

  if (last?.ending.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation="reconcileStudioPayout"
          scope="action"
          roles={last.ending.roles}
          reference={last.ending.reference}
          titleId="result-title"
        />
      </>
    );
  }
  if (last?.ending.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("payouts.page.notFoundTitle")} role="alert" titleId="result-title">
          <p>{t("payouts.page.notFound")}</p>
        </StatusPanel>
      </>
    );
  }
  const panel = last === undefined ? null : <EndingPanel ending={last.ending} explained={trouble !== null} />;
  const aside = trouble !== null || sending !== null || canCheck || panel !== null;
  return (
    <>
      {head}
      <div className={aside ? "record" : "stack"}>
        {/* What to do comes first, also where it stands under the head (below 1024 points). */}
        {aside ? (
          <div className="record-actions stack">
            {trouble}
            {panel}
            {sending}
            {canCheck ? (
              <AskForm
                key={done}
                action={act}
                onSubmit={sendWith(act)}
                about={t("payouts.check.about")}
                hidden={<input type="hidden" name="payout" value={payoutId} />}
                kept={last === undefined || isDone(last.ending) ? "" : last.reason}
                lacking={last?.ending.kind === "missing"}
                pending={pending}
                sending={pending}
              />
            ) : null}
          </div>
        ) : null}
        <div className="record-main">{record}</div>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}

function EndingPanel({ ending, explained }: { readonly ending: Ending; readonly explained: boolean }) {
  switch (ending.kind) {
    case "asked":
      return (
        <AskedPanel
          reply={ending.reply}
          said={ending.said}
          confirmed={ending.state === "paid"}
          nothingToAsk={t("payouts.check.nothingToAskBody")}
          whatNext={
            explained ? null : <WhatNext {...ending} when={(at) => formatDateTime(at, { now: ending.serverTime })} />
          }
        />
      );
    case "noAnswer":
      return (
        <StatusPanel tone="critical" title={t("payments.check.failedTitle")} role="alert" titleId="result-title">
          <p>{t("payouts.check.failed")}</p>
          <p>{t("common.help")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel tone="critical" title={t("payments.check.failedTitle")} role="alert" titleId="result-title">
          <p>{t("common.notTaken")}</p>
          <p className="secondary">{t("common.reference", { reference: ending.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    default:
      return null;
  }
}
