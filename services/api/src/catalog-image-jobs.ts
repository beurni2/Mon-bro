// The worker's two jobs for the catalog's photo library (ADR-046; cat §4.2, §4.3; T1, T24, T55, T71;
// db/migrations/0017; docs/plans/stage-2-catalog-photos.md section 4):
// - `catalog_image.derive`, queued when Studio approves an image: reads the checked original, makes
//   its four squares (./media/squares.ts) and puts them in the public bucket at
//   `catalog/<image id>/<n>/<side>.jpg`; then, under the image's lock, records `n` as its derivatives
//   if it's still approved and still has n − 1. If it was revoked meanwhile, it queues the withdrawal
//   instead, whose removal covers `n`. An image that has its squares already is done: this slice makes
//   each image's first set, and `n` is there so a later set never reuses a URL (ADR-046's versioned
//   paths), whatever a cache kept.
// - `catalog_image.withdraw`, queued when Studio revokes an image: removes its public squares at every
//   number made and the next (a derive in flight may have put that one), then is done. The private
//   original stays for the audit. ADR-046 approves this removal; any other deletion of a stored object
//   stays on `CLAUDE.md`'s ask-first list.
// Each step is safe to run again after a crash; Storage is called with no transaction open (T24); the
// clock is read after the locks (T1). The log line names the outcome alone (./worker-loop.ts).

import { createHash } from "node:crypto";
import { finishJob, jobDue, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { newId } from "./ids.ts";
import { squares, SQUARE_SIDES } from "./media/squares.ts";
import { derivativePath, PRIVATE_BUCKET, PUBLIC_BUCKET, PUBLIC_CACHE_CONTROL } from "./storage/buckets.ts";
import { pgInstant } from "./time/instants.ts";
import { checkedPath } from "./uploads.ts";

/** What the derive job did, for its log line. */
export type DeriveOutcome = "made" | "current" | "revoked" | "not_approved" | "gone" | "superseded";
/** What the withdraw job did, for its log line. */
export type WithdrawOutcome = "withdrawn" | "kept" | "gone" | "superseded";

interface ImageFacts {
  decision: "approved" | "rejected" | "revoked" | null;
  derivatives: number;
  upload_id: string;
  checksum: string | null;
}

/** Finishes the job with `outcome`, or "superseded" when its claim no longer holds it. */
async function done<T extends string>(deps: WorkerDeps, job: ClaimedJob, outcome: T): Promise<T | "superseded"> {
  return deps.sql.begin(async (tx) =>
    (await finishJob(tx, job, await deps.clock.sample(tx))) ? outcome : "superseded",
  );
}

/** Queues the image's withdrawal (or makes the open one due now), then finishes this job. */
async function withdrawInstead(deps: WorkerDeps, job: ClaimedJob): Promise<DeriveOutcome> {
  return deps.sql.begin(async (tx) => {
    await tx`SELECT 1 FROM app.catalog_image WHERE id = ${job.subjectId} FOR NO KEY UPDATE`;
    const now = await deps.clock.sample(tx);
    await jobDue(tx, "catalog_image.withdraw", job.subjectId, newId("job"), now);
    return (await finishJob(tx, job, now)) ? "revoked" : "superseded";
  });
}

export async function deriveCatalogImage(deps: WorkerDeps, job: ClaimedJob): Promise<DeriveOutcome> {
  const [image] = await deps.sql.begin(
    (tx) => tx<ImageFacts[]>`
      SELECT i.decision, i.derivatives, i.upload_id, u.checksum
      FROM app.catalog_image i JOIN app.upload u ON u.id = i.upload_id WHERE i.id = ${job.subjectId}
    `,
  );
  if (!image) return done(deps, job, "gone");
  if (image.decision === "revoked") return withdrawInstead(deps, job);
  if (image.decision !== "approved") return done(deps, job, "not_approved");
  if (image.derivatives > 0) return done(deps, job, "current");
  const number = image.derivatives + 1;

  const read = await deps.storage.read(PRIVATE_BUCKET.id, checkedPath(image.upload_id), PRIVATE_BUCKET.fileSizeLimit);
  // Approved only once checked, and a checked copy is never removed: Storage lost it.
  if (read.kind !== "found") throw new CatalogImageFault("original_missing");
  // The bytes Studio approved, by the checksum the check recorded (0017): nothing else goes public.
  if (createHash("sha256").update(read.bytes).digest("hex") !== image.checksum) {
    throw new CatalogImageFault("original_changed");
  }
  let made: Awaited<ReturnType<typeof squares>>;
  try {
    made = await squares(read.bytes);
  } catch {
    // sharp's message can quote the file's own text, so it isn't kept.
    throw new CatalogImageFault("original_unreadable");
  }
  for (const square of made) {
    if (square.bytes.length > PUBLIC_BUCKET.fileSizeLimit) throw new CatalogImageFault("square_too_large");
    await deps.storage.put(PUBLIC_BUCKET.id, derivativePath(job.subjectId, number, square.side), square.bytes, {
      contentType: "image/jpeg",
      cacheControl: PUBLIC_CACHE_CONTROL,
      upsert: true,
    });
  }

  return deps.sql.begin(async (tx): Promise<DeriveOutcome> => {
    const [row] = await tx<Pick<ImageFacts, "decision" | "derivatives">[]>`
      SELECT decision, derivatives FROM app.catalog_image WHERE id = ${job.subjectId} FOR NO KEY UPDATE
    `;
    const now = await deps.clock.sample(tx);
    // A claim whose lease ran out records nothing: the claim that holds the job now does.
    if (!(await finishJob(tx, job, now))) return "superseded";
    if (row?.decision === "approved" && row.derivatives === number - 1) {
      // The worker's record keeps Studio's version (0017's `app.keep_catalog_image`).
      await tx`
        UPDATE app.catalog_image
        SET derivatives = ${number}, sides = ${[...SQUARE_SIDES]}::integer[], updated_at = ${pgInstant(now.epochMicroseconds)}
        WHERE id = ${job.subjectId}
      `;
      return "made";
    }
    if (row?.decision === "revoked") {
      await jobDue(tx, "catalog_image.withdraw", job.subjectId, newId("job"), now);
      return "revoked";
    }
    // Made meanwhile by another claim.
    return "current";
  });
}

export async function withdrawCatalogImage(deps: WorkerDeps, job: ClaimedJob): Promise<WithdrawOutcome> {
  const [image] = await deps.sql.begin(
    (tx) => tx<Pick<ImageFacts, "decision" | "derivatives">[]>`
      SELECT decision, derivatives FROM app.catalog_image WHERE id = ${job.subjectId}
    `,
  );
  if (!image) return done(deps, job, "gone");
  if (image.decision !== "revoked") return done(deps, job, "kept");
  // A revoked image's count never moves again (0017), so these are every square it may have.
  const paths: string[] = [];
  for (let number = 1; number <= image.derivatives + 1; number += 1) {
    for (const side of SQUARE_SIDES) paths.push(derivativePath(job.subjectId, number, side));
  }
  await deps.storage.remove(PUBLIC_BUCKET.id, paths);
  return done(deps, job, "withdrawn");
}

/** A failure of a library job's own, named by a kind for its log line and `last_error`. */
export class CatalogImageFault extends Error {
  readonly kind: string;
  constructor(kind: string) {
    super(`catalog_image: ${kind}`);
    this.name = "CatalogImageFault";
    this.kind = kind;
  }
}
