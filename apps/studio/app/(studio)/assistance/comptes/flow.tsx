"use client";
// S04 / Recherche masquée, Aucun compte trouvé and Motif d'accès (studio §8.3), on the page's own steps
// (./steps.ts, through ./actions.ts):
// - the search: one field for the number's last digits or a reference, sent by the form to Studio's
//   server once they're typed (../../use-live-search.ts), never in the address; the field keeps what was
//   typed (autocomplete off, so the browser keeps no history of it), and the answer never holds it (T13).
//   The accounts found, masked, a line each: its reference, "+226 •• •• •• 27", its open cases and
//   "Ouvrir"; none is "Aucun compte trouvé", apart from a failure. They go as soon as another number is
//   typed: the accounts shown are always those of the one in the field;
// - the access reason: the account still masked, the case (one of its open cases, or a new one with
//   what the person said) and the reason, then "Ouvrir le compte", which opens the account's page. A
//   case opened here is chosen and kept, so a retry opens no second one; the words typed stay on
//   every failure.
// The fields are the page's own state, kept when a send is refused (`sendWith`).
import { useEffect, useRef, useState, type RefObject } from "react";

import { cleanReason } from "../../../../src/command.ts";
import { COUNTED_PAUSE_MS } from "../../../../src/live-search.ts";
import { t } from "../../../../src/strings.ts";
import { caseLine, casesOf, NEW_CASE_KINDS, queryOf, statementOf, type NewCaseKind } from "../../../../src/support.ts";
import { useStep } from "../../../use-step.ts";
import { sendWith } from "../../send-with.ts";
import { PageHead } from "../../head.tsx";
import { LiveStatus } from "../../live-status.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { SearchPress } from "../../search-press.tsx";
import { StatusPanel } from "../../status.tsx";
import { focusLost, useLiveSearch } from "../../use-live-search.ts";
import { supportStep } from "./actions.ts";
import { MaskedPhone, WithReferences } from "../masked.tsx";
import type { Found, OpenProblem, ReasonState, SearchProblem, SearchState, SupportState } from "./steps.ts";
import { Doing } from "../../../interrupted.tsx";

type Act = (form: FormData) => void;

const START: SupportState = { view: "search" };

export function SupportFlow() {
  const [state, act, pending] = useStep(supportStep, START);
  const [query, setQuery] = useState("");
  // The number the accounts found are of, whatever is typed since.
  const [searched, setSearched] = useState("");
  // The access reason's fields, emptied for each account chosen.
  const [caseChoice, setCaseChoice] = useState<string | null>(null);
  const [kind, setKind] = useState<NewCaseKind>("account_recovery");
  const [statement, setStatement] = useState("");
  const [reason, setReason] = useState("");
  // A case opened here is chosen once it's known, so the next send opens the account with it.
  const createdId = state.view === "reason" ? (state.created?.id ?? null) : null;
  const [seenCreated, setSeenCreated] = useState<string | null>(null);
  if (createdId !== seenCreated) {
    setSeenCreated(createdId);
    if (createdId !== null) setCaseChoice(createdId);
  }
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef<SupportState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    // What the number typed found is said, and whoever types keeps the focus.
    if (before.view === "search" && state.view === "search" && !focusLost()) return;
    // The button pressed was disabled while the step ran, so focus would be lost (T51).
    if (before.view !== state.view) titleRef.current?.focus();
    else if (state.view !== "refused" && state.problem !== undefined) document.getElementById("problem-title")?.focus();
    else if (state.view === "search" && state.invalid !== undefined) document.getElementById("field-query")?.focus();
    else if (state.view === "search" && state.found !== undefined) document.getElementById("results-title")?.focus();
    else if (state.view === "reason" && state.missing !== undefined && state.missing.length > 0) {
      const first = state.missing[0];
      document
        .getElementById(first === "case" ? "field-case" : first === "statement" ? "field-statement" : "field-reason")
        ?.focus();
    }
  }, [state]);

  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} titleRef={titleRef} />
        <Refused
          operation={state.operation}
          scope="action"
          roles={state.roles}
          reference={state.reference}
          earlier={state.uncertain === true}
        />
      </>
    );
  }
  if (state.view === "reason") {
    return (
      <ReasonView
        state={state}
        act={act}
        pending={pending}
        titleRef={titleRef}
        fields={{ caseChoice, kind, statement, reason }}
        set={{ setCaseChoice, setKind, setStatement, setReason }}
      />
    );
  }
  return (
    <SearchView
      state={state}
      act={act}
      pending={pending}
      titleRef={titleRef}
      query={query}
      setQuery={setQuery}
      searched={searched}
      onSearched={setSearched}
      onChoose={() => {
        setCaseChoice(null);
        setKind("account_recovery");
        setStatement("");
        setReason("");
      }}
    />
  );
}

