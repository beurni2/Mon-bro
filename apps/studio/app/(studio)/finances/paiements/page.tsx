// S09 / Recherche (spec §19, §24; ux §19; studio §9.1; T1, T6, T7, T9, T13, T34, T44): Finances' first page. A
// search by one whole reference (./search.tsx), what waits at the partner (../waiting.tsx), then the payments to
// check: what's wrong, who acts next, the shop, what was asked and what the partner took, and since when; in the
// API's order, those someone here must act on first, then the oldest. No total of money, and no list of every
// payment.
// Pages follow the API's cursor (`?curseur=`), opaque to Studio; one the API refuses (INVALID_REQUEST
// naming `cursor`) reads the first page. The payments to check that can't be read leave the search as it is.
// Only the fields shown reach the page (src/payments.ts). A session the API no longer takes (401) is signed
// out at /deconnexion; a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PaymentToCheckPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  paymentHref,
  partnerWords,
  paymentsHref,
  pickToCheck,
  toCheckQuery,
  type ToCheck,
  type ToCheckPage,
  type Trouble,
} from "../../../../src/payments.ts";
import { waitsSimulated } from "../../../../src/money-health.ts";
import { cursorIn } from "../../../../src/review-reports.ts";
import { t } from "../../../../src/page-strings.ts";
import { overview, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { Simulation } from "../simulation.tsx";
import { moneyHealth, Waiting } from "../waiting.tsx";
import { PaymentSearch } from "./search.tsx";
import { Sums } from "./sums.tsx";

export const metadata: Metadata = { title: t("payments.title") };

export default async function PaymentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const cursor = cursorIn(await searchParams);
  const [result, roles, work, health] = await Promise.all([
    call<PaymentToCheckPageBody>("listStudioPaymentsToCheck", {
      method: "get",
      path: `/v1/studio/payments-to-check${toCheckQuery(cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    overview(),
    // On the first page alone: what waits is said once.
    cursor === null ? moneyHealth(session.access_token) : null,
  ]);
  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(paymentsHref());
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation="listStudioPaymentsToCheck"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  const page = result.ok ? pickToCheck(result.data) : null;
  // A page past the first with nothing on it: what it held was settled since.
  if (cursor !== null && page !== null && page.items.length === 0) redirect(paymentsHref());

  const simulated =
    (page?.items.some((item) => item.simulated) ?? false) ||
    (work?.ok === true && work.data.finance?.simulated === true) ||
    waitsSimulated(health, "payments");
  return (
    <>
      <PageHead title={t("payments.title")}>
        <p id="reference-help">{t("payments.about")}</p>
        <Simulation on={simulated} />
      </PageHead>
      <PaymentSearch simulated={simulated}>
        {cursor === null ? <Waiting health={health} page="payments" /> : null}
        {page === null ? (
          <StatusPanel tone="critical" title={t("payments.toCheck.unavailableTitle")} role="alert">
            {!result.ok && result.kind === "error" ? (
              <>
                <p>{t("common.refusedRequest")}</p>
                <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
              </>
            ) : (
              <p>{t("common.unavailable")}</p>
            )}
            <p className="secondary">{t("common.help")}</p>
            <Link className="link-button" href={paymentsHref(cursor)} prefetch={false}>
              {t("common.retry")}
            </Link>
          </StatusPanel>
        ) : (
          <PaymentsToCheck page={page} cursor={cursor} />
        )}
      </PaymentSearch>
    </>
  );
}

function PaymentsToCheck({ page, cursor }: { readonly page: ToCheckPage; readonly cursor: string | null }) {
  const now = page.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const refreshed = <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>;
  if (page.items.length === 0) {
    return (
      <section className="empty" aria-labelledby="to-check-title">
        <h2 id="to-check-title">{t("payments.toCheck.emptyTitle")}</h2>
        <p>{t("payments.toCheck.empty")}</p>
        {refreshed}
      </section>
    );
  }
  return (
    <section className="stack" aria-labelledby="to-check-title">
      <h2 id="to-check-title">{t("payments.toCheck.title")}</h2>
      {refreshed}
      <table className="datatable worklist" aria-label={t("payments.toCheck.caption")}>
        <thead>
          <tr>
            <th scope="col">{t("payments.toCheck.colTrouble")}</th>
            <th scope="col">{t("payments.toCheck.colPayment")}</th>
            <th scope="col">{t("payments.toCheck.colShop")}</th>
            <th scope="col">{t("payments.toCheck.colAmount")}</th>
            <th scope="col">{t("payments.toCheck.colSince")}</th>
            <th scope="col">
              <span className="visually-hidden">{t("payments.toCheck.colAction")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {page.items.map((item) => (
            <Row key={item.id} item={item} href={paymentHref(item.id, cursor)} when={when} />
          ))}
        </tbody>
      </table>
      <PagesOfList
        next={page.next === null ? null : paymentsHref(page.next)}
        first={cursor === null ? null : paymentsHref()}
      />
    </section>
  );
}

/** The troubles that don't already say what the partner's last word was (studio §9.1). */
const AWAITED: ReadonlySet<Trouble> = new Set(["no_answer", "answers_disagree"]);

function Row({
  item,
  href,
  when,
}: {
  readonly item: ToCheck;
  readonly href: string;
  readonly when: (at: string) => string;
}) {
  return (
    <tr>
      <th scope="row">
        <span className="strong block">{t(`payments.trouble.${item.trouble}`)}</span>
        <span className="cell-line secondary">{t(`payments.waitsFor.${item.waitsFor}`)}</span>
      </th>
      <td data-label={t("payments.toCheck.colPayment")}>
        <span className="reference">{item.reference}</span>
      </td>
      <td data-label={t("payments.toCheck.colShop")}>
        {item.place === null ? (
          t("payments.toCheck.noShop")
        ) : (
          <>
            {item.place.shop}
            <span className="cell-line secondary">{item.place.zone}</span>
          </>
        )}
      </td>
      <td className="figure" data-label={t("payments.toCheck.colAmount")}>
        <Sums askedXof={item.askedXof} receivedXof={item.receivedXof} />
      </td>
      <td className="when" data-label={t("payments.toCheck.colSince")}>
        {when(item.since)}
        {item.partner !== null && AWAITED.has(item.trouble) ? (
          <span className="cell-line secondary">
            {t("payments.toCheck.lastWord", { said: partnerWords(item.partner.status), when: when(item.partner.at) })}
          </span>
        ) : null}
      </td>
      <td className="open">
        <Link className="link-button" href={href} prefetch={false}>
          <span>
            {t("payments.toCheck.open")}
            <span className="visually-hidden"> {t("payments.toCheck.openFor", { reference: item.reference })}</span>
          </span>
        </Link>
      </td>
    </tr>
  );
}
