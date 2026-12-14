"use client";
// S02 / Suggestion and its steps (cat §6.3; spec §19; ux §19, §27; FQ55, FQ80; T9, T13), built from
// handoff 3's F28 and F30 to F33 and handoff 2's F34, their components and words for a buyer:
// - the suggestion (F30's components): the product as it stands after the buyer's latest answer, its
//   category by name, its brand, its attributes and what else the buyer wrote (FQ80), and the
//   original when the buyer corrected it; never the buyer, whom the contract doesn't name (T13);
//   Studio's requests and the buyer's answers; the other waiting submissions of its duplicate group
//   (Studio's alone); "Poursuivre la revue" while it waits for Studio, for an administrator; once
//   decided, the entry it resolved to or the reason the buyer reads, when and by whom;
// - its three decisions through decideCatalogSuggestion (slice 4d): "Résoudre vers une entrée
//   publiée" (F32's layout) names a published family or variant found in Studio's catalog, with a
//   note the buyer never reads; "Demander des informations" (F28) with the message the buyer reads
//   and Studio's own note; "Refuser avec un motif" (F34) with the reason the buyer reads;
// - "Décision catalogue enregistrée" (F31, with its "Suggestion acheteur" card) exactly as the API
//   answered it, "Une décision existe déjà" (F33) with the text typed kept, and the refused state
//   (F47).
// Each form posts to one server action (./actions.ts) with the suggestion's version as this page
// read it, and shows what comes back; focus moves to the title when the step changes, to what went
// wrong when a step fails and stays, and to the first field a decision lacks. The flow is 4b's for a
// shop's proposal (../../[id]/flow.tsx), kept apart so neither flow's words reach the other.
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import type { SuggestionBody } from "../../../../../src/api.ts";
import {
  suggestionBody,
  suggestionDecidable,
  type SuggestionDraft,
  type SuggestionMissing,
} from "../../../../../src/catalog.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { isDecided, statusWord, suggestedLine, type QueueFilters } from "../../../../../src/submissions.ts";
import { useHydrated } from "../../../../use-hydrated.ts";
import { AccessCard } from "../../../access.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { ExchangesCard } from "../../exchanges.tsx";
import { GroupCard } from "../../group.tsx";
import { suggestionStep } from "./actions.ts";
import type { Choice, FormState, Problem, SuggestionState } from "./steps.ts";

type Act = (form: FormData) => void;
type Status = SuggestionBody["status"];

