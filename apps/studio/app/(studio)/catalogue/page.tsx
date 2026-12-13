// S02 / Variantes manquantes (handoff 3's F29, "Propositions et suggestions"; cat §6.1 to §6.3;
// FQ54, FQ55; spec §19; ux §19, §27): shops' proposals and buyers' suggestions in one queue, as
// listStudioCatalogSubmissions gives them, oldest first. Two filters as chips (Studio's queues'
// pattern; F29 draws selects): the state, of either source, and the source. Each row, F29's three
// columns: the product as its submitter named it and, when its duplicate group holds others, the
// group's count (Studio's alone, cat §6.2); the source, a shop's with its merchant, branch, condition
// and consent, a buyer's as "Suggestion acheteur" and nothing more, since the contract names no buyer
// (T13); the state and when it was sent. A row opens its own page (src/submissions.ts
// `submissionHref`), which lists its group: the contract has no group operation, so F29's "Examiner
// le groupe" opens the row's submission, and F29's text search isn't built (the operation takes no
// text). The two empty states ux §19 tells apart: "Aucun dossier à traiter" and "Aucun résultat
// pour ces filtres" with "Effacer les filtres". The time shown is the API's answer's (its Date
// header; T52). Pages follow the API's cursor (`?curseur=`). "Fusionner deux références" leads to
// the merge (./fusion/). An administrator's alone (spec §32): another role gets the refused state.
// A session the API no longer takes (401) is signed out at /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SubmissionPageBody } from "../../../src/api.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { t } from "../../../src/strings.ts";
import {
  conditionWord,
  cursorOf,
  filtersOf,
  groupWords,
  queueHref,
  queuePath,
  shopWords,
  SOURCES,
  statusWord,
  SUBMISSION_STATUSES,
  submissionHref,
  type Source,
  type SubmissionRow,
  type SubmissionStatus,
} from "../../../src/submissions.ts";
import { environmentBadge, viewerRoles } from "../../../src/viewer.ts";
import { Icon } from "../../icons.tsx";
import { PageHead } from "../head.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import { CatalogSections } from "./sections.tsx";

export const metadata: Metadata = { title: t("catalog.queue.title") };

/** The source's cell: a shop's merchant and branch, its condition and consent; a buyer's label
 * alone (T13). */
function SourceCell({ item }: { readonly item: SubmissionRow }) {
  if (item.source === "buyer") return <span className="strong">{t("catalog.queue.sourceBuyer")}</span>;
  return (
    <>
      <span className="strong">{t("catalog.queue.sourceShop")}</span>
      <span className="cell-line">{shopWords(item.merchant.business_name, item.branch)}</span>
      <span className="secondary cell-line">
        {`${conditionWord(item.condition)}\u00A0· ${t(item.consent ? "catalog.queue.consent" : "catalog.queue.noConsent")}`}
      </span>
    </>
  );
}

