// S04 / Détails de boutiques signalés: the queue of what shops say of a product, or of themselves, written,
// photographed or recorded, that a buyer reported (ADR-092, ADR-104; spec §19; studio §8.4; T9, T13, T14), in the contract's order (the oldest
// open first). It opens on "À examiner", with "Décidés" and "Tous" to choose (`?etat=decided`, `?etat=tous`). A line
// per report: what the shop wrote, cut to one line (its page shows it whole), or how many photos and how long a recording;
// the product, or that it's the shop's own, and the branch; why it was reported, never by whom; when the report came;
// where it stands; and "Examiner", or "Voir" once decided (its link carries the choice and the page, so its way back
// finds the queue as it was). "Dernière actualisation" from the answer's `server_time` (T52); an empty queue and a
// choice that finds nothing say different things. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one
// the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields shown reach the page
// (src/details-reports.ts pickDetailsReportPage). A session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DetailsReportPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  DETAILS_QUEUE,
  detailsOutcomeWords,
  detailsQueueHref,
  detailsReportHref,
  pickDetailsReportPage,
  saidInShort,
  subjectWords,
} from "../../../../../src/details-reports.ts";
import { DEFAULT_STATE, stateApiQuery, stateFilterOf, stateFilterValue } from "../../../../../src/report-queue.ts";
import { cursorIn, reasonWords } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("details.queue.title") };

export default async function DetailsReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = stateFilterOf(params);
  const cursor = cursorIn(params);
  const [result, roles] = await Promise.all([
    call<DetailsReportPageBody>("listStudioDetailsReports", {
      method: "get",
      path: `/v1/studio/details-reports?${stateApiQuery(filter, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("details.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filter.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(detailsQueueHref(filter));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation="listStudioDetailsReports"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  const page = result.ok ? pickDetailsReportPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="reports" />
        <StatusPanel tone="critical" title={t("details.queue.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={detailsQueueHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(detailsQueueHref(filter));

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = filter !== DEFAULT_STATE;
  return (
    <>
      <PageHead title={title}>
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <div className="list-tools">
        <ListsOf of="reports" />
        <Filters
          list={DETAILS_QUEUE}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("details.queue.colState"),
              value: stateFilterValue(filter),
              choices: [
                { value: "", label: t("details.queue.open") },
                { value: "decided", label: t("details.queue.decided") },
                { value: "tous", label: t("details.queue.all") },
              ],
            },
          ]}
        />
      </div>
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "details.queue.captionFiltered" : "details.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("details.queue.colSaid")}</th>
              <th scope="col">{t("details.queue.colReport")}</th>
              <th scope="col">{t("details.queue.colReceived")}</th>
              <th scope="col">{t("details.queue.colState")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("details.queue.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => {
              const said = saidInShort(item);
              return (
                <tr key={item.id}>
                  <th scope="row">
                    {said.words === null ? (
                      <span className="strong block">{said.beside}</span>
                    ) : (
                      <q className="strong block">{said.words}</q>
                    )}
                    {said.words === null || said.beside === null ? null : (
                      <span className="cell-line">{said.beside}</span>
                    )}
                    <span className="cell-line secondary">
                      {subjectWords(item)} · {item.branch.name}
                    </span>
                  </th>
                  <td data-label={t("details.queue.colReport")}>{reasonWords(item.reason)}</td>
                  <td className="when" data-label={t("details.queue.colReceived")}>
                    {when(item.receivedAt)}
                  </td>
                  <td data-label={t("details.queue.colState")}>
                    {item.decision === null ? t("details.queue.open") : detailsOutcomeWords(item.decision.outcome)}
                  </td>
                  <td className="open">
                    <Link className="link-button" href={detailsReportHref(item.id, filter, cursor)} prefetch={false}>
                      <span>
                        {item.decision === null ? t("details.queue.examine") : t("details.queue.view")}
                        <span className="visually-hidden">
                          {" "}
                          {item.product === null
                            ? t("details.queue.ofShopDetails", {
                                branch: item.branch.name,
                                when: when(item.receivedAt),
                              })
                            : t("details.queue.ofDetails", {
                                product: item.product,
                                branch: item.branch.name,
                                when: when(item.receivedAt),
                              })}
                        </span>
                      </span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : filtered ? (
        <Empty title={t("details.queue.filteredTitle")} words={t("details.queue.filtered")} clear={DETAILS_QUEUE} />
      ) : (
        <Empty title={t("details.queue.emptyTitle")} words={t("details.queue.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : detailsQueueHref(filter, page.next)}
        first={cursor === null ? null : detailsQueueHref(filter)}
      />
    </>
  );
}