interface Shared {
  readonly suggestion: SuggestionBody;
  /** The category's name; its id when the catalog's list couldn't be read; "Non précisée" for none. */
  readonly category: string;
  readonly categoriesAvailable: boolean;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** The instant dates are written against ("aujourd’hui" has no year). */
  readonly today: string;
  /** The queue, with the filters the suggestion was opened from. */
  readonly back: string;
  /** Those filters, which a duplicate's link carries on. */
  readonly filters: QueueFilters;
  readonly canDecide: boolean;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const START: SuggestionState = { view: "suggestion" };

/** What the page shows for a state: a form whose suggestion, read again, no longer waits for Studio
 * (a conflict, or a key the API says a decision was made under) shows the conflict (F33) in its
 * place. */
function screenOf(state: SuggestionState, suggestion: SuggestionBody): SuggestionState["view"] | "conflict" {
  if (state.view === "suggestion" || state.view === "recorded" || state.view === "refused") return state.view;
  return suggestionDecidable(suggestion.status) ? state.view : "conflict";
}

export function SuggestionFlow({
  suggestion,
  category,
  categoriesAvailable,
  badge,
  roles,
  now,
  back,
  filters,
  canDecide,
}: {
  readonly suggestion: SuggestionBody;
  readonly category: string;
  readonly categoriesAvailable: boolean;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** When the API answered (its Date header), or null. */
  readonly now: string | null;
  readonly back: string;
  readonly filters: QueueFilters;
  readonly canDecide: boolean;
}) {
  const [state, act, pending] = useActionState(suggestionStep, START);
  const title = useRef<HTMLHeadingElement>(null);
  const screen = screenOf(state, suggestion);
  // The screen the page opened at isn't a move: focus stays where the browser put it.
  const shown = useRef<string>(screen);
  useEffect(() => {
    const moved = shown.current !== screen;
    shown.current = screen;
    // The button pressed was disabled while the step ran, so focus would be lost: a send that lacked
    // something leaves it to the form (useDraft focuses the field); a step that failed and stayed
    // shows what went wrong (an entry refused, at its field), a new step its title (T51). A search
    // keeps the focus on its results.
    const form = screen !== "conflict" && "command" in state ? state : undefined;
    if (form?.missing !== undefined && form.missing.length > 0) return;
    const problem = form?.problem;
    if (problem !== undefined) {
      document.getElementById(problem.kind === "entry" ? "entry-error" : "problem-title")?.focus();
    } else if (moved) title.current?.focus();
    else if (form?.search !== undefined) document.getElementById("results-title")?.focus();
  }, [state, screen]);

  const today = now ?? suggestion.decided_at ?? suggestion.created_at;
  const shared: Shared = {
    suggestion,
    category,
    categoriesAvailable,
    badge,
    roles,
    today,
    back,
    filters,
    canDecide,
    act,
    pending,
    titleRef: title,
  };
  switch (state.view) {
    case "suggestion":
      return <SuggestionView {...shared} />;
    case "recorded":
      return <RecordedView {...shared} record={state.record} at={state.at} />;
    case "refused":
      return (
        <>
          <PageHead section={t("catalog.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation="decideCatalogSuggestion" scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="back" className="secondary-button">
                {t("catalog.suggestion.form.back")}
              </button>
            </form>
          </Refused>
        </>
      );
    default:
      if (screen === "conflict") {
        return <ConflictView {...shared} draft={state.draft} uncertain={state.unanswered !== undefined} />;
      }
      if (state.view === "resolve") return <ResolveView key={state.command.key} {...shared} state={state} />;
      if (state.view === "request_information") return <AskView key={state.command.key} {...shared} state={state} />;
      return <RejectView key={state.command.key} {...shared} state={state} />;
  }
}

/** "Description de l’acheteur": the product as it stands now, its category, brand, attributes and
 * what else the buyer wrote (FQ80), then the original when the buyer corrected it. */
function DescribedCard({
  shared,
  title = t("catalog.suggestion.describedTitle"),
  children,
}: {
  readonly shared: Shared;
  readonly title?: string;
  readonly children?: ReactNode;
}) {
  const { suggestion } = shared;
  const now = suggestion.current ?? suggestion.suggested;
  return (
    <section className="card" aria-labelledby="product">
      <h2 id="product">{title}</h2>
      <p className="strong">{now.product_name}</p>
      <dl className="rows">
        <div className="row">
          <dt>{t("catalog.suggestion.category")}</dt>
          <dd>{shared.category}</dd>
        </div>
        {now.brand === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.suggestion.brand")}</dt>
            <dd>{now.brand}</dd>
          </div>
        )}
        {(now.attributes ?? []).map((attribute) => (
          <div key={attribute.key} className="row">
            <dt>{attribute.label}</dt>
            <dd>{attribute.display}</dd>
          </div>
        ))}
        <div className="row">
          <dt>{t("catalog.proposal.state")}</dt>
          <dd>{statusWord(suggestion.status)}</dd>
        </div>
        <div className="row">
          <dt>{t("catalog.suggestion.received")}</dt>
          <dd>{formatDateTime(suggestion.created_at, { now: shared.today })}</dd>
        </div>
      </dl>
      {now.details === undefined ? null : (
        <div className="said">
          <h3>{t("catalog.suggestion.details")}</h3>
          <p className="kept-text">{now.details}</p>
        </div>
      )}
      {suggestion.current === undefined ? null : (
        <div className="said">
          <h3>{t("catalog.suggestion.asSentTitle")}</h3>
          <p>{suggestedLine(suggestion.suggested)}</p>
        </div>
      )}
      {children}
    </section>
  );
}

function BuyerExchanges({ shared }: { readonly shared: Shared }) {
  return (
    <ExchangesCard
      exchanges={shared.suggestion.exchanges}
      today={shared.today}
      title={t("catalog.suggestion.exchangesTitle")}
      answer={(date) => t("catalog.suggestion.answer", { date })}
      internalNote={t("catalog.suggestion.internalNote")}
      correctedLine={suggestedLine}
    />
  );
}

const entryHref = (id: string) => `/catalogue/produits/${encodeURIComponent(id)}`;

/** The decision as the API recorded it: the entry it resolved to, when, by whom, and the reason the
 * buyer reads. F33 titles it "Décision enregistrée en premier", with its result as a row. */
function DecisionCard({
  record,
  today,
  id,
  title,
}: {
  readonly record: SuggestionBody;
  readonly today: string;
  readonly id: string;
  /** In place of the status as the card's title, which then lists it as the result. */
  readonly title?: string;
}) {
  const resolved = record.status === "resolved";
  return (
    <CircleCard
      id={id}
      icon={resolved ? "check" : "warning"}
      tone={resolved ? "confirmed" : "neutral"}
      title={title ?? statusWord(record.status)}
    >
      <dl className="rows">
        {title === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.conflict.result")}</dt>
            <dd>{statusWord(record.status)}</dd>
          </div>
        )}
        {record.entry === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.suggestion.entry")}</dt>
            <dd>
              <Link className="link-button" href={entryHref(record.entry.id)} prefetch={false}>
                {record.entry.title}
              </Link>
            </dd>
          </div>
        )}
        {record.decided_at === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.decidedAt")}</dt>
            <dd>{formatDateTime(record.decided_at, { now: today })}</dd>
          </div>
        )}
        {record.decided_by?.display_name === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.decidedBy")}</dt>
            <dd>{record.decided_by.display_name}</dd>
          </div>
        )}
      </dl>
      {resolved ? <p>{t("catalog.suggestion.resolvedNote")}</p> : null}
      {record.status !== "rejected" || record.reason === undefined ? null : (
        <div className="said">
          <h3>{t("catalog.suggestion.reason")}</h3>
          <p className="kept-text">{record.reason}</p>
        </div>
      )}
    </CircleCard>
  );
}

