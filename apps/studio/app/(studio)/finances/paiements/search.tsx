"use client";
// S09 / Recherche (studio §9.1; ux §19), on the page's own step (./steps.ts, through ./actions.ts): one field
// for one whole reference, sent by the form to Studio's server once it's typed (../../use-live-search.ts), never
// in the address (T13), and kept as typed; then the payments it names, a line each, in the place of the payments
// to check, which come back with another reference typed, or by the way back to them.
// One found isn't opened by itself: the operator sees whose it is first. None is "Aucun paiement trouvé",
// apart from a failure, over which the payments to check stay.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { formatDateTime } from "@monbro/domain/format";

import { COUNTED_PAUSE_MS } from "../../../../src/live-search.ts";
import { paymentHref, paymentWords, referenceOf, refundWords, type FoundPayments } from "../../../../src/payments.ts";
import { t } from "../../../../src/strings.ts";
import { useStep } from "../../../use-step.ts";
import { LiveStatus } from "../../live-status.tsx";
import { Refused } from "../../refused.tsx";
import { SearchPress } from "../../search-press.tsx";
import { sendWith } from "../../send-with.ts";
import { StatusPanel } from "../../status.tsx";
import { focusLost, useLiveSearch } from "../../use-live-search.ts";
import { Simulation } from "../simulation.tsx";
import { Sums } from "./sums.tsx";
import { searchStep } from "./actions.ts";
import type { SearchProblem, SearchState } from "./steps.ts";

type Act = (form: FormData) => void;

const START: SearchState = { view: "start" };

export function PaymentSearch({
  simulated,
  children,
}: {
  /** The page already says that its money is simulated. */
  readonly simulated: boolean;
  /** The payments to check, while nothing is found. */
  readonly children: ReactNode;
}) {
  const [state, act, pending] = useStep(searchStep, START);
  const [reference, setReference] = useState("");
  const { press, current, onItsWay, offline } = useLiveSearch({
    words: reference,
    onWords: setReference,
    searchable: "reference" in referenceOf(reference),
    pending,
    pause: COUNTED_PAUSE_MS,
    answer: state,
  });
  const shown = useRef<SearchState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    // What the words typed found is said, and whoever types keeps the focus; the button pressed to go back
    // is gone (T51).
    if (before === null || !focusLost()) return;
    const target =
      state.view === "found"
        ? "results-title"
        : state.view === "refused"
          ? "refused-title"
          : state.problem !== undefined
            ? "problem-title"
            : "field-reference";
    document.getElementById(target)?.focus();
  }, [state]);

  if (state.view === "refused") {
    return <Refused operation="searchStudioPayments" scope="action" roles={state.roles} reference={state.reference} />;
  }
  const start = state.view === "start" ? state : null;
  const found = state.view === "found" && current ? state : null;
  const invalid =
    start?.invalid === undefined
      ? null
      : t(start.invalid === "empty" ? "payments.search.empty" : "payments.search.format");
  return (
    <>
      <search aria-label={t("payments.title")}>
        <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
          <input type="hidden" name="intent" value="search" />
          <div className="filters">
            <label className="filter filter-search">
              <span className="secondary">{t("payments.search.label")}</span>
              <input
                id="field-reference"
                name="reference"
                type="search"
                className={invalid === null ? "text-input" : "text-input invalid"}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={140}
                value={reference}
                aria-invalid={invalid !== null}
                aria-describedby="reference-help reference-error"
                onChange={(event) => {
                  setReference(event.target.value);
                }}
              />
            </label>
            <SearchPress ref={press} className="primary" shown={start?.problem !== undefined} disabled={pending}>
              {t("payments.search.submit")}
            </SearchPress>
            <LiveStatus pending={onItsWay} offline={offline}>
              {found === null ? null : foundWords(found.found)}
            </LiveStatus>
          </div>
          <p id="reference-error" className="field-error" role="alert">
            {invalid}
          </p>
        </form>
      </search>
      {start?.problem === undefined ? null : <ProblemPanel problem={start.problem} />}
      {found === null ? (
        children
      ) : (
        <Results
          found={found.found}
          at={found.at}
          simulated={!simulated && found.found.items.some((item) => item.simulated)}
          act={act}
          pending={pending}
          onBack={() => {
            setReference("");
          }}
        />
      )}
    </>
  );
}

