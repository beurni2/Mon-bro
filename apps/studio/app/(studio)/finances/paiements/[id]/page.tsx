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
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { CopyButton } from "../../../assistance/copy-button.tsx";
import { WithReferences } from "../../../assistance/masked.tsx";
import { Facts, Lines } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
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
        </PageHead>
      }
      record={
        <>
          <Money payment={payment} when={when} />
          {payment.sale === null ? null : <SaleSection sale={payment.sale} when={when} />}
          {payment.refunds.length === 0 ? null : <Refunds payment={payment} when={when} />}
        </>
      }
      history={
        <>
          <History payment={payment} when={when} />
          <References payment={payment} />
        </>
      }
    />
  );
}

/** A payment confirmed that serves no sale: it came too late, twice or unasked, and all of it goes back (T35). */
const placeless = (payment: Payment) => payment.state === "confirmed" && !payment.hasPlace;
const troubled = (payment: Payment) => payment.check !== null || payment.repeats !== null || placeless(payment);
/** Whether the partner ever said this payment went through, whatever it says now. */
const saidConfirmed = ({ partner, history }: Payment) =>
  partner?.status === "confirmed" || history.some((step) => step.said === "confirmed");

/** What's wrong, what it means for the buyer, and who acts next. */
function Trouble({ payment, when }: { readonly payment: Payment; readonly when: When }) {
  const { check, repeats, state } = payment;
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
        <p>{t(`payments.meaning.${check.trouble}`)}</p>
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

/** Why the shop's share is where it is: every reason that holds it, or when it can leave. */
function shareWhy({ share, collectedAt }: Sale, when: When): readonly string[] {
  if (share.state === "waiting") {
    if (share.payableFrom !== null) return [t("payments.shareFrom", { when: when(share.payableFrom) })];
    return collectedAt === null ? [t("payments.sharePickup")] : [];
  }
  return share.reasons.map((reason) => t(`payments.hold.${reason}`));
}

function SaleSection({ sale, when }: { readonly sale: Sale; readonly when: When }) {
  const why = shareWhy(sale, when);
  const { share } = sale;
  return (
    <section className="stack" aria-labelledby="sale-title">
      <h2 id="sale-title">{t("payments.page.saleTitle")}</h2>
      <Facts
        facts={[
          { label: t("payments.page.product"), value: sale.product },
          { label: t("payments.page.shop"), value: `${sale.place.shop} · ${sale.place.zone}` },
          { label: t("payments.page.state"), value: t(`payments.order.${sale.state}`) },
          { label: t("payments.page.maximum"), value: formatAmount(sale.maximumXof), figure: true },
          sale.finalXof === null
            ? null
            : { label: t("payments.page.price.final"), value: formatAmount(sale.finalXof), figure: true },
          sale.collectedAt === null ? null : { label: t("payments.page.collected"), value: when(sale.collectedAt) },
          {
            label: t("payments.page.share"),
            value: (
              <>
                <span className="strong block">
                  {share.state === "undecided" || share.state === "none"
                    ? t(`payments.share.${share.state}`)
                    : `${formatAmount(share.amountXof)} · ${t(`payments.share.${share.state}`)}`}
                </span>
                <Lines lines={why} />
              </>
            ),
          },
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
            <tr key={refund.reference}>
              <th scope="row">
                <span className="strong reference">{refund.reference}</span>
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

function History({ payment, when }: { readonly payment: Payment; readonly when: When }) {
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("payments.page.historyTitle")}</h2>
      <ol className="history">
        {payment.history.map((step, index) => (
          // Two steps may be recorded at one instant: their order is the key.
          <li key={index}>
            <div className="history-head">
              <h3>{stepWords(step)}</h3>
              <p className="secondary">
                {step.by === null
                  ? when(step.at)
                  : `${step.by === "" ? t("payments.page.byTeam") : t("payments.page.by", { name: step.by })} · ${when(step.at)}`}
              </p>
            </div>
            {step.amountXof === null ? null : <p className="figure">{formatAmount(step.amountXof)}</p>}
            {step.effectiveAt === null || step.effectiveAt === step.at ? null : (
              <p className="secondary">{t("payments.page.effective", { when: when(step.effectiveAt) })}</p>
            )}
            {step.note === null ? null : <p className="kept-text note">{step.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function References({ payment }: { readonly payment: Payment }) {
  const copied = (label: string, reference: string | null) =>
    reference === null
      ? null
      : {
          label,
          value: (
            <>
              <span className="reference">{reference}</span>
              <CopyButton reference={reference} />
            </>
          ),
        };
  return (
    <section className="card stack" aria-labelledby="references-title">
      <h2 id="references-title">{t("payments.page.referencesTitle")}</h2>
      <Facts
        facts={[
          copied(t("payments.page.ours"), payment.reference),
          copied(t("payments.page.partners"), payment.partnerReference),
          copied(t("payments.page.sale"), payment.sale?.reference ?? null),
          copied(t("payments.page.account"), payment.accountReference),
        ]}
      />
    </section>
  );
}
