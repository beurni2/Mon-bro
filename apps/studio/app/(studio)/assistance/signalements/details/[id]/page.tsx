// S04 / Détails signalés: what a shop says of a product, or of itself on its page, reported, as support and admin
// read it (ADR-092, ADR-104; spec §19; studio §8.4; T9, T13, T14): the product, or that it's the shop's own, and the branch;
// what the shop wrote, quoted as evidence, its photos (./photos.tsx), and its recording, heard at the press
// (./recording.tsx); when the shop added them and where they stand now; the report (why, its note, when it came), never who made it; then the
// decision, ../../report-decision.tsx's, or the one recorded. A decision settles these details' other open reports
// too (the contract's decideStudioDetailsReport). Only the fields shown reach the page (src/details-reports.ts
// pickDetailsReport). The last refresh is the answer's `Date` header: a report carries no `server_time` (T52). The
// way back above the title keeps the list's choice and page (../../../../wayfinding.tsx). A session the API no longer
// takes (401) is signed out at /deconnexion; a role the page lacks (403) shows the refused state; a report the API
// doesn't show, or an id Studio wouldn't send, is missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DetailsReportBody } from "../../../../../../src/api.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  detailsOutcomeWords,
  detailsReportHref,
  lengthWords,
  pickDetailsReport,
  pickReportPhotos,
  saidInShort,
  standingWords,
  subjectWords,
} from "../../../../../../src/details-reports.ts";
import { stateFilterOf } from "../../../../../../src/report-queue.ts";
import { cursorIn, reasonWords, reportIdOf } from "../../../../../../src/review-reports.ts";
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
import { Photos } from "./photos.tsx";
import { Recording } from "./recording.tsx";

export const metadata: Metadata = { title: t("details.report.pageTitle") };

export default async function DetailsReportPage({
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
      : call<DetailsReportBody>("getStudioDetailsReport", {
          method: "get",
          path: `/v1/studio/details-reports/${encodeURIComponent(reportId)}`,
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
          <Refused operation="getStudioDetailsReport" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("details.report.notFoundTitle")}>
        <p>{t("details.report.notFound")}</p>
      </PageHead>
    );
  }
  const report = result.ok ? pickDetailsReport(result.data) : null;
  if (report === null) {
    return (
      <>
        <PageHead title={t("details.report.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("details.report.unavailableTitle")} role="alert">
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
            href={detailsReportHref(id, stateFilterOf(query), cursorIn(query))}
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
  const said = saidInShort(report);
  const photos = result.ok ? pickReportPhotos(result.data, storageOrigin()) : null;
  const title = t(decision === null ? "details.report.title" : "details.report.pageTitle");
  const record: ReportRecord = {
    head: (
      <PageHead title={title}>
        <div className="head-line">
          <p>
            {subjectWords(report)} · {report.branch.name}
          </p>
          <p className="badge">{decision === null ? t("details.queue.open") : detailsOutcomeWords(decision.outcome)}</p>
        </div>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
    ),
    goneHead: <PageHead title={t("details.report.pageTitle")} />,
    reported: (
      <section className="stack" aria-labelledby="said-title">
        <h2 id="said-title">{t("details.report.saidTitle")}</h2>
        {report.written === null ? null : <blockquote className="reported-text kept-text">{report.written}</blockquote>}
        {report.photos === 0 ? null : <Photos count={report.photos} photos={photos} when={when} />}
        {report.voice === null ? null : <Recording report={report.id} length={lengthWords(report.voice)} />}
        <p className="secondary">{t("details.report.savedLine", { when: when(report.savedAt) })}</p>
        <p>{standingWords(report)}</p>
      </section>
    ),
    report: (
      <section className="stack" aria-labelledby="report-title">
        <h2 id="report-title">{t("details.report.reportTitle")}</h2>
        <p className="strong">{reasonWords(report.reason)}</p>
        {report.note === null ? null : <p className="kept-text">{report.note}</p>}
        <p className="secondary">{t("details.report.received", { when: when(report.receivedAt) })}</p>
      </section>
    ),
    // Everything there is: the decision takes it together.
    quoted: (
      <>
        {said.words === null ? null : <span className="block">{said.words}</span>}
        {said.beside === null ? null : <span className="block">{said.beside}</span>}
      </>
    ),
    decided:
      decision === null ? null : (
        <Decided
          outcome={detailsOutcomeWords(decision.outcome)}
          reason={decision.reason}
          line={t("details.report.decidedBy", {
            who: decision.by ?? t("details.report.team"),
            when: when(decision.decidedAt),
          })}
        />
      ),
  };
  return (
    <ReportFlow
      kind={report.product === null ? "shop" : "details"}
      record={record}
      action={decisionStep}
      reportId={report.id}
      open={report.state === "open"}
      admin={roles === null || allows(roles, "decideStudioDetailsReport")}
      initial={UNSENT}
    />
  );
}
