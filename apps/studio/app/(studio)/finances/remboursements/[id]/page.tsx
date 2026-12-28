// S10 / Remboursement (spec §17, §19, §24, §27, §30; ux §20; studio §9.3; UX10; T1, T6, T7, T9, T13, T34, T38 to
// T41, T44, T56): one refund. What's wrong with it, or what it waits for, and what to do (./flow.tsx); then the
// refund itself, the payment it gives back from, each sum on its own line as the API gave it, what happened, and
// the references to copy. "Remboursé" stands on the partner's confirmation alone, and its words are quoted. A
// refund the API doesn't show reads like a missing one (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type RefundBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { lookChoices } from "../../../../../src/follow.ts";
import { endedAs, partnerWords, paymentHref, refundWords } from "../../../../../src/payments.ts";
import { idOf } from "../../../../../src/reading.ts";
import {
  headWords,
  isOver,
  listOf,
  pickRefund,
  refundHref,
  refundStepWords,
  waitsForDifference,
  whatBecomes,
  type Becomes,
  type Refund,
} from "../../../../../src/refunds.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { WithReferences } from "../../../assistance/masked.tsx";
import { AnotherPerson } from "../../../another-person.tsx";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CaseAboutIt } from "../../case-about.tsx";
import { DifferenceAboutIt } from "../../difference-about.tsx";
import { MoneyHistory, MoneyReferences } from "../../history.tsx";
import { Simulation } from "../../simulation.tsx";
import { RefundRecord } from "./flow.tsx";

export const metadata: Metadata = { title: t("refunds.page.pageTitle") };

type When = (at: string) => string;

