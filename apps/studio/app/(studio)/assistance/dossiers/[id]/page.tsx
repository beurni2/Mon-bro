// S04 / Dossier: one support case as support and admin read it (spec §14, §17, §19; studio §8.2, §12
// FS-04; T8, T9, T13, T14). Its head: what it's about, its reference, its state, and "Retrait
// suspendu" while it holds a purchase. Then what it concerns, in one list: the account masked, the
// product and the shop, the reservation or the purchase with its state, its amounts and its
// deadline, said to wait while the case holds it. The statement with its photos, as links signed for
// this operator, with when they stop working (T14: Studio's CSP shows no image from another
// origin, so a link is all the page holds). The decision and the appeal. What can be done, and how a
// step ended, are ./case-actions.tsx's, offered as the case's state and the operator's roles allow
// (src/cases.ts allowedFor). Last, the history, oldest first, each step with who and when, an
// internal note set apart from what the buyer reads; a text the page already shows above isn't
// repeated in it. Only the fields shown reach the page (src/cases.ts pickCase).
// A case about a payment (S07) adds its money, its shop's side and the proofs the team attached
// (./money.tsx); one without a buyer, a shop's own question or money to get back, names its shop instead.
// The way back above the title keeps the list's filters and page (../../../wayfinding.tsx).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state; a case the API doesn't show, or an id Studio wouldn't send, is missing (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SupportCaseBody } from "../../../../../src/api.ts";
import type { CaseSale } from "../../../../../src/case-money.ts";
import {
  aboutMoney,
  allowedFor,
  appealChanged,
  decidedLater,
  endKey,
  freesTheShare,
  holdsTheShare,
  leftToSettle,
  newsDue,
  openedByServer,
  outcomeWords,
  pickCase,
  purchaseWords,
  readerOf,
  saysTheEnd,
  shopAnswer,
  simulatedCase,
  reservationWords,
  takesProofs,
  waitingDecision,
  waitsForSomeone,
  type Reader,
  type SupportCase,
} from "../../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { isPast } from "../../../../../src/instant.ts";
import { payoutHref, payoutWords } from "../../../../../src/payouts.ts";
import { lookChoices } from "../../../../../src/follow.ts";
import { allows } from "../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../src/page-strings.ts";
import { caseKindWords, caseStateWords } from "../../../../../src/support.ts";
import { viewerName, viewerRoles } from "../../../../../src/viewer.ts";
import { AnotherPerson } from "../../../another-person.tsx";
import { PageHead } from "../../../head.tsx";
import { Facts, type Fact } from "../../../facts.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone } from "../../masked.tsx";
import { CorrectLinks, Corrections } from "../../../finances/correct/corrections.tsx";
import { Simulation } from "../../../finances/simulation.tsx";
import { caseHref, correctHref, cursorOf, decideHref, filterOf, proofHref } from "../filter.ts";
import { CaseFlow } from "./case-actions.tsx";
import { History } from "./history.tsx";
import { MoneySection, ProofsSection, ShopSection, shopSays } from "./money.tsx";
import { Appeal, Statement, WhyNotSupplied } from "./said.tsx";
import { caseIdOf, UNSENT } from "./steps.ts";

export const metadata: Metadata = { title: t("cases.case.pageTitle") };

