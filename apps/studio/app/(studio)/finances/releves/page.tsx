// S12 / Relevés (spec §16, §19; ux §20; studio §9; T1, T6, T9, T38, T44, T56): the partner's statements, one a day, the
// last first, each with what came of comparing it with Mon Bro's accounts. The server fetches them, so nobody uploads
// one; a day whose statement hasn't come is named above the list, with why when it came and can't be read, and so is
// what Mon Bro has to put at the partner (FQ149). Pages follow the API's cursor (`?curseur=`), opaque to Studio; one
// the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields shown reach the page
// (src/statements.ts). A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StatementPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { cursorIn } from "../../../../src/review-reports.ts";
import {
  pickStatementPage,
  statementHref,
  statementsHref,
  statementWords,
  type StatementPage,
} from "../../../../src/statements.ts";
import { t } from "../../../../src/page-strings.ts";
import { dayWords } from "../../../../src/usage.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { Simulation } from "../simulation.tsx";

export const metadata: Metadata = { title: t("statements.title") };

export default async function StatementsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const cursor = cursorIn(await searchParams);
  const query = cursor === null ? "" : `?${new URLSearchParams({ cursor }).toString()}`;
  const [result, roles] = await Promise.all([
    call<StatementPageBody>("listStudioStatements", {
      method: "get",
      path: `/v1/studio/statements${query}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(statementsHref());
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioStatements" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickStatementPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("statements.title")} />
        <StatusPanel tone="critical" title={t("statements.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={statementsHref(cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  // A page past the first with nothing on it: what it held moved on since.
  if (cursor !== null && page.items.length === 0) redirect(statementsHref());

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  return (
    <>
      <PageHead title={t("statements.title")}>
        <p>{t("statements.about")}</p>
        <Simulation on={page.items.some((item) => item.simulated)} />
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <Missing days={page.missing} unread={page.unread} />
      {page.toCoverXof === null ? null : (
        <StatusPanel tone="neutral" title={t("statements.toCover.title", { amount: formatAmount(page.toCoverXof) })}>
          <p>{t("statements.toCover.why")}</p>
          <p>{t("statements.toCover.how")}</p>
        </StatusPanel>
      )}
      {page.items.length === 0 ? (
        <Empty title={t("statements.list.emptyTitle")} words={t("statements.list.empty")} />
      ) : (
        <table className="datatable worklist" aria-label={t("statements.list.caption")}>
          <thead>
            <tr>
              <th scope="col">{t("statements.list.colDay")}</th>
              <th scope="col">{t("statements.list.colState")}</th>
              <th scope="col">{t("statements.list.colLines")}</th>
              <th scope="col">{t("statements.list.colReceived")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("statements.list.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <span className="strong">{dayWords(item.day)}</span>
                </th>
                <td data-label={t("statements.list.colState")}>
                  <span className={item.state === "differs" ? "strong" : undefined}>{statementWords(item)}</span>
                </td>
                <td className="figure" data-label={t("statements.list.colLines")}>
                  {item.lines}
                </td>
                <td className="when" data-label={t("statements.list.colReceived")}>
                  {when(item.receivedAt)}
                </td>
                <td className="open">
                  <Link className="link-button" href={statementHref(item.id, cursor)} prefetch={false}>
                    <span>
                      {t("statements.list.view")}
                      <span className="visually-hidden">
                        {" "}
                        {t("statements.list.viewFor", { day: dayWords(item.day) })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <PagesOfList
        next={page.next === null ? null : statementsHref(page.next)}
        first={cursor === null ? null : statementsHref()}
      />
    </>
  );
}

/** The most days named: more than a week missing is one trouble, not many. */
const NAMED = 7;

/** The days whose statement hasn't come, or can't be read, and why; nothing when every one is here. */
function Missing({ days, unread }: Pick<StatementPage, "unread"> & { readonly days: readonly string[] }) {
  const [first, ...others] = days;
  if (first === undefined) return null;
  if (others.length === 0) {
    const why = unread.get(first);
    if (why !== undefined) {
      return (
        <StatusPanel tone="critical" title={t("statements.unread.one", { day: dayWords(first) })}>
          <p>{t(`statements.unread.why.${why}`)}</p>
          <p className="strong">{t("statements.unread.next")}</p>
          <p>{t("statements.missing.body")}</p>
        </StatusPanel>
      );
    }
    return (
      <StatusPanel tone="critical" title={t("statements.missing.one", { day: dayWords(first) })}>
        <p>{t("statements.missing.body")}</p>
      </StatusPanel>
    );
  }
  // One more than those named is named too, rather than counted.
  const named = days.length === NAMED + 1 ? days.length : NAMED;
  const more = days.length - named;
  // Those that somebody has to ask the partner to correct come first, so that none is among « et 2 autres ».
  const inOrder = [...days.filter((day) => unread.has(day)), ...days.filter((day) => !unread.has(day))];
  return (
    <StatusPanel tone="critical" title={t("statements.missing.many", { n: String(days.length) })}>
      <ul className="plain-list">
        {inOrder.slice(0, named).map((day) => {
          const why = unread.get(day);
          return (
            <li key={day}>
              {dayWords(day)}
              {why === undefined ? null : <p className="secondary">{t(`statements.unread.why.${why}`)}</p>}
            </li>
          );
        })}
        {more > 0 ? <li>{t("statements.missing.more", { n: String(more) })}</li> : null}
      </ul>
      {unread.size > 0 ? <p className="strong">{t("statements.unread.nextMany")}</p> : null}
      <p>{t("statements.missing.bodyMany")}</p>
    </StatusPanel>
  );
}
