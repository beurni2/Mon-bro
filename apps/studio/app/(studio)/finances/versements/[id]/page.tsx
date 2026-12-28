// S11 / Versement (spec §12, §16, §17, §19; ux §20; studio §9.1, §9.2; FQ124, FQ125; T1, T6, T7, T9, T13, T34, T38,
// T41, T43, T44): one payout. What's wrong with it and the one next step (./flow.tsx); then the payout, the account
// it goes to, the sales it pays, and what the partner holds for the shop, each sum as the API gave it; then what
// happened, and the references to copy. « Réglé » stands on the partner's confirmation alone. A payout the API
// doesn't show reads like a missing one (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type PayoutBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endedAs, partnerWords, paymentHref } from "../../../../../src/payments.ts";
import {
  accountLines,
  headWords,
  heldHref,
  listOf,
  payoutHref,
  payoutStepWords,
  pickPayout,
  refusalInDoubt,
  refusedOften,
  sendingHref,
  shopName,
  standsAs,
  type Payout,
} from "../../../../../src/payouts.ts";
import { idOf } from "../../../../../src/reading.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { WithReferences } from "../../../assistance/masked.tsx";
import { AnotherPerson } from "../../../another-person.tsx";
import { Facts, Lines } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CaseAboutIt } from "../../case-about.tsx";
import { DifferenceAboutIt } from "../../difference-about.tsx";
import { MoneyHistory, MoneyReferences } from "../../history.tsx";
import { Simulation } from "../../simulation.tsx";
import { ShopMoney } from "../shop-money.tsx";
import { Why } from "../why.tsx";
import { PayoutRecord } from "./flow.tsx";

export const metadata: Metadata = { title: t("payouts.page.pageTitle") };

type When = (at: string) => string;

