"use client";
// S04's layout and decision for a reported review (Avis signalé; spec §20) or message (Message
// signalé; spec §19), as handoff 4's part 8 draws it (F22 to F33; ux §19: the narrower actions panel beside the record;
// T6, T13, T54), on the page's own step (./report-steps.ts, through the page's server action): for an
// admin, an open report's "Décision de modération", keep or hide ("Conserver l’avis", "Masquer le
// message"…), each with what it does, the reason and "Enregistrer la décision"; for a message, that it
// decides the message's other open reports too; for support, that the decision is the
// Administration's (ux §01: hide what the role can't do; the API decides anyway, T6). How the last
// send ended shows in the form's card while the form stays, in a card of its own once a decision
// stands, with a reason that wasn't recorded under it; focus moves there, or to the field a send
// lacked. A report gone takes the page's record with it (T7). The form posts to the server action before the page's scripts run too (T13); what was
// chosen and typed is the page's own state, kept on every failure (`sendWith`) and cleared once the
// decision is recorded.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import { OUTCOMES, type Missing, type Outcome } from "../../../../src/review-reports.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import type { StudioOperation } from "../../../../src/roles.ts";
import type { IconName } from "../../../icons.tsx";
import { sendWith } from "../../catalogue/produits/[id]/flow.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { OperatorLine } from "../../viewer-access.tsx";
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

/** The report as the page read it: its head, what was reported, and the report's own card. */
export interface ReportRecord {
  readonly head: ReactNode;
  /** The head once the report is gone: nothing of it stays on the page (T7). */
  readonly goneHead: ReactNode;
  /** What was reported, the page's left column. */
  readonly reported: ReactNode;
  /** Why, by whom and when, over the decision. */
  readonly report: ReactNode;
  /** The decision recorded, once there is one: under how the send ended, above a reason that wasn't. */
  readonly decided: ReactNode;
}

/** How the last send ended, said in the form's own card while the form stays (F25, F32), in a card of
 * its own otherwise (F22, F24, F31); none for a send refused for a missing field (said beside the
 * field) or before any send. A refusal of the role and a report gone are the page's to say, below. */
function ResultCard({
  result,
  inForm,
  doubt,
}: {
  readonly result: Exclude<Result, { readonly kind: "forbidden" | "gone" }>;
  readonly inForm: boolean;
  /** An earlier send still in doubt: a refusal then says it may have been recorded, never that nothing changed. */
  readonly doubt: boolean;
}) {
  const card = (icon: IconName, title: StringKey, body: ReactNode) => (
    <CircleCard id="result-title" icon={icon} tone="neutral" title={t(title)} level={inForm ? 3 : 2} role="alert">
      {body}
    </CircleCard>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "done":
      return (
        <CircleCard
          id="result-title"
          icon="check"
          tone="confirmed"
          title={t("reviews.decision.doneTitle")}
          role="status"
        />
      );
    case "unknown":
      return card("clock", "reviews.decision.unknownTitle", <p>{t("reviews.decision.unknown")}</p>);
    case "conflict":
      return card(
        "info",
        "reviews.decision.conflictTitle",
        <>
          <p>{t("reviews.decision.conflict")}</p>
          {result.uncertain ? <p>{t("reviews.decision.maybeYours")}</p> : null}
        </>,
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t("reviews.decision.failedTitle")}
          level={inForm ? 3 : 2}
          role="alert"
          titleId="result-title"
        >
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

export function ReportFlow({
  kind,
  record,
  action,
  reportId,
  open,
  admin,
  back,
  initial,
}: {
  readonly kind: ReportKind;
  readonly record: ReportRecord;
  /** The page's server action, which runs ./report-steps.ts decide for its kind. */
  readonly action: (previous: unknown, form: FormData) => Promise<DecisionState>;
  readonly reportId: string;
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
  const last = state.last;
  const doubt = state.unanswered !== undefined;
  const wayBack = (
    <Link className="link-button centred-link" href={back} prefetch={false}>
      {t(WORDS[kind].back)}
    </Link>
  );
  // A report gone, or a refusal of the role, ends the step: no form until the page is read again
  // (src/command.ts settlesDoubt), so an earlier send still in doubt is said there.
  if (last?.result.kind === "gone") {
    return (
      <>
        {record.goneHead}
        <CircleCard id="result-title" icon="info" tone="neutral" title={t("reviews.decision.goneTitle")} role="alert">
          <p>{t("reviews.decision.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </CircleCard>
        {wayBack}
      </>
    );
  }
  const refusal = last?.result.kind === "forbidden" ? last.result : null;
  const form = open && admin && refusal === null;
  const result =
    last === undefined || last.result.kind === "forbidden" ? null : (
      <ResultCard result={last.result} inForm={form} doubt={doubt} />
    );

  return (
    <>
      {record.head}
      <div className="recordgrid">
        <div className="stack">{record.reported}</div>
        <div className="stack">
          {record.report}
          {refusal === null ? null : (
            <Refused
              operation={WORDS[kind].operation}
              scope="action"
              roles={refusal.roles}
              reference={refusal.reference}
              titleId="result-title"
            >
              {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
              <Link className="secondary-button" href={back} prefetch={false}>
                {t(WORDS[kind].back)}
              </Link>
            </Refused>
          )}
          {form ? (
            <section className="card stack" aria-labelledby="decision-title">
              <h2 id="decision-title">{t(WORDS[kind].decisionTitle)}</h2>
              {result}
              <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
                <input type="hidden" name="report" value={reportId} />
                <fieldset className="choices" aria-invalid={missing("outcome")}>
                  <legend className="visually-hidden">{t("reviews.decision.outcomeLabel")}</legend>
                  {OUTCOMES.map((choice, index) => (
                    <label key={choice} className="choice helped">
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
                {WORDS[kind].note === null ? null : (
                  <p id="decision-note" className="secondary">
                    {t(WORDS[kind].note)}
                  </p>
                )}
                <OperatorLine operation={WORDS[kind].operation} effect="access.takesEffect" />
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
            result
          )}
          {open && !admin && refusal === null ? (
            <CircleCard id="admin-only" icon="lock" tone="neutral" title={t("cases.actions.adminOnlyTitle")}>
              <p>{t("reviews.decision.adminOnly")}</p>
            </CircleCard>
          ) : null}
          {record.decided}
          {last?.result.kind === "conflict" && last.typed.reason.trim() !== "" ? (
            <section className="card stack internal" aria-labelledby="typed-title">
              <h2 id="typed-title">{t("reviews.decision.typed")}</h2>
              <p className="kept-text">{last.typed.reason}</p>
            </section>
          ) : null}
          {/* The refusal gives its own way back, the only one. */}
          {refusal === null ? wayBack : null}
        </div>
      </div>
    </>
  );
}
