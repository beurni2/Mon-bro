// S12 / Différence (spec §15 to §17, §19; ux §20; studio §9; F13; T1, T6, T7, T9, T13, T14, T34, T38, T40, T44): one thing
// the partner and Mon Bro's accounts don't say alike, a record of its own: no case is opened beside it (F13). How they
// differ and what to do (./flow.tsx); then the two sides next to each other, as they were compared, and the way to the
// payment, the refund, the payout and the statement; the money it holds, and no other's; the corrections proposed,
// under the sides they never change (T40); the proofs, the history and the references. A difference the API doesn't
// show reads like a missing one (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DifferenceBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  differenceHref,
  differenceProofHref,
  differenceStepWords,
  listOf,
  meaningWords,
  movementWords,
  pickDifference,
  sideWords,
  type Correction,
  type Difference,
  type DifferenceSide,
} from "../../../../../src/differences.ts";
import { lookChoices } from "../../../../../src/follow.ts";
import { paymentHref } from "../../../../../src/payments.ts";
import { payoutHref } from "../../../../../src/payouts.ts";
import { idOf } from "../../../../../src/reading.ts";
import { refundHref } from "../../../../../src/refunds.ts";
import { cursorIn } from "../../../../../src/review-reports.ts";
import { gapWords, statementHref } from "../../../../../src/statements.ts";
import { t } from "../../../../../src/strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { ProofsSection } from "../../../assistance/dossiers/[id]/money.tsx";
import { WithReferences } from "../../../assistance/masked.tsx";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { MoneyHistory, MoneyReferences } from "../../history.tsx";
import { Simulation } from "../../simulation.tsx";
import { DifferenceRecord } from "./flow.tsx";

export const metadata: Metadata = { title: t("differences.page.pageTitle") };

type When = (at: string) => string;

