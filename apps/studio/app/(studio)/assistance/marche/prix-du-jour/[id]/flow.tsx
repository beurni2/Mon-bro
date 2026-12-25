"use client";
// The result of a price's check (S05 / Contrôle de prix; spec §35; studio §12, §14.1; FQ120, FQ121; T6, T13,
// T54, T72), on the page's own step (./steps.ts, through the page's server action). What to check and
// where, then "Résultat du contrôle" beside it from 1024 points and under it below. For an administrator,
// a price with no result yet: one choice of three, each with what it does, and a note for Studio alone;
// then the result to check before it's sent (../../../../decision-review.tsx), with what taking the price
// down does and what the shop then reads. For support, who records it. A price the shop confirmed again, or
// that isn't the shop's any more, is said first: the result of a visit made before is still kept.
// How the last send ended shows over the form while it stays, and in its place once a result stands, with
// a note that wasn't recorded under it; focus moves there, or to the field a send lacked. The form posts
// to the server action before the page's scripts run too (T13); what was chosen and typed is the page's
// own state, kept on every failure (`sendWith`).
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { decisionStepOf } from "../../../../../../src/decision.ts";
import {
  OUTCOMES,
  stillTheShops,
  type Missing,
  type Outcome,
  type Standing,
} from "../../../../../../src/price-checks.ts";
import { t } from "../../../../../../src/strings.ts";
import { useStep } from "../../../../../use-step.ts";
import { DecisionReview } from "../../../../decision-review.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { sendWith } from "../../../../send-with.ts";
import { StatusPanel } from "../../../../status.tsx";
import { Lines } from "../../../../facts.tsx";
import { review } from "./review.ts";
import type { CheckState, Ending } from "./steps.ts";

/** The price as the page read it. */
export interface CheckRecord {
  readonly head: ReactNode;
  /** The head once the check is gone: nothing of it stays on the page (T7). */
  readonly goneHead: ReactNode;
  /** The price confirmed, and where to go. */
  readonly drawn: ReactNode;
  /** The result recorded, once there is one. */
  readonly recorded: ReactNode;
}

/** How the last send ended; nothing for a send refused for a field (said beside it), a result being
 * checked, or before any send. A refusal of the role and a check gone are the page's to say, below. */
