// S07 / Décider qui paie (spec §16, §17; FQ127; T6, T7, T9, T43): a payment the partner took back, which nobody bears yet.
// One person says whether the shop or Mon Bro does, with the words the shop will read, and another approves it. The case
// is read (getStudioSupportCase) and what's open now (../../../../finances/correct/job.ts) shown in the form S12's
// corrections use. Support has no such page: the API gives it neither the choices nor the corrections. A session the API
// no longer takes (401) is signed out at /deconnexion; another role gets the refused state; a case the API doesn't show,
// or an id Studio wouldn't send, is missing (T7).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SupportCaseBody } from "../../../../../../src/api.ts";
import { decidedLater, leftToSettle, pickCase, simulatedCase } from "../../../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { allows, type StudioOperation } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerName, viewerRoles } from "../../../../../../src/viewer.ts";
import { CorrectFlow } from "../../../../finances/correct/flow.tsx";
import { correctionJob, type Job } from "../../../../finances/correct/job.ts";
import { Simulation } from "../../../../finances/simulation.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { caseHref, correctHref, cursorOf, filterOf, proofHref } from "../../filter.ts";
import { CaseOfYours } from "../yours.tsx";

export const metadata: Metadata = { title: t("corrections.case.pageTitle") };

/** The page refused, for want of the role: to say who pays, or to read the case. */
async function refusedPage(operation: StudioOperation, reference?: string) {
  return (
    <>
      <PageHead title={t("refused.title")} />
      <Refused
        operation={operation}
        scope="page"
        roles={await viewerRoles()}
        {...(reference === undefined ? {} : { reference })}
      />
    </>
  );
}

const NotFound = () => (
  <PageHead title={t("cases.case.notFoundTitle")}>
    <p>{t("cases.case.notFound")}</p>
  </PageHead>
);

export default async function CorrectCasePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock, roles] = await Promise.all([params, searchParams, mockCookie(), viewerRoles()]);
  const caseId = idOf(id);
  if (roles !== null && !allows(roles, "proposeStudioCaseCorrection"))
    return refusedPage("proposeStudioCaseCorrection");
  if (caseId === null) return <NotFound />;
  const path = `/v1/studio/support-cases/${encodeURIComponent(caseId)}`;
  const result = await call<SupportCaseBody>("getStudioSupportCase", {
    method: "get",
    path,
    token: session.access_token,
    mock,
  });
  if (!result.ok && result.kind === "error") {
    const { code, request_id: reference } = result.error;
    if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (code === "FORBIDDEN") return refusedPage("getStudioSupportCase", reference);
    if (code === "NOT_FOUND") return <NotFound />;
  }
  const c = result.ok ? pickCase(result.data) : null;
  const place = [filterOf(query), cursorOf(query)] as const;
  const goneHead = <PageHead title={t("corrections.case.pageTitle")} />;
  const back = caseHref(caseId, ...place);
  if (c === null) {
    return (
      <CorrectFlow
        // The same place as below: what was just done is still said, whatever the case's new read gives.
        key={caseId}
        about="case"
        recordId={caseId}
        job={{ act: "none", waitsFor: null }}
        // Whether its shop reads it, or some is left, isn't known now.
        approved={[]}
        back={back}
        head={goneHead}
        goneHead={goneHead}
        record={null}
        unavailable={
          <>
            <PageHead title={t("corrections.case.pageTitle")} />
            <StatusPanel tone="critical" title={t("cases.case.unavailableTitle")} role="alert" titleId="result-title">
              {!result.ok && result.kind === "error" ? (
                <>
                  <p>{t("common.refusedRequest")}</p>
                  <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
                </>
              ) : (
                <p>{t("common.unavailable")}</p>
              )}
              <p className="secondary">{t("common.help")}</p>
              <Link className="link-button" href={correctHref(caseId, ...place)} prefetch={false}>
                {t("common.retry")}
              </Link>
            </StatusPanel>
          </>
        }
      />
    );
  }
  const when = (at: string) => formatDateTime(at, { now: c.serverTime });
  const correcting = c.money?.correcting ?? null;
  const takenBackXof = c.money?.takenBackXof ?? null;
  const leftXof = leftToSettle(c);
  const left = leftXof === null ? [] : [t("corrections.case.left", { amount: formatAmount(leftXof) })];
  const job: Job =
    correcting === null
      ? { act: "none", waitsFor: null }
      : correctionJob("case", correcting, {
          version: c.version,
          proofs: c.proofs.length > 0,
          proofHref: proofHref(c.id, ...place),
          soon: decidedLater(c) ? t("corrections.case.soon") : null,
          viewer: await viewerName(),
          when,
        });
  if (c.yourPart !== null && job.act !== "none")
    return <CaseOfYours title={t("corrections.case.pageTitle")} part={c.yourPart} back={back} />;
  return (
    <CorrectFlow
      // Another case's page starts anew: the state of one never stands on another.
      key={caseId}
      about="case"
      recordId={c.id}
      job={job}
      messageFor={c.shop === null ? "case" : "shop"}
      approved={[
        ...(c.shop === null ? [] : [t("corrections.done.approvedCase")]),
        ...(c.resolution === null
          ? left
          : [t(c.state === "resolved" ? "corrections.done.caseEnded" : "corrections.done.caseContested")]),
      ]}
      back={back}
      goneHead={goneHead}
      head={
        <PageHead title={t(job.act === "decide" ? "corrections.decide.pageTitle" : "corrections.case.pageTitle")}>
          <div className="head-line">
            <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
            <Simulation on={simulatedCase(c)} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(c.serverTime) })}</p>
        </PageHead>
      }
      record={
        <>
          {takenBackXof === null ? null : <p>{t("corrections.case.record", { amount: formatAmount(takenBackXof) })}</p>}
          {left.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {job.act === "propose" ? <p>{t("corrections.about")}</p> : null}
        </>
      }
    />
  );
}
