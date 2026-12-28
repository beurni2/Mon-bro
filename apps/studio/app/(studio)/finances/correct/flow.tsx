"use client";
// Correcting Mon Bro's accounts for a difference with the partner (S12) or a payment it took back (S07; spec §16, §17;
// ux §20; FQ127; T6, T7, T34, T38, T43, T54), one thing at a time:
// - a correction to propose: what happened, among what the server offers, each with what it would change, and why;
// - the one that waits: approved or refused by somebody else than whoever proposed it, who may only cancel it;
// - money to give back to whoever paid it.
// How the last press ended stands over the form and takes the focus (T51). A send that got no answer is held as it was
// sent: the only press left is the same one, whose answer settles it (T54). What was typed stays when the record moved.
// The form posts to the server action before the page's scripts run too (T13). Once the record is gone, or the role,
// nothing of it stays on the page (T6, T7).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { TEXT_MAX } from "../../../../src/cases.ts";
import { REASON_MAX } from "../../../../src/command.ts";
import { NOTHING_TYPED, type Missing, type Typed } from "../../../../src/correcting.ts";
import type { Corrected } from "../../../../src/corrections.ts";
import { refundHref } from "../../../../src/refunds.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import { Doing } from "../../../interrupted.tsx";
import { useStep } from "../../../use-step.ts";
import { TextField } from "../../assistance/dossiers/[id]/text-field.tsx";
import { Facts, Lines } from "../../facts.tsx";
import { Leave } from "../../leave.tsx";
import { PressKey } from "../../press-key.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { sendWith } from "../../send-with.ts";
import { StatusPanel } from "../../status.tsx";
import { correctStep } from "./actions.ts";
import type { Job } from "./job.ts";
import type { CorrectState, Ending } from "./steps.ts";
import { Waited } from "./waited.tsx";

/** What the record is called: once it's gone, once it changed, and on the way back to it. */
const RECORD_WORDS = {
  case: {
    goneTitle: "cases.actions.goneTitle",
    gone: "cases.actions.gone",
    changedTitle: "cases.actions.changedTitle",
    back: "cases.decide.toCase",
    question: "corrections.case.question",
    missingKind: "corrections.case.missingKind",
    noneTitle: "cases.decide.nothingTitle",
    none: "cases.decide.nothing",
  },
  difference: {
    goneTitle: "differences.page.notFoundTitle",
    gone: "differences.page.notFound",
    changedTitle: "differences.changedTitle",
    back: "differences.page.back",
    question: "corrections.question",
    missingKind: "corrections.missingKind",
    noneTitle: "corrections.none.title",
    none: "corrections.none.body",
  },
} as const satisfies Readonly<Record<Corrected, Readonly<Record<string, StringKey>>>>;

/** Who the message is for: a case's shop, or, for one without a shop, the case itself, whose end it says. */
type MessageFor = "shop" | "case";
const MESSAGE_WORDS = {
  shop: {
    label: "cases.actions.shopMessageLabel",
    help: "cases.actions.shopHelp",
    missing: "cases.actions.missingShopMessage",
  },
  case: { label: "cases.case.studioMessage", help: null, missing: "corrections.case.missingEnd" },
} as const satisfies Readonly<Record<MessageFor, Readonly<Record<string, StringKey | null>>>>;

const FIELD_IDS: Readonly<Record<Missing, string>> = {
  kind: "kind-legend",
  reason: "field-reason",
  shopMessage: "field-shop-message",
};

/** One step of the page: a correction to propose, that very one to decide, or the money to give back. */
const stepOf = (act: Job["act"], correctionId: string | null): string => `${act} ${correctionId ?? ""}`;

type Submit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => void;

