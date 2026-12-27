// S12 / Différences (spec §16, §17, §19; ux §20; studio §9; F13; T1, T6, T9, T34, T38, T40, T44): where the partner and Mon
// Bro's accounts don't say the same thing. Two lists: those to settle, the oldest found first, then the settled ones, in
// the API's order. No total of money. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses
// (INVALID_REQUEST naming `cursor`) reads the first page of the same list. Only the fields shown reach the page
// (src/differences.ts). A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DifferencePageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  DIFFERENCE_LISTS,
  differenceHref,
  DIFFERENCES,
  differencesHref,
  differencesQuery,
  listOf,
  listValue,
  pickDifferencePage,
  type DifferenceList,
} from "../../../../src/differences.ts";
import { cursorIn } from "../../../../src/review-reports.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { Filters } from "../../filters.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { Simulation } from "../simulation.tsx";
import { DifferencesTable } from "./table.tsx";

export const metadata: Metadata = { title: t("differences.title") };

const WORDS = {
  to_settle: {
    caption: "differences.list.captionToSettle",
    emptyTitle: "differences.list.emptyToSettleTitle",
    empty: "differences.list.emptyToSettle",
  },
  settled: {
    caption: "differences.list.captionSettled",
    emptyTitle: "differences.list.emptySettledTitle",
    empty: "differences.list.emptySettled",
  },
} as const satisfies Record<DifferenceList, unknown>;

export default async function DifferencesPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const list = listOf(params);
  const cursor = cursorIn(params);
  const [result, roles] = await Promise.all([
    call<DifferencePageBody>("listStudioDifferences", {
      method: "get",
      path: `/v1/studio/differences?${differencesQuery(list, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(differencesHref(list));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioDifferences" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickDifferencePage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("differences.title")} />
        <StatusPanel tone="critical" title={t("differences.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={differencesHref(list, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  // A page past the first with nothing on it: what it held moved on since.
  if (cursor !== null && page.items.length === 0) redirect(differencesHref(list));

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  const words = WORDS[list];
  return (
    <>
      <PageHead title={t("differences.title")}>
        <p>{t("differences.about")}</p>
        <Simulation on={page.items.some((item) => item.simulated)} />
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <div className="list-tools">
        <Filters
          list={DIFFERENCES}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("differences.list.state"),
              value: listValue(list),
              choices: DIFFERENCE_LISTS.map((one) => ({ value: listValue(one), label: t(`differences.list.${one}`) })),
            },
          ]}
        />
      </div>
      {page.items.length === 0 ? (
        <Empty
          title={t(words.emptyTitle)}
          words={t(words.empty)}
          {...(list === "to_settle" ? {} : { clear: DIFFERENCES })}
        />
      ) : (
        <DifferencesTable
          caption={t(words.caption)}
          items={page.items}
          hrefOf={({ id }) => differenceHref(id, list, cursor)}
          shows={{ state: list === "to_settle", day: true, following: list === "to_settle" }}
          when={when}
        />
      )}
      <PagesOfList
        next={page.next === null ? null : differencesHref(list, page.next)}
        first={cursor === null ? null : differencesHref(list)}
      />
    </>
  );
}
