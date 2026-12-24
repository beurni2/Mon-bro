"use client";
// Studio's decision on a shop's verification, beside what the page read of it (studio §7.2, §14.1,
// §15; spec §18, §19; ux §19, §27; T6, T7, T9, T54): the actions it takes now, one open at a time
// (../../record-forms.ts): ask the shop for information, sent from its form; approve it with the
// activities it permits; approve it with a restriction, naming those it keeps; or refuse it. The
// last three are checked before they're sent (../../decision-review.tsx): which branches they cover,
// what changes at once, and who reads the words. Once it's decided, while it waits for the shop, or
// for a role that only reads, the actions give way to that. How the last send ended shows above them,
// and takes the focus; what was typed stays in its own form until a send is recorded, and is shown
// again when another decision came first.
import { useCallback, type ReactNode } from "react";

import { t } from "../../../../src/strings.ts";
import {
  ACTIVITIES,
  blankDraft,
  DECISIONS,
  ITEMS,
  type Decision,
  type Draft,
  type Missing,
} from "../../../../src/verification.ts";
import { ActionRow } from "../../action-row.tsx";
import { DecisionEnding } from "../../decision-ending.tsx";
import { DecisionReview } from "../../decision-review.tsx";
import { Lines, type Fact } from "../../facts.tsx";
import { PressKey } from "../../press-key.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { useRecordForms } from "../../record-forms.ts";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { verificationStep } from "./actions.ts";
import { activityWords } from "./activities.ts";
import { formFor, RECORD, review, type VerificationForm, type VerificationState } from "./verification-form.ts";
import { Doing } from "../../../interrupted.tsx";

/** The verification as the page read it. */
export interface VerificationFacts {
  readonly id: string;
  readonly version: number;
  /** It waits for Studio's decision. */
  readonly waiting: boolean;
  /** Studio decided it. */
  readonly decided: boolean;
  /** The viewer may decide it; the API has the last word (T6). */
  readonly canDecide: boolean;
  /** What a decision covers: the branch, or the shop with its branches. */
  readonly scope: string;
  readonly several: boolean;
  /** The Plans d'offre's own checks are done. */
  readonly plansChecked: boolean;
}

type Ended = Exclude<VerificationState, VerificationForm>;
type Forms = ReturnType<typeof useRecordForms<Decision, Draft, VerificationForm, Ended>>;

/** What takes the focus after a step: the check; the first field a send lacked, or the first of the
 * words taken up again; or how the step ended. */
function focusOn(state: VerificationState): readonly string[] {
  if (state.view === "record") return [];
  if (!("draft" in state)) return ["result-title"];
  const { view, stage, missing, problem } = state;
  if (stage === "review") return ["check-title"];
  if (problem !== undefined && missing === undefined) return ["result-title"];
  const first = missing?.[0] ?? (view === "approve" || view === "restrict" ? "activities" : "reason");
  return [`field-${view}-${first}`];
}

