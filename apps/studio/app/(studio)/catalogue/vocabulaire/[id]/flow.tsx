"use client";
// What can be done with a word (studio §4.4; ai §16.2, §17; T6, T51, T54): change it, on a page of its
// own, or retire it, its reason asked in place. "Retirer ce mot" posts to ./steps.ts, through
// ./actions.ts, and how it ended stands over the actions: retired; no answer, so it may have been, and
// its retry with nothing changed gets the first receipt; changed meanwhile, the word read again and
// the reason kept; retired already, perhaps by the operator's own attempt; gone; or refused. A word
// just added or saved is said there too, once (`done`). The reason typed is the form's own state, kept
// on every failure (`sendWith`). Focus moves to how the send ended, or to the reason when it lacked
// one or the API refused it.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { cleanReason } from "../../../../../src/command.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { PressKey } from "../../../press-key.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { SaidOnce } from "../../../said-once.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { OperatorLine } from "../../../viewer-access.tsx";
import { retireStep } from "./actions.ts";
import type { RetireState } from "./steps.ts";
import { Doing } from "../../../../interrupted.tsx";

const LIST = "/catalogue/vocabulaire";

export function TermActions({
  term,
  here,
  edit,
  canRetire,
  done,
  initial,
}: {
  /** The word as the page read it, only what the form needs (T9). */
  readonly term: { readonly id: string; readonly version: number; readonly retired: boolean };
  /** The page's address without what was just done. */
  readonly here: string;
  /** The word's form, or null when it can't be changed. */
  readonly edit: string | null;
  readonly canRetire: boolean;
  /** What was just done, said once. */
  readonly done: string | null;
  readonly initial: RetireState;
}) {
  const [state, act, pending] = useStep(retireStep, initial);
  const last = state.view === "form" ? state.last : undefined;
  const [reason, setReason] = useState(last?.typed.reason ?? "");
  const [touched, setTouched] = useState(false);
  // A form sent before the page's scripts ran comes back with how it ended: open on it.
  const [open, setOpen] = useState(last !== undefined);
  const shown = useRef<RetireState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || before === state) return;
    // The button pressed was disabled while the step ran, so focus would be lost (T51).
    const kind = state.view === "form" ? state.last?.result.kind : undefined;
    document.getElementById(kind === "missing" || kind === "refusedReason" ? "field-reason" : "result-title")?.focus();
  }, [state]);

  const result = last?.result;
  const sent = state.view !== "form" || result !== undefined;
  const offered = !term.retired && state.view === "form" && result?.kind !== "gone";
  const retires = offered && canRetire;
  // Nothing to do with a word retired, and nothing just done: no actions.
  if (!sent && done === null && !retires && (edit === null || !offered)) return null;
  const refusedReason = result?.kind === "refusedReason" && reason === last?.typed.reason;
  const invalid = refusedReason || (cleanReason(reason) === null && (touched || result?.kind === "missing"));
  return (
    <section className="record-actions" aria-labelledby="actions-title">
      <h2 id="actions-title">{t("review.actions")}</h2>
      {sent ? <Ending state={state} retired={term.retired} /> : null}
      {!sent && done !== null ? <SaidOnce href={here} title={done} /> : null}
      <div>
        {retires ? (
          <ActionRow group="term" title={t("vocabulary.retire.title")} open={open} onOpen={setOpen}>
            <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
              <PressKey />
              <input type="hidden" name="term" value={term.id} />
              <input type="hidden" name="version" value={String(term.version)} />
              <p>{t("vocabulary.retire.intro")}</p>
              <ReasonField
                label={t("vocabulary.retire.reason")}
                help={t("vocabulary.retire.reasonHelp")}
                missing={t(refusedReason ? "vocabulary.retire.refusedReason" : "vocabulary.retire.missingReason")}
                value={reason}
                required
                invalid={invalid}
                onChange={setReason}
                onBlur={() => {
                  setTouched(true);
                }}
              />
              <OperatorLine operation="retireStudioVocabularyTerm" />
              <button type="submit" className="primary" disabled={pending}>
                <Doing pending={pending} busy={t("vocabulary.retire.sending")}>
                  {t("vocabulary.retire.title")}
                </Doing>
              </button>
            </form>
          </ActionRow>
        ) : null}
        {edit === null || !offered ? null : (
          <ul className="action-list">
            <li>
              <Link className="action-link" href={edit} prefetch={false}>
                {t("vocabulary.term.edit")}
                <Icon name="chevron" />
              </Link>
            </li>
          </ul>
        )}
      </div>
    </section>
  );
}

/** How the last send ended, over the actions; a reason it lacked is said at its field, with an earlier
 * attempt still in doubt. */
function Ending({ state, retired }: { readonly state: RetireState; readonly retired: boolean }) {
  switch (state.view) {
    case "refused":
      return (
        <Refused
          operation="retireStudioVocabularyTerm"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="result-title"
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </Refused>
      );
    case "done":
      return (
        <StatusPanel
          tone="confirmed"
          level={3}
          role="status"
          titleId="result-title"
          title={t("vocabulary.retire.doneTitle")}
        />
      );
    case "decided":
      return <Already uncertain={state.uncertain === true} />;
    case "form": {
      const doubt = state.unanswered !== undefined;
      // Read again after a send, and retired since: by the attempt in doubt, or by someone else.
      if (retired) return <Already uncertain={doubt} />;
      return <FormEnding state={state} doubt={doubt} />;
    }
  }
}

function Already({ uncertain }: { readonly uncertain: boolean }) {
  return (
    <StatusPanel
      tone="neutral"
      level={3}
      role="status"
      titleId="result-title"
      title={t("vocabulary.retire.decidedTitle")}
    >
      <p>{t("vocabulary.retire.decided")}</p>
      {uncertain ? <p className="strong">{t("vocabulary.retire.maybeYours")}</p> : null}
    </StatusPanel>
  );
}

function FormEnding({
  state,
  doubt,
}: {
  readonly state: Extract<RetireState, { view: "form" }>;
  readonly doubt: boolean;
}) {
  const earlier = doubt ? <p className="strong">{t("common.earlier")}</p> : null;
  const result = state.last?.result;
  switch (result?.kind) {
    case undefined:
    case "missing":
      return earlier;
    case "unknown":
      return (
        <StatusPanel
          tone="neutral"
          level={3}
          role="alert"
          titleId="result-title"
          title={t("vocabulary.retire.unknownTitle")}
        >
          <p>{t("vocabulary.retire.unknown")}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel
          tone="neutral"
          level={3}
          role="alert"
          titleId="result-title"
          title={t("vocabulary.retire.changedTitle")}
        >
          <p>{t("vocabulary.retire.changed")}</p>
          {earlier}
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel
          tone="neutral"
          level={3}
          role="alert"
          titleId="result-title"
          title={t("vocabulary.term.notFoundTitle")}
        >
          <p>{t("vocabulary.term.notFound")}</p>
          <Link className="secondary-button" href={LIST} prefetch={false}>
            {t("vocabulary.term.back")}
          </Link>
        </StatusPanel>
      );
    case "refused":
    case "refusedReason":
      return (
        <StatusPanel
          tone="critical"
          level={3}
          role="alert"
          titleId="result-title"
          title={t(doubt ? "vocabulary.retire.notTakenTitle" : "vocabulary.retire.failedTitle")}
        >
          {/* With an attempt still in doubt, nothing says the word wasn't retired. */}
          {earlier ?? <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}
