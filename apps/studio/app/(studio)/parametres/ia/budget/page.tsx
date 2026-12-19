// S14 / IA / Budget and Budget atteint (ai §15.3; FQ63, FQ95, FQ98), built from the brand's
// components while handoff 4's part 2 has no frame (T50): the month's limit, what is spent and the
// share used, as the API counts them (T67), in US dollars from whole micro-dollars, never converted
// (FQ95); the 50, 80 and 100 % thresholds with when each was crossed, the highest one crossed said
// first (FQ98: each crossing with its time on S14); at 100 %, inference stopped
// since when, what stays (the form, catalog keyword search, every transaction: T69; indexing jobs
// wait) and when it resumes, all on the API's clock (T1). Read only: the limit is a server setting.
// Admin and finance read it (the contract's roles); the answer is picked field by field (T9).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session (F47).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { lastCrossed, monthWords, pickSpending, share, thresholdWords, usd } from "../../../../../src/ai.ts";
import { call, type AiSpendingBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("ai.budget.title") };

export default async function BudgetPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    call<AiSpendingBody>("getStudioAiBudget", {
      method: "get",
      path: "/v1/studio/ai/budget",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("ai.budget.section"), badge };

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused operation="getStudioAiBudget" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickSpending(result.data) : null;
  if (view === null) {
    return (
      <>
        <PageHead {...head} title={t("ai.budget.title")} />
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
          <Link className="link-button" href="/parametres/ia/budget" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = view.serverTime;
  const resumes = formatDateTime(view.resumesAt, { now });
  const crossed = lastCrossed(view);
  return (
    <>
      <PageHead {...head} title={t("ai.budget.title")}>
        <p className="secondary">{t("ai.budget.subtitle")}</p>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      {view.stopped ? (
        <StatusPanel tone="critical" title={t("ai.budget.stoppedTitle")} role="status" titleId="stopped">
          {view.stoppedAt === null ? null : (
            <p>{t("ai.budget.stoppedSince", { time: formatDateTime(view.stoppedAt, { now }) })}</p>
          )}
          <p>{t("ai.budget.resumes", { time: resumes })}</p>
          <p className="secondary">{t("ai.budget.kept")}</p>
        </StatusPanel>
      ) : null}
      {crossed === null ? null : (
        <CircleCard
          id="crossed"
          icon="warning"
          tone="warn"
          title={t("ai.budget.crossedTitle", {
            threshold: thresholdWords(crossed.threshold),
            time: formatDateTime(crossed.crossedAt, { now }),
          })}
        >
          <p>{t("ai.line.crossedBody")}</p>
        </CircleCard>
      )}
      <section className="card" aria-labelledby="month">
        <h2 id="month">{t("ai.budget.monthTitle", { month: monthWords(view.month) })}</h2>
        <dl className="figures">
          <div>
            <dt>{t("ai.budget.limit")}</dt>
            <dd>{usd(view.limitMicros)}</dd>
          </div>
          <div>
            <dt>{t("ai.budget.spent")}</dt>
            <dd>{usd(view.spentMicros)}</dd>
          </div>
          <div>
            <dt>{t("ai.budget.used")}</dt>
            <dd>{share(view.usedBasisPoints)}</dd>
          </div>
        </dl>
        {view.stopped ? null : <p className="secondary">{t("ai.budget.newMonth", { time: resumes })}</p>}
      </section>
      <section aria-labelledby="thresholds">
        <h2 id="thresholds">{t("ai.budget.thresholdsTitle")}</h2>
        <table className="datatable" role="table" aria-labelledby="thresholds">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("ai.budget.threshold")}
              </th>
              <th scope="col" role="columnheader">
                {t("ai.budget.crossed")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {view.thresholds.map((row) => (
              <tr key={row.threshold} role="row">
                <th scope="row" role="rowheader">
                  {thresholdWords(row.threshold)}
                </th>
                <td role="cell" data-label={t("ai.budget.crossed")}>
                  {row.crossedAt === null ? t("ai.budget.notCrossed") : formatDateTime(row.crossedAt, { now })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="recordgrid">
        <CircleCard id="alerts" icon="info" tone="neutral" title={t("ai.budget.alertsTitle")}>
          <p>{t("ai.budget.alerts")}</p>
        </CircleCard>
        <CircleCard id="setting" icon="lock" tone="neutral" title={t("ai.budget.settingTitle")}>
          <p>{t("ai.budget.setting")}</p>
        </CircleCard>
      </div>
    </>
  );
}
