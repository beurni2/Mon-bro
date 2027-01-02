"use client";
// S04's decision on a reported review (Avis signalé; spec §20), message (Message signalé; spec §19;
// studio §8.4, §12 FS-05) or shop's own details (Détails signalés; ADR-092; T6, T13, T54), and S05's on a reported
// Plan d'achat (ADR-116), on the page's own step (./report-steps.ts, through the page's server action). What was reported and why, then "Décision" beside it from 1024 points and
// under it below. For an admin, an open report's choice, keep or hide, each with what it means for
// those who read it, and the reason; then the decision to check before it's sent
// (../../decision-review.tsx), for a message or a shop's details with the other open reports it settles too. For
// support, whose the decision is (the API decides anyway, T6). How the last send ended shows over
// the form while it stays, and in its place once a decision stands, with the reason typed under it,
// said not recorded only when no send is in doubt; focus moves there, or to the field a send lacked. A
// report gone takes the page's record with it (T7). The form posts to the server action before the
// page's scripts run too (T13); what was chosen and typed is the page's own state, kept on every
// failure (`sendWith`) and cleared once the decision is recorded.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { decisionStepOf } from "../../../../src/decision.ts";
import { OUTCOMES, type Missing, type Outcome } from "../../../../src/review-reports.ts";
import { t, type StringKey } from "../../../../src/details-strings.ts";
import type { StudioOperation } from "../../../../src/roles.ts";
import { useStep } from "../../../use-step.ts";
import { sendWith } from "../../send-with.ts";
import { DecisionReview } from "../../decision-review.tsx";
import { PressKey } from "../../press-key.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { review } from "./report-check.ts";
import type { DecisionState, PlanRead, ReportKind, Result } from "./report-steps.ts";

/** Whose words the decision takes: its kind's, and what a shop says of itself, on its page, in place of a product. */
export type ReportWords = ReportKind | "shop";

/** Each kind's own words, and the operation a refusal names. */
const WORDS = {
  review: {
    kept: "reviews.decision.kept",
    keptHelp: "reviews.decision.keptHelp",
    hidden: "reviews.decision.hidden",
    hiddenHelp: "reviews.decision.hiddenHelp",
    keptConfirm: "reviews.decision.keptConfirm",
    hiddenConfirm: "reviews.decision.hiddenConfirm",
    missingOutcome: "reviews.decision.missingOutcome",
    label: "reviews.report.reviewTitle",
    note: null,
    operation: "decideStudioReviewReport",
  },
  message: {
    kept: "messages.decision.kept",
    keptHelp: "messages.decision.keptHelp",
    hidden: "messages.decision.hidden",
    hiddenHelp: "messages.decision.hiddenHelp",
    keptConfirm: "messages.decision.keptConfirm",
    hiddenConfirm: "messages.decision.hiddenConfirm",
    missingOutcome: "messages.decision.missingOutcome",
    label: "messages.report.messageTitle",
    note: { kept: "messages.decision.everyReport", hidden: "messages.decision.everyReport" },
    operation: "decideStudioMessageReport",
  },
  details: {
    kept: "details.decision.kept",
    keptHelp: "details.decision.keptHelp",
    hidden: "details.decision.hidden",
    hiddenHelp: "details.decision.hiddenHelp",
    keptConfirm: "details.decision.keptConfirm",
    hiddenConfirm: "details.decision.hiddenConfirm",
    missingOutcome: "details.decision.missingOutcome",
    label: "details.report.saidTitle",
    note: { kept: "details.decision.everyReport", hidden: "details.decision.everyHidden" },
    operation: "decideStudioDetailsReport",
  },
  shop: {
    kept: "details.decision.kept",
    keptHelp: "details.decision.keptHelp",
    hidden: "details.decision.hidden",
    hiddenHelp: "details.decision.hiddenHelpOfItself",
    keptConfirm: "details.decision.keptConfirm",
    hiddenConfirm: "details.decision.hiddenConfirm",
    missingOutcome: "details.decision.missingOutcome",
    label: "details.report.saidTitle",
    note: { kept: "details.decision.everyReport", hidden: "details.decision.everyHidden" },
    operation: "decideStudioDetailsReport",
  },
  // To « hide » a plan is to remove it, for good (./report-steps.ts).
  plan: {
    kept: "details.plan.kept",
    keptHelp: "details.plan.keptHelp",
    hidden: "details.plan.removed",
    hiddenHelp: "details.plan.removedHelp",
    keptConfirm: "details.plan.keptConfirm",
    hiddenConfirm: "details.plan.removedConfirm",
    missingOutcome: "details.plan.missingOutcome",
    label: "details.plan.label",
    note: { kept: "details.plan.everyRead", hidden: "details.plan.every" },
    operation: "decideStudioBuyingPlan",
  },
} as const satisfies Readonly<
  Record<
    ReportWords,
    Readonly<
      Record<
        "kept" | "keptHelp" | "keptConfirm" | "hidden" | "hiddenHelp" | "hiddenConfirm" | "missingOutcome" | "label",
        StringKey
      >
    > & {
      /** Which other reports the decision settles. */
      readonly note: Readonly<Record<"kept" | "hidden", StringKey>> | null;
      readonly operation: StudioOperation;
    }
  >
