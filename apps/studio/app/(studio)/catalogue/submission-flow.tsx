"use client";
// Studio's decision on a shop's proposal or a buyer's suggestion, beside what the page read of it
// (studio §6.2, §12 FS-02; cat §6.1 to §6.3; FQ33, FQ54, FQ55, FQ79; T6, T7, T9, T54): the actions it
// takes now, one open at a time (../record-forms.ts): look for a published product and choose it;
// prepare one in the catalog's editor, then come back with it; ask its sender for information; or
// refuse it. A product chosen and a refusal are checked before they're sent
// (../decision-review.tsx), with what the shop's consent will do at its branch; a question is sent
// from its form. Once it's decided, or while it waits for its sender, the actions give way to that.
// How the last send ended shows above them, and takes the focus; what was typed stays until a send is
// recorded, and is shown again when another decision came first.
import Link from "next/link";
import { useCallback, useState, type ReactNode } from "react";

import { t } from "../../../src/strings.ts";
import { blankDraft, OUTCOMES, type Draft, type Missing, type Outcome } from "../../../src/submission-decision.ts";
import type { Source } from "../../../src/submissions.ts";
import { ActionRow } from "../action-row.tsx";
import { DecisionEnding } from "../decision-ending.tsx";
import { DecisionReview } from "../decision-review.tsx";
import type { Fact } from "../facts.tsx";
import { PressKey } from "../press-key.tsx";
import { ReasonField } from "../reason-field.tsx";
import { useRecordForms } from "../record-forms.ts";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import { EntryChoices, type Listed } from "./entry-choices.tsx";
import { newProductHref } from "./produits/links.ts";
import { submissionStep } from "./submission-actions.ts";
import { formFor, review, type Choice, type SubmissionForm, type SubmissionState } from "./submission-form.ts";
import type { Prepared } from "./submission-steps.ts";
import { Doing } from "../../interrupted.tsx";

/** The submission as the page read it. */
export interface SubmissionRecord {
  readonly source: Source;
  readonly id: string;
  /** None when the API didn't give it: no decision then (`If-Match`). */
  readonly version: number | undefined;
  /** It waits for Studio's decision. */
  readonly waiting: boolean;
  /** Studio decided it. */
  readonly decided: boolean;
  /** The product, as its sender names it. */
  readonly product: string;
  /** The shop's branch, and whether it asked for the product's registration there. */
  readonly shop: string | null;
  readonly consented: boolean;
  /** The published variants close to it. */
  readonly near: readonly Choice[];
  /** The variant the catalog's editor prepared for it, once the operator comes back with it. */
  readonly prepared: Prepared | null;
}

type Conflict = "decided" | "changed";

const OPERATIONS = { shop: "decideCatalogSubmission", buyer: "decideCatalogSuggestion" } as const;

/** What takes the focus after a step: the check; the first field a send lacked, or the first of the
 * words taken up again (with no product to choose from, the search); the search's results; or how
 * the step ended. */
function focusOn(state: SubmissionState): readonly string[] {
  if (state.view === "record") return [];
  if (!("draft" in state)) return ["result-title"];
  const { view, stage, missing, problem } = state;
  if (stage === "review") return ["check-title"];
  if (problem !== undefined && problem.kind !== "entry" && missing === undefined) return ["result-title"];
  const first =
    missing?.[0] ?? (problem?.kind === "entry" || (stage === "edit" && view !== "reject") ? "entry" : "reason");
  if (stage === undefined && missing === undefined && problem === undefined) return [`results-${view}`];
  return [`field-${view}-${first}`, `search-${view}`];
}