export default async function RefundPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const refundId = idOf(id);
  const [result, roles] = await Promise.all([
    refundId === null
      ? null
      : call<RefundBody>("getStudioRefund", {
          method: "get",
          path: `/v1/studio/refunds/${encodeURIComponent(refundId)}`,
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
          <Refused operation="getStudioRefund" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("refunds.page.notFoundTitle")}>
        <p>{t("refunds.page.notFound")}</p>
      </PageHead>
    );
  }
  const refund = result.ok ? pickRefund(result.data) : null;
  if (refund === null) {
    return (
      <>
        <PageHead title={t("refunds.page.pageTitle")} />
        <StatusPanel tone="critical" title={t("refunds.page.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={refundHref(id, listOf(query), cursorIn(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const when: When = (at) => formatDateTime(at, { now: refund.serverTime });
  const { following } = refund;
  const nextLookAt = following?.nextLookAt ?? null;
  const trouble = troubleOf(refund);
  // The new one is another person's to make (FQ150).
  const yours = refund.canResend ? refund.yourPart : null;
  return (
    <RefundRecord
      // Another refund's page starts anew: the state of one never stands on another.
      key={refund.id}
      refund={{
        id: refund.id,
        version: refund.version,
        readAt: refund.serverTime,
        amountXof: refund.amountXof,
        canCheck: refund.canCheck,
        canResend: refund.canResend && yours === null,
        followed: !isOver(refund) && (refund.trouble !== null || following !== null),
        following,
        nextLook: nextLookAt === null ? null : when(nextLookAt),
        looks: lookChoices(refund.serverTime),
      }}
      trouble={
        yours === null ? (
          trouble
        ) : (
          <>
            {trouble}
            <AnotherPerson to="refund" part={yours} />
          </>
        )
      }
      goneHead={<PageHead title={t("refunds.page.pageTitle")} />}
      head={
        <PageHead title={<WithReferences text={t("refunds.page.title", { reference: refund.reference })} />}>
          <div className="head-line">
            <p className="badge">{refundWords(refund)}</p>
            <Simulation on={refund.simulated} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(refund.serverTime) })}</p>
          <CaseAboutIt about={refund.case} />
          <DifferenceAboutIt about={refund.difference} />
        </PageHead>
      }
      record={
        <>
          <ThisRefund refund={refund} when={when} />
          <ItsPayment refund={refund} />
        </>
      }
      history={
        <>
          <MoneyHistory steps={refund.history} words={(step) => refundStepWords(step, refund.history)} when={when} />
          <MoneyReferences
            references={[
              { label: t("refunds.page.ours"), reference: refund.reference },
              { label: t("payments.page.partners"), reference: refund.partnerReference },
              { label: t("refunds.page.payment"), reference: refund.paymentReference },
            ]}
          />
        </>
      }
    />
  );
}

/** What's wrong, and what it means for the buyer; what it waits for; or why it was closed. Null for a refund that
 * goes its way. One that never left, or that the partner never had, isn't said to have maybe reached the buyer, however
 * late it is. */
function troubleOf(refund: Refund): ReactNode {
  const { trouble, replacedBy, history } = refund;
  const becomes = whatBecomes(refund);
  const next = becomes === null ? null : <WhatNext becomes={becomes} refund={refund} />;
  // The way to that difference stands under the head of the page.
  const held = !waitsForDifference(refund) ? null : (
    <>
      <p>{t("refunds.page.mayLack")}</p>
      <p>{t(trouble === "refused" ? "refunds.page.resendAfterDifference" : "refunds.page.afterDifference")}</p>
    </>
  );
  if (trouble !== null) {
    const late = trouble !== "late" ? null : !refund.wasSent ? "unsent" : refund.next !== null ? "notReceived" : null;
    // « Remboursé » may stand above: it's said first how the partner had ended it (F13).
    const ended = trouble === "mismatch" ? endedAs(history) : null;
    return (
      <StatusPanel
        tone="critical"
        title={late === "unsent" ? t("refunds.page.unsentTitle") : headWords(refund)}
        titleId="trouble-title"
      >
        {ended === null ? null : (
          <p>{t(ended === "confirmed" ? "refunds.page.hadConfirmed" : "refunds.page.hadRefused")}</p>
        )}
        {late === "unsent" ? <p>{t("refunds.page.stillWaits")}</p> : null}
        {/* One it has no trace of is another than was asked in nothing: what becomes of it says the rest. */}
        {(late === "unsent" && held !== null) || (refund.noTrace && becomes !== null) ? null : (
          <p>{t(late === null ? `refunds.meaning.${trouble}` : `refunds.page.${late}`)}</p>
        )}
        {next}
        {held}
        {late === "unsent" && held === null ? <p className="secondary">{t("common.help")}</p> : null}
        {trouble === "refused" && !refund.canResend && held === null ? (
          <>
            <p>{t("refunds.page.notNow")}</p>
            <Link className="link-button" href={paymentHref(refund.paymentId)} prefetch={false}>
              {t("refunds.page.openPayment")}
            </Link>
          </>
        ) : null}
      </StatusPanel>
    );
  }
  if (refund.awaitingRecovery || held !== null) {
    return (
      <StatusPanel tone="neutral" title={t("refunds.page.awaitingTitle")} titleId="trouble-title">
        {/* When it waits for both, the badge under the title says it of the shop's money. */}
        {held ?? <p>{t("refunds.page.awaiting")}</p>}
      </StatusPanel>
    );
  }
  // Before a day has passed, nothing is wrong yet.
  if (next !== null) {
    return (
      <StatusPanel tone="neutral" title={t("refunds.noTrace")} titleId="trouble-title">
        {next}
      </StatusPanel>
    );
  }
  if (refund.state !== "cancelled") return null;
  // Closed for one of two reasons (the contract's RefundState): another took its place, or the partner had
  // already taken the payment back.
  return replacedBy === null ? (
    <StatusPanel tone="neutral" title={t("refunds.page.takenBackTitle")} titleId="trouble-title">
      <p>{t("refunds.page.closedTakenBack")}</p>
    </StatusPanel>
  ) : (
    <StatusPanel tone="neutral" title={t("refunds.page.replacedTitle")} titleId="trouble-title">
      <Link className="link-button" href={refundHref(replacedBy)} prefetch={false}>
        {t("refunds.page.replacedBy")}
      </Link>
    </StatusPanel>
  );
}

/** What becomes of one the partner has nothing of (T39, T41): the very same one leaves once more by itself; or something
 * keeps it here, and where that shows; or it leaves no more, and a difference may still be open. Then how it ends, unless
 * nobody has anything more to do. */
function WhatNext({ becomes, refund }: { readonly becomes: Becomes; readonly refund: Refund }) {
  const kept = becomes === "keptByDifference" || becomes === "keptByAnswer";
  const differs = !kept && refund.difference !== null && !refund.difference.resolved;
  return (
    <>
      <p>{t(`refunds.check.${becomes}`)}</p>
      {differs ? <p>{t("refunds.check.difference")}</p> : null}
      {becomes === "keptByAnswer" ? (
        <Link className="link-button" href={paymentHref(refund.paymentId)} prefetch={false}>
          {t("refunds.page.openPayment")}
        </Link>
      ) : null}
      {becomes === "again" || becomes === "takenBack" ? null : (
        <p>{t(kept || differs ? "refunds.check.closesOnceSettled" : "refunds.check.closes")}</p>
      )}
    </>
  );
}

function ThisRefund({ refund, when }: { readonly refund: Refund; readonly when: When }) {
  const { product, place, partner, confirmedAt, replaces } = refund;
  return (
    <section className="stack" aria-labelledby="refund-title">
      <h2 id="refund-title">{t("refunds.page.refundTitle")}</h2>
      <Facts
        facts={[
          { label: t("refunds.page.amount"), value: formatAmount(refund.amountXof), figure: true },
          { label: t("refunds.page.reason"), value: t(`payments.refundReason.${refund.reason}`) },
          product === null ? null : { label: t("refunds.page.product"), value: product },
          place === null ? null : { label: t("refunds.page.shop"), value: `${place.shop} · ${place.zone}` },
          // Finished, it's owed no more: the history has its dates.
          isOver(refund) ? null : { label: t("refunds.page.since"), value: when(refund.owedSince) },
          partner === null
            ? null
            : {
                label: t("refunds.page.lastWord"),
                value: `${partnerWords(partner.status)} · ${when(partner.at)}`,
              },
          confirmedAt === null ? null : { label: t("refunds.page.received"), value: when(confirmedAt) },
        ]}
      />
      {replaces === null ? null : (
        <Link className="link-button" href={refundHref(replaces)} prefetch={false}>
          {t("refunds.page.replaces")}
        </Link>
      )}
    </section>
  );
}

/** The payment it gives back from, whose sums hold every refund it has, this one included. */
function ItsPayment({ refund }: { readonly refund: Refund }) {
  const sum = (label: string, xof: number | null) =>
    xof === null || xof === 0 ? null : { label, value: formatAmount(xof), figure: true };
  return (
    <section className="stack" aria-labelledby="payment-title">
      <h2 id="payment-title">{t("refunds.page.paymentTitle")}</h2>
      <Facts
        facts={[
          { label: t("refunds.page.paid"), value: formatAmount(refund.receivedXof), figure: true },
          sum(t("refunds.page.fees"), refund.feesXof),
          sum(t("refunds.page.price.final"), refund.finalXof),
          sum(t("refunds.page.refund.confirmed"), refund.givenBackXof),
          sum(t("refunds.page.owed"), refund.owedBackXof),
          sum(t("refunds.page.takenBack"), refund.takenBackXof),
        ]}
      />
      <Link className="link-button" href={paymentHref(refund.paymentId)} prefetch={false}>
        {t("refunds.page.openPayment")}
      </Link>
    </section>
  );
}
