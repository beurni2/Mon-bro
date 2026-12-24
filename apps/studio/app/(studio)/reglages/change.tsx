"use client";
// A setting's change, one page for Localités et zones and Fonctions (studio §10.1, §10.3, §14.1; T1, T51,
// T54): what it changes and who it touches, from the API's preview; the reason; the time the preview has
// left; the button that makes it. One column, read in that order at every width.
// The preview counts down from the time the API gave it: the seconds left when it answered, then the
// browser's monotonic clock, never its date (T1). At zero, or when the API says so, "Aperçu périmé" takes
// the place of what was previewed, and the same field keeps the reason being typed. A change on its way,
// or sent without an answer, keeps its preview: only an answer to the same key can say whether it was made
// (T54). Then nothing is left to cancel, so the button beside says where it goes instead, and while the
// change is on its way it goes nowhere: a page left then would never say what became of it.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from "react";

import { secondsLeft } from "../../../src/command.ts";
import { duration } from "../../../src/format.ts";
import type { StudioOperation, StudioRole } from "../../../src/roles.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";
import { Facts, type Fact } from "../facts.tsx";
import { Leave } from "../leave.tsx";
import { PageHead } from "../head.tsx";
import { ReasonField } from "../reason-field.tsx";
import { Refused } from "../refused.tsx";
import { useSecondsLeft } from "../seconds-left.ts";
import { StatusPanel } from "../status.tsx";
import { Doing } from "../../interrupted.tsx";

/** Why a step didn't go through, when the page stays where it was. */
export type ChangeProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" };

/** What a change's page keeps from one attempt to the next. */
interface Attempt {
  /** The reason as typed, kept across a failed attempt. */
  readonly reason: string;
  readonly reasonMissing?: boolean;
  readonly problem?: ChangeProblem;
  /** The key of an attempt at this preview that got no answer. */
  readonly unanswered?: string;
  /** An attempt at an earlier preview got no answer. */
  readonly uncertain?: true;
}

const focusOn = (id: string) => {
  document.getElementById(id)?.focus();
};

/**
 * Where the focus goes once a step ends: the button pressed was disabled while it ran, so it would be
 * lost. A step that failed, or a preview out of date, takes it on what it says; a reason missing, in its
 * field; a new step, on the page's title (T51). `step` tells one step from the next, a preview by its id.
 */
export function useStepFocus(
  state: { readonly view: string; readonly problem?: ChangeProblem; readonly reasonMissing?: boolean },
  step: string,
  title: RefObject<HTMLHeadingElement | null>,
) {
  const shown = useRef(step);
  const first = useRef(state);
  useEffect(() => {
    // The page's first state is announced by its own title, unless it opened on a step from a link, whose
    // title the document's doesn't give.
    const opened = first.current === state;
    const moved = shown.current !== step;
    shown.current = step;
    if (state.problem !== undefined) focusOn("result-title");
    else if (opened && state.view === "list") return;
    else if (state.view === "stale" && document.getElementById("result-title") !== null) focusOn("result-title");
    else if (state.reasonMissing === true) focusOn("field-reason");
    // An operator already typing the reason while the page was still loading keeps their place.
    else if (opened && document.activeElement?.id === "field-reason") return;
    else if (opened || moved || state.view === "stale") title.current?.focus();
  }, [state, step, title]);
}

/** Where a change's page leads back to: the page it stands on, which starts over, or another's address. */
export interface Back {
  readonly words: string;
  readonly href?: string;
}

function BackTo({
  back,
  words = back.words,
  pending,
}: {
  readonly back: Back;
  readonly words?: string;
  readonly pending: boolean;
}) {
  return back.href === undefined ? (
    <button type="submit" name="intent" value="cancel" className="secondary-button" disabled={pending}>
      {words}
    </button>
  ) : (
    <Leave href={back.href} pending={pending} words={words} />
  );
}