export function SubmissionFlow({
  record,
  initial,
  head,
  goneHead,
  main,
  outcome,
  notice,
}: {
  readonly record: SubmissionRecord;
  /** The step the page opens at: the approval with the variant the editor prepared; else the record. */
  readonly initial: SubmissionState;
  readonly head: ReactNode;
  /** The head once the submission is gone, or closed to the operator: nothing of it stays on the page
   * (T6, T7). */
  readonly goneHead: ReactNode;
  readonly main: ReactNode;
  /** The decision recorded, or why none can be taken now; nothing while it waits for Studio. */
  readonly outcome: ReactNode;
  /** What the page says before its actions. */
  readonly notice: ReactNode;
}) {
  const { source, id, version, near } = record;
  // The variant the editor prepared comes with the page's first read only (./prepared-once.tsx): it
  // stays when the submission is read again.
  const [prepared] = useState(record.prepared);
  const ready = prepared?.kind === "ready" ? prepared.choice : null;
  const listedFor = (view: Outcome, form: SubmissionForm | undefined): Listed => {
    const refused = new Set(form?.refused ?? []);
    const first = view === "match" ? near : view === "approve" && ready !== null ? [ready] : [];
    const offered = first.filter((choice) => !refused.has(choice.id));
    const known = new Set(offered.map((choice) => choice.id));
    const found = (form?.search?.results ?? []).filter((choice) => !known.has(choice.id) && !refused.has(choice.id));
    return { offered, found };
  };
  const forms = useRecordForms<Outcome, Draft, SubmissionForm, Exclude<SubmissionState, SubmissionForm>>({
    step: submissionStep,
    initial,
    version: version ?? 0,
    blank: blankDraft,
    review: useCallback(
      (from: SubmissionState, view: Outcome, draft: Draft, step: "review" | "edit") =>
        review(formFor(from, view, { source, id }, draft), step),
      [source, id],
    ),
    carried: (before, now) => ({
      ...now,
      ...(now.search === undefined && before?.search !== undefined ? { search: before.search } : {}),
      ...(before?.refused === undefined ? {} : { refused: [...before.refused, ...(now.refused ?? [])] }),
    }),
    // A product no longer listed isn't chosen any more; and the shop's description changed under the
    // box that says it's the same (FQ79).
    corrected: (view, typed, form) => {
      const entry = form.view === view && !isListed(listedFor(view, form), typed.entry) ? "" : typed.entry;
      const asDescribed = typed.asDescribed && form.problem?.kind !== "changed";
      return entry === typed.entry && asDescribed === typed.asDescribed ? typed : { ...typed, entry, asDescribed };
    },
    focusOn,
  });
  const { state } = forms;

  if (state.view === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel
          tone="neutral"
          title={t(source === "shop" ? "catalog.proposal.notFoundTitle" : "catalog.suggestion.notFoundTitle")}
          role="alert"
          titleId="result-title"
        >
          <p>{t(source === "shop" ? "catalog.proposal.notFound" : "catalog.suggestion.notFound")}</p>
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
          operation={OPERATIONS[source]}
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
  const open = record.waiting && version !== undefined && state.view !== "refused";
  const conflict: Conflict | null = form === null || record.waiting ? null : record.decided ? "decided" : "changed";
  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">{main}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t(open ? "review.actions" : "review.decision")}</h2>
          {notice}
          {state.view === "recorded" ? <Recorded source={source} asked={state.status === "needs_information"} /> : null}
          {form === null ? null : <Ending source={source} form={form} conflict={conflict} />}
          {state.view === "refused" ? (
            <Refused
              operation={OPERATIONS[source]}
              scope="action"
              roles={state.roles}
              reference={state.reference}
              titleId="result-title"
              earlier={state.unanswered !== undefined}
            >
              {/* The way back is above the page's title. */}
              <></>
            </Refused>
          ) : null}
          {open ? (
            <div>
              {OUTCOMES[source].map((view) => (
                <ActionRow
                  key={view}
                  group="actions"
                  title={
                    view === "approve" && listedFor(view, forms.leftOf(view)).offered.length > 0
                      ? doesWords(source, view)
                      : openWords(source, view)
                  }
                  open={forms.open === view}
                  onOpen={(now) => {
                    forms.toggle(view, now);
                  }}
                >
                  <DecisionForm
                    record={{ ...record, version, prepared }}
                    view={view}
                    listed={listedFor(view, forms.leftOf(view))}
                    forms={forms}
                  />
                </ActionRow>
              ))}
            </div>
          ) : state.view === "refused" ? null : (
            outcome
          )}
        </section>
      </div>
    </>
  );
}

const isListed = ({ offered, found }: Listed, entry: string) =>
  [...offered, ...found].some((choice) => choice.id === entry);

function openWords(source: Source, view: Outcome): string {
  if (view === "reject")
    return t(source === "shop" ? "catalog.decide.open.rejectShop" : "catalog.decide.open.rejectBuyer");
  return t(`catalog.decide.open.${view}`);
}

function doesWords(source: Source, view: Exclude<Outcome, "request_information">): string {
  if (view === "reject")
    return t(source === "shop" ? "catalog.decide.does.rejectShop" : "catalog.decide.does.rejectBuyer");
  return t(`catalog.decide.does.${view}`);
}

function Recorded({ source, asked }: { readonly source: Source; readonly asked: boolean }) {
  return (
    <StatusPanel
      tone="confirmed"
      title={t(asked ? "review.askedTitle" : "review.doneTitle")}
      level={3}
      role="status"
      titleId="result-title"
    >
      {asked ? <p>{t(source === "shop" ? "catalog.decide.askedShop" : "catalog.decide.askedBuyer")}</p> : null}
    </StatusPanel>
  );
}

