// S04 / Avis signalés: the reported reviews' queue (F07; spec §19, §20; ux §19; FQ44; T9), in the
// contract's order (the oldest open first). It opens on "À examiner", as F07 does, with "Décidés" and
// "Tous" (`?etat=decided`, `?etat=tous`), and one branch's reports (`?boutique=`), which a report's
// page links to and "Toutes les boutiques" clears. Each report: the review's reference and branch, its
// five ratings, why the branch reported it, "Achat vérifié" with the month (never a day, a name, the
// purchase or its price, FQ44), when the report came, "Avis masqué" while Studio hides it, the
// decision once made, and "Examiner" (its link carries the filters, which "Revenir à la file" keeps,
// ux §19). "Dernière actualisation" from the answer's `server_time` (T52); the two empty states ux §19
// tells apart, one at a time (F07 draws both side by side, handoff 3's check D1). Pages follow the
// API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST naming `cursor`,
// an old link) reads the first page. F07's "Rechercher une référence" isn't built: the
// contract lists reports by state and branch only. Only the fields shown reach the page
// (src/review-reports.ts pickReportPage).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ReviewReportPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  apiQuery,
  DEFAULT_FILTER,
  excerpt,
  fileQuery,
  filterOf,
  isFiltered,
  monthWords,
  outcomeWords,
  pickReportPage,
  ratingsLine,
  reasonWords,
  type ReportFilter,
} from "../../../../src/review-reports.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { SupportSections } from "../sections.tsx";

export const metadata: Metadata = { title: t("reviews.queue.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The queue's address for its filters and a page. */
function queueHref(filter: ReportFilter, cursor: string | null = null): string {
  const query = fileQuery(filter);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/litiges/avis" : `/litiges/avis?${text}`;
}

/** A report's address, carrying the queue's filters. */
function reportHref(id: string, filter: ReportFilter): string {
  const text = fileQuery(filter).toString();
  return `/litiges/avis/${encodeURIComponent(id)}${text === "" ? "" : `?${text}`}`;
}

const STATES = [
  { state: "open", label: "reviews.queue.open" },
  { state: "decided", label: "reviews.queue.decided" },
  { state: "all", label: "reviews.queue.all" },
] as const;

export default async function ReviewReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = filterOf(params);
  const cursor = cursorOf(params["curseur"]);
  const [result, roles, badge] = await Promise.all([
    call<ReviewReportPageBody>("listStudioReviewReports", {
      method: "get",
      path: `/v1/studio/review-reports?${apiQuery(filter, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("support.section");
  const title = t("reviews.queue.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (cursor !== null && !result.ok && result.kind === "error") {
    const { code, param } = result.error;
    if (code === "INVALID_REQUEST" && param === "cursor") redirect(queueHref(filter));
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioReviewReports" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const page = result.ok ? pickReportPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <SupportSections current="reviews" />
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
          <Link className="link-button" href={queueHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = isFiltered(filter);
  // One branch's reports name it from the first; with none, "Cette boutique".
  const branchName =
    filter.branch === null
      ? null
      : (page.items.find((item) => item.branch.id === filter.branch)?.branch.name ?? t("reviews.queue.thisBranch"));
  const chip = (on: boolean, href: string, label: string, key: string) => (
    <li key={key}>
      <Link className="chip" href={href} prefetch={false} aria-current={on ? "page" : undefined}>
        {on ? <Icon name="check" /> : null}
        {label}
      </Link>
    </li>
  );
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        {page.items.length === 0 ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <SupportSections current="reviews" />
      <nav aria-labelledby="by-state" className="filter-set">
        <p id="by-state" className="secondary">
          {t("reviews.queue.byState")}
        </p>
        <ul className="chips">
          {STATES.map(({ state, label }) =>
            chip(state === filter.state, queueHref({ ...filter, state }), t(label), state),
          )}
        </ul>
      </nav>
      <nav aria-labelledby="by-branch" className="filter-set">
        <p id="by-branch" className="secondary">
          {t("reviews.queue.byBranch")}
        </p>
        <ul className="chips">
          {chip(filter.branch === null, queueHref({ ...filter, branch: null }), t("reviews.queue.allBranches"), "all")}
          {branchName === null ? null : chip(true, queueHref(filter), branchName, "branch")}
        </ul>
      </nav>
      {page.items.length === 0 ? (
        // Past the first page on the default filter, the queue emptied since: nothing to clear.
        !filtered ? (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="check" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("reviews.queue.emptyTitle")}
              </h2>
            </div>
            <p>{t("reviews.queue.empty")}</p>
            <p className="secondary">{refreshed}</p>
          </section>
        ) : (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="filter" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("reviews.queue.filteredTitle")}
              </h2>
            </div>
            <p>{t("reviews.queue.filtered")}</p>
            <p className="secondary">{refreshed}</p>
            <Link className="link-button" href={queueHref(DEFAULT_FILTER)} prefetch={false}>
              {t("reviews.queue.clear")}
              <Icon name="chevron" />
            </Link>
          </section>
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <table className="datatable" role="table">
          <caption className="visually-hidden">
            {filtered ? t("reviews.queue.captionFiltered") : t("reviews.queue.caption")}
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              {(["colReview", "colReport", "colSince"] as const).map((column) => (
                <th key={column} scope="col" role="columnheader">
                  {t(`reviews.queue.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((item) => (
              <tr key={item.id} role="row">
                <th scope="row" role="rowheader">
                  <span className="strong block">
                    {t("reviews.queue.reference", { review: item.reviewId, branch: item.branch.name })}
                  </span>
                  <span className="secondary cell-line">{ratingsLine(item.ratings)}</span>
                </th>
                <td role="cell" data-label={t("reviews.queue.colReport")}>
                  <span className="cell-line">
                    {item.note === null
                      ? reasonWords(item.reason)
                      : t("reviews.queue.reasonLine", { reason: reasonWords(item.reason), note: excerpt(item.note) })}
                  </span>
                  <span className="secondary cell-line">
                    {t("reviews.queue.verified", { month: monthWords(item.month) })}
                  </span>
                  {/* Hidden by a decision, the outcome says so (next column); hidden otherwise, the tag. */}
                  {item.hidden && item.decision?.outcome !== "hidden" ? (
                    <span className="hold-tag">{t("reviews.queue.hidden")}</span>
                  ) : null}
                </td>
                <td role="cell" data-label={t("reviews.queue.colSince")}>
                  <span className="cell-line">{when(item.receivedAt)}</span>
                  {item.decision === null ? null : (
                    <span className="secondary cell-line">{outcomeWords(item.decision.outcome)}</span>
                  )}
                  <Link className="secondary-button" href={reportHref(item.id, filter)} prefetch={false}>
                    {item.decision === null ? t("reviews.queue.examine") : t("reviews.queue.view")}
                    <span className="visually-hidden">
                      {" "}
                      {item.decision === null
                        ? t("reviews.queue.ofReview", { review: item.reviewId })
                        : t("reviews.queue.onReview", { review: item.reviewId })}
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("reviews.queue.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={queueHref(filter, page.next)} prefetch={false}>
              {t("reviews.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(filter)} prefetch={false}>
              {t("reviews.queue.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
