// S04 / Dossier: one support case as support and admin read it (spec §14, §17, §19; ux §19; T8, T9,
// T13, T14), built from components until a frame draws it (the plan's slice 6b design handoff). The
// record (ux §19: a record column and a narrower actions panel, stacked below 960 points): the
// account masked, with "Copier"; what the case is about, the reservation's or purchase's state and
// amounts and its deadline, said to wait while the case holds it; the statement; the evidence as
// links signed for this operator, each with when it stops working (T14: Studio's CSP shows no image
// from another origin, so a link is all the page holds); the history, oldest first, each step with
// when and who, an internal note set apart from what the buyer reads; the decision and the appeal.
// The actions are ./case-actions.tsx's, offered as the case's state and the operator's roles allow
// (src/cases.ts allowedFor). Only the fields shown reach the page (src/cases.ts pickCase).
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
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone } from "../../masked.tsx";
import { SupportSections } from "../../sections.tsx";
import { fileQuery, filterOf } from "../filter.ts";
import { CaseActions } from "./case-actions.tsx";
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
    <Link className="link-button" href={back} prefetch={false}>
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
        <PageHead section={section} badge={badge} title={t("cases.case.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("cases.case.notFoundTitle")}>
          <p>{t("cases.case.notFound")}</p>
          {backLink}
        </StatusPanel>
      </>
    );
  }
  const c = result.ok ? pickCase(result.data) : null;
  if (c === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("cases.case.unavailableTitle")} />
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
            {backLink}
          </div>
        </StatusPanel>
      </>
    );
  }

  const now = c.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const studioCase = openedByStudio(c);
  return (
    <>
      <PageHead section={section} badge={badge} title={t("cases.case.title", { reference: c.reference })}>
        <p className="secondary">
          {t("cases.case.sub", { kind: caseKindWords(c.kind), state: caseStateWords(c.state) })}
        </p>
        {c.onHold ? (
          <p className="hold-tag">
            <Icon name="lock" />
            {t("cases.case.onHold")}
          </p>
        ) : null}
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <SupportSections current="cases" />
      <div className="recordgrid">
        <div className="stack">
          <AccountCard c={c} />
          <SubjectCard c={c} when={when} />
          <section className="card stack" aria-labelledby="statement-title">
            <h2 id="statement-title" className="card-lead">
              {t("cases.case.statementTitle")}
            </h2>
            <p className="kept-text">{c.statement}</p>
          </section>
          <EvidenceCard c={c} when={when} />
          {c.resolution === null ? null : <ResolutionCard c={c} studioCase={studioCase} when={when} />}
          {c.appeal === null ? null : <AppealCard c={c} when={when} />}
          <HistoryCard c={c} when={when} />
        </div>
        <div className="stack">
          <CaseActions
            caseId={c.id}
            version={c.version}
            readAt={c.serverTime}
            allowed={allowedFor(c, roles)}
            studioCase={studioCase}
            back={back}
            initial={UNSENT}
          />
          {backLink}
        </div>
      </div>
    </>
  );
}

function AccountCard({ c }: { readonly c: SupportCase }) {
  return (
    <section className="card stack" aria-labelledby="account-title">
      <h2 id="account-title" className="card-lead">
        {t("cases.case.accountTitle")}
      </h2>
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
      <p className="notice inline-icon">
        <Icon name="info" />
        <span>{t("cases.case.accountNote")}</span>
      </p>
    </section>
  );
}

function SubjectCard({ c, when }: { readonly c: SupportCase; readonly when: (at: string) => string }) {
  const subject = c.subject;
  return (
    <section className="card stack" aria-labelledby="subject-title">
      <h2 id="subject-title" className="card-lead">
        {t("cases.case.subjectTitle")}
      </h2>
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
          {subject.deadline === null ? null : (
            <div className="row">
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
      <h2 id="evidence-title" className="card-lead">
        {t("cases.case.evidenceTitle")}
      </h2>
      {c.evidence.length === 0 ? (
        <p>{t("cases.case.evidenceNone")}</p>
      ) : (
        <>
          <ul className="evidence-list">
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
                <span className="secondary cell-line">
                  {t("cases.case.evidenceUntil", { time: when(photo.expiresAt) })}
                </span>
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

function HistoryCard({ c, when }: { readonly c: SupportCase; readonly when: (at: string) => string }) {
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title" className="card-lead">
        {t("cases.case.historyTitle")}
      </h2>
      <ol className="history-list">
        {c.history.map((event, index) => (
          // The history is the API's, oldest first, never reordered: its order is the key.
          <li key={index} className={event.kind === "note" ? "internal" : undefined}>
            <p className="event-head">
              <span className="strong">{eventWords(event.kind)}</span>
              <span className="who">{eventWho(event, c)}</span>
              <span className="secondary">{when(event.at)}</span>
            </p>
            {event.kind === "note" ? (
              <p className="secondary event-head">
                <Icon name="lock" />
                <span>{t("cases.case.internal")}</span>
              </p>
            ) : null}
            {event.kind === "support_message" ? <p className="secondary">{t("cases.case.toBuyer")}</p> : null}
            {event.text === null || event.text.trim() === "" ? null : <p className="kept-text">{event.text}</p>}
            {event.photos === null ? null : (
              <p className="secondary">
                {event.photos === 1 ? t("cases.case.photosOne") : t("cases.case.photosMany", { count: event.photos })}
              </p>
            )}
          </li>
        ))}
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
      <h2 id="resolution-title" className="card-lead">
        {t("cases.case.resolutionTitle")}
      </h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("cases.case.outcome")}</dt>
          <dd className="strong">{outcomeWords(resolution.outcome)}</dd>
        </div>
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
      {/* The two texts read as paragraphs, under their names, never squeezed beside them. */}
      <div className="said">
        <h3 className="secondary">{studioCase ? t("cases.case.studioMessage") : t("cases.case.message")}</h3>
        <p className="kept-text">{resolution.message}</p>
      </div>
      <div className="said">
        <h3 className="secondary">{t("cases.case.reason")}</h3>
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
      <h2 id="appeal-title" className="card-lead">
        {t("cases.case.appealTitle")}
      </h2>
      <p className="kept-text">{appeal.statement}</p>
      <p className="secondary">{t("cases.case.appealSent", { time: when(appeal.sentAt) })}</p>
      {appeal.answer === null ? (
        <p>{t("cases.case.appealWaiting")}</p>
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
