// S04 / Avis signalé: one reported review as support and admin read it (F08; spec §19, §20; ux §19;
// FQ44; T9): the review ("Achat vérifié" with its month, never a day, the buyer's name, the purchase
// or its price; the five ratings; its text; the branch's response; "Avis masqué" while Studio hides
// it), the branch's report (why, its note, when it came), and the decision once made. The decision
// is ../../report-decision.tsx's, offered to an admin while the report is open. F08's note says the shop can't
// remove a review itself (spec §20). Only the fields shown reach the page (src/review-reports.ts
// pickReport). The last refresh is the answer's `Date` header: a report carries no `server_time` (T52).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state; a report the API doesn't show, or an id Studio wouldn't send, is missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ReviewReportBody } from "../../../../../src/api.ts";
import {
  fileQuery,
  filterOf,
  monthWords,
  outcomeWords,
  pickReport,
  RATINGS,
  ratingWords,
  reasonWords,
  reportIdOf,
  type ReviewReport,
} from "../../../../../src/review-reports.ts";
import { allows } from "../../../../../src/roles.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { SupportSections } from "../../sections.tsx";
import { ReportDecision } from "../../report-decision.tsx";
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
  const file = fileQuery(filterOf(query)).toString();
  const back = file === "" ? "/litiges/avis" : `/litiges/avis?${file}`;
  const href = `/litiges/avis/${encodeURIComponent(id)}${file === "" ? "" : `?${file}`}`;
  const reportId = reportIdOf(id);
  const [result, roles, badge] = await Promise.all([
    reportId === null
      ? null
      : call<ReviewReportBody>("getStudioReviewReport", {
          method: "get",
          path: `/v1/studio/review-reports/${encodeURIComponent(reportId)}`,
          token: session.access_token,
          mock: await mockCookie(),
        }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("support.section");
  const backLink = (
    <Link className="link-button" href={back} prefetch={false}>
      {t("reviews.report.back")}
    </Link>
  );
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="getStudioReviewReport" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("reviews.report.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("reviews.report.notFoundTitle")}>
          <p>{t("reviews.report.notFound")}</p>
          {backLink}
        </StatusPanel>
      </>
    );
  }
  const report = result.ok ? pickReport(result.data) : null;
  if (report === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("reviews.report.unavailableTitle")} />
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

  // The answer's Date header (T52); with none, no refresh line, and the report's own time only as
  // the reference the dates are written against.
  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? report.decision?.decidedAt ?? report.receivedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const branchReports = `/litiges/avis?${new URLSearchParams({ etat: "tous", boutique: report.branch.id }).toString()}`;
  return (
    <>
      <PageHead section={section} badge={badge} title={t("reviews.report.title")}>
        <p className="secondary">
          {t("reviews.queue.reference", { review: report.reviewId, branch: report.branch.name })}
        </p>
        {report.hidden ? <p className="hold-tag">{t("reviews.report.hidden")}</p> : null}
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      <SupportSections current="reviews" />
      <div className="recordgrid">
        <div className="stack">
          <ReviewCard report={report} />
        </div>
        <div className="stack">
          <section className="card stack" aria-labelledby="report-title">
            <h2 id="report-title" className="card-lead">
              {t("reviews.report.reportTitle")}
            </h2>
            <p>{reasonWords(report.reason)}</p>
            {report.note === null ? null : <p className="kept-text">{report.note}</p>}
            <p className="secondary">{t("reviews.report.received", { when: when(report.receivedAt) })}</p>
          </section>
          <ReportDecision
            kind="review"
            action={decisionStep}
            report={report.id}
            open={report.state === "open"}
            admin={allows(roles, "decideStudioReviewReport")}
            back={back}
            initial={UNSENT}
          />
          {report.decision === null ? null : (
            <section className="card stack" aria-labelledby="decided-title">
              <h2 id="decided-title" className="card-lead">
                {t("reviews.report.decisionTitle")}
              </h2>
              <p className="strong">{outcomeWords(report.decision.outcome)}</p>
              <p className="kept-text">{report.decision.reason}</p>
              <p className="secondary">
                {t("reviews.report.decidedBy", {
                  who: report.decision.by ?? t("reviews.report.team"),
                  when: when(report.decision.decidedAt),
                })}
              </p>
            </section>
          )}
          <p className="notice inline-icon">
            <Icon name="info" />
            <span>{t("reviews.report.shopCannot")}</span>
          </p>
          <div className="actions-row">
            <Link className="link-button" href={branchReports} prefetch={false}>
              {t("reviews.report.branchReports")}
            </Link>
            {backLink}
          </div>
        </div>
      </div>
    </>
  );
}

/** The review as the branch's public page shows it, with F08's "Achat vérifié" and month: never a
 * day, a name, the purchase or its price (FQ44). */
function ReviewCard({ report }: { readonly report: ReviewReport }) {
  return (
    <section className="card stack" aria-labelledby="review-title">
      <h2 id="review-title" className="visually-hidden">
        {t("reviews.report.reviewTitle")}
      </h2>
      <span className="badge">{t("reviews.report.verified")}</span>
      <p className="strong secondary">{monthWords(report.month, true)}</p>
      <dl className="rows">
        {RATINGS.map((rating) => (
          <div key={rating} className="row">
            <dt>{ratingWords(rating)}</dt>
            <dd className="figure">{t("reviews.report.rating", { value: report.ratings[rating] })}</dd>
          </div>
        ))}
      </dl>
      {report.text === null ? null : <p className="kept-text">{report.text}</p>}
      {report.response === null ? null : (
        <div className="response">
          <h3>{t("reviews.report.response")}</h3>
          <p className="kept-text">{report.response}</p>
        </div>
      )}
    </section>
  );
}
