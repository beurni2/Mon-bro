"use client";
// What can be done with a job (studio §4.4, §6.4; ai §16.2, §17; T6, T51, T54): retry it when it failed,
// the reason asked in place, or open its product. "Relancer" posts to ./steps.ts, through ./actions.ts,
// and how it ended stands over the actions: retried, and whether it waits its turn or indexing's return,
// as the answer said; no answer, so it may have been, and its retry with nothing changed gets the first
// receipt; changed meanwhile, the job read again and the reason kept; no longer failed, perhaps by the
// operator's own attempt; gone; or refused. The reason typed is the form's own state, kept on every
// failure (`sendWith`). Focus moves to how the send ended, or to the reason when it lacked one or the
// API refused it.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { cleanReason } from "../../../../../../src/command.ts";
import { t } from "../../../../../../src/strings.ts";
import { Icon } from "../../../../../icons.tsx";
import { useStep } from "../../../../../use-step.ts";
import { ActionRow } from "../../../../action-row.tsx";
import { PressKey } from "../../../../press-key.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { sendWith } from "../../../../send-with.ts";
import { StatusPanel } from "../../../../status.tsx";
import { OperatorLine } from "../../../../viewer-access.tsx";
import { retryStep } from "./actions.ts";
import type { RetryState } from "./steps.ts";
import { Doing } from "../../../../../interrupted.tsx";

const LIST = "/reglages/ia/indexation";

export function JobActions({
  job,
  product,
  canRetry,
  initial,
}: {
  /** The job as the page read it, only what the form needs (T9). */
  readonly job: { readonly id: string; readonly version: number; readonly failed: boolean };
  /** The product's page. */
  readonly product: string;
  readonly canRetry: boolean;
  readonly initial: RetryState;
}) {
  const [state, act, pending] = useStep(retryStep, initial);
  const last = state.view === "form" ? state.last : undefined;
  const [reason, setReason] = useState(last?.typed.reason ?? "");
  const [touched, setTouched] = useState(false);
  // A form sent before the page's scripts ran comes back with how it ended: open on it.
  const [open, setOpen] = useState(last !== undefined);
  const shown = useRef<RetryState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || before === state) return;
    // The button pressed was disabled while the step ran, so focus would be lost (T51).
    const kind = state.view === "form" ? state.last?.result.kind : undefined;
    document.getElementById(kind === "missing" || kind === "refusedReason" ? "field-reason" : "result-title")?.focus();
  }, [state]);

  const result = last?.result;
  const sent = state.view !== "form" || result !== undefined;
  const offered = canRetry && job.failed && state.view === "form" && result?.kind !== "gone";
  const refusedReason = result?.kind === "refusedReason" && reason === last?.typed.reason;
  const invalid = refusedReason || (cleanReason(reason) === null && (touched || result?.kind === "missing"));
  return (
    <section className="record-actions" aria-labelledby="actions-title">
      <h2 id="actions-title">{t("review.actions")}</h2>
      {sent ? <Ending state={state} failed={job.failed} /> : null}
      <div>
        {offered ? (
          <ActionRow group="job" title={t("indexing.retry.title")} open={open} onOpen={setOpen}>
            <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
              <PressKey />
              <input type="hidden" name="job" value={job.id} />
              <input type="hidden" name="version" value={String(job.version)} />
              <p>{t("indexing.retry.intro")}</p>
              <ReasonField
                label={t("indexing.retry.reason")}
                help={t("indexing.retry.reasonHelp")}
                missing={t(refusedReason ? "indexing.retry.refusedReason" : "indexing.retry.missingReason")}
                value={reason}
                required
                invalid={invalid}
                onChange={setReason}
                onBlur={() => {
                  setTouched(true);
                }}
              />
              <OperatorLine operation="retryStudioIndexingJob" />
              <button type="submit" className="primary" disabled={pending}>
                <Doing pending={pending} busy={t("indexing.retry.sending")}>
                  {t("indexing.retry.title")}
                </Doing>
              </button>
            </form>
          </ActionRow>
        ) : null}
        <ul className="action-list">
          <li>
            <Link className="action-link" href={product} prefetch={false}>
              {t("indexing.job.product")}
              <Icon name="chevron" />
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}

/** How the last send ended, over the actions; a reason it lacked is said at its field, with an earlier
 * attempt still in doubt. */
function Ending({ state, failed }: { readonly state: RetryState; readonly failed: boolean }) {
  switch (state.view) {
    case "refused":
      return (
        <Refused
          operation="retryStudioIndexingJob"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="result-title"
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("indexing.job.back")}
          </Link>
        </Refused>
      );
    case "done":
      return (
        <StatusPanel
          tone="confirmed"
          level={3}
          role="status"
          titleId="result-title"
          title={t("indexing.retry.doneTitle")}
        >
          {/* As the retry's answer said; nothing when Studio couldn't read it: the page shows it. */}
          {state.state === undefined ? null : (
            <p>{t(state.state === "suspended" ? "indexing.retry.doneSuspended" : "indexing.retry.donePending")}</p>
          )}
        </StatusPanel>
      );
    case "decided":
      return <Already uncertain={state.uncertain === true} />;
    case "form": {
      const doubt = state.unanswered !== undefined;
      // Read again after a send, and failed no more: by the attempt in doubt, or by someone else.
      if (!failed) return <Already uncertain={doubt} />;
      return <FormEnding state={state} doubt={doubt} />;
    }
  }
}

function Already({ uncertain }: { readonly uncertain: boolean }) {
  return (
    <StatusPanel tone="neutral" level={3} role="status" titleId="result-title" title={t("indexing.retry.decidedTitle")}>
      <p>{t("indexing.retry.decided")}</p>
      {uncertain ? <p className="strong">{t("indexing.retry.maybeYours")}</p> : null}
    </StatusPanel>
  );
}

function FormEnding({
  state,
  doubt,
}: {
  readonly state: Extract<RetryState, { view: "form" }>;
  readonly doubt: boolean;
}) {
  const earlier = doubt ? <p className="strong">{t("common.earlier")}</p> : null;
  const result = state.last?.result;
  switch (result?.kind) {
    case undefined:
    case "missing":
      return earlier;
    case "unknown":
      return (
        <StatusPanel
          tone="neutral"
          level={3}
          role="alert"
          titleId="result-title"
          title={t("indexing.retry.unknownTitle")}
        >
          <p>{t("indexing.retry.unknown")}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel
          tone="neutral"
          level={3}
          role="alert"
          titleId="result-title"
          title={t("indexing.retry.changedTitle")}
        >
          <p>{t("indexing.retry.changed")}</p>
          {earlier}
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel
          tone="neutral"
          level={3}
          role="alert"
          titleId="result-title"
          title={t("indexing.job.notFoundTitle")}
        >
          <p>{t("indexing.job.notFound")}</p>
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("indexing.job.back")}
          </Link>
        </StatusPanel>
      );
    case "refused":
    case "refusedReason":
      return (
        <StatusPanel
          tone="critical"
          level={3}
          role="alert"
          titleId="result-title"
          title={t(doubt ? "indexing.retry.notTakenTitle" : "indexing.retry.failedTitle")}
        >
          {/* With an attempt still in doubt, nothing says the job wasn't retried. */}
          {earlier ?? <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}
