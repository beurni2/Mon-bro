"use client";
// What's to be done about a refund (S10; spec §17, §30; ux §20; studio §9.3; UX10; F12, F16; T34, T41, T54),
// beside what's known of it: what's wrong and what it means for the buyer; then one action at a time, as the API
// allows it, « Vérifier le statut » while the partner may still say how this one ended, or « Relancer le
// remboursement » once it said that this one gave nothing back, shown for a check before it's sent; then
// « Suivi », who follows it and when they look again. How the last press ended stands over them and takes the
// focus. Once the refund is gone, or the role, nothing of it stays on the page (T6, T7).
// The forms post to the server action before the page's scripts run too (T13). What was typed in one stays until
// that one's press is done, whatever another form's did; and a send with no answer is named until it's settled.
import { formatAmount } from "@monbro/domain/format";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { decisionStepOf } from "../../../../../src/decision.ts";
import { partnerWords } from "../../../../../src/payments.ts";
import {
  NOTHING_TYPED,
  refundHref,
  type Following,
  type Look,
  type LookChoice,
  type Typed,
} from "../../../../../src/refunds.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { Doing } from "../../../../interrupted.tsx";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { WithReferences } from "../../../assistance/masked.tsx";
import { DecisionReview } from "../../../decision-review.tsx";
import { Facts, Lines } from "../../../facts.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { refundStep } from "./actions.ts";
import { review } from "./review.ts";
import type { Action, Ending, RefundState } from "./steps.ts";

/** The refund as the forms need it. */
export interface Asked {
  readonly id: string;
  readonly version: number;
  /** The API's time when the page read it: the dates of « Suivi » count from it (T1). */
  readonly readAt: string;
  readonly amountXof: number;
  readonly canCheck: boolean;
  readonly canResend: boolean;
  /** Something is wrong with it, or someone follows it already, and it isn't finished. */
  readonly followed: boolean;
  readonly following: Following | null;
  /** « À revoir », written in full. */
  readonly nextLook: string | null;
  readonly looks: readonly LookChoice[];
}

type Last = NonNullable<RefundState["last"]>;

const OPERATIONS = {
  check: "reconcileStudioRefund",
  relaunch: "relaunchStudioRefund",
  follow: "followStudioRefund",
} as const;

/** Whether a press is done, so that its form starts empty; the partner not asked, its reason serves again. */
const isDone = ({ ending }: Last): boolean =>
  ending.kind === "relaunched" ||
  ending.kind === "followed" ||
  (ending.kind === "asked" && ending.reply !== "unreachable" && ending.reply !== "asked_recently");

/** What a form starts from: what was typed when its last press wasn't done. */
const keptBy = (last: Last | undefined, action: Action): Typed =>
  last === undefined || last.action !== action || isDone(last) ? NOTHING_TYPED : last.typed;

/** Each send that got no answer and isn't settled, in words that name it; not the one the panel is about. */
const doubtsOf = ({ unanswered, followDoubt, last }: RefundState): readonly StringKey[] => {
  const said = last?.ending.kind === "noAnswer" ? last.action : null;
  return [
    ...(unanswered !== undefined && said !== "relaunch" ? (["refunds.relaunch.earlier"] as const) : []),
    ...(followDoubt === true && said !== "follow" ? (["refunds.follow.earlier"] as const) : []),
  ];
};

/** Where the focus goes once a press ended. */
function targetOf({ action, ending }: Last): string {
  switch (ending.kind) {
    case "review":
      return "check-title";
    case "edit":
      return `field-${action}-reason`;
    case "missing":
      return `field-${action}-${ending.fields[0] ?? "reason"}`;
    default:
      return "result-title";
  }
}

