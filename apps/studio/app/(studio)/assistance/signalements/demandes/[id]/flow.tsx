"use client";
// S05 / Demande signalée and its decisions (spec §19; studio §8.4, §12 FS-05, §13; T1, T8, T13, T14, T51,
// T54). At the left, the request as its buyer wrote it, with their reference photos (links signed for this
// operator, opened apart, T14); its reports; what it asks for and where; then its offers by boutique with
// its conversations and reservations counted; the decisions already taken under it. No budget anywhere (T8):
// Studio never reads it. The buyer is the masked reference the API gives (T13). "Décision", beside it from
// 1024 points and under it below, is the only part that changes from step to step:
// - an administrator prepares the removal, or dismisses the reports; support reads that an administrator
//   decides;
// - the dismissal says how many reports it decides, and takes its reason;
// - the removal says what it changes, from its preview (the offers suspended, the conversations made
//   read-only, the reservations kept), counted down from the time the API gave it (T1). At zero, or when
//   the API says so, "Aperçu périmé", with the reason kept, and a new preview to ask for;
// - "La demande a changé" says that nothing was done from here, keeps the reason that wasn't recorded, and
//   gives the way to read the request again;
// - what a send didn't get through is said over the decision, as is a refusal of the role.
// A decision recorded has its own short page, from the API's answer; a request gone takes the page's record
// with it (T7). The contract's removal is final and the buyer reads "Retirée par Mon Bro" (FQ74), so the
// page says "Retirer la demande" and "Demande retirée", never "suspendre". Each step posts to one server
// action (./actions.ts); focus goes to the step it opens, or to what went wrong.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import { useEffect, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from "react";

import { secondsLeft } from "../../../../../../src/command.ts";
import { duration } from "../../../../../../src/format.ts";
import {
  conditionWords,
  intentStateWords,
  offerStateWords,
  outcomeWords,
  warrantyWords,
  type Decidable,
  type IntentRecord,
  type PreviewBody,
} from "../../../../../../src/intents.ts";
import { reasonWords } from "../../../../../../src/review-reports.ts";
import { t, type StringKey } from "../../../../../../src/details-strings.ts";
import { Icon } from "../../../../../icons.tsx";
import { useStep } from "../../../../../use-step.ts";
import { Facts, Lines, type Fact } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { useSecondsLeft } from "../../../../seconds-left.ts";
import { StatusPanel } from "../../../../status.tsx";
import { moderationStep } from "./actions.ts";
import type { ModerationState, Problem, Recorded } from "./steps.ts";
import { Doing } from "../../../../../interrupted.tsx";

type Act = (form: FormData) => void;
type State<View extends ModerationState["view"]> = Extract<ModerationState, { readonly view: View }>;

interface Shared {
  readonly record: IntentRecord;
  readonly act: Act;
  readonly pending: boolean;
}

/** What tells one step from the next: its view, and a preview by its id, so a new preview after
 * "Aperçu périmé" is a new step too. */
const stepOf = (state: ModerationState): string =>
  state.view === "preview" ? `preview ${state.preview.preview_id}` : state.view;

/** The steps with a page of their own, in the record's place. */
const isPage = (state: ModerationState) => state.view === "decided" || state.view === "gone";

const focusOn = (id: string) => {
  document.getElementById(id)?.focus();
};

