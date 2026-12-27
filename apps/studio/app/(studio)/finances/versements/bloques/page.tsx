// S11 / Argent bloqué ou en attente (spec §12, §17; ux §20; studio §9.1; FQ23, FQ125, FQ129; T1, T6, T9, T34, T38, T42
// to T44): the sales whose money can't be paid to their shop yet. Two lists: those something holds, with every reason,
// never only the first, and the way to where each is settled; and those that wait for the pickup, or for the 48 hours
// after it. For every shop, or for one (`?boutique=`), with what the partner holds for it. No button here releases
// anything: money leaves once nothing holds it (T43).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type HeldSalePageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { differenceHref } from "../../../../../src/differences.ts";
import { paymentHref } from "../../../../../src/payments.ts";
import {
  HELD_STATES,
  heldHref,
  heldOf,
  heldQuery,
  heldValue,
  pickHeldPage,
  shopName,
  type HeldSale,
  type HeldState,
  type Hold,
} from "../../../../../src/payouts.ts";
import { refundHref } from "../../../../../src/refunds.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { caseHref, filterOf } from "../../../assistance/dossiers/filter.ts";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { Simulation } from "../../simulation.tsx";
import { ShopMoney } from "../shop-money.tsx";

export const metadata: Metadata = { title: t("payouts.held.title") };

const WORDS = {
  held: {
    caption: "payouts.held.captionHeld",
    why: "payouts.held.colWhyHeld",
    emptyTitle: "payouts.held.emptyHeldTitle",
    empty: "payouts.held.emptyHeld",
  },
  waiting: {
    caption: "payouts.held.captionWaiting",
    why: "payouts.held.colWhyWaiting",
    emptyTitle: "payouts.held.emptyWaitingTitle",
    empty: "payouts.held.emptyWaiting",
  },
} as const satisfies Record<HeldState, unknown>;

type When = (at: string) => string;

