// S06 / Plans d'offre (spec §10 to §13, §19, §33; ux §20; studio §8.5; T1, T6, T9, T36, T37, T44): the shops'
// plans still to end, the soonest first, or those that ended (`?etat=termines`), the last first. A line per
// plan: the exact product, the shop and its zone, where the plan stands, how many pieces are reserved out
// of its own, and when it ends. A plan whose result is awaited too long is said above the list, with the
// way to it: such a plan ended before the others, so the first page holds it.
// Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST
// naming `cursor`) reads the first page. Only the fields shown reach the page (src/plans.ts).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PlanPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  pickPlanPage,
  planHref,
  planListOf,
  planListValue,
  PLANS,
  plansHref,
  plansQuery,
  type PlanLine,
} from "../../../../../src/plans.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Simulation } from "../../../finances/simulation.tsx";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { PlansTable, type When } from "../../plans-table.tsx";

export const metadata: Metadata = { title: t("plans.list.title") };

export default async function PlansPage({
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
    call<PlanPageBody>("listStudioCampaigns", {
      method: "get",
      path: `/v1/studio/campaigns?${plansQuery(list, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("plans.list.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page of the same list.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(plansHref(list));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioCampaigns" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickPlanPage(result.data, list) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="market" />
        <StatusPanel tone="critical" title={t("plans.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={plansHref(list, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held ended since. The list goes on from its first
  // page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(plansHref(list));

  const when: When = (at) => formatDateTime(at, { now: page.serverTime });
  const ended = list === "ended";
  return (
    <>
      <PageHead title={title}>
        <p>{t("plans.list.about")}</p>
        <Simulation on={page.items.some(({ simulated }) => simulated)} />
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <ListsOf of="market" />
      {cursor === null ? <Late plans={page.items.filter(({ late }) => late)} when={when} /> : null}
      <div className="list-tools">
        <Filters
          list={PLANS}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("plans.list.view"),
              value: planListValue(list),
              choices: [
                { value: "", label: t("plans.list.running") },
                { value: "termines", label: t("plans.list.ended") },
              ],
            },
          ]}
        />
      </div>
      {page.items.length > 0 ? (
        <PlansTable
          plans={page.items}
          caption={t(ended ? "plans.list.captionEnded" : "plans.list.caption")}
          when={when}
          hrefOf={(id) => planHref(id, list, cursor)}
        />
      ) : ended ? (
        <Empty title={t("plans.list.emptyEndedTitle")} words={t("plans.list.emptyEnded")} clear={PLANS} />
      ) : (
        <Empty title={t("plans.list.emptyTitle")} words={t("plans.list.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : plansHref(list, page.next)}
        first={cursor === null ? null : plansHref(list)}
      />
    </>
  );
}

/** The plans whose result is awaited too long: since when, and the way to the first that ended. How many there
 * are isn't said, since another page may hold more. */
function Late({ plans, when }: { readonly plans: readonly PlanLine[]; readonly when: When }) {
  const [oldest, ...others] = plans;
  if (oldest === undefined) return null;
  const words = { when: when(oldest.closesAt) };
  const one = others.length === 0;
  return (
    <ul className="waits" aria-label={t("waiting.label")}>
      <li>
        <span>{one ? t("plans.list.lateOne", words) : t("plans.list.lateMany", words)}</span>
        <Link className="link-button" href={planHref(oldest.id)} prefetch={false}>
          {t(one ? "plans.list.lateSee" : "waiting.seeOldest")}
        </Link>
      </li>
    </ul>
  );
}