export default async function CasePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const caseId = caseIdOf(id);
  const [result, roles, viewer] = await Promise.all([
    caseId === null
      ? null
      : call<SupportCaseBody>("getStudioSupportCase", {
          method: "get",
          path: `/v1/studio/support-cases/${encodeURIComponent(caseId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
    viewerName(),
  ]);
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioSupportCase" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("cases.case.notFoundTitle")}>
        <p>{t("cases.case.notFound")}</p>
      </PageHead>
    );
  }
  const c = result.ok ? pickCase(result.data) : null;
  if (c === null) {
    return (
      <>
        <PageHead title={t("cases.case.pageTitle")} />
        <StatusPanel tone="critical" title={t("cases.case.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={caseHref(id, filterOf(query), cursorOf(query))} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = c.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const reader = readerOf(c);
  const filter = filterOf(query);
  const cursor = cursorOf(query);
  const answer = c.shop === null ? null : shopAnswer(c.shop, c.history);
  const correcting = c.money?.correcting ?? null;
  const leftXof = leftToSettle(c);
  const allowed = allowedFor(c, roles);
  const canAttach = takesProofs(c) && c.yourPart === null && (roles === null || allows(roles, "addStudioCaseProofs"));
  return (
    <CaseFlow
      caseId={c.id}
      version={c.version}
      readAt={c.serverTime}
      allowed={allowed}
      instead={
        c.yourPart === null || allowed.endsAlone !== null ? null : waitsForSomeone(c) ? (
          <AnotherPerson to="case" part={c.yourPart} level={3} />
        ) : (
          <p>{t("anotherPerson.nothing")}</p>
        )
      }
      reader={reader}
      saysTheEnd={saysTheEnd(c)}
      // The server's own case too, when its shop reads it: the sale's buyer never does (T9).
      unread={
        c.yourPart !== null
          ? null
          : openedByServer(c)
            ? "cases.actions.serverCase"
            : reader === "team"
              ? "cases.actions.studioCase"
              : null
      }
      withShop={c.shop !== null}
      warnShop={c.kind !== "shop_payout" && c.kind !== "shop_restriction"}
      askingHolds={freesTheShare(c)}
      looks={lookChoices(c.serverTime)}
      decideHref={decideHref(c.id, filter, cursor)}
      concerns={concerned(c)}
      initial={UNSENT}
      head={
        <PageHead title={caseKindWords(c.kind)}>
          <div className="head-line">
            <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
            <p className="badge">{caseStateWords(c.state)}</p>
            {c.onHold ? <p className="badge">{t("cases.queue.onHold")}</p> : null}
            <Simulation on={simulatedCase(c)} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
        </PageHead>
      }
      goneHead={
        <PageHead title={t("cases.case.pageTitle")}>
          <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
        </PageHead>
      }
      record={
        <>
          <Concerns
            c={c}
            accounts={roles === null || allows(roles, "searchStudioAccounts")}
            payouts={roles === null || allows(roles, "getStudioPayout")}
            when={when}
          />
          {c.statement === null ? null : <Statement c={c} statement={c.statement} when={when} />}
          {c.notSupplied === null ? null : <WhyNotSupplied said={c.notSupplied} when={when} />}
          {c.shop === null || !shopSays(c.shop) ? null : <ShopSection shop={c.shop} answer={answer} when={when} />}
          {c.money === null ? null : (
            <MoneySection
              money={c.money}
              holds={holdsTheShare(c)}
              frees={freesTheShare(c)}
              payments={roles === null || allows(roles, "getStudioPayment")}
              caseLink={(other) => caseHref(other, filter, cursor)}
              when={when}
            />
          )}
          {correcting === null ? null : (
            <>
              {c.yourPart !== null ? null : (
                <CorrectLinks
                  about="case"
                  correcting={correcting}
                  href={correctHref(c.id, filter, cursor)}
                  giveBackHref={null}
                  said={[
                    ...(leftXof === null ? [] : [t("corrections.case.left", { amount: formatAmount(leftXof) })]),
                    ...(decidedLater(c) ? [t("corrections.case.soon")] : []),
                  ]}
                  viewer={viewer}
                />
              )}
              <Corrections corrections={correcting.corrections} when={when} />
            </>
          )}
          {c.proofs.length === 0 && !canAttach ? null : (
            <ProofsSection
              proofs={c.proofs}
              attachHref={canAttach ? proofHref(c.id, filter, cursor) : null}
              when={when}
            />
          )}
          {c.resolution === null ? null : <Decision c={c} reader={reader} when={when} />}
          {waitingDecision(c) === null ? null : <DecisionWaiting c={c} />}
          {c.appeal === null ? null : (
            <Appeal
              title={t("cases.case.appealTitle")}
              id="appeal-title"
              appeal={c.appeal}
              changed={appealChanged(c)}
              answered={waitingDecision(c) !== null}
              when={when}
            />
          )}
          {c.shop === null || c.shop.appeal === null ? null : (
            <Appeal
              title={t("cases.shop.appeal")}
              id="shop-appeal-title"
              appeal={c.shop.appeal}
              changed={false}
              answered={false}
              when={when}
            />
          )}
        </>
      }
      history={<History c={c} answer={answer} reader={reader} when={when} />}
    />
  );
}

type When = (at: string) => string;

/** What a decision is about, said again in its check: the reservation or the purchase, and what's
 * left to pay for it; the case itself when it's about neither. */
function concerned(c: SupportCase): readonly Fact[] {
  const { subject, money } = c;
  if (money !== null) {
    return [
      {
        label: t("cases.money.payment"),
        value: money.sale === null ? money.paymentReference : `${money.paymentReference} · ${money.sale.product}`,
      },
    ];
  }
  if (subject === null || subject.reference === null) {
    return [{ label: t("cases.queue.colCase"), value: c.reference }];
  }
  return [
    { label: t(`cases.case.${subject.type}`), value: `${subject.reference} · ${subject.title}` },
    ...(subject.dueXof === null
      ? []
      : [{ label: t("cases.case.due"), value: formatAmount(subject.dueXof), figure: true }]),
  ];
}

function Concerns({
  c,
  accounts,
  payouts,
  when,
}: {
  readonly c: SupportCase;
  /** Whether the operator reads the accounts' pages: finance doesn't. */
  readonly accounts: boolean;
  /** Whether the operator reads the payouts' pages: support doesn't. */
  readonly payouts: boolean;
  readonly when: When;
}) {
  const { subject, money, account, shop } = c;
  const news = newsDue(c);
  const place = shop?.place ?? money?.sale?.place ?? null;
  const sale = money?.sale ?? null;
  const sold = shop?.sale ?? null;
  const product = sale?.product ?? sold?.product ?? null;
  const states = {
    reservation: subject?.reservationState == null ? null : reservationWords(subject.reservationState),
    purchase: subject?.purchaseState == null ? null : purchaseWords(subject.purchaseState),
    intent: null,
  };
  // The subject's own state stands beside its reference; the other's has its own line.
  const own = subject === null ? null : states[subject.type];
  return (
    <section className="stack" aria-labelledby="subject-title">
      <h2 id="subject-title">{t("cases.case.subjectTitle")}</h2>
      <Facts
        facts={[
          money === null || money.problem === null
            ? null
            : {
                label: t("cases.money.problem"),
                value: <span className="strong">{t(`cases.problem.${money.problem}`)}</span>,
              },
          account === null
            ? null
            : {
                label: t("cases.case.accountTitle"),
                value: (
                  <>
                    <span className="reference">{account.reference}</span> · <MaskedPhone suffix={account.suffix} />
                    <span className="fact-actions">
                      <CopyButton reference={account.reference} />
                      {accounts ? (
                        <Link className="link-button" href="/assistance/comptes" prefetch={false}>
                          {t("cases.case.openAccount")}
                        </Link>
                      ) : null}
                    </span>
                  </>
                ),
              },
          c.assignee === null
            ? null
            : { label: t("cases.queue.colAssignee"), value: c.assignee.name ?? t("cases.queue.team") },
          news === null
            ? null
            : {
                label: t("cases.case.nextNews"),
                value: isPast(news, c.serverTime) ? t("cases.case.newsPast", { when: when(news) }) : when(news),
              },
          product === null ? null : { label: t("payments.page.product"), value: product },
          place === null ? null : { label: t("payments.page.shop"), value: `${place.shop} · ${place.zone}` },
          // The shop quotes its own reference, never the buyer's case's (T9).
          shop === null || shop.reference === c.reference
            ? null
            : { label: t("cases.shop.reference"), value: <span className="reference">{shop.reference}</span> },
          ...(sold === null ? [] : saleFacts(sold, when)),
          shop === null || shop.payout === null
            ? null
            : {
                label: t("cases.shop.payout"),
                value: (
                  <>
                    <span className="reference">{shop.payout.reference}</span> · {formatAmount(shop.payout.amountXof)} ·{" "}
                    {payoutWords(shop.payout.state)}
                    {payouts ? (
                      <span className="fact-actions">
                        <Link className="link-button" href={payoutHref(shop.payout.id)} prefetch={false}>
                          {t("payouts.page.open")}
                        </Link>
                      </span>
                    ) : null}
                  </>
                ),
              },
          ...(sale === null
            ? []
            : [
                {
                  label: t("payments.page.sale"),
                  value: (
                    <>
                      <span className="reference">{sale.reference}</span> · {t(`payments.order.${sale.state}`)}
                    </>
                  ),
                },
                sale.collectedAt === null
                  ? null
                  : { label: t("payments.page.collected"), value: when(sale.collectedAt) },
              ]),
          ...(subject === null
            ? []
            : [
                { label: t("cases.case.product"), value: subject.title },
                subject.branch === null ? null : { label: t("cases.case.branch"), value: subject.branch },
                subject.reference === null && own === null
                  ? null
                  : {
                      label: t(`cases.case.${subject.type}`),
                      value: (
                        <>
                          {subject.reference === null ? null : <span className="reference">{subject.reference}</span>}
                          {subject.reference === null || own === null ? null : " · "}
                          {own}
                        </>
                      ),
                    },
                subject.type === "reservation" || states.reservation === null
                  ? null
                  : { label: t("cases.case.reservationState"), value: states.reservation },
                subject.type === "purchase" || states.purchase === null
                  ? null
                  : { label: t("cases.case.purchaseState"), value: states.purchase },
                subject.totalXof === null
                  ? null
                  : { label: t("cases.case.total"), value: formatAmount(subject.totalXof), figure: true },
                subject.dueXof === null
                  ? null
                  : { label: t("cases.case.due"), value: formatAmount(subject.dueXof), figure: true },
                // Until when, or when the reservation expired; closed any other way, nothing.
                subject.deadline === null ||
                (subject.reservationState !== "reserved" && subject.reservationState !== "expired")
                  ? null
                  : {
                      label: t("cases.case.deadline"),
                      value: c.onHold
                        ? t("cases.case.deadlineHeld", { time: when(subject.deadline) })
                        : when(subject.deadline),
                    },
              ]),
        ]}
      />
      {subject === null && !aboutMoney(c) ? <p>{t("cases.case.subjectAccount")}</p> : null}
    </section>
  );
}

/** The sale a shop asks about, as it sold it. */
function saleFacts(sold: CaseSale, when: When): readonly (Fact | null)[] {
  const sum = (label: StringKey, xof: number | null) =>
    xof === null ? null : { label: t(label), value: formatAmount(xof), figure: true };
  return [
    { label: t("cases.shop.sale"), value: <span className="reference">{sold.reference}</span> },
    sold.collectedAt === null ? null : { label: t("payments.page.collected"), value: when(sold.collectedAt) },
    sum("payments.page.price.final", sold.finalXof),
    sum("payments.page.share", sold.shareXof),
    sum("cases.money.counter", sold.atCounterXof),
  ];
}

/** What a decision's words are headed with, by who reads them. */
const READS: Readonly<Record<Reader, StringKey>> = {
  buyer: "cases.case.message",
  shop: "cases.case.shopMessage",
  team: "cases.case.studioMessage",
};

/** Decided for the buyer while the shop's payout is on its way: neither of them reads it yet (ADR-077). */
function DecisionWaiting({ c }: { readonly c: SupportCase }) {
  return (
    <section className="card stack" aria-labelledby="waiting-title">
      <h2 id="waiting-title">{t("cases.case.waitingTitle")}</h2>
      <p className="strong">{t(endKey(c.kind, "given_back"))}</p>
      <p>{t("cases.case.decisionWaits")}</p>
    </section>
  );
}

function Decision({ c, reader, when }: { readonly c: SupportCase; readonly reader: Reader; readonly when: When }) {
  const resolution = c.resolution;
  if (resolution === null) return null;
  const { newDeadline, shopMessage } = resolution;
  // About a payment, its sums are in « L'argent de ce dossier », as they stand now.
  const money = c.money === null ? resolution.money : null;
  const end = resolution.restLost ? "shared" : resolution.decision;
  return (
    <section className="card stack" aria-labelledby="resolution-title">
      <h2 id="resolution-title">{t("cases.case.resolutionTitle")}</h2>
      <p className="strong">{end === null ? outcomeWords(resolution.outcome) : t(endKey(c.kind, end))}</p>
      <p className="secondary">
        {resolution.by.name === null
          ? t("cases.case.decidedByTeam", { time: when(resolution.decidedAt) })
          : t("cases.case.decidedBy", { name: resolution.by.name, time: when(resolution.decidedAt) })}
      </p>
      <Facts
        facts={[
          newDeadline === null ? null : { label: t("cases.case.newDeadline"), value: when(newDeadline) },
          resolution.product === null
            ? null
            : { label: t("cases.case.handed"), value: t(`cases.handed.${resolution.product}`) },
          ...(money === null
            ? []
            : [
                { label: t("cases.case.paidOnline"), value: formatAmount(money.paidOnlineXof), figure: true },
                { label: t("cases.case.paidCounter"), value: formatAmount(money.paidAtCounterXof), figure: true },
                { label: t("cases.case.refundDue"), value: formatAmount(money.refundDueXof), figure: true },
              ]),
          resolution.message === null
            ? null
            : {
                label: t(READS[reader]),
                value: <span className="kept-text">{resolution.message}</span>,
                long: true,
              },
          shopMessage === null
            ? null
            : {
                label: t("cases.case.shopMessage"),
                value: <span className="kept-text">{shopMessage}</span>,
                long: true,
              },
          // Ended by a correction, a case has its reference for a reason: its own words are finance's.
          c.kind === "money_recovery"
            ? { label: t("cases.case.byCorrection"), value: <span className="reference">{resolution.reason}</span> }
            : {
                label: t(c.shop === null ? "cases.case.reason" : "cases.case.reasonBoth"),
                value: <span className="kept-text">{resolution.reason}</span>,
                long: true,
              },
        ]}
      />
    </section>
  );
}
