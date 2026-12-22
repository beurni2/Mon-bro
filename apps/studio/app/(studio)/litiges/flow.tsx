"use client";
// S04 / Recherche masquée, Aucun compte trouvé and Motif d'accès (handoff 3's F01 to F03), on the
// page's own steps (./steps.ts, through ./actions.ts):
// - the search: one field for the number's last digits or a reference, sent by the form to Studio's
//   server, never in the address; the field keeps what was typed (autocomplete off, so the browser
//   keeps no history of it), and the answer never holds it (T13). The accounts found, masked, each
//   with its reference to copy, "+226 •• •• •• 27", its open cases and "Indiquer le motif d'accès";
//   none is "Aucun compte trouvé", apart from a failure;
// - the access reason: the account still masked, "Accès au compte non ouvert", the case (one of its
//   open cases, or a new one with what the person said) and the reason, then "Ouvrir le compte pour
//   ce dossier", which opens the account's page. A case opened here is chosen and kept, so a retry
//   opens no second one; the words typed stay on every failure.
// The fields are the page's own state, kept when a send is refused (`sendWith`).
import { useActionState, useEffect, useRef, useState, type RefObject } from "react";

import { cleanReason } from "../../../src/command.ts";
import { t } from "../../../src/strings.ts";
import { caseLine, casesOf, NEW_CASE_KINDS, statementOf, type NewCaseKind } from "../../../src/support.ts";
import { Icon } from "../../icons.tsx";
import { sendWith } from "../catalogue/produits/[id]/flow.tsx";
import { CircleCard } from "../circle-card.tsx";
import { PageHead } from "../head.tsx";
import { ReasonField } from "../reason-field.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import { supportStep } from "./actions.ts";
import { CopyButton } from "./copy-button.tsx";
import { MaskedPhone, WithReferences } from "./masked.tsx";
import type { Found, OpenProblem, ReasonState, SearchProblem, SearchState, SupportState } from "./steps.ts";

type Act = (form: FormData) => void;

const START: SupportState = { view: "search" };

