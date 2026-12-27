// S02 / Indexation, one job (studio §6.4, §7.2; ai §17; cat §3.2, §11.2; ADR-048; T7, T9, T13, T57;
// docs/plans/studio-redesign.md, slice 5b): the product it indexes and the version, what its state means
// for that product (its name and words find it whatever the job says), a failure named from the
// contract's closed list in Studio's words (never the provider's text), and what the operator needs to
// follow it: when it was queued and ended, the calls made, its embedding model and its reference. A
// failed job is retried with a reason (./flow.tsx, ./steps.ts; T54). The way back keeps the list's
// place, as the address carries it. An id Studio wouldn't send, or a job the API doesn't show, is missing
// either way (T7); another role gets the refused state; a session the API no longer takes (401) is signed
// out at /deconnexion. Each field is
// picked (src/indexing.ts pickJob; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type IndexingJobBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  cursorOf,
  failureWords,
  jobHref,
  jobIdOf,
  jobPath,
  modelWords,
  pickJob,
  stateFilterOf,
  stateWords,
  type PickedJob,
} from "../../../../../../src/indexing.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Facts } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { JobActions } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("indexing.job.pageTitle") };

export default async function IndexingJobPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const id = jobIdOf((await params).id);
  // An address no job can have reads as a job the API doesn't find (T7).
  if (id === null) return <JobNotFound />;
  const query = await searchParams;
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<IndexingJobBody>("getStudioIndexingJob", {
      method: "get",
      path: jobPath(id),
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
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioIndexingJob" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
    if (result.error.code === "NOT_FOUND") return <JobNotFound />;
  }
  const job = result.ok ? pickJob(result.data) : null;
  // A job read for another id isn't this one: the page says it can't show it.
  if (job === null || job.id !== id) {
    return (
      <>
        <PageHead title={t("indexing.job.pageTitle")} />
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
          <Link
            className="link-button"
            href={jobHref(id, stateFilterOf(query["etat"]), cursorOf(query["curseur"]))}
            prefetch={false}
          >
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? job.finishedAt ?? job.queuedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const failed = job.state === "failed";
  return (
    <>
      <PageHead title={job.entry.title}>
        <p className="head-line">
          <span className="badge">{stateWords(job.state)}</span>
          <span>{t("indexing.job.line", { number: String(job.catalogVersion) })}</span>
        </p>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      <div className="record">
        <section className="record-main" aria-labelledby="what-title">
          <h2 id="what-title">{t("indexing.job.what")}</h2>
          {meaning(job).map((line) => (
            <p key={line}>{line}</p>
          ))}
          <Facts
            facts={[
              { label: t("indexing.job.queued"), value: when(job.queuedAt) },
              job.finishedAt === null
                ? null
                : { label: t(failed ? "indexing.job.failed" : "indexing.job.finished"), value: when(job.finishedAt) },
              { label: t("indexing.job.attempts"), value: String(job.attempts) },
              {
                label: t("indexing.job.model"),
                value: <span className="reference">{modelWords(job.model)}</span>,
              },
              { label: t("indexing.job.reference"), value: <span className="reference">{job.id}</span> },
            ]}
          />
        </section>
        <JobActions
          key={job.id}
          job={{ id: job.id, version: job.version, failed }}
          product={`/catalogue/produits/${encodeURIComponent(job.entry.id)}`}
          canRetry={roles === null || allows(roles, "retryStudioIndexingJob")}
          initial={unsent(job.id)}
        />
      </div>
    </>
  );
}

/** What the job's state means for the product: why it failed, in Studio's words (T13, T57), and, until
 * its version can be found by its meaning, that its name and words find it already. */
function meaning(job: PickedJob): readonly string[] {
  switch (job.state) {
    case "failed":
      // pickJob refuses a failed job without its reason.
      return [...(job.failure === null ? [] : [failureWords(job.failure)]), t("indexing.job.words")];
    case "pending":
    case "running":
    case "suspended":
      return [t(`indexing.job.${job.state}`), t("indexing.job.words")];
    case "stale":
    case "done":
      return [t(`indexing.job.${job.state}`)];
  }
}

/** A job the API doesn't find, or an address no job can have: one page for both (T7). */
function JobNotFound() {
  return (
    <>
      <PageHead title={t("indexing.job.notFoundTitle")} />
      <p>{t("indexing.job.notFound")}</p>
      <Link className="secondary-button" href="/reglages/ia/indexation" prefetch={false}>
        {t("indexing.job.back")}
      </Link>
    </>
  );
}
