"use client";
// S04's decision on a reported review (Avis signalé, F08; spec §20) or message (Message signalé,
// built from F08's components; spec §19) (ux §19: the narrower actions panel beside the record; T6,
// T13, T54), on the page's own step (./report-steps.ts, through the page's server action): for an
// admin, an open report's "Décision de modération", keep or hide ("Conserver l’avis", "Masquer le
// message"…), each with what it does, the reason and "Enregistrer la décision"; for a message, that it
// decides the message's other open reports too; for support, why the decision isn't theirs
// (ux §01: hide what the role can't do; the API decides anyway, T6). How the last send ended shows
// above, and focus moves there, or to the field a send lacked. The form posts to the server action
// before the page's scripts run too (T13); what was chosen and typed is the page's own state, kept on
// every failure (`sendWith`) and cleared once the decision is recorded.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import { OUTCOMES, type Missing, type Outcome } from "../../../src/review-reports.ts";
import { t, type StringKey } from "../../../src/strings.ts";
import type { StudioOperation } from "../../../src/roles.ts";
import { Icon } from "../../icons.tsx";
import { sendWith } from "../catalogue/produits/[id]/flow.tsx";
import { ReasonField } from "../reason-field.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import type { DecisionState, ReportKind, Result } from "./report-steps.ts";

/** Each kind's own words, and the operation a refusal names. */
const WORDS = {
  review: {
    kept: "reviews.decision.kept",
    keptHelp: "reviews.decision.keptHelp",
    hidden: "reviews.decision.hidden",
    hiddenHelp: "reviews.decision.hiddenHelp",
    missingOutcome: "reviews.decision.missingOutcome",
    decisionTitle: "reviews.report.decisionTitle",
    back: "reviews.report.back",
    note: null,
    operation: "decideStudioReviewReport",
  },
  message: {
    kept: "messages.decision.kept",
    keptHelp: "messages.decision.keptHelp",
    hidden: "messages.decision.hidden",
    hiddenHelp: "messages.decision.hiddenHelp",
    missingOutcome: "messages.decision.missingOutcome",
    decisionTitle: "messages.report.decisionTitle",
    back: "messages.report.back",
    note: "messages.decision.everyReport",
    operation: "decideStudioMessageReport",
  },
} as const satisfies Readonly<
  Record<
    ReportKind,
    Readonly<
      Record<"kept" | "keptHelp" | "hidden" | "hiddenHelp" | "missingOutcome" | "decisionTitle" | "back", StringKey>
    > & {
      readonly note: StringKey | null;
      readonly operation: StudioOperation;
    }
  >
>;

/** The panel saying how the last send ended; none for a send refused for a missing field (said
 * beside the field) or before any send. */
function ResultPanel({
  kind,
  result,
  reason,
  back,
  doubt,
}: {
  readonly kind: ReportKind;
  readonly result: Result;
  readonly reason: string;
  readonly back: string;
  /** An earlier send still in doubt: a refusal then says it may have been recorded, never that nothing changed. */
  readonly doubt: boolean;
}) {
  const panel = (tone: "neutral" | "critical", title: string, body: ReactNode, role: "status" | "alert") => (
    <StatusPanel tone={tone} title={title} role={role} titleId="result-title">
      {body}
    </StatusPanel>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "done":
      return panel("neutral", t("reviews.decision.doneTitle"), null, "status");
    case "unknown":
      return panel("critical", t("reviews.decision.unknownTitle"), <p>{t("reviews.decision.unknown")}</p>, "alert");
    case "conflict":
      return panel(
        "neutral",
        t("reviews.decision.conflictTitle"),
        <>
          <p>{t("reviews.decision.conflict")}</p>
          {result.uncertain ? <p>{t("reviews.decision.maybeYours")}</p> : null}
          {reason.trim() === "" ? null : (
            <div className="said">
              <h3 className="secondary">{t("reviews.decision.typed")}</h3>
              <p className="kept-text">{reason}</p>
            </div>
          )}
        </>,
        "alert",
      );
    case "gone":
      return panel(
        "neutral",
        t("reviews.decision.goneTitle"),
        <>
          <p>{t("reviews.decision.gone")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t(WORDS[kind].back)}
          </Link>
        </>,
        "alert",
      );
    case "refused":
      return panel(
        "critical",
        t("reviews.decision.failedTitle"),
        <>
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </>,
        "alert",
      );
    case "forbidden":
      return (
        <Refused
          operation={WORDS[kind].operation}
          scope="action"
          roles={result.roles}
          reference={result.reference}
          titleId="result-title"
        >
          <Link className="secondary-button" href={back} prefetch={false}>
            {t(WORDS[kind].back)}
          </Link>
        </Refused>
      );
  }
}