export function SupportFlow({ badge }: { readonly badge: string | null }) {
  const [state, act, pending] = useActionState(supportStep, START);
  const [query, setQuery] = useState("");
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
        <PageHead section={t("support.section")} badge={badge} title={t("refused.title")} titleRef={titleRef} />
        <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference} />
      </>
    );
  }
  if (state.view === "reason") {
    return (
      <ReasonView
        state={state}
        badge={badge}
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
      badge={badge}
      act={act}
      pending={pending}
      titleRef={titleRef}
      query={query}
      setQuery={setQuery}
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
  badge,
  act,
  pending,
  titleRef,
  query,
  setQuery,
  onChoose,
}: {
  readonly state: SearchState;
  readonly badge: string | null;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  readonly query: string;
  readonly setQuery: (value: string) => void;
  readonly onChoose: () => void;
}) {
  const invalid =
    state.invalid === undefined
      ? null
      : t(state.invalid === "empty" ? "support.search.empty" : "support.search.format");
  return (
    <>
      <PageHead section={t("support.section")} badge={badge} title={t("support.search.title")} titleRef={titleRef}>
        <p className="secondary">{t("support.search.sub")}</p>
      </PageHead>
      <div role="search" aria-label={t("support.search.title")}>
        <form action={act} onSubmit={sendWith(act)} className="search-row" noValidate>
          <input type="hidden" name="intent" value="search" />
          <label htmlFor="field-query" className="card-lead">
            {t("support.search.label")}
          </label>
          <div className="catalog-filters">
            <div className="search-field">
              <Icon name="search" />
              <input
                id="field-query"
                name="query"
                type="search"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
                value={query}
                aria-invalid={invalid !== null}
                aria-describedby="query-help query-error"
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            </div>
            <button type="submit" className="primary search-button" disabled={pending}>
              {pending ? t("support.search.searching") : t("support.search.submit")}
            </button>
          </div>
          <p id="query-help" className="secondary">
            {t("support.search.help")}
          </p>
          <p id="query-error" className="field-error" role="alert">
            {invalid}
          </p>
        </form>
      </div>
      {state.problem === undefined ? null : <SearchProblemPanel problem={state.problem} />}
      {state.found === undefined ? null : (
        <Results found={state.found} act={act} pending={pending} onChoose={onChoose} />
      )}
    </>
  );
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
  const at = <p className="secondary">{t("support.search.searchedAt", { time: found.at })}</p>;
  if (found.items.length === 0) {
    return (
      <div className="stack">
        <CircleCard id="results-title" icon="search" tone="neutral" title={t("support.search.noneTitle")}>
          <p role="status">{t("support.search.none")}</p>
          {at}
        </CircleCard>
        <button
          type="button"
          className="secondary-button wide-button"
          onClick={() => {
            const field = document.getElementById("field-query");
            if (field instanceof HTMLInputElement) {
              field.focus();
              field.select();
            }
          }}
        >
          {t("support.search.edit")}
        </button>
      </div>
    );
  }
  return (
    <section className="stack" aria-labelledby="results-title">
      <div className="spread">
        <h2 id="results-title" tabIndex={-1}>
          {t("support.search.resultsTitle")}
        </h2>
        <p role="status" className="secondary">
          {found.items.length === 1
            ? t("support.search.countOne")
            : t("support.search.countMany", { count: found.items.length })}
        </p>
      </div>
      <form
        action={act}
        onSubmit={(event) => {
          onChoose();
          sendWith(act)(event);
        }}
      >
        <input type="hidden" name="intent" value="choose" />
        <table className="datatable accounts" role="table">
          <caption className="visually-hidden">{t("support.search.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("support.search.colAccount")}
              </th>
              <th scope="col" role="columnheader">
                {t("support.search.colPhone")}
              </th>
              <th scope="col" role="columnheader">
                {t("support.search.colCases")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {found.items.map((item) => (
              <tr key={item.account} role="row">
                <th scope="row" role="rowheader">
                  <span className="cell-stack">
                    <span className="strong reference">{item.reference}</span>
                    <CopyButton reference={item.reference} />
                  </span>
                </th>
                <td role="cell" data-label={t("support.search.colPhone")}>
                  <MaskedPhone suffix={item.suffix} />
                </td>
                <td role="cell" data-label={t("support.search.colCases")}>
                  <span className="cell-stack">
                    {item.cases.length === 0 ? (
                      <span className="secondary">{t("support.search.noCase")}</span>
                    ) : (
                      item.cases.map((c) => (
                        <span key={c.id} className="secondary">
                          <WithReferences text={caseLine(c)} />
                        </span>
                      ))
                    )}
                    <button
                      type="submit"
                      name="account"
                      value={item.account}
                      className="secondary-button"
                      disabled={pending}
                      aria-label={t("support.search.chooseFor", { reference: item.reference })}
                    >
                      {t("support.search.choose")}
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </form>
      {found.more ? <p className="strong">{t("support.search.more")}</p> : null}
      <p className="notice inline-icon">
        <Icon name="info" />
        <span>{t("support.search.masked")}</span>
      </p>
      {at}
    </section>
  );
}

function SearchProblemPanel({ problem }: { readonly problem: SearchProblem }) {
  // A limit reached is no failure of the service: the wait, and nothing to report.
  if (problem.kind === "throttled") {
    return (
      <>
        <CircleCard id="problem-title" icon="info" tone="neutral" role="alert" title={t("support.search.failedTitle")}>
          <p>{t("support.search.throttled", { time: problem.wait })}</p>
        </CircleCard>
        <p className="secondary">{t("support.search.masked")}</p>
      </>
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
  badge,
  act,
  pending,
  titleRef,
  fields,
  set,
}: {
  readonly state: ReasonState;
  readonly badge: string | null;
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
  // The operator's own account: nothing of it and no form to send again, only the way back (part 8's
  // F07, F08; OpenProblemPanel).
  const own = state.problem?.kind === "ownAccount";
  return (
    <>
      <PageHead section={t("support.section")} badge={badge} title={t("support.reason.title")} titleRef={titleRef}>
        <p className="secondary">
          <WithReferences text={t("support.reason.sub", { reference: match.reference })} />
        </p>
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
        <div className="recordgrid">
          <div className="stack">
            <section className="card stack" aria-labelledby="account-title">
              <h2 id="account-title" className="card-lead">
                <WithReferences text={t("support.reason.accountTitle", { reference: match.reference })} />
              </h2>
              <dl className="rows">
                <div className="row">
                  <dt>{t("support.reason.reference")}</dt>
                  <dd>
                    <span className="reference">{match.reference}</span> <CopyButton reference={match.reference} />
                  </dd>
                </div>
                <div className="row">
                  <dt>{t("support.reason.phone")}</dt>
                  <dd>
                    <MaskedPhone suffix={match.suffix} />
                  </dd>
                </div>
              </dl>
            </section>
            <CircleCard id="locked-title" icon="lock" tone="neutral" title={t("support.reason.lockedTitle")}>
              <p>{t("support.reason.locked")}</p>
            </CircleCard>
          </div>
          <form action={act} onSubmit={sendWith(act)} className="card stack" noValidate aria-labelledby="form-title">
            <h2 id="form-title" className="visually-hidden">
              {t("support.reason.formTitle")}
            </h2>
            <div className="fieldbox">
              <label htmlFor="field-case" className="card-lead">
                {t("support.reason.case")}
              </label>
              <select
                id="field-case"
                name="case"
                className={caseInvalid ? "select-input invalid" : "select-input"}
                value={choice}
                aria-invalid={caseInvalid}
                aria-describedby="case-help case-error"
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
              <p id="case-help" className="secondary">
                {t("support.reason.caseHelp")}
              </p>
              <p id="case-error" className="field-error" role="alert">
                {caseInvalid ? t("support.reason.caseMissing") : null}
              </p>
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
                placeholder={t("support.reason.placeholder")}
                value={fields.reason}
                required
                invalid={reasonInvalid}
                onChange={set.setReason}
                onBlur={() => undefined}
              />
            </div>
            <div className="actions-row">
              <button type="submit" name="intent" value="open" className="primary" disabled={pending}>
                {pending ? t("support.reason.opening") : t("support.reason.submit")}
              </button>
              <button type="submit" name="intent" value="back" className="link-button" disabled={pending}>
                {t("support.reason.cancel")}
              </button>
            </div>
          </form>
        </div>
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
      <button type="submit" name="intent" value="back" className="link-button">
        {t("support.account.back")}
      </button>
    </form>
  );
  const panel = (title: string, ...lines: (string | null)[]) => (
    <StatusPanel tone="critical" title={title} role="alert" titleId="problem-title">
      {lines.map((line) => (line === null ? null : <p key={line}>{line}</p>))}
    </StatusPanel>
  );
  switch (problem.kind) {
    case "openUnknown":
      return panel(t("support.reason.openUnknownTitle"), t("support.reason.openUnknown"));
    case "createUnknown":
      return panel(t("support.reason.createUnknownTitle"), t("support.reason.createUnknown"));
    case "doubtChanged":
      return (
        <StatusPanel
          tone="critical"
          title={t("support.reason.createUnknownTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>{t("support.reason.doubtChanged")}</p>
          {back}
        </StatusPanel>
      );
    case "resolved":
      return panel(t("support.reason.resolvedTitle"), t("support.reason.resolved"));
    case "notThisAccount":
      return panel(t("support.reason.failedTitle"), t("support.reason.notThisAccount"));
    case "ownAccount":
      // A rule, not a failure: nothing opens on the operator's own account, neither a case nor an
      // access, so no earlier send is left in doubt (steps.ts), and nothing more to send here (the
      // form goes).
      return (
        <>
          <CircleCard
            id="problem-title"
            icon="lock"
            tone="neutral"
            role="alert"
            title={t("support.reason.failedTitle")}
          >
            <p>{t(problem.at === "case" ? "support.reason.ownAccountCase" : "support.reason.ownAccount")}</p>
          </CircleCard>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          <form action={act} onSubmit={sendWith(act)} className="stack">
            <button type="submit" name="intent" value="back" className="link-button centred-link">
              {t("support.account.back")}
            </button>
          </form>
        </>
      );
    case "resolvedOrEnded":
      return panel(t("support.reason.failedTitle"), t("support.reason.resolvedOrEnded"));
    case "gone":
      return (
        <StatusPanel tone="critical" title={t("support.reason.goneTitle")} role="alert" titleId="problem-title">
          <p>{t("support.reason.gone")}</p>
          {back}
        </StatusPanel>
      );
    case "refused":
      // Nothing changed only when no case was opened here and no send is in doubt.
      return panel(
        t("support.reason.failedTitle"),
        t(doubt || openDoubt || created ? "common.notTaken" : "common.unchangedRefused"),
        doubt ? t("support.reason.maybeOpened") : null,
        openDoubt ? t("support.reason.maybeAccess") : null,
        t("common.reference", { reference: problem.reference }),
      );
  }
}