export function CorrectFlow({
  about,
  recordId,
  job,
  approved,
  messageFor = "shop",
  back,
  head,
  goneHead,
  record,
  unavailable = null,
}: {
  readonly about: Corrected;
  readonly recordId: string;
  readonly job: Job;
  /** What an approval has done, as the record's new read says; nothing when that read gave nothing. */
  readonly approved: readonly string[];
  readonly messageFor?: MessageFor;
  /** The record's page, as it was left. */
  readonly back: string;
  readonly head: ReactNode;
  /** The head of a record gone since it was read, or refused: nothing of it. */
  readonly goneHead: ReactNode;
  /** What's wrong, in a sentence. */
  readonly record: ReactNode;
  /** What the page shows when the record couldn't be read, but for something just done. */
  readonly unavailable?: ReactNode;
}) {
  const [state, act, pending] = useStep(correctStep, {});
  const { last } = state;
  // What's typed is one step's: a note about one correction never becomes another's, nor a new proposal's reason.
  const step = stepOf(job.act, job.act === "decide" ? job.correctionId : null);
  const lastStep = last === undefined ? null : stepOf(last.act, last.correctionId);
  const [typing, setTyping] = useState<Readonly<Record<string, Typed>>>({});
  const allTyped = { ...(last === undefined || lastStep === null ? {} : { [lastStep]: last.typed }), ...typing };
  const typed = allTyped[step] ?? NOTHING_TYPED;
  // Of the steps no longer there: kept to copy until the page is left.
  const unsaved = Object.entries(allTyped).flatMap(([one, words]) => (one === step ? [] : [words]));
  const shown = useRef<CorrectState | null>(null);
  const unread = unavailable !== null;
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const { ending } = state.last;
    const field = ending.kind === "missing" ? document.getElementById(FIELD_IDS[ending.fields[0] ?? "reason"]) : null;
    (field ?? document.getElementById("result-title"))?.focus();
  }, [state, unread]);

  const words = RECORD_WORDS[about];
  const ending = last?.ending;
  const doubt = state.unanswered !== undefined;
  if (ending?.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation={ending.operation}
          scope="action"
          roles={ending.roles}
          reference={ending.reference}
          titleId="result-title"
          earlier={doubt}
        />
      </>
    );
  }
  if (ending?.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t(words.goneTitle)} role="alert" titleId="result-title">
          <p>{t(words.gone)}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }
  const toRecord = (
    <Link className="secondary-button" href={back} prefetch={false}>
      {t(words.back)}
    </Link>
  );
  if (ending?.kind === "done") {
    return (
      <>
        {head}
        <DonePanel ending={ending} approved={approved} />
        <div className="actions-row">
          {ending.what === "givenBack" && ending.refund !== null ? (
            <Link className="primary" href={refundHref(ending.refund.id)} prefetch={false}>
              {t("payouts.held.openRefund", { reference: ending.refund.reference })}
            </Link>
          ) : null}
          {toRecord}
        </div>
      </>
    );
  }
  if (unread) {
    return (
      <>
        {unavailable}
        {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
      </>
    );
  }
  const panel =
    ending === undefined ? null : <EndingPanel ending={ending} doubt={doubt} changedTitle={words.changedTitle} />;
  if (job.act === "none") {
    const { waitsFor } = job;
    return (
      <>
        {head}
        {panel}
        <StatusPanel
          tone="neutral"
          title={t(job.giveBack === true ? "corrections.back.noneTitle" : words.noneTitle)}
          titleId="none-title"
        >
          {waitsFor === null ? <p>{job.soon ?? t(words.none)}</p> : <Waited wait={waitsFor} />}
        </StatusPanel>
        <Unsaved typed={unsaved} messageFor={messageFor} />
        {toRecord}
      </>
    );
  }
  const send = sendWith(act);
  const held = doubt && last !== undefined && lastStep === step ? last : null;
  return (
    <>
      {head}
      {panel}
      <Unsaved typed={unsaved} messageFor={messageFor} />
      {record}
      <form action={act} onSubmit={send satisfies Submit} className="edit-form" noValidate>
        <PressKey />
        <input type="hidden" name="about" value={about} />
        <input type="hidden" name="record" value={recordId} />
        <input type="hidden" name="act" value={job.act} />
        <input type="hidden" name="version" value={job.version} />
        {job.act === "decide" ? <input type="hidden" name="correction" value={job.correctionId} /> : null}
        <Fields
          job={job}
          back={back}
          words={words}
          messageWords={MESSAGE_WORDS[messageFor]}
          typed={held === null ? typed : held.typed}
          onType={(next) => {
            setTyping((before) => ({ ...before, [step]: next }));
          }}
          lacks={(field) => ending?.kind === "missing" && ending.fields.includes(field)}
          refused={ending?.kind === "missing" && ending.refused === true}
          held={held !== null}
        />
        <div className="actions-row">
          <Buttons job={job} held={held === null ? null : { decision: held.decision }} pending={pending} />
          <Leave href={back} pending={pending} words={doubt || !cancels(job) ? t(words.back) : null} />
        </div>
      </form>
    </>
  );
}

/** What was typed for steps that are no longer there. */
function Unsaved({ typed, messageFor }: { readonly typed: readonly Typed[]; readonly messageFor: MessageFor }) {
  const texts = typed
    .flatMap(({ shopMessage, reason }) => [
      [MESSAGE_WORDS[messageFor].label, shopMessage] as const,
      ["refunds.reason.label", reason] as const,
    ])
    .filter(([, text]) => text.trim() !== "");
  if (texts.length === 0) return null;
  return (
    <section className="stack">
      <h2>{t("review.typed")}</h2>
      <Facts
        facts={texts.map(([label, text]) => ({
          label: t(label),
          value: <span className="kept-text">{text.trim()}</span>,
          long: true,
        }))}
      />
    </section>
  );
}

