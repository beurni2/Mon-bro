"use client";
// S02 / Vocabulaire / Terme's retirement and its steps (handoff 4's F22; ai §16.2, §17; T6, T51, T54),
// beside the term and its history, on the page's own step (./steps.ts, through ./actions.ts):
// - the form (F22's "Retirer le terme"): what a retirement does, "Motif", "Retirer", and F22's note
//   that it archives no product and reindexes nothing;
// - the retirement made: "Terme retiré", who and when; the page, read again, shows the term retired
//   with its history;
// - a term retired already (meanwhile, perhaps by the operator's own attempt that got no answer, or as
//   the page read it), and the refused state (F47): built from components.
// What was typed is the form's own state, kept on every failure (`sendWith`). Focus moves to the
// panel's title when the step changes, to how the last send ended when the form stays, or to the
// reason when a send lacked it or the API refused it (the panel above the form is announced by itself). Enter in the reason makes a new line: only the button retires.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { cleanReason } from "../../../../../src/command.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { sendWith } from "../../produits/[id]/flow.tsx";
import { retireStep } from "./actions.ts";
import type { Result, RetireState } from "./steps.ts";
import { OperatorLine } from "../../../viewer-access.tsx";

/** The term as the page read it, only what the form shows (T9). */
export interface RetireTerm {
  readonly id: string;
  readonly version: number;
  readonly phrase: string;
  readonly retired: boolean;
}

const LIST = "/catalogue/vocabulaire";

/** What tells one step from the next. */
const stepOf = (state: RetireState, term: RetireTerm): string =>
  state.view === "form" && term.retired ? "retired" : state.view;

export function RetireFlow({ term, initial }: { readonly term: RetireTerm; readonly initial: RetireState }) {
  const [state, act, pending] = useActionState(retireStep, initial);
  const shown = useRef<string | null>(null);
  const step = stepOf(state, term);
  useEffect(() => {
    // The page's first state is announced by its own title; focus moves only after a step.
    const before = shown.current;
    shown.current = step;
    if (before === null) return;
    if (before !== step) {
      document.getElementById("retire-title")?.focus();
      return;
    }
    if (state.view !== "form" || state.last === undefined) return;
    const { kind } = state.last.result;
    document.getElementById(kind === "missing" || kind === "refusedReason" ? "field-reason" : "result-title")?.focus();
  }, [state, step]);

  if (state.view === "refused") {
    return (
      <div className="stack">
        <Refused
          operation="retireStudioVocabularyTerm"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="retire-title"
        >
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </Refused>
      </div>
    );
  }
  if (state.view === "done") {
    return (
      <div className="stack">
        <StatusPanel tone="neutral" role="status" titleId="retire-title" title={t("vocabulary.retire.doneTitle")}>
          <p>{t("vocabulary.retire.done", { phrase: term.phrase })}</p>
          {state.recorded === null ? null : <p className="secondary">{state.recorded}</p>}
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
            <Icon name="chevron" />
          </Link>
        </StatusPanel>
        <RetireNote />
      </div>
    );
  }
  // Retired already: meanwhile (the API answered STATE_CONFLICT), or as the page read it.
  if (state.view === "decided" || term.retired) {
    const decided = state.view === "decided";
    const uncertain = decided ? state.uncertain === true : state.unanswered !== undefined;
    return (
      <div className="stack">
        <StatusPanel
          tone="neutral"
          {...(decided ? { role: "status" as const } : {})}
          titleId="retire-title"
          title={t(decided ? "vocabulary.retire.decidedTitle" : "vocabulary.term.retiredTitle")}
        >
          <p>{t(decided ? "vocabulary.retire.decided" : "vocabulary.term.retired")}</p>
          {uncertain ? <p className="strong">{t("vocabulary.retire.maybeYours")}</p> : null}
        </StatusPanel>
        <RetireNote />
      </div>
    );
  }
  return <FormView key={term.id} state={state} term={term} act={act} pending={pending} />;
}

/** How the last send ended, above the form: nothing for a reason it lacked, which is said at its field. */
function ResultPanel({ result, doubt }: { readonly result: Result; readonly doubt: boolean }) {
  switch (result.kind) {
    case "missing":
      return null;
    case "unknown":
      return (
        <StatusPanel tone="critical" role="alert" titleId="result-title" title={t("vocabulary.retire.unknownTitle")}>
          <p>{t("vocabulary.retire.unknown")}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("vocabulary.retire.changedTitle")}>
          <p>{t("vocabulary.retire.changed")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("vocabulary.retire.goneTitle")}>
          <p>{t("vocabulary.term.notFound")}</p>
          <Link className="link-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </StatusPanel>
      );
    case "refused":
    case "refusedReason":
      return (
        <StatusPanel tone="critical" role="alert" titleId="result-title" title={t("vocabulary.retire.failedTitle")}>
          {/* With an attempt still in doubt, nothing says it wasn't made: the line by the button says it may have been. */}
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** F22's note: a retirement archives no product and reindexes nothing (ADR-041). */
function RetireNote() {
  return (
    <section className="panel status neutral with-icon centred">
      <Icon name="info" />
      <p>{t("vocabulary.retire.note")}</p>
    </section>
  );
}

function FormView({
  state,
  term,
  act,
  pending,
}: {
  readonly state: Extract<RetireState, { view: "form" }>;
  readonly term: RetireTerm;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
}) {
  const [reason, setReason] = useState(() => state.last?.typed.reason ?? "");
  const [touched, setTouched] = useState(false);
  const result = state.last?.result;
  // A term gone ends the form: nothing more is sent until the page is read again.
  const ended = result?.kind === "gone";
  // A reason missing (or too long) stays said until one is typed; a reason the API refused, until it's changed.
  const refusedReason = result?.kind === "refusedReason" && reason === state.last?.typed.reason;
  const invalid = refusedReason || (cleanReason(reason) === null && (touched || result?.kind === "missing"));
  return (
    <div className="stack">
      {result === undefined ? null : <ResultPanel result={result} doubt={state.unanswered !== undefined} />}
      <form action={act} onSubmit={sendWith(act)} className="card stack" aria-labelledby="retire-title" noValidate>
        <input type="hidden" name="term" value={term.id} />
        <input type="hidden" name="version" value={String(term.version)} />
        <h2 id="retire-title" tabIndex={-1}>
          {t("vocabulary.retire.title")}
        </h2>
        <p>{t("vocabulary.retire.intro")}</p>
        <div className="decision">
          <ReasonField
            label={t("vocabulary.retire.reason")}
            help={t("vocabulary.retire.reasonHelp")}
            missing={t(refusedReason ? "vocabulary.retire.refusedReason" : "vocabulary.retire.missingReason")}
            placeholder={t("vocabulary.retire.reasonPlaceholder")}
            value={reason}
            required
            invalid={invalid}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        {state.unanswered !== undefined && result?.kind !== "unknown" ? (
          <p className="strong" role="status">
            {t("vocabulary.retire.maybeDone")}
          </p>
        ) : null}
        <OperatorLine operation="retireStudioVocabularyTerm" />
        <button type="submit" className="primary wide-button" disabled={pending || ended}>
          {pending ? t("vocabulary.retire.sending") : t("vocabulary.retire.submit")}
        </button>
      </form>
      <RetireNote />
    </div>
  );
}
