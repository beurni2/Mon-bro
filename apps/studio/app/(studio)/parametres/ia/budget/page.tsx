// S14 / IA / Budget and Budget atteint (ai §15.3; FQ63, FQ95, FQ98), built from handoff 4's part 2
// (F08 to F10). Below the limit (F08, F09): the month's limit and what is spent, the share used with
// its bar, as the API counts them (T67), in US dollars from whole micro-dollars, never converted
// (FQ95); the 50, 80 and 100 % thresholds, each crossed or not and when (FQ98: each crossing with its
// time on S14), then the highest one crossed. At 100 % (F10): inference stopped since when, the
// workflows it stops, what stays (the form, catalog keyword search, every transaction: T69; indexing
// jobs wait) and when it resumes, all on the API's clock (T1), with the way to the switches for whoever
// may read them. Read only: the limit is a server setting.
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
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { AI_FEATURES } from "../../../../../src/switches.ts";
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
  const month = monthWords(view.month);
  const refreshed = <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>;

  // FQ98: each threshold crossed with its time, on this page, at the stop too.
  const thresholds = (
    <section aria-labelledby="thresholds">
      <h2 id="thresholds">{t("ai.budget.thresholdsTitle")}</h2>
      <table className="datatable cards" role="table" aria-labelledby="thresholds">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              {t("ai.budget.threshold")}
            </th>
            <th scope="col" role="columnheader">
              {t("ai.budget.state")}
            </th>
            <th scope="col" role="columnheader">
              {t("ai.budget.crossedOn")}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {view.thresholds.map((row) => (
            <tr key={row.threshold} role="row">
              <th scope="row" role="rowheader">
                {thresholdWords(row.threshold)}
              </th>
              <td role="cell">
                <span className="badge">
                  {t(row.crossedAt === null ? "ai.budget.notCrossed" : "ai.budget.crossed")}
                </span>
              </td>
              <td role="cell">{row.crossedAt === null ? null : formatDateTime(row.crossedAt, { now })}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="secondary">{t("ai.budget.alerts")}</p>
    </section>
  );

  if (view.stopped) {
    // F10: what the stop does and until when, in place of the month's figures.
    const reached = view.thresholds.find((row) => row.threshold === 100)?.crossedAt ?? null;
    return (
      <>
        <PageHead {...head} title={t("ai.budget.title")}>
          <p className="secondary">
            {t("ai.budget.stoppedLine", { month, spent: usd(view.spentMicros), limit: usd(view.limitMicros) })}
          </p>
          {refreshed}
          {/* The workflows' switches, for whoever may read them (admin; not finance). */}
          {roles === null || allows(roles, "listFeatureSwitches") ? (
            <Link className="secondary-button head-action" href="/parametres/interrupteurs#feature-ai" prefetch={false}>
              {t("ai.budget.switchesLink")}
            </Link>
          ) : null}
        </PageHead>
        <div className="recordgrid">
          <div className="stack">
            <CircleCard id="stopped" icon="lock" tone="warn" title={t("ai.budget.stoppedTitle")}>
              {view.stoppedAt === null ? null : (
                <p>{t("ai.budget.stoppedSince", { time: formatDateTime(view.stoppedAt, { now }) })}</p>
              )}
              {reached === null ? null : (
                <p className="secondary">
                  {t("ai.budget.crossedTitle", {
                    threshold: thresholdWords(100),
                    time: formatDateTime(reached, { now }),
                  })}
                </p>
              )}
            </CircleCard>
            <section className="card" aria-labelledby="concerned">
              <h2 id="concerned">{t("ai.budget.concernedTitle")}</h2>
              <ul className="plain-list">
                {AI_FEATURES.map((key) => (
                  <li key={key}>{t(`switches.feature.${key}`)}</li>
                ))}
              </ul>
            </section>
          </div>
          <div className="stack">
            <section className="card" aria-labelledby="kept">
              <h2 id="kept">{t("ai.budget.keptTitle")}</h2>
              <p>{t("ai.budget.kept")}</p>
            </section>
            <section className="card" aria-labelledby="resumes">
              <h2 id="resumes">{t("ai.budget.resumesTitle")}</h2>
              <p>{t("ai.budget.resumes", { time: resumes })}</p>
              <p className="secondary">{t("ai.budget.resumesNote")}</p>
            </section>
          </div>
        </div>
        {thresholds}
      </>
    );
  }

  return (
    <>
      <PageHead {...head} title={t("ai.budget.title")}>
        <p className="secondary">{t("ai.budget.subtitle")}</p>
        {refreshed}
      </PageHead>
      <section className="card" aria-labelledby="month">
        <h2 id="month" className="card-lead">
          {t("ai.budget.monthTitle", { month })}
        </h2>
        <dl className="budget-figures">
          <div>
            <dt>{t("ai.budget.limit")}</dt>
            <dd className="amount">{usd(view.limitMicros)}</dd>
          </div>
          <div>
            <dt>{t("ai.budget.spent")}</dt>
            <dd className="amount">{usd(view.spentMicros)}</dd>
          </div>
        </dl>
        <p id="used" className="strong">
          {t("ai.budget.usedLine", { share: share(view.usedBasisPoints) })}
        </p>
        {/* The bar repeats the share in its words; the browser holds a share past the limit at full. */}
        <progress className="progress" max={10_000} value={view.usedBasisPoints} aria-labelledby="used" />
        <p className="secondary">{t("ai.budget.setting")}</p>
        <p className="secondary">{t("ai.budget.newMonth", { time: resumes })}</p>
      </section>
      {thresholds}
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
          {/* 100 % crossed before the API's stop: what it does, not what it will do. */}
          <p>{t(crossed.threshold === 100 ? "ai.line.reachedBody" : "ai.line.crossedBody")}</p>
        </CircleCard>
      )}
    </>
  );
}