function DonePanel({
  ending,
  approved,
}: {
  readonly ending: Extract<Ending, { readonly kind: "done" }>;
  readonly approved: readonly string[];
}) {
  const { what } = ending;
  const lines = what === "approved" ? approved : [t(`corrections.done.${what}`)];
  return (
    <StatusPanel tone="confirmed" title={t(`corrections.done.${what}Title`)} role="status" titleId="result-title">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </StatusPanel>
  );
}

/** How the last press ended; nothing for one that lacked a field (said beside it). */
function EndingPanel({
  ending,
  doubt,
  changedTitle,
}: {
  readonly ending: Ending;
  readonly doubt: boolean;
  readonly changedTitle: StringKey;
}) {
  const earlier = doubt ? <p className="strong">{t("common.earlier")}</p> : null;
  const said = (title: StringKey, line: StringKey) => (
    <StatusPanel tone="neutral" title={t(title)} role="alert" titleId="result-title">
      <p>{t(line)}</p>
    </StatusPanel>
  );
  switch (ending.kind) {
    case "noAnswer":
      return said("corrections.ending.unknownTitle", "corrections.ending.unknown");
    case "changed":
      return said(
        changedTitle,
        ending.mine === true ? "corrections.ending.changedMaybe" : "corrections.ending.changed",
      );
    case "stale":
      return said("corrections.ending.staleTitle", "corrections.ending.stale");
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "corrections.ending.refusedTitle")}
          role="alert"
          titleId="result-title"
        >
          {earlier ?? <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: ending.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    default:
      return earlier;
  }
}

type Open = Exclude<Job, { readonly act: "none" }>;

const mayPropose = (job: Open): boolean => job.act === "propose" && job.choices.some((choice) => !choice.needsProof);
/** Whether leaving is « Annuler »: not beside a correction to refuse or take back, nor where nothing is sent. */
const cancels = (job: Open): boolean => job.act === "giveBack" || mayPropose(job);

