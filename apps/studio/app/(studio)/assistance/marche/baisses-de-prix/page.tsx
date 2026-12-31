// S05 / Baisses de prix (the founder's « Mes boutiques » of 31 December 2026, §13; ADR-099; studio §8.5; FQ121; T1, T9): the
// prices shops lowered by more than half, held from their followers until an administrator shows them. A line each: the shop
// and its zone, the exact product, what it cost, what it costs now and since when, and « Montrer aux abonnés ». Nothing
// else to decide: a drop that's a mistake leaves the list by itself when its price changes or ends. Support reads it.
// Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses reads the first page.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PriceDropPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/page-strings.ts";
import { dropsHref, pickDropPage } from "../../../../../src/price-drops.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { allows } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { Drops, type DropWords } from "./flow.tsx";

export const metadata: Metadata = { title: t("priceDrops.title") };

const WORDS: DropWords = {
  caption: t("priceDrops.caption"),
  columns: {
    shop: t("priceDrops.colShop"),
    product: t("priceDrops.colProduct"),
    before: t("priceDrops.colBefore"),
    now: t("priceDrops.colNow"),
    since: t("priceDrops.colSince"),
    action: t("priceDrops.colAction"),
  },
  show: t("priceDrops.show"),
  showing: t("priceDrops.showing"),
  ended: {
    shown: { title: t("priceDrops.shownTitle") },
    changed: { title: t("priceDrops.changedTitle"), line: t("priceDrops.changed") },
    gone: { title: t("priceDrops.goneTitle"), line: t("priceDrops.gone") },
    unknown: { title: t("priceDrops.unknownTitle"), line: t("priceDrops.unknown") },
    failed: { title: t("review.notTakenTitle") },
  },
};

export default async function PriceDropsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const cursor = cursorIn(await searchParams);
  const [result, roles] = await Promise.all([
    call<PriceDropPageBody>("listStudioPriceDrops", {
      method: "get",
      path: `/v1/studio/price-drops${cursor === null ? "" : `?${new URLSearchParams({ cursor }).toString()}`}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(dropsHref());
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioPriceDrops" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickDropPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("priceDrops.title")} />
        <ListsOf of="market" />
        <StatusPanel tone="critical" title={t("priceDrops.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={dropsHref(cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const when = (at: string) => formatDateTime(at, { now: page.serverTime });
  const canShow = roles === null || allows(roles, "showStudioPriceDrop");
  return (
    <>
      <PageHead title={t("priceDrops.title")}>
        <p>{t("priceDrops.about")}</p>
        {canShow ? null : <p>{t("priceDrops.adminOnly")}</p>}
        <p className="secondary">{t("common.refreshed", { time: when(page.serverTime) })}</p>
      </PageHead>
      <ListsOf of="market" />
      <Drops
        words={WORDS}
        canShow={canShow}
        lines={page.items.map(({ id, version, shop, zone, title, pack, beforeXof, amountXof, loweredAt }) => ({
          id,
          version,
          shop,
          zone,
          product: title,
          pack,
          before: formatAmount(beforeXof),
          now: formatAmount(amountXof),
          since: t("priceDrops.since", { when: when(loweredAt) }),
          spoken: t("priceDrops.ofDrop", { product: title, shop, zone }),
          name: t("priceDrops.line", { product: title, shop }),
        }))}
        // A page past the first whose last line has just been shown says so and stays, under what the press came to.
        empty={
          cursor === null ? (
            <Empty title={t("priceDrops.emptyTitle")} words={t("priceDrops.empty")} />
          ) : (
            <Empty title={t("priceDrops.emptyPageTitle")} words={t("priceDrops.emptyPage")} />
          )
        }
      />
      <PagesOfList
        next={page.next === null ? null : dropsHref(page.next)}
        first={cursor === null ? null : dropsHref()}
      />
    </>
  );
}
