// S03 / Nouvelles adresses (spec §18, §19; FQ146): the addresses shops added once their file was sent, each
// checked by itself before any buyer meets it, as listStudioBranchChecks gives them: those that wait for
// Studio, the longest sent first, or those in another state. A line an address: its name with its zone,
// its shop, when it was sent, and one link, to its page (./[branch]/). The state and the API's cursor are in
// the address, which each address's own carries for the way back (src/areas.ts). A cursor the API no longer
// takes, or a page that has emptied, opens the first one.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// gets the refused state (spec §32).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type BranchCheckPageBody } from "../../../../src/api.ts";
import {
  CHECK_STATES,
  checkHref,
  CHECKS,
  checksHref,
  checksPath,
  placeInChecks,
  TO_EXAMINE,
} from "../../../../src/branch-checks.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { branchName } from "../../../../src/shops.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { Filters } from "../../filters.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("branchCheck.list.title") };

export default async function BranchChecksPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const at = placeInChecks(await searchParams);
  const start = { ...at, cursor: null };
  const [result, roles] = await Promise.all([
    call<BranchCheckPageBody>("listStudioBranchChecks", {
      method: "get",
      path: checksPath(at),
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("branchCheck.list.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, in the same state.
    if (at.cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(checksHref(start));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioBranchChecks" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={title} />
        <StatusPanel tone="critical" title={t("branchCheck.list.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={checksHref(at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { items, next_cursor: next, server_time: now } = result.data;
  // A page past the first with nothing on it: what it held was answered since. The list goes on from its
  // first page, never saying there is nothing.
  if (at.cursor !== null && items.length === 0) redirect(checksHref(start));

  const when = (time: string) => formatDateTime(time, { now });
  const waiting = at.state === TO_EXAMINE.state;
  const examines = waiting && (roles === null || allows(roles, "decideBranchCheck"));
  return (
    <>
      <PageHead title={title}>
        <p>{t("branchCheck.list.about")}</p>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <Filters
        list={CHECKS}
        none={items.length === 0}
        filters={[
          {
            name: "statut",
            label: t("branchCheck.list.state"),
            value: waiting ? "" : at.state,
            choices: CHECK_STATES.map((state) => ({
              value: state === TO_EXAMINE.state ? "" : state,
              label: t(`verification.status.${state}`),
            })),
          },
        ]}
      />
      {items.length > 0 ? (
        <table className="datatable worklist" aria-label={title}>
          <thead>
            <tr>
              <th scope="col">{t("branchCheck.list.address")}</th>
              <th scope="col">{t("branchCheck.list.shop")}</th>
              <th scope="col">{t("branchCheck.list.sent")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("shops.list.action")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map(({ branch, merchant, submitted_at: sent }) => (
              <tr key={branch.id}>
                <th scope="row">
                  <span className="strong">{branchName(branch)}</span>
                </th>
                <td data-label={t("branchCheck.list.shop")}>{merchant.business_name}</td>
                <td className="when" data-label={t("branchCheck.list.sent")}>
                  {when(sent)}
                </td>
                <td className="open">
                  <Link className="link-button" href={checkHref(branch.id, at)} prefetch={false}>
                    {/* Two addresses may bear one name: the hidden words tell the links apart. */}
                    <span>
                      {t(examines ? "shops.list.examine" : "shops.list.open")}
                      <span className="visually-hidden">
                        {" "}
                        {t("branchCheck.list.which", { id: branch.id, name: branchName(branch) })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : waiting ? (
        <Empty title={t("branchCheck.list.emptyTitle")} words={t("branchCheck.list.empty")} />
      ) : (
        <Empty title={t("branchCheck.list.filteredTitle")} words={t("branchCheck.list.filtered")} clear={CHECKS} />
      )}
      <PagesOfList
        next={next === undefined ? null : checksHref({ ...at, cursor: next })}
        first={at.cursor === null ? null : checksHref(start)}
      />
    </>
  );
}