export default async function PayoutPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const payoutId = idOf(id);
  const [result, roles] = await Promise.all([
    payoutId === null
      ? null
      : call<PayoutBody>("getStudioPayout", {
          method: "get",
          path: `/v1/studio/payouts/${encodeURIComponent(payoutId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
  ]);
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioPayout" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("payouts.page.notFoundTitle")}>
        <p>{t("payouts.page.notFound")}</p>
      </PageHead>
    );
  }
  const payout = result.ok ? pickPayout(result.data) : null;
  if (payout === null) {
    return (
      <>
        <PageHead title={t("payouts.page.pageTitle")} />
        <StatusPanel tone="critical" title={t("payouts.page.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={payoutHref(id, listOf(query), cursorIn(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const when: When = (at) => formatDateTime(at, { now: payout.serverTime });
  const { difference, branchId, branchMoney } = payout;
  return (
    <PayoutRecord
      // Another payout's page starts anew: the state of one never stands on another.
      key={payout.id}
      payoutId={payout.id}
      canCheck={payout.canCheck}
      trouble={troubleOf(payout, when)}
      sending={
        !payout.canSend ? null : payout.yourPart !== null ? (
          <AnotherPerson to="payout" part={payout.yourPart} />
        ) : (
          <Link className="primary" href={sendingHref(payout.id)} prefetch={false}>
            {t("payouts.page.send")}
          </Link>
        )
      }
      goneHead={<PageHead title={t("payouts.page.pageTitle")} />}
      head={
        <PageHead title={<WithReferences text={t("payouts.page.title", { reference: payout.reference })} />}>
          <div className="head-line">
            <p className="badge">{standsAs(payout)}</p>
            <Simulation on={payout.simulated} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(payout.serverTime) })}</p>
          <CaseAboutIt about={payout.case} opener="shop" />
          <DifferenceAboutIt about={difference} />
        </PageHead>
      }
      record={
        <>
          <ThisPayout payout={payout} when={when} />
          <ItsSales payout={payout} when={when} />
          <ShopMoney title={t("payouts.page.moneyTitle")} money={branchMoney}>
            {branchMoney.blockedXof === 0 ? null : (
              <Link className="link-button" href={heldHref({ state: "held", branch: branchId })} prefetch={false}>
                {t("payouts.page.held")}
              </Link>
            )}
            {branchMoney.waitingXof === 0 ? null : (
              <Link className="link-button" href={heldHref({ state: "waiting", branch: branchId })} prefetch={false}>
                {t("payouts.page.waitingSales")}
              </Link>
            )}
          </ShopMoney>
        </>
      }
      history={
        <>
          <MoneyHistory steps={payout.history} words={(step) => payoutStepWords(step, payout.history)} when={when} />
          <MoneyReferences
            references={[
              { label: t("payouts.page.ours"), reference: payout.reference },
              { label: t("payments.page.partners"), reference: payout.partnerReference },
            ]}
          />
        </>
      }
    />
  );
}

/** What's wrong, and what it means for the shop: one to send whose money the partner has refused more than once; an answer
 * still to come or to be read, after how the partner had ended the payout if it had; or its refusal. Once refused, another
 * answer of the partner, or its statement (S12), may show that it paid all the same: its sales then wait until that's
 * settled (F13). */
function troubleOf(payout: Payout, when: When): ReactNode {
  const { trouble, refusal, difference, history, canCheck, next, refusedBefore, lastRefused } = payout;
  if (refusedOften(payout)) {
    return (
      <StatusPanel
        tone="critical"
        title={t("payouts.refusedBefore", { n: String(refusedBefore) })}
        titleId="trouble-title"
      >
        <p>{t("payouts.page.askWhy")}</p>
        {lastRefused === null ? null : (
          <Link className="link-button" href={payoutHref(lastRefused.id, "over")} prefetch={false}>
            {t("payouts.page.openLastRefused", { reference: lastRefused.reference })}
          </Link>
        )}
      </StatusPanel>
    );
  }
  if (trouble !== null) {
    const ended = endedAs(history);
    return (
      <StatusPanel tone="critical" title={headWords(payout)} titleId="trouble-title">
        {ended === null ? null : (
          <p>{t(ended === "confirmed" ? "payouts.page.hadConfirmed" : "payouts.page.hadRefused")}</p>
        )}
        {next !== null && payout.noTrace ? null : (
          <p>
            {t(
              next !== null
                ? "payouts.page.notReceived"
                : // Refused, its sales may have left since in another payout.
                  trouble === "no_answer" && ended === "failed"
                  ? "payouts.page.maybeReceived"
                  : `payouts.meaning.${trouble}`,
            )}
          </p>
        )}
        <WhatNext payout={payout} when={when} />
      </StatusPanel>
    );
  }
  // Before a day has passed, nothing is wrong yet.
  if (next !== null) {
    return (
      <StatusPanel tone="neutral" title={t("payouts.noTrace")} titleId="trouble-title">
        <WhatNext payout={payout} when={when} />
      </StatusPanel>
    );
  }
  if (refusal === null) return null;
  const otherAnswer = refusalInDoubt(payout);
  const paidAfterAll = difference !== null && !difference.resolved;
  return (
    <StatusPanel
      tone="critical"
      title={
        paidAfterAll || otherAnswer
          ? t("payouts.page.paidAfterAllTitle")
          : // While its record is still to be asked, no other payout takes its sales.
            refusal === "other" && !canCheck
            ? t("payouts.page.paidLaterTitle")
            : headWords(payout)
      }
      titleId="trouble-title"
    >
      <p>
        {t(
          paidAfterAll
            ? "payouts.page.paidAfterAll"
            : otherAnswer
              ? "payouts.page.otherAnswer"
              : `payouts.meaning.${refusal}`,
        )}
      </p>
    </StatusPanel>
  );
}

/** What becomes of one the partner has nothing of (T41, T42): the very same one leaves once more by itself; or something
 * keeps it here, each reason with the way to where it's settled; or it leaves no more. Then how it ends. */
function WhatNext({ payout, when }: { readonly payout: Payout; readonly when: When }) {
  const { next, noTrace, keptBy } = payout;
  if (next === null) return null;
  if (next === "again") return <p>{t("payouts.check.again")}</p>;
  return (
    <>
      <p>{t(`payouts.check.${noTrace ? "toldOf" : next}`)}</p>
      {next === "kept" && keptBy.length === 0 ? <p>{t("payouts.check.waits")}</p> : null}
      {keptBy.length === 0 ? null : (
        <ul className="plain-list">
          {keptBy.map((hold, index) => (
            // One reason may keep it twice, in two records: their order is the key.
            <li key={index}>
              <Why hold={hold} of="payout" when={when} />
            </li>
          ))}
        </ul>
      )}
      <p>{t("payouts.check.closes")}</p>
    </>
  );
}

function ThisPayout({ payout, when }: { readonly payout: Payout; readonly when: When }) {
  const { account, partner, feesXof, state, endedAt } = payout;
  return (
    <section className="stack" aria-labelledby="payout-title">
      <h2 id="payout-title">{t("payouts.page.payoutTitle")}</h2>
      <Facts
        facts={[
          { label: t("payouts.page.amount"), value: formatAmount(payout.amountXof), figure: true },
          feesXof === 0 ? null : { label: t("payouts.page.fees"), value: formatAmount(feesXof), figure: true },
          { label: t("payouts.page.shop"), value: shopName(payout.place) },
          {
            label: t("payouts.page.account"),
            value: (
              <Lines
                lines={[...accountLines(account), t("payouts.page.verified", { when: when(account.verifiedAt) })]}
              />
            ),
          },
          partner === null
            ? null
            : {
                label: t("payments.page.lastWord"),
                value: `${partnerWords(partner.status)} · ${when(partner.at)}`,
              },
          state !== "paid" || endedAt === null ? null : { label: t("payouts.page.received"), value: when(endedAt) },
        ]}
      />
    </section>
  );
}

/** The sales it pays, each with the payment it was bought with. */
function ItsSales({ payout, when }: { readonly payout: Payout; readonly when: When }) {
  return (
    <section className="stack" aria-labelledby="sales-title">
      <h2 id="sales-title">{t("payouts.page.salesTitle")}</h2>
      <table className="datatable worklist" aria-labelledby="sales-title">
        <thead>
          <tr>
            <th scope="col">{t("payouts.page.colProduct")}</th>
            <th scope="col">{t("payouts.page.colAmount")}</th>
            <th scope="col">{t("payouts.page.colCollected")}</th>
            <th scope="col">
              <span className="visually-hidden">{t("payouts.list.colAction")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {payout.sales.map((sale) => (
            <tr key={sale.reference}>
              <th scope="row">
                {sale.product}
                <span className="cell-line reference">{sale.reference}</span>
              </th>
              <td className="figure" data-label={t("payouts.page.colAmount")}>
                {formatAmount(sale.amountXof)}
              </td>
              <td className="when" data-label={t("payouts.page.colCollected")}>
                {when(sale.collectedAt)}
              </td>
              <td className="open">
                <Link className="link-button" href={paymentHref(sale.paymentId)} prefetch={false}>
                  <span>
                    {t("payouts.page.openPayment")}
                    <span className="visually-hidden">
                      {" "}
                      {t("payouts.page.openPaymentFor", { reference: sale.reference })}
                    </span>
                  </span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