/** How the last send ended; a product the API wouldn't take is said at its field instead. */
function Ending({
  source,
  form,
  conflict,
}: {
  readonly source: Source;
  readonly form: SubmissionForm;
  readonly conflict: Conflict | null;
}) {
  const { problem, draft } = form;
  return (
    <DecisionEnding
      problem={problem?.kind === "entry" ? undefined : problem}
      conflict={conflict}
      asking={form.view === "request_information"}
      doubt={form.unanswered !== undefined}
      changedTitle={t(source === "shop" ? "catalog.decide.changedShopTitle" : "catalog.decide.changedBuyerTitle")}
      changed={
        <>
          <p>{t(form.view === "request_information" ? "catalog.decide.changedAsk" : "catalog.decide.changed")}</p>
          {problem?.kind === "changed" && problem.unticked ? <p>{t("catalog.decide.unticked")}</p> : null}
        </>
      }
      typed={[draft.message, draft.reason]}
    />
  );
}

type Forms = ReturnType<
  typeof useRecordForms<Outcome, Draft, SubmissionForm, Exclude<SubmissionState, SubmissionForm>>
>;

function DecisionForm({
  record,
  view,
  listed,
  forms,
}: {
  readonly record: SubmissionRecord & { readonly version: number };
  readonly view: Outcome;
  readonly listed: Listed;
  readonly forms: Forms;
}) {
  const { source, id, version, prepared } = record;
  const draft = forms.draftOf(view);
  const left = forms.leftOf(view);
  const change = (part: Partial<Draft>) => {
    forms.change(view, { ...draft, ...part });
  };
  const missing = (field: Missing) => left?.missing?.includes(field) === true;
  // The API's own word on a text the page let through is another thing than a text missing.
  const lacks = (words: string) => (left?.problem?.kind === "refused" ? t("review.textRefused") : words);
  const chosen = [...listed.offered, ...listed.found].find((choice) => choice.id === draft.entry);
  const hidden = (
    <>
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="submission" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="form" value={view} />
    </>
  );
  const shell = (children: ReactNode) => (
    <form action={forms.act} onSubmit={forms.submit(view)} className="stack" noValidate>
      <PressKey />
      {hidden}
      {children}
    </form>
  );
  if (view === "request_information") {
    return shell(
      <>
        <ReasonField
          form={view}
          name="message"
          label={t(source === "shop" ? "review.messageShop" : "catalog.decide.messageBuyer")}
          help={t(source === "shop" ? "catalog.decide.messageHelpShop" : "catalog.decide.messageHelpBuyer")}
          missing={lacks(t("review.messageMissing"))}
          value={draft.message}
          required
          invalid={missing("message")}
          onChange={(message) => {
            change({ message });
          }}
        />
        <ReasonField
          form={view}
          label={t("catalog.decide.noteOptional")}
          help={t(source === "shop" ? "review.noteHelpShop" : "catalog.decide.noteHelpBuyer")}
          missing={lacks(t("review.noteTooLong"))}
          value={draft.reason}
          required={false}
          invalid={missing("reason")}
          onChange={(reason) => {
            change({ reason });
          }}
        />
        <button type="submit" name="step" value="confirm" className="primary" disabled={forms.pending}>
          <Doing pending={forms.sending(view)} busy={t("review.sending")}>
            {t("review.send")}
          </Doing>
        </button>
      </>,
    );
  }

  const toReader = t(source === "shop" ? "review.reasonShop" : "catalog.decide.reasonBuyer");
  const reason = <span className="kept-text">{draft.reason.trim()}</span>;
  if (forms.checking(view) && (view === "reject" || chosen !== undefined)) {
    const facts: readonly (Fact | null)[] =
      chosen === undefined
        ? [
            { label: t("review.decision"), value: doesWords(source, view) },
            { label: t("catalog.decide.sent"), value: record.product },
            { label: toReader, value: reason },
          ]
        : [
            { label: t("review.decision"), value: doesWords(source, view) },
            { label: t("catalog.decide.sent"), value: record.product },
            {
              label: t("catalog.decide.chosen"),
              value: (
                <>
                  <span className="strong block">{chosen.label}</span>
                  {chosen.line === "" ? null : <span className="secondary block">{chosen.line}</span>}
                </>
              ),
            },
            source === "buyer"
              ? null
              : {
                  label: t("catalog.decide.sameAs"),
                  value: t(draft.asDescribed ? "catalog.decide.yes" : "catalog.decide.no"),
                },
            record.shop === null
              ? null
              : {
                  label: t("catalog.decide.registration"),
                  value: !record.consented
                    ? t("catalog.decide.noConsent")
                    : draft.asDescribed
                      ? t("catalog.decide.willRegister", { shop: record.shop })
                      : t("catalog.decide.notDescribed"),
                },
            { label: t("review.note"), value: reason },
          ];
    return shell(
      <>
        <input type="hidden" name="entry" value={draft.entry} />
        {draft.asDescribed ? <input type="hidden" name="as_described" value="oui" /> : null}
        <input type="hidden" name="reason" value={draft.reason} />
        <DecisionReview
          facts={facts}
          {...(view === "resolve" ? { note: t("catalog.decide.buyerChecks") } : {})}
          confirm={t(`catalog.decide.confirm.${view}`)}
          disabled={forms.pending}
          sending={forms.sending(view)}
          asked={forms.here}
        />
      </>,
    );
  }

  const check = (
    <button type="submit" name="step" value="review" className="primary" disabled={forms.pending}>
      {t("review.open")}
    </button>
  );
  if (view === "reject") {
    return shell(
      <>
        <ReasonField
          form={view}
          label={toReader}
          help={t(source === "shop" ? "catalog.decide.reasonHelpShop" : "catalog.decide.reasonHelpBuyer")}
          missing={lacks(t("review.reasonMissing"))}
          value={draft.reason}
          required
          invalid={missing("reason")}
          onChange={(text) => {
            change({ reason: text });
          }}
        />
        {check}
      </>,
    );
  }
  const some = listed.offered.length + listed.found.length > 0;
  return shell(
    <>
      {/* The variant prepared for it is the one to choose: the editor and the search come back only
          if the API refuses it. */}
      {view === "approve" && listed.offered.length === 0 ? <Prepare id={id} prepared={prepared} /> : null}
      <EntryChoices
        view={view}
        search={left?.search}
        listed={listed}
        chosen={draft.entry}
        error={
          left?.problem?.kind === "entry" && draft.entry === ""
            ? t("catalog.decide.entryRefused")
            : missing("entry")
              ? t("catalog.decide.entryMissing")
              : null
        }
        pending={forms.pending}
        waits={forms.busy}
        onChoose={(entry) => {
          change({ entry });
        }}
      />
      {some ? (
        <>
          {source === "buyer" ? null : (
            <label className="choice helped">
              <input
                type="checkbox"
                name="as_described"
                value="oui"
                checked={draft.asDescribed}
                onChange={(event) => {
                  change({ asDescribed: event.target.checked });
                }}
              />
              <span>
                <span className="strong block">{t("catalog.decide.described")}</span>
                <span className="secondary block">{t("catalog.decide.describedHelp")}</span>
              </span>
            </label>
          )}
          <ReasonField
            form={view}
            label={t("review.note")}
            help={t(source === "shop" ? "review.noteHelpShop" : "catalog.decide.noteHelpBuyer")}
            missing={lacks(t("review.noteMissing"))}
            value={draft.reason}
            required
            invalid={missing("reason")}
            onChange={(text) => {
              change({ reason: text });
            }}
          />
          {check}
        </>
      ) : null}
    </>,
  );
}