export function VerificationFlow({
  record,
  head,
  goneHead,
  main,
  history,
  outcome,
}: {
  readonly record: VerificationFacts;
  readonly head: ReactNode;
  /** The head once the dossier is gone, or closed to the operator: nothing of the shop stays on the page
   * (T6, T7). */
  readonly goneHead: ReactNode;
  readonly main: ReactNode;
  readonly history: ReactNode;
  /** The decision recorded, or why this page offers none now. */
  readonly outcome: ReactNode;
}) {
  const { id, version, waiting } = record;
  const forms = useRecordForms<Decision, Draft, VerificationForm, Ended>({
    step: verificationStep,
    initial: RECORD,
    version,
    blank: blankDraft,
    review: useCallback(
      (from: VerificationState, view: Decision, draft: Draft, step: "review" | "edit") =>
        review(formFor(from, view, id, draft), step),
      [id],
    ),
    focusOn,
  });
  const { state } = forms;

  if (state.view === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("shops.page.notFoundTitle")} role="alert" titleId="result-title">
          <p>{t("shops.page.notFound")}</p>
          {state.unanswered === undefined ? null : <p className="strong">{t("common.earlier")}</p>}
        </StatusPanel>
      </>
    );
  }

  if (state.view === "refused" && state.closed) {
    return (
      <>
        {goneHead}
        <Refused
          operation="decideVerification"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          titleId="result-title"
          earlier={state.unanswered !== undefined}
        />
      </>
    );
  }

  const form = "draft" in state ? state : null;
  const open = waiting && record.canDecide && state.view !== "refused";
  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">{main}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t(open ? "review.actions" : "review.decision")}</h2>
          {state.view === "recorded" ? (
            <StatusPanel
              tone="confirmed"
              title={t(state.status === "needs_information" ? "review.askedTitle" : "review.doneTitle")}
              level={3}
              role="status"
              titleId="result-title"
            >
              {state.status === "needs_information" ? <p>{t("verification.decide.askedShop")}</p> : null}
            </StatusPanel>
          ) : null}
          {form === null ? null : (
            <DecisionEnding
              problem={form.problem}
              conflict={waiting ? null : record.decided ? "decided" : "changed"}
              asking={form.view === "request_information"}
              doubt={form.unanswered !== undefined}
              changedTitle={t("verification.decide.changedTitle")}
              changed={
                <p>
                  {t(
                    form.view === "request_information"
                      ? "verification.decide.changedAsk"
                      : "verification.decide.changed",
                  )}
                </p>
              }
              typed={[form.draft.reason]}
            />
          )}
          {state.view === "refused" ? (
            <Refused
              operation="decideVerification"
              scope="action"
              roles={state.roles}
              reference={state.reference}
              titleId="result-title"
              earlier={state.unanswered !== undefined}
            >
              {/* The way back is above the page's title. */}
              <></>
            </Refused>
          ) : open ? (
            <div>
              {DECISIONS.map((view) => (
                <ActionRow
                  key={view}
                  group="actions"
                  title={t(`verification.decide.open.${view}`)}
                  open={forms.open === view}
                  onOpen={(now) => {
                    forms.toggle(view, now);
                  }}
                >
                  <DecisionForm record={record} view={view} forms={forms} />
                </ActionRow>
              ))}
            </div>
          ) : (
            outcome
          )}
        </section>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}

function DecisionForm({
  record,
  view,
  forms,
}: {
  readonly record: VerificationFacts;
  readonly view: Decision;
  readonly forms: Forms;
}) {
  const draft = forms.draftOf(view);
  const left = forms.leftOf(view);
  const missing = (field: Missing) => left?.missing?.includes(field) === true;
  const change = (part: Partial<Draft>) => {
    forms.change(view, { ...draft, ...part });
  };
  const shell = (children: ReactNode) => (
    <form action={forms.act} onSubmit={forms.submit(view)} className="stack" noValidate>
      <PressKey />
      <input type="hidden" name="verification" value={record.id} />
      <input type="hidden" name="version" value={record.version} />
      <input type="hidden" name="form" value={view} />
      {children}
    </form>
  );

  if (view !== "request_information" && forms.checking(view)) {
    return shell(
      <>
        {draft.activities.map((activity) => (
          <input key={activity} type="hidden" name="activity" value={activity} />
        ))}
        <input type="hidden" name="reason" value={draft.reason} />
        <DecisionReview
          facts={checkFacts(record, view, draft)}
          {...(draft.activities.includes("offer_plans") && !record.plansChecked
            ? { note: t("verification.decide.plansApart") }
            : {})}
          confirm={t(`verification.decide.confirm.${view}`)}
          disabled={forms.pending}
          sending={forms.sending(view)}
          asked={forms.here}
        />
      </>,
    );
  }

  const words = WORDS[view];
  const reason = (
    <ReasonField
      form={view}
      label={t(words.label)}
      help={t(words.help)}
      // The API's own word on a text the page let through is another thing than a text missing.
      missing={t(left?.problem?.kind === "refused" ? "review.textRefused" : words.missing)}
      value={draft.reason}
      required
      invalid={missing("reason")}
      onChange={(text) => {
        change({ reason: text });
      }}
    />
  );
  if (view === "request_information") {
    return shell(
      <>
        <Choices
          view={view}
          field="items"
          name="item"
          legend={t("verification.decide.items")}
          choices={ITEMS}
          chosen={draft.items}
          word={(item) => t(`verification.item.${item}`)}
          error={missing("items") ? t("verification.decide.itemsMissing") : null}
          onChange={(items) => {
            change({ items });
          }}
        />
        {reason}
        <button type="submit" name="step" value="confirm" className="primary" disabled={forms.pending}>
          <Doing pending={forms.sending(view)} busy={t("review.sending")}>
            {t("review.send")}
          </Doing>
        </button>
      </>,
    );
  }
  return shell(
    <>
      {view === "reject" ? null : (
        <Choices
          view={view}
          field="activities"
          name="activity"
          legend={t(view === "approve" ? "verification.decide.activities" : "verification.decide.kept")}
          {...(view === "approve" ? {} : { help: t("verification.decide.keptHelp") })}
          choices={ACTIVITIES}
          chosen={draft.activities}
          word={(activity) => t(`verification.activity.${activity}`)}
          error={
            missing("activities")
              ? t(view === "approve" ? "verification.decide.activitiesMissing" : "verification.decide.restrictAll")
              : null
          }
          onChange={(activities) => {
            change({ activities });
          }}
        />
      )}
      {reason}
      <button type="submit" name="step" value="review" className="primary" disabled={forms.pending}>
        {t("review.open")}
      </button>
    </>,
  );
}