export function RefundRecord({
  head,
  goneHead,
  record,
  history,
  trouble,
  refund,
}: {
  readonly head: ReactNode;
  readonly goneHead: ReactNode;
  readonly record: ReactNode;
  readonly history: ReactNode;
  /** What's wrong with it, what it waits for or what took its place; null when there's nothing to say. */
  readonly trouble: ReactNode;
  readonly refund: Asked;
}) {
  const [answered, act, pending] = useStep(refundStep, {});
  // The new refund's check, or its reason again, shown by the page over the last answer it stands on.
  const [own, setOwn] = useState<{ readonly over: RefundState; readonly state: RefundState } | null>(null);
  const shownHere = own !== null && own.over === answered;
  const state = shownHere ? own.state : answered;
  const [sent, setSent] = useState<Action | null>(null);
  const shown = useRef<RefundState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before !== null && state.last !== undefined) document.getElementById(targetOf(state.last))?.focus();
  }, [state]);

  // How many presses of each form are done: each one starts it anew (adjusted during render, React's own pattern).
  const [{ seen, done }, setDone] = useState({ seen: state, done: { check: 0, relaunch: 0, follow: 0 } });
  const last = state.last;
  if (seen !== state) {
    const more = last !== undefined && isDone(last) ? { [last.action]: done[last.action] + 1 } : {};
    setDone({ seen: state, done: { ...done, ...more } });
  }

  const doubt = state.unanswered !== undefined || state.followDoubt === true;
  if (last?.ending.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation={OPERATIONS[last.action]}
          scope="action"
          roles={last.ending.roles}
          reference={last.ending.reference}
          titleId="result-title"
          earlier={doubt}
        />
      </>
    );
  }
  if (last?.ending.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("refunds.page.notFoundTitle")} role="alert" titleId="result-title">
          <p>{t("refunds.page.notFound")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }

  const send = sendWith(act);
  const submit = (action: Action) => (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    setSent(action);
    send(event);
  };
  const relaunch = (typed: Typed) => (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    const step = decisionStepOf(new FormData(event.currentTarget, event.nativeEvent.submitter).get("step"));
    if (step === "confirm") {
      submit("relaunch")(event);
      return;
    }
    event.preventDefault();
    setOwn({ over: answered, state: review(answered, typed, step) });
  };
  const form = (action: Action) => ({
    action: act,
    last: last?.action === action ? last : undefined,
    kept: keptBy(last, action),
    pending,
    sending: pending && sent === action,
    hidden: (
      <>
        <input type="hidden" name="action" value={action} />
        <input type="hidden" name="refund" value={refund.id} />
        <input type="hidden" name="version" value={refund.version} />
        <input type="hidden" name="read-at" value={refund.readAt} />
      </>
    ),
  });
  const { canCheck, canResend, followed } = refund;
  const panel = last === undefined ? null : <EndingPanel last={last} state={state} explained={trouble !== null} />;
  // The new refund's own link stands in for the one its place on the page would give.
  const above = last?.ending.kind === "relaunched" ? null : trouble;
  const aside = above !== null || panel !== null || canCheck || canResend || followed;
  return (
    <>
      {head}
      <div className={aside ? "record" : "stack"}>
        {/* What to do comes first, also where it stands under the head (below 1024 points). */}
        {aside ? (
          <div className="record-actions stack">
            {above}
            {panel}
            {canCheck ? (
              <CheckForm key={`check-${String(done.check)}`} {...form("check")} onSubmit={submit("check")} />
            ) : null}
            {canResend ? (
              <RelaunchForm
                key={`relaunch-${String(done.relaunch)}`}
                {...form("relaunch")}
                amountXof={refund.amountXof}
                asked={shownHere}
                onSubmit={relaunch}
              />
            ) : null}
            {followed ? (
              <Follow
                key={`follow-${String(done.follow)}`}
                {...form("follow")}
                refund={refund}
                onSubmit={submit("follow")}
              />
            ) : null}
          </div>
        ) : null}
        <div className="record-main">{record}</div>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}

interface FormProps {
  readonly action: (form: FormData) => void;
  /** This form's last press, when it was the page's last. */
  readonly last: Last | undefined;
  readonly kept: Typed;
  readonly pending: boolean;
  readonly sending: boolean;
  /** The refund, its version and the form's name. */
  readonly hidden: ReactNode;
}
type OnSubmit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => void;

const lacks = (last: Last | undefined, field: keyof Typed): boolean =>
  last?.ending.kind === "missing" && last.ending.fields.includes(field);

function CheckForm({ action, last, kept, pending, sending, hidden, onSubmit }: FormProps & { onSubmit: OnSubmit }) {
  const [reason, setReason] = useState(kept.reason);
  return (
    <form action={action} onSubmit={onSubmit} className="stack" aria-labelledby="ask-title" noValidate>
      <h2 id="ask-title">{t("refunds.check.title")}</h2>
      <p>{t("refunds.check.about")}</p>
      {hidden}
      <ReasonField
        form="check"
        label={t("refunds.reason.label")}
        help={t("refunds.reason.help")}
        missing={t("refunds.reason.missing")}
        value={reason}
        required
        invalid={lacks(last, "reason")}
        onChange={setReason}
      />
      <button type="submit" className="primary" disabled={pending}>
        <Doing pending={sending} busy={t("refunds.check.asking")}>
          {t("refunds.check.submit")}
        </Doing>
      </button>
    </form>
  );
}

