// S02 / Indexation / Job (handoff 4's F25; ai §17; cat §3.2, §11.2; ADR-048; T7, T9, T13, T57): one
// indexing job, built while handoff 4's part 2 waits for its check, following F25: what its state means
// for the entry (exact and keyword search find it whatever the job says), a failure named from the
// contract's closed list in Studio's words (never the provider's text), the entry, the catalog version,
// the calls made, when it was queued and when it ended, and its embedding model: the job's own, as the
// API gives it (the model a done job's vector was made with), else, for a job still to index, the one
// now configured (getStudioAiModels); the row left out when neither can be read. A failed job offers
// "Relancer" with a reason to an administrator (./flow.tsx, ./steps.ts; T54). An id Studio wouldn't
// send, or a job the API doesn't show, is missing either way (T7); another role gets the refused state;
// a session the API no longer takes (401) is signed out at /deconnexion. Each field is picked
// (src/indexing.ts pickJob; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { pickModels } from "../../../../../src/ai.ts";
import { call, type AiModelsBody, type IndexingJobBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  failureWords,
  jobHref,
  jobIdOf,
  jobPath,
  modelWords,
  pickJob,
  stateWords,
  versionWords,
  type PickedJob,
} from "../../../../../src/indexing.ts";
import { allows } from "../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CatalogSections } from "../../sections.tsx";
import { RetryFlow } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("indexing.job.pageTitle") };

const LIST = "/catalogue/indexation";

