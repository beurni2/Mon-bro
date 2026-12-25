"use client";
// Following a product in Le Prix du Jour, or stopping, and its steps (S02; studio §14.1; cat §9.3; T1,
// T54, T72):
// - to follow: exactly what is compared, what starts, and beside it the reason and "Suivre ce produit";
// - to stop: what rests on it, counted now by the API's preview, what stops and what stays, and beside
//   it the reason and "Arrêter le suivi". The preview counts down from the time the API gave it (T1),
//   and at zero shows "Aperçu périmé" itself, with the reason kept, as the API would;
// - "Aperçu périmé", which asks for a new preview; the change recorded; one a colleague made first, or a
//   record changed since it was read; and the refused state.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, and to what went wrong when a step fails and stays (T51).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { secondsLeft } from "../../../../../../src/command.ts";
import { dailyEnds, dailyUseFacts } from "../../../../../../src/daily-pack.ts";
import { duration } from "../../../../../../src/format.ts";
import type { StudioOperation } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/strings.ts";
import { Doing } from "../../../../../interrupted.tsx";
import { useStep } from "../../../../../use-step.ts";
import { Facts } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { Leave } from "../../../../leave.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { useSecondsLeft } from "../../../../seconds-left.ts";
import { StatusPanel } from "../../../../status.tsx";
import { OperatorLine } from "../../../../viewer-access.tsx";
import { dailyStep } from "./actions.ts";
import type { DailyState, Previewed, Problem } from "./steps.ts";

type Act = (form: FormData) => void;
type At<V extends DailyState["view"]> = Extract<DailyState, { view: V }>;

/** The product as the page shows it, and nothing else of it (T9). */
export interface DailyEntry {
  readonly id: string;
  readonly title: string;
}

