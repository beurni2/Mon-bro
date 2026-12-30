// S04 / Message signalé: one reported message as support and admin read it (spec §19; studio §8.4,
// §12 FS-05; T9, T13): the message as it was when reported, quoted as evidence, who wrote it (by
// side, never by name) and when, and under it that the rest of the thread isn't Studio's to read; the
// report (why, its note, which side, when it came); then the decision, ../../report-decision.tsx's,
// or the one recorded. A decision settles the message's other open reports too (the contract's
// decideStudioMessageReport). Only the fields shown reach the page (src/message-reports.ts
// pickMessageReport). The last refresh is the answer's `Date` header: a report carries no
// `server_time` (T52). The way back above the title keeps the list's choice and page
// (../../../../wayfinding.tsx). A session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state; a report the API doesn't show,
// or an id Studio wouldn't send, is missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type MessageReportBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  authorWords,
  messageFilterOf,
  messageOutcomeWords,
  messageReportHref,
  pickMessageReport,
  reporterWords,
} from "../../../../../../src/message-reports.ts";
import { cursorIn, excerpt, reasonWords, reportIdOf } from "../../../../../../src/review-reports.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { Decided } from "../../decided.tsx";
import { ReportFlow, type ReportRecord } from "../../report-decision.tsx";
import { UNSENT } from "../../report-steps.ts";
import { decisionStep } from "./actions.ts";

export const metadata: Metadata = { title: t("messages.report.pageTitle") };

export default async function MessageReportPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const reportId = reportIdOf(id);
  const [result, roles] = await Promise.all([
    reportId === null
      ? null
      : call<MessageReportBody>("getStudioMessageReport", {
          method: "get",
          path: `/v1/studio/message-reports/${encodeURIComponent(reportId)}`,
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
          <Refused operation="getStudioMessageReport" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("messages.report.notFoundTitle")}>
        <p>{t("messages.report.notFound")}</p>
      </PageHead>
    );
  }
  const report = result.ok ? pickMessageReport(result.data) : null;
  if (report === null) {
    return (
      <>
        <PageHead title={t("messages.report.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("messages.report.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link
            className="link-button"
            href={messageReportHref(id, messageFilterOf(query), cursorIn(query))}
            prefetch={false}
          >
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // The answer's Date header (T52); with none, no refresh line, and the report's own time only as
  // the reference the dates are written against.
  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? report.decision?.decidedAt ?? report.receivedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const decision = report.decision;
  const title = t(decision === null ? "messages.report.title" : "messages.report.pageTitle");
  const record: ReportRecord = {
    head: (
      <PageHead title={title}>
        <div className="head-line">
          <p>{t("messages.queue.line", { message: report.messageId, branch: report.branch.name })}</p>
          <p className="badge">
            {decision === null ? t("messages.queue.open") : messageOutcomeWords(decision.outcome)}
          </p>
        </div>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
    ),
    goneHead: <PageHead title={t("messages.report.pageTitle")} />,
    reported: (
      <section className="stack" aria-labelledby="message-title">
        <h2 id="message-title">{t("messages.report.messageTitle")}</h2>
        <blockquote className="reported-text kept-text">{report.body}</blockquote>
        <p className="secondary">
          {t("messages.report.byLine", { author: authorWords(report.author), when: when(report.sentAt) })}
        </p>
        <p>{t("messages.report.snapshotOnly")}</p>
      </section>
    ),
    report: (
      <section className="stack" aria-labelledby="report-title">
        <h2 id="report-title">{t("messages.report.reportTitle")}</h2>
        <p className="strong">{reasonWords(report.reason)}</p>
        {report.note === null ? null : <p className="kept-text">{report.note}</p>}
        <p className="secondary">
          {t("messages.report.reportLine", {
            reporter: reporterWords(report.reportedBy),
            when: when(report.receivedAt),
          })}
        </p>
      </section>
    ),
    quoted: excerpt(report.body),
    decided:
      decision === null ? null : (
        <Decided
          outcome={messageOutcomeWords(decision.outcome)}
          reason={decision.reason}
          line={t("messages.report.decidedBy", {
            who: decision.by ?? t("messages.report.team"),
            when: when(decision.decidedAt),
          })}
        />
      ),
  };
  return (
    <ReportFlow
      kind="message"
      record={record}
      action={decisionStep}
      reportId={report.id}
      open={report.state === "open"}
      admin={roles === null || allows(roles, "decideStudioMessageReport")}
      initial={UNSENT}
    />
  );
}
