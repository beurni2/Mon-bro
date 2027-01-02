// S05 / Plans d'achat signalés, in « Signalements » (spec §19; studio §8.4; ADR-116, FQ186; T6, T7, T9, T12, T13): the plans
// somebody reported, one line each, in the contract's order (the oldest open first). It opens on « À examiner », with
// « Décidés » and « Tous » to choose (`?etat=decided`, `?etat=tous`). A line: the product, its condition and who started
// the plan, by the first name they chose to show; why it was reported, never by whom; since when; where the report
// stands; and « Examiner », or « Voir » once decided. A closed plan waits here like an open one, since its page is still
// public. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST naming
// `cursor`) reads the first page. Only the fields shown reach the page (src/buying-plans.ts). A session the API no longer
// takes (401) is signed out at /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ReportedPlanPageBody } from "../../../../../src/api.ts";
import {
  conditionLine,
  pickReportedPlanPage,
  planOutcomeWords,
  REPORTED_PLANS,
  stateWords,
} from "../../../../../src/buying-plans.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  DEFAULT_STATE,
  queueHref,
  reportHref,
  stateApiQuery,
  stateFilterOf,
  stateFilterValue,
} from "../../../../../src/report-queue.ts";
import { cursorIn, reasonWords } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Lines } from "../../../facts.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("buyingPlans.queue.title") };

export default async function ReportedPlansPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = stateFilterOf(params);
  const cursor = cursorIn(params);
  const here = (page: string | null = null) => queueHref(REPORTED_PLANS, filter, page);
  const [result, roles] = await Promise.all([
    call<ReportedPlanPageBody>("listStudioBuyingPlanReports", {
      method: "get",
      path: `/v1/studio/buying-plan-reports?${stateApiQuery(filter, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("buyingPlans.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filter.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") redirect(here());
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation="listStudioBuyingPlanReports"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  const page = result.ok ? pickReportedPlanPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="reports" />
        <StatusPanel tone="critical" title={t("buyingPlans.queue.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={here(cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(here());

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  const filtered = filter !== DEFAULT_STATE;
  return (
    <>
      <PageHead title={title}>
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <div className="list-tools">
        <ListsOf of="reports" />
        <Filters
          list={REPORTED_PLANS}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("buyingPlans.queue.colState"),
              value: stateFilterValue(filter),
              choices: [
                { value: "", label: t("buyingPlans.queue.open") },
                { value: "decided", label: t("buyingPlans.queue.decided") },
                { value: "tous", label: t("buyingPlans.queue.all") },
              ],
            },
          ]}
        />
      </div>
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "buyingPlans.queue.captionFiltered" : "buyingPlans.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("buyingPlans.queue.colPlan")}</th>
              <th scope="col">{t("buyingPlans.queue.colReason")}</th>
              <th scope="col">{t("buyingPlans.queue.colSince")}</th>
              <th scope="col">{t("buyingPlans.queue.colState")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("buyingPlans.queue.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((plan) => (
              <tr key={plan.id}>
                <th scope="row">
                  {plan.title}
                  <span className="cell-line secondary">{conditionLine(plan)}</span>
                  {plan.planState === "closed" ? (
                    <span className="cell-line secondary">{stateWords(plan.planState)}</span>
                  ) : null}
                </th>
                <td data-label={t("buyingPlans.queue.colReason")}>
                  <Lines lines={plan.reasons.map(reasonWords)} />
                  {plan.reports === 1 ? null : (
                    <span className="cell-line secondary">
                      {t("buyingPlans.queue.reports", { count: plan.reports })}
                    </span>
                  )}
                </td>
                <td className="when" data-label={t("buyingPlans.queue.colSince")}>
                  {when(plan.since)}
                </td>
                <td data-label={t("buyingPlans.queue.colState")}>
                  {plan.outcome === null ? t("buyingPlans.queue.open") : planOutcomeWords(plan.outcome)}
                </td>
                <td className="open">
                  <Link
                    className="link-button"
                    href={reportHref(REPORTED_PLANS, plan.id, filter, cursor)}
                    prefetch={false}
                  >
                    <span>
                      {t(plan.outcome === null ? "buyingPlans.queue.examine" : "buyingPlans.queue.view")}
                      <span className="visually-hidden">
                        {" "}
                        {t("buyingPlans.queue.ofPlan", { product: plan.title, when: when(plan.since) })}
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
          title={t("buyingPlans.queue.filteredTitle")}
          words={t("buyingPlans.queue.filtered")}
          clear={REPORTED_PLANS}
        />
      ) : (
        <Empty title={t("buyingPlans.queue.emptyTitle")} words={t("buyingPlans.queue.empty")} />
      )}
      <PagesOfList next={page.next === null ? null : here(page.next)} first={cursor === null ? null : here()} />
    </>
  );
}
