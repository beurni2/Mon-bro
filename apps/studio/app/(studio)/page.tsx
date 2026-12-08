// S01 / Bureau: Studio's overview (ux §19, §27; spec §19), built from handoff 1's frame F47 with
// what the contract gives: the queues' open cases as F47's tiles, the market's shape with "Gérer les
// zones" for the roles that may read the geography (./geographie/), the operator's roles, and the
// time of the API's answer. Every state the page can be in is here: the overview, its empty queues
// ("Aucun dossier à traiter", ux §19), and the API not answering. A session the API no longer takes
// (401), or one with no Studio role left (403: the overview opens to any of the three), is signed
// out at /deconnexion, and the sign-in says why. F47's case table and paid-joins panel wait for
// Stage 1's queues and switches (docs/plans/stage-1-web.md).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { OverviewBody } from "../../src/api.ts";
import { showsFixtures } from "../../src/config.ts";
import { allows } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { overview as askOverview } from "../../src/viewer.ts";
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
        {showsFixtures() ? <p className="badge">{t("overview.demo")}</p> : null}
      </div>
      <h1>{t("overview.title")}</h1>
      {children}
    </div>
  );
}

export default async function OverviewPage() {
  const result = await askOverview();
  if (result === null) redirect("/connexion");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    redirect("/deconnexion?motif=refus");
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
        {allows(overview.viewer_roles, "listStudioLocalities") ? (
          <Link className="link-button" href="/geographie" prefetch={false}>
            {t("overview.manageZones")}
          </Link>
        ) : null}
      </section>
    </>
  );
}