export function ModerationFlow({
  record,
  openReports,
  decidable,
  admin,
}: {
  readonly record: IntentRecord;
  readonly openReports: readonly string[];
  readonly decidable: Decidable;
  /** What the viewer's roles may decide. */
  readonly admin: Decidable;
}) {
  const [state, act, pending] = useStep(moderationStep, { view: "start", intentId: record.id });
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<ModerationState | null>(null);
  useEffect(() => {
    // The page's first state is announced by its own title; focus moves only after a step.
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    // The button pressed was disabled while the step ran, so focus would be lost: a page of its own
    // takes it on its title, what went wrong or did nothing on what it says, a reason missing in its
    // field (each time it's sent without one), and a new step on its name (T51).
    if (isPage(before) || isPage(state)) title.current?.focus();
    else if ("problem" in state || state.view === "stale" || state.view === "changed" || state.view === "refused")
      focusOn("result-title");
    // A preview out of time meanwhile says so, and asks for no reason.
    else if ("reasonMissing" in state)
      focusOn(document.getElementById("result-title") === null ? "field-reason" : "result-title");
    else if (stepOf(before) !== stepOf(state)) focusOn(state.view === "start" ? "decision-title" : "step-title");
  }, [state]);

  if (state.view === "gone") {
    return (
      <PageHead title={t("moderation.request.notFoundTitle")} titleRef={title}>
        <p>{t("moderation.request.notFound")}</p>
        {state.uncertain === true ? <p className="strong">{t("common.earlier")}</p> : null}
      </PageHead>
    );
  }
  const shared: Shared = { record, act, pending };
  if (state.view === "decided") return <Decided {...shared} recorded={state.recorded} titleRef={title} />;
  const now = record.serverTime;
  return (
    <>
      <PageHead
        title={t(decidable.dismiss ? "moderation.request.title" : "moderation.request.pageTitle")}
        titleRef={title}
      >
        <div className="head-line">
          <p>{record.product.title}</p>
          <p className="badge">{intentStateWords(record.state)}</p>
        </div>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      <div className="record">
        <div className="record-main">
          <Request record={record} />
          <Reports record={record} />
          <Details record={record} />
          <Follow record={record} />
        </div>
        <section className="record-actions" aria-labelledby="decision-title">
          <h2 id="decision-title" tabIndex={-1}>
            {t("moderation.decide.title")}
          </h2>
          {state.view === "start" ? (
            <Start {...shared} state={state} openReports={openReports} decidable={decidable} admin={admin} />
          ) : state.view === "dismissal" ? (
            <Dismissal {...shared} state={state} />
          ) : state.view === "preview" ? (
            <Removal key={state.preview.preview_id} {...shared} state={state} />
          ) : state.view === "stale" ? (
            <OutOfDate {...shared} state={state} />
          ) : state.view === "changed" ? (
            <Changed {...shared} state={state} />
          ) : (
            // The way back is above the page's title.
            <Refused
              operation={state.operation}
              scope="action"
              roles={state.roles}
              reference={state.reference}
              titleId="result-title"
              earlier={state.uncertain === true}
            >
              {/* The way back is above the page's title. */}
              <></>
            </Refused>
          )}
        </section>
        {record.decisions.length === 0 ? null : (
          <div className="record-history">
            <History record={record} />
          </div>
        )}
      </div>
    </>
  );
}

