// S04 / Avis signalé: one reported review as support and admin read it (spec §19, §20; studio §8.4;
// FQ44; T9): the review as its shop's public page shows it, its words quoted as evidence, "Achat vérifié"
// with its month (never a day, the buyer's name, the purchase or its price), its five ratings and the
// branch's response; the branch's report (why, its note, when it came), with the way to the branch's other
// reports; then the decision, ../../report-decision.tsx's, or the one recorded. "Avis masqué" while Studio hides
// it. Only the fields shown reach the page (src/review-reports.ts pickReport). The last refresh is the
// answer's `Date` header: a report carries no `server_time` (T52). The way back above the title keeps the
// list's choices and page (../../../../wayfinding.tsx). A session the API no longer takes (401) is signed
// out at /deconnexion; a role the page lacks (403) shows the refused state; a report the API doesn't show,
// or an id Studio wouldn't send, is missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ReviewReportBody } from "../../../../../../src/api.ts";
import {
  cursorIn,
  excerpt,
  filterOf,
  monthWords,
  outcomeWords,
  pickReport,
  RATINGS,
  ratingWords,
  reasonWords,
  reportIdOf,
  reviewQueueHref,
  reviewReportHref,
  type ReviewReport,
} from "../../../../../../src/review-reports.ts";
import { allows } from "../../../../../../src/roles.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Facts } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { Decided } from "../../decided.tsx";
import { ReportFlow, type ReportRecord } from "../../report-decision.tsx";
import { UNSENT } from "../../report-steps.ts";
import { decisionStep } from "./actions.ts";

export const metadata: Metadata = { title: t("reviews.report.pageTitle") };

export default async function ReviewReportPage({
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
      : call<ReviewReportBody>("getStudioReviewReport", {
          method: "get",
          path: `/v1/studio/review-reports/${encodeURIComponent(reportId)}`,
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
          <Refused operation="getStudioReviewReport" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("reviews.report.notFoundTitle")}>
        <p>{t("reviews.report.notFound")}</p>
      </PageHead>
    );
  }
  const report = result.ok ? pickReport(result.data) : null;
  if (report === null) {
    return (
      <>
        <PageHead title={t("reviews.report.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("reviews.report.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={reviewReportHref(id, filterOf(query), cursorIn(query))} prefetch={false}>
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
  const record: ReportRecord = {
    head: (
      <PageHead title={t(decision === null ? "reviews.report.title" : "reviews.report.pageTitle")}>
        <div className="head-line">
          <p>{report.branch.name}</p>
          <p className="badge">{decision === null ? t("reviews.queue.open") : outcomeWords(decision.outcome)}</p>
          {/* Hidden by this decision, the state says so already. */}
          {report.hidden && decision?.outcome !== "hidden" ? <p>{t("reviews.queue.hidden")}</p> : null}
        </div>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
    ),
    goneHead: <PageHead title={t("reviews.report.pageTitle")} />,
    reported: <Review report={report} />,
    report: (
      <section className="stack" aria-labelledby="report-title">
        <h2 id="report-title">{t("reviews.report.reportTitle")}</h2>
        <p className="strong">{reasonWords(report.reason)}</p>
        {report.note === null ? null : <p className="kept-text">{report.note}</p>}
        <p className="secondary">{t("reviews.report.received", { when: when(report.receivedAt) })}</p>
        <Link
          className="link-button"
          href={reviewQueueHref({ state: "all", branch: report.branch.id })}
          prefetch={false}
        >
          {t("reviews.report.branchReports")}
        </Link>
      </section>
    ),
    quoted: report.text === null ? null : excerpt(report.text),
    decided:
      decision === null ? null : (
        <Decided
          outcome={outcomeWords(decision.outcome)}
          reason={decision.reason}
          line={t("reviews.report.decidedBy", {
            who: decision.by ?? t("reviews.report.team"),
            when: when(decision.decidedAt),
          })}
        />
      ),
  };
  return (
    <ReportFlow
      kind="review"
      record={record}
      action={decisionStep}
      reportId={report.id}
      open={report.state === "open"}
      admin={roles === null || allows(roles, "decideStudioReviewReport")}
      initial={UNSENT}
    />
  );
}

/** The review as the branch's public page shows it: never a day, a name, the purchase or its price
 * (FQ44). */
function Review({ report }: { readonly report: ReviewReport }) {
  return (
    <section className="stack" aria-labelledby="review-title">
      <h2 id="review-title">{t("reviews.report.reviewTitle")}</h2>
      {report.text === null ? (
        <p>{t("reviews.report.ratingsAlone")}</p>
      ) : (
        <blockquote className="reported-text kept-text">{report.text}</blockquote>
      )}
      <p className="secondary">{t("reviews.report.verified", { month: monthWords(report.month) })}</p>
      <Facts
        facts={[
          ...RATINGS.map((rating) => ({
            label: ratingWords(rating),
            value: t("reviews.report.rating", { value: report.ratings[rating] }),
            figure: true,
          })),
          { label: t("reviews.report.reference"), value: report.reviewId },
        ]}
      />
      {report.response === null ? null : (
        <div>
          <h3>{t("reviews.report.response")}</h3>
          <p className="kept-text">{report.response}</p>
        </div>
      )}
    </section>
  );
}
