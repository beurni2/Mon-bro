// Réglages, Technique, Travail automatique (spec §33; ADR-073; docs/plans/stage-6-service-page.md; T1, T9, T13): what Mon Bro should
// have done by itself and hasn't, each by what a buyer or a shop misses, how much of it and since when; one sentence when
// all goes on. Nothing to press: Mon Bro tries again by itself. Administrators read it (the contract's roles); the answer
// is picked field by field (src/service.ts). A session the API no longer takes (401) is signed out at /deconnexion; a
// role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ServiceHealthBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/page-strings.ts";
import { pickServiceHealth } from "../../../../../src/service.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("service.title") };

export default async function ServicePage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<ServiceHealthBody>("getStudioServiceHealth", {
      method: "get",
      path: "/v1/studio/service-health",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioServiceHealth" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickServiceHealth(result.data) : null;
  if (view === null) {
    return (
      <>
        <PageHead title={t("service.title")} />
        <StatusPanel tone="critical" title={t("service.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/reglages/ia/service" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = view.serverTime;
  return (
    <>
      <PageHead title={t("service.title")}>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      {view.late.length === 0 ? (
        <p className="strong">{t("service.well")}</p>
      ) : (
        <section className="stack" aria-labelledby="late">
          <h2 id="late">{t("service.lateTitle")}</h2>
          <Facts facts={view.late} />
          <p>{t("service.goesOn")}</p>
        </section>
      )}
    </>
  );
}
