// S05 / Demandes: the reported requests' queue (handoff 3's F09; spec §19; ux §19; T8, T9, T13), in
// the contract's order (the oldest open first), under the rail's Demandes et offres. It opens on "À
// examiner", as F09 does, with "Décidées" and "Toutes" (`?etat=decided`, `?etat=tous`), and one
// zone's requests (`?zone=`), chosen from the geography, every zone open or closed, since a request
// keeps the zones it reached ("Toutes les zones" clears it). Each request: its reference and product,
// the buyer by the masked reference the API gives (T13; a request carries no phone, and Studio never
// reads its budget, T8), the condition and quantity; why it's under review (every report's reason)
// and how many reports; since when (the first report), the decision once made, and "Examiner" (its
// link carries the filters, which "Revenir à la file" keeps, ux §19). "Dernière actualisation" from
// the answer's `server_time` (T52); the two empty states ux §19 tells apart, which F09 draws beside
// the queue. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses
// (INVALID_REQUEST naming `cursor`) reads the first page. Only the fields shown reach the page
// (src/intents.ts pickQueuePage). A session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type IntentReportPageBody, type LocalityListBody } from "../../../src/api.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import {
  apiQuery,
  conditionWords,
  DEFAULT_FILTER,
  filterOf,
  intentHref,
  isFiltered,
  outcomeWords,
  pickQueuePage,
  queueHref,
  zoneGroupsOf,
  type QueueFilter,
  type QueueItem,
} from "../../../src/intents.ts";
import { reasonWords } from "../../../src/review-reports.ts";
import { t } from "../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../src/viewer.ts";
import { Icon } from "../../icons.tsx";
import { CircleCard } from "../circle-card.tsx";
import { PageHead } from "../head.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";