function foundWords({ items }: FoundPayments): string {
  if (items.length === 0) return t("payments.search.noneTitle");
  return items.length === 1 ? t("payments.search.countOne") : t("payments.search.countMany", { count: items.length });
}

function Results({
  found,
  at,
  simulated,
  act,
  pending,
  onBack,
}: {
  readonly found: FoundPayments;
  readonly at: string;
  readonly simulated: boolean;
  readonly act: Act;
  readonly pending: boolean;
  readonly onBack: () => void;
}) {
  const { items, more, serverTime: now } = found;
  const back = (
    <form
      action={act}
      onSubmit={(event) => {
        onBack();
        sendWith(act)(event);
      }}
    >
      <button type="submit" name="intent" value="back" className="link-button" disabled={pending}>
        {t("payments.search.back")}
      </button>
    </form>
  );
  const refreshed = <p className="secondary">{t("common.refreshed", { time: at })}</p>;
  if (items.length === 0) {
    return (
      <section className="empty" aria-labelledby="results-title">
        <h2 id="results-title" tabIndex={-1}>
          {t("payments.search.noneTitle")}
        </h2>
        <p>{t("payments.search.none")}</p>
        {refreshed}
        {back}
      </section>
    );
  }
  return (
    <section className="stack" aria-labelledby="results-title">
      <h2 id="results-title" tabIndex={-1}>
        {foundWords(found)}
      </h2>
      <Simulation on={simulated} />
      {refreshed}
      <table className="datatable worklist" aria-labelledby="results-title">
        <thead>
          <tr>
            <th scope="col">{t("payments.toCheck.colPayment")}</th>
            <th scope="col">{t("payments.search.colProduct")}</th>
            <th scope="col">{t("payments.toCheck.colAmount")}</th>
            <th scope="col">{t("payments.search.colState")}</th>
            <th scope="col">{t("payments.search.colDate")}</th>
            <th scope="col">
              <span className="visually-hidden">{t("payments.toCheck.colAction")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <th scope="row">
                <span className="strong reference">{item.reference}</span>
                {item.kind === null ? null : (
                  <span className="cell-line secondary">{t(`payments.kind.${item.kind}`)}</span>
                )}
              </th>
              <td data-label={t("payments.search.colProduct")}>
                {item.product}
                {item.place === null ? null : (
                  <span className="cell-line secondary">
                    {item.place.shop} · {item.place.zone}
                  </span>
                )}
              </td>
              <td className="figure" data-label={t("payments.toCheck.colAmount")}>
                <Sums askedXof={item.amountXof} receivedXof={item.receivedXof} withFees />
              </td>
              <td data-label={t("payments.search.colState")}>
                {paymentWords(item.state)}
                {item.refund === null ? null : (
                  <span className="cell-line secondary">
                    {t("payments.search.refund", {
                      state: refundWords({ state: item.refund, awaitingRecovery: false }),
                    })}
                  </span>
                )}
              </td>
              <td className="when" data-label={t("payments.search.colDate")}>
                {formatDateTime(item.at, { now })}
              </td>
              <td className="open">
                <Link className="link-button" href={paymentHref(item.id)} prefetch={false}>
                  <span>
                    {t("payments.toCheck.open")}
                    <span className="visually-hidden">
                      {" "}
                      {t("payments.toCheck.openFor", { reference: item.reference })}
                    </span>
                  </span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {more ? <p>{t("payments.search.more")}</p> : null}
      {back}
    </section>
  );
}

function ProblemPanel({ problem }: { readonly problem: SearchProblem }) {
  // A limit reached is no failure of the service: the wait, and nothing to report.
  if (problem.kind === "throttled") {
    return (
      <StatusPanel tone="neutral" title={t("payments.search.failedTitle")} role="alert" titleId="problem-title">
        <p>{t("payments.search.throttled", { time: problem.wait })}</p>
      </StatusPanel>
    );
  }
  return (
    <StatusPanel tone="critical" title={t("payments.search.failedTitle")} role="alert" titleId="problem-title">
      {problem.kind === "refused" ? (
        <>
          <p>{t("common.notTaken")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : (
        <p>{t("common.noAnswer")}</p>
      )}
      <p className="secondary">{t("common.help")}</p>
    </StatusPanel>
  );
}
