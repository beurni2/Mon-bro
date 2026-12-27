// S05 / Demandes signalées: the reported requests' queue (spec §19; studio §8.4; T8, T9, T13), in the
// contract's order (the oldest open first). It opens on "À examiner", with "Décidées" and "Toutes" to
// choose (`?etat=decided`, `?etat=tous`), and one zone's requests (`?zone=`), chosen from the geography,
// every zone open or closed, since a request keeps the zones it reached. A line per request: its product,
// its condition and quantity; why it was reported, and how many times; when the first report came; where
// it stands; and "Examiner", or "Voir" once decided (its link carries the choices and the page, so its way
// back finds the queue as it was). Never its budget, which Studio doesn't read (T8), nor who the buyer
// is: the request's own page gives the masked reference. "Dernière actualisation" from the answer's
// `server_time` (T52); an empty queue and choices that find nothing say different things. Pages follow
// the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST naming `cursor`)
// reads the first page. Only the fields shown reach the page (src/intents.ts pickQueuePage). A session
// the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403) shows the
// refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type IntentReportPageBody, type LocalityListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  apiQuery,
  conditionWords,
  cursorIn,
  filterOf,
  intentHref,
  outcomeWords,
  pickQueuePage,
  queueHref,
  stateValue,
  zoneChoices,
} from "../../../../../src/intents.ts";
import { reasonWords } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Lines } from "../../../facts.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("moderation.queue.title") };

export default async function IntentReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = filterOf(params);
  const cursor = cursorIn(params);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, geography, roles] = await Promise.all([
    call<IntentReportPageBody>("listStudioIntentReports", {
      method: "get",
      path: `/v1/studio/intent-reports?${apiQuery(filter, cursor).toString()}`,
      token,
      mock,
    }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
  ]);
  const title = t("moderation.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filters.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(queueHref(filter));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioIntentReports" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickQueuePage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="reports" />
        <StatusPanel tone="critical" title={t("moderation.queue.unavailableTitle")} role="alert">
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

  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(queueHref(filter));

  const now = page.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = stateValue(filter) !== "" || filter.zone !== null;
  const zones = zoneChoices(geography.ok ? geography.data : null, filter.zone);
  return (
    <>
      <PageHead title={title}>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <div className="list-tools">
        <ListsOf of="reports" />
        <Filters
          list="/assistance/signalements/demandes"
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("moderation.queue.state"),
              value: stateValue(filter),
              choices: [
                { value: "", label: t("moderation.queue.open") },
                { value: "decided", label: t("moderation.queue.decided") },
                { value: "tous", label: t("moderation.queue.all") },
              ],
            },
            ...(zones.length === 0
              ? []
              : [
                  {
                    name: "zone",
                    label: t("moderation.queue.zone"),
                    value: filter.zone ?? "",
                    choices: [{ value: "", label: t("moderation.queue.allZones") }, ...zones],
                  },
                ]),
          ]}
        />
      </div>
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "moderation.queue.captionFiltered" : "moderation.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("moderation.queue.colRequest")}</th>
              <th scope="col">{t("moderation.queue.colReason")}</th>
              <th scope="col">{t("moderation.queue.colReceived")}</th>
              <th scope="col">{t("moderation.queue.state")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("moderation.queue.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.intentId}>
                <th scope="row">
                  <span className="strong block">{item.title}</span>
                  <span className="cell-line secondary">
                    {t("moderation.queue.line", {
                      condition: conditionWords(item.condition),
                      quantity: item.quantity,
                    })}
                  </span>
                </th>
                <td data-label={t("moderation.queue.colReason")}>
                  <Lines lines={item.reasons.map(reasonWords)} />
                  {item.reports === 1 ? null : (
                    <span className="cell-line secondary">
                      {t("moderation.queue.reports", { count: item.reports })}
                    </span>
                  )}
                </td>
                <td className="when" data-label={t("moderation.queue.colReceived")}>
                  {when(item.firstReportedAt)}
                </td>
                <td data-label={t("moderation.queue.state")}>
                  {item.state === "open"
                    ? t("moderation.queue.open")
                    : item.outcome === null
                      ? t("moderation.queue.decidedOne")
                      : outcomeWords(item.outcome)}
                </td>
                <td className="open">
                  <Link className="link-button" href={intentHref(item.intentId, filter, cursor)} prefetch={false}>
                    <span>
                      {item.state === "open" ? t("moderation.queue.examine") : t("moderation.queue.view")}
                      <span className="visually-hidden"> {t("moderation.queue.ofRequest", { id: item.intentId })}</span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : filtered ? (
        <Empty
          title={t("moderation.queue.filteredTitle")}
          words={t("moderation.queue.filtered")}
          clear="/assistance/signalements/demandes"
        />
      ) : (
        <Empty title={t("moderation.queue.emptyTitle")} words={t("moderation.queue.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : queueHref(filter, page.next)}
        first={cursor === null ? null : queueHref(filter)}
      />
    </>
  );
}
