// S02 / Indexation (handoff 4's F23, F24 and F26; ai §17, §17.1; cat §3.1, §11.2, §13.2; ADR-048; T1,
// T9, T69): the catalog's indexing jobs, rebuilt from its frames in slice 6.2c where the contract
// allows (F23's figures and rows, F24's cards below 960 points):
// - the jobs by state, as chips that filter the list (`?etat=`, the page's address, so Back keeps it),
//   the counts the API gives beside their states (running and stale only when it gives them);
// - the queue's oldest job and its age, counted on the API's clock (T1), the latency of the jobs
//   done (P95 over 7 days) beside ai §17.1's 60 s target, and F23's third card, the reindex's
//   progress (getStudioReindex, read apart; left out when it can't be read, or when there's none to
//   show);
// - each job with its entry, its catalog version, its state and its line, "Ouvrir" to its page (./[id]);
//   pages follow the API's cursor (`?curseur=`), and one the API refuses (INVALID_REQUEST naming
//   `cursor`) reads the first page;
// - while inference is stopped, F26's "Indexation suspendue": why (the month's budget, read with
//   getStudioAiBudget, or `ai_embeddings` off, read with listFeatureSwitches; both when both), the jobs
//   kept, those running and the reindex's progress kept, and what stays available (T69); the jobs'
//   list under it.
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
  type ReindexBody,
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
  modelWords,
  pickReindex,
  progressLabel,
  progressOf,
  progressWords,
  stateFilterOf,
  STATES,
  stateWords,
  suspensionOf,
  TARGET_P95_MS,
  versionWords,
  type JobState,
  type PickedJobPage,
  type PickedReindex,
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

export const metadata: Metadata = { title: t("indexing.title") };

/** The states whose jobs the API counts exactly, shown on their chips: running and stale only when
 * it gives their counts (null otherwise, never read as 0). */
const COUNTED: Partial<Record<JobState, (page: PickedJobPage) => number | null>> = {
  pending: (page) => page.pending,
  running: (page) => page.running,
  suspended: (page) => page.suspended,
  failed: (page) => page.failed,
  stale: (page) => page.stale,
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
  const [result, budget, switches, reindexed, roles, badge] = await Promise.all([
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
    call<ReindexBody>("getStudioReindex", { method: "get", path: "/v1/studio/ai/reindex", token, mock }),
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
  // The reindex's progress, read apart: one Studio can't read is left out, never guessed.
  const reindex = reindexed.ok ? pickReindex(reindexed.data) : null;
  const now = page.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  return (
    <>
      <PageHead {...head} title={t(suspension === null ? "indexing.title" : "indexing.suspendedTitle")}>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      {suspension === null ? null : (
        <Suspended suspension={suspension} page={page} reindex={reindex} when={when} roles={roles} />
      )}
      <StateFilters state={state} page={page} />
      {suspension === null ? <Health page={page} reindex={reindex} when={when} /> : null}
      {page.items.length === 0 ? (
        <Empty state={state} later={cursor !== null} />
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css): F24's cards, each job's button the whole width; from 960, F23's
        // "Ouvrir" fills the detail's column.
        <table className="datatable cards fill-change indexing" role="table">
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
                <td role="cell" className="change">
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
          const count = choice === null ? null : (COUNTED[choice]?.(page) ?? null);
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
                {count === null ? label : t("indexing.filterCount", { label, count: String(count) })}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** F23's cards: the queue's oldest job and its age, the latency of the jobs done, and the reindex's
 * progress when there's one to show. */
function Health({
  page,
  reindex,
  when,
}: {
  readonly page: PickedJobPage;
  readonly reindex: PickedReindex | null;
  readonly when: (at: string) => string;
}) {
  const latency = page.latencyP95Ms;
  return (
    // F23's figures: each card's lines from its top, closer than a card's sections.
    <ul className="tiles health">
      <li className="card stack">
        <h2 id="queue" className="card-lead">
          {t("indexing.queueTitle")}
        </h2>
        {page.pending === 0 ? (
          <>
            <p className="strong">{t("indexing.queueNone")}</p>
            {/* Every version indexed or ended only when the API says none runs either. */}
            {page.running === 0 ? <p className="secondary">{t("indexing.queueNoneLine")}</p> : null}
            {page.running !== null && page.running > 0 ? (
              <p className="secondary">{t("indexing.queueRunningCount", { count: String(page.running) })}</p>
            ) : null}
          </>
        ) : page.oldestPendingAt === null ? (
          <p className="strong">{t("indexing.queueCount", { count: String(page.pending) })}</p>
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
      {reindex === null ? null : <Progress reindex={reindex} when={when} />}
    </ul>
  );
}

/** F23's third card: a reindex under way (running, or suspended with its progress kept), versions
 * indexed for the new model of those to index, since when, and that search keeps the old model until
 * the end. Nothing for no reindex under way (progressOf). */
function Progress({ reindex, when }: { readonly reindex: PickedReindex; readonly when: (at: string) => string }) {
  const kind = progressOf(reindex);
  if (kind === null) return null;
  return (
    <li className="card stack">
      <h2 id="reindex" className="card-lead">
        {t(`indexing.reindex.title.${kind}`)}
      </h2>
      <progress
        className="progress"
        max={reindex.total}
        value={reindex.done}
        aria-labelledby="reindex"
        aria-valuetext={progressLabel(reindex)}
      />
      <p className="strong figure">{progressWords(reindex)}</p>
      {reindex.model === null ? null : (
        <p className="secondary">{t("indexing.reindex.model", { model: modelWords(reindex.model) })}</p>
      )}
      {reindex.startedAt === null ? null : (
        <p className="secondary">{t("indexing.reindex.since", { when: when(reindex.startedAt) })}</p>
      )}
      <p className="secondary">{t("indexing.reindex.oldModel")}</p>
    </li>
  );
}

/** F26: why indexing is stopped, the jobs kept, and what stays available (T69). */
function Suspended({
  suspension,
  page,
  reindex,
  when,
  roles,
}: {
  readonly suspension: Suspension;
  readonly page: PickedJobPage;
  readonly reindex: PickedReindex | null;
  readonly when: (at: string) => string;
  readonly roles: readonly StudioRole[] | null;
}) {
  const { budget, switchOff } = suspension;
  // A reindex under way, or suspended with the jobs, keeps its progress (F26).
  const progress = progressOf(reindex);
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
            {page.pending === 0 ? null : (
              // Jobs queued before the stop and not yet suspended: F26 draws none; said, so the card
              // and the chips agree.
              <div className="row">
                <dt>{t("indexing.suspended.waiting")}</dt>
                <dd>{String(page.pending)}</dd>
              </div>
            )}
            {page.running === null ? null : (
              <div className="row">
                <dt>{t("indexing.suspended.running")}</dt>
                <dd>{String(page.running)}</dd>
              </div>
            )}
            {reindex === null || progress === null ? null : (
              <div className="row">
                <dt>{t("indexing.suspended.reindex")}</dt>
                <dd className="figure">
                  {progress === "suspended"
                    ? t("indexing.suspended.reindexKept", { count: progressWords(reindex) })
                    : progressWords(reindex)}
                </dd>
              </div>
            )}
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
          <section className="panel status neutral with-icon centred">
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
