// S04 / Messages signalés: the reported messages' queue (spec §19; ux §19; T9, T13), built from
// S04 / Avis signalés' components until its frames come (no frame yet: "built from components"), in
// the contract's order (the oldest open first). It opens on
// "À examiner", with "Décidés" and "Tous" (`?etat=decided`, `?etat=tous`); the contract lists reported
// messages by state alone. Each report: the message as it was when reported, cut to one line (its
// page shows it whole), the message's reference, which its other reports share, since a decision
// settles them all, and the branch; who wrote it, by side and never by name; why and by which side
// it was reported, when the report came, the decision once made, and "Examiner" (its link carries the
// filter, which "Revenir à la file" keeps, ux §19). Never the rest of the thread (spec §19).
// "Dernière actualisation" from the answer's `server_time` (T52); the two empty states ux §19 tells
// apart. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses
// (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields shown reach the page
// (src/message-reports.ts pickMessageReportPage). A session the API no longer takes (401) is signed
// out at /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type MessageReportPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  authorWords,
  DEFAULT_MESSAGE_FILTER,
  messageApiQuery,
  messageFileQuery,
  messageFilterOf,
  messageOutcomeWords,
  pickMessageReportPage,
  reporterWords,
  type MessageFilter,
} from "../../../../src/message-reports.ts";
import { excerpt, reasonWords } from "../../../../src/review-reports.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { SupportSections } from "../sections.tsx";

export const metadata: Metadata = { title: t("messages.queue.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The queue's address for its filter and a page. */
function queueHref(filter: MessageFilter, cursor: string | null = null): string {
  const query = messageFileQuery(filter);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/litiges/messages" : `/litiges/messages?${text}`;
}

/** A report's address, carrying the queue's filter. */
function reportHref(id: string, filter: MessageFilter): string {
  const text = messageFileQuery(filter).toString();
  return `/litiges/messages/${encodeURIComponent(id)}${text === "" ? "" : `?${text}`}`;
}

const STATES = [
  { state: "open", label: "messages.queue.open" },
  { state: "decided", label: "messages.queue.decided" },
  { state: "all", label: "messages.queue.all" },
] as const;

export default async function MessageReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = messageFilterOf(params);
  const cursor = cursorOf(params["curseur"]);
  const [result, roles, badge] = await Promise.all([
    call<MessageReportPageBody>("listStudioMessageReports", {
      method: "get",
      path: `/v1/studio/message-reports?${messageApiQuery(filter, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("support.section");
  const title = t("messages.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filter.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(queueHref(filter));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused
            operation="listStudioMessageReports"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  const page = result.ok ? pickMessageReportPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <SupportSections current="messages" />
        <StatusPanel tone="critical" title={t("messages.queue.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={queueHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = filter !== DEFAULT_MESSAGE_FILTER;
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        {page.items.length === 0 ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <SupportSections current="messages" />
      <nav aria-labelledby="by-state" className="filter-set">
        <p id="by-state" className="secondary">
          {t("messages.queue.byState")}
        </p>
        <ul className="chips">
          {STATES.map(({ state, label }) => (
            <li key={state}>
              <Link
                className="chip"
                href={queueHref(state)}
                prefetch={false}
                aria-current={state === filter ? "page" : undefined}
              >
                {state === filter ? <Icon name="check" /> : null}
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {page.items.length === 0 ? (
        !filtered ? (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="check" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("messages.queue.emptyTitle")}
              </h2>
            </div>
            <p>{t("messages.queue.empty")}</p>
            <p className="secondary">{refreshed}</p>
          </section>
        ) : (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="filter" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("messages.queue.filteredTitle")}
              </h2>
            </div>
            <p>{t("messages.queue.filtered")}</p>
            <p className="secondary">{refreshed}</p>
            <Link className="link-button" href={queueHref(DEFAULT_MESSAGE_FILTER)} prefetch={false}>
              {t("messages.queue.clear")}
              <Icon name="chevron" />
            </Link>
          </section>
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <table className="datatable" role="table">
          <caption className="visually-hidden">
            {filtered ? t("messages.queue.captionFiltered") : t("messages.queue.caption")}
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              {(["colMessage", "colReport", "colSince"] as const).map((column) => (
                <th key={column} scope="col" role="columnheader">
                  {t(`messages.queue.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((item) => (
              <tr key={item.id} role="row">
                <th scope="row" role="rowheader">
                  <span className="strong block">{excerpt(item.body)}</span>
                  <span className="secondary cell-line">
                    {t("messages.queue.line", { message: item.messageId, branch: item.branch.name })}
                  </span>
                  <span className="secondary cell-line">{authorWords(item.author)}</span>
                </th>
                <td role="cell" data-label={t("messages.queue.colReport")}>
                  <span className="cell-line">
                    {item.note === null
                      ? reasonWords(item.reason)
                      : t("messages.queue.reasonLine", { reason: reasonWords(item.reason), note: excerpt(item.note) })}
                  </span>
                  <span className="secondary cell-line">{reporterWords(item.reportedBy)}</span>
                </td>
                <td role="cell" data-label={t("messages.queue.colSince")}>
                  <span className="cell-line">{when(item.receivedAt)}</span>
                  {item.decision === null ? null : (
                    <span className="secondary cell-line">{messageOutcomeWords(item.decision.outcome)}</span>
                  )}
                  <Link className="secondary-button" href={reportHref(item.id, filter)} prefetch={false}>
                    {item.decision === null ? t("messages.queue.examine") : t("messages.queue.view")}
                    <span className="visually-hidden">
                      {" "}
                      {item.decision === null
                        ? t("messages.queue.ofMessage", { message: item.messageId, when: when(item.receivedAt) })
                        : t("messages.queue.onMessage", { message: item.messageId, when: when(item.receivedAt) })}
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("messages.queue.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={queueHref(filter, page.next)} prefetch={false}>
              {t("messages.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(filter)} prefetch={false}>
              {t("messages.queue.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