export function ReportDecision({
  kind,
  action,
  report,
  open,
  admin,
  back,
  initial,
}: {
  readonly kind: ReportKind;
  /** The page's server action, which runs ./report-steps.ts decide for its kind. */
  readonly action: (previous: unknown, form: FormData) => Promise<DecisionState>;
  readonly report: string;
  /** The report waits for a decision. */
  readonly open: boolean;
  /** The viewer may decide (an admin, FQ71's rule for decisions). */
  readonly admin: boolean;
  /** The queue's address, with its filters. */
  readonly back: string;
  readonly initial: DecisionState;
}) {
  const [state, act, pending] = useActionState(action, initial);
  // What was chosen and typed, kept when the send didn't go through; a decision recorded starts the
  // form empty, also when the page was answered before its scripts ran.
  const typed = state.last !== undefined && state.last.result.kind !== "done" ? state.last.typed : null;
  const [outcome, setOutcome] = useState<Outcome | null>(() => typed?.outcome ?? null);
  const [reason, setReason] = useState(() => typed?.reason ?? "");

  // A decision recorded clears the form (adjusting state during render, React's own pattern, so the
  // page never shows a stale field).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.last?.result.kind === "done") {
      setOutcome(null);
      setReason("");
    }
  }

  const shown = useRef<DecisionState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const result = state.last.result;
    // A choice missing: the first choice, whose group's name and error the screen reader reads, and
    // whose focus a sighted keyboard user sees.
    const target =
      result.kind !== "missing" ? "result-title" : result.fields.includes("outcome") ? "field-outcome" : "field-reason";
    document.getElementById(target)?.focus();
  }, [state]);

  const missing = (field: Missing): boolean =>
    state.last?.result.kind === "missing" && state.last.result.fields.includes(field);
  // A refusal of the role, or a report gone, ends the step: the form isn't offered again until the
  // page is read again (src/command.ts settlesDoubt).
  const ended = state.last?.result.kind === "forbidden" || state.last?.result.kind === "gone";

  return (
    <>
      {state.last === undefined ? null : (
        <ResultPanel
          kind={kind}
          result={state.last.result}
          reason={state.last.typed.reason}
          back={back}
          doubt={state.unanswered !== undefined}
        />
      )}
      {!open || ended ? null : admin ? (
        <section className="card stack" aria-labelledby="decision-title">
          <h2 id="decision-title" className="card-lead">
            {t(WORDS[kind].decisionTitle)}
          </h2>
          <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
            <input type="hidden" name="report" value={report} />
            <fieldset className="choices" aria-invalid={missing("outcome")}>
              <legend className="visually-hidden">{t("reviews.decision.outcomeLabel")}</legend>
              {OUTCOMES.map((choice, index) => (
                <label key={choice} className="choice">
                  <input
                    type="radio"
                    name="outcome"
                    {...(index === 0 ? { id: "field-outcome" } : {})}
                    value={choice}
                    checked={outcome === choice}
                    onChange={() => {
                      setOutcome(choice);
                    }}
                  />
                  <span>
                    <span className="strong block">{t(WORDS[kind][choice])}</span>
                    <span className="secondary block">{t(WORDS[kind][`${choice}Help`])}</span>
                  </span>
                </label>
              ))}
              <p className="field-error" role="alert">
                {missing("outcome") ? t(WORDS[kind].missingOutcome) : null}
              </p>
            </fieldset>
            <ReasonField
              label={t("reviews.decision.reasonLabel")}
              help={t("reviews.decision.reasonHelp")}
              missing={t("reviews.decision.missingReason")}
              placeholder=""
              value={reason}
              required
              invalid={missing("reason")}
              onChange={setReason}
              onBlur={() => undefined}
            />
            {WORDS[kind].note === null ? null : <p id="decision-note">{t(WORDS[kind].note)}</p>}
            <p className="secondary">{t("reviews.decision.footer")}</p>
            <button
              type="submit"
              className="primary wide-button"
              disabled={pending}
              aria-describedby={WORDS[kind].note === null ? undefined : "decision-note"}
            >
              {pending ? t("reviews.decision.sending") : t("reviews.decision.submit")}
            </button>
          </form>
        </section>
      ) : (
        <p className="notice inline-icon">
          <Icon name="info" />
          <span>{t("reviews.decision.adminOnly")}</span>
        </p>
      )}
    </>
  );
}
