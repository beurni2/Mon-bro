// The worker's two jobs for a published storefront's photos (ADR-010, ADR-056; spec §18, §25; ux W03, B31;
// T1, T14, T24, T55; db/migrations/0031; docs/plans/stage-2-storefront.md section 5). A photo is shown
// while it's attached and its branch is published (./storefront-facts.ts `publishedOf`, the authorization
// module's `storefrontPublished`): only then may a public copy of it exist.
// - `branch_photo.derive`, queued when a photo is attached (./photos.ts), when Studio publishes its
//   merchant (./studio-verification.ts) and by the worker's hourly look (`ensureBranchPhotoCopies`):
//   under the copy's row lock, a photo not shown has nothing made (and any copy of it withdrawn), one with
//   a live copy is done; otherwise it takes the next number, then, with no transaction open, reads the
//   checked copy, makes the public one (./media/fitted.ts) and puts it at `branch/<key>/<n>.jpg` (the key
//   drawn for the photo's copies, so no public address names the photo's own id: T9);
//   then, under the lock again, records it live if the photo is still shown and nothing moved meanwhile,
//   or queues the withdrawal, whose removal covers the number just put.
// - `branch_photo.withdraw`, queued when a photo is taken off (./photos.ts) and by the hourly look for a
//   live copy no longer shown: under the lock, a photo shown again keeps its copy; otherwise the copy
//   stops being live and Storage removes every number the photo took. The photo's checked copy and its
//   record stay (F25; spec §19). ADR-056 approves this removal; any other deletion of a stored object
//   stays on `CLAUDE.md`'s ask-first list.
// A number is taken before its copy is put, so a removal knows every place a copy may be, and a URL never
// serves two pictures (ADR-046's versioned paths). Each step is safe to run again after a crash; Storage
// is called with no transaction open (T24); the clock is read after the locks (T1). The jobs lock the
// copy's row and then their own job's row; no command locks a copy, so T24's order gains nothing. The log
// line names the outcome alone (./worker-loop.ts).

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { finishJob, jobDue, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { newId } from "./ids.ts";
import { fitted } from "./media/fitted.ts";
import { branchPhotoPath, PRIVATE_BUCKET, PUBLIC_BUCKET, PUBLIC_CACHE_CONTROL } from "./storage/buckets.ts";
import { publishedOf } from "./storefront-facts.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";
import { checkedPath } from "./uploads.ts";

/** What the derive job did, for its log line. */
export type DeriveOutcome = "made" | "current" | "not_shown" | "withdrawn" | "gone" | "superseded";
/** What the withdraw job did, for its log line. */
export type WithdrawOutcome = "withdrawn" | "kept" | "none" | "superseded";

/** The copy's record, as the worker reads it under its lock. */
interface CopyRow {
  readonly key: string;
  readonly made: number;
  readonly live: number | null;
}

/** A photo's facts: whether it's shown, and its checked copy's checksum (null for one checked before 0017). */
interface PhotoFacts {
  readonly shown: boolean;
  readonly checksum: string | null;
}

/** The photo's facts, or null when there's no such photo. */
async function photoOf(tx: postgres.TransactionSql, photoId: string): Promise<PhotoFacts | null> {
  const [photo] = await tx<{ branch_id: string; attached: boolean; checksum: string | null }[]>`
    SELECT p.branch_id, p.detached_at IS NULL AS attached, u.checksum
    FROM app.branch_photo p JOIN app.upload u ON u.id = p.upload_id WHERE p.upload_id = ${photoId}
  `;
  if (!photo) return null;
  const shown = photo.attached && (await publishedOf(tx, [photo.branch_id])).has(photo.branch_id);
  return { shown, checksum: photo.checksum };
}

/** The copy's record locked, or undefined when the photo has none yet. */
async function lockCopy(tx: postgres.TransactionSql, photoId: string): Promise<CopyRow | undefined> {
  const [row] = await tx<CopyRow[]>`
    SELECT key, made, live FROM app.branch_photo_copy WHERE photo_id = ${photoId} FOR UPDATE
  `;
  return row;
}

/** Queues the photo's withdrawal (or makes the open one due now). */
function withdrawLater(tx: postgres.TransactionSql, photoId: string, now: ServerNow): Promise<void> {
  return jobDue(tx, "branch_photo.withdraw", photoId, newId("job"), now);
}

/** Finishes the job with `outcome`, in `tx`, or "superseded" when its claim no longer holds it. */
async function finishWith<T extends string>(
  tx: postgres.TransactionSql,
  job: ClaimedJob,
  now: ServerNow,
  outcome: T,
): Promise<T | "superseded"> {
  return (await finishJob(tx, job, now)) ? outcome : "superseded";
}

type Taken =
  | { readonly key: string; readonly number: number; readonly checksum: string | null }
  | { readonly outcome: DeriveOutcome };

export async function deriveBranchPhoto(deps: WorkerDeps, job: ClaimedJob): Promise<DeriveOutcome> {
  // 1. The next number, taken under the copy's lock, if the photo is shown and has no live copy.
  const taken = await deps.sql.begin(async (tx): Promise<Taken> => {
    const row = await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    const photo = await photoOf(tx, job.subjectId);
    if (photo === null) return { outcome: await finishWith(tx, job, now, "gone") };
    if (!photo.shown) {
      // Not shown: nothing is made, and anything made before is withdrawn.
      if (row === undefined || row.made === 0) return { outcome: await finishWith(tx, job, now, "not_shown") };
      await withdrawLater(tx, job.subjectId, now);
      return { outcome: await finishWith(tx, job, now, "withdrawn") };
    }
    if (row !== undefined && row.live !== null) return { outcome: await finishWith(tx, job, now, "current") };
    const number = (row?.made ?? 0) + 1;
    const key = row?.key ?? newId("bpc");
    const at = pgInstant(now.epochMicroseconds);
    if (row === undefined) {
      const inserted = await tx`
        INSERT INTO app.branch_photo_copy (photo_id, key, made, updated_at)
        VALUES (${job.subjectId}, ${key}, ${number}, ${at})
        ON CONFLICT (photo_id) DO NOTHING RETURNING 1
      `;
      // Another claim made the record meanwhile: this claim's lease ran out, so it records nothing.
      if (inserted.length === 0) return { outcome: "superseded" };
    } else {
      await tx`UPDATE app.branch_photo_copy SET made = ${number}, updated_at = ${at} WHERE photo_id = ${job.subjectId}`;
    }
    return { key, number, checksum: photo.checksum };
  });
  if ("outcome" in taken) return taken.outcome;

  // 2. The public copy made from the checked copy and put, with no transaction open (T24).
  const read = await deps.storage.read(PRIVATE_BUCKET.id, checkedPath(job.subjectId), PRIVATE_BUCKET.fileSizeLimit);
  // A photo is attached only once checked, and a checked copy is never removed: Storage lost it.
  if (read.kind !== "found") throw new BranchPhotoFault("checked_missing");
  // The bytes the check wrote, by the checksum it recorded (photos checked since 0017): nothing else goes public.
  if (taken.checksum !== null && createHash("sha256").update(read.bytes).digest("hex") !== taken.checksum) {
    throw new BranchPhotoFault("checked_changed");
  }
  let made: Awaited<ReturnType<typeof fitted>>;
  try {
    made = await fitted(read.bytes);
  } catch {
    // sharp's message can quote the file's own text, so it isn't kept.
    throw new BranchPhotoFault("checked_unreadable");
  }
  if (made.bytes.length > PUBLIC_BUCKET.fileSizeLimit) throw new BranchPhotoFault("copy_too_large");
  await deps.storage.put(PUBLIC_BUCKET.id, branchPhotoPath(taken.key, taken.number), made.bytes, {
    contentType: "image/jpeg",
    cacheControl: PUBLIC_CACHE_CONTROL,
    upsert: true,
  });

  // 3. Recorded live under the lock, if the photo is still shown and nothing moved meanwhile.
  return deps.sql.begin(async (tx): Promise<DeriveOutcome> => {
    const row = await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    // A claim whose lease ran out records nothing: the claim that holds the job now does.
    if (!(await finishJob(tx, job, now))) return "superseded";
    const photo = await photoOf(tx, job.subjectId);
    if (photo?.shown !== true) {
      // Taken off, or no longer published, while the copy was made: its removal covers this number.
      await withdrawLater(tx, job.subjectId, now);
      return "withdrawn";
    }
    if (row?.made === taken.number && row.live === null) {
      await tx`
        UPDATE app.branch_photo_copy
        SET live = ${taken.number}, width = ${made.width}, height = ${made.height},
            updated_at = ${pgInstant(now.epochMicroseconds)}
        WHERE photo_id = ${job.subjectId}
      `;
      return "made";
    }
    // Made meanwhile by another claim, whose number stands.
    return "current";
  });
}

export async function withdrawBranchPhoto(deps: WorkerDeps, job: ClaimedJob): Promise<WithdrawOutcome> {
  // 1. Under the copy's lock: a photo shown again keeps its copy; otherwise it stops being live.
  const taken = await deps.sql.begin(
    async (tx): Promise<{ readonly key: string; readonly made: number } | { readonly outcome: WithdrawOutcome }> => {
      const row = await lockCopy(tx, job.subjectId);
      const now = await deps.clock.sample(tx);
      if (row === undefined || row.made === 0) return { outcome: await finishWith(tx, job, now, "none") };
      if ((await photoOf(tx, job.subjectId))?.shown === true)
        return { outcome: await finishWith(tx, job, now, "kept") };
      if (row.live !== null) {
        await tx`
        UPDATE app.branch_photo_copy SET live = NULL, width = NULL, height = NULL,
               updated_at = ${pgInstant(now.epochMicroseconds)}
        WHERE photo_id = ${job.subjectId}
      `;
      }
      return { key: row.key, made: row.made };
    },
  );
  if ("outcome" in taken) return taken.outcome;

  // 2. Every number the photo took, removed with no transaction open (T24); one never put is fine.
  const paths = Array.from({ length: taken.made }, (_, index) => branchPhotoPath(taken.key, index + 1));
  await deps.storage.remove(PUBLIC_BUCKET.id, paths);
  return deps.sql.begin(async (tx) => finishWith(tx, job, await deps.clock.sample(tx), "withdrawn"));
}

/** The most photos the hourly look queues of each kind in one run; the next run takes the rest. */
export const ENSURE_BATCH = 500;

/**
 * The worker's hourly look (./worker-loop.ts, beside `ensureRetention`): a derive for each shown photo
 * with no live copy and no derive open or dead (a derive that failed as its own stays dead until a person
 * looks), and a withdrawal for each live copy no longer shown with none open, at most ENSURE_BATCH of each
 * a run, in code-point order. It copies photos attached before 0031, and catches a branch that leaves
 * publication by any path, within the hour. Publication is the authorization module's to decide, so the
 * branches are asked first, then their photos.
 */
export async function ensureBranchPhotoCopies(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const branches = await tx<{ branch_id: string }[]>`
      SELECT DISTINCT p.branch_id FROM app.branch_photo p LEFT JOIN app.branch_photo_copy c ON c.photo_id = p.upload_id
      WHERE (p.detached_at IS NULL AND c.live IS NULL) OR c.live IS NOT NULL
    `;
    const published = [
      ...(await publishedOf(
        tx,
        branches.map((branch) => branch.branch_id),
      )),
    ];
    const uncopied = await tx<{ id: string }[]>`
      SELECT p.upload_id AS id
      FROM app.branch_photo p LEFT JOIN app.branch_photo_copy c ON c.photo_id = p.upload_id
      WHERE p.detached_at IS NULL AND c.live IS NULL AND p.branch_id = ANY(${published}::text[])
        AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.kind = 'branch_photo.derive' AND j.subject_id = p.upload_id
                          AND j.state IN ('queued', 'running', 'dead'))
      ORDER BY p.upload_id COLLATE "C" LIMIT ${ENSURE_BATCH}
    `;
    const unshown = await tx<{ id: string }[]>`
      SELECT p.upload_id AS id
      FROM app.branch_photo_copy c JOIN app.branch_photo p ON p.upload_id = c.photo_id
      WHERE c.live IS NOT NULL AND (p.detached_at IS NOT NULL OR NOT p.branch_id = ANY(${published}::text[]))
        AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.kind = 'branch_photo.withdraw' AND j.subject_id = p.upload_id
                          AND j.state IN ('queued', 'running'))
      ORDER BY p.upload_id COLLATE "C" LIMIT ${ENSURE_BATCH}
    `;
    for (const photo of uncopied) await jobDue(tx, "branch_photo.derive", photo.id, newId("job"), now);
    for (const photo of unshown) await withdrawLater(tx, photo.id, now);
  });
}

/** A failure of a storefront photo's job of its own, named by a kind for its log line and `last_error`. */
export class BranchPhotoFault extends Error {
  readonly kind: string;
  constructor(kind: string) {
    super(`branch_photo: ${kind}`);
    this.name = "BranchPhotoFault";
    this.kind = kind;
  }
}