/** The request as its buyer wrote it, and their photos. */
function Request({ record }: { readonly record: IntentRecord }) {
  const { photos } = record;
  const when = (at: string) => formatDateTime(at, { now: record.serverTime });
  return (
    <section className="stack" aria-labelledby="request-title">
      <h2 id="request-title">{t("moderation.request.requestTitle")}</h2>
      {record.description === null ? (
        <p className="secondary">{t("moderation.request.noDescription")}</p>
      ) : (
        <blockquote className="reported-text kept-text">{record.description}</blockquote>
      )}
      {photos.length === 0 ? null : (
        <div>
          <h3>{t("moderation.request.photos")}</h3>
          <ul className="evidence">
            {photos.map((photo, index) => (
              <li key={index}>
                {/* A link signed for this operator (T14): opened apart, with no referrer. */}
                <a
                  className="link-button"
                  href={photo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("moderation.request.photoLabel", { number: index + 1 })}
                >
                  <Icon name="photo" />
                  {t("moderation.request.photoLink", { number: index + 1 })}
                </a>
                <span className="secondary">{t("moderation.request.photoUntil", { time: when(photo.expiresAt) })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** What the buyer asks for, where and until when, and who they are to Studio: the masked reference
 * (T13). Never a budget (T8). */
function Details({ record }: { readonly record: IntentRecord }) {
  const { product } = record;
  const when = (at: string) => formatDateTime(at, { now: record.serverTime });
  return (
    <section className="stack" aria-labelledby="details-title">
      <h2 id="details-title">{t("moderation.request.detailsTitle")}</h2>
      <Facts
        facts={[
          product.wanted ? { label: t("moderation.request.product"), value: t("moderation.request.wanted") } : null,
          product.line === "" ? null : { label: t("moderation.request.make"), value: product.line },
          { label: t("moderation.request.condition"), value: conditionWords(record.condition) },
          { label: t("moderation.request.quantity"), value: record.quantity, figure: true },
          ...record.requirements.map((one) => ({
            label: one.required ? one.label : t("moderation.request.preference", { label: one.label }),
            value: one.words,
          })),
          { label: t("moderation.request.warranty"), value: warrantyWords(record.warranty) },
          {
            label: t("moderation.request.alternatives"),
            value: t(
              record.acceptsAlternatives ? "moderation.request.alternativesYes" : "moderation.request.alternativesNo",
            ),
          },
          { label: t("moderation.request.zones"), value: record.zones.join(" · ") },
          { label: t("moderation.request.published"), value: when(record.createdAt) },
          { label: t("moderation.request.ends"), value: when(record.expiresAt) },
          { label: t("moderation.request.buyer"), value: <span className="reference">{record.buyer}</span> },
          { label: t("moderation.request.reference"), value: record.id },
        ]}
      />
      {product.archived ? <p className="secondary">{t("moderation.request.archived")}</p> : null}
    </section>
  );
}

/** Every report on the request: why, by which boutique, when, whether it's decided, and what it added. */
function Reports({ record }: { readonly record: IntentRecord }) {
  return (
    <section className="stack" aria-labelledby="reports-title">
      <h2 id="reports-title">{t("moderation.reports.title")}</h2>
      <ul className="history">
        {record.reports.map((report) => (
          <li key={report.id}>
            <div className="history-head">
              <h3>{reasonWords(report.reason)}</h3>
              <p className="secondary">
                {t(report.state === "open" ? "moderation.reports.from" : "moderation.reports.decided", {
                  branch: report.branch,
                  time: formatDateTime(report.receivedAt, { now: record.serverTime }),
                })}
              </p>
            </div>
            {report.note === null ? null : <p className="kept-text">{report.note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The request's offers by boutique, each with its total and its state, and its conversations and
 * reservations, counts only (T8). */
function Follow({ record }: { readonly record: IntentRecord }) {
  return (
    <section className="stack" aria-labelledby="follow-title">
      <h2 id="follow-title">{t("moderation.follow.title")}</h2>
      <Facts
        facts={[
          ...(record.offers.length === 0
            ? [{ label: t("moderation.follow.offers"), value: t("moderation.follow.noOffers") }]
            : record.offers.map((offer) => ({
                label: offer.branch,
                value: t("moderation.follow.offer", {
                  amount: formatAmount(offer.totalXof),
                  state: offerStateWords(offer.state),
                }),
                figure: true,
              }))),
          { label: t("moderation.follow.threads"), value: record.threads, figure: true },
          { label: t("moderation.follow.reservations"), value: record.reservations, figure: true },
        ]}
      />
    </section>
  );
}

/** The request's decisions, oldest first: the outcome, who and when, the reason, and how many reports
 * it decided. */
function History({ record }: { readonly record: IntentRecord }) {
  return (
    <section className="stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("moderation.history.title")}</h2>
      <ol className="history">
        {record.decisions.toReversed().map((decision, index) => {
          const time = formatDateTime(decision.decidedAt, { now: record.serverTime });
          return (
            <li key={index}>
              <div className="history-head">
                <h3>{outcomeWords(decision.outcome)}</h3>
                <p className="secondary">
                  {decision.by === null ? time : t("moderation.history.line", { name: decision.by, time })}
                </p>
              </div>
              <p className="kept-text">{decision.reason}</p>
              <p className="secondary">
                {decision.reportsDecided === 1
                  ? t("moderation.history.reportsOne")
                  : t("moderation.history.reports", { count: decision.reportsDecided })}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** What a step didn't get through, with the request's reference when there is one. A decision that got
 * no answer may have been recorded, and its retry with nothing changed gets the first receipt (T54). */
function ProblemPanel({
  problem,
  step,
  inDoubt = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "remove" | "dismiss";
  /** An earlier attempt got no answer: this one's failure says nothing about that one. */
  readonly inDoubt?: boolean;
}) {
  if (problem.kind === "unreachable" && step !== "preview") {
    return (
      <StatusPanel
        tone="neutral"
        role="alert"
        titleId="result-title"
        level={3}
        title={t(`moderation.${step}.unknownTitle`)}
      >
        <p>{t(`moderation.${step}.unknown`)}</p>
      </StatusPanel>
    );
  }
  const titleKey: StringKey =
    step === "preview"
      ? "moderation.remove.previewFailedTitle"
      : inDoubt
        ? "review.notTakenTitle"
        : `moderation.${step}.failedTitle`;
  return (
    <StatusPanel tone="critical" role="alert" titleId="result-title" level={3} title={t(titleKey)}>
      {inDoubt ? (
        <p className="strong">
          {t(step === "dismiss" ? "moderation.dismiss.maybeDismissed" : "moderation.remove.maybeRemoved")}
        </p>
      ) : (
        <p>{t(problem.kind === "unreachable" ? "common.unchanged" : "common.unchangedRefused")}</p>
      )}
      {problem.kind === "unreachable" ? null : (
        <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
      )}
      <p className="secondary">{t("common.help")}</p>
    </StatusPanel>
  );
}

/** What an operator may decide from here, or why there is nothing to. */
function Start({
  record,
  act,
  pending,
  state,
  openReports,
  decidable,
  admin,
}: Shared & {
  readonly state: State<"start">;
  readonly openReports: readonly string[];
  readonly decidable: Decidable;
  readonly admin: Decidable;
}) {
  const dismiss = decidable.dismiss && admin.dismiss;
  const remove = decidable.remove && admin.remove;
  if (!dismiss && !remove) {
    return (
      <p>
        {t(
          decidable.dismiss || decidable.remove
            ? "moderation.decide.adminOnly"
            : record.state === "removed"
              ? "moderation.decide.removedOnly"
              : "moderation.decide.none",
        )}
      </p>
    );
  }
  return (
    <>
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="preview" />}
      <p>
        {t(
          dismiss && remove
            ? "moderation.decide.lead"
            : remove
              ? "moderation.decide.leadRemove"
              : "moderation.decide.leadDismiss",
        )}
      </p>
      <form action={act} className="actions-row">
        <input type="hidden" name="intent" value={record.id} />
        {openReports.map((id) => (
          <input key={id} type="hidden" name="report" value={id} />
        ))}
        {remove ? (
          <button type="submit" name="step" value="preview" className="primary" disabled={pending}>
            {t("moderation.decide.remove")}
          </button>
        ) : null}
        {dismiss ? (
          <button
            type="submit"
            name="step"
            value="dismissal"
            className={remove ? "secondary-button" : "primary"}
            disabled={pending}
          >
            {t("moderation.decide.dismiss")}
          </button>
        ) : null}
      </form>
    </>
  );
}

/** The reason field, marked once it was left empty or sent without a reason the API takes; never where
 * it may stay empty (`required` false: a new preview needs none). */
function Reason({
  initial,
  missing,
  required = true,
}: {
  readonly initial: string;
  readonly missing: boolean;
  readonly required?: boolean;
}) {
  const [reason, setReason] = useState(initial);
  const [touched, setTouched] = useState(false);
  return (
    <ReasonField
      label={t("moderation.decide.reason")}
      help={t("moderation.decide.reasonHelp")}
      missing={t("moderation.decide.reasonMissing")}
      value={reason}
      required={required}
      invalid={required && (missing || (touched && reason.trim() === ""))}
      onChange={setReason}
      onBlur={() => {
        setTouched(true);
      }}
    />
  );
}

/** A decision's form: its reason, its button, and "Annuler", back to the request as the API now says it.
 * Once a send may have been recorded there is nothing left to cancel: the same button says "Relire la
 * demande" (T54). */
function DecisionForm({
  record,
  act,
  pending,
  inDoubt,
  children,
  button,
  onSend,
}: Shared & {
  /** A decision sent from here got no answer, and none has settled it since. */
  readonly inDoubt: boolean;
  readonly children: ReactNode;
  readonly button: { readonly step: "dismiss" | "remove" | "preview"; readonly label: ReactNode };
  /** The step the form was sent for. */
  readonly onSend?: (step: string) => void;
}) {
  return (
    <form
      action={act}
      className="stack"
      noValidate
      onSubmit={(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
        const step = new FormData(event.currentTarget, event.nativeEvent.submitter).get("step");
        if (typeof step === "string") onSend?.(step);
      }}
    >
      <input type="hidden" name="intent" value={record.id} />
      {children}
      <div className="actions-row">
        <button type="submit" name="step" value={button.step} className="primary" disabled={pending}>
          {button.label}
        </button>
        <button type="submit" name="step" value="reread" className="secondary-button" disabled={pending}>
          {t(inDoubt ? "moderation.changed.reread" : "common.cancel")}
        </button>
      </div>
    </form>
  );
}

const StepTitle = ({ words }: { readonly words: string }) => (
  <h3 id="step-title" tabIndex={-1}>
    {words}
  </h3>
);

/** An earlier attempt got no answer, and this one was sent without its reason. */
const Doubt = ({ words }: { readonly words: StringKey }) => (
  <p className="strong" role="status">
    {t(words)}
  </p>
);

/** The dismissal: how many open reports it decides, as the operator read them, and its reason. */
function Dismissal({ state, ...shared }: Shared & { readonly state: State<"dismissal"> }) {
  const [sent, setSent] = useState<string | null>(null);
  const count = state.reports.length;
  const open = shared.record.reports.filter((report) => report.state === "open").length;
  const inDoubt = state.unanswered !== undefined;
  return (
    <>
      {state.problem !== undefined ? (
        <ProblemPanel problem={state.problem} step="dismiss" inDoubt={inDoubt} />
      ) : inDoubt ? (
        <Doubt words="moderation.dismiss.maybeDismissed" />
      ) : null}
      <StepTitle words={t("moderation.dismiss.title")} />
      <p>{count === 1 ? t("moderation.dismiss.one") : t("moderation.dismiss.many", { count })}</p>
      {open > count ? <p>{t("moderation.dismiss.oldest", { count })}</p> : null}
      <DecisionForm
        {...shared}
        inDoubt={inDoubt}
        button={{
          step: "dismiss",
          label: (
            <Doing pending={shared.pending && sent === "dismiss"} busy={t("moderation.dismiss.saving")}>
              {t("moderation.dismiss.confirm")}
            </Doing>
          ),
        }}
        onSend={setSent}
      >
        <Reason initial={state.reason} missing={state.reasonMissing === true} />
      </DecisionForm>
    </>
  );
}

/** The conversations a removal makes read-only, and the reservations it keeps. */
const keptFacts = (threads: number, reservations: number): readonly Fact[] => [
  {
    label: t("moderation.remove.threads"),
    value: threads === 0 ? t("moderation.remove.none") : t("moderation.remove.threadsEffect", { count: threads }),
  },
  {
    label: t("moderation.remove.reservations"),
    value:
      reservations === 0
        ? t("moderation.remove.none")
        : reservations === 1
          ? t("moderation.remove.reservationsEffectOne")
          : t("moderation.remove.reservationsEffect", { count: reservations }),
  },
];

/** What the removal changes, from its preview. */
function Effect({ preview }: { readonly preview: PreviewBody }) {
  const { offers, effect } = preview;
  return (
    <>
      <p>{t("moderation.remove.line")}</p>
      <Facts
        stacked
        facts={[
          {
            label: t("moderation.remove.offers"),
            value:
              offers.length === 0 ? (
                t("moderation.remove.none")
              ) : (
                <>
                  <Lines
                    lines={offers.map((offer) =>
                      t("moderation.remove.offer", { branch: offer.branch, amount: formatAmount(offer.total_xof) }),
                    )}
                  />
                  <span className="secondary block">{t("moderation.remove.offersEffect")}</span>
                </>
              ),
          },
          ...keptFacts(effect.threads_read_only, effect.reservations_kept),
        ]}
      />
    </>
  );
}

/** "Aperçu périmé": nothing was removed, or an earlier attempt may have been. */
const StalePanel = ({ uncertain }: { readonly uncertain: boolean }) => (
  <StatusPanel tone="neutral" role="alert" titleId="result-title" level={3} title={t("moderation.remove.staleTitle")}>
    <p className={uncertain ? "strong" : undefined}>
      {t(uncertain ? "moderation.remove.maybeRemoved" : "moderation.remove.nothing")}
    </p>
    <p>{t("moderation.remove.stale")}</p>
  </StatusPanel>
);

/** The removal: what it changes, the time its preview has left, and its reason. At the end of that time,
 * "Aperçu périmé" in the page, as the API would say (T1): the same form, so the operator typing keeps the
 * field, its words and their place. */
function Removal({ state, ...shared }: Shared & { readonly state: State<"preview"> }) {
  const { preview, problem } = state;
  const { pending } = shared;
  const left = useSecondsLeft(secondsLeft(preview));
  const expired = left <= 0;
  // Which button sent the step that's running: only a removal on its way keeps the preview past its
  // time; a new preview asked from "Aperçu périmé" keeps that while it runs.
  const [sent, setSent] = useState<string | null>(null);
  const inDoubt = state.unanswered !== undefined;
  // An attempt in doubt keeps its preview, with its retry: only an answer to the same key can tell
  // whether the removal was made (T54).
  const outOfTime = expired && !(pending && sent === "remove") && !inDoubt;
  useEffect(() => {
    // An operator typing the reason keeps their place: the panel is announced without the focus.
    if (outOfTime && document.activeElement?.id !== "field-reason") focusOn("result-title");
  }, [outOfTime]);
  return (
    <>
      {outOfTime ? (
        <StalePanel uncertain={false} />
      ) : problem !== undefined ? (
        <ProblemPanel problem={problem} step="remove" inDoubt={inDoubt} />
      ) : inDoubt ? (
        <Doubt words="moderation.remove.maybeRemoved" />
      ) : null}
      <StepTitle words={t("moderation.remove.title")} />
      {outOfTime ? null : <Effect preview={preview} />}
      <DecisionForm
        {...shared}
        inDoubt={inDoubt}
        button={
          outOfTime
            ? { step: "preview", label: t("moderation.remove.previewAgain") }
            : {
                step: "remove",
                label: (
                  <Doing pending={pending && sent === "remove"} busy={t("moderation.remove.saving")}>
                    {t("moderation.remove.confirm")}
                  </Doing>
                ),
              }
        }
        onSend={setSent}
      >
        <Reason initial={state.reason} missing={state.reasonMissing === true} required={!outOfTime} />
        {outOfTime ? null : (
          <p className="secondary with-icon">
            <Icon name="clock" />
            {expired ? t("moderation.remove.expired") : t("moderation.remove.validFor", { time: duration(left) })}
          </p>
        )}
      </DecisionForm>
    </>
  );
}

/** "Aperçu périmé" as the API says it: the reason kept, and a new preview to ask for; one that failed
 * says so instead. */
function OutOfDate({ state, ...shared }: Shared & { readonly state: State<"stale"> }) {
  const uncertain = state.uncertain === true;
  return (
    <>
      {state.problem === undefined ? (
        <StalePanel uncertain={uncertain} />
      ) : (
        <ProblemPanel problem={state.problem} step="preview" inDoubt={uncertain} />
      )}
      <StepTitle words={t("moderation.remove.title")} />
      <DecisionForm
        {...shared}
        inDoubt={uncertain}
        button={{ step: "preview", label: t("moderation.remove.previewAgain") }}
      >
        <Reason initial={state.reason} missing={false} required={false} />
      </DecisionForm>
    </>
  );
}

/** "La demande a changé": that nothing was done from here (or that an earlier attempt may have been),
 * the reason typed, said not recorded unless that attempt may have carried it, and the request to read
 * again before deciding. */
function Changed({ record, act, pending, state }: Shared & { readonly state: State<"changed"> }) {
  const uncertain = state.uncertain === true;
  return (
    <>
      <StatusPanel tone="neutral" role="alert" titleId="result-title" level={3} title={t("moderation.changed.title")}>
        <p>{t(uncertain ? `moderation.changed.${state.step}Uncertain` : `moderation.changed.${state.step}`)}</p>
        {uncertain ? <p className="strong">{t("moderation.changed.maybeYours")}</p> : null}
        {state.reason.trim() === "" ? null : (
          <div>
            <h4>{t(uncertain ? "review.reasonInDoubt" : "moderation.changed.typed")}</h4>
            <p className="kept-text">{state.reason}</p>
          </div>
        )}
      </StatusPanel>
      <Reread record={record} act={act} pending={pending} words="moderation.changed.reread" className="primary" />
    </>
  );
}

/** The request again, as the API now says it. */
function Reread({
  record,
  act,
  pending,
  words,
  className,
}: Shared & { readonly words: StringKey; readonly className: "primary" | "secondary-button" }) {
  return (
    <form action={act}>
      <input type="hidden" name="intent" value={record.id} />
      <button type="submit" name="step" value="reread" className={className} disabled={pending}>
        {t(words)}
      </button>
    </form>
  );
}

/** "Décision enregistrée": the outcome and what it means, then what it changed, who decided, when and
 * why, from the API's answer. */
function Decided({
  recorded,
  titleRef,
  ...shared
}: Shared & { readonly recorded: Recorded; readonly titleRef: RefObject<HTMLHeadingElement | null> }) {
  const { decision, at } = recorded;
  const { applied } = decision;
  const removed = decision.outcome === "removed";
  return (
    <>
      <PageHead title={t("moderation.decided.title")} titleRef={titleRef}>
        <p>{shared.record.product.title}</p>
      </PageHead>
      <StatusPanel
        tone="confirmed"
        title={t(removed ? "moderation.decided.removedCard" : "moderation.decided.dismissedCard")}
      >
        <p>{t(removed ? "moderation.decided.removed" : "moderation.decided.dismissed")}</p>
      </StatusPanel>
      <Facts
        facts={[
          { label: t("moderation.decided.reports"), value: decision.reportsDecided, figure: true },
          ...(removed && applied !== null
            ? [
                {
                  label: t("moderation.decided.suspended"),
                  value:
                    decision.suspendedOffers.length === 0 ? (
                      t("moderation.remove.none")
                    ) : (
                      <Lines lines={decision.suspendedOffers.map((offer) => offer.branch)} />
                    ),
                },
                ...keptFacts(applied.threadsReadOnly, applied.reservationsKept),
              ]
            : []),
          {
            label: t("moderation.decided.when"),
            value: decision.by === null ? at : t("moderation.decided.by", { name: decision.by, time: at }),
          },
          {
            label: t("moderation.decided.reason"),
            value: <span className="kept-text">{decision.reason}</span>,
            long: true,
          },
        ]}
      />
      <Reread {...shared} words="moderation.decided.toRecord" className="secondary-button" />
    </>
  );
}
