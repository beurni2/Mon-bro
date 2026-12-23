// S03 / Boutiques (studio §7.1; spec §19; ux §19): the shops' verification files, as
// listStudioVerifications gives them, oldest waiting first: those that wait for Studio, or another state
// by the filter. A line says the shop, and how many branches when it isn't one; its state; how many
// documents came with it; when it arrived; and the one action, which opens it. Pages follow the API's
// cursor (`?curseur=`), which the dossier's address carries for the way back (src/areas.ts). Every
// shop, with its own record, waits for the API's list of them (docs/plans/studio-redesign.md,
// section 6). A session the API no longer takes (401) is signed out at /deconnexion; a role the page
// lacks (403) gets the refused state (spec §32).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type VerificationPageBody } from "../../../src/api.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { allows } from "../../../src/roles.ts";
import { t } from "../../../src/strings.ts";
import { EVERY_STATE } from "../../../src/submissions.ts";
import {
  decidable,
  fileHref,
  filesHref,
  filesPath,
  placeInFiles,
  STATUSES,
  TO_EXAMINE,
} from "../../../src/verification.ts";
import { viewerRoles } from "../../../src/viewer.ts";
import { Empty } from "../empty.tsx";
import { Filters } from "../filters.tsx";
import { PageHead } from "../head.tsx";
import { PagesOfList } from "../pages-of-list.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";

export const metadata: Metadata = { title: t("verification.queue.title") };

export default async function VerificationQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const at = placeInFiles(await searchParams);
  const start = { ...at, cursor: null };
  const [result, roles] = await Promise.all([
    call<VerificationPageBody>("listStudioVerifications", {
      method: "get",
      path: filesPath(at),
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("verification.queue.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filter.
    if (at.cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(filesHref(start));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioVerifications" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={title} />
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
          <Link className="link-button" href={filesHref(at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { items, next_cursor: next } = result.data;
  // A page past the first with nothing on it: what it held was decided since. The list goes on from
  // its first page, never saying there is nothing.
  if (at.cursor !== null && items.length === 0) redirect(filesHref(start));

  const { answeredAt } = result;
  const when = (time: string) => formatDateTime(time, { now: answeredAt ?? time });
  const filtered = at.status !== TO_EXAMINE.status;
  const canDecide = roles === null || allows(roles, "decideVerification");
  return (
    <>
      <PageHead title={title}>
        <p>{t("verification.queue.line")}</p>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      <Filters
        list="/boutiques"
        none={items.length === 0}
        filters={[
          {
            name: "statut",
            label: t("verification.queue.state"),
            value: at.status === TO_EXAMINE.status ? "" : (at.status ?? EVERY_STATE),
            choices: [
              ...STATUSES.map((status) => ({
                value: status === TO_EXAMINE.status ? "" : status,
                label: t(`verification.status.${status}`),
              })),
              { value: EVERY_STATE, label: t("verification.queue.allStates") },
            ],
          },
        ]}
      />
      {items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "verification.queue.captionFiltered" : "verification.queue.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("verification.queue.shop")}</th>
              <th scope="col">{t("verification.queue.state")}</th>
              <th scope="col">{t("verification.queue.documents")}</th>
              <th scope="col">{t("verification.queue.received")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("verification.queue.action")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <span className="strong block">{item.merchant.business_name}</span>
                  {item.branch_count < 2 ? null : (
                    <span className="cell-line secondary">
                      {t("verification.queue.branchesMany", { count: item.branch_count })}
                    </span>
                  )}
                </th>
                <td data-label={t("verification.queue.state")}>{t(`verification.status.${item.status}`)}</td>
                <td data-label={t("verification.queue.documents")}>{item.document_count}</td>
                <td className="when" data-label={t("verification.queue.received")}>
                  {item.submitted_at === undefined ? t("verification.queue.notSent") : when(item.submitted_at)}
                </td>
                <td className="open">
                  <Link className="link-button" href={fileHref(item.id, at)} prefetch={false}>
                    {/* Two shops may bear one name: the hidden words tell the links apart. */}
                    <span>
                      {t(canDecide && decidable(item.status) ? "verification.queue.open" : "verification.queue.view")}
                      <span className="visually-hidden">
                        {" "}
                        {t("verification.queue.which", { id: item.id, name: item.merchant.business_name })}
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
          title={t("verification.queue.filteredTitle")}
          words={t("verification.queue.filtered")}
          clear="/boutiques"
        />
      ) : (
        <Empty title={t("verification.queue.emptyTitle")} words={t("verification.queue.empty")} />
      )}
      <PagesOfList
        next={next === undefined ? null : filesHref({ ...at, cursor: next })}
        first={at.cursor === null ? null : filesHref(start)}
      />
    </>
  );
}
