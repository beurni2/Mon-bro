// S13 / IA / Vue d'ensemble and its empty state (ai §3, §17; cat §13.3; T67, T68; FQ59, FQ95), under
// Marchés, built while handoff 4's part 2 waits for its check, following its F11 to F13 where the
// contract allows: the AI's use over a period chosen among the API's (./../period.tsx), one card per
// row the API counts (a mode, or the catalog's indexing, with its role, provider and model): requests,
// tokens in and out, speech transcribed, answers from the cache, latency (median and P95), errors,
// answers rejected at validation and cost, in US dollars from whole micro-dollars, never converted
// (FQ95). The test adapter's rows come last, labelled, at no cost; a period with only them says no
// provider was called. Studio sums, divides and averages nothing (the plan's section 3, after T67):
// the contract gives rows, not F11's totals by mode and by model, nor its cache share, so the page
// shows none of them, and cards stand for F11's tables, since the rows the API sends are as many as
// it counts. Each card lists the measures in one order, its note after them, so a row of cards
// reads across. Aggregates only: never a search, a transcript, a budget or a person (T68), and each
// field is picked (T9).
// Admin and finance read it (the contract's roles); a session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks (403) shows the refused state, keeping the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { providerWords } from "../../../../src/ai.ts";
import { call, type AiUsageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { t } from "../../../../src/strings.ts";
import { periodOf, pickUsage, usageMeasures, usageTitle, type UsageRow } from "../../../../src/usage.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { PeriodChoice } from "../period.tsx";

export const metadata: Metadata = { title: t("usage.ai.title") };

const HERE = "/marches/usage-ia";

export default async function UsagePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const period = periodOf((await searchParams)["periode"]);
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    call<AiUsageBody>("getStudioAiUsage", {
      method: "get",
      path: `/v1/studio/ai/usage?${new URLSearchParams({ period }).toString()}`,
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("usage.section"), badge };
  const here = `${HERE}?${new URLSearchParams({ periode: period }).toString()}`;

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused operation="getStudioAiUsage" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickUsage(result.data, period) : null;
  if (view === null) {
    return (
      <>
        <PageHead {...head} title={t("usage.ai.title")} />
        <PeriodChoice action={HERE} period={period} />
        <StatusPanel tone="critical" title={t("usage.ai.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={here} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = view.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  return (
    <>
      <PageHead {...head} title={t("usage.ai.title")}>
        <p className="secondary">
          {t("usage.ai.range", { from: formatDateTime(view.from, { now }), to: formatDateTime(view.to, { now }) })}
        </p>
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <PeriodChoice action={HERE} period={period} />
      {view.rows.length === 0 ? (
        <CircleCard id="empty" icon="info" tone="neutral" title={t("usage.ai.emptyTitle")}>
          <p>{t("usage.ai.empty")}</p>
        </CircleCard>
      ) : (
        <>
          {view.testOnly ? (
            <StatusPanel tone="neutral" title={t("usage.ai.testOnlyTitle")} role="status" titleId="test-only">
              <p>{t("usage.ai.testOnly")}</p>
            </StatusPanel>
          ) : null}
          <section aria-labelledby="rows" className="stack">
            <h2 id="rows">{t("usage.ai.rowsTitle")}</h2>
            <p className="secondary">{t("usage.ai.intro")}</p>
            <ul className="tiles">
              {view.rows.map((row) => (
                <UsageCard key={`${row.mode ?? ""} ${row.role} ${row.provider} ${row.model}`} row={row} />
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

/** One row the API counts: its mode (or the indexing) and role, its provider and model (none for the
 * test adapter, whose "fake" says nothing more), then its measures. */
function UsageCard({ row }: { readonly row: UsageRow }) {
  const test = row.provider === "fake";
  return (
    <li className={test ? "card tile neutral" : "card tile"}>
      <h3>{usageTitle(row)}</h3>
      <p className="secondary">{providerWords(row.provider)}</p>
      {test ? null : (
        <p className="secondary model-name" translate="no">
          <span className="visually-hidden">{t("usage.ai.model")} </span>
          {row.model}
        </p>
      )}
      <dl className="rows">
        {usageMeasures(row).map(({ label, value }) => (
          <div className="row" key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {test ? <p>{t("usage.ai.testRow")}</p> : null}
    </li>
  );
}