/** Each decision's words: who reads them, and what they're for. */
const WORDS = {
  request_information: {
    label: "review.messageShop",
    help: "verification.decide.messageHelp",
    missing: "review.messageMissing",
  },
  approve: { label: "review.note", help: "review.noteHelpShop", missing: "review.noteMissing" },
  restrict: {
    label: "review.reasonShop",
    help: "verification.decide.reasonHelpRestrict",
    missing: "review.reasonMissing",
  },
  reject: {
    label: "review.reasonShop",
    help: "verification.decide.reasonHelpReject",
    missing: "review.reasonMissing",
  },
} as const;

/** What a decision does, to which branches, at once, and who reads the words (studio §7.2, §14.1). */
function checkFacts(
  record: VerificationFacts,
  view: Exclude<Decision, "request_information">,
  draft: Draft,
): readonly Fact[] {
  const named = (chosen: boolean) => (
    <Lines lines={activityWords(ACTIVITIES.filter((activity) => draft.activities.includes(activity) === chosen))} />
  );
  return [
    { label: t("review.decision"), value: t(`verification.decide.does.${view}`) },
    { label: t("verification.decide.scope"), value: record.scope },
    ...(view === "reject"
      ? []
      : [
          {
            label: t(view === "approve" ? "verification.decide.activities" : "verification.decide.kept"),
            value: named(true),
          },
          ...(view === "restrict" ? [{ label: t("verification.decide.removed"), value: named(false) }] : []),
        ]),
    {
      label: t("verification.decide.effect"),
      value: t(
        view === "reject"
          ? "verification.decide.rejected"
          : record.several
            ? "verification.decide.publishedMany"
            : "verification.decide.published",
      ),
    },
    { label: t(WORDS[view].label), value: <span className="kept-text">{draft.reason.trim()}</span> },
  ];
}

/** A box per choice, under its legend, with what it lacks. */
function Choices<T extends string>({
  view,
  field,
  name,
  legend,
  help,
  choices,
  chosen,
  word,
  error,
  onChange,
}: {
  readonly view: Decision;
  readonly field: Missing;
  readonly name: string;
  readonly legend: string;
  readonly help?: string;
  readonly choices: readonly T[];
  readonly chosen: readonly T[];
  readonly word: (choice: T) => string;
  readonly error: string | null;
  readonly onChange: (chosen: readonly T[]) => void;
}) {
  const id = `${view}-${field}`;
  return (
    <fieldset className="choices" aria-describedby={help === undefined ? `${id}-error` : `${id}-help ${id}-error`}>
      <legend className="card-lead">{legend}</legend>
      {help === undefined ? null : (
        <p id={`${id}-help`} className="secondary">
          {help}
        </p>
      )}
      {choices.map((choice, index) => (
        <label key={choice} className="choice">
          <input
            type="checkbox"
            id={index === 0 ? `field-${id}` : undefined}
            name={name}
            value={choice}
            aria-invalid={error !== null}
            checked={chosen.includes(choice)}
            onChange={(event) => {
              onChange(event.target.checked ? [...chosen, choice] : chosen.filter((one) => one !== choice));
            }}
          />
          <span>{word(choice)}</span>
        </label>
      ))}
      <p id={`${id}-error`} className="field-error" role="alert">
        {error}
      </p>
    </fieldset>
  );
}
