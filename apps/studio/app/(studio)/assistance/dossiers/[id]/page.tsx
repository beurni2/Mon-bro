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
// The way back above the title keeps the list's filters and page (../../../wayfinding.tsx).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state; a case the API doesn't show, or an id Studio wouldn't send, is missing (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SupportCaseBody } from "../../../../../src/api.ts";
import {
  allowedFor,
  eventWords,
  openedByStudio,
  outcomeWords,
  pickCase,
  purchaseWords,
  reservationWords,
  type CaseEvent,
  type EventKind,
  type SupportCase,
} from "../../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/strings.ts";
import { caseKindWords, caseStateWords } from "../../../../../src/support.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { PageHead } from "../../../head.tsx";
import { Facts, type Fact } from "../../../facts.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone } from "../../masked.tsx";
import { caseHref, cursorOf, filterOf } from "../filter.ts";
import { CaseFlow } from "./case-actions.tsx";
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
  const studioCase = openedByStudio(c);
  return (
    <CaseFlow
      caseId={c.id}
      version={c.version}
      readAt={c.serverTime}
      allowed={allowedFor(c, roles)}
      studioCase={studioCase}
      concerns={concerned(c)}
      initial={UNSENT}
      head={
        <PageHead title={caseKindWords(c.kind)}>
          <div className="head-line">
            <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
            <p className="badge">{caseStateWords(c.state)}</p>
            {c.onHold ? <p className="badge">{t("cases.queue.onHold")}</p> : null}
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
          <Concerns c={c} when={when} />
          <Statement c={c} when={when} />
          {c.resolution === null ? null : <Decision c={c} studioCase={studioCase} when={when} />}
          {c.appeal === null ? null : <Appeal c={c} when={when} />}
        </>
      }
      history={<History c={c} studioCase={studioCase} when={when} />}
    />
  );
}

type When = (at: string) => string;

/** What a decision is about, said again in its check: the reservation or the purchase, and what's
 * left to pay for it; the case itself when it's about neither. */
function concerned(c: SupportCase): readonly Fact[] {
  const subject = c.subject;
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

function Concerns({ c, when }: { readonly c: SupportCase; readonly when: When }) {
  const subject = c.subject;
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
          {
            label: t("cases.case.accountTitle"),
            value: (
              <>
                <span className="reference">{c.account.reference}</span> · <MaskedPhone suffix={c.account.suffix} />
                <span className="fact-actions">
                  <CopyButton reference={c.account.reference} />
                  <Link className="link-button" href="/assistance/comptes" prefetch={false}>
                    {t("cases.case.openAccount")}
                  </Link>
                </span>
              </>
            ),
          },
          c.assignee === null
            ? null
            : { label: t("cases.queue.colAssignee"), value: c.assignee.name ?? t("cases.queue.team") },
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
      {subject === null ? <p>{t("cases.case.subjectAccount")}</p> : null}
    </section>
  );
}

