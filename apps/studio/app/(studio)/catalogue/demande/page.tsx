// S13 / Catalogue et demande (studio §6.5, §14.3; cat §13.3; docs/plans/studio-redesign.md, slice 5b): cat
// §13.3's measures, as the API counts them, each figure with what it counts. Those that stand now, whatever
// the period: the families and variants published, the variants a branch registered, side by side and never
// divided, since they don't count the same things, and the proposals waiting, with the oldest when the API
// gives it and the way to them. Then those over a period chosen among the API's (../../period.tsx), under
// the name of the period the answer covers: the searches that found nothing, with the way to this month's
// (the list FQ94 allows); Mes produits' sessions that ended in a registration, at most (the contract's
// own reading), out of those started; the duplicates
// merged; the requests shops reported as not theirs; and the attempts the eligibility rule refused (T65).
// Counts only: never a request, a search's words or a person (T68).
// Admin reads it (the contract's role); a session the API no longer takes (401) is signed out at
// /deconnexion; a role the page lacks (403) shows the refused state and keeps the session. Each field
// is picked (src/usage.ts pickMeasures; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogMeasuresBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { periodOf, periodWords, pickMeasures, unmetHref, whole } from "../../../../src/usage.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Facts, type Fact } from "../../facts.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { PeriodChoice } from "../../period.tsx";

export const metadata: Metadata = { title: t("usage.measures.title") };

const HERE = "/catalogue/demande";

export default async function CatalogMeasuresPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const period = periodOf((await searchParams)["periode"]);
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<CatalogMeasuresBody>("getStudioCatalogMeasures", {
      method: "get",
      path: `/v1/studio/catalog-measures?${new URLSearchParams({ period }).toString()}`,
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);
  const here = `${HERE}?${new URLSearchParams({ periode: period }).toString()}`;

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioCatalogMeasures" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickMeasures(result.data, period) : null;
  if (view === null) {
    return (
      <>
        <PageHead title={t("usage.measures.title")} />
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
        <PeriodChoice action={HERE} period={period} className="filters" />
      </>
    );
  }

  const now = view.serverTime;
  const canUnmet = roles === null || allows(roles, "listStudioUnmetSearches");
  const canQueue = roles === null || allows(roles, "listStudioCatalogSubmissions");
  return (
    <>
      <PageHead title={t("usage.measures.title")}>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      <p>{t("usage.measures.about")}</p>
      <section className="stack" aria-labelledby="now-title">
        <h2 id="now-title">{t("usage.measures.now")}</h2>
        <Facts
          facts={[
            figure(t("usage.measures.published"), whole(view.publishedEntries), t("usage.measures.publishedLine")),
            figure(t("usage.measures.registered"), whole(view.registeredEntries), t("usage.measures.registeredLine")),
            figure(
              t("usage.measures.submissions"),
              whole(view.submissionsOpen),
              view.oldestSubmissionAt === null
                ? null
                : t("usage.measures.submissionsOldest", { time: formatDateTime(view.oldestSubmissionAt, { now }) }),
              canQueue && view.submissionsOpen > 0
                ? { href: "/catalogue", words: t("usage.measures.submissionsLink") }
                : null,
            ),
          ]}
        />
      </section>
      <section className="stack" aria-labelledby="over-title">
        <h2 id="over-title">{periodWords(view.period)}</h2>
        <PeriodChoice action={HERE} period={period} className="filters" />
        <Facts
          facts={[
            figure(
              t("usage.measures.unmet"),
              whole(view.unmetSearches),
              t("usage.measures.unmetLine"),
              canUnmet ? { href: unmetHref(), words: t("usage.measures.unmetLink") } : null,
            ),
            figure(
              t("usage.measures.selections"),
              t("usage.measures.selectionsValue", {
                completed: whole(view.selectionCompleted),
                sessions: whole(view.selectionSessions),
              }),
              t("usage.measures.selectionsLine"),
            ),
            figure(t("usage.measures.duplicates"), whole(view.duplicatesMerged), t("usage.measures.duplicatesLine")),
            figure(t("usage.measures.irrelevant"), whole(view.irrelevantReports), t("usage.measures.irrelevantLine")),
            figure(t("usage.measures.denials"), whole(view.eligibilityDenials), t("usage.measures.denialsLine")),
          ]}
        />
      </section>
    </>
  );
}

/** One measure: what it counts, the API's figure, what it means, and where to see more. */
function figure(
  label: string,
  value: string,
  line: string | null,
  link: { readonly href: string; readonly words: string } | null = null,
): Fact {
  return {
    label,
    value: (
      <>
        <span className="block strong">{value}</span>
        {line === null ? null : <span className="block secondary">{line}</span>}
        {link === null ? null : (
          <Link href={link.href} prefetch={false}>
            {link.words}
          </Link>
        )}
      </>
    ),
  };
}