/** Whether the new refund stands to be checked: shown for it, or sent and not settled, so that sending it again
 * is the same words (T54). */
const checking = (last: Last | undefined) =>
  last !== undefined && (["review", "noAnswer", "refused"] as readonly Ending["kind"][]).includes(last.ending.kind);

function RelaunchForm({
  action,
  last,
  kept,
  pending,
  sending,
  hidden,
  amountXof,
  asked,
  onSubmit,
}: FormProps & {
  readonly amountXof: number;
  /** The page's own scripts just put the check where the form was. */
  readonly asked: boolean;
  readonly onSubmit: (typed: Typed) => OnSubmit;
}) {
  const [reason, setReason] = useState(kept.reason);
  return (
    <form
      action={action}
      onSubmit={onSubmit({ ...NOTHING_TYPED, reason })}
      className="stack"
      aria-labelledby="relaunch-title"
      noValidate
    >
      <h2 id="relaunch-title">{t("refunds.relaunch.title")}</h2>
      {hidden}
      {checking(last) ? (
        <>
          <input type="hidden" name="reason" value={reason} />
          <DecisionReview
            facts={[
              { label: t("refunds.page.amount"), value: formatAmount(amountXof), figure: true },
              {
                label: t("refunds.relaunch.what"),
                value: <Lines lines={[t("refunds.relaunch.effect"), t("refunds.relaunch.closes")]} />,
              },
              { label: t("refunds.reason.label"), value: <span className="kept-text">{reason.trim()}</span> },
            ]}
            confirm={t("refunds.relaunch.confirm")}
            disabled={pending}
            sending={sending}
            asked={asked}
          />
        </>
      ) : (
        <>
          <p>{t("refunds.relaunch.about")}</p>
          <ReasonField
            form="relaunch"
            label={t("refunds.reason.label")}
            help={t("refunds.reason.help")}
            missing={t("refunds.reason.missing")}
            value={reason}
            required
            invalid={lacks(last, "reason")}
            onChange={setReason}
          />
          <button type="submit" name="step" value="review" className="primary" disabled={pending}>
            {t("review.open")}
          </button>
        </>
      )}
    </form>
  );
}

