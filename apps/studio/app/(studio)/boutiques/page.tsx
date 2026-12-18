// S03 / Vérifications: the verification queue (spec §19; ux §19, §27), oldest waiting first, as the
// contract gives it, built from handoff 2's F38 and F50's table: a filter per status (the contract
// filters by one status at a time), each dossier with its status, its branches, its documents and
// when it was received, and the two empty states ux §19 tells apart: "Aucun dossier à traiter" and
// "Aucun résultat pour ces filtres" with "Effacer les filtres" (F38). The time shown is the API's
// answer's (its Date header: the page carries no server_time; T52). Pages follow the API's cursor
// (`?curseur=`), opaque to Studio. A dossier's link carries the filter (`?file=`), which its "Revenir
// à la file" keeps (ux §19: preserve queue filters on Back).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type VerificationPageBody } from "../../../src/api.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { t } from "../../../src/strings.ts";
import { STATUSES, statusOf, type VerificationStatus } from "../../../src/verification.ts";
import { environmentBadge, viewerRoles } from "../../../src/viewer.ts";
import { Icon } from "../../icons.tsx";
import { PageHead } from "../head.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";

export const metadata: Metadata = { title: t("verification.queue.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The queue's address for a filter and a page. */
function queueHref(status: VerificationStatus | null, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (status !== null) query.set("statut", status);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/boutiques" : `/boutiques?${text}`;
}

export default async function VerificationQueuePage({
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
    call<VerificationPageBody>("listStudioVerifications", {
      method: "get",
      path: `/v1/studio/verifications${query.size === 0 ? "" : `?${query.toString()}`}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("verification.section");
  const title = t("verification.queue.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioVerifications" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <StatusPanel tone="critical" title={t("verification.queue.unavailableTitle")} role="alert">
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
  const statusWord = (s: VerificationStatus) => t(`verification.status.${s}`);
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        {refreshed === null || items.length === 0 ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <nav aria-label={t("verification.queue.filters")}>
        <ul className="chips">
          {[null, ...STATUSES].map((choice) => {
            const on = choice === status;
            return (
              <li key={choice ?? "all"}>
                <Link className="chip" href={queueHref(choice)} prefetch={false} aria-current={on ? "page" : undefined}>
                  {on ? <Icon name="check" /> : null}
                  {choice === null ? t("verification.queue.all") : statusWord(choice)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {items.length === 0 ? (
        status === null && cursor === null ? (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="check" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("verification.queue.emptyTitle")}
              </h2>
            </div>
            <p>{t("verification.queue.empty")}</p>
            {refreshed === null ? null : <p className="secondary">{refreshed}</p>}
          </section>
        ) : (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="filter" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("verification.queue.filteredTitle")}
              </h2>
            </div>
            <p>{t("verification.queue.filtered")}</p>
            {refreshed === null ? null : <p className="secondary">{refreshed}</p>}
            <Link className="link-button" href="/boutiques" prefetch={false}>
              {t("verification.queue.clear")}
              <Icon name="chevron" />
            </Link>
          </section>
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <>
          <table className="datatable verification-queue" role="table">
            <caption className="visually-hidden">
              {status === null
                ? t("verification.queue.caption")
                : t("verification.queue.captionFiltered", { status: statusWord(status) })}
            </caption>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {t("verification.queue.dossierAndBranches")}
                </th>
                <th scope="col" role="columnheader">
                  {t("verification.queue.stateAndDocuments")}
                </th>
                <th scope="col" role="columnheader">
                  {t("verification.queue.arrivalAndAction")}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {items.map((item) => (
                <tr key={item.id} role="row">
                  <th scope="row" role="rowheader">
                    <span className="strong">{item.merchant.business_name}</span>
                    <span className="cell-line">
                      {t(
                        item.branch_count <= 1 ? "verification.queue.branchesOne" : "verification.queue.branchesMany",
                        {
                          count: String(item.branch_count),
                        },
                      )}
                    </span>
                  </th>
                  <td role="cell" data-label={t("verification.queue.stateAndDocuments")}>
                    <span className="badge">{statusWord(item.status)}</span>
                    <span className="cell-line">
                      {t(
                        item.document_count > 1
                          ? "verification.queue.documentsMany"
                          : "verification.queue.documentsOne",
                        { count: String(item.document_count) },
                      )}
                    </span>
                  </td>
                  <td role="cell" data-label={t("verification.queue.arrivalAndAction")}>
                    <span className="cell-line">
                      {item.submitted_at === undefined ? t("verification.queue.notSent") : when(item.submitted_at)}
                    </span>
                    <Link
                      className="secondary-button"
                      href={`/boutiques/${encodeURIComponent(item.id)}${status === null ? "" : `?file=${status}`}`}
                      prefetch={false}
                    >
                      {t("verification.queue.open")}
                      <span className="visually-hidden">
                        {" "}
                        {t("verification.queue.openWhich", { name: item.merchant.business_name })}
                      </span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="notice inline-icon">
            <Icon name="info" />
            <span>{t("verification.queue.note")}</span>
          </p>
        </>
      )}
      {next === undefined && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("verification.queue.pages")}>
          {next === undefined ? null : (
            <Link className="link-button" href={queueHref(status, next)} prefetch={false}>
              {t("verification.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(status)} prefetch={false}>
              {t("verification.queue.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
