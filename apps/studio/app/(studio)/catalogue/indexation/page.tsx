// S02 / Indexation (handoff 4's F23, F24 and F26; ai §17, §17.1; cat §3.1, §11.2, §13.2; ADR-048; T1,
// T9, T69): the catalog's indexing jobs, built while handoff 4's part 2 waits for its check, following
// its frames where the contract allows:
// - the jobs by state, as chips that filter the list (`?etat=`, the page's address, so Back keeps it),
//   the counts the API gives beside "Suspendus" and "En échec";
// - the queue's oldest job and its age, counted on the API's clock (T1), and the latency of the jobs
//   done (P95 over 7 days) beside ai §17.1's 60 s target;
// - each job with its entry, its catalog version, its state and its line, "Ouvrir" to its page (./[id]);
//   pages follow the API's cursor (`?curseur=`), and one the API refuses (INVALID_REQUEST naming
//   `cursor`) reads the first page;
// - while inference is stopped, F26's "Indexation suspendue": why (the month's budget, read with
//   getStudioAiBudget, or `ai_embeddings` off, read with listFeatureSwitches; both when both), the jobs
//   kept, and what stays available (T69); the jobs' list under it.
// Each field is picked (src/indexing.ts; T9). The jobs are the administration's (the contract's
// roles): another role gets the refused state; a session the API no longer takes (401) is signed out
// at /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { monthWords, pickSpending } from "../../../../src/ai.ts";
import {
  call,
  type AiSpendingBody,
  type FeatureSwitchListBody,
  type IndexingJobPageBody,
} from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  ageWords,
  cursorOf,
  detailWords,
  embeddingsSwitch,
  filterWords,
  indexingHref,
  indexingPath,
  jobHref,
  pickJobPage,
  stateFilterOf,
  STATES,
  stateWords,
  suspensionOf,
  TARGET_P95_MS,
  versionWords,
  type JobState,
  type PickedJobPage,
  type Suspension,
} from "../../../../src/indexing.ts";
import { allows, type StudioRole } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { latencyWords } from "../../../../src/usage.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { CatalogSections } from "../sections.tsx";

export const metadata: Metadata = { title: t("indexing.title") };

/** The states whose jobs the API counts exactly, shown on their chips. */
const COUNTED: Partial<Record<JobState, (page: PickedJobPage) => number>> = {
  suspended: (page) => page.suspended,
  failed: (page) => page.failed,
};