/** The catalog's editor, opened for this proposal, or on the variant it prepared that isn't published
 * yet; or why the variant it prepared can't be chosen. It comes back with the variant
 * (`?approuver=`). */
function Prepare({ id, prepared }: { readonly id: string; readonly prepared: Prepared | null }) {
  const proposal = `proposition=${encodeURIComponent(id)}`;
  if (prepared?.kind === "draft") {
    return (
      <>
        <p role="status">{t("catalog.decide.preparedDraft", { id: prepared.id })}</p>
        <Link
          className="secondary-button"
          href={`/catalogue/produits/${encodeURIComponent(prepared.id)}?${proposal}`}
          prefetch={false}
        >
          {t("catalog.decide.openPrepared")}
        </Link>
      </>
    );
  }
  return (
    <>
      {prepared === null ? (
        <p>{t("catalog.decide.prepare")}</p>
      ) : (
        <p role="status">
          {t(PREPARED[prepared.kind], { id: prepared.kind === "ready" ? prepared.choice.id : prepared.id })}
        </p>
      )}
      <Link className="secondary-button" href={newProductHref({ proposal: id })} prefetch={false}>
        {t("catalog.decide.openEditor")}
      </Link>
      <p>{t("catalog.decide.orSearch")}</p>
    </>
  );
}

const PREPARED = {
  // Published when the page read it, and refused since by the API.
  ready: "catalog.decide.preparedUnusable",
  unusable: "catalog.decide.preparedUnusable",
  elsewhere: "catalog.decide.preparedElsewhere",
  unreadable: "catalog.decide.preparedUnreadable",
} as const;
