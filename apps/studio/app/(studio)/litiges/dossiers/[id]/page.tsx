// S04 / Dossier: one support case as support and admin read it (spec §14, §17, §19; ux §19; T8, T9,
// T13, T14), as handoff 4's part 8 draws it (F12 to F21). The record (ux §19: a record column and a
// narrower actions panel, stacked below 960 points): the account masked, with "Copier"; what the
// case is about, the reservation's or purchase's state and amounts and its deadline, said to wait
// while the case holds it; the statement; the evidence as links signed for this operator, each in
// its dashed box with when it stops working (T14: Studio's CSP shows no image from another origin,
// so a link is all the page holds); the decision and the appeal; the history, oldest first, each
// step with when and who, an internal note set apart in a dashed box beside its padlock from what
// the buyer reads. The actions, and how one ended, are ./case-actions.tsx's, offered as the case's
// state and the operator's roles allow (src/cases.ts allowedFor). Only the fields shown reach the
// page (src/cases.ts pickCase).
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
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { PageHead } from "../../../head.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone } from "../../masked.tsx";
import { fileQuery, filterOf } from "../filter.ts";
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
  const file = fileQuery(filterOf(query)).toString();
  const back = file === "" ? "/litiges/dossiers" : `/litiges/dossiers?${file}`;
  const href = `/litiges/dossiers/${encodeURIComponent(id)}${file === "" ? "" : `?${file}`}`;
  const caseId = caseIdOf(id);
  const [result, roles, badge] = await Promise.all([
    caseId === null
      ? null
      : call<SupportCaseBody>("getStudioSupportCase", {
          method: "get",
          path: `/v1/studio/support-cases/${encodeURIComponent(caseId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("support.section");
  const backLink = (
    <Link className="link-button centred-link" href={back} prefetch={false}>
      {t("cases.case.back")}
    </Link>
  );
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="getStudioSupportCase" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("cases.case.pageTitle")} />
        <CircleCard id="missing-title" icon="info" tone="neutral" title={t("cases.case.notFoundTitle")}>
          <p>{t("cases.case.notFound")}</p>
        </CircleCard>
        {backLink}
      </>
    );
  }
  const c = result.ok ? pickCase(result.data) : null;
  if (c === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("cases.case.pageTitle")} />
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
          <div className="actions-row">
            <Link className="link-button" href={href} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("cases.case.back")}
            </Link>
          </div>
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
      back={back}
      initial={UNSENT}
      head={
        <>
          <PageHead section={section} badge={badge} title={t("cases.case.title", { reference: c.reference })}>
            <p className="secondary">
              {t("cases.case.sub", { kind: caseKindWords(c.kind), state: caseStateWords(c.state) })}
            </p>
            <p className="badge">{c.onHold ? t("cases.queue.onHold") : caseStateWords(c.state)}</p>
            <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
          </PageHead>
          {c.onHold ? (
            <CircleCard id="hold-title" icon="lock" tone="neutral" title={t("cases.case.onHold")}>
              <p>{t("cases.case.onHoldLine")}</p>
            </CircleCard>
          ) : null}
        </>
      }
      goneHead={
        <PageHead section={section} badge={badge} title={t("cases.case.pageTitle")}>
          <p className="secondary reference">{c.reference}</p>
        </PageHead>
      }
      record={
        <>
          <AccountCard c={c} />
          <SubjectCard c={c} when={when} />
          <section className="card stack" aria-labelledby="statement-title">
            <h2 id="statement-title">{t("cases.case.statementTitle")}</h2>
            <p className="kept-text">{c.statement}</p>
          </section>
          <EvidenceCard c={c} when={when} />
          {c.resolution === null ? null : <ResolutionCard c={c} studioCase={studioCase} when={when} />}
          {c.appeal === null ? null : <AppealCard c={c} when={when} />}
          <HistoryCard c={c} studioCase={studioCase} when={when} />
        </>
      }
    />
  );
}

function AccountCard({ c }: { readonly c: SupportCase }) {
  return (
    <section className="card stack" aria-labelledby="account-title">
      <h2 id="account-title">{t("cases.case.accountTitle")}</h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("cases.case.reference")}</dt>
          <dd>
            <span className="reference">{c.account.reference}</span> <CopyButton reference={c.account.reference} />
          </dd>
        </div>
        <div className="row">
          <dt>{t("cases.case.phone")}</dt>
          <dd>
            <MaskedPhone suffix={c.account.suffix} />
          </dd>
        </div>
      </dl>
      <CircleCard id="masked-title" icon="lock" tone="neutral" level={3} title={t("cases.case.accountNoteTitle")}>
        <p>{t("cases.case.accountNote")}</p>
      </CircleCard>
    </section>
  );
}

function SubjectCard({ c, when }: { readonly c: SupportCase; readonly when: (at: string) => string }) {
  const subject = c.subject;
  return (
    <section className="card stack" aria-labelledby="subject-title">
      <h2 id="subject-title">{t("cases.case.subjectTitle")}</h2>
      {subject === null ? (
        <p>{t("cases.case.subjectAccount")}</p>
      ) : (
        <dl className="rows">
          <div className="row">
            <dt>{t("cases.case.product")}</dt>
            <dd>{subject.title}</dd>
          </div>
          {subject.branch === null ? null : (
            <div className="row">
              <dt>{t("cases.case.branch")}</dt>
              <dd>{subject.branch}</dd>
            </div>
          )}
          {subject.reference === null ? null : (
            <div className="row">
              <dt>{t(`cases.case.${subject.type}`)}</dt>
              <dd>
                <span className="reference">{subject.reference}</span>
              </dd>
            </div>
          )}
          {subject.reservationState === null ? null : (
            <div className="row">
              <dt>{t("cases.case.reservationState")}</dt>
              <dd>{reservationWords(subject.reservationState)}</dd>
            </div>
          )}
          {subject.purchaseState === null ? null : (
            <div className="row">
              <dt>{t("cases.case.purchaseState")}</dt>
              <dd>{purchaseWords(subject.purchaseState)}</dd>
            </div>
          )}
          {subject.totalXof === null ? null : (
            <div className="row">
              <dt>{t("cases.case.total")}</dt>
              <dd className="figure">{formatAmount(subject.totalXof)}</dd>
            </div>
          )}
          {subject.dueXof === null ? null : (
            <div className="row">
              <dt>{t("cases.case.due")}</dt>
              <dd className="figure">{formatAmount(subject.dueXof)}</dd>
            </div>
          )}
          {/* It says until when, or when the reservation expired; closed any other way, nothing (F16, F17). */}
          {subject.deadline === null ||
          (subject.reservationState !== "reserved" && subject.reservationState !== "expired") ? null : (
            <div className="row said-row">
              <dt>{t("cases.case.deadline")}</dt>
              <dd>
                {c.onHold ? t("cases.case.deadlineHeld", { time: when(subject.deadline) }) : when(subject.deadline)}
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

function EvidenceCard({ c, when }: { readonly c: SupportCase; readonly when: (at: string) => string }) {
  return (
    <section className="card stack" aria-labelledby="evidence-title">
      <h2 id="evidence-title">{t("cases.case.evidenceTitle")}</h2>
      {c.evidence.length === 0 ? (
        <p>{t("cases.case.evidenceNone")}</p>
      ) : (
        <>
          <ul className="plain-list photo-tiles">
            {c.evidence.map((photo, index) => (
              <li key={photo.id} className="photo-tile">
                <Icon name="photo" />
                {/* A link signed for this operator (T14): opened apart, with no referrer. */}
                <a
                  className="link-button"
                  href={photo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("cases.case.evidenceLabel", { number: index + 1 })}
                >
                  {t("cases.case.evidenceLink", { number: index + 1 })}
                </a>
                <p className="secondary">{t("cases.case.evidenceUntil", { time: when(photo.expiresAt) })}</p>
              </li>
            ))}
          </ul>
          <p className="secondary">{t("cases.case.evidenceHelp")}</p>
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

function HistoryCard({
  c,
  studioCase,
  when,
}: {
  readonly c: SupportCase;
  readonly studioCase: boolean;
  readonly when: (at: string) => string;
}) {
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("cases.case.historyTitle")}</h2>
      <ol className="history-list steps">
        {c.history.map((event, index) => {
          const text = event.text === null || event.text.trim() === "" ? null : event.text;
          return (
            // The history is the API's, oldest first, never reordered: its order is the key.
            <li key={index} className={event.kind === "note" ? "internal" : undefined}>
              <div className="event-head">
                <h3 className="strong">{eventWords(event.kind)}</h3>
                <p className="secondary">{when(event.at)}</p>
              </div>
              <p className="secondary">{eventWho(event, c)}</p>
              {event.kind === "note" ? (
                <p className="inset-title">
                  <Icon name="lock" />
                  <span>{t("cases.case.internal")}</span>
                </p>
              ) : null}
              {!studioCase && text !== null && TO_BUYER.has(event.kind) ? (
                <p className="badge">{t("cases.case.toBuyer")}</p>
              ) : null}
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

function ResolutionCard({
  c,
  studioCase,
  when,
}: {
  readonly c: SupportCase;
  readonly studioCase: boolean;
  readonly when: (at: string) => string;
}) {
  const resolution = c.resolution;
  if (resolution === null) return null;
  return (
    <section className="card confirmed stack" aria-labelledby="resolution-title">
      <h2 id="resolution-title">{t("cases.case.resolutionTitle")}</h2>
      <p className="badge">{outcomeWords(resolution.outcome)}</p>
      {resolution.newDeadline === null && resolution.money === null ? null : (
        <dl className="rows">
          {resolution.newDeadline === null ? null : (
            <div className="row">
              <dt>{t("cases.case.newDeadline")}</dt>
              <dd>{when(resolution.newDeadline)}</dd>
            </div>
          )}
          {resolution.money === null ? null : (
            <>
              <div className="row">
                <dt>{t("cases.case.paidOnline")}</dt>
                <dd className="figure">{formatAmount(resolution.money.paidOnlineXof)}</dd>
              </div>
              <div className="row">
                <dt>{t("cases.case.paidCounter")}</dt>
                <dd className="figure">{formatAmount(resolution.money.paidAtCounterXof)}</dd>
              </div>
              <div className="row">
                <dt>{t("cases.case.refundDue")}</dt>
                <dd className="figure">{formatAmount(resolution.money.refundDueXof)}</dd>
              </div>
            </>
          )}
        </dl>
      )}
      {/* The two texts read as paragraphs, under their names, never squeezed beside them. */}
      <div className="said">
        <h3 className="strong">{studioCase ? t("cases.case.studioMessage") : t("cases.case.message")}</h3>
        <p className="kept-text">{resolution.message}</p>
      </div>
      <div className="inset-note internal">
        <h3 className="inset-title">
          <Icon name="lock" />
          <span>{t("cases.case.reason")}</span>
        </h3>
        <p className="kept-text">{resolution.reason}</p>
      </div>
      <p className="secondary">
        {resolution.by.name === null
          ? t("cases.case.decidedByTeam", { time: when(resolution.decidedAt) })
          : t("cases.case.decidedBy", { name: resolution.by.name, time: when(resolution.decidedAt) })}
      </p>
    </section>
  );
}

function AppealCard({ c, when }: { readonly c: SupportCase; readonly when: (at: string) => string }) {
  const appeal = c.appeal;
  if (appeal === null) return null;
  return (
    <section className="card stack" aria-labelledby="appeal-title">
      <h2 id="appeal-title">{t("cases.case.appealTitle")}</h2>
      <p className="kept-text">{appeal.statement}</p>
      <p className="secondary">{t("cases.case.appealSent", { time: when(appeal.sentAt) })}</p>
      {appeal.answer === null ? (
        <CircleCard id="appeal-waiting" icon="clock" tone="neutral" level={3} title={caseStateWords("appealed")}>
          <p>{t("cases.case.appealWaiting")}</p>
        </CircleCard>
      ) : (
        <>
          <h3 className="strong">{t("cases.case.appealAnswer")}</h3>
          <p className="kept-text">{appeal.answer}</p>
          {appeal.answeredAt === null ? null : (
            <p className="secondary">{t("cases.case.appealAnswered", { time: when(appeal.answeredAt) })}</p>
          )}
        </>
      )}
    </section>
  );
}