/** The refusal of a role, for a change: the way back, and an earlier attempt still in doubt. */
export function ChangeRefused({
  state,
  act,
  pending,
  titleRef,
  back,
  history,
}: {
  readonly state: {
    readonly operation: StudioOperation;
    readonly roles: readonly StudioRole[] | null;
    readonly reference: string;
    readonly uncertain?: true;
  };
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  readonly back: Back;
  /** The history's address, for a role that may read it: what became of an attempt in doubt. */
  readonly history?: string;
}) {
  return (
    <>
      <PageHead title={t("refused.title")} titleRef={titleRef} />
      <Refused
        operation={state.operation}
        scope="action"
        roles={state.roles}
        reference={state.reference}
        earlier={state.uncertain === true}
      >
        <form action={act} className="actions-row">
          <BackTo back={back} pending={pending} />
          {state.uncertain === true && history !== undefined ? <HistoryLink history={history} /> : null}
        </form>
      </Refused>
    </>
  );
}

/** What a step didn't get through, with the request's reference when there is one. */
export function ProblemPanel({
  problem,
  step,
  gone,
  doubt = false,
  history,
}: {
  readonly problem: ChangeProblem;
  readonly step: "preview" | "apply";
  /** What to say of a place that isn't there any more. */
  readonly gone?: string;
  /** An earlier attempt got no answer: this one's failure says nothing about that one. */
  readonly doubt?: boolean;
  /** Where to look then. */
  readonly history?: string | undefined;
}) {
  if (problem.kind === "unreachable" && step === "apply") {
    return (
      <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("change.unknownTitle")}>
        <p>{t("change.unknown")}</p>
      </StatusPanel>
    );
  }
  const title = t(
    step === "preview" ? "change.previewFailedTitle" : doubt ? "review.notTakenTitle" : "change.failedTitle",
  );
  if (problem.kind === "gone") {
    return (
      <StatusPanel tone="neutral" role="alert" titleId="result-title" title={title}>
        <p>{gone}</p>
      </StatusPanel>
    );
  }
  const refused = problem.kind === "refused";
  return (
    <StatusPanel tone="critical" role="alert" titleId="result-title" title={title}>
      {doubt ? (
        <>
          {/* A refused send's title already says it didn't go through. */}
          {step === "apply" ? null : <p>{t(refused ? "common.notTaken" : "common.noAnswer")}</p>}
          <p className="strong">{t("common.earlier")}</p>
        </>
      ) : (
        <p>{t(refused ? "common.unchangedRefused" : "common.unchanged")}</p>
      )}
      {refused ? <p className="secondary">{t("common.reference", { reference: problem.reference })}</p> : null}
      <p className="secondary">{t("common.help")}</p>
      {doubt && history !== undefined ? <HistoryLink history={history} /> : null}
    </StatusPanel>
  );
}

function HistoryLink({ history }: { readonly history: string }) {
  return (
    <Link className="link-button" href={history} prefetch={false}>
      {t("change.history")}
    </Link>
  );
}