interface Shared {
  readonly entry: DailyEntry;
  /** The product's page, as it was left. */
  readonly back: string;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

/** What tells one step from the next: its view, and a preview by its id, so a new preview after
 * "Aperçu périmé" is a new step too. */
const stepOf = (state: DailyState): string =>
  state.view === "preview" ? `preview ${state.preview.body.preview_id}` : state.view;

export function DailyFlow({
  entry,
  back,
  initial,
  compared = null,
}: {
  readonly entry: DailyEntry;
  readonly back: string;
  /** The form to follow it, or the first preview of stopping, run by the page, or what stopped it. */
  readonly initial: DailyState;
  /** What is compared, made on the server; to follow only. */
  readonly compared?: ReactNode;
}) {
  const [state, act, pending] = useStep(dailyStep, initial);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<DailyState | null>(null);
  useEffect(() => {
    // The page's first state is announced by its own title and panels; focus moves only after a step.
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that failed and
    // stayed shows what went wrong, a reason it lacked its field, a new step its title.
    if ("problem" in state) document.getElementById("problem-title")?.focus();
    else if ("reasonMissing" in state) document.getElementById("field-reason")?.focus();
    else if (stepOf(before) !== stepOf(state)) title.current?.focus();
  }, [state]);

  const shared: Shared = { entry, back, act, pending, titleRef: title };
  switch (state.view) {
    case "follow":
      return <FollowView {...shared} state={state} compared={compared} />;
    case "start":
      return <StartView {...shared} state={state} />;
    case "preview":
      return <StopView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return <StaleView {...shared} state={state} />;
    case "decided":
      return <DecidedView {...shared} state={state} />;
    case "recorded": {
      const { followed, name, at, reason } = state.recorded;
      return (
        <EndView
          {...shared}
          title={t(followed ? "catalog.entries.daily.followedTitle" : "catalog.entries.daily.stoppedTitle")}
        >
          <p>{t(followed ? "catalog.entries.daily.followedBody" : "catalog.entries.daily.stoppedBody")}</p>
          <Facts
            facts={[
              { label: t("catalog.entries.daily.at"), value: at },
              name === null ? null : { label: t("catalog.entries.daily.by"), value: name },
              { label: t("catalog.entries.archive.reason"), value: reason, long: true },
            ]}
          />
        </EndView>
      );
    }
    case "refused":
      return (
        <>
          <PageHead title={t("refused.title")} titleRef={title} />
          <Refused
            operation={state.operation}
            scope="action"
            roles={state.roles}
            reference={state.reference}
            earlier={state.uncertain === true}
          >
            <Link className="secondary-button" href={back} prefetch={false}>
              {t("catalog.entries.archive.toEntry")}
            </Link>
          </Refused>
        </>
      );
  }
}

/** What a step didn't get through, with the request's reference when there is one. A change that got no
 * answer may have been recorded, and its retry with nothing changed gets the first receipt (T54). */
function ProblemPanel({
  problem,
  step,
  inDoubt = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "follow" | "stop";
  /** An earlier send got no answer: this one's failure says nothing about that one. */
  readonly inDoubt?: boolean;
}) {
  const unknown = problem.kind === "unreachable" && step !== "preview";
  const title = unknown
    ? t("catalog.entries.archive.unknownTitle")
    : step === "preview"
      ? t("catalog.entries.archive.previewFailedTitle")
      : inDoubt
        ? t("review.notTakenTitle")
        : t(step === "follow" ? "catalog.entries.daily.followFailed" : "catalog.entries.daily.stopFailed");
  return (
    <StatusPanel
      tone={problem.kind === "unreachable" ? "neutral" : "critical"}
      role="alert"
      titleId="problem-title"
      title={title}
      level={3}
    >
      {problem.kind === "unreachable" ? (
        <p>
          {unknown
            ? t(step === "follow" ? "catalog.entries.daily.followUnknown" : "catalog.entries.daily.stopUnknown")
            : t(inDoubt ? "common.noAnswer" : "common.unchanged")}
        </p>
      ) : null}
      {problem.kind === "gone" ? (
        <>
          <p>{t("catalog.entries.entry.notFound")}</p>
          {inDoubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </>
      ) : null}
      {problem.kind === "refused" ? (
        <>
          {/* Before a preview, the page says it of the earlier send. */}
          <p className={inDoubt && step !== "preview" ? "strong" : undefined}>
            {t(!inDoubt ? "common.unchangedRefused" : step === "preview" ? "common.notTaken" : "common.earlier")}
          </p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

/** A step before the change: its title and the product, what it does, then its actions. */
function StepView({
  entry,
  titleRef,
  title,
  main,
  children,
}: Shared & { readonly title: string; readonly main: ReactNode; readonly children: ReactNode }) {
  return (
    <>
      <PageHead title={title} titleRef={titleRef}>
        <p>{entry.title}</p>
      </PageHead>
      <div className="record">
        <div className="record-main">{main}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {children}
        </section>
      </div>
    </>
  );
}

/** Nothing left to do here: what happened, and the way back. */
function EndView({
  entry,
  back,
  titleRef,
  title,
  children,
}: Shared & { readonly title: string; readonly children: ReactNode }) {
  return (
    <>
      <PageHead title={title} titleRef={titleRef}>
        <p>{entry.title}</p>
      </PageHead>
      {children}
      <Link className="secondary-button" href={back} prefetch={false}>
        {t("catalog.entries.archive.toEntry")}
      </Link>
    </>
  );
}

/** What a colleague did first, or a record changed since it was read: said, the reason typed for the
 * second kept to use again. */
function DecidedView({ state, ...shared }: Shared & { readonly state: At<"decided"> }) {
  const { entry, back, titleRef } = shared;
  const stopped = state.why === "stopped";
  const reason = state.reason.trim();
  return (
    <>
      <PageHead
        title={t(stopped ? "catalog.entries.daily.stoppedTitle" : "catalog.entries.daily.changedTitle")}
        titleRef={titleRef}
      >
        <p>{entry.title}</p>
      </PageHead>
      <p>
        {t(
          stopped
            ? "catalog.entries.daily.stoppedAlready"
            : state.why === "changed"
              ? "catalog.entries.daily.changed"
              : "catalog.entries.daily.already",
        )}
      </p>
      {state.uncertain === true ? <p className="strong">{t("review.maybeYours")}</p> : null}
      {reason === "" || state.why !== "changed" ? null : (
        <Facts facts={[{ label: t("catalog.merge.reasonKept"), value: reason, long: true }]} />
      )}
      <Link className="secondary-button" href={back} prefetch={false}>
        {t(state.why === "changed" ? "catalog.entries.daily.again" : "catalog.entries.archive.toEntry")}
      </Link>
    </>
  );
}

function Reason({
  value,
  required = false,
  invalid = false,
  onChange,
  onBlur = () => undefined,
}: {
  readonly value: string;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly onChange: (value: string) => void;
  readonly onBlur?: () => void;
}) {
  return (
    <ReasonField
      label={t("catalog.entries.archive.reason")}
      help={t("catalog.entries.daily.reasonHelp")}
      missing={t("catalog.entries.daily.reasonMissing")}
      value={value}
      required={required}
      invalid={invalid}
      onChange={onChange}
      onBlur={onBlur}
    />
  );
}

/** The form that makes the change, with its reason: what a send in doubt says over it, then its button
 * and the way out. */
function ChangeForm({
  entry,
  back,
  act,
  pending,
  state,
  intent,
  operation,
  reason,
  setReason,
  onSend,
  children,
}: Shared & {
  readonly state: At<"follow" | "preview">;
  readonly intent: "follow" | "stop";
  readonly operation: StudioOperation;
  readonly reason: string;
  readonly setReason: (reason: string) => void;
  readonly onSend?: () => void;
  /** Said between the reason and the button. */
  readonly children?: ReactNode;
}) {
  // The empty field is announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const doubt = state.unanswered !== undefined;
  return (
    <>
      {state.problem !== undefined ? (
        <ProblemPanel problem={state.problem} step={intent} inDoubt={doubt} />
      ) : doubt ? (
        <p className="strong" role="status">
          {t("common.earlier")}
        </p>
      ) : null}
      <form action={act} onSubmit={onSend} className="stack" noValidate>
        <input type="hidden" name="entry" value={entry.id} />
        <div className="stack">
          <Reason
            value={reason}
            required
            invalid={reason.trim() === "" && (touched || state.reasonMissing === true)}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        {children}
        <OperatorLine operation={operation} effect="access.takesEffect" />
        <div className="actions-row">
          <button type="submit" name="intent" value={intent} className="primary" disabled={pending}>
            <Doing pending={pending} busy={t("catalog.entries.daily.saving")}>
              {t(intent === "follow" ? "catalog.entries.daily.confirm" : "catalog.entries.daily.stopConfirm")}
            </Doing>
          </button>
          <Leave href={back} pending={pending} words={doubt ? t("catalog.entries.archive.toEntry") : null} />
        </div>
      </form>
    </>
  );
}

function FollowView({
  state,
  compared,
  ...shared
}: Shared & { readonly state: At<"follow">; readonly compared: ReactNode }) {
  const [reason, setReason] = useState(state.reason);
  return (
    <StepView
      {...shared}
      title={t("catalog.entries.daily.follow")}
      main={
        <>
          <section className="stack" aria-labelledby="compared">
            <h2 id="compared">{t("catalog.entries.daily.comparedTitle")}</h2>
            {compared}
          </section>
          <section className="stack" aria-labelledby="starts">
            <h2 id="starts">{t("catalog.entries.daily.startsTitle")}</h2>
            <ul className="plain-list">
              <li>{t("catalog.entries.daily.startsShops")}</li>
              <li>{t("catalog.entries.daily.startsBuyers")}</li>
            </ul>
          </section>
        </>
      }
    >
      <ChangeForm
        {...shared}
        state={state}
        intent="follow"
        operation="followDailyPack"
        reason={reason}
        setReason={setReason}
      />
    </StepView>
  );
}

/** What stopping touches, counted by the preview (none before one), what stops and what stays. */
function StopEffects({ preview }: { readonly preview: Previewed | null }) {
  const affected = preview?.body.affected;
  return (
    <>
      {affected === undefined ? null : (
        <section className="stack" aria-labelledby="touches">
          <h2 id="touches">{t("catalog.entries.daily.touches")}</h2>
          <Facts
            facts={[
              { label: t("catalog.entries.daily.registrations"), value: affected.registrations, figure: true },
              ...dailyUseFacts(affected),
            ]}
          />
        </section>
      )}
      <section className="stack" aria-labelledby="stops">
        <h2 id="stops">{t("catalog.entries.archive.stopsTitle")}</h2>
        <ul className="plain-list">
          <li>{t("catalog.entries.daily.stops")}</li>
          {dailyEnds(affected).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <section className="stack" aria-labelledby="stays">
        <h2 id="stays">{t("catalog.entries.archive.staysTitle")}</h2>
        <p>{t("catalog.entries.daily.stays")}</p>
      </section>
    </>
  );
}

/** A new preview, asked with the reason typed, or the way back. */
function PreviewAgain({
  entry,
  back,
  act,
  pending,
  initial,
  doubt = false,
  onSend,
}: Shared & {
  readonly initial: string;
  /** An earlier send may have stopped it: there's nothing left to cancel. */
  readonly doubt?: boolean;
  readonly onSend?: (() => void) | undefined;
}) {
  const [reason, setReason] = useState(initial);
  return (
    <form action={act} onSubmit={onSend} className="stack">
      <input type="hidden" name="entry" value={entry.id} />
      <div className="stack">
        <Reason value={reason} onChange={setReason} />
      </div>
      <div className="actions-row">
        <button type="submit" name="intent" value="preview" className="primary" disabled={pending}>
          {t("catalog.entries.archive.previewAgain")}
        </button>
        <Leave href={back} pending={pending} words={doubt ? t("catalog.entries.archive.toEntry") : null} />
      </div>
    </form>
  );
}

/** No preview yet: the page's failed, and is asked again from here. */
function StartView({ state, ...shared }: Shared & { readonly state: At<"start"> }) {
  const { problem } = state;
  // The API no longer shows the product: it's missing, as on its page (T7).
  if (problem?.kind === "gone") {
    return (
      <>
        <PageHead title={t("catalog.entries.entry.notFoundTitle")} titleRef={shared.titleRef} />
        <p>{t("catalog.entries.entry.notFound")}</p>
        {state.uncertain === true ? <p className="strong">{t("common.earlier")}</p> : null}
        <Link className="secondary-button" href="/catalogue/produits" prefetch={false}>
          {t("catalog.entries.entry.back")}
        </Link>
      </>
    );
  }
  return (
    <StepView {...shared} title={t("catalog.entries.daily.stop")} main={<StopEffects preview={null} />}>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <PreviewAgain {...shared} initial="" />
    </StepView>
  );
}

function StopView({ state, ...shared }: Shared & { readonly state: At<"preview"> }) {
  const { preview } = state;
  const { entry, pending, titleRef } = shared;
  const [reason, setReason] = useState(state.reason);
  const left = useSecondsLeft(secondsLeft(preview.body));
  const expired = left <= 0;
  // Which button sent the step that's running: only a stop on its way keeps the preview past its time;
  // a new preview asked from "Aperçu périmé" keeps that view while it runs.
  const [sent, setSent] = useState<"stop" | "preview" | null>(null);
  // Out of time, the preview shows "Aperçu périmé" in the page, unless a stop is on its way or a send is
  // in doubt: then only an answer to the same key can tell whether it was recorded, so the preview
  // stays, with its retry (T54).
  const outOfTime = expired && !(pending && sent === "stop") && state.unanswered === undefined;
  useEffect(() => {
    if (outOfTime) titleRef.current?.focus();
  }, [outOfTime, titleRef]);

  if (outOfTime) {
    return (
      <StaleView
        {...shared}
        state={{ view: "stale", entryId: entry.id, preview, reason }}
        onSend={() => {
          setSent("preview");
        }}
      />
    );
  }
  return (
    <StepView {...shared} title={t("catalog.entries.daily.stop")} main={<StopEffects preview={preview} />}>
      <ChangeForm
        {...shared}
        state={state}
        intent="stop"
        operation="stopDailyPack"
        reason={reason}
        setReason={setReason}
        onSend={() => {
          setSent("stop");
        }}
      >
        <p className="secondary">
          {expired
            ? t("catalog.entries.archive.expired")
            : t("catalog.entries.archive.validFor", { time: duration(left) })}
        </p>
      </ChangeForm>
    </StepView>
  );
}

/** "Aperçu périmé": this page stopped nothing, or an earlier send may have; the reason stays, and a new
 * preview says where the product stands, a colleague's own stop included. */
function StaleView({
  state,
  onSend,
  ...shared
}: Shared & { readonly state: At<"stale">; readonly onSend?: () => void }) {
  const doubt = state.uncertain === true;
  return (
    <StepView
      {...shared}
      title={t("catalog.entries.archive.staleTitle")}
      main={<StopEffects preview={state.preview} />}
    >
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="preview" inDoubt={doubt} />}
      <div className="stack">
        <p>{t("catalog.entries.daily.stale")}</p>
        <p className={doubt ? "strong" : undefined}>{t(doubt ? "common.earlier" : "catalog.entries.daily.nothing")}</p>
        {state.preview === null ? null : (
          <p className="secondary">{t("catalog.entries.archive.previewedAt", { time: state.preview.at })}</p>
        )}
      </div>
      <PreviewAgain {...shared} initial={state.reason} doubt={doubt} onSend={onSend} />
    </StepView>
  );
}