>;

/** The report as the page read it: its head, what was reported, and the report. */
export interface ReportRecord {
  readonly head: ReactNode;
  /** The head once the report is gone: nothing of it stays on the page (T7). */
  readonly goneHead: ReactNode;
  readonly reported: ReactNode;
  /** Why, by whom and when. */
  readonly report: ReactNode;
  /** What was reported, in short, said again in the decision's check. */
  readonly quoted: ReactNode;
  /** The decision recorded, once there is one. */
  readonly decided: ReactNode;
}

/** How the last send ended; nothing for a send refused for a missing field (said beside the field),
 * a decision being checked, or before any send. A refusal of the role and a report gone are the
 * page's to say, below. */
function ResultPanel({
  result,
  typed,
  doubt,
  changed,
}: {
  readonly result: Exclude<Result, { readonly kind: "forbidden" | "gone" }>;
  /** The reason last sent, which a report decided meanwhile didn't take, unless an earlier send did. */
  readonly typed: string;
  /** An earlier send still in doubt: a refusal then says it may have been recorded, never that nothing changed. */
  readonly doubt: boolean;
  /** What a conflict means: the report was decided, or the plan changed, which a new report does too. */
  readonly changed: { readonly title: StringKey; readonly words: StringKey; readonly maybeYours: StringKey };
}) {
  switch (result.kind) {
    case "missing":
    case "review":
    case "edit":
      return doubt ? <p className="strong">{t("common.earlier")}</p> : null;
    case "done":
      return (
        <StatusPanel
          tone="confirmed"
          title={t("reviews.decision.doneTitle")}
          level={3}
          role="status"
          titleId="result-title"
        />
      );
    case "unknown":
      return (
        <StatusPanel
          tone="neutral"
          title={t("reviews.decision.unknownTitle")}
          level={3}
          role="alert"
          titleId="result-title"
        >
          <p>{t("reviews.decision.unknown")}</p>
        </StatusPanel>
      );
    case "conflict":
      return (
        <StatusPanel tone="neutral" title={t(changed.title)} level={3} role="alert" titleId="result-title">
          <p>{t(changed.words)}</p>
          {result.uncertain ? <p>{t(changed.maybeYours)}</p> : null}
          {typed === "" ? null : (
            <div>
              <h4>{t(result.uncertain ? "review.reasonInDoubt" : "reviews.decision.typed")}</h4>
              <p className="kept-text">{typed}</p>
            </div>
          )}
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "reviews.decision.failedTitle")}
          level={3}
          role="alert"
          titleId="result-title"
        >
          {doubt ? <p className="strong">{t("common.earlier")}</p> : <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** Whether the decision stands to be checked: shown for it, or sent and not settled, so that sending
 * it again is the same words (T54). */
const checking = (last: DecisionState["last"]) =>
  last !== undefined &&
  (last.result.kind === "review" || last.result.kind === "unknown" || last.result.kind === "refused");

const DECIDED = {
  title: "reviews.decision.conflictTitle",
  words: "reviews.decision.conflict",
  maybeYours: "reviews.decision.maybeYours",
} as const;
const CHANGED = {
  title: "details.plan.changedTitle",
  words: "details.plan.changed",
  maybeYours: "details.plan.maybeYours",
} as const;

export function ReportFlow({
  kind,
  record,
  action,
  reportId,
  read = null,
  open,
  admin,
  initial,
}: {
  readonly kind: ReportWords;
  readonly record: ReportRecord;
  /** The page's server action, which runs ./report-steps.ts for its kind. */
  readonly action: (previous: unknown, form: FormData) => Promise<DecisionState>;
  readonly reportId: string;
  /** With a plan: what this page read of it, which the decision names; `waiting`, how many of its reports wait. */
  readonly read?: (PlanRead & { readonly waiting: number }) | null;
  /** The report waits for a decision. */
  readonly open: boolean;
  /** The viewer may decide (an admin, FQ71's rule for decisions). */
  readonly admin: boolean;
  readonly initial: DecisionState;
}) {
  const [answered, act, pending] = useStep(action, initial);
  // The decision's check, or its words again, shown by the page over the last answer it stands on.
  const [own, setOwn] = useState<{ readonly over: DecisionState; readonly state: DecisionState } | null>(null);
  const shownHere = own !== null && own.over === answered;
  const state = shownHere ? own.state : answered;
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
    // A choice missing, or its words taken up again: the first choice, whose group's name and error
    // the screen reader reads, and whose focus a sighted keyboard user sees.
    const target =
      result.kind === "review"
        ? "check-title"
        : result.kind === "edit"
          ? "field-outcome"
          : result.kind !== "missing"
            ? "result-title"
            : result.fields.includes("outcome")
              ? "field-outcome"
              : "field-reason";
    document.getElementById(target)?.focus();
  }, [state]);

  const missing = (field: Missing): boolean =>
    state.last?.result.kind === "missing" && state.last.result.fields.includes(field);
  const last = state.last;
  const doubt = state.unanswered !== undefined;
  const words = WORDS[kind];
  // A report gone, or a refusal of the role, ends the step: no form until the page is read again
  // (src/command.ts settlesDoubt), so an earlier send still in doubt is said there.
  if (last?.result.kind === "gone") {
    return (
      <>
        {record.goneHead}
        <StatusPanel
          tone="neutral"
          title={t(kind === "plan" ? "details.plan.goneTitle" : "reviews.decision.goneTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t(kind === "plan" ? "details.plan.gone" : "reviews.decision.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }
  const refusal = last?.result.kind === "forbidden" ? last.result : null;
  const form = open && admin && refusal === null;
  const send = sendWith(act);
  const submit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    const step = decisionStepOf(new FormData(event.currentTarget, event.nativeEvent.submitter).get("step"));
    if (step === "confirm") {
      send(event);
      return;
    }
    event.preventDefault();
    setOwn({ over: answered, state: review(answered, { outcome, reason }, step) });
  };

  return (
    <>
      {record.head}
      <div className="record">
        <div className="record-main">
          {record.reported}
          {record.report}
        </div>
        <section className="record-actions" aria-labelledby="decision-title">
          <h2 id="decision-title">{t("reviews.decision.title")}</h2>
          {last === undefined || last.result.kind === "forbidden" ? null : (
            <ResultPanel
              result={last.result}
              // The form, still there, holds it.
              typed={form ? "" : last.typed.reason.trim()}
              doubt={doubt}
              changed={kind === "plan" ? CHANGED : DECIDED}
            />
          )}
          {refusal === null ? null : (
            <Refused
              operation={words.operation}
              scope="action"
              roles={refusal.roles}
              reference={refusal.reference}
              titleId="result-title"
              earlier={doubt}
            >
              {/* The way back is above the page's title. */}
              <></>
            </Refused>
          )}
          {form ? (
            <form action={act} onSubmit={submit} className="stack" noValidate>
              <PressKey />
              <input type="hidden" name="report" value={reportId} />
              {read === null ? null : (
                <>
                  <input type="hidden" name="version" value={read.version} />
                  {read.reports.map((one) => (
                    <input key={one} type="hidden" name="read" value={one} />
                  ))}
                </>
              )}
              {checking(last) && outcome !== null ? (
                <>
                  <input type="hidden" name="outcome" value={outcome} />
                  <input type="hidden" name="reason" value={reason} />
                  <DecisionReview
                    facts={[
                      {
                        label: t("reviews.decision.title"),
                        value: (
                          <>
                            <span className="strong block">{t(words[outcome])}</span>
                            <span className="secondary block">{t(words[`${outcome}Help`])}</span>
                          </>
                        ),
                      },
                      record.quoted === null ? null : { label: t(words.label), value: record.quoted },
                      {
                        label: t("reviews.decision.reasonLabel"),
                        value: <span className="kept-text">{reason.trim()}</span>,
                      },
                    ]}
                    {...(words.note === null
                      ? {}
                      : {
                          note:
                            outcome === "kept" && read !== null && read.waiting > read.reports.length
                              ? t("details.plan.oldestRead", { count: read.reports.length })
                              : t(words.note[outcome]),
                        })}
                    confirm={t(words[`${outcome}Confirm`])}
                    disabled={pending}
                    sending={pending}
                    asked={shownHere}
                  />
                </>
              ) : (
                <>
                  <fieldset className="choices" aria-invalid={missing("outcome")}>
                    <legend className="visually-hidden">{t("reviews.decision.title")}</legend>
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
                          <span className="strong block">{t(words[choice])}</span>
                          <span className="secondary block">{t(words[`${choice}Help`])}</span>
                        </span>
                      </label>
                    ))}
                    <p className="field-error" role="alert">
                      {missing("outcome") ? t(words.missingOutcome) : null}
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
                  <button type="submit" name="step" value="review" className="primary" disabled={pending}>
                    {t("review.open")}
                  </button>
                </>
              )}
            </form>
          ) : null}
          {open && !admin && refusal === null ? <p>{t("reviews.decision.adminOnly")}</p> : null}
          {record.decided}
        </section>
      </div>
    </>
  );
}
