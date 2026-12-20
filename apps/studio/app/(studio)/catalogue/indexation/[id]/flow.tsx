"use client";
// S02 / Indexation / Échec's retry and its steps (handoff 4's F25; ai §16.2, §17; T6, T51, T54),
// beside the failed job, on the page's own step (./steps.ts, through ./actions.ts):
// - the form: what a retry does, F25's "Motif" (kept in the job's history), "Relancer", and F25's
//   note that a stopped inference keeps the job queued without calling the model; the access card
//   ("Accès à la décision") under it, as beside every command that keeps a reason;
// - the retry made: "Job remis dans la file", pending or suspended as the retry's answer said; the
//   page, read again, shows the job as it is now;
// - a job no longer failed (meanwhile, perhaps by the operator's own attempt that got no answer),
//   whether the API said so (STATE_CONFLICT) or the page, read again after a send, shows it; and the
//   refused state (F47): built from components.
// What was typed is the form's own state, kept on every failure (`sendWith`). Focus moves to the
// panel's title when the step changes, to how the last send ended when the form stays, or to the
// reason when a send lacked it. Enter in the reason makes a new line: only the button retries.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import type { StudioRole } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { AccessCard } from "../../../access.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { sendWith } from "../../produits/[id]/flow.tsx";
import { retryStep } from "./actions.ts";
import type { Result, RetryState } from "./steps.ts";

/** The job as the page read it, only what the form needs (T9). */
export interface RetryJob {
  readonly id: string;
  readonly version: number;
  /** Failed, so it may be retried: otherwise no form, though a retry's outcome stays shown once the
   * page, read again, shows the job back in the queue. */
  readonly failed: boolean;
}

const LIST = "/catalogue/indexation";

/** What the retry made, by the state its answer gave. */
const DONE = {
  pending: "indexing.retry.donePending",
  suspended: "indexing.retry.doneSuspended",
  unknown: "indexing.retry.done",
} as const;

export function RetryFlow({
  job,
  roles,
  initial,
}: {
  readonly job: RetryJob;
  readonly roles: readonly StudioRole[] | null;
  readonly initial: RetryState;
}) {
  const [state, act, pending] = useActionState(retryStep, initial);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    // The page's first state is announced by its own title; focus moves only after a step.
    const before = shown.current;
    shown.current = state.view;
    if (before === null) return;
    if (before !== state.view) {
      document.getElementById("retry-title")?.focus();
      return;
    }
    if (state.view !== "form" || state.last === undefined) return;
    document.getElementById(state.last.result.kind === "missing" ? "field-reason" : "result-title")?.focus();
  }, [state]);

  if (state.view === "refused") {
    return (
      <div className="stack">
        <Refused
          operation="retryStudioIndexingJob"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="retry-title"
        >
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("indexing.job.back")}
          </Link>
        </Refused>
      </div>
    );
  }
  if (state.view === "done") {
    return (
      <div className="stack">
        <StatusPanel tone="neutral" role="status" titleId="retry-title" title={t("indexing.retry.doneTitle")}>
          <p>{t(DONE[state.state ?? "unknown"])}</p>
        </StatusPanel>
        {state.state === "suspended" ? null : <RetryNote />}
      </div>
    );
  }
  if (state.view === "decided") {
    return (
      <div className="stack">
        <StatusPanel tone="neutral" role="status" titleId="retry-title" title={t("indexing.retry.decidedTitle")}>
          <p>{t("indexing.retry.decided")}</p>
          {state.uncertain === true ? <p className="strong">{t("indexing.retry.maybeYours")}</p> : null}
        </StatusPanel>
      </div>
    );
  }
  if (!job.failed) {
    // Read again after a send (a version changed meanwhile, or the page read again with an attempt in
    // doubt): the job isn't failed any more, so no form; say so where the send's result would be, and
    // that an attempt in doubt may be what moved it.
    if (state.last === undefined && state.unanswered === undefined) return null;
    return (
      <div className="stack">
        <StatusPanel tone="neutral" role="status" titleId="result-title" title={t("indexing.retry.decidedTitle")}>
          <p>{t("indexing.retry.decided")}</p>
          {state.unanswered === undefined ? null : <p className="strong">{t("indexing.retry.maybeYours")}</p>}
        </StatusPanel>
      </div>
    );
  }
  return <FormView key={job.id} state={state} job={job} roles={roles} act={act} pending={pending} />;
}