function Fields({
  job,
  back,
  words,
  messageWords,
  typed,
  onType,
  lacks,
  refused,
  held,
}: {
  readonly job: Open;
  readonly back: string;
  readonly words: (typeof RECORD_WORDS)[Corrected];
  readonly messageWords: (typeof MESSAGE_WORDS)[MessageFor];
  readonly typed: Typed;
  readonly onType: (typed: Typed) => void;
  readonly lacks: (field: Missing) => boolean;
  /** What it lacks was typed, and the API didn't take it. */
  readonly refused: boolean;
  /** Sent, and still without an answer: read, no longer typed. */
  readonly held: boolean;
}) {
  const { kind, reason, shopMessage } = typed;
  const why = (
    <div className="fieldbox">
      <ReasonField
        label={t(job.act === "decide" ? "corrections.decide.reason" : "refunds.reason.label")}
        help={t("refunds.reason.help")}
        missing={
          reason.trim().length > REASON_MAX
            ? t("cases.actions.tooLong", { max: REASON_MAX })
            : t(refused ? "review.textRefused" : "refunds.reason.missing")
        }
        value={reason}
        required
        readOnly={held}
        invalid={lacks("reason")}
        onChange={(next) => {
          onType({ ...typed, reason: next });
        }}
      />
    </div>
  );
  if (job.act === "giveBack") {
    return (
      <>
        <Facts
          facts={[
            {
              label: t("corrections.back.amount"),
              value: (
                <>
                  <span className="block figure strong">{job.amount}</span>
                  <span className="block secondary">{t("corrections.back.to")}</span>
                </>
              ),
            },
          ]}
        />
        {why}
      </>
    );
  }
  if (job.act === "decide") {
    return (
      <>
        <Facts
          facts={[
            { label: t("corrections.decide.what"), value: <span className="strong">{job.name}</span> },
            { label: t("corrections.effect.title"), value: <Lines lines={job.lines} />, long: true },
            { label: t("corrections.decide.by"), value: <Lines lines={[job.by, job.at]} /> },
            {
              label: t("refunds.reason.label"),
              value: <span className="kept-text">{job.reason}</span>,
              long: true,
            },
            job.shopMessage === null
              ? null
              : {
                  label: t(messageWords.label),
                  value: <span className="kept-text">{job.shopMessage}</span>,
                  long: true,
                },
            job.proofs
              ? {
                  label: t("cases.proofs.title"),
                  value: (
                    <Link className="link-button" href={back} prefetch={false}>
                      {t("corrections.decide.proofs")}
                    </Link>
                  ),
                }
              : null,
          ]}
        />
        {job.waitsFor !== null ? (
          <Waited wait={job.waitsFor} />
        ) : job.canApprove ? null : (
          <p>{t(job.own ? "corrections.decide.own" : "corrections.decide.notNow")}</p>
        )}
        {why}
      </>
    );
  }
  const sent = held ? job.choices.find((choice) => choice.kind === kind) : undefined;
  // Where each of them needs the partner's answer first, that's said once, under them all.
  const open = mayPropose(job);
  return (
    <>
      {held && kind !== null ? (
        <>
          <input type="hidden" name="kind" value={kind} />
          <Facts
            facts={[{ label: t("corrections.decide.what"), value: <span className="strong">{sent?.name ?? ""}</span> }]}
          />
        </>
      ) : (
        <fieldset className="choices" aria-describedby="kind-error">
          <legend id="kind-legend" tabIndex={-1} className="card-lead">
            {t(words.question)}
          </legend>
          {job.choices.map((choice) => (
            <div key={choice.kind} className="stack">
              <label className="choice helped">
                <input
                  type="radio"
                  name="kind"
                  value={choice.kind}
                  disabled={choice.needsProof}
                  aria-invalid={lacks("kind")}
                  checked={kind === choice.kind && !choice.needsProof}
                  onChange={() => {
                    onType({ ...typed, kind: choice.kind });
                  }}
                />
                <span>
                  <span className="strong block">{choice.name}</span>
                  <Lines lines={choice.lines} />
                  {choice.needsProof && open ? (
                    <span className="block secondary">{t("corrections.needsProof")}</span>
                  ) : null}
                </span>
              </label>
              {choice.needsProof && open ? (
                <Link className="link-button of-choice" href={job.proofHref} prefetch={false}>
                  {t("cases.proofs.pageTitle")}
                </Link>
              ) : null}
            </div>
          ))}
          <p id="kind-error" className="field-error" role="alert">
            {lacks("kind") ? t(words.missingKind) : null}
          </p>
        </fieldset>
      )}
      {open ? null : (
        <div className="stack">
          <p>{t("corrections.needsProof")}</p>
          <Link className="primary" href={job.proofHref} prefetch={false}>
            {t("cases.proofs.pageTitle")}
          </Link>
        </div>
      )}
      {job.freed.length === 0 ? null : (
        <Facts facts={[{ label: t("corrections.freesTitle"), value: <Lines lines={job.freed} />, long: true }]} />
      )}
      {open && job.withMessage ? (
        <div className="fieldbox">
          <TextField
            id="field-shop-message"
            name="shop-message"
            label={t(messageWords.label)}
            help={messageWords.help === null ? null : t(messageWords.help)}
            missing={
              !lacks("shopMessage")
                ? null
                : shopMessage.trim().length > TEXT_MAX
                  ? t("cases.actions.tooLong", { max: TEXT_MAX })
                  : t(refused ? "review.textRefused" : messageWords.missing)
            }
            value={shopMessage}
            readOnly={held}
            onChange={(next) => {
              onType({ ...typed, shopMessage: next });
            }}
          />
        </div>
      ) : null}
      {open ? why : null}
    </>
  );
}

function Buttons({
  job,
  held,
  pending,
}: {
  readonly job: Open;
  /** The decision a send without an answer carried. */
  readonly held: { readonly decision: string | null } | null;
  readonly pending: boolean;
}) {
  const one = (words: string, busy = t("review.sending")) => (
    <button type="submit" className="primary" disabled={pending}>
      <Doing pending={pending} busy={busy}>
        {words}
      </Doing>
    </button>
  );
  if (held !== null) {
    return (
      <>
        {held.decision === null ? null : <input type="hidden" name="decision" value={held.decision} />}
        {one(t("common.retry"))}
      </>
    );
  }
  if (job.act === "giveBack") return one(t("corrections.back.button", { amount: job.amount }));
  if (job.act === "propose") {
    return mayPropose(job) ? one(t("corrections.propose")) : null;
  }
  // While something has to come first, nobody approves it: whose it is isn't said, and anyone may refuse it.
  const { own } = job;
  return (
    <>
      {job.canApprove ? (
        <button type="submit" name="decision" value="approve" className="primary" disabled={pending}>
          {t("corrections.decide.approve")}
        </button>
      ) : null}
      <button
        type="submit"
        name="decision"
        value="refuse"
        className={own ? "primary" : "secondary-button"}
        disabled={pending}
      >
        {t(own ? "corrections.decide.cancel" : "corrections.decide.refuse")}
      </button>
    </>
  );
}
