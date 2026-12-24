"use client";
// S04 / Dossier's layout and what can be done with it (spec §14, §17, §19; FQ71; studio §8.2, §12
// FS-04), on the page's own steps (./steps.ts, through ./actions.ts). The record, then "Actions"
// beside it from 1024 points and under it below, then the history: the same order for the eye, the
// keyboard and a screen reader.
// - "Prendre en charge", while no one has; then each other action on a line, closed until it's
//   chosen, one open at a time: "Ajouter une note interne", which says the buyer never reads it;
//   "Écrire à l'acheteur", which says they will, only on a case its buyer opened (src/cases.ts
//   openedByStudio); and for an admin "Résoudre le dossier" with the outcomes the case's hold
//   allows, or "Répondre au recours". Support sees whose the decision is instead (T6: the API
//   decides anyway).
// - A decision is checked before it's sent (../../../decision-review.tsx): what it does, to what,
//   what the buyer will read and the internal reason, then the button that names it. The page shows
//   the check and gives the words back by itself (./check.ts); only what's confirmed is sent. A check
//   stands for the case as it was read: once another step reads it changed, it's checked again.
// Each form posts to the server action before the page's scripts run too (T13), carrying the case's
// version and the API's time of the page's read; what was typed is the page's own state, kept on
// every failure (`sendWith`) and cleared once its step is done. How the last step ended shows over
// the actions, beside what was typed, and focus moves there. A refusal of the operator's roles ends
// every step and stands in the forms' place: the page's read no longer says what this operator may
// do, so no form is offered again until the page is read again. A case gone takes the record with it
// (T7). That answer settles its own step's key; another step still in doubt is said there, since
// reading the page again starts every step afresh.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { REASON_MAX } from "../../../../../src/command.ts";
import { decisionStepOf } from "../../../../../src/decision.ts";
import { TEXT_MAX, type Allowed, type CaseAction, type Missing, type Outcome } from "../../../../../src/cases.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { sendWith } from "../../../send-with.ts";
import { DecisionReview } from "../../../decision-review.tsx";
import type { Fact } from "../../../facts.tsx";
import { PressKey } from "../../../press-key.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { caseStep } from "./actions.ts";
import { review } from "./check.ts";
import type { CaseActionState, Result } from "./steps.ts";
import { Doing } from "../../../../interrupted.tsx";

const DONE: Readonly<Record<CaseAction, StringKey>> = {
  take: "cases.actions.doneTake",
  note: "cases.actions.doneNote",
  message: "cases.actions.doneMessage",
  resolve: "cases.actions.doneResolve",
  answer_appeal: "cases.actions.doneAnswer",
};

const DECISIONS: readonly CaseAction[] = ["resolve", "answer_appeal"];

/** How the last step ended; nothing for a step refused for a missing field (said beside the field) or
 * a decision being checked, but that an earlier send is still in doubt, which every ending says. */
