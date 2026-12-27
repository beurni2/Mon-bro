// S04 / Dossiers: the support cases' queue (spec §17, §19; studio §8.1; T9, T13), in the contract's
// order (the cases holding a purchase first, then the oldest open): its state and its kind to choose
// (`?etat=`, `?objet=`; the contract filters by one of each), then a line per case with what it's
// about, its account by its reference alone, its state with "Retrait suspendu" while it holds a
// purchase, who took it, when it was opened, and "Ouvrir". "Dernière actualisation" from the answer's
// `server_time` (T52); an empty queue and choices that find nothing say different things. Pages follow
// the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST naming
// `cursor`) reads the first page. A case's link carries the choices and the page, so its way back
// finds the queue as it was (./filter.ts). Finance reads the cases about money alone (FQ71), and chooses
// among their kinds. Only the fields shown reach the page (src/cases.ts pickCasePage).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SupportCasePageBody } from "../../../../src/api.ts";
import { CASE_STATES, kindsFor, newsDue, pickCasePage, type Operator } from "../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { isPast } from "../../../../src/instant.ts";
import { t } from "../../../../src/page-strings.ts";
import { caseKindWords, caseStateWords } from "../../../../src/support.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { Filters } from "../../filters.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { Simulation } from "../../finances/simulation.tsx";
import { caseHref, cursorOf, filterOf, queueHref } from "./filter.ts";

export const metadata: Metadata = { title: t("cases.queue.title") };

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
  const cursor = cursorOf(params);
  const query = new URLSearchParams();
  if (filter.state !== null) query.set("state", filter.state);
  if (filter.kind !== null) query.set("kind", filter.kind);
  if (cursor !== null) query.set("cursor", cursor);
  const [result, roles] = await Promise.all([
    call<SupportCasePageBody>("listStudioSupportCases", {
      method: "get",
      path: `/v1/studio/support-cases${query.size === 0 ? "" : `?${query.toString()}`}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("cases.queue.title");
  const kinds = kindsFor(roles);

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  // A page's cursor the API no longer takes (an old link): the first page, with the same choices.
  if (
    cursor !== null &&
    !result.ok &&
    result.kind === "error" &&
    result.error.code === "INVALID_REQUEST" &&
    result.error.param === "cursor"
  ) {
    redirect(queueHref(filter));
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listStudioSupportCases" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const page = result.ok ? pickCasePage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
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

  // A kind these roles don't read (a colleague's link): the choice isn't theirs to make, so the list opens without it.
  if (filter.kind !== null && !kinds.includes(filter.kind)) redirect(queueHref({ ...filter, kind: null }));

  // A page past the first with nothing on it: what it held was handled since. The list goes on from
  // its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(queueHref(filter));

  const now = page.serverTime;
  const refreshed = t("common.refreshed", { time: formatDateTime(now, { now }) });
  const when = (at: string) => formatDateTime(at, { now });
  const filtered = filter.state !== null || filter.kind !== null;
  return (
    <>
      <PageHead title={title}>
        {page.items.length === 0 ? null : (
          // No case about money suspends a pickup.
          <p>{t(kinds.includes("pickup_problem") ? "cases.queue.sub" : "cases.queue.subOldest")}</p>
        )}
        <Simulation on={page.items.some((item) => item.simulated)} />
        <p className="secondary">{refreshed}</p>
      </PageHead>
      <Filters
        list="/assistance/dossiers"
        none={page.items.length === 0}
        filters={[
          {
            name: "etat",
            label: t("cases.queue.colState"),
            value: filter.state ?? "",
            choices: [
              { value: "", label: t("cases.queue.all") },
              ...CASE_STATES.map((state) => ({ value: state, label: caseStateWords(state) })),
            ],
          },
          {
            name: "objet",
            label: t("cases.queue.byKind"),
            value: filter.kind ?? "",
            choices: [
              { value: "", label: t("cases.queue.all") },
              ...kinds.map((kind) => ({ value: kind, label: caseKindWords(kind) })),
            ],
          },
        ]}
      />
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "cases.queue.captionFiltered" : "cases.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("cases.queue.colCase")}</th>
              <th scope="col">{t("cases.queue.colAccount")}</th>
              <th scope="col">{t("cases.queue.colState")}</th>
              <th scope="col">{t("cases.queue.colAssignee")}</th>
              <th scope="col">{t("cases.queue.colOpened")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("cases.queue.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <span className="strong block">{caseKindWords(item.kind)}</span>
                  {item.problem === null ? null : (
                    <span className="cell-line">{t(`cases.problem.${item.problem}`)}</span>
                  )}
                  <span className="cell-line secondary">
                    <span className="reference">{item.reference}</span>
                    {item.subjectTitle === null ? null : ` · ${item.subjectTitle}`}
                  </span>
                </th>
                <td data-label={t("cases.queue.colAccount")}>
                  {item.account === null ? null : <span className="reference">{item.account.reference}</span>}
                  {item.place === null ? null : (
                    <span className={item.account === null ? "block" : "cell-line secondary"}>
                      {`${item.place.shop} · ${item.place.zone}`}
                    </span>
                  )}
                </td>
                <td data-label={t("cases.queue.colState")}>
                  {caseStateWords(item.state)}
                  {item.onHold ? <span className="held-line">{t("cases.queue.onHold")}</span> : null}
                  {item.waitsForShop ? (
                    <span className="cell-line secondary">{t("cases.queue.waitsForShop")}</span>
                  ) : null}
                  {item.correctionWaits ? (
                    <span className="cell-line strong">{t("corrections.decide.pageTitle")}</span>
                  ) : null}
                  <News at={newsDue(item)} now={now} />
                </td>
                <td data-label={t("cases.queue.colAssignee")}>{assigneeWords(item.assignee)}</td>
                <td className="when" data-label={t("cases.queue.colOpened")}>
                  {when(item.openedAt)}
                </td>
                <td className="open">
                  <Link className="link-button" href={caseHref(item.id, filter, cursor)} prefetch={false}>
                    <span>
                      {t("cases.queue.open")}
                      <span className="visually-hidden">
                        {" "}
                        {t("cases.queue.openCase", { reference: item.reference })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : // Past the first page with no filter, the queue emptied since: nothing to clear.
      filtered ? (
        <Empty title={t("cases.queue.filteredTitle")} words={t("cases.queue.filtered")} clear="/assistance/dossiers" />
      ) : (
        <Empty title={t("cases.queue.emptyTitle")} words={t("cases.queue.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : queueHref(filter, page.next)}
        first={cursor === null ? null : queueHref(filter)}
      />
    </>
  );
}

/** The date the buyer was given for their next news, said once it has passed. */
function News({ at, now }: { readonly at: string | null; readonly now: string }) {
  if (at === null) return null;
  return (
    <span className="cell-line secondary">
      {t(isPast(at, now) ? "cases.queue.newsPast" : "cases.queue.news", { when: formatDateTime(at, { now }) })}
    </span>
  );
}
