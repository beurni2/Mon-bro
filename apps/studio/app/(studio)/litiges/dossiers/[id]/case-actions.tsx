"use client";
// S04 / Dossier's actions panel (spec §14, §17, §19; ux §19: the narrower actions panel beside the
// record; FQ71), on the page's own steps (./steps.ts, through ./actions.ts), built from components
// until a frame draws it: "Prendre en charge"; "Note interne", which the buyer never reads;
// "Écrire à l'acheteur", only on a case its buyer opened (src/cases.ts openedByStudio); and for an
// admin, "Résoudre le dossier" with the outcomes the case's hold allows, each with what it does, or
// "Répondre au recours", each with what the buyer reads and the internal reason. Support sees why
// the decision isn't theirs instead (ux §01: hide what the role can't do; the API decides anyway, T6).
// Each form posts to the server action before the page's scripts run too (T13), carrying the case's
// version and the API's time of the page's read; what was typed is the page's own state, kept on
// every failure (`sendWith`) and cleared once its step is done. How the last step ended shows above
// the forms, and focus moves there. A refusal of the operator's roles, or a case gone, ends every step:
// the page's read no longer says what this operator may do, so no form is offered again until the
// page is read again, as S04 / Avis signalé does. That answer settles its own step's key; another
// step still in doubt is said in its panel, since reading the page again starts every step afresh.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { REASON_MAX } from "../../../../../src/command.ts";
import { TEXT_MAX, type Allowed, type CaseAction, type Missing, type Outcome } from "../../../../../src/cases.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { sendWith } from "../../../catalogue/produits/[id]/flow.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { caseStep } from "./actions.ts";
import type { CaseActionState, Result } from "./steps.ts";

const DONE: Readonly<Record<CaseAction, StringKey>> = {
  take: "cases.actions.doneTake",
  note: "cases.actions.doneNote",
  message: "cases.actions.doneMessage",
  resolve: "cases.actions.doneResolve",
  answer_appeal: "cases.actions.doneAnswer",
};

/** The panel saying how the last step ended; none for a step refused for a missing field (said
 * beside the field) or before any step. */