function Statement({ c, when }: { readonly c: SupportCase; readonly when: When }) {
  return (
    <section className="card stack" aria-labelledby="statement-title">
      <h2 id="statement-title">{t("cases.case.statementTitle")}</h2>
      <p className="kept-text">{c.statement}</p>
      {c.evidence.length === 0 ? (
        <p className="secondary">{t("cases.case.evidenceNone")}</p>
      ) : (
        <ul className="evidence">
          {c.evidence.map((photo, index) => (
            <li key={photo.id}>
              {/* A link signed for this operator (T14): opened apart, with no referrer. */}
              <a
                className="link-button"
                href={photo.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("cases.case.evidenceLabel", { number: index + 1 })}
              >
                <Icon name="photo" />
                {t("cases.case.evidenceLink", { number: index + 1 })}
              </a>
              <span className="secondary">{t("cases.case.evidenceUntil", { time: when(photo.expiresAt) })}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Decision({
  c,
  studioCase,
  when,
}: {
  readonly c: SupportCase;
  readonly studioCase: boolean;
  readonly when: When;
}) {
  const resolution = c.resolution;
  if (resolution === null) return null;
  const { money, newDeadline } = resolution;
  return (
    <section className="card stack" aria-labelledby="resolution-title">
      <h2 id="resolution-title">{t("cases.case.resolutionTitle")}</h2>
      <p className="strong">{outcomeWords(resolution.outcome)}</p>
      <p className="secondary">
        {resolution.by.name === null
          ? t("cases.case.decidedByTeam", { time: when(resolution.decidedAt) })
          : t("cases.case.decidedBy", { name: resolution.by.name, time: when(resolution.decidedAt) })}
      </p>
      <Facts
        facts={[
          newDeadline === null ? null : { label: t("cases.case.newDeadline"), value: when(newDeadline) },
          ...(money === null
            ? []
            : [
                { label: t("cases.case.paidOnline"), value: formatAmount(money.paidOnlineXof), figure: true },
                { label: t("cases.case.paidCounter"), value: formatAmount(money.paidAtCounterXof), figure: true },
                { label: t("cases.case.refundDue"), value: formatAmount(money.refundDueXof), figure: true },
              ]),
          {
            label: studioCase ? t("cases.case.studioMessage") : t("cases.case.message"),
            value: <span className="kept-text">{resolution.message}</span>,
            long: true,
          },
          {
            label: t("cases.case.reason"),
            value: <span className="kept-text">{resolution.reason}</span>,
            long: true,
          },
        ]}
      />
    </section>
  );
}

function Appeal({ c, when }: { readonly c: SupportCase; readonly when: When }) {
  const appeal = c.appeal;
  if (appeal === null) return null;
  return (
    <section className="card stack" aria-labelledby="appeal-title">
      <h2 id="appeal-title">{t("cases.case.appealTitle")}</h2>
      <p className="kept-text">{appeal.statement}</p>
      <p className="secondary">{t("cases.case.appealSent", { time: when(appeal.sentAt) })}</p>
      {appeal.answer === null ? (
        <p className="strong">{t("cases.case.appealWaiting")}</p>
      ) : (
        <>
          <h3>{t("cases.case.appealAnswer")}</h3>
          <p className="kept-text">{appeal.answer}</p>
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

/** Who took a step: the operator the API names; with none, the buyer for the buyer's own steps on a
 * case the buyer opened (`opened_by`), and someone at Mon Bro for every other, never the buyer for a
 * step only Studio takes or on a case Studio opened, which its buyer never reads. */
function eventWho(event: CaseEvent, c: Pick<SupportCase, "openedBy">): string {
  if (event.by !== null) {
    return event.by.name === null ? t("cases.case.byTeam") : t("cases.case.by", { name: event.by.name });
  }
  return !openedByStudio(c) && BUYER_STEPS.has(event.kind) ? t("cases.case.byBuyer") : t("cases.case.byTeam");
}

/** The steps whose words are written to the buyer, on a case its buyer reads (`openedByStudio`). */
const TO_BUYER: ReadonlySet<EventKind> = new Set(["support_message", "resolved", "appeal_answered"]);

/** A step's own words, unless the page shows them already: the statement, the decision's message and
 * the appeal stand above the history. */
function eventText(event: CaseEvent, c: SupportCase): string | null {
  const text = event.text === null || event.text.trim() === "" ? null : event.text;
  const above =
    event.kind === "opened"
      ? c.statement
      : event.kind === "resolved"
        ? c.resolution?.message
        : event.kind === "appealed"
          ? c.appeal?.statement
          : event.kind === "appeal_answered"
            ? c.appeal?.answer
            : null;
  return text === above ? null : text;
}

function History({
  c,
  studioCase,
  when,
}: {
  readonly c: SupportCase;
  readonly studioCase: boolean;
  readonly when: When;
}) {
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("cases.case.historyTitle")}</h2>
      <ol className="history">
        {c.history.map((event, index) => {
          const text = eventText(event, c);
          const reader =
            event.kind === "note"
              ? t("cases.case.internal")
              : text !== null && !studioCase && TO_BUYER.has(event.kind)
                ? t("cases.case.toBuyer")
                : null;
          return (
            // The history is the API's, oldest first, never reordered: its order is the key.
            <li key={index} className={event.kind === "note" ? "note" : undefined}>
              <div className="history-head">
                <h3>
                  {event.kind === "note" ? <Icon name="lock" /> : null}
                  <span>
                    {eventWords(event.kind)}
                    {reader === null ? null : <span className="reader"> · {reader}</span>}
                  </span>
                </h3>
                <p className="secondary">
                  {t("cases.case.eventLine", { who: eventWho(event, c), when: when(event.at) })}
                </p>
              </div>
              {text === null ? null : <p className="kept-text">{text}</p>}
              {event.photos === null ? null : (
                <p>
                  {event.photos === 1 ? t("cases.case.photosOne") : t("cases.case.photosMany", { count: event.photos })}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
