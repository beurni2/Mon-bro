// S02 / Indexation (studio §6.4, §14.3; ai §17, §17.1; cat §3.1, §11.2, §13.2; ADR-048; T1, T9, T69;
// docs/plans/studio-redesign.md, slice 5b): the jobs that make each published version findable by its
// meaning. First why it's stopped, when it is (the month's budget, read with getStudioAiBudget, or
// `ai_embeddings` off, read with listFeatureSwitches; both when both), and that the jobs are kept; then
// where it stands, as the API counts it: what waits and for how long on the API's clock (T1), what runs,
// what failed, how long a job takes beside ai §17.1's 60 s target, and a new model's progress while
// there's one (getStudioReindex, read apart, left out when it can't be read); then the jobs, filtered by
// state in the page's address, each with its product, its version, its state and when it was queued.
// Pages follow the API's cursor (`?curseur=`): one it refuses (INVALID_REQUEST naming `cursor`), or one
// with nothing left, reads the first page.
// Each field is picked (src/indexing.ts; T9). The jobs are the administration's (the contract's roles):
// another role gets the refused state; a session the API no longer takes (401) is signed out at
// /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { monthWords, pickSpending } from "../../../../../src/ai.ts";
import {
  call,
  type AiSpendingBody,
  type FeatureSwitchListBody,
  type IndexingJobPageBody,
  type ReindexBody,
} from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  ageWords,
  cursorOf,
  embeddingsSwitch,
  indexingHref,
  indexingPath,
  jobHref,
  pickJobPage,
  pickReindex,
  progressOf,
  progressWords,
  stateFilterOf,
  stateParam,
  STATES,
  stateWords,
  suspensionOf,
  TARGET_P95_MS,
  versionWords,
  type JobState,
  type PickedJobPage,
  type PickedReindex,
  type Suspension,
} from "../../../../../src/indexing.ts";
import { allows, type StudioRole } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { latencyWords } from "../../../../../src/usage.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Empty } from "../../../empty.tsx";
import { Facts, Lines } from "../../../facts.tsx";
import { Filters } from "../../../filters.tsx";
import { PageHead } from "../../../head.tsx";
import { PagesOfList } from "../../../pages-of-list.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("indexing.title") };

const LIST = "/reglages/ia/indexation";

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
  const [result, budget, switches, reindexed, roles] = await Promise.all([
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
  ]);

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, in the same state.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(indexingHref(state));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioIndexingJobs" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickJobPage(result.data, state) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={t("indexing.title")} />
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
            <Link className="link-button" href={LIST} prefetch={false}>
              {t("filters.clear")}
            </Link>
          )}
        </StatusPanel>
      </>
    );
  }

  const { items, next } = page;
  if (cursor !== null && items.length === 0) redirect(indexingHref(state));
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
  // No job at all yet: nothing to count or to filter.
  const none = items.length === 0 && state === null;
  return (
    <>
      <PageHead title={t("indexing.title")}>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <p>{t("indexing.about")}</p>
      {suspension === null ? null : <Stopped suspension={suspension} when={when} roles={roles} />}
      {none ? null : <Now page={page} reindex={reindex} when={when} />}
      {none ? null : (
        <Filters
          list={LIST}
          none={items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("indexing.filter"),
              value: state === null ? "" : stateParam(state),
              choices: [
                { value: "", label: t("indexing.filterAll") },
                ...STATES.map((choice) => ({ value: stateParam(choice), label: stateWords(choice) })),
              ],
            },
          ]}
        />
      )}
      {items.length > 0 ? (
        <Jobs page={page} state={state} cursor={cursor} when={when} />
      ) : none ? (
        <Empty title={t("indexing.emptyTitle")} words={t("indexing.empty")} />
      ) : (
        <Empty title={t("indexing.noneTitle")} words={t("indexing.none")} clear={LIST} />
      )}
      <PagesOfList
        next={next === null ? null : indexingHref(state, next)}
        first={cursor === null ? null : indexingHref(state)}
      />
    </>
  );
}

/** Why indexing is stopped, as far as Studio could read it, and that the jobs are kept (T69); or that it
 * resumes, once nothing stops it and the jobs still suspended go back in the queue. */
