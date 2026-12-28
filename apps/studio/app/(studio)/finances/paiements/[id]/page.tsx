// S09 / Paiement (spec §13, §15 to §17, §19, §24, §27; ux §19; studio §9.2; T1, T6, T7, T9, T13, T34, T35, T38,
// T41 to T44, T56): one payment. What's wrong with it and what to do (./check.tsx); then the sums, each its
// own line; the sale it's for, with the shop's share and every reason that holds it; its refunds; what
// happened, what Mon Bro asked and what the partner answered told apart; and the references, to copy. The
// partner's words are quoted, never turned into a state of ours, and never its raw messages. The buyer is
// their account's reference alone. A payment the API doesn't show reads like a missing one (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type PaymentBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  paymentHref,
  partnerWords,
  paymentIdOf,
  paymentWords,
  pickPayment,
  refundWords,
  stepWords,
  type Payment,
  type Sale,
} from "../../../../../src/payments.ts";
import { planHref } from "../../../../../src/plans.ts";
import { refundHref } from "../../../../../src/refunds.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { WithReferences } from "../../../assistance/masked.tsx";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CaseAboutIt } from "../../case-about.tsx";
import { DifferenceAboutIt } from "../../difference-about.tsx";
import { MoneyHistory, MoneyReferences } from "../../history.tsx";
import { shareFact } from "../../share.tsx";
import { Simulation } from "../../simulation.tsx";
import { PaymentRecord } from "./check.tsx";

export const metadata: Metadata = { title: t("payments.page.pageTitle") };

type When = (at: string) => string;

