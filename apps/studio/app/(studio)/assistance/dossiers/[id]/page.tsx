// S04 / Dossier: one support case as support and admin read it (spec §14, §17, §19; studio §8.2, §12
// FS-04; T8, T9, T13, T14). Its head: what it's about, its reference, its state, and "Retrait
// suspendu" while it holds a purchase. Then what it concerns, in one list: the account masked, the
// product and the shop, the reservation or the purchase with its state, its amounts and its
// deadline, said to wait while the case holds it. The statement with its photos, as links signed for
// this operator, each with when it stops working (T14: Studio's CSP shows no image from another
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
  decidedHere,
  eventWords,
  newsDue,
  outcomeWords,
  pickCase,
  purchaseWords,
  readerOf,
  shopAnswer,
  reservationWords,
  waitingDecision,
  type CaseAppeal,
  type CaseEvent,
  type EventKind,
  type Reader,
  type SupportCase,
} from "../../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { isPast } from "../../../../../src/instant.ts";
import { lookChoices } from "../../../../../src/refunds.ts";
import { allows } from "../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { caseKindWords, caseStateWords } from "../../../../../src/support.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { PageHead } from "../../../head.tsx";
import { Facts, type Fact } from "../../../facts.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone } from "../../masked.tsx";
import { Simulation } from "../../../finances/simulation.tsx";
import { caseHref, cursorOf, filterOf } from "../filter.ts";
import { CaseFlow } from "./case-actions.tsx";
import { PhotoLinks } from "./files.tsx";
import { MoneySection, ProofsSection, ShopSection, shopSays } from "./money.tsx";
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
  const [result, roles] = await Promise.all([
    caseId === null
      ? null
      : call<SupportCaseBody>("getStudioSupportCase", {
          method: "get",
          path: `/v1/studio/support-cases/${encodeURIComponent(caseId)}`,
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
  return (
    <CaseFlow
      caseId={c.id}
      version={c.version}
      readAt={c.serverTime}
      allowed={allowedFor(c, roles)}
      reader={reader}
      withShop={c.shop !== null}
      warnShop={c.kind !== "shop_payout" && c.kind !== "shop_restriction"}
      looks={lookChoices(c.serverTime)}
      concerns={concerned(c)}
      initial={UNSENT}
      head={
        <PageHead title={caseKindWords(c.kind)}>
          <div className="head-line">
            <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
            <p className="badge">{caseStateWords(c.state)}</p>
            {c.onHold ? <p className="badge">{t("cases.queue.onHold")}</p> : null}
            <Simulation on={c.money?.simulated === true} />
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
          <Concerns c={c} accounts={roles === null || allows(roles, "searchStudioAccounts")} when={when} />
          {c.statement === null ? null : <Statement c={c} statement={c.statement} when={when} />}
          {c.shop === null || !shopSays(c.shop) ? null : <ShopSection shop={c.shop} answer={answer} when={when} />}
          {c.money === null ? null : (
            <MoneySection
              money={c.money}
              payments={roles === null || allows(roles, "getStudioPayment")}
              caseLink={(other) => caseHref(other, filter, cursor)}
              when={when}
            />
          )}
          {c.proofs.length === 0 ? null : <ProofsSection proofs={c.proofs} when={when} />}
          {c.resolution === null ? null : <Decision c={c} reader={reader} when={when} />}
          {waitingDecision(c) === null ? null : <DecisionWaiting />}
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
  when,
}: {
  readonly c: SupportCase;
  /** Whether the operator reads the accounts' pages: finance doesn't. */
  readonly accounts: boolean;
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
                    {t(`cases.payout.${shop.payout.state}`)}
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

function Statement({
  c,
  statement,
  when,
}: {
  readonly c: SupportCase;
  readonly statement: string;
  readonly when: When;
}) {
  return (
    <section className="card stack" aria-labelledby="statement-title">
      <h2 id="statement-title">
        {t(
          c.openedBy === "shop"
            ? "cases.case.statementShop"
            : aboutMoney(c)
              ? "cases.case.statementBuyer"
              : "cases.case.statementTitle",
        )}
      </h2>
      <p className="kept-text">{statement}</p>
      {c.evidence.length > 0 ? (
        <PhotoLinks photos={c.evidence} when={when} />
      ) : c.openedBy === "shop" ? null : (
        <p className="secondary">{t("cases.case.evidenceNone")}</p>
      )}
    </section>
  );
}

/** What a decision's words are headed with, by who reads them. */
const READS: Readonly<Record<Reader, StringKey>> = {
  buyer: "cases.case.message",
  shop: "cases.case.shopMessage",
  team: "cases.case.studioMessage",
};

/** Decided for the buyer while the shop's payout is on its way: neither of them reads it yet (ADR-077). */
function DecisionWaiting() {
  return (
    <section className="card stack" aria-labelledby="waiting-title">
      <h2 id="waiting-title">{t("cases.case.waitingTitle")}</h2>
      <p className="strong">{t("cases.end.given_back")}</p>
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
  const end = decidedHere(c);
  return (
    <section className="card stack" aria-labelledby="resolution-title">
      <h2 id="resolution-title">{t("cases.case.resolutionTitle")}</h2>
      <p className="strong">{end === null ? outcomeWords(resolution.outcome) : t(`cases.end.${end}`)}</p>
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
          {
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
          {
            label: t(c.shop === null ? "cases.case.reason" : "cases.case.reasonBoth"),
            value: <span className="kept-text">{resolution.reason}</span>,
            long: true,
          },
        ]}
      />
    </section>
  );
}

/** The buyer's appeal, or the shop's, and its answer once given. One that changed the decision has the
 * decision's own words, said there. */
function Appeal({
  title,
  id,
  appeal,
  changed,
  answered,
  when,
}: {
  readonly title: string;
  readonly id: string;
  readonly appeal: CaseAppeal;
  /** Whether it changed the decision, whose words then answer it. */
  readonly changed: boolean;
  /** Whether its answer is given, and waits with the new decision, said above. */
  readonly answered: boolean;
  readonly when: When;
}) {
  return (
    <section className="card stack" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="kept-text">{appeal.statement}</p>
      <p className="secondary">{t("cases.case.appealSent", { time: when(appeal.sentAt) })}</p>
      {appeal.answer === null ? (
        answered ? null : (
          <p className="strong">{t("cases.case.appealWaiting")}</p>
        )
      ) : (
        <>
          <h3>{t("cases.case.appealAnswer")}</h3>
          <p className="kept-text">{changed ? t("cases.case.appealUpheld") : appeal.answer}</p>
          {appeal.answeredAt === null ? null : (
            <p className="secondary">{t("cases.case.appealAnswered", { time: when(appeal.answeredAt) })}</p>
          )}
        </>
      )}
    </section>
  );
}

/** The steps a buyer takes on a case they opened: with no operator named, they're the buyer's. */
const BUYER_STEPS: ReadonlySet<EventKind> = new Set(["opened", "evidence_added", "buyer_message", "appealed"]);

/** The steps a shop takes on its side of a case: the shop's, when no operator is named. */
const SHOP_STEPS: ReadonlySet<EventKind> = new Set(["shop_answered", "shop_appealed"]);

/** Who took a step: the operator the API names; with none, the buyer or the shop for their own steps on a
 * case each reads; the partner, whose word says that money came back; the server, which opens by itself a
 * case about money to get back; and someone at Mon Bro for every other, never the buyer for a step only
 * Studio takes or on a case Studio opened, which its buyer never reads. */
function eventWho(event: CaseEvent, c: Pick<SupportCase, "openedBy" | "kind">): string {
  if (event.by !== null) {
    return event.by.name === null ? t("cases.case.byTeam") : t("cases.case.by", { name: event.by.name });
  }
  if (event.kind === "money_returned") return t("cases.case.byPartner");
  if (event.kind === "resolved" && c.kind === "money_recovery") return t("cases.case.endedAlone");
  if (event.kind === "opened" && c.kind === "money_recovery") return t("cases.case.bySystem");
  if (SHOP_STEPS.has(event.kind) || (event.kind === "opened" && c.openedBy === "shop")) return t("cases.case.byShop");
  return c.openedBy === "buyer" && BUYER_STEPS.has(event.kind) ? t("cases.case.byBuyer") : t("cases.case.byTeam");
}

/** Who reads a step's words, when that isn't the page's reader alone. */
const TO_SHOP: ReadonlySet<EventKind> = new Set(["shop_asked", "shop_message", "shop_appeal_answered"]);
/** The steps whose words are written to whoever reads the case's decision (`readerOf`). */
const TO_READER: ReadonlySet<EventKind> = new Set(["support_message", "resolved", "appeal_answered"]);

function readerWords(event: CaseEvent, text: string | null, reader: Reader, shop: boolean): string | null {
  if (event.kind === "note") return t(shop ? "cases.case.internalBoth" : "cases.case.internal");
  if (text === null) return null;
  if (event.kind === "decision_recorded") return t("cases.case.notYetRead");
  if (TO_SHOP.has(event.kind)) return t("cases.case.toShop");
  if (!TO_READER.has(event.kind) || reader === "team") return null;
  return t(reader === "buyer" ? "cases.case.toBuyer" : "cases.case.toShop");
}

/** A step's own words, unless the page shows them already: the statement, the decision's message, the
 * appeal, and the shop's question, last answer and appeal stand above the history. A date for news is the
 * step itself. */
function eventText(event: CaseEvent, c: SupportCase, answer: CaseEvent | null, when: When): string | null {
  if (event.kind === "news_promised") return event.nextNewsAt === null ? null : when(event.nextNewsAt);
  const text = event.text === null || event.text.trim() === "" ? null : event.text;
  const above = aboveOf(event, c, answer);
  return text === above ? null : text;
}

function aboveOf(event: CaseEvent, c: SupportCase, answer: CaseEvent | null): string | null | undefined {
  switch (event.kind) {
    case "opened":
      return c.statement;
    case "resolved":
    case "decision_recorded":
      return c.resolution?.message;
    case "appealed":
      return c.appeal?.statement;
    case "appeal_answered":
      return c.appeal?.answer;
    case "shop_asked":
      return c.shop?.question?.askedAt === event.at ? c.shop.question.text : null;
    case "shop_answered":
      return event === answer ? event.text : null;
    case "shop_appealed":
      return c.shop?.appeal?.statement;
    case "shop_appeal_answered":
      return c.shop?.appeal?.answer;
    default:
      return null;
  }
}

function History({
  c,
  answer,
  reader,
  when,
}: {
  readonly c: SupportCase;
  /** The shop's answer its side shows whole. */
  readonly answer: CaseEvent | null;
  readonly reader: Reader;
  readonly when: When;
}) {
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("cases.case.historyTitle")}</h2>
      <ol className="history">
        {c.history.map((event, index) => {
          const text = eventText(event, c, answer, when);
          const read = readerWords(event, text, reader, c.shop !== null);
          return (
            // The history is the API's, oldest first, never reordered: its order is the key.
            <li key={index} className={event.kind === "note" ? "note" : undefined}>
              <div className="history-head">
                <h3>
                  {event.kind === "note" ? <Icon name="lock" /> : null}
                  <span>
                    {eventWords(event.kind)}
                    {read === null ? null : <span className="reader"> · {read}</span>}
                  </span>
                </h3>
                <p className="secondary">
                  {t("cases.case.eventLine", { who: eventWho(event, c), when: when(event.at) })}
                </p>
              </div>
              {text === null ? null : <p className="kept-text">{text}</p>}
              {event.photos === null || event.photos === 0 ? null : (
                <p>
                  {event.photos === 1 ? t("cases.case.photosOne") : t("cases.case.photosMany", { count: event.photos })}
                </p>
              )}
              {event.proofs === null || event.proofs === 0 ? null : (
                <p>
                  {event.proofs === 1 ? t("cases.case.proofsOne") : t("cases.case.proofsMany", { count: event.proofs })}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