/** F30's "Poursuivre la revue" for a buyer's suggestion: the three decisions, while it waits for
 * Studio; once decided, that no other decision is possible. */
function ReviewCard(shared: Shared) {
  const { suggestion } = shared;
  return (
    <section className="card" aria-labelledby="decide">
      <h2 id="decide">{t("catalog.proposal.decideTitle")}</h2>
      {!suggestionDecidable(suggestion.status) ? (
        <p>{t("catalog.suggestion.noDecision")}</p>
      ) : (
        <form action={shared.act} className="decision">
          <input type="hidden" name="intent" value="open" />
          <input type="hidden" name="suggestion" value={suggestion.id} />
          <input type="hidden" name="version" value={suggestion.version} />
          <button type="submit" name="form" value="resolve" className="primary" disabled={shared.pending}>
            {t("catalog.suggestion.resolve")}
          </button>
          <button
            type="submit"
            name="form"
            value="request_information"
            className="secondary-button"
            disabled={shared.pending}
          >
            {t("catalog.suggestion.ask")}
          </button>
          <button type="submit" name="form" value="reject" className="text-button centred" disabled={shared.pending}>
            {t("catalog.suggestion.reject")}
          </button>
          <p className="secondary">{t("catalog.proposal.decideNote")}</p>
          <p className="secondary">{t("catalog.suggestion.decideNote")}</p>
        </form>
      )}
    </section>
  );
}

function SuggestionView(shared: Shared) {
  const { suggestion } = shared;
  const decided = isDecided(suggestion.status);
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.suggestion.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">
          {`${t("catalog.suggestion.lead", { id: suggestion.id })}\u00A0· ${statusWord(suggestion.status)}`}
        </p>
      </PageHead>
      {shared.categoriesAvailable ? null : <p className="notice">{t("catalog.proposal.categoriesUnavailable")}</p>}
      <div className="recordgrid">
        <div className="stack">
          <DescribedCard shared={shared} />
          <p className="notice">{t("catalog.suggestion.anonymous")}</p>
          <BuyerExchanges shared={shared} />
        </div>
        <div className="stack">
          {decided ? <DecisionCard record={suggestion} today={shared.today} id="decision" /> : null}
          {suggestion.status === "needs_information" ? (
            <CircleCard id="waiting" icon="clock" tone="neutral" title={statusWord(suggestion.status)}>
              <p>{t("catalog.suggestion.waitingBuyer")}</p>
            </CircleCard>
          ) : null}
          <GroupCard group={suggestion.duplicates} filters={shared.filters} />
          {shared.canDecide && (suggestionDecidable(suggestion.status) || decided) ? <ReviewCard {...shared} /> : null}
        </div>
      </div>
      <div className="actions-row">
        <Link className="link-button" href={shared.back} prefetch={false}>
          {t("catalog.suggestion.back")}
        </Link>
      </div>
    </>
  );
}

