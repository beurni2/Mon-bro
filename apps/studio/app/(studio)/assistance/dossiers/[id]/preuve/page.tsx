// S07 / Joindre une preuve (spec §17; FQ71; T6, T7, T14): a photo or a PDF, such as the partner's written answer,
// attached to a case about money, from the case's page. The case is read for its version and its reference
// (getStudioSupportCase); the file and its note are ./attach.tsx's. A case of another kind takes none, and has no such
// page (T7), like one the API doesn't show or an id Studio wouldn't send. A session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks gets the refused state.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type SupportCaseBody } from "../../../../../../src/api.ts";
import { pickCase, simulatedCase, takesProofs } from "../../../../../../src/cases.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { allows, type StudioOperation } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Simulation } from "../../../../finances/simulation.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { caseHref, cursorOf, filterOf, proofHref } from "../../filter.ts";
import { CaseOfYours } from "../yours.tsx";
import { AttachProof } from "./attach.tsx";

export const metadata: Metadata = { title: t("cases.proofs.pageTitle") };

/** The page refused, for want of the role: to attach a proof, or to read the case. */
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

export default async function ProofPage({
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
  if (roles !== null && !allows(roles, "addStudioCaseProofs")) return refusedPage("addStudioCaseProofs");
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
  const goneHead = <PageHead title={t("cases.proofs.pageTitle")} />;
  const back = caseHref(caseId, ...place);
  // Support attaches a proof, and doesn't open it (T14).
  const opens = roles === null || roles.some((role) => role === "finance" || role === "admin");
  if (c === null) {
    return (
      <AttachProof
        // The same place as below: a proof just joined is still said, whatever the case's new read gives.
        key={caseId}
        to="case"
        recordId={caseId}
        version={1}
        opens={opens}
        back={back}
        head={goneHead}
        goneHead={goneHead}
        unavailable={
          <>
            <PageHead title={t("cases.proofs.pageTitle")} />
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
              <Link className="link-button" href={proofHref(caseId, ...place)} prefetch={false}>
                {t("common.retry")}
              </Link>
            </StatusPanel>
          </>
        }
      />
    );
  }
  if (!takesProofs(c)) return <NotFound />;
  if (c.yourPart !== null) return <CaseOfYours title={t("cases.proofs.pageTitle")} part={c.yourPart} back={back} />;
  return (
    <AttachProof
      // Another case's page starts anew: the state of one never stands on another.
      key={caseId}
      to="case"
      recordId={c.id}
      version={c.version}
      opens={opens}
      back={back}
      goneHead={goneHead}
      head={
        <PageHead title={t("cases.proofs.pageTitle")}>
          <div className="head-line">
            <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
            <Simulation on={simulatedCase(c)} />
          </div>
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(c.serverTime, { now: c.serverTime }) })}
          </p>
        </PageHead>
      }
    />
  );
}
