// S12 / Joindre une preuve (spec §16, §17; T6, T7, T14): a photo or a PDF, such as the partner's written answer, attached
// to a difference from its page, whatever its state. The difference is read for its version and its reference
// (getStudioDifference); the file and its note are the form a case about money has (S07). One the API doesn't show has
// no such page (T7). A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks gets
// the refused state.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DifferenceBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { differenceHref, differenceProofHref, listOf, pickDifference } from "../../../../../../src/differences.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { cursorIn } from "../../../../../../src/review-reports.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { AnotherPerson } from "../../../../another-person.tsx";
import { AttachProof } from "../../../../assistance/dossiers/[id]/preuve/attach.tsx";
import { WithReferences } from "../../../../assistance/masked.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { Simulation } from "../../../simulation.tsx";

export const metadata: Metadata = { title: t("cases.proofs.pageTitle") };

const NotFound = () => (
  <PageHead title={t("differences.page.notFoundTitle")}>
    <p>{t("differences.page.notFound")}</p>
  </PageHead>
);

export default async function DifferenceProofPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock] = await Promise.all([params, searchParams, mockCookie()]);
  const differenceId = idOf(id);
  if (differenceId === null) return <NotFound />;
  const result = await call<DifferenceBody>("getStudioDifference", {
    method: "get",
    path: `/v1/studio/differences/${encodeURIComponent(differenceId)}`,
    token: session.access_token,
    mock,
  });
  if (!result.ok && result.kind === "error") {
    const { code, request_id: reference } = result.error;
    if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (code === "NOT_FOUND") return <NotFound />;
    if (code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioDifference" scope="page" roles={await viewerRoles()} reference={reference} />
        </>
      );
    }
  }
  const difference = result.ok ? pickDifference(result.data) : null;
  const place = [listOf(query), cursorIn(query)] as const;
  const goneHead = <PageHead title={t("cases.proofs.pageTitle")} />;
  const back = differenceHref(differenceId, ...place);
  if (difference !== null && difference.yourPart !== null) {
    if (difference.state === "settled") redirect(back);
    return (
      <>
        {goneHead}
        <AnotherPerson to="difference" part={difference.yourPart}>
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("differences.page.back")}
          </Link>
        </AnotherPerson>
      </>
    );
  }
  return (
    <AttachProof
      // Another difference's page starts anew; the same one keeps its place, so that a proof just joined is still said,
      // whatever the difference's new read gives.
      key={differenceId}
      to="difference"
      recordId={differenceId}
      version={difference?.version ?? 1}
      // Whoever reads a difference opens its proofs (T14): finance and administration.
      opens
      back={back}
      goneHead={goneHead}
      head={
        difference === null ? (
          goneHead
        ) : (
          <PageHead title={t("cases.proofs.pageTitle")}>
            <div className="head-line">
              <p>
                <WithReferences text={t("differences.page.title", { reference: difference.reference })} />
              </p>
              <Simulation on={difference.simulated} />
            </div>
            <p className="secondary">
              {t("common.refreshed", { time: formatDateTime(difference.serverTime, { now: difference.serverTime }) })}
            </p>
          </PageHead>
        )
      }
      unavailable={
        difference !== null ? null : (
          <>
            {goneHead}
            <StatusPanel
              tone="critical"
              title={t("differences.page.unavailableTitle")}
              role="alert"
              titleId="result-title"
            >
              {!result.ok && result.kind === "error" ? (
                <>
                  <p>{t("common.refusedRequest")}</p>
                  <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
                </>
              ) : (
                <p>{t("common.unavailable")}</p>
              )}
              <p className="secondary">{t("common.help")}</p>
              <Link className="link-button" href={differenceProofHref(differenceId, ...place)} prefetch={false}>
                {t("common.retry")}
              </Link>
            </StatusPanel>
          </>
        )
      }
    />
  );
}