export default async function HeldMoneyPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = heldOf(params);
  const { state, branch } = filter;
  const cursor = cursorIn(params);
  const [result, roles] = await Promise.all([
    call<HeldSalePageBody>("listStudioHeldSales", {
      method: "get",
      path: `/v1/studio/held-sales?${heldQuery(filter, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(heldHref(filter));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioHeldSales" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickHeldPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("payouts.held.title")} />
        <StatusPanel tone="critical" title={t("payouts.held.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={heldHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  // A page past the first with nothing on it: what it held moved on since.
  if (cursor !== null && page.items.length === 0) redirect(heldHref(filter));

  const when: When = (at) => formatDateTime(at, { now: page.serverTime });
  const words = WORDS[state];
  const [first] = page.items;
  const list = heldHref({ state: "held", branch });
  return (
    <>
      <PageHead title={t("payouts.held.title")}>
        <p>{t("payouts.held.about")}</p>
        <Simulation on={page.items.some((item) => item.simulated) || page.branchMoney?.simulated === true} />
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      {branch === null ? null : (
        <>
          {page.branchMoney === null ? null : (
            <ShopMoney
              title={first === undefined ? t("payouts.page.moneyTitle") : shopName(first.place)}
              money={page.branchMoney}
              // The list still shows a sale whose money the partner took back.
              {...(page.items.some(takenBack) ? { note: t("payouts.held.takenBackApart") } : {})}
            />
          )}
          <Link className="link-button" href={heldHref({ state, branch: null })} prefetch={false}>
            {t("payouts.held.allShops")}
          </Link>
        </>
      )}
      <div className="list-tools">
        <Filters
          list={list}
          none={first === undefined}
          filters={[
            {
              name: "etat",
              label: t("payouts.held.state"),
              value: heldValue(state),
              choices: HELD_STATES.map((one) => ({ value: heldValue(one), label: t(`payouts.held.${one}`) })),
            },
          ]}
        />
      </div>
      {first === undefined ? (
        <Empty title={t(words.emptyTitle)} words={t(words.empty)} {...(state === "held" ? {} : { clear: list })} />
      ) : (
        <table className="datatable worklist" aria-label={t(words.caption)}>
          <thead>
            <tr>
              <th scope="col">{t("payouts.held.colSale")}</th>
              {branch === null ? <th scope="col">{t("payouts.held.colShop")}</th> : null}
              <th scope="col">{t("payouts.held.colAmount")}</th>
              <th scope="col">{t(words.why)}</th>
              {state === "held" ? <th scope="col">{t("payouts.held.colSince")}</th> : null}
              <th scope="col">
                <span className="visually-hidden">{t("payouts.held.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <Row key={item.reference} item={item} withShop={branch === null} when={when} />
            ))}
          </tbody>
        </table>
      )}
      <PagesOfList
        next={page.next === null ? null : heldHref(filter, page.next)}
        first={cursor === null ? null : heldHref(filter)}
      />
    </>
  );
}

const takenBack = ({ holds }: HeldSale): boolean => holds.some(({ reason }) => reason === "payment_reversed");

function Row({ item, withShop, when }: { readonly item: HeldSale; readonly withShop: boolean; readonly when: When }) {
  const { place, state, payableFrom, holds } = item;
  return (
    <tr>
      <th scope="row">
        <span className="strong">{item.product}</span>
        <span className="cell-line reference secondary">{item.reference}</span>
      </th>
      {withShop ? (
        <td data-label={t("payouts.held.colShop")}>
          {place.shop}
          <span className="cell-line secondary">{place.zone}</span>
        </td>
      ) : null}
      <td className="figure" data-label={t("payouts.held.colAmount")}>
        {formatAmount(item.amountXof)}
      </td>
      <td data-label={t(WORDS[state].why)}>
        {state === "held" ? null : (
          <span className="block">
            {payableFrom === null ? t("payments.sharePickup") : t("payments.shareFrom", { when: when(payableFrom) })}
          </span>
        )}
        {holds.map((hold, index) => (
          // One reason may hold it twice, in two records: their order is the key.
          <Why key={index} hold={hold} when={when} />
        ))}
      </td>
      {state === "held" ? (
        <td className="when" data-label={t("payouts.held.colSince")}>
          {when(item.since)}
        </td>
      ) : null}
      <td className="open">
        <Link className="link-button" href={paymentHref(item.paymentId)} prefetch={false}>
          <span>
            {t("payouts.held.openPayment")}
            <span className="visually-hidden"> {t("payouts.page.openPaymentFor", { reference: item.reference })}</span>
          </span>
        </Link>
      </td>
    </tr>
  );
}

/** What holds it, in words: an account the partner has checked says from when it serves (FQ129), and a difference with
 * the partner that has its own record is one, no longer an answer still to be checked. */
function holdWords({ reason, until, followedIn }: Hold, when: When): string {
  if (until !== null) return t("payouts.held.accountFrom", { when: when(until) });
  if (reason === "partner_difference" && followedIn !== null) return t("payouts.held.difference");
  return t(`payments.hold.${reason}`);
}

/** One reason, and the way to where it's settled. The two that hold the whole shop have no record of their own: they
 * say who settles them. */
function Why({ hold, when }: { readonly hold: Hold; readonly when: When }) {
  const { reason, until, followedIn } = hold;
  return (
    <span className="block">
      {holdWords(hold, when)}
      {until === null && reason === "account_not_verified" ? (
        <span className="block secondary">{t("payouts.held.account")}</span>
      ) : null}
      {reason === "shop_restricted" ? <span className="block secondary">{t("payouts.held.restriction")}</span> : null}
      {followedIn === null ? null : (
        <span className="block">
          <Followed reason={reason} followedIn={followedIn} />
        </span>
      )}
    </span>
  );
}

function Followed({
  reason,
  followedIn: { id, reference },
}: {
  readonly reason: Hold["reason"];
  readonly followedIn: NonNullable<Hold["followedIn"]>;
}) {
  switch (reason) {
    case "dispute":
    case "payment_reversed":
      return (
        <Link className="link-button" href={caseHref(id, filterOf({}), null)} prefetch={false}>
          {t("payouts.held.openCase", { reference })}
        </Link>
      );
    case "refund_open":
      return (
        <Link className="link-button" href={refundHref(id)} prefetch={false}>
          {t("payouts.held.openRefund", { reference })}
        </Link>
      );
    default:
      return (
        <Link className="link-button" href={differenceHref(id)} prefetch={false}>
          {t("payouts.held.openDifference", { reference })}
        </Link>
      );
  }
}