export default async function DifferencePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const differenceId = idOf(id);
  const [result, roles] = await Promise.all([
    differenceId === null
      ? null
      : call<DifferenceBody>("getStudioDifference", {
          method: "get",
          path: `/v1/studio/differences/${encodeURIComponent(differenceId)}`,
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
          <Refused operation="getStudioDifference" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("differences.page.notFoundTitle")}>
        <p>{t("differences.page.notFound")}</p>
      </PageHead>
    );
  }
  const place = [listOf(query), cursorIn(query)] as const;
  const difference = result.ok ? pickDifference(result.data) : null;
  if (difference === null) {
    return (
      <>
        <PageHead title={t("differences.page.pageTitle")} />
        <StatusPanel tone="critical" title={t("differences.page.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={differenceHref(id, ...place)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const when: When = (at) => formatDateTime(at, { now: difference.serverTime });
  const { following, ours, partner } = difference;
  const nextLookAt = following?.nextLookAt ?? null;
  const [partners, partnersInOurs] = [partner?.reference ?? null, ours?.reference ?? null];
  return (
    <DifferenceRecord
      // Another difference's page starts anew: the state of one never stands on another.
      key={difference.id}
      difference={{
        id: difference.id,
        version: difference.version,
        readAt: difference.serverTime,
        canCheck: difference.canCheck,
        settled: difference.state === "settled",
        following,
        nextLook: nextLookAt === null ? null : when(nextLookAt),
        looks: lookChoices(difference.serverTime),
      }}
      goneHead={<PageHead title={t("differences.page.pageTitle")} />}
      head={
        <PageHead title={<WithReferences text={t("differences.page.title", { reference: difference.reference })} />}>
          <div className="head-line">
            <p className="badge">{t(`differences.state.${difference.state}`)}</p>
            <Simulation on={difference.simulated} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(difference.serverTime) })}</p>
        </PageHead>
      }
      record={
        <>
          <TwoSides difference={difference} when={when} />
          <HeldMoney blocks={difference.blocks} />
          <Corrections corrections={difference.corrections} when={when} />
        </>
      }
      history={
        <>
          <ProofsSection
            proofs={difference.proofs}
            attachHref={differenceProofHref(difference.id, ...place)}
            when={when}
          />
          <MoneyHistory steps={difference.history} words={differenceStepWords} when={when} />
          <MoneyReferences
            references={[
              { label: t("differences.page.reference"), reference: difference.reference },
              { label: t("differences.page.partnerReference"), reference: partners },
              {
                label: t("differences.page.partnerReferenceOurs"),
                reference: partnersInOurs === partners ? null : partnersInOurs,
              },
            ]}
          />
        </>
      }
    >
      <Standing difference={difference} when={when} />
    </DifferenceRecord>
  );
}

/** How the two sides differ; or, once settled, by what. */
function Standing({ difference, when }: { readonly difference: Difference; readonly when: When }) {
  const { kind, state, settledBy, settledAt, canCheck } = difference;
  if (state !== "settled") {
    return (
      <StatusPanel tone="critical" title={t(`differences.kind.${kind}`)} titleId="standing-title">
        <p>{meaningWords(difference)}</p>
        {canCheck ? null : <p>{t("differences.check.cannot")}</p>}
      </StatusPanel>
    );
  }
  return (
    <StatusPanel tone="neutral" title={t("differences.page.settledTitle")} titleId="standing-title">
      {settledBy === null ? null : <p>{t(`differences.settledBy.${settledBy}`)}</p>}
      {settledAt === null ? null : <p className="secondary">{when(settledAt)}</p>}
    </StatusPanel>
  );
}

/** What moved, as each side has it. The sums are as they were compared: a correction never changes them (T40). */
function TwoSides({ difference, when }: { readonly difference: Difference; readonly when: When }) {
  const { kind, state, ours, partner, gapXof, payment, refund, payout, statementId } = difference;
  // Until it's settled, the panel says what moved and how the two differ. With one side alone, the sum is that side's.
  const facts = [
    ...(state === "settled"
      ? [
          { label: t("differences.page.movement"), value: movementWords(difference) },
          { label: t("differences.page.kind"), value: t(`differences.kind.${kind}`) },
        ]
      : []),
    ...(kind === "amount" || kind === "twice"
      ? [{ label: t("differences.page.gap"), value: gapWords(gapXof), figure: true }]
      : []),
  ];
  const side = (label: string, one: DifferenceSide | null) => (
    <tr>
      <th scope="row">{label}</th>
      <td className="figure" data-label={t("differences.page.colAmount")}>
        {sideWords(one)}
        {one?.onlyAsked === true ? (
          <span className="cell-line secondary">{t("differences.page.onlyAsked")}</span>
        ) : null}
      </td>
      <td className="when" data-label={one === null ? undefined : t("differences.page.colAt")}>
        {one === null ? null : when(one.at)}
      </td>
    </tr>
  );
  return (
    <section className="stack" aria-labelledby="sides-title">
      <h2 id="sides-title">{t(state === "settled" ? "differences.page.sidesThen" : "differences.page.sidesTitle")}</h2>
      {facts.length === 0 ? null : <Facts facts={facts} />}
      <table className="datatable" aria-labelledby="sides-title">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">{t("differences.page.colSide")}</span>
            </th>
            <th scope="col">{t("differences.page.colAmount")}</th>
            <th scope="col">{t("differences.page.colAt")}</th>
          </tr>
        </thead>
        <tbody>
          {side(t("differences.page.ours"), ours)}
          {side(t("differences.page.partner"), partner)}
        </tbody>
      </table>
      <div className="actions-row">
        {payment === null ? null : (
          <Link className="link-button" href={paymentHref(payment.id)} prefetch={false}>
            {t("differences.page.openPayment", { reference: payment.reference })}
          </Link>
        )}
        {refund === null ? null : (
          <Link className="link-button" href={refundHref(refund.id)} prefetch={false}>
            {t("payouts.held.openRefund", { reference: refund.reference })}
          </Link>
        )}
        {payout === null ? null : (
          <Link className="link-button" href={payoutHref(payout.id)} prefetch={false}>
            {t("differences.page.openPayout", { reference: payout.reference })}
          </Link>
        )}
        {statementId === null ? null : (
          <Link className="link-button" href={statementHref(statementId)} prefetch={false}>
            {t("differences.page.openStatement")}
          </Link>
        )}
      </div>
    </section>
  );
}

/** The sales whose money it holds, and no other's (F13). */
function HeldMoney({ blocks }: { readonly blocks: Difference["blocks"] }) {
  if (blocks.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="held-title">
      <h2 id="held-title">{t("differences.page.blocksTitle")}</h2>
      <p>{t("differences.page.blocks")}</p>
      <table className="datatable" aria-labelledby="held-title">
        <thead>
          <tr>
            <th scope="col">{t("differences.page.colSale")}</th>
            <th scope="col">{t("differences.page.colShop")}</th>
            <th scope="col">{t("differences.page.colShare")}</th>
          </tr>
        </thead>
        <tbody>
          {blocks.map(({ reference, place, shareXof }) => (
            <tr key={reference}>
              <th scope="row">
                <span className="reference">{reference}</span>
              </th>
              <td data-label={t("differences.page.colShop")}>
                {place.shop}
                <span className="cell-line secondary">{place.zone}</span>
              </td>
              <td className="figure" data-label={t("differences.page.colShare")}>
                {formatAmount(shareXof)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Each correction proposed, the last first: what it says happened, where it stands, and who said so (FQ127). */
function Corrections({ corrections, when }: { readonly corrections: readonly Correction[]; readonly when: When }) {
  if (corrections.length === 0) return null;
  const who = (name: string, at: string) =>
    t("differences.correction.who", { name: name === "" ? t("refunds.list.team") : name, when: when(at) });
  return (
    <section className="stack" aria-labelledby="corrections-title">
      <h2 id="corrections-title">{t("differences.correction.title")}</h2>
      {corrections.map(({ reference, kind, state, amountXof, reason, by, proposedAt, decidedBy, decidedAt, note }) => (
        <div key={reference} className="stack">
          <div className="head-line">
            <h3>{t(`differences.correction.kind.${kind}`)}</h3>
            <p className="badge">{t(`differences.correction.state.${state}`)}</p>
          </div>
          <Facts
            facts={[
              amountXof === null
                ? null
                : { label: t("differences.correction.amount"), value: formatAmount(amountXof), figure: true },
              { label: t("differences.correction.by"), value: who(by, proposedAt) },
              {
                label: t("differences.correction.reason"),
                value: <span className="kept-text">{reason}</span>,
                long: true,
              },
              (state === "approved" || state === "refused") && decidedAt !== null
                ? { label: t(`differences.correction.decidedBy.${state}`), value: who(decidedBy ?? "", decidedAt) }
                : null,
              note === null
                ? null
                : {
                    label: t("differences.correction.note"),
                    value: <span className="kept-text">{note}</span>,
                    long: true,
                  },
            ]}
          />
        </div>
      ))}
    </section>
  );
}
