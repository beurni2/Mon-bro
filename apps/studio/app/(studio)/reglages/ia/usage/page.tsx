// S13 / Usage IA (ai §3, §17; cat §13.3; studio §10.4; T67, T68; FQ59, FQ95): the AI's use over a period
// chosen among the API's (../../../period.tsx), its days from its start to its end excluded. One table by
// mode, the whole period first, then one by model, each measure a row: requests, cost in US dollars from
// whole micro-dollars, never converted (FQ95), errors, answers rejected at validation, latency, the cache's
// share, tokens and speech transcribed. The test adapter's use stands apart, at no cost, outside every
// figure above it. Every figure is the API's: Studio sums, divides and averages nothing (T67), and the rows
// the tables already count stay on its server. Aggregates only: never a search, a transcript, a budget or a
// person (T68), and each field is picked (T9).
// Admin and finance read it (the contract's roles); a session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks (403) shows the refused state, keeping the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { providerWords } from "../../../../../src/ai.ts";
import { call, type AiUsageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/page-strings.ts";
import {
  MEASURES,
  measureLabel,
  measureWords,
  usageModeWords,
  periodDays,
  periodOf,
  pickUsage,
  usedAny,
  type ModelUsage,
  type UsageFigures,
  type UsageView,
} from "../../../../../src/usage.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { PeriodChoice } from "../../../period.tsx";

export const metadata: Metadata = { title: t("usage.ai.title") };

const HERE = "/reglages/ia/usage";

export default async function UsagePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const period = periodOf((await searchParams)["periode"]);
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<AiUsageBody>("getStudioAiUsage", {
      method: "get",
      path: `/v1/studio/ai/usage?${new URLSearchParams({ period }).toString()}`,
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);
  const here = `${HERE}?${new URLSearchParams({ periode: period }).toString()}`;

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioAiUsage" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickUsage(result.data, period) : null;
  if (view === null) {
    return (
      <>
        <PageHead title={t("usage.ai.title")} />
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
  const live = view.total.requests > 0 || view.total.cacheHits > 0;
  return (
    <>
      <PageHead title={t("usage.ai.title")}>
        <p className="secondary">
          {period === "today"
            ? t("usage.ai.today", { day: periodDays(view.from, view.to) })
            : periodDays(view.from, view.to)}
        </p>
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <PeriodChoice action={HERE} period={period} />
      {!usedAny(view) ? (
        <Empty title={t("usage.ai.emptyTitle")} words={t("usage.ai.empty")} />
      ) : (
        <>
          {live ? (
            <>
              <ByMode view={view} />
              <ByModel items={view.byModel} />
            </>
          ) : null}
          {view.testAdapter === null ? null : <TestAdapter figures={view.testAdapter} apart={live} />}
        </>
      )}
    </>
  );
}

/** The whole period, then a column per mode, the catalog's indexing last, as the API orders them. */
function ByMode({ view }: { readonly view: UsageView }) {
  const columns: readonly Column[] = [
    { key: "total", title: t("usage.ai.total"), figures: view.total },
    ...view.byMode.map((item) => ({
      key: item.mode ?? "indexing",
      title: usageModeWords(item.mode),
      figures: item,
    })),
  ];
  return <Measures id="by-mode" title={t("usage.ai.byModeTitle")} columns={columns} />;
}

/** A column per live model, by role, then provider and model. */
function ByModel({ items }: { readonly items: readonly ModelUsage[] }) {
  const columns = items.map((item) => ({
    key: `${item.role} ${item.provider} ${item.model}`,
    title: item.model,
    head: (
      <>
        <span className="model-name" translate="no">
          <PathWords name={item.model} />
        </span>
        <span className="cell-line secondary">
          {t(`ai.role.${item.role}`)} · {providerWords(item.provider)}
        </span>
      </>
    ),
    figures: item,
  }));
  return <Measures id="by-model" title={t("usage.ai.byModelTitle")} columns={columns} />;
}

/** A provider's model name ("@cf/google/embeddinggemma-2"), free to break after each slash first, so
 * a narrow column splits it between its parts rather than inside a word (globals.css breaks it anywhere
 * only past that). */
function PathWords({ name }: { readonly name: string }) {
  const parts = name.split("/");
  return parts.map((part, index) => (
    <Fragment key={index}>
      {part}
      {index < parts.length - 1 ? (
        <>
          /<wbr />
        </>
      ) : null}
    </Fragment>
  ));
}

interface Column {
  readonly key: string;
  readonly title: string;
  /** The column's head, when it says more than its title. */
  readonly head?: ReactNode;
  readonly figures: UsageFigures & { readonly cacheShare: number | null };
}

/** A measure a row, a figure a column; below 1024 points, each measure with its figures under it. */
function Measures({
  id,
  title,
  columns,
}: {
  readonly id: string;
  readonly title: string;
  readonly columns: readonly Column[];
}) {
  return (
    <section className="stack" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <table className="datatable worklist measures" role="table" aria-labelledby={id}>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              {t("usage.ai.measure.label")}
            </th>
            {columns.map((column) => (
              <th scope="col" role="columnheader" key={column.key}>
                {column.head ?? column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {MEASURES.map((measure) => (
            <tr key={measure} role="row">
              <th scope="row" role="rowheader">
                {t(measureLabel(measure))}
              </th>
              {columns.map((column) => (
                <td key={column.key} role="cell" className="figure" data-label={column.title}>
                  {measureWords(measure, column.figures)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The test adapter's use, apart from every figure above. `apart`: a total stands above it, which it
 * isn't in. */
function TestAdapter({ figures, apart }: { readonly figures: UsageFigures; readonly apart: boolean }) {
  return (
    <section className="stack" aria-labelledby="test-adapter">
      <h2 id="test-adapter">{t("usage.ai.testTitle")}</h2>
      <p>{t(apart ? "usage.ai.testApart" : "usage.ai.testAlone")}</p>
      <Facts
        facts={MEASURES.map((measure) => ({
          label: t(measureLabel(measure)),
          value: measureWords(measure, figures),
          figure: true,
        }))}
      />
    </section>
  );
}
