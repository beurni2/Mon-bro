"use client";
// S04 / Dossier's layout and its actions panel (spec §14, §17, §19; ux §19: the narrower actions
// panel beside the record; FQ71), as handoff 4's part 8 draws them (F12 to F21), on the page's own
// steps (./steps.ts, through ./actions.ts): "Prendre en charge"; "Note interne", which the buyer never reads;
// "Écrire à l'acheteur", only on a case its buyer opened (src/cases.ts openedByStudio); and for an
// admin, "Résoudre le dossier" with the outcomes the case's hold allows, each with what it does, or
// "Répondre au recours", each with what the buyer reads and the internal reason. Support sees why
// the decision isn't theirs instead (ux §01: hide what the role can't do; the API decides anyway, T6).
// Each form posts to the server action before the page's scripts run too (T13), carrying the case's
// version and the API's time of the page's read; what was typed is the page's own state, kept on
// every failure (`sendWith`) and cleared once its step is done. How the last step ended shows across
// the page, above the record it says to check (F18, F19), and focus moves there. A refusal of the
// operator's roles ends every step and stands in the forms' place (F20): the page's read no longer
// says what this operator may do, so no form is offered again until the page is read again, as S04 /
// Avis signalé does. A case gone takes the record with it (F21; T7). That answer settles its own step's
// key; another step still in doubt is said in its panel, since reading the page again starts every
// step afresh.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { REASON_MAX } from "../../../../../src/command.ts";
import { TEXT_MAX, type Allowed, type CaseAction, type Missing, type Outcome } from "../../../../../src/cases.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import type { IconName } from "../../../../icons.tsx";
import { sendWith } from "../../../catalogue/produits/[id]/flow.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { OperatorLine } from "../../../viewer-access.tsx";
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
}: {
  readonly action: CaseAction;
  readonly result: Exclude<Result, { readonly kind: "gone" | "forbidden" }>;
  /** An earlier send of the page still in doubt: a refusal then says it may have been made, never that
   * nothing changed. */
  readonly doubt: boolean;
}) {
  const card = (icon: IconName, title: StringKey, line: StringKey) => (
    <CircleCard id="result-title" icon={icon} tone="neutral" title={t(title)} role="alert">
      <p>{t(line)}</p>
    </CircleCard>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "done":
      return <CircleCard id="result-title" icon="check" tone="confirmed" title={t(DONE[action])} role="status" />;
    case "unknown":
      return card("clock", "cases.actions.unknownTitle", "cases.actions.unknown");
    case "changed":
      return card("info", "cases.actions.changedTitle", "cases.actions.changed");
    case "state":
      return card("info", "cases.actions.stateTitle", "cases.actions.state");
    case "outcome":
      return card("info", "cases.actions.stateTitle", "cases.actions.outcomeRefused");
    case "refused":
      return (
        <StatusPanel tone="critical" title={t("cases.actions.failedTitle")} role="alert" titleId="result-title">
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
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

export function CaseFlow({
  head,
  goneHead,
  record,
  caseId,
  version,
  readAt,
  allowed,
  studioCase,
  back,
  initial,
}: {
  /** The page's head, and the hold when there's one. */
  readonly head: ReactNode;
  /** The head of a case gone since it was read: its reference alone. */
  readonly goneHead: ReactNode;
  /** What the case holds, the page's left column. */
  readonly record: ReactNode;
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
  const last = state.last;
  const doubt = Object.keys(state.unanswered).length > 0;
  const backLink = (
    <Link className="link-button centred-link" href={back} prefetch={false}>
      {t("cases.case.back")}
    </Link>
  );
  if (last?.result.kind === "gone") {
    return (
      <>
        {goneHead}
        <CircleCard id="result-title" icon="info" tone="neutral" title={t("cases.actions.goneTitle")} role="alert">
          <p>{t("cases.actions.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </CircleCard>
        {backLink}
      </>
    );
  }
  // A refusal of the role ends the steps (the header says why).
  const ended = last?.result.kind === "forbidden";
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
    <>
      {head}
      {last === undefined || last.result.kind === "forbidden" ? null : (
        <ResultPanel action={last.action} result={last.result} doubt={doubt} />
      )}
      <div className="recordgrid divided">
        <div className="stack">{record}</div>
        <div className="stack">
          {last?.result.kind === "forbidden" ? (
            <Refused
              operation={
                last.action === "resolve" || last.action === "answer_appeal"
                  ? "resolveStudioSupportCase"
                  : "updateStudioSupportCase"
              }
              scope="action"
              roles={last.result.roles}
              reference={last.result.reference}
              titleId="result-title"
            >
              {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
              <Link className="secondary-button" href={back} prefetch={false}>
                {t("cases.case.back")}
              </Link>
            </Refused>
          ) : null}
          {ended || !allowed.take ? null : (
            <section className="card stack" aria-labelledby="actions-title">
              <h2 id="actions-title">{t("cases.actions.title")}</h2>
              <form action={act} onSubmit={submitFor("take")} className="stack" noValidate>
                {hidden("take")}
                <button type="submit" className="primary wide-button" disabled={pending}>
                  {sending("take") ? t("cases.actions.sending") : t("cases.actions.take")}
                </button>
                <p className="secondary">{t("cases.actions.takeHelp")}</p>
              </form>
            </section>
          )}
          {ended || !allowed.decisionForAdmin ? null : (
            <CircleCard id="admin-only" icon="lock" tone="neutral" title={t("cases.actions.adminOnlyTitle")}>
              <p>{t("cases.actions.adminOnly")}</p>
            </CircleCard>
          )}
          {decision === null ? null : (
            <section className="card stack" aria-labelledby="decision-title">
              <h2 id="decision-title">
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
                <OperatorLine operation="resolveStudioSupportCase" />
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
              <h2 id="message-title">{t("cases.actions.messageTitle")}</h2>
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
              <h2 id="note-title">{t("cases.actions.noteTitle")}</h2>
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
          {ended ? null : backLink}
        </div>
      </div>
    </>
  );
}
