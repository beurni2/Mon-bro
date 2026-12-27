// S12 / Relevé (spec §16, §17, §19; ux §20; studio §9; F13; T1, T6, T7, T9, T38, T40, T44, T56): one day at the partner. The
// day's sums as each side has them, side by side, never changed once compared: a correction counts on the day it's
// approved (T40). Then what that day showed that differs, and nothing of what agrees but how many lines do. The
// partner's file is never here (T56). A statement the API doesn't show reads like a missing one (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DifferencePageBody, type StatementBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  differencesHref,
  pickDifferencePage,
  statementDifferencesQuery,
  type DifferencePage,
} from "../../../../../src/differences.ts";
import { idOf } from "../../../../../src/reading.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import {
  gapWords,
  pickStatement,
  signedWords,
  statementHref,
  statementWords,
  type Side,
  type Statement,
} from "../../../../../src/statements.ts";
import { t } from "../../../../../src/page-strings.ts";
import { dayWords } from "../../../../../src/usage.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { DifferencesTable } from "../../differences/table.tsx";
import { Simulation } from "../../simulation.tsx";

export const metadata: Metadata = { title: t("statements.page.pageTitle") };

type When = (at: string) => string;

export default async function StatementPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock] = await Promise.all([params, searchParams, mockCookie()]);
  const statementId = idOf(id);
  const token = session.access_token;
  const [result, shown, roles] = await Promise.all([
    statementId === null
      ? null
      : call<StatementBody>("getStudioStatement", {
          method: "get",
          path: `/v1/studio/statements/${encodeURIComponent(statementId)}`,
          token,
          mock,
        }),
    statementId === null
      ? null
      : call<DifferencePageBody>("listStudioDifferences", {
          method: "get",
          path: `/v1/studio/differences?${statementDifferencesQuery(statementId)}`,
          token,
          mock,
        }),
    viewerRoles(),
  ]);
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioStatement" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("statements.page.notFoundTitle")}>
        <p>{t("statements.page.notFound")}</p>
      </PageHead>
    );
  }
  const statement = result.ok ? pickStatement(result.data) : null;
  if (statement === null) {
    return (
      <>
        <PageHead title={t("statements.page.pageTitle")} />
        <StatusPanel tone="critical" title={t("statements.page.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={statementHref(id, cursorIn(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const when: When = (at) => formatDateTime(at, { now: statement.serverTime });
  return (
    <>
      <PageHead title={t("statements.page.title", { day: dayWords(statement.day) })}>
        <div className="head-line">
          <p className="badge">{statementWords(statement)}</p>
          <Simulation on={statement.simulated} />
        </div>
        <p className="secondary">{t("common.refreshed", { time: when(statement.serverTime) })}</p>
      </PageHead>
      <div className="stack">
        {statement.differences === 0 ? null : (
          <ItsDifferences
            page={shown?.ok === true ? pickDifferencePage(shown.data) : null}
            allSettled={statement.open === 0}
            when={when}
          />
        )}
        <Sums statement={statement} when={when} />
      </div>
    </>
  );
}

/** What that day showed that differs, settled or not. */
function ItsDifferences({
  page,
  allSettled,
  when,
}: {
  readonly page: DifferencePage | null;
  readonly allSettled: boolean;
  readonly when: When;
}) {
  return (
    <section className="stack" aria-labelledby="differences-title">
      <h2 id="differences-title">{t("statements.page.differencesTitle")}</h2>
      {page === null ? (
        <p>{t("statements.page.differencesUnavailable")}</p>
      ) : (
        <DifferencesTable
          caption={t("statements.page.differencesTitle")}
          items={page.items}
          shows={{ state: true, day: false, following: false }}
          when={when}
        />
      )}
      {page === null || page.next !== null ? (
        <Link className="link-button" href={differencesHref(allSettled ? "settled" : "to_settle")} prefetch={false}>
          {t("statements.page.allDifferences")}
        </Link>
      ) : null}
    </section>
  );
}

/** A day of the account at the partner, line by line, as each side has it. */
function Sums({ statement, when }: { readonly statement: Statement; readonly when: When }) {
  const { partner, ours, openingGapXof, offStatementXof, toCoverXof, state, open } = statement;
  // While the day is being compared, how far apart the two are says nothing yet.
  const gapXof = state === "checking" ? 0 : statement.gapXof;
  // Every movement of the day agrees, and yet the two moved apart, or closer: they count one on different days (T40).
  const daysDiffer =
    state === "agrees" && gapXof !== openingGapXof && (partner.inXof !== ours.inXof || partner.outXof !== ours.outXof);
  const line = (label: string, of: (side: Side) => string) => (
    <tr>
      <th scope="row">{label}</th>
      <td className="figure" data-label={t("statements.page.colOurs")}>
        {of(ours)}
      </td>
      <td className="figure" data-label={t("statements.page.colPartner")}>
        {of(partner)}
      </td>
    </tr>
  );
  return (
    <section className="stack" aria-labelledby="sums-title">
      <h2 id="sums-title">{t("statements.page.sumsTitle")}</h2>
      <table className="datatable" aria-labelledby="sums-title">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">{t("statements.page.colLine")}</span>
            </th>
            <th scope="col">{t("statements.page.colOurs")}</th>
            <th scope="col">{t("statements.page.colPartner")}</th>
          </tr>
        </thead>
        <tbody>
          {line(t("statements.page.opening"), (side) => signedWords(side.openingXof))}
          {line(t("statements.page.in"), (side) => formatAmount(side.inXof))}
          {line(t("statements.page.out"), (side) => formatAmount(side.outXof))}
          {ours.correctionsXof === 0 && partner.correctionsXof === 0
            ? null
            : line(t("statements.page.corrections"), (side) => signedWords(side.correctionsXof))}
          {line(t("statements.page.closing"), (side) => signedWords(side.closingXof))}
        </tbody>
      </table>
      <Facts
        facts={[
          openingGapXof === 0
            ? null
            : {
                label: t("statements.page.openingGap"),
                value: (
                  <>
                    <span className="block figure">{gapWords(openingGapXof)}</span>
                    {offStatementXof === null ? (
                      <span className="block secondary">{t("statements.page.fromBefore")}</span>
                    ) : null}
                  </>
                ),
              },
          gapXof === 0
            ? null
            : {
                label: t("statements.page.gap"),
                value: (
                  <>
                    <span className="block figure">{gapWords(gapXof)}</span>
                    {daysDiffer ? <span className="block secondary">{t("statements.page.otherDay")}</span> : null}
                  </>
                ),
              },
          toCoverXof === 0
            ? null
            : {
                label: t("statements.page.toCover"),
                value: (
                  <>
                    <span className="block figure">{formatAmount(toCoverXof)}</span>
                    <span className="block secondary">
                      {t("statements.page.toCoverWhy", { day: dayWords(statement.day) })}
                    </span>
                  </>
                ),
              },
          { label: t("statements.page.lines"), value: String(statement.lines), figure: true },
          state === "checking"
            ? null
            : { label: t("statements.page.same"), value: String(statement.same), figure: true },
          { label: t("statements.page.received"), value: when(statement.receivedAt) },
        ]}
      />
      {/* Left by an earlier day, and none of this one's to settle is listed above. */}
      {openingGapXof === 0 || gapXof === 0 || open > 0 ? null : (
        <Link className="link-button" href={differencesHref()} prefetch={false}>
          {t("statements.page.seeDifferences")}
        </Link>
      )}
    </section>
  );
}