export default async function IndexingPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const state = stateFilterOf(params["etat"]);
  const cursor = cursorOf(params["curseur"]);
  const mock = await mockCookie();
  const token = session.access_token;
  const [result, budget, switches, roles, badge] = await Promise.all([
    call<IndexingJobPageBody>("listStudioIndexingJobs", {
      method: "get",
      path: indexingPath(state, cursor),
      token,
      mock,
    }),
    call<AiSpendingBody>("getStudioAiBudget", { method: "get", path: "/v1/studio/ai/budget", token, mock }),
    call<FeatureSwitchListBody>("listFeatureSwitches", {
      method: "get",
      path: "/v1/studio/feature-switches",
      token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("catalog.section"), badge };

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, in the same state.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(indexingHref(state));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead {...head} title={t("refused.title")} />
          <Refused operation="listStudioIndexingJobs" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickJobPage(result.data, state) : null;
  if (page === null) {
    return (
      <>
        <PageHead {...head} title={t("indexing.title")} />
        <CatalogSections current="indexing" />
        <StatusPanel tone="critical" title={t("indexing.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={indexingHref(state, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
          {/* A state the API keeps refusing doesn't trap the page: every job is one link away. */}
          {state === null ? null : (
            <Link className="link-button" href={indexingHref(null)} prefetch={false}>
              {t("indexing.clear")}
            </Link>
          )}
        </StatusPanel>
      </>
    );
  }

  // Why indexing is stopped, from what Studio could read: a budget or a switch it couldn't read says
  // nothing, and the jobs' own count still shows them suspended.
  const suspension = suspensionOf(
    page,
    budget.ok ? pickSpending(budget.data) : null,
    switches.ok ? embeddingsSwitch(switches.data) : null,
  );
  const now = page.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  return (
    <>
      <PageHead {...head} title={t(suspension === null ? "indexing.title" : "indexing.suspendedTitle")}>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <CatalogSections current="indexing" />
      {suspension === null ? null : <Suspended suspension={suspension} page={page} when={when} roles={roles} />}
      <StateFilters state={state} page={page} />
      {suspension === null ? <Health page={page} when={when} /> : null}
      {page.items.length === 0 ? (
        <Empty state={state} later={cursor !== null} />
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <table className="datatable" role="table">
          <caption className="visually-hidden">{t("indexing.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("indexing.colJob")}
              </th>
              <th scope="col" role="columnheader">
                {t("indexing.colState")}
              </th>
              <th scope="col" role="columnheader">
                {t("indexing.colDetail")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((job) => (
              <tr key={job.id} role="row">
                <th scope="row" role="rowheader">
                  <span className="strong">{job.entry.title}</span>
                  <span className="cell-line secondary">{versionWords(job.catalogVersion)}</span>
                </th>
                {/* No column word on a phone: the badge says the state (F24). */}
                <td role="cell">
                  <span className="badges">
                    <span className="badge">{stateWords(job.state)}</span>
                  </span>
                </td>
                <td role="cell">
                  <span className="cell-stack">
                    <span className="secondary">{detailWords(job, now)}</span>
                    <Link className="secondary-button" href={jobHref(job.id)} prefetch={false}>
                      {t("indexing.open")}
                      <span className="visually-hidden">
                        {t("indexing.openFor", { title: job.entry.title, version: versionWords(job.catalogVersion) })}
                      </span>
                    </Link>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("indexing.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={indexingHref(state, page.next)} prefetch={false}>
              {t("indexing.next")}
              <Icon name="chevron" />
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={indexingHref(state)} prefetch={false}>
              {t("indexing.first")}
            </Link>
          )}
        </nav>
      )}
      <p className="secondary">{t("indexing.staleNote")}</p>
      <p className="secondary">{t("indexing.keywordNote")}</p>
    </>
  );
}

/** F23's chips: every job, or the jobs in one state; the counts the API gives exactly beside theirs. */
function StateFilters({ state, page }: { readonly state: JobState | null; readonly page: PickedJobPage }) {
  return (
    <nav aria-label={t("indexing.filters")}>
      <ul className="chips">
        {[null, ...STATES].map((choice) => {
          const on = choice === state;
          const count = choice === null ? undefined : COUNTED[choice]?.(page);
          const label = filterWords(choice);
          return (
            <li key={choice ?? "all"}>
              <Link
                className="chip"
                href={indexingHref(choice)}
                prefetch={false}
                aria-current={on ? "page" : undefined}
              >
                {on ? <Icon name="check" /> : null}
                {count === undefined ? label : t("indexing.filterCount", { label, count: String(count) })}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** F23's cards: the queue's oldest job and its age, and the latency of the jobs done. */
function Health({ page, when }: { readonly page: PickedJobPage; readonly when: (at: string) => string }) {
  const latency = page.latencyP95Ms;
  return (
    <ul className="tiles">
      <li className="card stack">
        <h2 id="queue" className="card-lead">
          {t("indexing.queueTitle")}
        </h2>
        {page.pending === 0 ? (
          <>
            <p className="strong">{t("indexing.queueNone")}</p>
            <p className="secondary">{t("indexing.queueNoneLine")}</p>
          </>
        ) : page.oldestPendingAt === null ? (
          <>
            <p className="strong">{t("indexing.queueCount", { count: String(page.pending) })}</p>
            <p className="secondary">{t("indexing.queueRunning")}</p>
          </>
        ) : (
          <>
            <p className="strong">{ageWords(page.oldestPendingAt, page.serverTime)}</p>
            <p className="secondary">{t("indexing.queueSince", { when: when(page.oldestPendingAt) })}</p>
            <p className="secondary">{t("indexing.queueCount", { count: String(page.pending) })}</p>
          </>
        )}
      </li>
      <li className="card stack">
        <h2 id="latency" className="card-lead">
          {t("indexing.latencyTitle")}
        </h2>
        {latency === null ? (
          <p className="strong">{t("indexing.latencyNone")}</p>
        ) : (
          <>
            <p className="strong">{t("indexing.latencyValue", { latency: latencyWords(latency) })}</p>
            {latency > TARGET_P95_MS ? (
              <p className="badges">
                <span className="badge">{t("indexing.latencyOver")}</span>
              </p>
            ) : null}
            <p className="secondary">{t("indexing.latencyWindow")}</p>
          </>
        )}
        <p className="secondary">{t("indexing.latencyTarget", { latency: latencyWords(TARGET_P95_MS) })}</p>
      </li>
    </ul>
  );
}

/** F26: why indexing is stopped, the jobs kept, and what stays available (T69). */
function Suspended({
  suspension,
  page,
  when,
  roles,
}: {
  readonly suspension: Suspension;
  readonly page: PickedJobPage;
  readonly when: (at: string) => string;
  readonly roles: readonly StudioRole[] | null;
}) {
  const { budget, switchOff } = suspension;
  return (
    <div className="recordgrid">
      <div className="stack">
        {budget === null ? null : (
          <CircleCard id="stop-budget" icon="lock" tone="neutral" title={t("indexing.suspended.budgetTitle")}>
            <p>{t("indexing.suspended.budget", { month: monthWords(budget.month) })}</p>
            <p className="secondary">{t("indexing.suspended.budgetResumes", { when: when(budget.resumesAt) })}</p>
          </CircleCard>
        )}
        {switchOff === null ? null : (
          <CircleCard id="stop-switch" icon="lock" tone="neutral" title={t("indexing.suspended.switchTitle")}>
            <p>{t("indexing.suspended.switch")}</p>
            <p className="secondary">
              {switchOff.since === null
                ? t("indexing.suspended.switchNever")
                : t("indexing.suspended.switchSince", { when: when(switchOff.since) })}
            </p>
            {roles === null || allows(roles, "listFeatureSwitches") ? (
              <Link className="link-button" href="/parametres/interrupteurs" prefetch={false}>
                {t("indexing.suspended.switchLink")}
                <Icon name="chevron" />
              </Link>
            ) : null}
          </CircleCard>
        )}
        {budget === null && switchOff === null ? (
          <CircleCard id="stop-unknown" icon="lock" tone="neutral" title={t("indexing.suspended.unknownTitle")}>
            <p>{t("indexing.suspended.unknown")}</p>
          </CircleCard>
        ) : null}
        <section className="card" aria-labelledby="kept">
          <h2 id="kept" className="visually-hidden">
            {t("indexing.suspended.countsTitle")}
          </h2>
          <dl className="rows">
            <div className="row">
              <dt>{t("indexing.suspended.kept")}</dt>
              <dd>{String(suspension.kept)}</dd>
            </div>
            <div className="row">
              <dt>{t("indexing.suspended.pending")}</dt>
              <dd>{String(page.pending)}</dd>
            </div>
            <div className="row">
              <dt>{t("indexing.suspended.failed")}</dt>
              <dd>{String(page.failed)}</dd>
            </div>
          </dl>
        </section>
      </div>
      <div className="stack">
        <section className="card" aria-labelledby="available">
          <h2 id="available">{t("indexing.suspended.availableTitle")}</h2>
          <p>{t("indexing.suspended.available")}</p>
        </section>
        {/* Once the month resumes, a switch still off keeps the jobs waiting: F26's note, said by the
            switch's own card when it is off. */}
        {switchOff === null ? (
          <section className="panel status neutral with-icon">
            <Icon name="info" />
            <p>{t("indexing.suspended.switchNote")}</p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Empty({ state, later }: { readonly state: JobState | null; readonly later: boolean }) {
  // A later page with nothing left: the jobs were all on the pages before.
  if (later) return <CircleCard id="empty" icon="check" tone="neutral" title={t("indexing.emptyLaterTitle")} />;
  if (state !== null) {
    return (
      <CircleCard id="empty" icon="filter" tone="neutral" title={t("indexing.filteredTitle")}>
        <p>{t("indexing.filtered")}</p>
        <Link className="link-button" href={indexingHref(null)} prefetch={false}>
          {t("indexing.clear")}
          <Icon name="chevron" />
        </Link>
      </CircleCard>
    );
  }
  return (
    <CircleCard id="empty" icon="catalog" tone="neutral" title={t("indexing.emptyTitle")}>
      <p>{t("indexing.empty")}</p>
    </CircleCard>
  );
}