/** What a decision's step didn't get through, with the request's reference when there is one. A
 * decision that got no answer may have been recorded, and its retry with nothing changed gets the
 * first receipt (T54); while one is in doubt (`unanswered`), the panel says so whatever came after
 * (a search, a refusal, a conflict), and never that nothing was recorded. An entry refused is said
 * at its field instead. */
function ProblemPanel({
  problem,
  unanswered,
}: {
  readonly problem: Problem | undefined;
  readonly unanswered: boolean;
}) {
  const kind = problem?.kind;
  if (kind === undefined || kind === "entry") {
    // Nothing else to say, or said at the entry's field: the panel only keeps the doubt.
    if (!unanswered) return null;
    return (
      <StatusPanel
        tone="critical"
        role="alert"
        titleId="problem-title"
        level={3}
        title={t("catalog.problem.unknownTitle")}
      >
        <p>{t(kind === "entry" ? "catalog.problem.earlier" : "catalog.problem.unknown")}</p>
      </StatusPanel>
    );
  }
  const title =
    kind === "unreachable"
      ? "catalog.problem.unknownTitle"
      : unanswered && kind === "refused"
        ? "catalog.problem.doubtTitle"
        : "catalog.problem.decideTitle";
  return (
    <StatusPanel tone="critical" role="alert" titleId="problem-title" level={3} title={t(title)}>
      {kind === "unreachable" ? <p>{t("catalog.problem.unknown")}</p> : null}
      {kind === "gone" ? <p>{t("catalog.suggestion.problem.gone")}</p> : null}
      {kind === "noVersion" ? <p>{t("catalog.suggestion.noVersion")}</p> : null}
      {kind === "changed" ? <p>{t("catalog.suggestion.problem.changed")}</p> : null}
      {problem?.kind === "refused" ? (
        <>
          <p>{t(unanswered ? "catalog.problem.refused" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {kind !== "unreachable" && kind !== "gone" ? (
        <p>{t(unanswered ? "catalog.problem.earlier" : "catalog.problem.nothing")}</p>
      ) : null}
      {kind === "unreachable" || kind === "refused" ? <p className="secondary">{t("common.help")}</p> : null}
    </StatusPanel>
  );
}

/** A decision form's draft, kept as it's edited, and what it lacks: from the server after a send,
 * or, once the operator has left a text, from the page (F49's marked field). An entry counts only
 * while its choice is on the page: a new search can leave it out. */
function useDraft(state: FormState, visible?: ReadonlySet<string>) {
  const [typed, setDraft] = useState<SuggestionDraft>(state.draft);
  const draft = visible === undefined || visible.has(typed.entry) ? typed : { ...typed, entry: "" };
  const [touched, setTouched] = useState(false);
  const checked = suggestionBody(draft);
  const lacking: readonly SuggestionMissing[] = "missing" in checked ? checked.missing : [];
  const sentLacking = state.missing ?? [];
  // The send stays disabled while something lacks, so once a text was left every field that lacks
  // says so, not only that one.
  const lacks = (field: SuggestionMissing) => lacking.includes(field) && (sentLacking.includes(field) || touched);
  // A text the API refused though the page let it through: said at its field until it's changed.
  const refusedText = (field: SuggestionMissing) =>
    (field === "message" || field === "reason") &&
    sentLacking.includes(field) &&
    !lacking.includes(field) &&
    draft[field] === state.draft[field];
  const shows = (field: SuggestionMissing) => lacks(field) || refusedText(field);
  useEffect(() => {
    // After a send that lacked something, focus its first field; an entry with no choice on the page
    // yet, its search.
    const firstField = state.missing?.[0];
    if (firstField === undefined) return;
    const target =
      document.getElementById(`field-${firstField}`) ?? (firstField === "entry" ? document.getElementById("q") : null);
    target?.focus();
  }, [state]);
  return {
    draft,
    setDraft,
    lacking,
    shows,
    /** The words under a field: the API's refusal of its text, else what it lacks. */
    missingText: (field: SuggestionMissing, lackingText: string) =>
      refusedText(field) ? t("catalog.form.textRefused") : lackingText,
    leave: () => {
      setTouched(true);
    },
  };
}

/** The head of a decision's step: its title, then the suggestion's reference. */
function StepHead({ shared, title }: { readonly shared: Shared; readonly title: string }) {
  return (
    <PageHead section={t("catalog.section")} badge={shared.badge} title={title} titleRef={shared.titleRef}>
      <p className="secondary">{t("catalog.suggestion.lead", { id: shared.suggestion.id })}</p>
    </PageHead>
  );
}

/** The send and back buttons of a decision's form, with the suggestion's version as this page read
 * it (`If-Match`): read again after a conflict, the page sends the new one. */
function FormButtons({
  shared,
  label,
  blocked,
}: {
  readonly shared: Shared;
  readonly label: string;
  /** True once the page runs and the draft lacks something: the send waits for it. */
  readonly blocked: boolean;
}) {
  return (
    <>
      <input type="hidden" name="suggestion" value={shared.suggestion.id} />
      <input type="hidden" name="version" value={shared.suggestion.version} />
      <button type="submit" name="intent" value="decide" className="primary" disabled={shared.pending || blocked}>
        {shared.pending ? t("catalog.form.saving") : label}
      </button>
      <button
        type="submit"
        name="intent"
        value="back"
        formNoValidate
        className="text-button centred"
        disabled={shared.pending}
      >
        {t("catalog.suggestion.form.back")}
      </button>
    </>
  );
}

/** A row of a decision's card: the state the suggestion takes once the decision is confirmed. */
function AfterRow({ status, label }: { readonly status: Status; readonly label: string }) {
  return (
    <dl className="rows">
      <div className="row">
        <dt>{label}</dt>
        <dd>{statusWord(status)}</dd>
      </div>
    </dl>
  );
}

/** One group of published entries, as radio buttons: each with its title, its kind and line, and its
 * stable id with the version published (F32's "Identifiant stable", "Version publiée"). */
function ChoiceGroup({
  legend,
  choices,
  chosen,
  invalid,
  onChoose,
}: {
  readonly legend: string;
  readonly choices: readonly Choice[];
  readonly chosen: string;
  readonly invalid: boolean;
  readonly onChoose: (id: string) => void;
}) {
  return (
    <fieldset className="choices" aria-describedby="entry-error">
      <legend className="card-lead" id="results-title" tabIndex={-1}>
        {legend}
      </legend>
      {choices.map((choice, index) => (
        <label key={choice.id} className="choice">
          <input
            type="radio"
            id={index === 0 ? "field-entry" : undefined}
            name="entry"
            value={choice.id}
            aria-invalid={invalid}
            checked={chosen === choice.id}
            onChange={() => {
              onChoose(choice.id);
            }}
          />
          <span>
            <span className="strong">{choice.label}</span>
            {choice.line === "" ? null : <span className="secondary block">{choice.line}</span>}
            <span className="secondary block code">
              {choice.version === undefined
                ? t("catalog.suggestion.resolveForm.code", { id: choice.id })
                : t("catalog.suggestion.resolveForm.codeVersion", { id: choice.id, number: choice.version })}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** "Résoudre la suggestion" (F32's layout): the published family or variant found in Studio's
 * catalog, a note for the record, and what the buyer then does: nothing reaches any shop. */
function ResolveView({ state, ...shared }: Shared & { readonly state: FormState }) {
  // An entry the API refused for this decision is offered no more.
  const refused = new Set(state.refused ?? []);
  const results = state.search?.results ?? [];
  const found = results.filter((c) => !refused.has(c.id));
  const unanswered = state.unanswered !== undefined;
  const form = useDraft(state, new Set(found.map((c) => c.id)));
  const hydrated = useHydrated();
  const { draft, setDraft, shows, leave, missingText } = form;
  // The API refused the entry chosen: said at the field until another is chosen.
  const entryError =
    state.problem?.kind === "entry" && draft.entry === ""
      ? unanswered
        ? t("catalog.suggestion.resolveForm.entryRefused")
        : `${t("catalog.suggestion.resolveForm.entryRefused")} ${t("catalog.problem.nothing")}`
      : shows("entry")
        ? t("catalog.suggestion.resolveForm.entryMissing")
        : null;
  return (
    <>
      <StepHead shared={shared} title={t("catalog.suggestion.resolveForm.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <DescribedCard shared={shared} />
          <BuyerExchanges shared={shared} />
          <section className="card" aria-labelledby="choose">
            <h2 id="choose">{t("catalog.suggestion.resolveForm.chooseTitle")}</h2>
            <p className="secondary">{t("catalog.suggestion.resolveForm.chooseHelp")}</p>
            <div className="search-row">
              <label htmlFor="q" className="card-lead">
                {t("catalog.suggestion.resolveForm.searchLabel")}
              </label>
              <input
                id="q"
                name="q"
                type="search"
                className="search-input"
                maxLength={100}
                defaultValue={state.search?.q ?? ""}
                placeholder={t("catalog.suggestion.resolveForm.searchPlaceholder")}
                aria-describedby="q-help"
              />
              <p id="q-help" className="secondary">
                {t("catalog.suggestion.resolveForm.searchHelp")}
              </p>
              <button type="submit" name="intent" value="search" className="secondary-button" disabled={shared.pending}>
                {t("catalog.suggestion.resolveForm.searchButton")}
              </button>
            </div>
            {state.search === undefined ? null : state.search.results === null ? (
              <p id="results-title" className="notice" tabIndex={-1}>
                {t("catalog.suggestion.resolveForm.searchUnavailable")}
              </p>
            ) : state.search.results.length === 0 ? (
              <p id="results-title" className="secondary" tabIndex={-1}>
                {t("catalog.suggestion.resolveForm.noResult", { q: state.search.q })}
              </p>
            ) : found.length === 0 ? (
              <p id="results-title" className="secondary" tabIndex={-1}>
                {t("catalog.suggestion.resolveForm.allRefused", { q: state.search.q })}
              </p>
            ) : (
              <ChoiceGroup
                legend={t("catalog.suggestion.resolveForm.results", { q: state.search.q })}
                choices={found}
                chosen={draft.entry}
                invalid={entryError !== null}
                onChoose={(entry) => {
                  setDraft({ ...draft, entry });
                }}
              />
            )}
            <p id="entry-error" className="field-error" role="alert" tabIndex={-1}>
              {entryError}
            </p>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.suggestion.resolveForm.panelTitle")}</h2>
            <div className="decision">
              <ReasonField
                label={t("catalog.form.noteLabel")}
                help={t("catalog.suggestion.form.noteHelp")}
                missing={missingText("reason", t("catalog.form.noteMissing"))}
                placeholder={t("catalog.form.placeholder")}
                value={draft.reason}
                required
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              <p>{t("catalog.suggestion.resolveForm.buyer")}</p>
              <AfterRow status="resolved" label={t("catalog.suggestion.form.after")} />
              <ProblemPanel problem={state.problem} unanswered={unanswered} />
              <FormButtons
                shared={shared}
                label={t("catalog.suggestion.resolveForm.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogSuggestion" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Demander une précision" (F28) for a buyer: the message the buyer reads and answers, and Studio's
 * own note, which the buyer never reads. The suggestion then waits for the buyer's answer. */
function AskView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const form = useDraft(state);
  const { draft, setDraft, shows, leave, missingText } = form;
  const hydrated = useHydrated();
  return (
    <>
      <StepHead shared={shared} title={t("catalog.suggestion.askForm.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <DescribedCard shared={shared} title={t("catalog.suggestion.askForm.suggestionTitle")}>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.suggestion.askForm.source")}</dt>
                <dd>{t("catalog.suggestion.askForm.sourceBuyer")}</dd>
              </div>
            </dl>
            <AfterRow status="needs_information" label={t("catalog.suggestion.askForm.after")} />
          </DescribedCard>
          <BuyerExchanges shared={shared} />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.suggestion.askForm.panelTitle")}</h2>
            <div className="decision">
              <ReasonField
                name="message"
                label={t("catalog.suggestion.askForm.messageLabel")}
                help={t("catalog.suggestion.askForm.messageHelp")}
                missing={missingText("message", t("catalog.suggestion.askForm.messageMissing"))}
                placeholder={t("catalog.suggestion.askForm.placeholder")}
                value={draft.message}
                required
                invalid={shows("message")}
                onChange={(message) => {
                  setDraft({ ...draft, message });
                }}
                onBlur={leave}
              />
              <ReasonField
                label={t("catalog.form.noteLabel")}
                help={t("catalog.suggestion.askForm.noteHelp")}
                missing={missingText("reason", t("catalog.ask.noteMissing"))}
                placeholder={t("catalog.form.placeholder")}
                value={draft.reason}
                required={false}
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              <p className="secondary">{t("catalog.suggestion.askForm.kept")}</p>
              <ProblemPanel problem={state.problem} unanswered={state.unanswered !== undefined} />
              <FormButtons
                shared={shared}
                label={t("catalog.suggestion.askForm.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogSuggestion" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Refuser la suggestion" (handoff 2's F34 for a buyer): the reason the buyer will read, which says
 * what's missing or how to find the product. */
function RejectView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const form = useDraft(state);
  const { draft, setDraft, shows, leave, missingText } = form;
  const hydrated = useHydrated();
  const { suggestion } = shared;
  const now = suggestion.current ?? suggestion.suggested;
  return (
    <>
      <StepHead shared={shared} title={t("catalog.suggestion.rejectForm.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <section className="card" aria-labelledby="product">
            <h2 id="product">{now.product_name}</h2>
            <p className="secondary">{suggestedLine(now)}</p>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.suggestion.rejectForm.current")}</dt>
                <dd>{statusWord(suggestion.status)}</dd>
              </div>
            </dl>
          </section>
          <BuyerExchanges shared={shared} />
          <CircleCard id="visible" icon="info" tone="neutral" title={t("catalog.suggestion.rejectForm.visibleTitle")}>
            <p>{t("catalog.suggestion.rejectForm.visible")}</p>
          </CircleCard>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.suggestion.rejectForm.panelTitle")}</h2>
            <div className="decision">
              <ReasonField
                label={t("catalog.suggestion.rejectForm.label")}
                help={t("catalog.suggestion.rejectForm.help")}
                missing={missingText("reason", t("catalog.suggestion.rejectForm.missing"))}
                placeholder={t("catalog.form.placeholder")}
                value={draft.reason}
                required
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              <AfterRow status="rejected" label={t("catalog.suggestion.form.after")} />
              <ProblemPanel problem={state.problem} unanswered={state.unanswered !== undefined} />
              <FormButtons
                shared={shared}
                label={t("catalog.suggestion.rejectForm.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogSuggestion" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

const RECORDED: Readonly<Record<Status, StringKey>> = {
  resolved: "catalog.suggestion.recorded.resolved",
  needs_information: "catalog.suggestion.recorded.asked",
  rejected: "catalog.suggestion.recorded.rejected",
  // Not an answer a decision gives; said as the status should an API ever give it.
  submitted: "catalog.status.submitted",
};

const BUYER: Readonly<Record<Status, StringKey | null>> = {
  resolved: "catalog.suggestion.recorded.buyerResolved",
  needs_information: "catalog.suggestion.recorded.buyerAsked",
  rejected: "catalog.suggestion.recorded.buyerRejected",
  submitted: null,
};

/** F31's "Décision catalogue enregistrée" for a buyer's suggestion: what decideCatalogSuggestion
 * answered, never assumed: the entry it resolved to, the request sent with its message, or the
 * rejection; F31's "Suggestion acheteur" card saying what the buyer does next (nothing reaches any
 * shop); then who recorded it and when, with the note or the reason. */
function RecordedView({ record, at, ...shared }: Shared & { readonly record: SuggestionBody; readonly at: string }) {
  const asked = record.status === "needs_information";
  const request = asked ? record.exchanges.findLast((exchange) => exchange.kind === "request") : undefined;
  const by = asked ? request?.by?.display_name : record.decided_by?.display_name;
  const buyer = BUYER[record.status];
  const { entry } = record;
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.recorded.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{t("catalog.suggestion.lead", { id: record.id })}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="recorded" icon="check" tone="confirmed" title={t(RECORDED[record.status])}>
            {entry === undefined ? null : (
              <p>
                {t("catalog.suggestion.recorded.entryLine", {
                  title: entry.title,
                  kind: t(
                    entry.kind === "family"
                      ? "catalog.suggestion.recorded.kindFamily"
                      : "catalog.suggestion.recorded.kindVariant",
                  ),
                  id: entry.id,
                })}
              </p>
            )}
          </CircleCard>
          {buyer === null ? null : (
            <section className="card" aria-labelledby="buyer">
              <h2 id="buyer">{t("catalog.suggestion.recorded.buyerTitle", { id: record.id })}</h2>
              <p>{t(buyer)}</p>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card confirmed" aria-labelledby="action">
            <h2 id="action">{t("catalog.recorded.actionTitle")}</h2>
            {by === undefined ? (
              at === "" ? null : (
                <p className="secondary">{at}</p>
              )
            ) : (
              <p className="secondary">{at === "" ? by : t("catalog.recorded.actionBy", { name: by, date: at })}</p>
            )}
            {request === undefined ? null : (
              <>
                <h3>{t("catalog.suggestion.askForm.panelTitle")}</h3>
                <p className="kept-text">{request.message}</p>
                {request.reason === undefined ? null : (
                  <>
                    <h3>{t("catalog.suggestion.internalNote")}</h3>
                    <p className="kept-text">{request.reason}</p>
                  </>
                )}
              </>
            )}
            {record.status !== "rejected" || record.reason === undefined ? null : (
              <>
                <h3>{t("catalog.suggestion.reason")}</h3>
                <p className="kept-text">{record.reason}</p>
              </>
            )}
          </section>
          {entry === undefined ? null : (
            <Link className="secondary-button" href={entryHref(entry.id)} prefetch={false}>
              {t("catalog.suggestion.recorded.openEntry")}
            </Link>
          )}
          <Link className="link-button centred-link" href={shared.back} prefetch={false}>
            {t("catalog.recorded.back")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** A decision the suggestion no longer takes (VERSION_CONFLICT or STATE_CONFLICT, the suggestion read
 * again behind it): F33's "Une décision existe déjà", with "Décision enregistrée en premier", when a
 * decision was recorded; "Suggestion modifiée" when Studio asked the buyer a question meanwhile. After
 * an earlier attempt that went unanswered, what is now recorded may be this operator's own, so the
 * card says so instead of claiming it was someone else's. The text typed is kept on the page ("Votre
 * note conservée"), never sent again. */
function ConflictView({
  draft,
  uncertain,
  ...shared
}: Shared & { readonly draft: SuggestionDraft; readonly uncertain: boolean }) {
  const { suggestion } = shared;
  // Waiting for the buyer's answer: changed, not decided.
  const open = !isDecided(suggestion.status);
  const cardTitle = open
    ? t("catalog.suggestion.conflict.changedCard")
    : uncertain
      ? t("catalog.conflict.recordedCard")
      : t("catalog.conflict.cardTitle");
  const typed = [draft.message, draft.reason].filter((text) => text.trim() !== "");
  const typedNote = uncertain
    ? "catalog.conflict.typedMaybeSent"
    : open
      ? "catalog.conflict.typedKept"
      : "catalog.conflict.typedNotDecision";
  return (
    <>
      <StepHead
        shared={shared}
        title={open ? t("catalog.suggestion.conflict.changedTitle") : t("catalog.conflict.title")}
      />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="conflict" icon="clock" tone="warn" title={cardTitle}>
            <p>
              {uncertain
                ? t("catalog.suggestion.conflict.body")
                : `${t("catalog.suggestion.conflict.body")} ${t("catalog.conflict.notSaved")}`}
            </p>
            {uncertain ? (
              <p>
                {t(
                  suggestion.status === "needs_information"
                    ? "catalog.conflict.maybeYoursAsked"
                    : "catalog.conflict.maybeYours",
                )}
              </p>
            ) : null}
            <p className="secondary">
              {t("catalog.suggestion.conflict.now", { status: statusWord(suggestion.status) })}
            </p>
          </CircleCard>
          {open ? (
            <BuyerExchanges shared={shared} />
          ) : (
            <DecisionCard
              record={suggestion}
              today={shared.today}
              id="decision"
              title={t("catalog.conflict.firstTitle")}
            />
          )}
        </div>
        <div className="stack">
          {typed.length === 0 ? null : (
            <section className="card" aria-labelledby="typed">
              <h2 id="typed">{t("catalog.conflict.typedTitle")}</h2>
              {typed.map((text, index) => (
                <p key={String(index)} className="kept-text">
                  {text}
                </p>
              ))}
              <p className="secondary">{t(typedNote)}</p>
            </section>
          )}
          <form action={shared.act} className="decision">
            <button type="submit" name="intent" value="back" className="primary" disabled={shared.pending}>
              {t("catalog.suggestion.conflict.reload")}
            </button>
            <Link className="link-button centred-link" href={shared.back} prefetch={false}>
              {t("catalog.conflict.back")}
            </Link>
          </form>
        </div>
      </div>
    </>
  );
}