function Follow({
  action,
  last,
  kept,
  pending,
  sending,
  hidden,
  refund: { following, nextLook, looks },
  onSubmit,
}: FormProps & { readonly refund: Asked; readonly onSubmit: OnSubmit }) {
  const [look, setLook] = useState<Look | null>(kept.look);
  const [note, setNote] = useState(kept.note);
  // Open while its last press waits for something from the operator.
  const [open, setOpen] = useState(last !== undefined && last.ending.kind !== "followed");
  const undated = lacks(last, "look");
  return (
    <section className="stack" aria-labelledby="follow-title">
      <h2 id="follow-title">{t("refunds.follow.title")}</h2>
      {following === null ? null : (
        <Facts
          facts={[
            {
              label: t("refunds.follow.by"),
              value: following.by === "" ? t("refunds.list.team") : following.by,
            },
            nextLook === null ? null : { label: t("refunds.follow.look"), value: nextLook },
          ]}
        />
      )}
      <ActionRow
        group="refund-action"
        title={t(following === null ? "refunds.follow.start" : "refunds.follow.change")}
        open={open}
        onOpen={setOpen}
      >
        <form action={action} onSubmit={onSubmit} className="stack" noValidate>
          {hidden}
          <p>{t("refunds.follow.about")}</p>
          <fieldset className="choices" aria-describedby="follow-look-error">
            <legend>{t("refunds.follow.when")}</legend>
            {looks.map((choice, index) => (
              <label key={choice.look} className="choice helped">
                <input
                  type="radio"
                  name="look"
                  {...(index === 0 ? { id: "field-follow-look" } : {})}
                  value={choice.look}
                  aria-invalid={undated}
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
            <p id="follow-look-error" className="field-error" role="alert">
              {undated ? t("refunds.follow.missing") : null}
            </p>
          </fieldset>
          <ReasonField
            form="follow"
            name="note"
            label={t("refunds.follow.note")}
            help={t("refunds.follow.noteHelp")}
            missing={t("review.noteTooLong")}
            value={note}
            required={false}
            invalid={lacks(last, "note")}
            onChange={setNote}
          />
          <button type="submit" className="primary" disabled={pending}>
            <Doing pending={sending} busy={t("refunds.follow.sending")}>
              {t("refunds.follow.submit")}
            </Doing>
          </button>
        </form>
      </ActionRow>
    </section>
  );
}

/** How the last press ended; nothing for one that lacked a field (said beside it) or a new refund being checked.
 * Then each earlier send still in doubt. */
function EndingPanel({
  last: { action, ending },
  state,
  explained,
}: {
  readonly last: Last;
  readonly state: RefundState;
  /** What's wrong with the refund stands above, with what happens next. */
  readonly explained: boolean;
}) {
  const doubts = doubtsOf(state).map((key) => (
    <p key={key} className="strong">
      {t(key)}
    </p>
  ));
  const said = (tone: "neutral" | "confirmed" | "critical", title: StringKey, ...lines: readonly ReactNode[]) => (
    <StatusPanel tone={tone} title={t(title)} role={tone === "confirmed" ? "status" : "alert"} titleId="result-title">
      {lines.map((line, index) => (typeof line === "string" ? <p key={index}>{line}</p> : line))}
      {doubts}
    </StatusPanel>
  );
  switch (ending.kind) {
    case "missing":
    case "review":
    case "edit":
      return doubts;
    case "asked":
      return (
        <AskedPanel ending={ending} explained={explained}>
          {doubts}
        </AskedPanel>
      );
    case "relaunched":
      return said(
        "confirmed",
        "refunds.relaunch.doneTitle",
        <p key="reference">
          <WithReferences text={t("refunds.relaunch.done", { reference: ending.reference })} />
        </p>,
        <Link key="open" className="link-button" href={refundHref(ending.id)} prefetch={false}>
          {t("refunds.page.replacedBy")}
        </Link>,
      );
    case "followed":
      return said("confirmed", "refunds.follow.doneTitle");
    case "noAnswer":
      switch (action) {
        case "check":
          return said("critical", "payments.check.failedTitle", t("refunds.check.failed"), t("common.help"));
        case "relaunch":
          return said("neutral", "refunds.relaunch.unknownTitle", t("refunds.relaunch.unknown"));
        case "follow":
          return said("neutral", "refunds.follow.unknownTitle", t("refunds.follow.unknown"));
      }
    // eslint-disable-next-line no-fallthrough -- every action of the inner switch returns.
    case "changed":
      return said(
        "neutral",
        "refunds.changedTitle",
        t(ending.mine === true ? "refunds.follow.maybeYours" : "refunds.changed"),
      );
    case "state":
      return action === "follow"
        ? said("neutral", "refunds.follow.notTitle", t("refunds.follow.state"))
        : said("neutral", "refunds.relaunch.stateTitle", t("refunds.relaunch.state"));
    case "past":
      return said("neutral", "refunds.follow.notTitle", t("refunds.follow.past"));
    case "refused":
      return said(
        "critical",
        "review.notTakenTitle",
        doubts.length === 0 ? t("common.unchangedRefused") : null,
        t("common.reference", { reference: ending.reference }),
        t("common.help"),
      );
    case "gone":
    case "forbidden":
      return null;
  }
}

function AskedPanel({
  ending: { reply, said, state },
  explained,
  children,
}: {
  readonly ending: Extract<Ending, { kind: "asked" }>;
  readonly explained: boolean;
  readonly children: ReactNode;
}) {
  const words = {
    // Green once the refund itself is confirmed: the partner's word alone may be about another sum (T34).
    answered: [
      said === null ? t("payments.check.answered") : t("payments.check.answeredSaid", { said: partnerWords(said) }),
      // It never had the instruction: the server sends the same one again by itself (T41).
      said === "not_received" && !explained ? t("refunds.check.sentAgain") : null,
    ],
    unreachable: [t("payments.check.unreachable"), t("payments.check.unreachableBody")],
    asked_recently: [t("payments.check.asked_recently"), t("payments.check.askedRecentlyBody")],
    nothing_to_ask: [t("payments.check.nothing_to_ask"), t("refunds.check.nothingToAskBody")],
  } as const satisfies Record<typeof reply, readonly [string, string | null]>;
  const [title, line] = words[reply];
  return (
    <StatusPanel
      tone={reply === "answered" && state === "confirmed" ? "confirmed" : "neutral"}
      title={title}
      role="status"
      titleId="result-title"
    >
      {line === null ? null : <p>{line}</p>}
      {children}
    </StatusPanel>
  );
}