export default async function IndexingJobPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const id = jobIdOf((await params).id);
  const environment = await environmentBadge();
  const head = { section: t("catalog.section"), badge: environment };
  // An address no job can have reads as a job the API doesn't find (T7).
  if (id === null) return <JobNotFound head={head} />;
  const mock = await mockCookie();
  const [result, models, roles] = await Promise.all([
    call<IndexingJobBody>("getStudioIndexingJob", {
      method: "get",
      path: jobPath(id),
      token: session.access_token,
      mock,
    }),
    call<AiModelsBody>("getStudioAiModels", {
      method: "get",
      path: "/v1/studio/ai/models",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead {...head} title={t("refused.title")} />
          <Refused operation="getStudioIndexingJob" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
    if (result.error.code === "NOT_FOUND") return <JobNotFound head={head} />;
  }
  const job = result.ok ? pickJob(result.data) : null;
  // A job read for another id isn't this one: the page says it can't show it.
  if (job === null || job.id !== id) {
    return (
      <>
        <PageHead {...head} title={t("indexing.job.pageTitle")} />
        <CatalogSections current="indexing" />
        <StatusPanel tone="critical" title={t("indexing.job.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={jobHref(id)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? job.finishedAt ?? job.queuedAt;
  const when = (at: string) => formatDateTime(at, { now });
  // The job's model as the API gives it; without it, the embedding model configured now, only for a
  // job still to index (a done or stale job's row would read as the model that indexed it). The test
  // adapter by its words, when the model named is the one it answers for.
  const embedding = (models.ok ? pickModels(models.data) : null)?.models.find((row) => row.role === "embedding");
  const named = job.model ?? (job.state === "done" || job.state === "stale" ? null : (embedding?.model ?? null));
  const model =
    named === null
      ? null
      : embedding !== undefined && embedding.provider === "fake" && embedding.model === named
        ? t("indexing.job.modelTest")
        : modelWords(named);
  // "Modèle configuré" only for the one configured now; the job's own is its model, the one a done
  // job's vector was made with.
  const modelLabel =
    job.model === null
      ? "indexing.job.model"
      : job.state === "done"
        ? "indexing.job.modelDone"
        : "indexing.job.modelOfJob";
  const failed = job.state === "failed";
  // The retry's step stays on the page once the job is back in the queue, to say how it ended.
  const retrier = roles === null || allows(roles, "retryStudioIndexingJob");
  return (
    <>
      <PageHead {...head} title={t(failed ? "indexing.job.failedTitle" : "indexing.job.title")}>
        <p className="secondary">
          {t("indexing.job.line", { title: job.entry.title, version: versionWords(job.catalogVersion) })}
        </p>
        <p className="badges">
          <span className="badge">{stateWords(job.state)}</span>
        </p>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      <CatalogSections current="indexing" />
      <div className="recordgrid">
        <div className="stack">
          <StateCard job={job} when={when} />
          <section className="card" aria-labelledby="job-details">
            <h2 id="job-details" className="visually-hidden">
              {t("indexing.job.detailsTitle")}
            </h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("indexing.job.entry")}</dt>
                <dd>
                  <Link href={`/catalogue/produits/${encodeURIComponent(job.entry.id)}`} prefetch={false}>
                    {job.entry.title}
                  </Link>
                </dd>
              </div>
              <div className="row">
                <dt>{t("indexing.job.catalogVersion")}</dt>
                <dd>{String(job.catalogVersion)}</dd>
              </div>
              <div className="row">
                <dt>{t("indexing.job.state")}</dt>
                <dd>{stateWords(job.state)}</dd>
              </div>
              <div className="row">
                <dt>{t("indexing.job.attempts")}</dt>
                <dd>{String(job.attempts)}</dd>
              </div>
              <div className="row">
                <dt>{t("indexing.job.queued")}</dt>
                <dd>{when(job.queuedAt)}</dd>
              </div>
              {job.finishedAt === null ? null : (
                <div className="row">
                  <dt>{t("indexing.job.finished")}</dt>
                  <dd>{when(job.finishedAt)}</dd>
                </div>
              )}
              {model === null ? null : (
                <div className="row">
                  <dt>{t(modelLabel)}</dt>
                  <dd className="code">{model}</dd>
                </div>
              )}
              {failed ? (
                <div className="row">
                  <dt>{t("indexing.job.effect")}</dt>
                  <dd>{t("indexing.job.effectValue")}</dd>
                </div>
              ) : null}
              <div className="row">
                <dt>{t("indexing.job.reference")}</dt>
                <dd className="code">{job.id}</dd>
              </div>
            </dl>
          </section>
        </div>
        {retrier ? (
          <RetryFlow
            key={job.id}
            job={{ id: job.id, version: job.version, failed }}
            roles={roles}
            initial={unsent(job.id)}
          />
        ) : null}
      </div>
      <p>
        <Link className="link-button" href={LIST} prefetch={false}>
          {t("indexing.job.back")}
        </Link>
      </p>
    </>
  );
}

const STATE_CARDS: Readonly<Record<Exclude<PickedJob["state"], "failed">, { title: StringKey; body: StringKey }>> = {
  pending: { title: "indexing.job.pendingTitle", body: "indexing.job.pending" },
  running: { title: "indexing.job.runningTitle", body: "indexing.job.running" },
  suspended: { title: "indexing.job.suspendedTitle", body: "indexing.job.suspended" },
  stale: { title: "indexing.job.staleTitle", body: "indexing.job.stale" },
  done: { title: "indexing.job.doneTitle", body: "indexing.job.done" },
};

/** What the job's state means for the entry: F25's alert for a failure, its reason in Studio's words
 * (T13, T57), and when it was recorded; for every other state, built from components. */
function StateCard({ job, when }: { readonly job: PickedJob; readonly when: (at: string) => string }) {
  if (job.state === "failed") {
    // pickJob refuses a failed job without its reason; were one to come, the state's own words.
    const title = job.failure === null ? t("indexing.job.failedTitle") : failureWords(job.failure);
    return (
      <CircleCard id="job-state" icon="clock" tone="warn" title={title}>
        <p>{t("indexing.job.failedKept")}</p>
        {job.finishedAt === null ? null : (
          <p className="secondary">{t("indexing.job.failedAt", { when: when(job.finishedAt) })}</p>
        )}
      </CircleCard>
    );
  }
  const card = STATE_CARDS[job.state];
  const icon =
    job.state === "done" ? "check" : job.state === "suspended" ? "lock" : job.state === "stale" ? "info" : "clock";
  return (
    <CircleCard id="job-state" icon={icon} tone={job.state === "done" ? "confirmed" : "neutral"} title={t(card.title)}>
      <p>{t(card.body)}</p>
    </CircleCard>
  );
}

/** A job the API doesn't find, or an address no job can have: one page for both (T7). */
function JobNotFound({ head }: { readonly head: { readonly section: string; readonly badge: string | null } }) {
  return (
    <>
      <PageHead {...head} title={t("indexing.job.notFoundTitle")} />
      <CatalogSections current="indexing" />
      <CircleCard id="not-found" icon="info" tone="neutral" title={t("indexing.job.notFoundTitle")}>
        <p>{t("indexing.job.notFound")}</p>
        <Link className="link-button" href={LIST} prefetch={false}>
          {t("indexing.job.back")}
          <Icon name="chevron" />
        </Link>
      </CircleCard>
    </>
  );
}
