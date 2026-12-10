// The worker's `upload.check` job (ADR-010; T14, T24, T55; docs/plans/stage-1-uploads.md section 1).
// What it does is decided by the upload's status as the database has it, so a retry after a crash
// at any step ends where an unbroken run would:
// - pending: the file is looked for at `pending/<id>`. Not there: due again soon, until the URL has
//   ended (and a while after, for the clocks), then done with the upload still pending (a replay of
//   createUpload makes it due again). There: the upload is `processing`, and the job goes on;
// - processing: the file is checked (./media/check.ts); the stripped copy is put at `checked/<id>`, then
//   the upload is `ready`; or it's `rejected` with the kind. Then, as for ready:
// - ready or rejected: the pending object is removed, so a refused file is never readable and the
//   original, with its metadata, never outlives the check; then the job is done.
// Every write to the database is a short transaction under the upload's row lock, guarded by its
// status, with the clock read after the lock (T1); every call to Storage is made with none open (T24).

import type postgres from "postgres";
import type { Deps } from "./deps.ts";
import { finishJob, waitJob, type ClaimedJob } from "./jobs.ts";
import { checkFile, type DeclaredType } from "./media/check.ts";
import { PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL } from "./storage/buckets.ts";
import { pgInstant } from "./time/instants.ts";
import { checkedPath, pendingPath } from "./uploads.ts";

/** How long after its URL's end the worker still looks for a file: more than the clocks between. */
export const ARRIVAL_GRACE_MS = 600_000;
/** The waits between looks: 2 seconds at first, a thirtieth of the upload's age later, a minute at most. */
export const FIRST_LOOK_MS = 2_000;
export const LAST_LOOK_MS = 60_000;

export function nextLookMs(ageMs: number): number {
  return Math.min(LAST_LOOK_MS, Math.max(FIRST_LOOK_MS, Math.round(ageMs / 30)));
}

/** What the job did, for its log line: a word, never an upload's facts. */
export type CheckOutcome = "waiting" | "never_arrived" | "ready" | "rejected" | "removed" | "gone" | "superseded";

interface UploadRow {
  status: "pending" | "processing" | "ready" | "rejected";
  content_type: DeclaredType;
  byte_size: number;
  created_us: string;
  expires_us: string;
}

type WorkerDeps = Pick<Deps, "sql" | "clock" | "storage">;

async function lockedUpload(tx: postgres.TransactionSql, uploadId: string): Promise<UploadRow | undefined> {
  const [row] = await tx<UploadRow[]>`
    SELECT status, content_type, byte_size,
           (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM url_expires_at) * 1000000)::int8::text AS expires_us
    FROM app.upload WHERE id = ${uploadId} FOR UPDATE
  `;
  return row;
}

/** Removes the pending object, then finishes the job. */
async function removePending(deps: WorkerDeps, job: ClaimedJob): Promise<CheckOutcome> {
  await deps.storage.remove(PRIVATE_BUCKET.id, [pendingPath(job.subjectId)]);
  return deps.sql.begin(async (tx) =>
    (await finishJob(tx, job, await deps.clock.sample(tx))) ? "removed" : "superseded",
  );
}

export async function checkUpload(deps: WorkerDeps, job: ClaimedJob): Promise<CheckOutcome> {
  const [upload] = await deps.sql<UploadRow[]>`
    SELECT status, content_type, byte_size, '0' AS created_us, '0' AS expires_us
    FROM app.upload WHERE id = ${job.subjectId}
  `;
  if (!upload) {
    return deps.sql.begin(async (tx) =>
      (await finishJob(tx, job, await deps.clock.sample(tx))) ? "gone" : "superseded",
    );
  }
  if (upload.status === "ready" || upload.status === "rejected") return removePending(deps, job);

  // Pending or processing: the file, read up to its declared size and one byte more.
  const read = await deps.storage.read(PRIVATE_BUCKET.id, pendingPath(job.subjectId), upload.byte_size + 1);
  if (read.kind === "absent") {
    if (upload.status === "processing") {
      // Removed only after a decision: a processing upload without its file is Storage's fault.
      throw new UploadCheckFault("pending_missing");
    }
    return deps.sql.begin(async (tx): Promise<CheckOutcome> => {
      const row = await lockedUpload(tx, job.subjectId);
      const now = await deps.clock.sample(tx);
      if (row?.status !== "pending") return (await waitJob(tx, job, now, 0)) ? "waiting" : "superseded";
      const ended = now.epochMicroseconds > BigInt(row.expires_us) + BigInt(ARRIVAL_GRACE_MS) * 1000n;
      if (ended) return (await finishJob(tx, job, now)) ? "never_arrived" : "superseded";
      const ageMs = Number((now.epochMicroseconds - BigInt(row.created_us)) / 1000n);
      return (await waitJob(tx, job, now, nextLookMs(ageMs))) ? "waiting" : "superseded";
    });
  }

  // The file is there: the upload is processing from now on, then decided.
  const moved = await deps.sql.begin(async (tx) => {
    const row = await lockedUpload(tx, job.subjectId);
    if (row?.status !== "pending" && row?.status !== "processing") return false;
    if (row.status === "pending") {
      const now = await deps.clock.sample(tx);
      await tx`UPDATE app.upload SET status = 'processing', updated_at = ${pgInstant(now.epochMicroseconds)}
               WHERE id = ${job.subjectId}`;
    }
    return true;
  });
  // Decided meanwhile, by another worker that took the job after this one's lease ran out.
  if (!moved) return removePending(deps, job);

  const checked =
    read.kind === "too_large"
      ? ({ ok: false, rejection: "size" } as const)
      : await checkFile(read.bytes, { contentType: upload.content_type, byteSize: upload.byte_size });
  if (checked.ok) {
    await deps.storage.put(PRIVATE_BUCKET.id, checkedPath(job.subjectId), checked.bytes, {
      contentType: upload.content_type,
      cacheControl: PRIVATE_CACHE_CONTROL,
      upsert: true,
    });
  }
  const decided = await deps.sql.begin(async (tx): Promise<CheckOutcome | undefined> => {
    const row = await lockedUpload(tx, job.subjectId);
    if (row?.status !== "processing") return undefined;
    const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    if (checked.ok) {
      await tx`
        UPDATE app.upload
        SET status = 'ready', ready_at = ${at}, ready_byte_size = ${checked.bytes.length},
            width = ${checked.width ?? null}, height = ${checked.height ?? null}, updated_at = ${at}
        WHERE id = ${job.subjectId}
      `;
      return "ready";
    }
    await tx`
      UPDATE app.upload SET status = 'rejected', rejection = ${checked.rejection}, updated_at = ${at}
      WHERE id = ${job.subjectId}
    `;
    return "rejected";
  });
  const removed = await removePending(deps, job);
  return decided ?? removed;
}

/** A failure of the job's own, named by a kind for its log line and `last_error`. */
export class UploadCheckFault extends Error {
  readonly kind: string;
  constructor(kind: string) {
    super(`upload.check: ${kind}`);
    this.name = "UploadCheckFault";
    this.kind = kind;
  }
}