export default async function PaymentPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const paymentId = paymentIdOf(id);
  const [result, roles] = await Promise.all([
    paymentId === null
      ? null
      : call<PaymentBody>("getStudioPayment", {
          method: "get",
          path: `/v1/studio/payments/${encodeURIComponent(paymentId)}`,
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
          <Refused operation="getStudioPayment" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("payments.page.notFoundTitle")}>
        <p>{t("payments.page.notFound")}</p>
      </PageHead>
    );
  }
  const payment = result.ok ? pickPayment(result.data) : null;
  if (payment === null) {
    return (
      <>
        <PageHead title={t("payments.page.pageTitle")} />
        <StatusPanel tone="critical" title={t("payments.page.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={paymentHref(id, cursorIn(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const when: When = (at) => formatDateTime(at, { now: payment.serverTime });
  return (
    <PaymentRecord
      paymentId={payment.id}
      canCheck={payment.canCheck}
      trouble={<Trouble payment={payment} when={when} />}
      troubled={troubled(payment)}
      goneHead={<PageHead title={t("payments.page.pageTitle")} />}
      head={
        <PageHead title={<WithReferences text={t("payments.page.title", { reference: payment.reference })} />}>
          <div className="head-line">
            <p className="badge">{paymentWords(payment.state)}</p>
            <Simulation on={payment.simulated} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(payment.serverTime) })}</p>
          <CaseAboutIt about={payment.case} />
          <CaseAboutIt about={payment.recovery} opener="server" />
          <DifferenceAboutIt about={payment.difference} />
        </PageHead>
      }
      record={
        <>
          <Money payment={payment} when={when} />
          {payment.sale === null ? null : (
            <SaleSection sale={payment.sale} takenBack={payment.takenBackXof !== null} when={when} />
          )}
          {payment.refunds.length === 0 ? null : <Refunds payment={payment} when={when} />}
        </>
      }
      history={
        <>
          <MoneyHistory
            steps={payment.history}
            // Mon Bro started no such payment: the partner's word is the first it knew of it (T35).
            words={(step) =>
              step.kind === "created" && unasked(payment) ? t("payments.page.unaskedStep") : stepWords(step)
            }
            when={when}
          />
          <MoneyReferences
            references={[
              { label: t("payments.page.ours"), reference: payment.reference },
              { label: t("payments.page.partners"), reference: payment.partnerReference },
              { label: t("payments.page.sale"), reference: payment.sale?.reference ?? null },
              { label: t("payments.page.account"), reference: payment.accountReference },
            ]}
          />
        </>
      }
    />
  );
}

/** A payment confirmed that serves no sale: it came too late, twice or unasked, and all of it goes back (T35). */
const placeless = (payment: Payment) => payment.state === "confirmed" && !payment.hasPlace;
/** A debit Mon Bro never asked for: no sale's, or a second one for the same instruction. */
const unasked = ({ sale, repeats }: Payment) => sale === null || repeats !== null;
const troubled = (payment: Payment) => payment.check !== null || payment.repeats !== null || placeless(payment);
/** Whether the partner ever said this payment went through, whatever it says now. */
const saidConfirmed = ({ partner, history }: Payment) =>
  partner?.status === "confirmed" || history.some((step) => step.said === "confirmed");

/** What's wrong, what it means for the buyer, and who acts next. */
function Trouble({ payment, when }: { readonly payment: Payment; readonly when: When }) {
  const { check, repeats, state } = payment;
  const otherShop = payment.forAnotherShop && check?.trouble === "mismatch";
  // A second debit, said so only once the partner itself has said it took it.
  const twice =
    repeats !== null && (saidConfirmed(payment) || state === "confirmed" || state === "reversed") ? (
      <p>{t("payments.page.twice")}</p>
    ) : null;
  const first =
    repeats === null ? null : (
      <Link className="link-button" href={paymentHref(repeats)} prefetch={false}>
        {t("payments.page.first")}
      </Link>
    );
  if (check !== null) {
    return (
      <StatusPanel
        tone={check.waitsFor === "operator" ? "critical" : "neutral"}
        title={t(`payments.trouble.${check.trouble}`)}
        titleId="trouble-title"
      >
        {twice}
        <p>{t(otherShop ? "payments.meaning.other_shop" : `payments.meaning.${check.trouble}`)}</p>
        {(check.trouble === "not_asked" || check.trouble === "wrong_amount" || otherShop) &&
        payment.difference !== null ? (
          <p>{t("payments.page.giveBack")}</p>
        ) : null}
        <p className="strong">{t(`payments.waitsFor.${check.waitsFor}`)}</p>
        {check.waitsFor === "partner" ? <p>{t("payments.page.stillAsking")}</p> : null}
        <p className="secondary">{t("payments.page.since", { when: when(check.since) })}</p>
        {first}
      </StatusPanel>
    );
  }
  if (repeats !== null) {
    return (
      <StatusPanel tone="neutral" title={t("payments.page.twiceTitle")} titleId="trouble-title">
        {twice}
        <Owed payment={payment} />
        {first}
      </StatusPanel>
    );
  }
  // Why, only as its refund says it: an unasked debit or another sum isn't one come too late.
  return placeless(payment) ? (
    <StatusPanel
      tone="neutral"
      title={t(payment.sale === null ? "payments.page.noSaleTitle" : "payments.page.noPlaceTitle")}
      titleId="trouble-title"
    >
      {payment.refunds.some((refund) => refund.reason === "no_place") ? <p>{t("payments.page.late")}</p> : null}
      <Owed payment={payment} />
    </StatusPanel>
  ) : null;
}

/** That all of it goes back: still to send, or already with the partner. */
function Owed({ payment: { owedBackXof, refunds } }: { readonly payment: Payment }) {
  if (owedBackXof === 0) return null;
  const open = refunds.filter(({ state }) => state !== "confirmed" && state !== "cancelled");
  const sent = open.length > 0 && open.every(({ state }) => state === "in_progress");
  return <p className="strong">{t(sent ? "payments.page.goingBack" : "payments.page.allOwed")}</p>;
}

/** What the partner took; or that it took nothing, that it didn't say how much, or that it hasn't said. */
function received(payment: Payment): string {
  const { receivedXof, state, partner } = payment;
  if (receivedXof !== null) return formatAmount(receivedXof);
  switch (state) {
    case "failed":
      // An instruction the partner never had may still be debited later (T35): nothing is known, no more.
      return t(partner?.status === "not_received" ? "payments.page.noDebitKnown" : "payments.page.nothingTaken");
    case "confirmed":
    case "reversed":
      return t("payments.page.notSaid");
    case "pending":
    case "to_verify":
      return t(saidConfirmed(payment) ? "payments.page.notSaid" : "payments.page.notReceived");
  }
}

function Money({ payment, when }: { readonly payment: Payment; readonly when: When }) {
  const { kind, amountXof, feesXof, givenBackXof, owedBackXof, network, partner, takenBackXof, takenBackAt } = payment;
  return (
    <section className="stack" aria-labelledby="money-title">
      <h2 id="money-title">{t("payments.page.moneyTitle")}</h2>
      <Facts
        facts={[
          kind === null ? null : { label: t("payments.page.kind"), value: t(`payments.kind.${kind}`) },
          amountXof === null ? null : { label: t("payments.page.asked"), value: formatAmount(amountXof), figure: true },
          feesXof === null ? null : { label: t("payments.page.fees"), value: formatAmount(feesXof), figure: true },
          {
            label: t("payments.page.received"),
            value: received(payment),
            figure: payment.receivedXof !== null,
          },
          payment.forAnotherShop
            ? { label: t("payments.page.takenFor"), value: t("payments.page.takenForAnother") }
            : null,
          takenBackXof === null && takenBackAt === null
            ? null
            : {
                label: t("payments.page.takenBack"),
                value: [
                  takenBackXof === null ? null : formatAmount(takenBackXof),
                  takenBackAt === null ? null : when(takenBackAt),
                ]
                  .filter((part) => part !== null)
                  .join(" · "),
              },
          givenBackXof === 0
            ? null
            : { label: t("payments.page.refund.confirmed"), value: formatAmount(givenBackXof), figure: true },
          owedBackXof === 0
            ? null
            : { label: t("payments.page.owedBack"), value: formatAmount(owedBackXof), figure: true },
          partner === null
            ? null
            : {
                label: t("payments.page.lastWord"),
                value: `${partnerWords(partner.status)} · ${when(partner.at)}`,
              },
          network === null ? null : { label: t("payments.page.network"), value: network },
        ]}
      />
    </section>
  );
}

function SaleSection({
  sale,
  takenBack,
  when,
}: {
  readonly sale: Sale;
  readonly takenBack: boolean;
  readonly when: When;
}) {
  return (
    <section className="stack" aria-labelledby="sale-title">
      <h2 id="sale-title">{t("payments.page.saleTitle")}</h2>
      <Facts
        facts={[
          { label: t("payments.page.product"), value: sale.product },
          { label: t("payments.page.shop"), value: `${sale.place.shop} · ${sale.place.zone}` },
          // Whoever reads a payment may read its plan.
          sale.planId === null
            ? null
            : {
                label: t("plans.page.pageTitle"),
                value: (
                  <Link className="link-button" href={planHref(sale.planId)} prefetch={false}>
                    {t("plans.acts.toPlan")}
                  </Link>
                ),
              },
          { label: t("payments.page.state"), value: t(`payments.order.${sale.state}`) },
          { label: t("payments.page.maximum"), value: formatAmount(sale.maximumXof), figure: true },
          sale.finalXof === null
            ? null
            : { label: t("payments.page.price.final"), value: formatAmount(sale.finalXof), figure: true },
          sale.collectedAt === null ? null : { label: t("payments.page.collected"), value: when(sale.collectedAt) },
          shareFact(sale, when, takenBack),
        ]}
      />
    </section>
  );
}

function Refunds({ payment, when }: { readonly payment: Payment; readonly when: When }) {
  return (
    <section className="stack" aria-labelledby="refunds-title">
      <h2 id="refunds-title">{t("payments.page.refundsTitle")}</h2>
      <table className="datatable worklist" aria-label={t("payments.page.refundsCaption")}>
        <thead>
          <tr>
            <th scope="col">{t("payments.page.colRefund")}</th>
            <th scope="col">{t("payments.page.colReason")}</th>
            <th scope="col">{t("payments.page.colAmount")}</th>
            <th scope="col">{t("payments.page.colState")}</th>
          </tr>
        </thead>
        <tbody>
          {payment.refunds.map((refund) => (
            <tr key={refund.id}>
              <th scope="row">
                <Link className="link-button" href={refundHref(refund.id)} prefetch={false}>
                  <span>
                    <span className="visually-hidden">{t("payments.page.openRefund")} </span>
                    <span className="reference">{refund.reference}</span>
                  </span>
                </Link>
              </th>
              <td data-label={t("payments.page.colReason")}>{t(`payments.refundReason.${refund.reason}`)}</td>
              <td className="figure" data-label={t("payments.page.colAmount")}>
                {formatAmount(refund.amountXof)}
              </td>
              <td data-label={t("payments.page.colState")}>
                {refundWords(refund)}
                <span className="cell-line secondary">
                  {refund.confirmedAt === null
                    ? t("payments.page.updated", { when: when(refund.updatedAt) })
                    : when(refund.confirmedAt)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