/** A change's page, under its title: what it changes, then its form. */
export function ChangeForm({
  act,
  pending,
  attempt,
  preview,
  again,
  gone,
  confirm,
  back,
  history,
  children,
}: {
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly attempt: Attempt;
  /** The preview's times; null when the API takes it no more. */
  readonly preview: { readonly expires_at: string; readonly server_time: string } | null;
  /** The field that asks for a new preview; null when what it was for isn't there any more. */
  readonly again: { readonly name: string; readonly value: string } | null;
  /** What to say then. */
  readonly gone: string;
  /** The button's words: the change's own verb. */
  readonly confirm: string;
  /** The way back: "Annuler" while there is something to cancel. */
  readonly back: Back;
  /** The history's address: what says whether an attempt with no answer was made. */
  readonly history: string;
  /** What the preview says: shown while it holds. */
  readonly children?: ReactNode;
}) {
  const [reason, setReason] = useState(attempt.reason);
  const [touched, setTouched] = useState(false);
  // Which button sent the step that's running: a new preview asked from "Aperçu périmé" keeps that while
  // it runs.
  const [sent, setSent] = useState<string | null>(null);
  const left = useSecondsLeft(preview === null ? 0 : secondsLeft(preview));
  const expired = left <= 0;
  const unanswered = attempt.unanswered !== undefined;
  const doubt = unanswered || attempt.uncertain === true;
  const outOfDate = preview === null || (expired && !(pending && sent === "apply") && !unanswered);
  useEffect(() => {
    // An operator typing the reason keeps their place: the panel is announced without the focus.
    if (outOfDate && preview !== null && document.activeElement?.id !== "field-reason") focusOn("result-title");
  }, [outOfDate, preview]);
  const required = !outOfDate;
  const { problem } = attempt;
  return (
    <form
      action={act}
      className="edit-form"
      noValidate
      onSubmit={(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
        const button = event.nativeEvent.submitter;
        if (button instanceof HTMLButtonElement) setSent(button.value);
      }}
    >
      {problem !== undefined && (preview === null || !outOfDate) ? (
        <ProblemPanel
          problem={problem}
          step={preview === null ? "preview" : "apply"}
          doubt={doubt}
          // While it's sent again, nothing leads off the page.
          history={pending ? undefined : history}
        />
      ) : outOfDate ? (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("change.staleTitle")}>
          <p className={doubt ? "strong" : undefined}>{t(doubt ? "common.earlier" : "change.nothing")}</p>
          <p>{again === null ? gone : t("change.stale")}</p>
          {doubt ? <HistoryLink history={history} /> : null}
        </StatusPanel>
      ) : unanswered ? (
        <p className="strong" role="status">
          {t("common.earlier")}
        </p>
      ) : null}
      {outOfDate ? null : children}
      {again === null ? null : (
        <div className="stack">
          <input type="hidden" name={again.name} value={again.value} />
          <ReasonField
            label={t("change.reason")}
            help={t("change.reasonHelp")}
            missing={t("change.reasonMissing")}
            value={reason}
            required={required}
            invalid={required && (attempt.reasonMissing === true || touched) && reason.trim() === ""}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
          {outOfDate ? null : (
            <p className="secondary with-icon">
              <Icon name="clock" />
              {expired ? t("change.expired") : t("change.validFor", { time: duration(left) })}
            </p>
          )}
        </div>
      )}
      <div className="actions-row">
        {again === null ? null : (
          <button
            type="submit"
            name="intent"
            value={outOfDate ? "preview" : "apply"}
            className="primary"
            disabled={pending}
          >
            {outOfDate ? (
              t("change.again")
            ) : (
              <Doing pending={pending && sent === "apply"} busy={t("change.saving")}>
                {confirm}
              </Doing>
            )}
          </button>
        )}
        <BackTo back={back} words={doubt || again === null ? back.words : t("common.cancel")} pending={pending} />
      </div>
    </form>
  );
}

/** Where a change ended, under its title: what it did, that it was already so, or that it can't be made;
 * its facts; the ways on. */
export function ChangeEnded({
  act,
  pending,
  tone,
  title,
  words,
  facts = [],
  back,
  history,
  children,
}: {
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly tone: "confirmed" | "neutral" | "critical";
  readonly title: string;
  readonly words: ReactNode;
  readonly facts?: readonly (Fact | null)[];
  readonly back: Back;
  /** The history's address; none when no change is recorded there. */
  readonly history?: string;
  /** Another way on, a form of its own: the opposite change's preview. */
  readonly children?: ReactNode;
}) {
  return (
    <>
      <StatusPanel tone={tone} title={title}>
        {words}
      </StatusPanel>
      {facts.length === 0 ? null : <Facts facts={facts} />}
      <div className="actions-row">
        <form action={act}>
          <BackTo back={back} pending={pending} />
        </form>
        {children}
        {history === undefined ? null : <HistoryLink history={history} />}
      </div>
    </>
  );
}