function SearchView({
  state,
  act,
  pending,
  titleRef,
  query,
  setQuery,
  searched,
  onSearched,
  onChoose,
}: {
  readonly state: SearchState;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  readonly query: string;
  readonly setQuery: (value: string) => void;
  readonly searched: string;
  readonly onSearched: (value: string) => void;
  readonly onChoose: () => void;
}) {
  const invalid =
    state.invalid === undefined
      ? null
      : t(state.invalid === "empty" ? "support.search.empty" : "support.search.format");
  const { found, problem } = state;
  const { press, current, onItsWay, offline } = useLiveSearch({
    words: query,
    onWords: setQuery,
    searchable: "by" in queryOf(query),
    pending,
    pause: COUNTED_PAUSE_MS,
    answer: state,
    // Back from an account's form without the accounts found (./steps.ts back): they're searched again.
    searched: found === undefined && problem === undefined && state.invalid === undefined ? "" : searched,
    onSearched,
  });
  return (
    <>
      <PageHead title={t("support.search.title")} titleRef={titleRef}>
        <p>{t("support.search.sub")}</p>
      </PageHead>
      <search aria-label={t("support.search.title")}>
        <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
          <input type="hidden" name="intent" value="search" />
          <div className="filters">
            <label className="filter filter-search">
              <span className="secondary">{t("support.search.label")}</span>
              <input
                id="field-query"
                name="query"
                type="search"
                className={invalid === null ? "text-input" : "text-input invalid"}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
                value={query}
                aria-invalid={invalid !== null}
                aria-describedby="query-error"
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            </label>
            <SearchPress ref={press} className="primary" shown={problem !== undefined} disabled={pending}>
              {t("support.search.submit")}
            </SearchPress>
            <LiveStatus pending={onItsWay} offline={offline}>
              {found === undefined || !current ? null : foundWords(found)}
            </LiveStatus>
          </div>
          <p id="query-error" className="field-error" role="alert">
            {invalid}
          </p>
        </form>
      </search>
      {problem === undefined ? null : <SearchProblemPanel problem={problem} />}
      {/* Never the accounts of another number than the one typed. */}
      {found === undefined || !current ? null : (
        <Results found={found} act={act} pending={pending} onChoose={onChoose} />
      )}
    </>
  );
}

function foundWords({ items }: Found): string {
  if (items.length === 0) return t("support.search.noneTitle");
  return items.length === 1 ? t("support.search.countOne") : t("support.search.countMany", { count: items.length });
}