function ResultPanel({
  action,
  result,
  doubt,
}: {
  readonly action: CaseAction;
  readonly result: Exclude<Result, { readonly kind: "gone" | "forbidden" }>;
  /** An earlier send of the page still in doubt: a refusal then says it may have been made, never that
   * nothing changed. */
  readonly doubt: boolean;
}) {
  const panel = (title: StringKey, line: StringKey) => (
    <StatusPanel tone="neutral" title={t(title)} role="alert" titleId="result-title" level={3}>
      <p>{t(line)}</p>
    </StatusPanel>
  );
  switch (result.kind) {
    case "missing":
    case "review":
    case "edit":
      return doubt ? <p className="strong">{t("common.earlier")}</p> : null;
    case "done":
      return (
        <>
          <StatusPanel tone="confirmed" title={t(DONE[action])} role="status" titleId="result-title" level={3} />
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </>
      );
    case "unknown":
      return panel("cases.actions.unknownTitle", "cases.actions.unknown");
    case "changed":
      return panel("cases.actions.changedTitle", "cases.actions.changed");
    case "state":
      return panel("cases.actions.stateTitle", "cases.actions.state");
    case "outcome":
      return panel("cases.actions.stateTitle", "cases.actions.outcomeRefused");
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t("cases.actions.failedTitle")}
          role="alert"
          titleId="result-title"
          level={3}
        >
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** A text the operator writes: its label, which says who reads it, and what it lacks once sent. */
function TextField({
  id,
  name,
  label,
  missing,
  value,
  onChange,
}: {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  /** What it lacks, after a send without it; null otherwise. */
  readonly missing: string | null;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <>
      <label htmlFor={id} className="card-lead">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        rows={4}
        maxLength={TEXT_MAX}
        className={missing === null ? "reason-field" : "reason-field invalid"}
        aria-invalid={missing !== null}
        aria-describedby={`${id}-error`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${id}-error`} className="field-error" role="alert">
        {missing}
      </p>
    </>
  );
}

/** The version of the case a decision is checked at, after a decision's step: shown for it, the page's
 * own; sent and not settled, the one it was checked at, so that sending it again is the same words
 * (T54); any other ending, none. */
const checkedAt = (last: NonNullable<CaseActionState["last"]>, version: number, before: number | null) =>
  last.result.kind === "review"
    ? version
    : last.result.kind === "unknown" || last.result.kind === "refused"
      ? (before ?? version)
      : null;

/** The action whose form is open after a step: the one that didn't go through. */
const stillOpen = (last: NonNullable<CaseActionState["last"]>) => (last.result.kind === "done" ? null : last.action);

export function CaseFlow({
  head,
  goneHead,
  record,
  history,
  concerns,
  caseId,
  version,
  readAt,
  allowed,
  studioCase,
  initial,
}: {
  readonly head: ReactNode;
  /** The head of a case gone since it was read: its reference alone. */
  readonly goneHead: ReactNode;
  /** What the case holds. */
  readonly record: ReactNode;
  readonly history: ReactNode;
  /** What a decision is about, in its check: the reservation or the purchase, and its amount. */
  readonly concerns: readonly Fact[];
  readonly caseId: string;
  readonly version: number;
  /** The API's time of the page's read (its `server_time`). */
  readonly readAt: string;
  readonly allowed: Allowed;
  /** Whether Studio opened the case: its buyer never reads it. */
  readonly studioCase: boolean;
  readonly initial: CaseActionState;
}) {
  const [answered, act, pending] = useStep(caseStep, initial);
  // A decision's check, or its words again, shown by the page over the last answer it stands on.
  const [own, setOwn] = useState<{ readonly over: CaseActionState; readonly state: CaseActionState } | null>(null);
  const shownHere = own !== null && own.over === answered;
  const state = shownHere ? own.state : answered;
  // What was typed for a step, kept when it didn't go through; a step done starts its fields empty,
  // also when the page was answered before its scripts ran, so a second press never sends it twice.
  const typedFor = (action: CaseAction) =>
    state.last?.action === action && state.last.result.kind !== "done" ? state.last.typed : null;
  const [note, setNote] = useState(() => typedFor("note")?.text ?? "");
  const [message, setMessage] = useState(() => typedFor("message")?.text ?? "");
  const decided = typedFor("resolve") ?? typedFor("answer_appeal");
  const [outcome, setOutcome] = useState<Outcome | null>(() => typedFor("resolve")?.outcome ?? null);
  const [reply, setReply] = useState(() => decided?.message ?? "");
  const [reason, setReason] = useState(() => decided?.reason ?? "");
  const [open, setOpen] = useState<CaseAction | null>(() =>
    state.last === undefined || state.last.action === "take" ? null : stillOpen(state.last),
  );
  const [check, setCheck] = useState<number | null>(() =>
    state.last !== undefined && DECISIONS.includes(state.last.action) ? checkedAt(state.last, version, null) : null,
  );

  const decision = allowed.resolve.length > 0 ? "resolve" : allowed.answerAppeal ? "answer_appeal" : null;
  // The only outcome a case allows isn't a choice: it's said, not asked.
  const [only, ...others] = allowed.resolve;
  const chosen =
    only !== undefined && others.length === 0
      ? only
      : outcome !== null && allowed.resolve.includes(outcome)
        ? outcome
        : null;
  // The button pressed says "Envoi…" while its step runs; the others keep their names, disabled.
  const [pressed, setPressed] = useState<string | null>(null);
  const submitFor = (action: CaseAction) => {
    const send = sendWith(act);
    return (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
      const step = decisionStepOf(new FormData(event.currentTarget, event.nativeEvent.submitter).get("step"));
      if ((action === "resolve" || action === "answer_appeal") && step !== "confirm") {
        event.preventDefault();
        const typed = { text: "", message: reply, reason, outcome: action === "resolve" ? chosen : null };
        setOwn({ over: answered, state: review(answered, action, typed, step) });
        return;
      }
      setPressed(action);
      send(event);
    };
  };
  const sending = (button: string) => pending && pressed === button;

  // A step done clears what was typed for it and closes its form; any other ending keeps both, and
  // taking the case touches no form (adjusting state during render, React's own pattern, so the page
  // never shows a stale field).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    const last = state.last;
    if (last !== undefined) {
      if (last.action !== "take") setOpen(stillOpen(last));
      if (DECISIONS.includes(last.action)) setCheck(checkedAt(last, version, check));
      if (last.result.kind === "done") {
        if (last.action === "note") setNote("");
        if (last.action === "message") setMessage("");
        if (DECISIONS.includes(last.action)) {
          setOutcome(null);
          setReply("");
          setReason("");
        }
      }
    }
  }

  const shown = useRef<CaseActionState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const result = state.last.result;
    const first = document.getElementById("outcome-legend") === null ? "field-reply" : "outcome-legend";
    const target =
      result.kind === "review"
        ? "check-title"
        : result.kind === "edit"
          ? first
          : result.kind !== "missing"
            ? "result-title"
            : result.fields.includes("text")
              ? `field-${state.last.action}`
              : result.fields.includes("outcome")
                ? "outcome-legend"
                : result.fields.includes("message")
                  ? "field-reply"
                  : "field-reason";
    document.getElementById(target)?.focus();
  }, [state]);

  const missing = (action: CaseAction, field: Missing): boolean =>
    state.last?.action === action && state.last.result.kind === "missing" && state.last.result.fields.includes(field);
  const tooLong = (value: string, max: number) => value.trim().length > max;
  const textMissing = (action: CaseAction, value: string): string | null =>
    !missing(action, "text")
      ? null
      : tooLong(value, TEXT_MAX)
        ? t("cases.actions.tooLong", { max: TEXT_MAX })
        : t("cases.actions.missingText");
  const last = state.last;
  const doubt = Object.keys(state.unanswered).length > 0;
  if (last?.result.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("cases.actions.goneTitle")} role="alert" titleId="result-title">
          <p>{t("cases.actions.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }
  // A refusal of the role ends the steps (the header says why).
  const refusal = last?.result.kind === "forbidden" ? last.result : null;
  const forBuyer = studioCase ? t("cases.actions.studioMessageLabel") : t("cases.actions.buyerMessageLabel");
  const hidden = (action: CaseAction) => (
    <>
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="case" value={caseId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="read-at" value={readAt} />
    </>
  );
  const row = (action: CaseAction, title: StringKey, form: ReactNode) => (
    <ActionRow
      group="case-action"
      title={t(title)}
      open={open === action}
      onOpen={(now) => {
        setOpen((current) => (now ? action : current === action ? null : current));
      }}
    >
      <form action={act} onSubmit={submitFor(action)} className="stack" noValidate>
        <PressKey />
        {hidden(action)}
        {form}
      </form>
    </ActionRow>
  );
  const effect = (choice: Outcome) => (
    <>
      <span className="strong block">{t(`cases.actions.${choice}`)}</span>
      <span className="secondary block">{t(`cases.actions.${choice}Help`)}</span>
    </>
  );

  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">{record}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("cases.actions.title")}</h2>
          {refusal === null ? (
            last === undefined || last.result.kind === "forbidden" ? null : (
              <ResultPanel action={last.action} result={last.result} doubt={doubt} />
            )
          ) : (
            <Refused
              operation={
                last !== undefined && DECISIONS.includes(last.action)
                  ? "resolveStudioSupportCase"
                  : "updateStudioSupportCase"
              }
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
          {refusal !== null || !allowed.take ? null : (
            <form action={act} onSubmit={submitFor("take")} className="stack" noValidate>
              <PressKey />
              {hidden("take")}
              {/* The page's main action until another one is opened, whose own button then is. */}
              <button type="submit" className={open === null ? "primary" : "secondary-button"} disabled={pending}>
                <Doing pending={sending("take")} busy={t("cases.actions.sending")}>
                  {t("cases.actions.take")}
                </Doing>
              </button>
              <p className="secondary">{t("cases.actions.takeHelp")}</p>
            </form>
          )}
          {refusal !== null ? null : (
            <div className="action-rows">
              {row(
                "note",
                "cases.actions.noteOpen",
                <>
                  <TextField
                    id="field-note"
                    name="text"
                    label={t("cases.actions.noteLabel")}
                    missing={textMissing("note", note)}
                    value={note}
                    onChange={setNote}
                  />
                  <button type="submit" className="primary" disabled={pending}>
                    <Doing pending={sending("note")} busy={t("cases.actions.sending")}>
                      {t("cases.actions.noteSubmit")}
                    </Doing>
                  </button>
                </>,
              )}
              {allowed.message
                ? row(
                    "message",
                    "cases.actions.messageOpen",
                    <>
                      <TextField
                        id="field-message"
                        name="text"
                        label={t("cases.actions.messageLabel")}
                        missing={textMissing("message", message)}
                        value={message}
                        onChange={setMessage}
                      />
                      <button type="submit" className="primary" disabled={pending}>
                        <Doing pending={sending("message")} busy={t("cases.actions.sending")}>
                          {t("cases.actions.messageSubmit")}
                        </Doing>
                      </button>
                    </>,
                  )
                : null}
              {decision === null
                ? null
                : row(
                    decision,
                    decision === "resolve" ? "cases.actions.resolveOpen" : "cases.actions.appealOpen",
                    check === version && (decision === "answer_appeal" || chosen !== null) ? (
                      <>
                        <input type="hidden" name="outcome" value={decision === "resolve" ? (chosen ?? "") : ""} />
                        <input type="hidden" name="message" value={reply} />
                        <input type="hidden" name="reason" value={reason} />
                        <DecisionReview
                          facts={[
                            {
                              label: t("cases.actions.outcomeLabel"),
                              value:
                                decision === "resolve" ? (
                                  chosen === null ? null : (
                                    effect(chosen)
                                  )
                                ) : (
                                  <>
                                    <span className="strong block">{t("cases.actions.appealOpen")}</span>
                                    <span className="secondary block">{t("cases.actions.appealHelp")}</span>
                                  </>
                                ),
                            },
                            ...concerns,
                            { label: forBuyer, value: <span className="kept-text">{reply.trim()}</span> },
                            {
                              label: t("cases.actions.reasonLabel"),
                              value: <span className="kept-text">{reason.trim()}</span>,
                            },
                          ]}
                          confirm={
                            decision === "answer_appeal" || chosen === null
                              ? t("cases.actions.appealConfirm")
                              : t(`cases.actions.${chosen}Confirm`)
                          }
                          disabled={pending}
                          sending={sending(decision)}
                          asked={shownHere}
                        />
                      </>
                    ) : (
                      <>
                        {decision === "answer_appeal" ? (
                          <p className="secondary">{t("cases.actions.appealHelp")}</p>
                        ) : others.length === 0 ? (
                          <p>
                            <input type="hidden" name="outcome" value={only} />
                            {only === undefined ? null : effect(only)}
                          </p>
                        ) : (
                          <fieldset className="choices" aria-invalid={missing("resolve", "outcome")}>
                            <legend id="outcome-legend" tabIndex={-1} className="card-lead">
                              {t("cases.actions.outcomeLabel")}
                            </legend>
                            {allowed.resolve.map((choice) => (
                              <label key={choice} className="choice helped">
                                <input
                                  type="radio"
                                  name="outcome"
                                  value={choice}
                                  checked={outcome === choice}
                                  onChange={() => {
                                    setOutcome(choice);
                                  }}
                                />
                                <span>{effect(choice)}</span>
                              </label>
                            ))}
                            <p className="field-error" role="alert">
                              {missing("resolve", "outcome") ? t("cases.actions.missingOutcome") : null}
                            </p>
                          </fieldset>
                        )}
                        <TextField
                          id="field-reply"
                          name="message"
                          label={forBuyer}
                          missing={
                            !missing(decision, "message")
                              ? null
                              : tooLong(reply, TEXT_MAX)
                                ? t("cases.actions.tooLong", { max: TEXT_MAX })
                                : studioCase
                                  ? t("cases.actions.missingStudioMessage")
                                  : t("cases.actions.missingMessage")
                          }
                          value={reply}
                          onChange={setReply}
                        />
                        <ReasonField
                          label={t("cases.actions.reasonLabel")}
                          help={t("cases.actions.reasonHelp")}
                          missing={
                            tooLong(reason, REASON_MAX)
                              ? t("cases.actions.tooLong", { max: REASON_MAX })
                              : t("cases.actions.missingReason")
                          }
                          placeholder=""
                          value={reason}
                          required
                          invalid={missing(decision, "reason")}
                          onChange={setReason}
                          onBlur={() => undefined}
                        />
                        <button type="submit" name="step" value="review" className="primary" disabled={pending}>
                          {t("review.open")}
                        </button>
                      </>
                    ),
                  )}
            </div>
          )}
          {refusal === null && allowed.decisionForAdmin ? <p>{t("cases.actions.adminOnly")}</p> : null}
          {refusal === null && studioCase ? <p className="secondary">{t("cases.actions.studioCase")}</p> : null}
        </section>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}
