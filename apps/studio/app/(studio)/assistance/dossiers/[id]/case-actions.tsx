"use client";
// S04 / Dossier's layout and what can be done with it (spec §14, §17, §19; FQ71; studio §8.2, §12
// FS-04), on the page's own steps (./steps.ts, through ./actions.ts). The record, then "Actions"
// beside it from 1024 points and under it below, then the history: the same order for the eye, the
// keyboard and a screen reader.
// - "Prendre en charge", while no one has; then each other action on a line, closed until it's
//   chosen, one open at a time: "Ajouter une note interne", which says the buyer never reads it;
//   "Écrire à l'acheteur", which says they will, only on a case its buyer opened; about a payment (S07),
//   "Écrire à la boutique", a question it has two days to answer or a message, and "Donner une date à
//   l'acheteur"; and for an admin "Résoudre le dossier" with the outcomes the case's hold
//   allows, "Répondre au recours", or the answer to a shop that contests its decision. Support sees whose the
//   decision is instead (T6: the API decides anyway). What a shop supplied isn't simply closed: « Décider » leads to
//   its own page (FQ128; ./decider).
// - A decision is checked before it's sent (../../../decision-review.tsx): what it does, to what,
//   what the buyer will read and the internal reason, then the button that names it. The page shows
//   the check and gives the words back by itself (./check.ts); only what's confirmed is sent. A check
//   stands for the case as it was read: once another step reads it changed, it's checked again.
// Each form posts to the server action before the page's scripts run too (T13), carrying the case's
// version and the API's time of the page's read; what was typed is the page's own state, kept on
// every failure (`sendWith`) and cleared once its step is done. A step the case no longer offers takes its
// form away: the words left in it are then said on their own, to be copied. How the last step ended shows over
// the actions, beside what was typed, and focus moves there. A refusal of the operator's roles ends
// every step and stands in the forms' place: the page's read no longer says what this operator may
// do, so no form is offered again until the page is read again. A case gone takes the record with it
// (T7). That answer settles its own step's key; another step still in doubt is said there, since
// reading the page again starts every step afresh.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { REASON_MAX } from "../../../../../src/command.ts";
import { decisionStepOf } from "../../../../../src/decision.ts";
import {
  offers,
  TEXT_MAX,
  type Allowed,
  type CaseAction,
  type Missing,
  type Outcome,
  type Reader,
  type Typed,
} from "../../../../../src/cases.ts";
import type { Look, LookChoice } from "../../../../../src/follow.ts";
import type { StudioOperation } from "../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { sendWith } from "../../../send-with.ts";
import { DecisionReview } from "../../../decision-review.tsx";
import { Facts, type Fact } from "../../../facts.tsx";
import { PressKey } from "../../../press-key.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { caseStep } from "./actions.ts";
import { DECISIONS, isDecided, review, type Decided } from "./check.ts";
import type { CaseActionState, Result } from "./steps.ts";
import { TextField } from "./text-field.tsx";
import { Doing } from "../../../../interrupted.tsx";

const DONE: Readonly<Record<CaseAction, StringKey>> = {
  take: "cases.actions.doneTake",
  note: "cases.actions.doneNote",
  message: "cases.actions.doneMessage",
  shop: "cases.actions.doneShop",
  news: "cases.actions.doneNews",
  resolve: "cases.actions.doneResolve",
  answer_appeal: "cases.actions.doneAnswer",
  answer_shop: "cases.actions.doneAnswerShop",
};

/** What a decision's words are asked as, by who reads them. */
const READS: Readonly<Record<Reader, { readonly label: StringKey; readonly missing: StringKey }>> = {
  buyer: { label: "cases.actions.buyerMessageLabel", missing: "cases.actions.missingMessage" },
  shop: { label: "cases.actions.shopMessageLabel", missing: "cases.actions.missingShopMessage" },
  team: { label: "cases.actions.studioMessageLabel", missing: "cases.actions.missingStudioMessage" },
};

/** What's said of a case nobody closes. */
const ENDS_ALONE: Readonly<Record<NonNullable<Allowed["endsAlone"]>, StringKey>> = {
  money: "cases.actions.endsAlone",
  purchase: "cases.actions.endsWithPurchase",
  purchase_over: "cases.actions.purchaseOver",
};

