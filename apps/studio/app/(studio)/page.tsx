// S01 / Bureau: Studio's overview in Stage 0 (ux §19, §27; spec §19), built from handoff 1's frame
// F47 with what Stage 0's contract gives: the queues' open cases as F47's tiles, the market's
// shape, the operator's roles, and the time of the API's answer. Every state the page can be in is
// here: the overview, its empty queues ("Aucun dossier à traiter", ux §19), access refused (403)
// and the API not answering. F47's case table, zones and paid-joins panel wait for Stage 1's
// queues, geography and switches (docs/plans/stage-0-web-studio-frames.md).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type OverviewBody } from "../../src/api.ts";
import { mockMode } from "../../src/config.ts";
import { mockCookie, sessionState } from "../../src/cookies.ts";
import { t } from "../../src/strings.ts";
import { signOut } from "./actions.ts";
import { StatusPanel } from "./status.tsx";

export const metadata: Metadata = { title: t("overview.title") };

const ROLES = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });

/** F47's order: the shops to examine, then the catalogue. */
const QUEUE_ORDER: readonly OverviewBody["queues"][number]["queue"][] = ["verifications", "catalog_proposals"];

/** The page's head: where it is, its title, and a "Démonstration" badge when Studio runs on the
 * contract's mock, whose data are the specs' fixtures (F47). */
function Head({ children }: { readonly children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div className="crumb-row">
        <p className="crumb">{t("overview.section")}</p>
        {mockMode() ? <p className="badge">{t("overview.demo")}</p> : null}
      </div>
      <h1>{t("overview.title")}</h1>
      {children}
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
        <StatusPanel tone="neutral" title={t("overview.denied.title")} role="alert">
          <p>{t("overview.denied.body")}</p>
          <p className="secondary">{t("overview.denied.help")}</p>
          <form action={signOut}>
            <button type="submit" className="link-button">
              {t("overview.denied.back")}
            </button>
          </form>
        </StatusPanel>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <Head />
        <StatusPanel tone="critical" title={t("overview.error.title")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("overview.error.refused")}</p>
              <p className="secondary">{t("overview.error.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("overview.error.body")}</p>
          )}
          <p className="secondary">{t("overview.error.help")}</p>
          <Link className="link-button" href="/" prefetch={false}>
            {t("overview.error.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const overview = result.data;
  const queues = [...overview.queues].sort((a, b) => QUEUE_ORDER.indexOf(a.queue) - QUEUE_ORDER.indexOf(b.queue));
  return (
    <>
      <Head>
        <p className="secondary">
          {t("overview.refreshed", { time: formatDateTime(overview.server_time, { now: overview.server_time }) })}
        </p>
        <p className="secondary">
          {t("overview.roles", {
            roles: ROLES.format(overview.viewer_roles.map((role) => t(`overview.role.${role}`))),
          })}
        </p>
      </Head>
      <section aria-labelledby="queues">
        <h2 id="queues" className="visually-hidden">
          {t("overview.queues")}
        </h2>
        <ul className="tiles">
          {queues.map((queue) => (
            <li key={queue.queue} className="card tile">
              <h3>{t(`overview.queue.${queue.queue}`)}</h3>
              <p className="amount">{queue.open}</p>
              {queue.open === 0 ? <p className="secondary">{t("overview.nothing")}</p> : null}
            </li>
          ))}
        </ul>
      </section>
      <section className="card market" aria-labelledby="market">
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
    </>
  );
}