function EndingPanel({
  ending,
  typed,
  doubt,
  open,
}: {
  readonly ending: Exclude<Ending, { readonly kind: "forbidden" | "gone" }>;
  /** The note last sent, when a result recorded meanwhile doesn't hold it. */
  readonly typed: string | null;
  /** An earlier send still in doubt: a refusal then says it may have been recorded, never that nothing changed. */
  readonly doubt: boolean;
  /** The price has no result yet: a send with no answer can be made again. */
  readonly open: boolean;
}) {
  const kept =
    typed === null ? null : (
      <div>
        <h4>{t("priceChecks.result.typed")}</h4>
        <p className="kept-text">{typed}</p>
      </div>
    );
  switch (ending.kind) {
    case "missing":
    case "review":
    case "edit":
      return doubt ? <p className="strong">{t("common.earlier")}</p> : null;
    case "done":
      return (
        <StatusPanel
          tone="confirmed"
          title={t("priceChecks.result.doneTitle")}
          level={3}
          role="status"
          titleId="result-title"
        />
      );
    case "unknown":
      return (
        <StatusPanel
          tone="neutral"
          title={t("priceChecks.result.unknownTitle")}
          level={3}
          role="alert"
          titleId="result-title"
        >
          <p>{t(open ? "priceChecks.result.unknown" : "priceChecks.result.unknownRecorded")}</p>
          {open ? null : kept}
        </StatusPanel>
      );
    case "conflict":
      return (
        <StatusPanel
          tone="neutral"
          title={t("priceChecks.result.conflictTitle")}
          level={3}
          role="alert"
          titleId="result-title"
        >
          <p>{t("priceChecks.result.conflict")}</p>
          {ending.uncertain ? <p>{t("priceChecks.result.maybeYours")}</p> : null}
          {kept}
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "priceChecks.result.failedTitle")}
          level={3}
          role="alert"
          titleId="result-title"
        >
          {doubt ? <p className="strong">{t("common.earlier")}</p> : <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: ending.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** Whether the result stands to be checked: shown for it, or sent and not settled, so that sending it
 * again is the same words (T54). */
const checking = (last: CheckState["last"]) =>
  last !== undefined &&
  (last.ending.kind === "review" || last.ending.kind === "unknown" || last.ending.kind === "refused");

/** What a result does to the price, in words that hold when they're read again, and never what buyers read
 * just now, which the page doesn't know (a pack stopped, no free unit); nothing to say of a price honoured
 * that isn't the shop's any more. That one may be confirmed again before the result is recorded, and the API
 * then takes it down, so the page doesn't promise otherwise. */
function effectOf(outcome: Outcome, stands: boolean): string | null {
  if (outcome === "honoured") return stands ? t("priceChecks.result.stays") : null;
  return t(stands ? "priceChecks.result.leaves" : "priceChecks.result.ifAgain");
}

export function CheckFlow({
  record,
  action,
  checkId,
  open,
  standing,
  note: recordedNote,
  admin,
  initial,
}: {
  readonly record: CheckRecord;
  /** The page's server action, which runs ./steps.ts. */
  readonly action: (previous: unknown, form: FormData) => Promise<CheckState>;
  readonly checkId: string;
  /** The price has no result yet. */
  readonly open: boolean;
  /** Where the price stands while it has no result (src/price-checks.ts `standingOf`). */
  readonly standing: Standing;
  /** The note of the result recorded, once there is one. */
  readonly note: string | null;
  /** The viewer may record a result (an administrator, FQ121). */
  readonly admin: boolean;
  readonly initial: CheckState;
}) {
  const [answered, act, pending] = useStep(action, initial);
  // The result's check, or its words again, shown by the page over the last answer it stands on.
  const [own, setOwn] = useState<{ readonly over: CheckState; readonly state: CheckState } | null>(null);
  const shownHere = own !== null && own.over === answered;
  const state = shownHere ? own.state : answered;
  // What was chosen and typed, also when the page was answered before its scripts ran.
  const [outcome, setOutcome] = useState<Outcome | null>(() => state.last?.typed.outcome ?? null);
  const [note, setNote] = useState(() => state.last?.typed.note ?? "");

  const shown = useRef<CheckState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const { ending } = state.last;
    // A choice missing, or its words taken up again: the first choice, whose group's name and error the
    // screen reader reads, and whose focus a sighted keyboard user sees.
    const target =
      ending.kind === "review"
        ? "check-title"
        : ending.kind === "edit"
          ? "field-outcome"
          : ending.kind !== "missing"
            ? "result-title"
            : ending.fields.includes("outcome")
              ? "field-outcome"
              : "field-note";
    document.getElementById(target)?.focus();
  }, [state]);

  const last = state.last;
  const missing = (field: Missing): boolean => last?.ending.kind === "missing" && last.ending.fields.includes(field);
  const doubt = state.unanswered !== undefined;
  // A check gone, or a refusal of the role, ends the step: no form until the page is read again
  // (src/command.ts settlesDoubt), so an earlier send still in doubt is said there.
  if (last?.ending.kind === "gone") {
    return (
      <>
        {record.goneHead}
        <StatusPanel tone="neutral" title={t("priceChecks.result.goneTitle")} role="alert" titleId="result-title">
          <p>{t("priceChecks.result.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }
  const refusal = last?.ending.kind === "forbidden" ? last.ending : null;
  const send = sendWith(act);
  const submit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    const step = decisionStepOf(new FormData(event.currentTarget, event.nativeEvent.submitter).get("step"));
    if (step === "confirm") {
      send(event);
      return;
    }
    event.preventDefault();
    setOwn({ over: answered, state: review(answered, { outcome, note }, step) });
  };
  // Still the shop's price: the result may take it down.
  const stands = stillTheShops(standing);
  const takesDown = outcome !== null && outcome !== "honoured" && stands;
  const effect = outcome === null ? null : effectOf(outcome, stands);
  const form = open && admin && refusal === null;
  const reviewed = checking(last) && outcome !== null;
  const typed = last?.typed.note.trim() ?? "";

  return (
    <>
      {record.head}
      <div className="record">
        <div className="record-main">{record.drawn}</div>
        <section className="record-actions" aria-labelledby="record-title">
          <h2 id="record-title">{t("priceChecks.result.title")}</h2>
          {last === undefined || last.ending.kind === "forbidden" ? null : (
            <EndingPanel
              ending={last.ending}
              typed={typed === "" || typed === recordedNote ? null : typed}
              doubt={doubt}
              open={open}
            />
          )}
          {refusal === null ? null : (
            <Refused
              operation="recordStudioPriceCheck"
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
          {open && standing !== "open" && !(form && reviewed) ? (
            <p>
              {t(`priceChecks.result.why.${standing}`)}
              {form && !stands ? ` ${t("priceChecks.result.visit")}` : null}
            </p>
          ) : null}
          {form ? (
            <form action={act} onSubmit={submit} className="stack" noValidate>
              <input type="hidden" name="check" value={checkId} />
              {reviewed ? (
                <>
                  <input type="hidden" name="outcome" value={outcome} />
                  <input type="hidden" name="note" value={note} />
                  <DecisionReview
                    facts={[
                      {
                        label: t("priceChecks.result.found"),
                        value: (
                          <>
                            <span className="strong block">{t(`priceChecks.outcomes.${outcome}`)}</span>
                            {effect === null ? null : <span className="secondary block">{effect}</span>}
                          </>
                        ),
                      },
                      takesDown
                        ? { label: t("priceChecks.result.reservations"), value: t("priceChecks.result.keepTheirs") }
                        : null,
                      takesDown
                        ? {
                            label: t("priceChecks.result.shopReads"),
                            value: (
                              <Lines
                                lines={[t(`priceChecks.shopReads.${outcome}`), t("priceChecks.result.mayConfirm")]}
                              />
                            ),
                          }
                        : null,
                      note.trim() === ""
                        ? null
                        : {
                            label: t("review.note"),
                            value: <span className="kept-text">{note.trim()}</span>,
                          },
                    ]}
                    confirm={t(takesDown ? "priceChecks.result.confirmDown" : "priceChecks.result.confirm")}
                    disabled={pending}
                    sending={pending}
                    asked={shownHere}
                  />
                </>
              ) : (
                <>
                  <fieldset className="choices" aria-invalid={missing("outcome")}>
                    <legend className="visually-hidden">{t("priceChecks.result.title")}</legend>
                    {OUTCOMES.map((choice, index) => (
                      <label key={choice} className="choice helped">
                        <input
                          type="radio"
                          name="outcome"
                          {...(index === 0 ? { id: "field-outcome" } : {})}
                          value={choice}
                          checked={outcome === choice}
                          onChange={() => {
                            setOutcome(choice);
                          }}
                        />
                        <span>
                          <span className="strong block">{t(`priceChecks.outcomes.${choice}`)}</span>
                          {stands ? <span className="secondary block">{effectOf(choice, true)}</span> : null}
                        </span>
                      </label>
                    ))}
                    <p className="field-error" role="alert">
                      {missing("outcome") ? t("priceChecks.result.missingOutcome") : null}
                    </p>
                  </fieldset>
                  <ReasonField
                    name="note"
                    label={t("priceChecks.result.noteLabel")}
                    help={t("priceChecks.result.noteHelp")}
                    missing={t("review.noteTooLong")}
                    value={note}
                    required={false}
                    invalid={missing("note")}
                    onChange={setNote}
                  />
                  <button type="submit" name="step" value="review" className="primary" disabled={pending}>
                    {t("priceChecks.result.review")}
                  </button>
                  <p className="secondary">{t("priceChecks.result.closed")}</p>
                </>
              )}
            </form>
          ) : null}
          {open && !admin && refusal === null ? <p>{t("priceChecks.result.adminOnly")}</p> : null}
          {record.recorded}
        </section>
      </div>
    </>
  );
}