export default async function SubmissionQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filters = filtersOf(params);
  const cursor = cursorOf(params["curseur"]);
  const [result, roles, badge] = await Promise.all([
    call<SubmissionPageBody>("listStudioCatalogSubmissions", {
      method: "get",
      path: queuePath(filters, cursor),
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const title = t("catalog.queue.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation="listStudioCatalogSubmissions"
          scope="page"
          roles={roles}
          reference={result.error.request_id}
        />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <StatusPanel tone="critical" title={t("catalog.queue.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <div className="actions-row">
            <Link className="link-button" href={queueHref(filters, cursor)} prefetch={false}>
              {t("common.retry")}
            </Link>
            {cursor === null ? null : (
              // A page the API can no longer find (its cursor refused) has the queue's start as its way out.
              <Link className="link-button" href={queueHref(filters)} prefetch={false}>
                {t("catalog.queue.first")}
              </Link>
            )}
          </div>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.answeredAt;
  const refreshed =
    answeredAt === undefined ? null : t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) });
  const { items, next_cursor: next } = result.data;
  const when = (at: string) => formatDateTime(at, { now: answeredAt ?? at });
  const filtered = filters.status !== null || filters.source !== null;
  const filterWords = [
    filters.status === null ? null : statusWord(filters.status),
    filters.source === null ? null : t(`catalog.queue.sourceFilter.${filters.source}`),
  ].filter((word) => word !== null);
  const chip = (on: boolean, href: string, label: string, key: string) => (
    <li key={key}>
      <Link className="chip" href={href} prefetch={false} aria-current={on ? "page" : undefined}>
        {on ? <Icon name="check" /> : null}
        {label}
      </Link>
    </li>
  );
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        <p className="secondary">{t("catalog.queue.lead")}</p>
        {refreshed === null || items.length === 0 ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <CatalogSections current="proposals" />
      <nav aria-labelledby="by-state" className="filter-set">
        <p id="by-state" className="secondary">
          {t("catalog.queue.filters")}
        </p>
        <ul className="chips">
          {[null, ...SUBMISSION_STATUSES].map((status: SubmissionStatus | null) =>
            chip(
              status === filters.status,
              queueHref({ ...filters, status }),
              status === null ? t("catalog.queue.all") : statusWord(status),
              status ?? "all",
            ),
          )}
        </ul>
      </nav>
      <nav aria-labelledby="by-source" className="filter-set">
        <p id="by-source" className="secondary">
          {t("catalog.queue.sources")}
        </p>
        <ul className="chips">
          {[null, ...SOURCES].map((source: Source | null) =>
            chip(
              source === filters.source,
              queueHref({ ...filters, source }),
              source === null ? t("catalog.queue.allSources") : t(`catalog.queue.sourceFilter.${source}`),
              source ?? "all",
            ),
          )}
        </ul>
      </nav>
      {items.length === 0 ? (
        // Past the first page with no filter, the queue emptied since: nothing to clear (F37).
        !filtered ? (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="check" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("catalog.queue.emptyTitle")}
              </h2>
            </div>
            <p>{t("catalog.queue.empty")}</p>
            {refreshed === null ? null : <p className="secondary">{refreshed}</p>}
            <Link className="link-button" href="/catalogue" prefetch={false}>
              {t("catalog.queue.refresh")}
              <Icon name="chevron" />
            </Link>
          </section>
        ) : (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="filter" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("catalog.queue.filteredTitle")}
              </h2>
            </div>
            <p>{t("catalog.queue.filtered")}</p>
            {refreshed === null ? null : <p className="secondary">{refreshed}</p>}
            <Link className="link-button" href="/catalogue" prefetch={false}>
              {t("catalog.queue.clear")}
              <Icon name="chevron" />
            </Link>
          </section>
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <table className="datatable" role="table">
          <caption className="visually-hidden">
            {filterWords.length === 0
              ? t("catalog.queue.caption")
              : t("catalog.queue.captionFiltered", { filters: filterWords.join(", ") })}
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              {(["product", "source", "status"] as const).map((column) => (
                <th key={column} scope="col" role="columnheader">
                  {t(`catalog.queue.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((item) => {
              const group = groupWords(item.duplicates);
              return (
                <tr key={`${item.source}:${item.id}`} role="row">
                  <th scope="row" role="rowheader">
                    <Link className="link-button" href={submissionHref(item, filters)} prefetch={false}>
                      {item.product_name}
                    </Link>
                    {group === null ? null : <span className="secondary cell-line">{group}</span>}
                  </th>
                  <td role="cell" data-label={t("catalog.queue.source")}>
                    <SourceCell item={item} />
                  </td>
                  <td role="cell" data-label={t("catalog.queue.status")}>
                    <span className="strong">{statusWord(item.status)}</span>
                    <span className="secondary cell-line">{when(item.created_at)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="notice">{t("catalog.queue.privacy")}</p>
      {next === undefined && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("catalog.queue.pages")}>
          {next === undefined ? null : (
            <Link className="link-button" href={queueHref(filters, next)} prefetch={false}>
              {t("catalog.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(filters)} prefetch={false}>
              {t("catalog.queue.first")}
            </Link>
          )}
        </nav>
      )}
      <section className="card" aria-labelledby="merge">
        <h2 id="merge">{t("catalog.queue.mergeTitle")}</h2>
        <p>{t("catalog.queue.mergeBody")}</p>
        <Link className="link-button" href="/catalogue/fusion" prefetch={false}>
          {t("catalog.queue.merge")}
          <Icon name="chevron" />
        </Link>
      </section>
    </>
  );
}