/** The operation an action sends, for a refusal of the operator's roles. */
const OPERATION: Readonly<Record<CaseAction, StudioOperation>> = {
  take: "updateStudioSupportCase",
  note: "updateStudioSupportCase",
  message: "updateStudioSupportCase",
  shop: "writeToStudioCaseShop",
  news: "promiseStudioCaseNews",
  resolve: "resolveStudioSupportCase",
  answer_appeal: "resolveStudioSupportCase",
  answer_shop: "answerStudioShopAppeal",
};

/** How the last step ended; nothing for a step refused for a missing field (said beside the field) or
 * a decision being checked, but that an earlier send is still in doubt, which every ending says. */
function ResultPanel({
  action,
  result,
  offered,
  doubt,
}: {
  readonly action: CaseAction;
  readonly result: Exclude<Result, { readonly kind: "gone" | "forbidden" }>;
  /** Whether the case, as it stands now, still offers the step: its words are then kept in its form. */
  readonly offered: boolean;
  /** An earlier send of the page still in doubt: a refusal then says it may have been made, never that
   * nothing changed. */
  readonly doubt: boolean;
}) {
  const panel = (title: StringKey, line: StringKey) => (
    <StatusPanel tone="neutral" title={t(title)} role="alert" titleId="result-title" level={3}>
      <p>{t(line)}</p>
      {doubt && result.kind !== "unknown" ? <p className="strong">{t("common.earlier")}</p> : null}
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
      return offered
        ? panel("cases.actions.changedTitle", "cases.actions.changed")
        : panel("cases.actions.stateTitle", "cases.actions.state");
    case "state":
      return panel("cases.actions.stateTitle", "cases.actions.state");
    case "outcome":
      return panel("cases.actions.stateTitle", "cases.actions.outcomeRefused");
    case "past":
      return panel(doubt ? "review.notTakenTitle" : "cases.actions.failedTitle", "refunds.follow.past");
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "cases.actions.failedTitle")}
          role="alert"
          titleId="result-title"
          level={3}
        >
          {doubt ? <p className="strong">{t("common.earlier")}</p> : <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** What an admin types for a decision. */
interface Words {
  readonly reply: string;
  readonly reason: string;
}
const NO_WORDS: Words = { reply: "", reason: "" };

/** The words left in the forms of steps the case no longer offers, each under its field's name; nothing when there
 * are none. */
function LeftWords({
  texts,
  doubt,
}: {
  readonly texts: readonly { readonly label: StringKey; readonly text: string }[];
  /** A send of one of these steps got no answer: its words may have been recorded. */
  readonly doubt: boolean;
}) {
  const left = texts.map(({ label, text }) => ({ label, text: text.trim() })).filter(({ text }) => text !== "");
  return left.length === 0 ? null : (
    <div>
      <h3>{t(doubt ? "review.typedInDoubt" : "review.typed")}</h3>
      <Facts
        stacked
        facts={left.map(({ label, text }) => ({
          label: t(label),
          value: <span className="kept-text">{text}</span>,
          long: true,
        }))}
      />
    </div>
  );
}

/** The fields' own names in the page, since two decisions may stand on it: the buyer's appeal, and the shop's. */
const fieldsOf = (action: Decided) =>
  action === "answer_shop"
    ? { form: "shop-appeal", reply: "field-shop-appeal-reply", reason: "field-shop-appeal-reason" }
    : { form: undefined, reply: "field-reply", reason: "field-reason" };

/** The decision being checked, and the version of the case it's checked at. */
interface Checked {
  readonly action: Decided;
  readonly version: number;
}

/** What's checked after a decision's step: shown for it, at the page's own version; sent and not settled, at the one
 * it was checked at, so that sending it again is the same words (T54); any other ending, none. */
function checkedAt(
  { action, result }: NonNullable<CaseActionState["last"]>,
  version: number,
  before: Checked | null,
): Checked | null {
  if (!isDecided(action)) return before;
  if (result.kind === "review") return { action, version };
  if (result.kind !== "unknown" && result.kind !== "refused") return null;
  return { action, version: before?.action === action ? before.version : version };
}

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
  instead,
  reader,
  saysTheEnd,
  unread,
  withShop,
  warnShop,
  askingHolds,
  looks,
  decideHref,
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
  /** What stands in place of the steps, for whoever has a part in the case's money (FQ150). */
  readonly instead: ReactNode;
  /** Who reads what a decision says. */
  readonly reader: Reader;
  /** Whether closing the case writes to that reader. */
  readonly saysTheEnd: boolean;
  /** What says that no buyer reads the case, for one its buyer didn't open. */
  readonly unread: StringKey | null;
  /** Whether a shop reads a side of the case too. */
  readonly withShop: boolean;
  /** Whether a buyer is behind the case, whom the shop must read nothing of (T9). */
  readonly warnShop: boolean;
  /** Whether asking the shop would hold the sale's money, which this case doesn't (FQ145). */
  readonly askingHolds: boolean;
  /** The dates a buyer's next news may be given for, counted from the page's read. */
  readonly looks: readonly LookChoice[];
  /** The page that decides about what the shop supplied. */
  readonly decideHref: string;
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
  const [toShop, setToShop] = useState(() => typedFor("shop")?.text ?? "");
  const [asks, setAsks] = useState(() => typedFor("shop")?.question ?? true);
  const [look, setLook] = useState<Look | null>(() => typedFor("news")?.look ?? null);
  const [outcome, setOutcome] = useState<Outcome | null>(() => typedFor("resolve")?.outcome ?? null);
  const wordsFor = (action: Decided): Words => {
    const typed = typedFor(action);
    return typed === null ? NO_WORDS : { reply: typed.message ?? "", reason: typed.reason };
  };
  const [words, setWords] = useState<Readonly<Record<Decided, Words>>>(() => ({
    resolve: wordsFor("resolve"),
    answer_appeal: wordsFor("answer_appeal"),
    answer_shop: wordsFor("answer_shop"),
  }));
  const [open, setOpen] = useState<CaseAction | null>(() =>
    state.last === undefined || state.last.action === "take" ? null : stillOpen(state.last),
  );
  const [check, setCheck] = useState<Checked | null>(() =>
    state.last === undefined ? null : checkedAt(state.last, version, null),
  );

  // The only outcome a case allows isn't a choice: it's said, not asked.
  const [only, ...others] = allowed.resolve;
  const chosen =
    only !== undefined && others.length === 0
      ? only
      : outcome !== null && allowed.resolve.includes(outcome)
        ? outcome
        : null;
  /** Whether a decision writes to someone: closing a case may tell nobody. */
  const writes = (action: Decided) => action !== "resolve" || saysTheEnd;
  // The button pressed says "Envoi…" while its step runs; the others keep their names, disabled.
  const [pressed, setPressed] = useState<string | null>(null);
  const submitFor = (action: CaseAction) => {
    const send = sendWith(act);
    return (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
      const step = decisionStepOf(new FormData(event.currentTarget, event.nativeEvent.submitter).get("step"));
      if (isDecided(action) && step !== "confirm") {
        event.preventDefault();
        const typed: Typed = {
          text: "",
          message: writes(action) ? words[action].reply : null,
          reason: words[action].reason,
          outcome: action === "resolve" ? chosen : null,
          question: false,
          look: null,
        };
        setOwn({ over: answered, state: review(answered, action, typed, step, readAt) });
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
      setCheck(checkedAt(last, version, check));
      if (last.result.kind === "done") {
        if (last.action === "note") setNote("");
        if (last.action === "message") setMessage("");
        if (last.action === "shop") {
          setToShop("");
          setAsks(true);
        }
        if (last.action === "news") setLook(null);
        if (isDecided(last.action)) {
          setOutcome(null);
          setWords({ ...words, [last.action]: NO_WORDS });
        }
      }
    }
  }

  const shown = useRef<CaseActionState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const { action, result } = state.last;
    const fields = fieldsOf(isDecided(action) ? action : "resolve");
    const first =
      action === "resolve" && document.getElementById("outcome-legend") !== null
        ? "outcome-legend"
        : document.getElementById(fields.reply) === null
          ? fields.reason
          : fields.reply;
    const target =
      result.kind === "review"
        ? "check-title"
        : result.kind === "edit"
          ? first
          : result.kind !== "missing"
            ? "result-title"
            : result.fields.includes("text")
              ? `field-${action}`
              : result.fields.includes("look")
                ? "field-look"
                : result.fields.includes("outcome")
                  ? "outcome-legend"
                  : result.fields.includes("message")
                    ? fields.reply
                    : fields.reason;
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
      <span className="secondary block">
        {t(choice === "closed" && !saysTheEnd ? "cases.actions.closedSilentHelp" : `cases.actions.${choice}Help`)}
      </span>
    </>
  );

  // The steps whose form is gone, with the words each still holds.
  const goneSteps = ([...DECISIONS, "message", "shop"] as const).filter((action) => !offers(allowed, action));
  const textsOf = (action: (typeof goneSteps)[number]) =>
    action === "message"
      ? [{ label: "cases.actions.messageLabel" as const, text: message }]
      : action === "shop"
        ? [{ label: "cases.actions.shopLabel" as const, text: toShop }]
        : [
            { label: READS[action === "answer_shop" ? "shop" : reader].label, text: words[action].reply },
            { label: "cases.actions.reasonLabel" as const, text: words[action].reason },
          ];
  /** A decision's row: its words, then its check in their place. */
  const decision = (action: Decided, title: StringKey) => {
    const { reply, reason } = words[action];
    const ids = fieldsOf(action);
    // A shop's appeal is answered to the shop; the others, to whoever reads the case.
    const to = action === "answer_shop" ? "shop" : reader;
    const forReader = t(READS[to].label);
    const help = action === "answer_shop" ? "cases.actions.shopAppealHelp" : "cases.actions.appealHelp";
    const never =
      to === "shop" && warnShop
        ? t("cases.actions.shopHelp")
        : to === "buyer" && withShop
          ? t("cases.actions.buyerHelp")
          : null;
    const type = (next: Partial<Words>) => {
      setWords({ ...words, [action]: { ...words[action], ...next } });
    };
    const ready = action !== "resolve" || chosen !== null;
    return row(
      action,
      title,
      check?.action === action && check.version === version && ready ? (
        <>
          <input type="hidden" name="outcome" value={action === "resolve" ? (chosen ?? "") : ""} />
          {writes(action) ? <input type="hidden" name="message" value={reply} /> : null}
          <input type="hidden" name="reason" value={reason} />
          <DecisionReview
            facts={[
              {
                label: t("cases.actions.outcomeLabel"),
                value:
                  action === "resolve" ? (
                    chosen === null ? null : (
                      effect(chosen)
                    )
                  ) : (
                    <>
                      <span className="strong block">{t(title)}</span>
                      <span className="secondary block">{t(help)}</span>
                    </>
                  ),
              },
              ...concerns,
              writes(action) ? { label: forReader, value: <span className="kept-text">{reply.trim()}</span> } : null,
              { label: t("cases.actions.reasonLabel"), value: <span className="kept-text">{reason.trim()}</span> },
            ]}
            confirm={
              action !== "resolve" || chosen === null
                ? t("cases.actions.appealConfirm")
                : t(`cases.actions.${chosen}Confirm`)
            }
            disabled={pending}
            sending={sending(action)}
            asked={shownHere}
          />
        </>
      ) : (
        <>
          {action !== "resolve" ? (
            <p className="secondary">{t(help)}</p>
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
          {writes(action) ? (
            <TextField
              id={ids.reply}
              name="message"
              label={forReader}
              help={never}
              missing={
                !missing(action, "message")
                  ? null
                  : tooLong(reply, TEXT_MAX)
                    ? t("cases.actions.tooLong", { max: TEXT_MAX })
                    : t(READS[to].missing)
              }
              value={reply}
              onChange={(next) => {
                type({ reply: next });
              }}
            />
          ) : null}
          <ReasonField
            {...(ids.form === undefined ? {} : { form: ids.form })}
            label={t("cases.actions.reasonLabel")}
            help={t(withShop ? "cases.actions.reasonHelpBoth" : "cases.actions.reasonHelp")}
            missing={
              tooLong(reason, REASON_MAX)
                ? t("cases.actions.tooLong", { max: REASON_MAX })
                : t("cases.actions.missingReason")
            }
            placeholder=""
            value={reason}
            required
            invalid={missing(action, "reason")}
            onChange={(next) => {
              type({ reason: next });
            }}
            onBlur={() => undefined}
          />
          <button type="submit" name="step" value="review" className="primary" disabled={pending}>
            {t("review.open")}
          </button>
        </>
      ),
    );
  };

  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">{record}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("cases.actions.title")}</h2>
          {refusal === null ? (
            last === undefined || last.result.kind === "forbidden" ? null : (
              <ResultPanel
                action={last.action}
                result={last.result}
                offered={offers(allowed, last.action)}
                doubt={doubt}
              />
            )
          ) : (
            <Refused
              operation={last === undefined ? "updateStudioSupportCase" : OPERATION[last.action]}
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
          {refusal === null ? instead : null}
          {refusal !== null ? null : (
            <LeftWords
              texts={goneSteps.flatMap(textsOf)}
              doubt={goneSteps.some((action) => state.unanswered[action] !== undefined)}
            />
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
          {refusal !== null || allowed.decideAfter === null ? null : (
            <p>
              {t(allowed.decideAfter === "question" ? "cases.actions.askShopFirst" : "cases.actions.shopAnswersFirst")}
            </p>
          )}
          {refusal !== null || !allowed.decide ? null : (
            <div className="stack">
              <Link
                className={allowed.take || open !== null ? "secondary-button" : "primary"}
                href={decideHref}
                prefetch={false}
              >
                {t("cases.actions.decide")}
              </Link>
              <p className="secondary">
                {t(allowed.endsAlone === "purchase" ? "cases.actions.decideHelpOne" : "cases.actions.decideHelp")}
              </p>
            </div>
          )}
          {refusal !== null || !allowed.note ? null : (
            <div className="action-rows">
              {row(
                "note",
                "cases.actions.noteOpen",
                <>
                  <TextField
                    id="field-note"
                    name="text"
                    label={t(withShop ? "cases.actions.noteLabelBoth" : "cases.actions.noteLabel")}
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
                        help={withShop ? t("cases.actions.buyerHelp") : null}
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
              {allowed.shop
                ? row(
                    "shop",
                    "cases.actions.shopOpen",
                    <>
                      <TextField
                        id="field-shop"
                        name="text"
                        label={t("cases.actions.shopLabel")}
                        help={warnShop ? t("cases.actions.shopHelp") : null}
                        missing={textMissing("shop", toShop)}
                        value={toShop}
                        onChange={setToShop}
                      />
                      {allowed.shopQuestion ? (
                        <label className="choice">
                          <input
                            type="checkbox"
                            name="question"
                            value="yes"
                            checked={asks}
                            onChange={(event) => {
                              setAsks(event.target.checked);
                            }}
                          />
                          <span>
                            <span className="block">{t("cases.actions.shopAsks")}</span>
                            {askingHolds ? (
                              <span className="secondary block">{t("cases.actions.shopAsksHolds")}</span>
                            ) : null}
                          </span>
                        </label>
                      ) : (
                        <p className="secondary">{t("cases.actions.shopNoQuestion")}</p>
                      )}
                      <button type="submit" className="primary" disabled={pending}>
                        <Doing pending={sending("shop")} busy={t("cases.actions.sending")}>
                          {t("cases.actions.shopSubmit")}
                        </Doing>
                      </button>
                    </>,
                  )
                : null}
              {allowed.news
                ? row(
                    "news",
                    "cases.actions.newsOpen",
                    <>
                      <p className="secondary">{t("cases.actions.newsHelp")}</p>
                      <fieldset className="choices" aria-describedby="news-look-error">
                        <legend className="card-lead">{t("cases.actions.newsLabel")}</legend>
                        {looks.map((choice, index) => (
                          <label key={choice.look} className="choice helped">
                            <input
                              type="radio"
                              name="look"
                              {...(index === 0 ? { id: "field-look" } : {})}
                              value={choice.look}
                              checked={look === choice.look}
                              onChange={() => {
                                setLook(choice.look);
                              }}
                            />
                            <span>
                              <span className="strong block">{choice.label}</span>
                              <span className="secondary block">{choice.when}</span>
                            </span>
                          </label>
                        ))}
                        <p id="news-look-error" className="field-error" role="alert">
                          {missing("news", "look") ? t("refunds.follow.missing") : null}
                        </p>
                      </fieldset>
                      <button type="submit" className="primary" disabled={pending}>
                        <Doing pending={sending("news")} busy={t("cases.actions.sending")}>
                          {t("cases.actions.newsSubmit")}
                        </Doing>
                      </button>
                    </>,
                  )
                : null}
              {allowed.resolve.length > 0 ? decision("resolve", "cases.actions.resolveOpen") : null}
              {allowed.answerAppeal ? decision("answer_appeal", "cases.actions.appealOpen") : null}
              {allowed.answerShop ? decision("answer_shop", "cases.actions.shopAppealOpen") : null}
            </div>
          )}
          {refusal === null && allowed.endsAlone !== null ? <p>{t(ENDS_ALONE[allowed.endsAlone])}</p> : null}
          {refusal === null && allowed.forAdmin !== null ? (
            <p>{t(allowed.forAdmin === "decision" ? "cases.actions.adminOnly" : "cases.actions.adminAnswers")}</p>
          ) : null}
          {refusal === null && unread !== null ? <p className="secondary">{t(unread)}</p> : null}
        </section>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}
