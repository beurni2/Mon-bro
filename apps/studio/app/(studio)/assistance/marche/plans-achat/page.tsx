// S05 / Plans d'achat, in « Activité du marché » (spec §7, §19; studio §8.5; ADR-116; T1, T6, T9, T12): what buyers want
// together, to read: the plans that are open, the newest first, or those that ended (`?etat=termines`), the last
// first. A line per plan: the product, its condition and who started it, by the first name they chose to show; the
// price they hope for, which nobody sells at; how many want it and how many shops answered; since when, or until when.
// « Signalé » where a report waits. Nothing is decided here. Pages follow the API's cursor (`?curseur=`), opaque to
// Studio; one the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields shown reach the
// page (src/buying-plans.ts). A session the API no longer takes (401) is signed out at /deconnexion; a role the page
// lacks (403) shows the refused state and keeps the session.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type BuyingPlanPageBody } from "../../../../../src/api.ts";
import {
  BUYING_PLANS,
  buyingPlanHref,
  buyingPlansHref,
  buyingPlansQuery,
  conditionLine,
  namedPlan,
  pickBuyingPlanPage,
  stateWords,
} from "../../../../../src/buying-plans.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { planListOf, planListValue } from "../../../../../src/plans.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("buyingPlans.list.title") };

export default async function BuyingPlansPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const list = planListOf(params);
  const cursor = cursorIn(params);
  const [result, roles] = await Promise.all([
    call<BuyingPlanPageBody>("listStudioBuyingPlans", {
      method: "get",
      path: `/v1/studio/buying-plans?${buyingPlansQuery(list, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("buyingPlans.list.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page of the same list.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(buyingPlansHref(list));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioBuyingPlans" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickBuyingPlanPage(result.data, list) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="market" />
        <StatusPanel tone="critical" title={t("buyingPlans.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={buyingPlansHref(list, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held ended since. The list goes on from its first
  // page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(buyingPlansHref(list));

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  const ended = list === "ended";
  const since = t(ended ? "buyingPlans.list.colEnded" : "buyingPlans.list.colStarted");
  return (
    <>
      <PageHead title={title}>
        <p>{t("buyingPlans.list.about")}</p>
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <div className="list-tools">
        <ListsOf of="market" />
        <Filters
          list={BUYING_PLANS}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("buyingPlans.list.view"),
              value: planListValue(list),
              choices: [
                { value: "", label: t("buyingPlans.list.running") },
                { value: "termines", label: t("buyingPlans.list.ended") },
              ],
            },
          ]}
        />
      </div>
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(ended ? "buyingPlans.list.captionEnded" : "buyingPlans.list.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("buyingPlans.list.colProduct")}</th>
              <th scope="col">{t("buyingPlans.list.colPrice")}</th>
              <th scope="col">{t("buyingPlans.list.colInterested")}</th>
              <th scope="col">{t("buyingPlans.list.colProposals")}</th>
              <th scope="col">{since}</th>
              <th scope="col">
                <span className="visually-hidden">{t("buyingPlans.list.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((plan) => {
              const product = [plan.brand, plan.pack].filter((one) => one !== null).join(" · ");
              return (
                <tr key={plan.id}>
                  <th scope="row">
                    {plan.title}
                    {product === "" ? null : <span className="cell-line secondary">{product}</span>}
                    <span className="cell-line secondary">{conditionLine(plan)}</span>
                    {plan.openReports === 0 ? null : (
                      <span className="cell-line strong">{t("buyingPlans.list.reported")}</span>
                    )}
                  </th>
                  <td className="figure" data-label={t("buyingPlans.list.colPrice")}>
                    {formatAmount(plan.desiredXof)}
                  </td>
                  <td className="figure" data-label={t("buyingPlans.list.colInterested")}>
                    {plan.interested}
                  </td>
                  <td className="figure" data-label={t("buyingPlans.list.colProposals")}>
                    {plan.proposals}
                  </td>
                  <td className="when" data-label={since}>
                    {when(plan.endedAt ?? plan.startedAt)}
                    {ended ? <span className="cell-line secondary">{stateWords(plan.state)}</span> : null}
                  </td>
                  <td className="open">
                    <Link className="link-button" href={buyingPlanHref(plan.id, list, cursor)} prefetch={false}>
                      <span>
                        {t("buyingPlans.list.open")}
                        <span className="visually-hidden"> {namedPlan(plan)}</span>
                      </span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : ended ? (
        <Empty
          title={t("buyingPlans.list.emptyEndedTitle")}
          words={t("buyingPlans.list.emptyEnded")}
          clear={BUYING_PLANS}
        />
      ) : (
        <Empty title={t("buyingPlans.list.emptyTitle")} words={t("buyingPlans.list.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : buyingPlansHref(list, page.next)}
        first={cursor === null ? null : buyingPlansHref(list)}
      />
    </>
  );
}