function Results({
  found,
  act,
  pending,
  onChoose,
}: {
  readonly found: Found;
  readonly act: Act;
  readonly pending: boolean;
  readonly onChoose: () => void;
}) {
  const refreshed = <p className="secondary">{t("common.refreshed", { time: found.at })}</p>;
  if (found.items.length === 0) {
    return (
      <section className="empty" aria-labelledby="results-title">
        <h2 id="results-title" tabIndex={-1}>
          {t("support.search.noneTitle")}
        </h2>
        <p>{t("support.search.none")}</p>
        {refreshed}
      </section>
    );
  }
  return (
    <section className="stack" aria-labelledby="results-title">
      <h2 id="results-title" tabIndex={-1}>
        {foundWords(found)}
      </h2>
      {refreshed}
      <form
        action={act}
        onSubmit={(event) => {
          onChoose();
          sendWith(act)(event);
        }}
      >
        <input type="hidden" name="intent" value="choose" />
        <table className="datatable worklist" aria-labelledby="results-title">
          <thead>
            <tr>
              <th scope="col">{t("support.search.colAccount")}</th>
              <th scope="col">{t("support.search.colPhone")}</th>
              <th scope="col">{t("support.search.colCases")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("support.search.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {found.items.map((item) => (
              <tr key={item.account}>
                <th scope="row">
                  <span className="strong reference">{item.reference}</span>
                </th>
                <td data-label={t("support.search.colPhone")}>
                  <MaskedPhone suffix={item.suffix} />
                </td>
                <td data-label={t("support.search.colCases")}>
                  {item.cases.length === 0
                    ? t("support.search.noCase")
                    : item.cases.map((c) => (
                        <span key={c.id} className="block">
                          <WithReferences text={caseLine(c)} />
                        </span>
                      ))}
                </td>
                <td className="open">
                  <button type="submit" name="account" value={item.account} className="link-button" disabled={pending}>
                    <span>
                      {t("support.search.choose")}
                      <span className="visually-hidden">
                        {" "}
                        {t("support.search.chooseFor", { reference: item.reference })}
                      </span>
                    </span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </form>
      {found.more ? <p>{t("support.search.more")}</p> : null}
    </section>
  );
}

function SearchProblemPanel({ problem }: { readonly problem: SearchProblem }) {
  // A limit reached is no failure of the service: the wait, and nothing to report.
  if (problem.kind === "throttled") {
    return (
      <StatusPanel tone="neutral" title={t("support.search.failedTitle")} role="alert" titleId="problem-title">
        <p>{t("support.search.throttled", { time: problem.wait })}</p>
      </StatusPanel>
    );
  }
  return (
    <StatusPanel tone="critical" title={t("support.search.failedTitle")} role="alert" titleId="problem-title">
      {problem.kind === "refused" ? (
        <>
          <p>{t("common.refusedRequest")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : (
        <p>{t("common.unavailable")}</p>
      )}
      <p className="secondary">{t("common.help")}</p>
    </StatusPanel>
  );
}

interface ReasonFields {
  readonly caseChoice: string | null;
  readonly kind: NewCaseKind;
  readonly statement: string;
  readonly reason: string;
}

interface ReasonSetters {
  readonly setCaseChoice: (value: string) => void;
  readonly setKind: (value: NewCaseKind) => void;
  readonly setStatement: (value: string) => void;
  readonly setReason: (value: string) => void;
}

function ReasonView({
  state,
  act,
  pending,
  titleRef,
  fields,
  set,
}: {
  readonly state: ReasonState;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  readonly fields: ReasonFields;
  readonly set: ReasonSetters;
}) {
  const { match } = state;
  const cases = casesOf(state);
  const known = (id: string | null) => id === "new" || cases.some((c) => c.id === id);
  const choice = fields.caseChoice !== null && known(fields.caseChoice) ? fields.caseChoice : (cases[0]?.id ?? "new");
  const fresh = choice === "new";
  const missing = state.missing ?? [];
  const reasonInvalid = missing.includes("reason") && cleanReason(fields.reason) === null;
  const statementInvalid = fresh && missing.includes("statement") && statementOf(fields.statement) === null;
  const caseInvalid = missing.includes("case") && !known(fields.caseChoice);
  const created = state.created !== undefined && state.created.id === choice ? state.created : null;
  // The operator's own account: nothing of it and no form to send again, only the way back
  // (OpenProblemPanel).
  const own = state.problem?.kind === "ownAccount";
  return (
    <>
      <PageHead
        title={<WithReferences text={t("support.reason.title", { reference: match.reference })} />}
        titleRef={titleRef}
      >
        {own ? null : (
          <p>
            <MaskedPhone suffix={match.suffix} />
          </p>
        )}
      </PageHead>
      {state.problem === undefined ? null : (
        <OpenProblemPanel
          problem={state.problem}
          act={act}
          doubt={state.caseUnanswered !== undefined}
          openDoubt={state.openUnanswered !== undefined}
          created={state.created !== undefined}
        />
      )}
      {own ? null : (
        <form
          action={act}
          onSubmit={sendWith(act)}
          className="edit-form"
          noValidate
          aria-label={t("support.reason.title", { reference: match.reference })}
        >
          <div className="fieldbox">
            {/* No open case leaves no choice: it's said, not asked. */}
            {cases.length === 0 ? (
              <p>
                <input type="hidden" name="case" value="new" />
                {t("support.reason.caseNone")}
              </p>
            ) : (
              <>
                <label htmlFor="field-case" className="card-lead">
                  {t("support.reason.case")}
                </label>
                <select
                  id="field-case"
                  name="case"
                  className={caseInvalid ? "select-input invalid" : "select-input"}
                  value={choice}
                  aria-invalid={caseInvalid}
                  aria-describedby="case-error"
                  onChange={(event) => {
                    set.setCaseChoice(event.target.value);
                  }}
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {caseLine(c)}
                    </option>
                  ))}
                  <option value="new">{t("support.reason.caseNew")}</option>
                </select>
                <p id="case-error" className="field-error" role="alert">
                  {caseInvalid ? t("support.reason.caseMissing") : null}
                </p>
              </>
            )}
            {created === null ? null : (
              <p role="status" className="strong">
                {t("support.reason.created", { reference: created.reference })}
              </p>
            )}
          </div>
          {fresh ? (
            <>
              <div className="fieldbox">
                <label htmlFor="field-kind" className="card-lead">
                  {t("support.reason.kind")}
                </label>
                <select
                  id="field-kind"
                  name="kind"
                  className="select-input"
                  value={fields.kind}
                  onChange={(event) => {
                    const picked = NEW_CASE_KINDS.find((k) => k === event.target.value);
                    if (picked !== undefined) set.setKind(picked);
                  }}
                >
                  {NEW_CASE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`support.caseKind.${k}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="fieldbox">
                <label htmlFor="field-statement" className="card-lead">
                  {t("support.reason.statement")}
                </label>
                <textarea
                  id="field-statement"
                  name="statement"
                  rows={3}
                  maxLength={1000}
                  className={statementInvalid ? "reason-field invalid" : "reason-field"}
                  value={fields.statement}
                  aria-invalid={statementInvalid}
                  aria-describedby="statement-help statement-error"
                  onChange={(event) => {
                    set.setStatement(event.target.value);
                  }}
                />
                <p id="statement-help" className="secondary">
                  {t("support.reason.statementHelp")}
                </p>
                <p id="statement-error" className="field-error" role="alert">
                  {statementInvalid ? t("support.reason.statementMissing") : null}
                </p>
              </div>
            </>
          ) : null}
          <div className="fieldbox">
            <ReasonField
              label={t("support.reason.label")}
              help={t("support.reason.help")}
              missing={t("support.reason.missing")}
              value={fields.reason}
              required
              invalid={reasonInvalid}
              onChange={set.setReason}
            />
          </div>
          <p>{t("support.reason.limits")}</p>
          <div className="actions-row">
            <button type="submit" name="intent" value="open" className="primary" disabled={pending}>
              <Doing pending={pending} busy={t("support.reason.opening")}>
                {t("support.reason.submit")}
              </Doing>
            </button>
            <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

/** A refusal says nothing changed only when nothing did: not after a case was opened here (`created`),
 * nor while a case's opening (`doubt`) or the access's (`openDoubt`) got no answer. */
function OpenProblemPanel({
  problem,
  act,
  doubt,
  openDoubt,
  created,
}: {
  readonly problem: OpenProblem;
  readonly act: Act;
  readonly doubt: boolean;
  readonly openDoubt: boolean;
  readonly created: boolean;
}) {
  // Back to the results, to search again: a step of the page, so its state starts over there.
  const back = (
    <form action={act} onSubmit={sendWith(act)}>
      <button type="submit" name="intent" value="back" className="secondary-button">
        {t("support.reason.back")}
      </button>
    </form>
  );
  const panel = (tone: "neutral" | "critical", title: string, ...lines: (string | null)[]) => (
    <StatusPanel tone={tone} title={title} role="alert" titleId="problem-title">
      {lines.map((line) => (line === null ? null : <p key={line}>{line}</p>))}
    </StatusPanel>
  );
  // With an access perhaps open already, only this send is said not to have gone.
  const failed = t(openDoubt ? "review.notTakenTitle" : "support.reason.failedTitle");
  const maybeOpen = openDoubt ? t("support.reason.maybeAccess") : null;
  switch (problem.kind) {
    case "openUnknown":
      return panel("neutral", t("support.reason.openUnknownTitle"), t("support.reason.openUnknown"));
    case "createUnknown":
      return panel("neutral", t("support.reason.createUnknownTitle"), t("support.reason.createUnknown"));
    case "doubtChanged":
      return (
        <StatusPanel tone="neutral" title={t("support.reason.createUnknownTitle")} role="alert" titleId="problem-title">
          <p>{t("support.reason.doubtChanged")}</p>
          {back}
        </StatusPanel>
      );
    case "resolved":
      return panel("neutral", t("support.reason.resolvedTitle"), t("support.reason.resolved"), maybeOpen);
    case "notThisAccount":
      return panel("neutral", failed, t("support.reason.notThisAccount"), maybeOpen);
    case "ownAccount":
      // A rule, not a failure: nothing opens on the operator's own account, neither a case nor an
      // access, so no earlier send is left in doubt (steps.ts), and nothing more to send here (the
      // form goes).
      return (
        <>
          <StatusPanel tone="neutral" title={t("support.reason.failedTitle")} role="alert" titleId="problem-title">
            <p>{t(problem.at === "case" ? "support.reason.ownAccountCase" : "support.reason.ownAccount")}</p>
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          </StatusPanel>
          {back}
        </>
      );
    case "resolvedOrEnded":
      return panel("neutral", failed, t("support.reason.resolvedOrEnded"), maybeOpen);
    case "gone":
      return (
        <StatusPanel tone="neutral" title={t("support.reason.goneTitle")} role="alert" titleId="problem-title">
          <p>{t("support.reason.gone")}</p>
          {maybeOpen === null ? null : <p>{maybeOpen}</p>}
          {back}
        </StatusPanel>
      );
    case "refused":
      // Nothing changed only when no case was opened here and no send is in doubt.
      return panel(
        "critical",
        failed,
        openDoubt ? null : t(doubt || created ? "common.notTaken" : "common.unchangedRefused"),
        doubt ? t("support.reason.maybeOpened") : null,
        maybeOpen,
        t("common.reference", { reference: problem.reference }),
      );
  }
}
