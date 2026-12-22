// S04 / Dossiers: the support cases' queue (spec §17, §19; ux §19; T9, T13), in the contract's order
// (the cases holding a purchase first, then the oldest open), as handoff 4's part 8 draws it (F09 to
// F11): a filter per state and per kind (`?etat=`, `?objet=`; the contract filters by one of each),
// then a card per case, with its reference beside its state or "Retrait suspendu" while it holds a
// purchase (its left edge says so too), its kind, its account masked, what it's about, its state,
// who took it, and when it was opened and last changed; "Dernière actualisation" from the answer's
// `server_time` (T52); the two empty states ux §19 tells apart. Pages follow the API's cursor
// (`?curseur=`), opaque to Studio. A case's link carries the filters, which its "Revenir à la file"
// keeps (ux §19). Only the fields shown reach the page (src/cases.ts pickCasePage).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SupportCasePageBody } from "../../../../src/api.ts";
import {
  CASE_KINDS,
  CASE_STATES,
  pickCasePage,
  type CaseKind,
  type CaseState,
  type Operator,
} from "../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { t } from "../../../../src/strings.ts";
import { caseKindWords, caseStateWords } from "../../../../src/support.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { MaskedPhone } from "../masked.tsx";
import { fileQuery, filterOf, type QueueFilter } from "./filter.ts";

export const metadata: Metadata = { title: t("cases.queue.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The queue's address for its filters and a page. */
function queueHref(filter: QueueFilter, cursor: string | null = null): string {
  const query = fileQuery(filter);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/litiges/dossiers" : `/litiges/dossiers?${text}`;
}

/** A case's address, carrying the queue's filters. */
function caseHref(id: string, filter: QueueFilter): string {
  const text = fileQuery(filter).toString();
  return `/litiges/dossiers/${encodeURIComponent(id)}${text === "" ? "" : `?${text}`}`;
}

const assigneeWords = (assignee: Operator | null) =>
  assignee === null ? t("cases.queue.nobody") : (assignee.name ?? t("cases.queue.team"));

export default async function CaseQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = filterOf(params);
  const cursor = cursorOf(params["curseur"]);
  const query = new URLSearchParams();
  if (filter.state !== null) query.set("state", filter.state);
  if (filter.kind !== null) query.set("kind", filter.kind);
  if (cursor !== null) query.set("cursor", cursor);
  const [result, roles, badge] = await Promise.all([
    call<SupportCasePageBody>("listStudioSupportCases", {
      method: "get",
      path: `/v1/studio/support-cases${query.size === 0 ? "" : `?${query.toString()}`}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("support.section");
  const title = t("cases.queue.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioSupportCases" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const page = result.ok ? pickCasePage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <StatusPanel tone="critical" title={t("cases.queue.unavailableTitle")} role="alert">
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
  const filtered = filter.state !== null || filter.kind !== null;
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
        {page.items.length === 0 ? null : <p className="secondary">{t("cases.queue.sub")}</p>}
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <nav aria-labelledby="by-state" className="filter-set">
        <p id="by-state" className="secondary">
          {t("cases.queue.byState")}
        </p>
        <ul className="chips">
          {[null, ...CASE_STATES].map((state: CaseState | null) =>
            chip(
              state === filter.state,
              queueHref({ ...filter, state }),
              state === null ? t("cases.queue.all") : caseStateWords(state),
              state ?? "all",
            ),
          )}
        </ul>
      </nav>
      <nav aria-labelledby="by-kind" className="filter-set">
        <p id="by-kind" className="secondary">
          {t("cases.queue.byKind")}
        </p>
        <ul className="chips">
          {[null, ...CASE_KINDS].map((kind: CaseKind | null) =>
            chip(
              kind === filter.kind,
              queueHref({ ...filter, kind }),
              kind === null ? t("cases.queue.all") : caseKindWords(kind),
              kind ?? "all",
            ),
          )}
        </ul>
      </nav>
      {page.items.length > 0 ? (
        <ul className="tiles" aria-label={filtered ? t("cases.queue.captionFiltered") : t("cases.queue.caption")}>
          {page.items.map((item) => (
            <li key={item.id} className={item.onHold ? "card confirmed" : "card"}>
              <div className="spread">
                <h2 className="card-lead reference">{item.reference}</h2>
                <p className="badge">{item.onHold ? t("cases.queue.onHold") : caseStateWords(item.state)}</p>
              </div>
              <p>{caseKindWords(item.kind)}</p>
              <p className="secondary">
                <span className="reference">{item.account.reference}</span> ·{" "}
                <MaskedPhone suffix={item.account.suffix} />
              </p>
              <p className="secondary">{item.subjectTitle ?? t("cases.queue.accountSubject")}</p>
              <dl className="rows stacked-rows">
                <div className="row">
                  <dt>{t("cases.queue.colState")}</dt>
                  <dd>{caseStateWords(item.state)}</dd>
                </div>
                <div className="row">
                  <dt>{t("cases.queue.colAssignee")}</dt>
                  <dd>{assigneeWords(item.assignee)}</dd>
                </div>
                <div className="row">
                  <dt>{t("cases.queue.colOpened")}</dt>
                  <dd>{when(item.openedAt)}</dd>
                </div>
                <div className="row">
                  <dt>{t("cases.queue.colUpdated")}</dt>
                  <dd>{when(item.updatedAt)}</dd>
                </div>
              </dl>
              <Link
                className="link-button centred-link"
                href={caseHref(item.id, filter)}
                prefetch={false}
                aria-label={t("cases.queue.openCase", { reference: item.reference })}
              >
                {t("cases.queue.open")}
              </Link>
            </li>
          ))}
        </ul>
      ) : // Past the first page with no filter, the queue emptied since: nothing to clear.
      filtered ? (
        <CircleCard id="empty" icon="filter" tone="neutral" title={t("cases.queue.filteredTitle")}>
          <p>{t("cases.queue.filtered")}</p>
          <Link className="secondary-button" href="/litiges/dossiers" prefetch={false}>
            {t("cases.queue.clear")}
          </Link>
        </CircleCard>
      ) : (
        <CircleCard id="empty" icon="check" tone="neutral" title={t("cases.queue.emptyTitle")}>
          <p>{t("cases.queue.empty")}</p>
        </CircleCard>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("cases.queue.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={queueHref(filter, page.next)} prefetch={false}>
              {t("cases.queue.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={queueHref(filter)} prefetch={false}>
              {t("cases.queue.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
