// S14 / IA / Budget (ai §15.3; studio §10.4; FQ63, FQ95, FQ98): the month's spending against its limit,
// with the share the API counts (T67), in US dollars from whole micro-dollars, never converted (FQ95); then
// the 50, 80 and 100 % thresholds, each crossed or not and when. At 100 %, first, that inference stopped,
// since when, what stays (the form, the catalog's keyword search, every transaction: T69; indexing waits)
// and when it resumes, on the API's clock (T1), with the way to the switches for whoever may read them.
// Read only: the limit is a server setting.
// Admin and finance read it (the contract's roles); the answer is picked field by field (T9).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session (F47).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { monthWords, pickSpending, share, thresholdWords, usd } from "../../../../../src/ai.ts";
import { call, type AiSpendingBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("ai.budget.title") };

export default async function BudgetPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<AiSpendingBody>("getStudioAiBudget", {
      method: "get",
      path: "/v1/studio/ai/budget",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioAiBudget" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickSpending(result.data) : null;
  if (view === null) {
    return (
      <>
        <PageHead title={t("ai.budget.title")} />
        <StatusPanel tone="critical" title={t("ai.budget.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/reglages/ia/budget" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = view.serverTime;
  const resumes = formatDateTime(view.resumesAt, { now });
  // 100 % crossed before the API's stop: what it does, not what it will do.
  const reached = view.thresholds.some((row) => row.threshold === 100 && row.crossedAt !== null);
  return (
    <>
      <PageHead title={t("ai.budget.title")}>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      {view.stopped ? (
        <StatusPanel tone="neutral" title={t("ai.budget.stoppedTitle")} titleId="stopped">
          {view.stoppedAt === null ? null : (
            <p>{t("ai.budget.stoppedSince", { time: formatDateTime(view.stoppedAt, { now }) })}</p>
          )}
          <p>{t("ai.budget.kept")}</p>
          <p>{t("ai.budget.resumes", { time: resumes })}</p>
          {/* The workflows' switches, for whoever may read them (admin; not finance). */}
          {roles === null || allows(roles, "listFeatureSwitches") ? (
            <Link className="link-button" href="/reglages/fonctions#ai" prefetch={false}>
              {t("ai.budget.switchesLink")}
            </Link>
          ) : null}
        </StatusPanel>
      ) : null}
      <section className="stack" aria-labelledby="month">
        <h2 id="month">{t("ai.budget.monthTitle", { month: monthWords(view.month) })}</h2>
        <Facts
          facts={[
            { label: t("ai.budget.spent"), value: usd(view.spentMicros), figure: true },
            { label: t("ai.budget.limit"), value: usd(view.limitMicros), figure: true },
            { label: t("ai.budget.used"), value: share(view.usedBasisPoints), figure: true },
            view.stopped ? null : { label: t("ai.budget.newMonth"), value: resumes },
          ]}
        />
        <p className="secondary">{t("ai.budget.setting")}</p>
      </section>
      <section className="stack" aria-labelledby="thresholds">
        <h2 id="thresholds">{t("ai.budget.thresholdsTitle")}</h2>
        <Facts
          facts={view.thresholds.map((row) => ({
            label: thresholdWords(row.threshold),
            value:
              row.crossedAt === null
                ? t("ai.budget.notCrossed")
                : t("ai.budget.crossedOn", { time: formatDateTime(row.crossedAt, { now }) }),
          }))}
        />
        {view.stopped ? null : <p>{t(reached ? "ai.budget.reached" : "ai.budget.ahead")}</p>}
        <p className="secondary">{t("ai.budget.alerts")}</p>
      </section>
    </>
  );
}