function ResultPanel({
  action,
  result,
  doubt,
  back,
}: {
  readonly action: CaseAction;
  readonly result: Result;
  /** The queue as the page was opened from, its filters kept. */
  readonly back: string;
  /** An earlier send of the page still in doubt: a refusal then says it may have been made, never that
   * nothing changed. */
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
      return panel("neutral", t(DONE[action]), null, "status");
    case "unknown":
      return panel("critical", t("cases.actions.unknownTitle"), <p>{t("cases.actions.unknown")}</p>, "alert");
    case "changed":
      return panel("neutral", t("cases.actions.changedTitle"), <p>{t("cases.actions.changed")}</p>, "alert");
    case "state":
      return panel("neutral", t("cases.actions.stateTitle"), <p>{t("cases.actions.state")}</p>, "alert");
    case "outcome":
      return panel("neutral", t("cases.actions.stateTitle"), <p>{t("cases.actions.outcomeRefused")}</p>, "alert");
    case "gone":
      return panel(
        "neutral",
        t("cases.actions.goneTitle"),
        <>
          <p>{t("cases.actions.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <Link className="link-button" href={back} prefetch={false}>
            {t("cases.case.back")}
          </Link>
        </>,
        "alert",
      );
    case "refused":
      return panel(
        "critical",
        t("cases.actions.failedTitle"),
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
          operation={
            action === "resolve" || action === "answer_appeal" ? "resolveStudioSupportCase" : "updateStudioSupportCase"
          }
          scope="action"
          roles={result.roles}
          reference={result.reference}
          titleId="result-title"
        >
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("cases.case.back")}
          </Link>
        </Refused>
      );
  }
}

/** A text field of the panel: its label, its help, and what it lacks once sent without it. */
function TextField({
  id,
  name,
  label,
  help,
  missing,
  value,
  onChange,
}: {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly help: string;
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
        rows={3}
        maxLength={TEXT_MAX}
        className={missing === null ? "reason-field" : "reason-field invalid"}
        aria-invalid={missing !== null}
        aria-describedby={`${id}-help ${id}-error`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${id}-help`} className="secondary">
        {help}
      </p>
      <p id={`${id}-error`} className="field-error" role="alert">
        {missing}
      </p>
    </>
  );
}

export function CaseActions({
  caseId,
  version,
  readAt,
  allowed,
  studioCase,
  back,
  initial,
}: {
  readonly caseId: string;
  readonly version: number;
  /** The API's time of the page's read (its `server_time`). */
  readonly readAt: string;
  readonly allowed: Allowed;
  /** Whether Studio opened the case: its buyer never reads it. */
  readonly studioCase: boolean;
  /** The queue as the page was opened from, its filters kept. */
  readonly back: string;
  readonly initial: CaseActionState;
}) {
  const [state, act, pending] = useActionState(caseStep, initial);
  // The step being sent: its button alone says "Envoi…"; the others keep their names, disabled.
  const [pressed, setPressed] = useState<CaseAction | null>(null);
  const submitFor = (action: CaseAction) => {
    const send = sendWith(act);
    return (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
      setPressed(action);
      send(event);
    };
  };
  const sending = (action: CaseAction) => pending && pressed === action;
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

  // A step done clears what was typed for it; any other ending keeps it (adjusting state during
  // render, React's own pattern, so the page never shows a stale field).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    const last = state.last;
    if (last?.result.kind === "done") {
      if (last.action === "note") setNote("");
      if (last.action === "message") setMessage("");
      if (last.action === "resolve" || last.action === "answer_appeal") {
        setOutcome(null);
        setReply("");
        setReason("");
      }
    }
  }

  const shown = useRef<CaseActionState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const result = state.last.result;
    const target =
      result.kind !== "missing"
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
  // A refusal of the role, or a case gone, ends the steps (the header says why).
  const ended = state.last?.result.kind === "forbidden" || state.last?.result.kind === "gone";
  const decision: CaseAction | null = ended
    ? null
    : allowed.resolve.length > 0
      ? "resolve"
      : allowed.answerAppeal
        ? "answer_appeal"
        : null;
  const hidden = (action: CaseAction) => (
    <>
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="case" value={caseId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="read-at" value={readAt} />
    </>
  );

  return (
    <div className="stack">
      {state.last === undefined ? null : (
        <ResultPanel
          action={state.last.action}
          result={state.last.result}
          doubt={Object.keys(state.unanswered).length > 0}
          back={back}
        />
      )}
      {ended || (!allowed.take && !allowed.decisionForAdmin) ? null : (
        <section className="card stack" aria-labelledby="actions-title">
          <h2 id="actions-title" className="card-lead">
            {t("cases.actions.title")}
          </h2>
          {allowed.take ? (
            <form action={act} onSubmit={submitFor("take")} className="stack" noValidate>
              {hidden("take")}
              <button type="submit" className="primary wide-button" disabled={pending}>
                {sending("take") ? t("cases.actions.sending") : t("cases.actions.take")}
              </button>
              <p className="secondary">{t("cases.actions.takeHelp")}</p>
            </form>
          ) : null}
          {allowed.decisionForAdmin ? (
            <p className="notice inline-icon">
              <Icon name="info" />
              <span>{t("cases.actions.adminOnly")}</span>
            </p>
          ) : null}
        </section>
      )}
      {decision === null ? null : (
        <section className="card stack" aria-labelledby="decision-title">
          <h2 id="decision-title" className="card-lead">
            {decision === "resolve" ? t("cases.actions.resolveTitle") : t("cases.actions.appealTitle")}
          </h2>
          <form action={act} onSubmit={submitFor(decision)} className="stack" noValidate>
            {hidden(decision)}
            {decision === "resolve" ? (
              <fieldset className="choices" aria-invalid={missing("resolve", "outcome")}>
                <legend id="outcome-legend" tabIndex={-1} className="card-lead">
                  {t("cases.actions.outcomeLabel")}
                </legend>
                {allowed.resolve.map((choice) => (
                  <label key={choice} className="choice">
                    <input
                      type="radio"
                      name="outcome"
                      value={choice}
                      checked={outcome === choice}
                      onChange={() => {
                        setOutcome(choice);
                      }}
                    />
                    <span>
                      <span className="strong block">{t(`cases.actions.${choice}`)}</span>
                      <span className="secondary block">{t(`cases.actions.${choice}Help`)}</span>
                    </span>
                  </label>
                ))}
                <p className="field-error" role="alert">
                  {missing("resolve", "outcome") ? t("cases.actions.missingOutcome") : null}
                </p>
              </fieldset>
            ) : (
              <p className="secondary">{t("cases.actions.appealHelp")}</p>
            )}
            <TextField
              id="field-reply"
              name="message"
              label={studioCase ? t("cases.actions.studioMessageLabel") : t("cases.actions.buyerMessageLabel")}
              help={studioCase ? t("cases.actions.studioMessageHelp") : t("cases.actions.buyerMessageHelp")}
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
            <button type="submit" className="primary wide-button" disabled={pending}>
              {sending(decision)
                ? t("cases.actions.sending")
                : decision === "resolve"
                  ? t("cases.actions.resolveSubmit")
                  : t("cases.actions.appealSubmit")}
            </button>
          </form>
        </section>
      )}
      {!ended && allowed.message ? (
        <section className="card stack" aria-labelledby="message-title">
          <h2 id="message-title" className="card-lead">
            {t("cases.actions.messageTitle")}
          </h2>
          <form action={act} onSubmit={submitFor("message")} className="stack" noValidate>
            {hidden("message")}
            <TextField
              id="field-message"
              name="text"
              label={t("cases.actions.messageLabel")}
              help={t("cases.actions.messageHelp")}
              missing={textMissing("message", message)}
              value={message}
              onChange={setMessage}
            />
            <button type="submit" className="secondary-button wide-button" disabled={pending}>
              {sending("message") ? t("cases.actions.sending") : t("cases.actions.messageSubmit")}
            </button>
          </form>
        </section>
      ) : null}
      {ended ? null : (
        <section className="card stack" aria-labelledby="note-title">
          <h2 id="note-title" className="card-lead">
            {t("cases.actions.noteTitle")}
          </h2>
          <form action={act} onSubmit={submitFor("note")} className="stack" noValidate>
            {hidden("note")}
            <TextField
              id="field-note"
              name="text"
              label={t("cases.actions.noteLabel")}
              help={t("cases.actions.noteHelp")}
              missing={textMissing("note", note)}
              value={note}
              onChange={setNote}
            />
            <button type="submit" className="secondary-button wide-button" disabled={pending}>
              {sending("note") ? t("cases.actions.sending") : t("cases.actions.noteSubmit")}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
