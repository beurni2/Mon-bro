// S05, one Plan d'achat under « Activité du marché » (spec §7, §19; studio §8.5; ADR-116; T6, T7, T9, T12, T13), to read:
// what everyone sees of it and the offers that answer it (../../../buying-plan.tsx). When a report waits, one line leads
// to the page that decides; once Mon Bro removed the plan, one leads to why.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { buyingPlanHref, REPORTED_PLANS, stateWords, type BuyingPlan } from "../../../../../../src/buying-plans.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { planListOf } from "../../../../../../src/plans.ts";
import { reportHref } from "../../../../../../src/report-queue.ts";
import { cursorIn } from "../../../../../../src/review-reports.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Offers, readBuyingPlan, Wanted } from "../../../buying-plan.tsx";

export const metadata: Metadata = { title: t("buyingPlans.page.pageTitle") };

export default async function BuyingPlanPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock, roles] = await Promise.all([params, searchParams, mockCookie(), viewerRoles()]);
  const retry = buyingPlanHref(id, planListOf(query), cursorIn(query));
  const read = await readBuyingPlan(id, { token: session.access_token, mock, roles, retry });
  if (read.plan === null) return read.view;
  const { plan } = read;
  const when = (at: string) => formatDateTime(at, { now: plan.serverTime });
  return (
    <>
      <PageHead title={plan.title}>
        <p className="badge">{stateWords(plan.state)}</p>
        <p className="secondary">{t("common.refreshed", { time: when(plan.serverTime) })}</p>
      </PageHead>
      <ToDecide plan={plan} />
      <div className="stack">
        <Wanted plan={plan} when={when} />
        <Offers plan={plan} when={when} />
      </div>
    </>
  );
}

/** The way to its reports: while one waits, or once Mon Bro removed it. */
function ToDecide({ plan: { id, state, openReports } }: { readonly plan: BuyingPlan }) {
  if (openReports === 0 && state !== "removed") return null;
  const [words, way] =
    openReports === 0
      ? ([t("buyingPlans.page.takenDown"), "buyingPlans.page.seeDecision"] as const)
      : ([
          openReports === 1
            ? t("buyingPlans.page.waitsOne")
            : t("buyingPlans.page.waitsMany", { n: String(openReports) }),
          "buyingPlans.page.examine",
        ] as const);
  return (
    <ul className="waits" aria-label={t("waiting.label")}>
      <li>
        <span>{words}</span>
        <Link
          className="link-button"
          href={reportHref(REPORTED_PLANS, id, openReports === 0 ? "decided" : "open", null)}
          prefetch={false}
        >
          {t(way)}
        </Link>
      </li>
    </ul>
  );
}
