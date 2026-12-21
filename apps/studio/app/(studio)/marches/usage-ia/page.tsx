// S13 / IA / Vue d'ensemble and its empty state (ai §3, §17; cat §13.3; T67, T68; FQ59, FQ95), under
// Marchés, built from handoff 4's part 2 (F11 to F13): the AI's use over a period chosen among the
// API's (./../period.tsx, at the title's right), its days from its start to its end excluded. F11's
// summary of the whole period on its forest edge, then its dense tables by mode (or the catalog's
// indexing) and by model, one under the other (globals.css says why), each measure a row: requests,
// tokens in and out, speech transcribed, the cache's share, latency (median and P95), errors, answers
// rejected at validation and cost, in US dollars from whole micro-dollars, never converted (FQ95);
// below 960 points, F12's cards, one a mode or a model. The test adapter's use stands apart, at no
// cost, outside every figure above it; a period with only it says no provider was called. Every figure
// is the API's: Studio sums, divides and averages nothing (the plan's section 3, after T67), and the
// rows the tables already count stay on its server. Aggregates only: never a search, a transcript, a
// budget or a person (T68), and each field is picked (T9).
// Admin and finance read it (the contract's roles); a session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks (403) shows the refused state, keeping the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { providerWords, usd } from "../../../../src/ai.ts";
import { call, type AiUsageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { t } from "../../../../src/strings.ts";
import {
  MEASURES,
  measureLabel,
  measureWords,
  usageModeWords,
  periodDays,
  periodOf,
  pickUsage,
  summaryWords,
  counted,
  usedAny,
  type ModelUsage,
  type ModeUsage,
  type UsageFigures,
  type UsageView,
} from "../../../../src/usage.ts";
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
        <PageHead {...head} title={t("usage.ai.title")}>
          <PeriodChoice action={HERE} period={period} />
        </PageHead>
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
      <PageHead {...head} title={t("usage.ai.title")}>
        <p className="secondary">
          {period === "today"
            ? t("usage.ai.today", { day: periodDays(view.from, view.to) })
            : periodDays(view.from, view.to)}
        </p>
        <p className="secondary">{refreshed}</p>
        <PeriodChoice action={HERE} period={period} />
      </PageHead>
      {!usedAny(view) ? (
        <CircleCard id="empty" icon="list" tone="neutral" title={t("usage.ai.emptyTitle")}>
          <p>{t("usage.ai.empty")}</p>
        </CircleCard>
      ) : (
        <>
          {live ? (
            <>
              <Summary view={view} />
              <div className="usage-tables">
                <ByMode items={view.byMode} />
                <ByModel items={view.byModel} />
              </div>
            </>
          ) : (
            <StatusPanel tone="neutral" title={t("usage.ai.testOnlyTitle")} role="status" titleId="test-only">
              <p>{t("usage.ai.testOnly")}</p>
            </StatusPanel>
          )}
          {view.testAdapter === null ? null : <TestAdapter figures={view.testAdapter} apart={live} />}
        </>
      )}
    </>
  );
}

/** F11's summary: the whole period, the test adapter's apart. */
function Summary({ view }: { readonly view: UsageView }) {
  const words = summaryWords(view.total);
  return (
    <section className="usage-summary" aria-labelledby="summary">
      <h2 id="summary" className="visually-hidden">
        {t("usage.ai.summaryTitle")}
      </h2>
      <p className="strong">{words.head}</p>
      <p className="secondary">{words.line}</p>
      <p className="secondary">{words.counts}</p>
    </section>
  );
}

/** One column (wide) or one card (narrow) per mode, the catalog's indexing last, as the API orders them. */
function ByMode({ items }: { readonly items: readonly ModeUsage[] }) {
  const columns = items.map((item) => ({
    key: item.mode ?? "indexing",
    head: <span>{usageModeWords(item.mode)}</span>,
    title: usageModeWords(item.mode),
    note: null,
    figures: item,
  }));
  return (
    <Measures id="by-mode" title={t("usage.ai.byModeTitle")} caption={t("usage.ai.byModeCaption")} columns={columns} />
  );
}

/** One column (wide) or one card (narrow) per live model, by role, then provider and model. */
function ByModel({ items }: { readonly items: readonly ModelUsage[] }) {
  const columns = items.map((item) => ({
    key: `${item.role} ${item.provider} ${item.model}`,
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
    title: item.model,
    note: `${t(`ai.role.${item.role}`)} · ${providerWords(item.provider)}`,
    figures: item,
  }));
  return (
    <Measures
      id="by-model"
      title={t("usage.ai.byModelTitle")}
      caption={t("usage.ai.byModelCaption")}
      columns={columns}
    />
  );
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

/** The test adapter's measures under its head, which already says its requests and cost. */
const TEST_MEASURES = MEASURES.filter((measure) => measure !== "requests" && measure !== "cost");

interface Column {
  readonly key: string;
  readonly head: ReactNode;
  readonly title: string;
  readonly note: string | null;
  readonly figures: UsageFigures & { readonly cacheShare: number | null };
}

/** F11's table, a measure a row and a column each, from 960 points; F12's cards below. */
function Measures({
  id,
  title,
  caption,
  columns,
}: {
  readonly id: string;
  readonly title: string;
  readonly caption: string;
  readonly columns: readonly Column[];
}) {
  return (
    <section className="stack" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <table className="datatable usage-wide">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t("usage.ai.measure.label")}</th>
            {columns.map((column) => (
              <th scope="col" key={column.key}>
                {column.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MEASURES.map((measure) => (
            <tr key={measure}>
              <th scope="row">{t(measureLabel(measure))}</th>
              {columns.map((column) => (
                <td key={column.key}>{measureWords(measure, column.figures)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="tiles usage-narrow">
        {columns.map((column) => (
          <li className="card tile" key={column.key}>
            <h3 translate={column.note === null ? undefined : "no"}>{column.title}</h3>
            {column.note === null ? null : <p className="secondary">{column.note}</p>}
            <dl className="rows">
              {MEASURES.map((measure) => (
                <div className="row" key={measure}>
                  <dt>{t(measureLabel(measure))}</dt>
                  <dd>{measureWords(measure, column.figures)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The test adapter's use, apart from every figure above: F11's strip (its name, its requests and cost,
 * what it is, on one line), and F12's card below 960 points; its other measures under it at every
 * width, which F11's strip leaves out. `apart`: a total stands above it, which it isn't in. */
function TestAdapter({ figures, apart }: { readonly figures: UsageFigures; readonly apart: boolean }) {
  return (
    <section className="card usage-test" aria-labelledby="test-adapter">
      <div className="usage-test-line">
        <h2 id="test-adapter">{t("usage.ai.testTitle")}</h2>
        <p>
          {t("usage.ai.testHead", { requests: counted("requests", figures.requests), cost: usd(figures.costMicros) })}
        </p>
        <p className="secondary">{t(apart ? "usage.ai.testNote" : "usage.ai.testNoteAlone")}</p>
      </div>
      <dl className="rows">
        {TEST_MEASURES.map((measure) => (
          <div className="row" key={measure}>
            <dt>{t(measureLabel(measure))}</dt>
            <dd>{measureWords(measure, figures)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
