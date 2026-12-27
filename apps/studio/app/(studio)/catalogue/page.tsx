// S02 / Propositions (studio §6.2; cat §6.1 to §6.3; FQ54, FQ55; spec §19): the products shops propose
// and buyers suggest, one list as listStudioCatalogSubmissions gives them, oldest first: those that
// wait for Studio, or another state or origin by the filters. A line says the product as its sender
// named it, and how many others describe the same one (Studio's alone, cat §6.2); who sent it, a
// shop by its name and its zone, a buyer never named (T13); its state; when it arrived; and the one
// action, which opens it. Pages follow the API's cursor (`?curseur=`), which the record's address
// carries for the way back (src/areas.ts). A session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) gets the refused state (spec §32).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SubmissionPageBody } from "../../../src/api.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { t } from "../../../src/page-strings.ts";
import {
  EVERY_STATE,
  groupWords,
  placeInQueue,
  queueHref,
  queuePath,
  shopWords,
  SOURCES,
  statusWord,
  SUBMISSION_STATUSES,
  submissionHref,
  WAITING,
} from "../../../src/submissions.ts";
import { waitsForStudio } from "../../../src/submission-decision.ts";
import { viewerRoles } from "../../../src/viewer.ts";
import { Empty } from "../empty.tsx";
import { Filters } from "../filters.tsx";
import { PageHead } from "../head.tsx";
import { PagesOfList } from "../pages-of-list.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";

export const metadata: Metadata = { title: t("catalog.submissions.title") };

export default async function SubmissionQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const at = placeInQueue(await searchParams);
  const start = { ...at, cursor: null };
  const [result, roles] = await Promise.all([
    call<SubmissionPageBody>("listStudioCatalogSubmissions", {
      method: "get",
      path: queuePath(at),
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("catalog.submissions.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filters.
    if (at.cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(queueHref(start));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation="listStudioCatalogSubmissions"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={title} />
        <StatusPanel tone="critical" title={t("catalog.submissions.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={queueHref(at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { items, next_cursor: next } = result.data;
  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (at.cursor !== null && items.length === 0) redirect(queueHref(start));

  const { answeredAt } = result;
  const when = (time: string) => formatDateTime(time, { now: answeredAt ?? time });
  const filtered = at.status !== WAITING.status || at.source !== null;
  return (
    <>
      <PageHead title={title}>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      <Filters
        list="/catalogue"
        none={items.length === 0}
        filters={[
          {
            name: "statut",
            label: t("catalog.submissions.state"),
            value: at.status === WAITING.status ? "" : (at.status ?? EVERY_STATE),
            choices: [
              ...SUBMISSION_STATUSES.map((status) => ({
                value: status === WAITING.status ? "" : status,
                label: statusWord(status),
              })),
              { value: EVERY_STATE, label: t("catalog.submissions.allStates") },
            ],
          },
          {
            name: "source",
            label: t("catalog.submissions.origin"),
            value: at.source ?? "",
            choices: [
              { value: "", label: t("catalog.submissions.allOrigins") },
              ...SOURCES.map((source) => ({ value: source, label: t(`catalog.submissions.origins.${source}`) })),
            ],
          },
        ]}
      />
      {items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "catalog.submissions.captionFiltered" : "catalog.submissions.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("catalog.submissions.product")}</th>
              <th scope="col">{t("catalog.submissions.from")}</th>
              <th scope="col">{t("catalog.submissions.state")}</th>
              <th scope="col">{t("catalog.submissions.received")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("catalog.submissions.action")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const group = groupWords(item.duplicates);
              return (
                <tr key={`${item.source}:${item.id}`}>
                  <th scope="row">
                    <span className="strong block">{item.product_name}</span>
                    {group === null ? null : <span className="cell-line secondary">{group}</span>}
                  </th>
                  <td data-label={t("catalog.submissions.from")}>
                    {item.source === "buyer"
                      ? t("catalog.submissions.buyer")
                      : shopWords(item.merchant.business_name, item.branch)}
                  </td>
                  <td data-label={t("catalog.submissions.state")}>{statusWord(item.status)}</td>
                  <td className="when" data-label={t("catalog.submissions.received")}>
                    {when(item.created_at)}
                  </td>
                  <td className="open">
                    <Link className="link-button" href={submissionHref(item, at)} prefetch={false}>
                      {/* Two people may send the same product: the hidden words tell the links apart. */}
                      <span>
                        {t(waitsForStudio(item.status) ? "catalog.submissions.open" : "catalog.submissions.view")}
                        <span className="visually-hidden">
                          {" "}
                          {t("catalog.submissions.which", { id: item.id, product: item.product_name })}
                        </span>
                      </span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : filtered ? (
        <Empty
          title={t("catalog.submissions.filteredTitle")}
          words={t("catalog.submissions.filtered")}
          clear="/catalogue"
        />
      ) : (
        <Empty title={t("catalog.submissions.emptyTitle")} words={t("catalog.submissions.empty")} />
      )}
      <PagesOfList
        next={next === undefined ? null : queueHref({ ...at, cursor: next })}
        first={at.cursor === null ? null : queueHref(start)}
      />
    </>
  );
}
