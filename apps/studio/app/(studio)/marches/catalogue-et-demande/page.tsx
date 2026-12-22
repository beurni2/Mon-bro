// S13 / Catalogue et demande (cat §13.3), under Marchés, built from handoff 4's part 2 (F17) where the
// contract allows: cat §13.3's measures over a period chosen among the API's (./../period.tsx, at the
// title's right as on F11), as the API counts them (the plan's section 3, after T67), each a figure
// with what it counts, and F17's note on what they are under them: the entries published (families and
// variants) and the variants a branch registered, side by side and never divided, since they don't
// count the same things (F17's "Couverture du catalogue" isn't the contract's); Mes produits' sessions
// ended by a registration, out of those started; the searches that found nothing over the period,
// leading to this month's terms (the list FQ94 allows); the submissions waiting, with the oldest when
// the API gives it, leading to the queue; the duplicates merged; the requests shops reported as not
// theirs; the attempts the eligibility rule refused (T65). Counts only: never a request, a search's
// words or a person (T68).
// Admin reads it (the contract's role); a session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state and keeps the session. Each field
// is picked (src/usage.ts pickMeasures; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type CatalogMeasuresBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { periodOf, periodWords, pickMeasures, unmetHref, whole } from "../../../../src/usage.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { PeriodChoice } from "../period.tsx";

export const metadata: Metadata = { title: t("usage.measures.title") };

const HERE = "/marches/catalogue-et-demande";

export default async function CatalogMeasuresPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const period = periodOf((await searchParams)["periode"]);
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    call<CatalogMeasuresBody>("getStudioCatalogMeasures", {
      method: "get",
      path: `/v1/studio/catalog-measures?${new URLSearchParams({ period }).toString()}`,
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("usage.section"), badge };
  const here = `${HERE}?${new URLSearchParams({ periode: period }).toString()}`;

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused operation="getStudioCatalogMeasures" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickMeasures(result.data, period) : null;
  if (view === null) {
    return (
      <>
        <PageHead {...head} title={t("usage.measures.title")}>
          <PeriodChoice action={HERE} period={period} />
        </PageHead>
        <StatusPanel tone="critical" title={t("usage.measures.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={here} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = view.serverTime;
  const canUnmet = roles === null || allows(roles, "listStudioUnmetSearches");
  const canQueue = roles === null || allows(roles, "listStudioCatalogSubmissions");
  return (
    <>
      <PageHead {...head} title={t("usage.measures.title")}>
        <p className="secondary">{periodWords(view.period)}</p>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
        <PeriodChoice action={HERE} period={period} />
      </PageHead>
      <ul className="tiles">
        <Figure title={t("usage.measures.published")} value={whole(view.publishedEntries)}>
          <p className="secondary">{t("usage.measures.publishedLine")}</p>
        </Figure>
        <Figure title={t("usage.measures.registered")} value={whole(view.registeredEntries)}>
          <p className="secondary">{t("usage.measures.registeredLine")}</p>
        </Figure>
        <Figure
          title={t("usage.measures.selections")}
          value={t("usage.measures.selectionsValue", {
            completed: whole(view.selectionCompleted),
            sessions: whole(view.selectionSessions),
          })}
        >
          <p className="secondary">{t("usage.measures.selectionsLine")}</p>
        </Figure>
        <Figure title={t("usage.measures.unmet")} value={whole(view.unmetSearches)}>
          <p className="secondary">{t("usage.measures.unmetLine")}</p>
          {canUnmet ? (
            <Link className="link-button" href={unmetHref()} prefetch={false}>
              {t("usage.measures.unmetLink")}
            </Link>
          ) : null}
        </Figure>
        <Figure title={t("usage.measures.submissions")} value={whole(view.submissionsOpen)}>
          {view.submissionsOpen === 0 ? (
            <p className="secondary">{t("usage.measures.submissionsNone")}</p>
          ) : view.oldestSubmissionAt === null ? null : (
            <p className="secondary">
              {t("usage.measures.submissionsOldest", { time: formatDateTime(view.oldestSubmissionAt, { now }) })}
            </p>
          )}
          {canQueue && view.submissionsOpen > 0 ? (
            <Link className="link-button" href="/catalogue" prefetch={false}>
              {t("usage.measures.submissionsLink")}
            </Link>
          ) : null}
        </Figure>
        <Figure title={t("usage.measures.duplicates")} value={whole(view.duplicatesMerged)}>
          <p className="secondary">{t("usage.measures.duplicatesLine")}</p>
        </Figure>
        <Figure title={t("usage.measures.irrelevant")} value={whole(view.irrelevantReports)}>
          <p className="secondary">{t("usage.measures.irrelevantLine")}</p>
          {/* Until the app has the action, a zero counts nothing: it mustn't read as "no shop reported
              any" (the api lane's word, 21 December 2026). Remove once a branch can send one. */}
          {view.irrelevantReports === 0 ? <p className="secondary">{t("usage.measures.irrelevantNotYet")}</p> : null}
        </Figure>
        <Figure title={t("usage.measures.denials")} value={whole(view.eligibilityDenials)}>
          <p className="secondary">{t("usage.measures.denialsLine")}</p>
        </Figure>
      </ul>
      <p className="secondary">{t("usage.measures.intro")}</p>
    </>
  );
}

/** One measure: what it counts, the API's figure, and what it means. */
function Figure({
  title,
  value,
  children,
}: {
  readonly title: string;
  readonly value: string;
  readonly children: ReactNode;
}) {
  return (
    <li className="card tile">
      <h2 className="card-lead">{title}</h2>
      <p className="amount">{value}</p>
      {children}
    </li>
  );
}