function Stopped({
  suspension: { budget, switchOff, resuming },
  when,
  roles,
}: {
  readonly suspension: Suspension;
  readonly when: (at: string) => string;
  readonly roles: readonly StudioRole[] | null;
}) {
  if (resuming) {
    return (
      <StatusPanel tone="neutral" title={t("indexing.stopped.resumingTitle")}>
        <p>{t("indexing.stopped.resuming")}</p>
      </StatusPanel>
    );
  }
  const name = t("switches.feature.ai_embeddings");
  return (
    <StatusPanel tone="neutral" title={t("indexing.stopped.title")}>
      {budget === null ? null : (
        <p>{t("indexing.stopped.budget", { month: monthWords(budget.month), when: when(budget.resumesAt) })}</p>
      )}
      {switchOff === null ? null : (
        <p>
          {switchOff.since === null
            ? t("indexing.stopped.switchNever", { name })
            : t("indexing.stopped.switch", { name, when: when(switchOff.since) })}
        </p>
      )}
      {budget === null && switchOff === null ? <p>{t("indexing.stopped.unknown")}</p> : null}
      <p>{t("indexing.stopped.kept")}</p>
      {switchOff !== null && (roles === null || allows(roles, "listFeatureSwitches")) ? (
        <Link className="link-button" href="/reglages/fonctions" prefetch={false}>
          {t("indexing.stopped.switchLink")}
        </Link>
      ) : null}
    </StatusPanel>
  );
}

/** Where indexing stands, as the API counts it. */
function Now({
  page,
  reindex,
  when,
}: {
  readonly page: PickedJobPage;
  readonly reindex: PickedReindex | null;
  readonly when: (at: string) => string;
}) {
  const { pending, running, suspended, failed, oldestPendingAt, latencyP95Ms: latency, serverTime } = page;
  const target = latencyWords(TARGET_P95_MS);
  return (
    <section className="stack" aria-labelledby="now-title">
      <h2 id="now-title">{t("indexing.now.title")}</h2>
      <Facts
        facts={[
          {
            label: t("indexing.now.pending"),
            value:
              pending === 0 || oldestPendingAt === null
                ? String(pending)
                : t("indexing.now.pendingOldest", {
                    count: String(pending),
                    age: ageWords(oldestPendingAt, serverTime),
                  }),
          },
          { label: t("indexing.now.running"), value: String(running) },
          suspended === 0 ? null : { label: t("indexing.now.suspended"), value: String(suspended) },
          {
            label: t("indexing.now.failed"),
            value:
              failed === 0 ? (
                "0"
              ) : (
                <>
                  <span className="block">{String(failed)}</span>
                  <Link href={indexingHref("failed")} prefetch={false}>
                    {t("indexing.now.failedLink")}
                  </Link>
                </>
              ),
          },
          {
            label: t("indexing.now.delay"),
            value: (
              <Lines
                lines={[
                  latency === null
                    ? t("indexing.now.delayNone")
                    : t("indexing.now.delayValue", { latency: latencyWords(latency) }),
                  latency !== null && latency > TARGET_P95_MS
                    ? t("indexing.now.delayOver", { latency: target })
                    : t("indexing.now.delayTarget", { latency: target }),
                ]}
              />
            ),
          },
          reindex === null || progressOf(reindex) === null
            ? null
            : {
                label: t("indexing.now.model"),
                value: <Lines lines={[progressWords(reindex, when), t("indexing.now.modelOld")]} />,
              },
        ]}
      />
    </section>
  );
}

function Jobs({
  page,
  state,
  cursor,
  when,
}: {
  readonly page: PickedJobPage;
  readonly state: JobState | null;
  readonly cursor: string | null;
  readonly when: (at: string) => string;
}) {
  return (
    <table className="datatable worklist" aria-label={t("indexing.list")}>
      <thead>
        <tr>
          <th scope="col">{t("indexing.colProduct")}</th>
          <th scope="col">{t("indexing.colState")}</th>
          <th scope="col">{t("indexing.colQueued")}</th>
          <th scope="col">
            <span className="visually-hidden">{t("indexing.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {page.items.map((job) => (
          <tr key={job.id}>
            <th scope="row">
              <span className="strong">{job.entry.title}</span>
              <span className="cell-line secondary">{versionWords(job.catalogVersion)}</span>
            </th>
            <td data-label={t("indexing.colState")}>
              <span className="badge">{stateWords(job.state)}</span>
            </td>
            <td data-label={t("indexing.colQueued")}>{when(job.queuedAt)}</td>
            <td className="open">
              <Link className="link-button" href={jobHref(job.id, state, cursor)} prefetch={false}>
                <span>
                  {t("indexing.open")}
                  <span className="visually-hidden">
                    {" "}
                    {t("indexing.openFor", { title: job.entry.title, number: String(job.catalogVersion) })}
                  </span>
                </span>
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
