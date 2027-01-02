// S05, a reported Plan d'achat (spec §19; studio §8.4; ADR-116, FQ186; T6, T7, T9, T12, T13, T54), as support and admin
// read it: what everyone sees of it, its reports, never who sent them, and the offers that answer it
// (../../../buying-plan.tsx); then the decision, ../../report-decision.tsx's, or the one recorded, with those before it.
// The decision names what this page read, its version and the reports that wait: a report that came since is read first.
// A plan nobody reported has nothing to decide, so its address here leads to its page under « Activité du marché ». The way
// back above the title keeps the list's choice and page (../../../../wayfinding.tsx).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  buyingPlanHref,
  createdWords,
  planOutcomeWords,
  readReports,
  REPORTED_PLANS,
  stateWords,
} from "../../../../../../src/buying-plans.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { reportHref, stateFilterOf } from "../../../../../../src/report-queue.ts";
import { cursorIn } from "../../../../../../src/review-reports.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { decidedLine, Earlier, Offers, readBuyingPlan, Reports, Wanted } from "../../../buying-plan.tsx";
import { Decided } from "../../decided.tsx";
import { ReportFlow, type ReportRecord } from "../../report-decision.tsx";
import { UNSENT } from "../../report-steps.ts";
import { decisionStep } from "./actions.ts";

export const metadata: Metadata = { title: t("buyingPlans.page.reportedTitle") };

export default async function ReportedPlanPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock, roles] = await Promise.all([params, searchParams, mockCookie(), viewerRoles()]);
  const retry = reportHref(REPORTED_PLANS, id, stateFilterOf(query), cursorIn(query));
  const read = await readBuyingPlan(id, { token: session.access_token, mock, roles, retry });
  if (read.plan === null) return read.view;
  const { plan } = read;
  if (plan.reports.length === 0) redirect(buyingPlanHref(plan.id));

  const when = (at: string) => formatDateTime(at, { now: plan.serverTime });
  const open = plan.openReports > 0;
  const [last] = plan.decisions;
  const record: ReportRecord = {
    head: (
      <PageHead title={t(open ? "buyingPlans.page.examineTitle" : "buyingPlans.page.reportedTitle")}>
        <div className="head-line">
          <p>{plan.title}</p>
          <p className="badge">{stateWords(plan.state)}</p>
        </div>
        <p className="secondary">{t("common.refreshed", { time: when(plan.serverTime) })}</p>
      </PageHead>
    ),
    goneHead: <PageHead title={t("buyingPlans.page.reportedTitle")} />,
    reported: <Wanted plan={plan} when={when} />,
    report: (
      <>
        <Reports plan={plan} when={when} />
        <Offers plan={plan} when={when} some />
        <Earlier plan={plan} when={when} />
      </>
    ),
    quoted: (
      <>
        <span className="block">{plan.title}</span>
        <span className="block">{createdWords(plan)}</span>
      </>
    ),
    decided:
      open || last === undefined ? null : (
        <Decided outcome={planOutcomeWords(last.outcome)} reason={last.reason} line={decidedLine(last, when)} />
      ),
  };
  return (
    <ReportFlow
      kind="plan"
      record={record}
      action={decisionStep}
      reportId={plan.id}
      read={{ version: plan.version, reports: readReports(plan), waiting: plan.openReports }}
      open={open}
      admin={roles === null || allows(roles, "decideStudioBuyingPlan")}
      initial={UNSENT}
    />
  );
}
