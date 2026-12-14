"use client";
// S04 / Avis signalé's decision (F08; spec §20; ux §19: the narrower actions panel beside the
// record; T6, T13, T54), on the page's own step (./steps.ts, through ./actions.ts): for an admin, an
// open report's "Décision de modération", "Conserver l’avis" or "Masquer l’avis", each with what it
// does, the reason and "Enregistrer la décision"; for support, why the decision isn't theirs
// (ux §01: hide what the role can't do; the API decides anyway, T6). How the last send ended shows
// above, and focus moves there, or to the field a send lacked. The form posts to the server action
// before the page's scripts run too (T13); what was chosen and typed is the page's own state, kept on
// every failure (`sendWith`) and cleared once the decision is recorded.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import { OUTCOMES, type Missing, type Outcome } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { sendWith } from "../../../catalogue/produits/[id]/flow.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { decisionStep } from "./actions.ts";
import type { DecisionState, Result } from "./steps.ts";

/** The panel saying how the last send ended; none for a send refused for a missing field (said
 * beside the field) or before any send. */
function ResultPanel({
  result,
  reason,
  back,
  doubt,
}: {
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
            {t("reviews.report.back")}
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
          operation="decideStudioReviewReport"
          scope="action"
          roles={result.roles}
          reference={result.reference}
          titleId="result-title"
        >
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("reviews.report.back")}
          </Link>
        </Refused>
      );
  }
}

export function ReviewDecision({
  report,
  open,
  admin,
  back,
  initial,
}: {
  readonly report: string;
  /** The report waits for a decision. */
  readonly open: boolean;
  /** The viewer may decide (an admin, FQ71's rule for decisions). */
  readonly admin: boolean;
  /** The queue's address, with its filters. */
  readonly back: string;
  readonly initial: DecisionState;
}) {
  const [state, act, pending] = useActionState(decisionStep, initial);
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
          result={state.last.result}
          reason={state.last.typed.reason}
          back={back}
          doubt={state.unanswered !== undefined}
        />
      )}
      {!open || ended ? null : admin ? (
        <section className="card stack" aria-labelledby="decision-title">
          <h2 id="decision-title" className="card-lead">
            {t("reviews.report.decisionTitle")}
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
                    <span className="strong block">{t(`reviews.decision.${choice}`)}</span>
                    <span className="secondary block">{t(`reviews.decision.${choice}Help`)}</span>
                  </span>
                </label>
              ))}
              <p className="field-error" role="alert">
                {missing("outcome") ? t("reviews.decision.missingOutcome") : null}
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
            <p className="secondary">{t("reviews.decision.footer")}</p>
            <button type="submit" className="primary wide-button" disabled={pending}>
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
