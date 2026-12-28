"use client";
// Studio's decision on a shop's verification, beside what the page read of it (studio §7.2, §14.1,
// §15; spec §18, §19; ux §19, §27; T6, T7, T9, T54): the actions it takes now, one open at a time
// (../../record-forms.ts): ask the shop for information, sent from its form; approve it with the
// activities it permits; approve it with a restriction, naming those it keeps; or refuse it. The
// last three are checked before they're sent (../../decision-review.tsx): which branches they cover,
// what changes at once, and who reads the words. Once it's decided, while it waits for the shop, or
// for a role that only reads, the actions give way to that; once Studio has let the shop in, its owner's
// verified name can still be written down, or corrected, checked the same way (FQ129). How the last send
// ended shows above them, and takes the focus; what was typed stays in its own form until a send is
// recorded, and is shown again when another decision came first. An address added since the shop's file was
// sent is decided the same way, by itself (../adresses/[branch]/page.tsx; FQ146): without a restriction,
// and with its own words.
import { useCallback, type ReactNode } from "react";

import { isLetIn } from "../../../../src/branch-checks.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import {
  ACTIVITIES,
  blankDraft,
  cleanOwner,
  decisionsOn,
  ITEMS_OF,
  OWNER_MAX,
  type Draft,
  type Judged,
  type Missing,
  type Step,
  type VerificationStatus,
} from "../../../../src/verification.ts";
import { ActionRow } from "../../action-row.tsx";
import { DecisionEnding, type Words } from "../../decision-ending.tsx";
import { DecisionReview } from "../../decision-review.tsx";
import { Lines, type Fact } from "../../facts.tsx";
import { PressKey } from "../../press-key.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { useRecordForms } from "../../record-forms.ts";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { branchCheckStep, verificationStep } from "./actions.ts";
import { activityWords } from "./activities.ts";
import { formFor, RECORD, review, type VerificationForm, type VerificationState } from "./verification-form.ts";
import { Doing } from "../../../interrupted.tsx";

/** The verification as the page read it, or an address's own check. */
export interface VerificationFacts {
  /** The verification's id, or the address's. */
  readonly id: string;
  /** An address's own check, with its shop's: buyers meet an address approved once its shop is let in. */
  readonly branch?: { readonly shop: VerificationStatus };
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
  /** The addresses approved by their own check, which the shop's approval opens too, said in one line. */
  readonly opensToo?: string | null;
  /** What the shop still needs to publish a Plan d'offre once approved for it, in one sentence. */
  readonly plansNote: string | null;
  /** The shop is restricted and its online sales' money waits. */
  readonly moneyWaits: boolean;
  /** The owner's name can be written down, over the one there, if any; null when it can't. */
  readonly naming: { readonly current: string | null } | null;
}

type Ended = Exclude<VerificationState, VerificationForm>;
type Forms = ReturnType<typeof useRecordForms<Step, Draft, VerificationForm, Ended>>;

/** Each form's first field, where it isn't the text: an address's approval names no activity. */
const FIRST: Readonly<Record<Judged, Partial<Record<Step, Missing>>>> = {
  shop: { approve: "activities", restrict: "activities", owner_name: "owner" },
  branch: {},
};

/** What takes the focus after a step: the check; the first field a send lacked, or the first of the
 * words taken up again; or how the step ended. */
function focusOn(state: VerificationState): readonly string[] {
  if (state.view === "record") return [];
  if (!("draft" in state)) return ["result-title"];
  const { view, stage, missing, problem, of = "shop" } = state;
  if (stage === "review") return ["check-title"];
  if (problem !== undefined && missing === undefined) return ["result-title"];
  const first = missing?.[0] ?? FIRST[of][view] ?? "reason";
  return [`field-${view}-${first}`];
}

