// S04 / Messages signalés: the reported messages' queue (spec §19; ux §19; T9, T13), one card a
// report, as handoff 4's part 8 draws it (F27, F28), in the contract's order (the oldest open first).
// It opens on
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
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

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
        <p className="secondary">{refreshed}</p>
      </PageHead>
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
      {page.items.length > 0 ? (
        <ul
          className="report-rows"
          aria-label={filtered ? t("messages.queue.captionFiltered") : t("messages.queue.caption")}
        >
          {page.items.map((item) => (
            <li key={item.id} className="card report-row">
              <div className="stack">
                <h2 className="card-lead">{excerpt(item.body)}</h2>
                <p className="secondary">
                  {t("messages.queue.line", { message: item.messageId, branch: item.branch.name })}
                </p>
                <p className="secondary">{authorWords(item.author)}</p>
              </div>
              <div className="stack">
                <p>
                  {item.note === null
                    ? reasonWords(item.reason)
                    : t("messages.queue.reasonLine", { reason: reasonWords(item.reason), note: excerpt(item.note) })}
                </p>
                <p className="secondary">
                  {t("messages.queue.reporterLine", {
                    reporter: reporterWords(item.reportedBy),
                    when: when(item.receivedAt),
                  })}
                </p>
              </div>
              <div className="stack">
                <p className="badge">
                  {item.decision === null ? t("messages.queue.open") : messageOutcomeWords(item.decision.outcome)}
                </p>
                <Link className="link-button centred-link" href={reportHref(item.id, filter)} prefetch={false}>
                  <span>
                    {item.decision === null ? t("messages.queue.examine") : t("messages.queue.view")}
                    <span className="visually-hidden">
                      {" "}
                      {item.decision === null
                        ? t("messages.queue.ofMessage", { message: item.messageId, when: when(item.receivedAt) })
                        : t("messages.queue.onMessage", { message: item.messageId, when: when(item.receivedAt) })}
                    </span>
                  </span>
                </Link>
              </div>
            </li>
          ))}
        </ul>
      ) : filtered ? (
        <CircleCard id="empty" icon="filter" tone="neutral" title={t("messages.queue.filteredTitle")}>
          <p>{t("messages.queue.filtered")}</p>
          <Link className="secondary-button" href={queueHref(DEFAULT_MESSAGE_FILTER)} prefetch={false}>
            {t("messages.queue.clear")}
          </Link>
        </CircleCard>
      ) : (
        <CircleCard id="empty" icon="check" tone="neutral" title={t("messages.queue.emptyTitle")}>
          <p>{t("messages.queue.empty")}</p>
        </CircleCard>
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