function FormView({
  state,
  job,
  roles,
  act,
  pending,
}: {
  readonly state: Extract<RetryState, { view: "form" }>;
  readonly job: RetryJob;
  readonly roles: readonly StudioRole[] | null;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
}) {
  const [reason, setReason] = useState(() => state.last?.typed.reason ?? "");
  const [touched, setTouched] = useState(false);
  const result = state.last?.result;
  // A job gone ends the form: nothing more is sent until the page is read again.
  const ended = result?.kind === "gone";
  // A reason missing stays said until one is typed; a reason the API refused, until it's changed.
  const refusedReason = result?.kind === "refusedReason" && reason === state.last?.typed.reason;
  const invalid = refusedReason || (reason.trim() === "" && (touched || result?.kind === "missing"));
  return (
    <div className="stack">
      {result === undefined ? null : <ResultPanel result={result} doubt={state.unanswered !== undefined} />}
      <form action={act} onSubmit={sendWith(act)} className="card stack" aria-labelledby="retry-title" noValidate>
        <input type="hidden" name="job" value={job.id} />
        <input type="hidden" name="version" value={String(job.version)} />
        <h2 id="retry-title" tabIndex={-1}>
          {t("indexing.retry.title")}
        </h2>
        <p>{t("indexing.retry.intro")}</p>
        <div className="decision">
          <ReasonField
            label={t("indexing.retry.reason")}
            help={t("indexing.retry.reasonHelp")}
            missing={t(refusedReason ? "indexing.retry.refusedReason" : "indexing.retry.missingReason")}
            placeholder={t("indexing.retry.reasonPlaceholder")}
            value={reason}
            required
            invalid={invalid}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        {state.unanswered !== undefined && result?.kind !== "unknown" ? (
          <p className="strong" role="status">
            {t("indexing.retry.maybeDone")}
          </p>
        ) : null}
        <button type="submit" className="primary wide-button" disabled={pending || ended}>
          {pending ? t("indexing.retry.sending") : t("indexing.retry.submit")}
        </button>
        <p className="secondary">{t("indexing.retry.note")}</p>
      </form>
      <AccessCard operation="retryStudioIndexingJob" roles={roles} />
    </div>
  );
}

/** How the last send ended, above the form: nothing for a reason it lacked, which is said at its field. */
function ResultPanel({ result, doubt }: { readonly result: Result; readonly doubt: boolean }) {
  switch (result.kind) {
    case "missing":
      return null;
    case "unknown":
      return (
        <StatusPanel tone="critical" role="alert" titleId="result-title" title={t("indexing.retry.unknownTitle")}>
          <p>{t("indexing.retry.unknown")}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("indexing.retry.changedTitle")}>
          <p>{t("indexing.retry.changed")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("indexing.retry.goneTitle")}>
          <p>{t("indexing.job.notFound")}</p>
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("indexing.job.back")}
          </Link>
        </StatusPanel>
      );
    case "refused":
    case "refusedReason":
      return (
        <StatusPanel tone="critical" role="alert" titleId="result-title" title={t("indexing.retry.failedTitle")}>
          {/* With an attempt still in doubt, nothing says it wasn't made: the line by the button says it may have been. */}
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** F25's note, once the job is back in the queue: a stopped inference keeps it there. */
function RetryNote() {
  return (
    <section className="panel status neutral with-icon">
      <Icon name="info" />
      <p>{t("indexing.retry.note")}</p>
    </section>
  );
}
