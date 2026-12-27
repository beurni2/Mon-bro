// S11 / Versements aux boutiques (spec §12, §16, §17; ux §20; studio §9.1; FQ124; T6, T9, T13, T34, T43, T44): what
// each shop is to receive. Four lists: those Mon Bro prepared, to send after a last look (./envoi); those whose
// result has to be checked; those sent, on the partner's side; then the finished ones, paid or refused. A line says
// the shop, the account it goes to by its network and last two digits, the sum and since when. Nothing here adds up
// money. Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST naming
// `cursor`) reads the first page of the same list. A session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PayoutPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  accountLines,
  headWords,
  heldHref,
  listOf,
  listValue,
  PAYOUT_LISTS,
  payoutHref,
  PAYOUTS,
  payoutsHref,
  payoutsQuery,
  pickPayoutPage,
  sendingHref,
  type PayoutList,
  type PayoutRow,
} from "../../../../src/payouts.ts";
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
import { RefusedBefore } from "./refused-before.tsx";
import { InSeveral } from "./several.tsx";

export const metadata: Metadata = { title: t("payouts.title") };

/** Each list's own words, and the date it's read by. */
const WORDS = {
  to_send: {
    caption: "payouts.list.captionToSend",
    emptyTitle: "payouts.list.emptyToSendTitle",
    empty: "payouts.list.emptyToSend",
    head: null,
    when: "payouts.list.colPrepared",
  },
  to_check: {
    caption: "payouts.list.captionToCheck",
    emptyTitle: "payouts.list.emptyToCheckTitle",
    empty: "payouts.list.emptyToCheck",
    head: "payouts.list.colTrouble",
    when: "payouts.list.colSent",
  },
  sent: {
    caption: "payouts.list.captionSent",
    emptyTitle: "payouts.list.emptySentTitle",
    empty: "payouts.list.emptySent",
    head: null,
    when: "payouts.list.colSent",
  },
  over: {
    caption: "payouts.list.captionOver",
    emptyTitle: "payouts.list.emptyOverTitle",
    empty: "payouts.list.emptyOver",
    head: "payouts.list.colState",
    when: "payouts.list.colEnded",
  },
} as const satisfies Record<PayoutList, unknown>;

export default async function PayoutsPage({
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
  const opening = list === "to_send" && cursor === null;
  const [result, roles, health] = await Promise.all([
    call<PayoutPageBody>("listStudioPayouts", {
      method: "get",
      path: `/v1/studio/payouts?${payoutsQuery(list, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    opening ? moneyHealth(session.access_token) : null,
  ]);
  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(payoutsHref(list));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioPayouts" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickPayoutPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("payouts.title")} />
        <StatusPanel tone="critical" title={t("payouts.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={payoutsHref(list, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  // A page past the first with nothing on it: what it held moved on since.
  if (cursor !== null && page.items.length === 0) redirect(payoutsHref(list));

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  const words = WORDS[list];
  const none = page.items.length === 0;
  return (
    <>
      <PageHead title={t("payouts.title")}>
        <p>{t("payouts.about")}</p>
        {opening ? <Waiting health={health} page="payouts" /> : null}
        <Simulation on={page.items.some((item) => item.simulated) || waitsSimulated(health, "payouts")} />
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <div className="list-tools">
        <Filters
          list={PAYOUTS}
          none={none}
          filters={[
            {
              name: "etat",
              label: t("payouts.list.state"),
              value: listValue(list),
              choices: PAYOUT_LISTS.map((one) => ({ value: listValue(one), label: t(`payouts.list.${one}`) })),
            },
          ]}
        />
        <Link className="link-button" href={heldHref()} prefetch={false}>
          {t("payouts.list.held")}
        </Link>
      </div>
      {none ? (
        <Empty title={t(words.emptyTitle)} words={t(words.empty)} {...(list === "to_send" ? {} : { clear: PAYOUTS })} />
      ) : (
        <table className="datatable worklist" aria-label={t(words.caption)}>
          <thead>
            <tr>
              {words.head === null ? null : <th scope="col">{t(words.head)}</th>}
              <th scope="col">{t("payouts.list.colShop")}</th>
              <th scope="col">{t("payouts.list.colPayout")}</th>
              <th scope="col">{t("payouts.list.colAccount")}</th>
              <th scope="col">{t("payouts.list.colAmount")}</th>
              <th scope="col">{t(words.when)}</th>
              <th scope="col">
                <span className="visually-hidden">{t("payouts.list.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <Row key={item.id} item={item} list={list} href={payoutHref(item.id, list, cursor)} when={when} />
            ))}
          </tbody>
        </table>
      )}
      {list === "to_send" ? <InSeveral shops={page.shops} payouts={page.items.length} /> : null}
      {/* The first of them, as many as one sending takes: on the first page alone. */}
      {list === "to_send" && cursor === null && !none ? (
        <div className="actions-row">
          <Link className="primary" href={sendingHref()} prefetch={false}>
            {t("payouts.list.send")}
          </Link>
        </div>
      ) : null}
      <PagesOfList
        next={page.next === null ? null : payoutsHref(list, page.next)}
        first={cursor === null ? null : payoutsHref(list)}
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
  readonly item: PayoutRow;
  readonly list: PayoutList;
  readonly href: string;
  readonly when: (at: string) => string;
}) {
  const { place } = item;
  const { head, when: date } = WORDS[list];
  const [account, holder] = accountLines(item.account);
  const shop = (
    <>
      <span className={head === null ? "strong" : undefined}>{place.shop}</span>
      <span className="cell-line secondary">{place.zone}</span>
      <RefusedBefore refusedBefore={item.refusedBefore} />
    </>
  );
  const at = list === "to_send" ? item.preparedAt : list === "over" ? (item.endedAt ?? item.sentAt) : item.sentAt;
  return (
    <tr>
      {head === null ? (
        <th scope="row">{shop}</th>
      ) : (
        <>
          <th scope="row">
            <span className="strong">{headWords(item)}</span>
          </th>
          <td data-label={t("payouts.list.colShop")}>{shop}</td>
        </>
      )}
      <td data-label={t("payouts.list.colPayout")}>
        <span className="reference">{item.reference}</span>
      </td>
      <td data-label={t("payouts.list.colAccount")}>
        {account}
        <span className="cell-line secondary">{holder}</span>
      </td>
      <td className="figure" data-label={t("payouts.list.colAmount")}>
        {formatAmount(item.amountXof)}
      </td>
      <td className="when" data-label={t(date)}>
        {at === null ? null : when(at)}
      </td>
      <td className="open">
        <Link className="link-button" href={href} prefetch={false}>
          <span>
            {t("payouts.list.view")}
            <span className="visually-hidden"> {t("payouts.list.viewFor", { reference: item.reference })}</span>
          </span>
        </Link>
      </td>
    </tr>
  );
}
