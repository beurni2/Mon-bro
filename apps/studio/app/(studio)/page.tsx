// S01 / Bureau: Studio's overview (ux §19, §27; spec §19), built from handoff 1's frame F47 with
// what the contract gives: the queues' open cases as F47's tiles, the market's shape with "Gérer les
// zones" for the roles that may read the geography (./geographie/), the operator's roles, and the
// time of the API's answer. Every state the page can be in is here: the overview, its empty queues
// ("Aucun dossier à traiter", ux §19), and the API not answering. A session the API no longer takes
// (401), or one with no Studio role left (403: the overview opens to any of the three), is signed
// out at /deconnexion, and the sign-in says why. For administrators, F47's paid-joins panel says
// whether paid joins are on, from S14's switches (./parametres/interrupteurs/): on `dev`, simulated
// only; elsewhere, closed until the partner's evidence is in (T44); nothing when the switches can't
// be read. The panel streams in after the rest (Suspense), so the overview never waits for the
// switches. F47's case table waits for the queues' later stages (docs/plans/stage-1-web.md).
// From Stage 2A, once the month's AI spending crossed a threshold, one line says which, or, as S14's
// budget does, that inference stopped, and leads to S14's budget (FQ98: the alerts reach the founder
// in Studio alone; S01 / Bureau / budget IA, built from components while handoff 4 has no frame).
// It shows only to the roles that may read the budget, admin and finance (FQ95), as the API sends
// it, and a line the contract doesn't allow is left out rather than guessed (src/ai.ts).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { call, type FeatureSwitchListBody, type OverviewBody } from "../../src/api.ts";
import { mockCookie, sessionState } from "../../src/cookies.ts";
import { spendingLine } from "../../src/ai.ts";
import { queueTiles } from "../../src/overview.ts";
import { allows } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { paidJoinsOpen } from "../../src/switches.ts";
import { overview as askOverview } from "../../src/viewer.ts";
import { Icon } from "../icons.tsx";
import { CircleCard } from "./circle-card.tsx";
import { PageHead } from "./head.tsx";
import { StatusPanel } from "./status.tsx";

export const metadata: Metadata = { title: t("overview.title") };

const ROLES = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });

/** The localities where paid joins are on, for an administrator; null for anyone else, or when the
 * switches can't be read. */
async function paidJoins(overview: OverviewBody): Promise<string[] | null> {
  if (!allows(overview.viewer_roles, "listFeatureSwitches")) return null;
  const session = await sessionState();
  if (session === null) return null;
  const result = await call<FeatureSwitchListBody>("listFeatureSwitches", {
    method: "get",
    path: "/v1/studio/feature-switches",
    token: session.access_token,
    mock: await mockCookie(),
  });
  return result.ok ? paidJoinsOpen(result.data) : null;
}

/** F47's paid-joins panel, then the way to the switches; nothing when they can't be read. The lock
 * shows only while paid joins are off. */
async function PaidJoinsPanel({ overview }: { readonly overview: OverviewBody }) {
  const open = await paidJoins(overview);
  if (open === null) return null;
  const dev = overview.environment === "dev";
  const places = open.join(", ");
  const title =
    open.length === 0
      ? t(dev ? "overview.paid.devOff" : "overview.paid.off")
      : t(dev ? "overview.paid.devOn" : "overview.paid.on", { places });
  return (
    <div className="stack">
      <CircleCard id="paid" icon={open.length === 0 ? "lock" : "info"} tone="neutral" title={title}>
        {dev ? <p>{t("overview.paid.devBody")}</p> : open.length === 0 ? <p>{t("overview.paid.body")}</p> : null}
        <p className="secondary">{t("overview.paid.where")}</p>
      </CircleCard>
      <Link className="link-button centred-link" href="/parametres/interrupteurs" prefetch={false}>
        {t("overview.paid.link")}
        <Icon name="chevron" />
      </Link>
    </div>
  );
}

export default async function OverviewPage() {
  const result = await askOverview();
  if (result === null) redirect("/connexion");
  const badge = result.ok && result.data.environment === "dev" ? t("environment.dev") : null;
  const head = { section: t("overview.section"), badge, title: t("overview.title") };

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    redirect("/deconnexion?motif=refus");
  }
  if (!result.ok) {
    return (
      <>
        <PageHead {...head} />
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
  const tiles = queueTiles(overview.queues, overview.viewer_roles);
  const spending = allows(overview.viewer_roles, "getStudioAiBudget") ? spendingLine(overview.ai_spending) : null;
  const budgetLink = (
    <Link className="link-button" href="/parametres/ia/budget" prefetch={false}>
      {t("ai.line.link")}
    </Link>
  );
  return (
    <>
      <PageHead {...head}>
        <p className="secondary">
          {t("overview.refreshed", { time: formatDateTime(overview.server_time, { now: overview.server_time }) })}
        </p>
        <p className="secondary">
          {t("overview.roles", {
            roles: ROLES.format(overview.viewer_roles.map((role) => t(`overview.role.${role}`))),
          })}
        </p>
      </PageHead>
      {spending === null ? null : spending.stopped ? (
        <StatusPanel tone="critical" title={spending.title} role="status" titleId="ai-spending">
          <p>{t(spending.body)}</p>
          {budgetLink}
        </StatusPanel>
      ) : (
        <CircleCard id="ai-spending" icon="warning" tone="warn" title={spending.title}>
          <p>{t(spending.body)}</p>
          {budgetLink}
        </CircleCard>
      )}
      <section aria-labelledby="queues">
        <h2 id="queues" className="visually-hidden">
          {t("overview.queues")}
        </h2>
        <ul className="tiles">
          {tiles.map((tile) => (
            <li key={tile.queue} className="card tile">
              <h3>{t(tile.title)}</h3>
              <p className="amount">{tile.open}</p>
              {tile.open === 0 ? <p className="secondary">{t("overview.nothing")}</p> : null}
              {tile.link === null ? null : (
                <Link className="link-button" href={tile.link.href} prefetch={false}>
                  {t(tile.link.label)}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
      <div className="recordgrid">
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
        <Suspense fallback={null}>
          <PaidJoinsPanel overview={overview} />
        </Suspense>
      </div>
    </>
  );
}
