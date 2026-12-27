// S05 / Prix du jour (spec §19, §35; studio §8.5; FQ118, FQ121; T1, T2, T9): the prices the server drew to
// be checked in the shops today, the same for whoever opens the page, by zone, shop and product; or the
// checks done (`?etat=faits`), the last first, under the last 30 days' figure: the prices honoured of
// those compared, and apart the products that weren't there. A line per price: the shop and its zone, the
// exact product, the amount confirmed, and until when it can be checked, or what was found and when.
// A price nobody went to see by the end of its 24 hours leaves the day's list and counts nowhere; one the
// shop has confirmed again since, at the same amount, stays a day after the draw.
// Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST
// naming `cursor`) reads the first page. Only the fields shown reach the page (src/price-checks.ts).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PriceCheckPageBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { isPast } from "../../../../../src/instant.ts";
import {
  checkHref,
  CHECKS,
  checksHref,
  checksQuery,
  figureLines,
  listOf,
  listValue,
  outcomeWords,
  pickCheckPage,
} from "../../../../../src/price-checks.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { ListsOf } from "../../../lists-of.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("priceChecks.list.title") };

export default async function PriceChecksPage({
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
    call<PriceCheckPageBody>("listStudioPriceChecks", {
      method: "get",
      path: `/v1/studio/price-checks?${checksQuery(list, cursor).toString()}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("priceChecks.list.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page of the same list.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(checksHref(list));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioPriceChecks" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickCheckPage(result.data, list) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <ListsOf of="market" />
        <StatusPanel tone="critical" title={t("priceChecks.list.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={checksHref(list, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // A page past the first with nothing on it: what it held was checked or ended since. The list goes on
  // from its first page, never saying there is nothing.
  if (cursor !== null && page.items.length === 0) redirect(checksHref(list));

  const now = page.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const done = list === "checked";
  const figure = done ? figureLines(page) : [];
  return (
    <>
      <PageHead title={title}>
        <p>{t(done ? "priceChecks.list.aboutDone" : "priceChecks.list.about")}</p>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <ListsOf of="market" />
      <div className="list-tools">
        <Filters
          list={CHECKS}
          none={page.items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("priceChecks.list.state"),
              value: listValue(list),
              choices: [
                { value: "", label: t("priceChecks.list.toCheck") },
                { value: "faits", label: t("priceChecks.list.done") },
              ],
            },
          ]}
        />
      </div>
      {figure.length === 0 ? null : (
        <div>
          {figure.map((line, index) => (
            <p key={line} className={index === 0 ? "strong" : "secondary"}>
              {line}
            </p>
          ))}
        </div>
      )}
      {page.items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(done ? "priceChecks.list.captionDone" : "priceChecks.list.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("priceChecks.list.colShop")}</th>
              <th scope="col">{t("priceChecks.list.colProduct")}</th>
              <th scope="col">{t("priceChecks.list.colPrice")}</th>
              {done ? (
                <>
                  <th scope="col">{t("priceChecks.list.colResult")}</th>
                  <th scope="col">{t("priceChecks.list.colRecorded")}</th>
                </>
              ) : (
                <th scope="col">{t("priceChecks.list.colBefore")}</th>
              )}
              <th scope="col">
                <span className="visually-hidden">{t("priceChecks.list.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <span className="strong block">{item.shop}</span>
                  <span className="cell-line secondary">{item.zone}</span>
                </th>
                <td data-label={t("priceChecks.list.colProduct")}>
                  {item.title}
                  {item.pack === null ? null : <span className="cell-line secondary">{item.pack}</span>}
                </td>
                <td className="figure" data-label={t("priceChecks.list.colPrice")}>
                  {formatAmount(item.amountXof)}
                </td>
                {done ? (
                  <>
                    <td data-label={t("priceChecks.list.colResult")}>
                      {item.outcome === null ? null : outcomeWords(item.outcome)}
                    </td>
                    <td className="when" data-label={t("priceChecks.list.colRecorded")}>
                      {item.recordedAt === null ? null : when(item.recordedAt)}
                    </td>
                  </>
                ) : (
                  <td className="when" data-label={t("priceChecks.list.colBefore")}>
                    {/* Still on the day's list: the shop has confirmed it again since, at the same amount. */}
                    {isPast(item.expiresAt, now)
                      ? t("priceChecks.list.again")
                      : t("priceChecks.list.before", { when: when(item.expiresAt) })}
                  </td>
                )}
                <td className="open">
                  <Link className="link-button" href={checkHref(item.id, list, cursor)} prefetch={false}>
                    <span>
                      {t(done ? "priceChecks.list.view" : "priceChecks.list.check")}
                      <span className="visually-hidden">
                        {" "}
                        {t("priceChecks.list.ofPrice", { product: item.title, shop: item.shop, zone: item.zone })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : done ? (
        <Empty title={t("priceChecks.list.emptyDoneTitle")} words={t("priceChecks.list.emptyDone")} clear={CHECKS} />
      ) : (
        <Empty title={t("priceChecks.list.emptyTitle")} words={t("priceChecks.list.empty")} />
      )}
      <PagesOfList
        next={page.next === null ? null : checksHref(list, page.next)}
        first={cursor === null ? null : checksHref(list)}
      />
    </>
  );
}
