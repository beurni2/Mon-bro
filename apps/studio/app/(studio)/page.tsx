// S01 / Bureau: Studio's overview in Stage 0 (ux §19, §27; spec §19). The operator's roles, the
// market's shape and the queues' open cases, with the time of the API's answer. Every state the
// page can be in is here: the overview, its empty queues ("Aucun dossier à traiter", ux §19),
// access refused (403) and the API not answering. Built from spec (design/reference/INVENTORY.md).
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type OverviewBody } from "../../src/api.ts";
import { mockCookie, sessionState } from "../../src/cookies.ts";
import { dayAndHour } from "../../src/format.ts";
import { t } from "../../src/strings.ts";

export const metadata: Metadata = { title: t("overview.title") };

function Head() {
  return (
    <div className="page-head">
      <p className="crumb">{t("overview.section")}</p>
      <h1>{t("overview.title")}</h1>
    </div>
  );
}

export default async function OverviewPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const result = await call<OverviewBody>("getStudioOverview", {
    method: "get",
    path: "/v1/studio/overview",
    token: session.access_token,
    mock: await mockCookie(),
  });

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/connexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <Head />
        <section className="panel state" role="alert">
          <h2>{t("overview.denied.title")}</h2>
          <p>{t("overview.denied.body")}</p>
        </section>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <Head />
        <section className="panel state" role="alert">
          <h2>{t("overview.error.title")}</h2>
          <p>{t("overview.error.body")}</p>
          <a className="secondary-button" href="/">
            {t("overview.error.retry")}
          </a>
        </section>
      </>
    );
  }

  const overview = result.data;
  const waiting = overview.queues.reduce((sum, queue) => sum + queue.open, 0);
  return (
    <>
      <Head />
      <p className="secondary">
        {t("overview.roles", { roles: overview.viewer_roles.map((role) => t(`overview.role.${role}`)).join(", ") })}
      </p>
      <section className="panel" aria-labelledby="market">
        <h2 id="market">{t("overview.market")}</h2>
        <dl className="figures">
          <div>
            <dt>{t("overview.localitiesOpen")}</dt>
            <dd>{overview.localities.active}</dd>
          </div>
          <div>
            <dt>{t("overview.localitiesClosed")}</dt>
            <dd>{overview.localities.inactive}</dd>
          </div>
          <div>
            <dt>{t("overview.branches")}</dt>
            <dd>{overview.active_branches}</dd>
          </div>
        </dl>
      </section>
      <section className="panel" aria-labelledby="queues">
        <div>
          <h2 id="queues">{t("overview.queues")}</h2>
          <p className="secondary">{t("overview.queuesHint")}</p>
        </div>
        {waiting === 0 ? <p className="empty">{t("overview.empty")}</p> : null}
        <ul className="queues">
          {overview.queues.map((queue) => (
            <li key={queue.queue}>
              <span>{t(`overview.queue.${queue.queue}`)}</span>
              <span className="count">{t("overview.open", { count: queue.open })}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="refresh">
        <p className="secondary">{t("overview.refreshed", { time: dayAndHour(overview.server_time) })}</p>
        <a className="text-button" href="/">
          {t("overview.refresh")}
        </a>
      </div>
    </>
  );
}