export const metadata: Metadata = { title: t("moderation.queue.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

const STATES = [
  { state: "open", label: "moderation.queue.open" },
  { state: "decided", label: "moderation.queue.decided" },
  { state: "all", label: "moderation.queue.all" },
] as const;

/** Why the request is under review: every report's reason, and how many reports came. */
function reasonsLine(item: QueueItem): string {
  const reasons = item.reasons.map(reasonWords).join(" · ");
  return item.reports === 1 ? reasons : `${reasons} · ${t("moderation.queue.reports", { count: item.reports })}`;
}

export default async function IntentReportQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = filterOf(params);
  const cursor = cursorOf(params["curseur"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, geography, roles, badge] = await Promise.all([
    call<IntentReportPageBody>("listStudioIntentReports", {
      method: "get",
      path: `/v1/studio/intent-reports?${apiQuery(filter, cursor).toString()}`,
      token,
      mock,
    }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("moderation.section");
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
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="listStudioIntentReports" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickQueuePage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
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

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = isFiltered(filter);
  // The geography the zone filter lists; without it, no zone filter, and one the address carries stays.
  const groups = geography.ok ? zoneGroupsOf(geography.data) : null;
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        {page.items.length === 0 ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <Filters filter={filter} groups={groups} />
      {page.items.length === 0 ? (
        filtered ? (
          <CircleCard id="empty" icon="filter" tone="neutral" title={t("moderation.queue.filteredTitle")}>
            <p>{t("moderation.queue.filtered")}</p>
            <p className="secondary">{refreshed}</p>
            <Link className="link-button" href={queueHref(DEFAULT_FILTER)} prefetch={false}>
              {t("moderation.queue.clear")}
              <Icon name="chevron" />
            </Link>
          </CircleCard>
        ) : (
          <CircleCard id="empty" icon="check" tone="neutral" title={t("moderation.queue.emptyTitle")}>
            <p>{t("moderation.queue.empty")}</p>
            <p className="secondary">{refreshed}</p>
          </CircleCard>
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <table className="datatable" role="table">
          <caption className="visually-hidden">
            {filtered ? t("moderation.queue.captionFiltered") : t("moderation.queue.caption")}
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              {(["colRequest", "colReason", "colSince"] as const).map((column) => (
                <th key={column} scope="col" role="columnheader">
                  {t(`moderation.queue.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((item) => (
              <tr key={item.intentId} role="row">
                <th scope="row" role="rowheader">
                  <span className="strong block">
                    {t("moderation.queue.reference", { id: item.intentId, title: item.title })}
                  </span>
                  <span className="secondary cell-line">
                    {t("moderation.queue.line", {
                      buyer: item.buyer,
                      condition: conditionWords(item.condition),
                      quantity: item.quantity,
                    })}
                  </span>
                </th>
                <td role="cell" data-label={t("moderation.queue.colReason")}>
                  <span className="cell-line">{reasonsLine(item)}</span>
                </td>
                <td role="cell" data-label={t("moderation.queue.colSince")}>
                  <span className="secondary cell-line">{when(item.firstReportedAt)}</span>
                  {item.state === "decided" && item.outcome !== null ? (
                    <span className="cell-line">{outcomeWords(item.outcome)}</span>
                  ) : null}
                  <Link className="secondary-button" href={intentHref(item.intentId, filter)} prefetch={false}>
                    {item.state === "open" ? t("moderation.queue.examine") : t("moderation.queue.view")}
                    <span className="visually-hidden">
                      {" "}
                      {t(item.state === "open" ? "moderation.queue.ofRequest" : "moderation.queue.ofDecided", {
                        id: item.intentId,
                      })}
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("moderation.queue.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={queueHref(filter, page.next)} prefetch={false}>
              {t("moderation.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(filter)} prefetch={false}>
              {t("moderation.queue.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

/** F09's filters: the state's chips, and the zone, chosen from the geography and sent as the page's
 * address (a form with no script, ux §19's filters kept on Back). */
function Filters({
  filter,
  groups,
}: {
  readonly filter: QueueFilter;
  readonly groups: ReturnType<typeof zoneGroupsOf>;
}) {
  return (
    <div className="filter-set">
      <nav aria-labelledby="by-state">
        <p id="by-state" className="secondary">
          {t("moderation.queue.byState")}
        </p>
        <ul className="chips">
          {STATES.map(({ state, label }) => (
            <li key={state}>
              <Link
                className="chip"
                href={queueHref({ ...filter, state })}
                prefetch={false}
                aria-current={state === filter.state ? "page" : undefined}
              >
                {state === filter.state ? <Icon name="check" /> : null}
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {filter.zone !== null && !groups?.some((group) => group.zones.some((zone) => zone.id === filter.zone)) ? (
        // A zone the list of zones can't name (it couldn't be read, or no longer holds it) still
        // filters the queue: said, with the way to clear it.
        <p className="secondary">
          {t("moderation.queue.zoneUnnamed")}{" "}
          <Link className="link-button" href={queueHref({ ...filter, zone: null })} prefetch={false}>
            {t("moderation.queue.clear")}
          </Link>
        </p>
      ) : null}
      {groups === null ? null : (
        <form
          method="get"
          action="/demandes"
          className="catalog-filters"
          role="search"
          aria-label={t("moderation.queue.zone")}
        >
          {filter.state === "open" ? null : (
            <input type="hidden" name="etat" value={filter.state === "decided" ? "decided" : "tous"} />
          )}
          <label htmlFor="filter-zone" className="visually-hidden">
            {t("moderation.queue.zone")}
          </label>
          <select id="filter-zone" name="zone" className="select-input" defaultValue={filter.zone ?? ""}>
            <option value="">{t("moderation.queue.allZones")}</option>
            {groups.map((group) => (
              <optgroup key={group.locality} label={group.locality}>
                {group.zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button type="submit" className="secondary-button">
            {t("moderation.queue.filter")}
          </button>
        </form>
      )}
    </div>
  );
}
