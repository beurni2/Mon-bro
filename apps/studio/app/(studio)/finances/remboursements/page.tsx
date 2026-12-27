// S10 / Remboursements (spec §17, §19, §24; ux §20; studio §9.1, §9.3; FQ126; T1, T6, T9, T13, T34, T44): the
// money owed to buyers. Three lists: those to check first (refused, an answer nobody can read, no confirmation
// after 24 hours), then every refund not finished, then the finished ones; in the API's order, the oldest owed
// first. A line says what's wrong or where it stands, the shop, the sum, since when, and who follows it. No total
// of money. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses
// (INVALID_REQUEST naming `cursor`) reads the first page of the same list. Only the fields shown reach the page
// (src/refunds.ts). A session the API no longer takes (401) is signed out at /deconnexion; a role the page
// lacks (403) shows the refused state and keeps the session.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type RefundPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  headWords,
  listOf,
  listValue,
  pickRefundPage,
  REFUND_LISTS,
  refundHref,
  REFUNDS,
  refundsHref,
  refundsQuery,
  type RefundList,
  type RefundRow,
} from "../../../../src/refunds.ts";
import { waitsSimulated } from "../../../../src/money-health.ts";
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
import { moneyHealth, Waiting } from "../waiting.tsx";

export const metadata: Metadata = { title: t("refunds.title") };

const WORDS = {
  to_check: {
    caption: "refunds.list.captionToCheck",
    emptyTitle: "refunds.list.emptyToCheckTitle",
    empty: "refunds.list.emptyToCheck",
  },
  open: {
    caption: "refunds.list.captionOpen",
    emptyTitle: "refunds.list.emptyOpenTitle",
    empty: "refunds.list.emptyOpen",
  },
  over: {
    caption: "refunds.list.captionOver",
    emptyTitle: "refunds.list.emptyOverTitle",
    empty: "refunds.list.emptyOver",
  },
} as const satisfies Record<RefundList, unknown>;

export default async function RefundsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const list = listOf(params);
  const cursor = cursorIn(params);
  // On the page Finances opens it on: what waits is said once.
  const opening = list === "to_check" && cursor === null;
  const [result, roles, health] = await Promise.all([
    call<RefundPageBody>("listStudioRefunds", {
      method: "get",
      path: `/v1/studio/refunds?${refundsQuery(list, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    opening ? moneyHealth(session.access_token) : null,
  ]);
  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(refundsHref(list));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioRefunds" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickRefundPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("refunds.title")} />
        <StatusPanel tone="critical" title={t("refunds.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={refundsHref(list, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  // A page past the first with nothing on it: what it held moved on since.
  if (cursor !== null && page.items.length === 0) redirect(refundsHref(list));

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  const words = WORDS[list];
  return (
    <>
      <PageHead title={t("refunds.title")}>
        <p>{t("refunds.about")}</p>
        {opening ? <Waiting health={health} page="refunds" /> : null}
        <Simulation on={page.items.some((item) => item.simulated) || waitsSimulated(health, "refunds")} />
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <div className="list-tools">
        <Filters
          list={REFUNDS}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("refunds.list.state"),
              value: listValue(list),
              choices: REFUND_LISTS.map((one) => ({ value: listValue(one), label: t(`refunds.list.${one}`) })),
            },
          ]}
        />
      </div>
      {page.items.length === 0 ? (
        <Empty
          title={t(words.emptyTitle)}
          words={t(words.empty)}
          {...(list === "to_check" ? {} : { clear: REFUNDS })}
        />
      ) : (
        <table className="datatable worklist" aria-label={t(words.caption)}>
          <thead>
            <tr>
              <th scope="col">{t(list === "to_check" ? "refunds.list.colTrouble" : "refunds.list.colState")}</th>
              <th scope="col">{t("refunds.list.colRefund")}</th>
              <th scope="col">{t("refunds.list.colShop")}</th>
              <th scope="col">{t("refunds.list.colAmount")}</th>
              <th scope="col">{t(list === "over" ? "refunds.list.colEnded" : "refunds.list.colSince")}</th>
              {list === "over" ? null : <th scope="col">{t("refunds.list.colFollow")}</th>}
              <th scope="col">
                <span className="visually-hidden">{t("refunds.list.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <Row key={item.id} item={item} list={list} href={refundHref(item.id, list, cursor)} when={when} />
            ))}
          </tbody>
        </table>
      )}
      <PagesOfList
        next={page.next === null ? null : refundsHref(list, page.next)}
        first={cursor === null ? null : refundsHref(list)}
      />
    </>
  );
}

function Row({
  item,
  list,
  href,
  when,
}: {
  readonly item: RefundRow;
  readonly list: RefundList;
  readonly href: string;
  readonly when: (at: string) => string;
}) {
  const { place, following } = item;
  return (
    <tr>
      <th scope="row">
        <span className="strong">{headWords(item)}</span>
      </th>
      <td data-label={t("refunds.list.colRefund")}>
        <span className="reference">{item.reference}</span>
        {item.product === null ? null : <span className="cell-line secondary">{item.product}</span>}
      </td>
      <td data-label={t("refunds.list.colShop")}>
        {place === null ? (
          t("refunds.list.noShop")
        ) : (
          <>
            {place.shop}
            <span className="cell-line secondary">{place.zone}</span>
          </>
        )}
      </td>
      <td className="figure" data-label={t("refunds.list.colAmount")}>
        {formatAmount(item.amountXof)}
      </td>
      <td className="when" data-label={t(list === "over" ? "refunds.list.colEnded" : "refunds.list.colSince")}>
        {when(list === "over" ? (item.endedAt ?? item.owedSince) : item.owedSince)}
      </td>
      {list === "over" ? null : (
        <td data-label={t("refunds.list.colFollow")}>
          {following === null ? (
            t("refunds.list.noOne")
          ) : (
            <>
              {following.by === "" ? t("refunds.list.team") : following.by}
              {following.nextLookAt === null ? null : (
                <span className="cell-line secondary">
                  {t("refunds.list.look", { when: when(following.nextLookAt) })}
                </span>
              )}
            </>
          )}
        </td>
      )}
      <td className="open">
        <Link className="link-button" href={href} prefetch={false}>
          <span>
            {t("refunds.list.view")}
            <span className="visually-hidden"> {t("refunds.list.viewFor", { reference: item.reference })}</span>
          </span>
        </Link>
      </td>
    </tr>
  );
}