/** The words of a shop's file, and of an address's own check. */
const WORDS_OF = {
  shop: {
    operation: "decideVerification",
    goneTitle: "shops.page.notFoundTitle",
    gone: "shops.page.notFound",
    askedShop: "verification.decide.askedShop",
    changedTitle: "verification.decide.changedTitle",
    changed: "verification.decide.changed",
    changedAsk: "verification.decide.changedAsk",
  },
  branch: {
    operation: "decideBranchCheck",
    goneTitle: "branchCheck.page.notFoundTitle",
    gone: "branchCheck.page.notFound",
    askedShop: "branchCheck.decide.askedShop",
    changedTitle: "branchCheck.decide.changedTitle",
    changed: "branchCheck.decide.changed",
    changedAsk: "branchCheck.decide.changedAsk",
  },
} as const;

const judgedIn = ({ branch }: VerificationFacts): Judged => (branch === undefined ? "shop" : "branch");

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
  const of = judgedIn(record);
  const words = WORDS_OF[of];
  const forms = useRecordForms<Step, Draft, VerificationForm, Ended>({
    step: of === "branch" ? branchCheckStep : verificationStep,
    initial: RECORD,
    version,
    blank: blankDraft,
    review: useCallback(
      (from: VerificationState, view: Step, draft: Draft, step: "review" | "edit") =>
        review(formFor(from, view, id, draft, of), step),
      [id, of],
    ),
    focusOn,
  });
  const { state } = forms;

  if (state.view === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t(words.goneTitle)} role="alert" titleId="result-title">
          <p>{t(words.gone)}</p>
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
          operation={words.operation}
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
  const naming = form?.view === "owner_name";
  const open = waiting && record.canDecide && state.view !== "refused";
  const offer = (view: Step, title: string) => (
    <ActionRow
      key={view}
      group="actions"
      title={title}
      open={forms.open === view}
      onOpen={(now) => {
        forms.toggle(view, now);
      }}
    >
      <VerificationFields record={record} view={view} forms={forms} />
    </ActionRow>
  );
  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">{main}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t(open ? "review.actions" : "review.decision")}</h2>
          {state.view === "recorded" ? (
            <StatusPanel tone="confirmed" title={t(DONE[state.step])} level={3} role="status" titleId="result-title">
              {state.step === "request_information" ? <p>{t(words.askedShop)}</p> : null}
            </StatusPanel>
          ) : null}
          {form === null ? null : (
            <DecisionEnding
              problem={form.problem}
              conflict={
                waiting || (naming && record.naming !== null) ? null : record.decided && !naming ? "decided" : "changed"
              }
              asking={form.view === "request_information"}
              {...(naming ? { words: NAMING } : {})}
              doubt={form.unanswered !== undefined}
              changedTitle={t(words.changedTitle)}
              changed={
                <p>
                  {t(
                    form.view === "request_information"
                      ? words.changedAsk
                      : naming
                        ? "verification.owner.changed"
                        : words.changed,
                  )}
                </p>
              }
              typed={[form.draft.owner, form.draft.reason]}
            />
          )}
          {state.view === "refused" ? (
            <Refused
              operation={words.operation}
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
              {decisionsOn(of, record.branch?.shop).map((view) => offer(view, t(`verification.decide.open.${view}`)))}
            </div>
          ) : (
            <>
              {outcome}
              {record.naming === null
                ? null
                : offer(
                    "owner_name",
                    t(record.naming.current === null ? "verification.owner.open" : "verification.owner.correct"),
                  )}
            </>
          )}
        </section>
        <div className="record-history">{history}</div>
      </div>
    </>
  );
}

/** What a recorded step is called. */
const DONE = {
  request_information: "review.askedTitle",
  approve: "review.doneTitle",
  restrict: "review.doneTitle",
  reject: "review.doneTitle",
  owner_name: "verification.owner.doneTitle",
} as const;

/** The owner's name, when its send got no answer or was refused. */
const NAMING: Words = {
  unknownTitle: "verification.owner.unknownTitle",
  unknown: "verification.owner.unknown",
  refusedTitle: "verification.owner.refusedTitle",
};

