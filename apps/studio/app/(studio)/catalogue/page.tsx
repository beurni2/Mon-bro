// S02 / Propositions: the catalog's proposals (spec §6, §19; ux §19, §27; M07), oldest waiting first,
// as the contract gives them, built from handoff 2's F37 and handoff 1's F50 table: a filter per
// status (the contract filters by one status at a time; FQ34's words), each proposal with its
// product, its shop and when it came, and the two empty states ux §19 tells apart: "Aucun dossier à
// traiter" (F37) and "Aucun résultat pour ces filtres" with "Effacer les filtres". The time shown is
// the API's answer's (its Date header: the page carries no server_time; T52). Pages follow the API's
// cursor (`?curseur=`), opaque to Studio. A proposal's link carries the filter (`?file=`), which its
// "Revenir à la file" keeps (ux §19: preserve queue filters on Back). "Fusionner deux références"
// leads to the merge (./fusion/). The proposals are an administrator's (spec §32): another role gets
// the refused state, and the rail shows them no Catalogue.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ProposalPageBody } from "../../../src/api.ts";
import { STATUSES, proposedLine, statusOf, type ProposalStatus } from "../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { t } from "../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../src/viewer.ts";
import { Icon } from "../../icons.tsx";
import { PageHead } from "../head.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import { CatalogSections } from "./sections.tsx";

export const metadata: Metadata = { title: t("catalog.queue.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The queue's address for a filter and a page. */
function queueHref(status: ProposalStatus | null, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (status !== null) query.set("statut", status);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/catalogue" : `/catalogue?${text}`;
}

export default async function ProposalQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const status = statusOf(params["statut"]);
  const cursor = cursorOf(params["curseur"]);
  const query = new URLSearchParams();
  if (status !== null) query.set("status", status);
  if (cursor !== null) query.set("cursor", cursor);
  const [result, roles, badge] = await Promise.all([
    call<ProposalPageBody>("listStudioCatalogProposals", {
      method: "get",
      path: `/v1/studio/catalog-proposals${query.size === 0 ? "" : `?${query.toString()}`}`,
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
          operation="listStudioCatalogProposals"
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
          <Link className="link-button" href={queueHref(status, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.answeredAt;
  const refreshed =
    answeredAt === undefined ? null : t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) });
  const { items, next_cursor: next } = result.data;
  const when = (at: string) => formatDateTime(at, { now: answeredAt ?? at });
  const statusWord = (s: ProposalStatus) => t(`catalog.status.${s}`);
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        {refreshed === null || items.length === 0 ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <CatalogSections current="proposals" />
      <nav aria-label={t("catalog.queue.filters")}>
        <ul className="chips">
          {[null, ...STATUSES].map((choice) => {
            const on = choice === status;
            return (
              <li key={choice ?? "all"}>
                <Link className="chip" href={queueHref(choice)} prefetch={false} aria-current={on ? "page" : undefined}>
                  {on ? <Icon name="check" /> : null}
                  {choice === null ? t("catalog.queue.all") : statusWord(choice)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {items.length === 0 ? (
        status === null ? (
          // F37: the empty queue, apart from no results (spec §22), with the time and a refresh.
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
            {status === null
              ? t("catalog.queue.caption")
              : t("catalog.queue.captionFiltered", { status: statusWord(status) })}
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("catalog.queue.product")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.queue.shop")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.queue.status")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.queue.received")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((item) => (
              <tr key={item.id} role="row">
                <th scope="row" role="rowheader">
                  <Link
                    className="link-button"
                    href={`/catalogue/${encodeURIComponent(item.id)}${status === null ? "" : `?file=${status}`}`}
                    prefetch={false}
                  >
                    {item.proposed.product_name}
                  </Link>
                  <span className="secondary cell-line">{proposedLine(item.proposed)}</span>
                </th>
                <td role="cell" data-label={t("catalog.queue.shop")}>
                  {t("catalog.proposal.shop", { name: item.branch.name, zone: item.branch.zone.name })}
                </td>
                <td role="cell" data-label={t("catalog.queue.status")}>
                  {statusWord(item.status)}
                </td>
                <td role="cell" data-label={t("catalog.queue.received")}>
                  {when(item.created_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {next === undefined && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("catalog.queue.pages")}>
          {next === undefined ? null : (
            <Link className="link-button" href={queueHref(status, next)} prefetch={false}>
              {t("catalog.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(status)} prefetch={false}>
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
