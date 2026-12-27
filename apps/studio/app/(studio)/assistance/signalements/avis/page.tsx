// S04 / Avis signalés: the reported reviews' queue (spec §19, §20; studio §8.4; FQ44; T9), in the
// contract's order (the oldest open first). It opens on "À examiner", with "Décidés" and "Tous" to
// choose (`?etat=decided`, `?etat=tous`); one branch's reports (`?boutique=`) come from its shop's page
// or a report's, and the choice of shop shows then alone, since the contract offers no list of branches to
// filter by. A line per report: the review as it was written, cut to one line (its page shows it whole),
// or that it's ratings alone, and the branch; why the branch reported it; when the report came; where it
// stands, "Avis masqué" while Studio hides it; and "Examiner", or "Voir" once decided (its link carries the
// choices and the page, so its way back finds the queue as it was). Never a day, a name, the purchase or its
// price (FQ44). "Dernière actualisation" from the answer's `server_time` (T52); an empty queue and choices
// that find nothing say different things. Pages follow the API's cursor (`?curseur=`), opaque to Studio;
// one the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields shown
// reach the page (src/review-reports.ts pickReportPage). A session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ReviewReportPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  apiQuery,
  cursorIn,
  excerpt,
  filterOf,
  outcomeWords,
  pickReportPage,
  reasonWords,
  reviewQueueHref,
  reviewReportHref,
  stateValue,
} from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("reviews.queue.title") };

export default async function ReviewReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = filterOf(params);
  const cursor = cursorIn(params);
  const [result, roles] = await Promise.all([
    call<ReviewReportPageBody>("listStudioReviewReports", {
      method: "get",
      path: `/v1/studio/review-reports?${apiQuery(filter, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("reviews.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filters.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(reviewQueueHref(filter));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioReviewReports" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickReportPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="reports" />
        <StatusPanel tone="critical" title={t("reviews.queue.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={reviewQueueHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(reviewQueueHref(filter));

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = stateValue(filter) !== "" || filter.branch !== null;
  const state = {
    name: "etat",
    label: t("reviews.queue.colState"),
    value: stateValue(filter),
    choices: [
      { value: "", label: t("reviews.queue.open") },
      { value: "decided", label: t("reviews.queue.decided") },
      { value: "tous", label: t("reviews.queue.all") },
    ],
  };
  // One branch's reports name it from the first; with none, "Cette boutique".
  const branch =
    filter.branch === null
      ? null
      : {
          name: "boutique",
          label: t("reviews.queue.branch"),
          value: filter.branch,
          choices: [
            { value: "", label: t("reviews.queue.allBranches") },
            { value: filter.branch, label: page.items[0]?.branch.name ?? t("reviews.queue.thisBranch") },
          ],
        };
  return (
    <>
      <PageHead title={title}>
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <div className="list-tools">
        <ListsOf of="reports" />
        <Filters
          list="/assistance/signalements/avis"
          none={page.items.length === 0}
          filters={branch === null ? [state] : [state, branch]}
        />
      </div>
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "reviews.queue.captionFiltered" : "reviews.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("reviews.queue.colReview")}</th>
              <th scope="col">{t("reviews.queue.colReport")}</th>
              <th scope="col">{t("reviews.queue.colReceived")}</th>
              <th scope="col">{t("reviews.queue.colState")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("reviews.queue.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  {item.text === null ? (
                    <span className="strong block">{t("reviews.queue.ratingsAlone")}</span>
                  ) : (
                    <q className="strong block">{excerpt(item.text)}</q>
                  )}
                  <span className="cell-line secondary">{item.branch.name}</span>
                </th>
                <td data-label={t("reviews.queue.colReport")}>
                  {reasonWords(item.reason)}
                  {item.note === null ? null : <span className="cell-line secondary">{excerpt(item.note)}</span>}
                </td>
                <td className="when" data-label={t("reviews.queue.colReceived")}>
                  {when(item.receivedAt)}
                </td>
                <td data-label={t("reviews.queue.colState")}>
                  {item.decision === null ? t("reviews.queue.open") : outcomeWords(item.decision.outcome)}
                  {/* Hidden by this decision, the state says so already. */}
                  {item.hidden && item.decision?.outcome !== "hidden" ? (
                    <span className="cell-line secondary">{t("reviews.queue.hidden")}</span>
                  ) : null}
                </td>
                <td className="open">
                  <Link className="link-button" href={reviewReportHref(item.id, filter, cursor)} prefetch={false}>
                    <span>
                      {item.decision === null ? t("reviews.queue.examine") : t("reviews.queue.view")}
                      <span className="visually-hidden">
                        {" "}
                        {t("reviews.queue.ofReview", { review: item.reviewId, when: when(item.receivedAt) })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : filtered ? (
        <Empty
          title={t("reviews.queue.filteredTitle")}
          words={t("reviews.queue.filtered")}
          clear="/assistance/signalements/avis"
        />
      ) : (
        <Empty title={t("reviews.queue.emptyTitle")} words={t("reviews.queue.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : reviewQueueHref(filter, page.next)}
        first={cursor === null ? null : reviewQueueHref(filter)}
      />
    </>
  );
}