function VerificationFields({
  record,
  view,
  forms,
}: {
  readonly record: VerificationFacts;
  readonly view: Step;
  readonly forms: Forms;
}) {
  const of = judgedIn(record);
  const draft = forms.draftOf(view);
  const left = forms.leftOf(view);
  const missing = (field: Missing) => left?.missing?.includes(field) === true;
  const change = (part: Partial<Draft>) => {
    forms.change(view, { ...draft, ...part });
  };
  const shell = (children: ReactNode) => (
    <form action={forms.act} onSubmit={forms.submit(view)} className="stack" noValidate>
      <PressKey />
      <input type="hidden" name="record" value={record.id} />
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
        <input type="hidden" name="owner" value={draft.owner} />
        <input type="hidden" name="reason" value={draft.reason} />
        <DecisionReview
          facts={checkFacts(record, view, draft)}
          {...(view === "approve" && draft.activities.includes("offer_plans") && record.plansNote !== null
            ? { note: record.plansNote }
            : {})}
          confirm={t(view === "owner_name" ? "verification.owner.confirm" : `verification.decide.confirm.${view}`)}
          disabled={forms.pending}
          sending={forms.sending(view)}
          asked={forms.here}
        />
      </>,
    );
  }

  const words = wordsFor(record, view);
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
          choices={ITEMS_OF[of]}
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
  // The API's own word on a name the page let through is another thing than a name missing.
  const owner = (optional: boolean) => (
    <OwnerField
      form={view}
      optional={optional}
      value={draft.owner}
      error={
        missing("owner")
          ? t(left?.problem?.kind === "refused" ? "verification.owner.nameRefused" : "verification.owner.missing")
          : null
      }
      onChange={(text) => {
        change({ owner: text });
      }}
    />
  );
  if (view === "owner_name") {
    return shell(
      <>
        {owner(false)}
        {reason}
        <button type="submit" name="step" value="review" className="primary" disabled={forms.pending}>
          {t("verification.owner.check")}
        </button>
      </>,
    );
  }
  return shell(
    <>
      {view === "reject" || of === "branch" ? null : (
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
      {view === "approve" && of === "shop" ? owner(true) : null}
      {reason}
      <button type="submit" name="step" value="review" className="primary" disabled={forms.pending}>
        {t("review.open")}
      </button>
    </>,
  );
}

/** The owner's name as on the identity document, in the approval's form and in its own. */
function OwnerField({
  form,
  optional,
  value,
  error,
  onChange,
}: {
  readonly form: Step;
  readonly optional: boolean;
  readonly value: string;
  readonly error: string | null;
  readonly onChange: (value: string) => void;
}) {
  const id = `${form}-owner`;
  return (
    <>
      <label htmlFor={`field-${id}`} className="card-lead">
        {t(optional ? "verification.owner.nameOptional" : "verification.owner.name")}
      </label>
      <input
        id={`field-${id}`}
        name="owner"
        type="text"
        className={error === null ? "text-input" : "text-input invalid"}
        maxLength={OWNER_MAX}
        autoComplete="off"
        required={!optional}
        aria-invalid={error !== null}
        aria-describedby={`${id}-help ${id}-error`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${id}-help`} className="secondary">
        {t("verification.owner.help")}
      </p>
      <p id={`${id}-error`} className="field-error" role="alert">
        {error}
      </p>
    </>
  );
}

/** Each form's words: who reads them, and what they're for. */
const WORDS = {
  request_information: {
    label: "review.messageShop",
    help: "verification.decide.messageHelp",
    missing: "review.messageMissing",
  },
  approve: { label: "review.note", help: "verification.owner.approvalNoteHelp", missing: "review.noteMissing" },
  owner_name: { label: "review.note", help: "verification.owner.noteHelp", missing: "review.noteMissing" },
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

/** Whoever reads an address's words is told of the address; what they're for is otherwise the same. */
const BRANCH_HELP: Partial<Record<Step, StringKey>> = {
  request_information: "branchCheck.decide.messageHelp",
  approve: "review.noteHelpShop",
  reject: "branchCheck.decide.reasonHelp",
};

function wordsFor(record: VerificationFacts, view: Step): { label: StringKey; help: StringKey; missing: StringKey } {
  // A file's request names no address: with several, the message says which.
  const asksOneOfSeveral = view === "request_information" && record.several;
  const help =
    record.branch !== undefined
      ? BRANCH_HELP[view]
      : asksOneOfSeveral
        ? "verification.decide.messageHelpSeveral"
        : undefined;
  return { ...WORDS[view], ...(help === undefined ? {} : { help }) };
}

/** What a restriction does to the shop's money. */
const waits = ({ moneyWaits }: { readonly moneyWaits: boolean }): readonly string[] =>
  moneyWaits ? [t("verification.decide.moneyWaits")] : [];

/** What an address's approval or refusal does at once: buyers meet it once its shop is let in, and never
 * if its shop was refused. */
function branchEffect(shop: VerificationStatus, view: Step): readonly string[] {
  if (view === "reject") {
    const again = shop === "rejected" ? [] : [t("branchCheck.decide.rejectedAgain")];
    return [t("branchCheck.decide.rejected"), ...again];
  }
  const opens = isLetIn(shop) ? "opens" : shop === "rejected" ? "opensNothing" : "opensLater";
  return [t(`branchCheck.decide.${opens}`), t("branchCheck.decide.final")];
}

/** What a form does, to which branches, at once, and who reads the words (studio §7.2, §14.1). */
function checkFacts(
  record: VerificationFacts,
  view: Exclude<Step, "request_information">,
  draft: Draft,
): readonly (Fact | null)[] {
  const name = cleanOwner(draft.owner) ?? "";
  const owner = name === "" ? null : { label: t("verification.owner.name"), value: name };
  const words = { label: t(WORDS[view].label), value: <span className="kept-text">{draft.reason.trim()}</span> };
  if (view === "owner_name") {
    // A corrected name ends the account given in the former one: payouts wait for the shop to give it again.
    const former = record.naming?.current === name ? null : (record.naming?.current ?? null);
    return [
      owner,
      former === null ? null : { label: t("verification.owner.replaces"), value: former },
      {
        label: t("verification.decide.effect"),
        value: (
          <Lines
            lines={[t(former === null ? "verification.owner.effect" : "verification.owner.corrects"), ...waits(record)]}
          />
        ),
      },
      words,
    ];
  }
  if (record.branch !== undefined) {
    return [
      {
        label: t("review.decision"),
        value: t(view === "reject" ? "branchCheck.decide.does.reject" : "branchCheck.decide.does.approve"),
      },
      { label: t("verification.decide.scope"), value: record.scope },
      {
        label: t("verification.decide.effect"),
        value: <Lines lines={branchEffect(record.branch.shop, view)} />,
      },
      words,
    ];
  }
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
    owner,
    {
      label: t("verification.decide.effect"),
      value: (
        <Lines
          lines={[
            t(
              view === "reject"
                ? "verification.decide.rejected"
                : record.several
                  ? "verification.decide.publishedMany"
                  : "verification.decide.published",
            ),
            ...(view === "reject" || record.opensToo == null ? [] : [record.opensToo]),
            // Kept, that activity still waits: a restricted shop publishes no plan (the contract's CampaignEligibility).
            ...(view === "restrict" && draft.activities.includes("offer_plans")
              ? [t("verification.decide.noPlans")]
              : []),
            // Studio decides a file that waits for it, and no other: what's left out here can't be added later.
            ...(view === "approve" && draft.activities.length < ACTIVITIES.length
              ? [t("verification.decide.noAdd")]
              : []),
            // Studio decides a file that waits for it, and no other: a restricted shop's never does again.
            ...(view === "restrict" ? [t("verification.decide.noLift")] : []),
          ]}
        />
      ),
    },
    words,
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
  readonly view: Step;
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
