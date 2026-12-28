// S12's two pages that act on Mon Bro's accounts for a difference with the partner (spec §16, §17; FQ127; T6, T7): « Corriger
// nos comptes », or the correction that waits for somebody else, and « Rendre cet argent ». Each reads the difference
// (getStudioDifference) and shows what's open now (./job.ts) in one form (./flow.tsx). A difference the API doesn't show
// has no such page (T7). A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// gets the refused state.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type DifferenceBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  differenceCorrectHref,
  differenceHref,
  differenceProofHref,
  differenceReturnHref,
  listOf,
  meaningWords,
  pickDifference,
} from "../../../../src/differences.ts";
import { idOf } from "../../../../src/reading.ts";
import { cursorIn } from "../../../../src/review-reports.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { WithReferences } from "../../assistance/masked.tsx";
import { AnotherPerson } from "../../another-person.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { Simulation } from "../simulation.tsx";
import { CorrectFlow } from "./flow.tsx";
import { correctionJob, type Job } from "./job.ts";

/** A correction approved settles its difference, whatever the difference's new read gives. */
const APPROVED = [t("corrections.done.approvedDifference")];

const NotFound = () => (
  <PageHead title={t("differences.page.notFoundTitle")}>
    <p>{t("differences.page.notFound")}</p>
  </PageHead>
);

export async function CorrectDifference({
  giveBack,
  params,
  searchParams,
}: {
  /** « Rendre cet argent », rather than a correction. */
  readonly giveBack: boolean;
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
  const back = differenceHref(differenceId, ...place);
  const goneHead = <PageHead title={t(giveBack ? "corrections.back.pageTitle" : "corrections.pageTitle")} />;
  if (difference === null) {
    return (
      <CorrectFlow
        // The same place as below: what was just done is still said, whatever the difference's new read gives.
        key={differenceId}
        about="difference"
        recordId={differenceId}
        job={{ act: "none", waitsFor: null }}
        approved={APPROVED}
        back={back}
        head={goneHead}
        goneHead={goneHead}
        record={null}
        unavailable={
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
              <Link
                className="link-button"
                href={(giveBack ? differenceReturnHref : differenceCorrectHref)(differenceId, ...place)}
                prefetch={false}
              >
                {t("common.retry")}
              </Link>
            </StatusPanel>
          </>
        }
      />
    );
  }

  const when = (at: string) => formatDateTime(at, { now: difference.serverTime });
  const { giveBackXof } = difference;
  const job: Job = giveBack
    ? giveBackXof === null
      ? { act: "none", waitsFor: null, giveBack: true }
      : { act: "giveBack", version: difference.version, amount: formatAmount(giveBackXof) }
    : correctionJob("difference", difference, {
        version: difference.version,
        proofs: difference.proofs.length > 0,
        proofHref: differenceProofHref(difference.id, ...place),
        when,
      });
  const title = giveBack
    ? "corrections.back.pageTitle"
    : job.act === "decide"
      ? "corrections.decide.pageTitle"
      : "corrections.pageTitle";
  const head = (
    <PageHead title={t(title)}>
      <div className="head-line">
        <p>
          <WithReferences text={t("differences.page.title", { reference: difference.reference })} />
        </p>
        <Simulation on={difference.simulated} />
      </div>
      <p className="secondary">{t("common.refreshed", { time: when(difference.serverTime) })}</p>
    </PageHead>
  );
  if (difference.yourPart !== null && job.act !== "none") {
    return (
      <>
        {head}
        <AnotherPerson to="difference" part={difference.yourPart}>
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("differences.page.back")}
          </Link>
        </AnotherPerson>
      </>
    );
  }
  return (
    <CorrectFlow
      // Another difference's page starts anew: the state of one never stands on another.
      key={differenceId}
      about="difference"
      recordId={difference.id}
      job={job}
      approved={APPROVED}
      back={back}
      goneHead={goneHead}
      head={head}
      record={
        <>
          <p>{meaningWords(difference)}</p>
          {job.act === "propose" ? <p>{t("corrections.about")}</p> : null}
        </>
      }
    />
  );
}
