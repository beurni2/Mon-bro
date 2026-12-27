// S04 / Messages signalés: the reported messages' queue (spec §19; studio §8.4; T9, T13), in the
// contract's order (the oldest open first). It opens on "À examiner", with "Décidés" and "Tous" to
// choose (`?etat=decided`, `?etat=tous`); the contract lists reported messages by state alone. A line
// per report: the message as it was when reported, cut to one line (its page shows it whole), who
// wrote it, by side and never by name, and the branch; why and by which side it was reported; when
// the report came; where it stands; and "Examiner", or "Voir" once decided (its link carries the
// choice and the page, so its way back finds the queue as it was). Never the rest of the thread (spec
// §19). "Dernière actualisation" from the answer's `server_time` (T52); an empty queue and a choice
// that finds nothing say different things. Pages follow the API's cursor (`?curseur=`), opaque to
// Studio; one the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields
// shown reach the page (src/message-reports.ts pickMessageReportPage). A session the API no longer
// takes (401) is signed out at /deconnexion; a role the page lacks (403) shows the refused state and
// keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type MessageReportPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  authorWords,
  DEFAULT_MESSAGE_FILTER,
  messageApiQuery,
  messageFilterOf,
  messageFilterValue,
  messageOutcomeWords,
  messageQueueHref,
  messageReportHref,
  pickMessageReportPage,
  reporterWords,
} from "../../../../../src/message-reports.ts";
import { cursorIn, excerpt, reasonWords } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("messages.queue.title") };

export default async function MessageReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = messageFilterOf(params);
  const cursor = cursorIn(params);
  const [result, roles] = await Promise.all([
    call<MessageReportPageBody>("listStudioMessageReports", {
      method: "get",
      path: `/v1/studio/message-reports?${messageApiQuery(filter, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("messages.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filter.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(messageQueueHref(filter));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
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
        <PageHead title={title} />
        <ListsOf of="reports" />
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
          <Link className="link-button" href={messageQueueHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(messageQueueHref(filter));

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = filter !== DEFAULT_MESSAGE_FILTER;
  return (
    <>
      <PageHead title={title}>
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <div className="list-tools">
        <ListsOf of="reports" />
        <Filters
          list="/assistance/signalements/messages"
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("messages.queue.colState"),
              value: messageFilterValue(filter),
              choices: [
                { value: "", label: t("messages.queue.open") },
                { value: "decided", label: t("messages.queue.decided") },
                { value: "tous", label: t("messages.queue.all") },
              ],
            },
          ]}
        />
      </div>
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "messages.queue.captionFiltered" : "messages.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("messages.queue.colMessage")}</th>
              <th scope="col">{t("messages.queue.colReport")}</th>
              <th scope="col">{t("messages.queue.colReceived")}</th>
              <th scope="col">{t("messages.queue.colState")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("messages.queue.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <q className="strong block">{excerpt(item.body)}</q>
                  <span className="cell-line secondary">
                    {authorWords(item.author)} · {item.branch.name}
                  </span>
                </th>
                <td data-label={t("messages.queue.colReport")}>
                  {reasonWords(item.reason)}
                  <span className="cell-line secondary">{reporterWords(item.reportedBy)}</span>
                </td>
                <td className="when" data-label={t("messages.queue.colReceived")}>
                  {when(item.receivedAt)}
                </td>
                <td data-label={t("messages.queue.colState")}>
                  {item.decision === null ? t("messages.queue.open") : messageOutcomeWords(item.decision.outcome)}
                </td>
                <td className="open">
                  <Link className="link-button" href={messageReportHref(item.id, filter, cursor)} prefetch={false}>
                    <span>
                      {item.decision === null ? t("messages.queue.examine") : t("messages.queue.view")}
                      <span className="visually-hidden">
                        {" "}
                        {t("messages.queue.ofMessage", { message: item.messageId, when: when(item.receivedAt) })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : filtered ? (
        <Empty
          title={t("messages.queue.filteredTitle")}
          words={t("messages.queue.filtered")}
          clear="/assistance/signalements/messages"
        />
      ) : (
        <Empty title={t("messages.queue.emptyTitle")} words={t("messages.queue.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : messageQueueHref(filter, page.next)}
        first={cursor === null ? null : messageQueueHref(filter)}
      />
    </>
  );
}
