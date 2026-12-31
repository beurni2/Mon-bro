// The worker's `upload.check` job (ADR-010; T14, T24, T55; docs/plans/stage-1-uploads.md section 1).
// What it does is decided by the upload's status as the database has it, so a retry after a crash
// at any step ends where an unbroken run would:
// - pending: the file is looked for at `pending/<id>`. Not there: due again soon, until the URL has
//   ended (and a while after, for the clocks), then done with the upload still pending (a replay of
//   createUpload makes it due again). There: the upload is `processing`, and the job goes on;
// - processing: the file is checked (./media/check.ts); the stripped copy is put at `checked/<id>`, with a
//   private photo's small one at `small/<id>` (T52), then
//   the upload is `ready`, with the copy's SHA-256 (from migration 0017); or it's `rejected` with the
//   kind. A shop's recording (ADR-092) is read by ./media/sound.ts instead, which writes it again with its sound
//   alone; one shorter than SOUND_MIN_MS or longer than SOUND_MAX_MS is refused as `length`.
//   A catalog photograph (ADR-046) is refused as `dimensions` under LIBRARY_MIN_SIDE. A check that killed the worker MAX_CRASHES
//   times is not tried again: the upload is `rejected`, `unreadable`. Then, as for ready:
// - ready or rejected (or discarded since, ./upload-retention.ts): the pending object is removed, so a refused file is never readable and the
//   original, with its metadata, never outlives the check. The signed URL may still work for a while,
//   and the phone could put the file there again; so the job waits until the URL has ended, plus the
//   clocks' grace, removes it again, and only then is done.
// Every write to the database is a short transaction under the upload's row lock, guarded by its
// status, with the clock read after the lock (T1); every call to Storage is made with none open (T24).

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { finishJob, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { checkFile, type Checked, type DeclaredType } from "./media/check.ts";
import { fitted, SMALL_SIDE, type Fitted } from "./media/fitted.ts";
import { soundAlone } from "./media/sound.ts";
import { PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL } from "./storage/buckets.ts";
import { pgInstant } from "./time/instants.ts";
import { checkedPath, pendingPath, smallPath, URL_LIFE_US } from "./uploads.ts";

/** How long after its URL's end the worker still looks for a file: more than the clocks between. */
export const ARRIVAL_GRACE_MS = 600_000;
/** The waits between looks: 2 seconds at first, a thirtieth of the URL's age later, a minute at most. */
export const FIRST_LOOK_MS = 2_000;
export const LAST_LOOK_MS = 60_000;
/** How many times a check may kill the worker before the file is refused as unreadable. */
export const MAX_CRASHES = 3;
/**
 * The fewest pixels a catalog photograph's shorter side may have, checked (cat §4.2's target is 1 200
 * or more; 320 is the smallest card that still reads). Its squares are made from it (./media/squares.ts).
 */
export const LIBRARY_MIN_SIDE = 320;
/** A shop's recording lasts a second at least, and 30 at most, with the second a recorder takes to stop (0108). */
export const SOUND_MIN_MS = 1_000;
export const SOUND_MAX_MS = 31_000;
/**
 * The photos read as the contract's PrivatePhoto, several on a page: each gets a small copy (T52). A branch's
 * photo has its public one (./branch-photo-jobs.ts), a catalog photograph its squares.
 */
const SMALL_COPIED: ReadonlySet<string> = new Set(["request_photo", "offer_photo", "case_evidence", "product_photo"]);

/** The wait before the next look for a file, by how long ago its URL was signed. */
export function nextLookMs(urlAgeMs: number): number {
  return Math.min(LAST_LOOK_MS, Math.max(FIRST_LOOK_MS, Math.round(urlAgeMs / 30)));
}

/** What the job did, for its log line: a word, never an upload's facts. */
export type CheckOutcome =
  "waiting" | "never_arrived" | "ready" | "rejected" | "abandoned" | "removed" | "sweeping" | "gone" | "superseded";

type Status = "pending" | "processing" | "ready" | "rejected" | "discarded";

interface UploadFacts {
  status: Status;
  purpose: string;
  content_type: DeclaredType | "audio/mp4";
  byte_size: number;
}

/** What the check found: a file to keep, its facts with it (a recording's length), or why it's refused. */
type Found = (Extract<Checked, { ok: true }> & { readonly ms?: number }) | { readonly ok: false; rejection: Refusal };
type Refusal = Extract<Checked, { ok: false }>["rejection"] | "length";

/** A shop's recording: exactly the size said, one track of sound, alone in the copy, of a length it may have. */
function checkSound(bytes: Uint8Array, byteSize: number): Found {
  if (bytes.length !== byteSize) return { ok: false, rejection: "size" };
  const sound = soundAlone(bytes);
  if (sound === null) return { ok: false, rejection: "type" };
  return sound.ms < SOUND_MIN_MS || sound.ms > SOUND_MAX_MS
    ? { ok: false, rejection: "length" }
    : { ok: true, bytes: sound.bytes, ms: sound.ms };
}

/** The file, read whole, as its declared type has it checked. */
const checkRead = (bytes: Uint8Array, upload: UploadFacts): Promise<Found> | Found =>
  upload.content_type === "audio/mp4"
    ? checkSound(bytes, upload.byte_size)
    : checkFile(bytes, {
        contentType: upload.content_type,
        byteSize: upload.byte_size,
        ...(upload.purpose === "catalog_image" ? { minShortSide: LIBRARY_MIN_SIDE } : {}),
      });

interface LockedUpload {
  status: Status;
  /** The last signed URL's end, in microseconds since the epoch. */
  expires_us: string;
}

const US_PER_MS = 1000n;
const GRACE_US = BigInt(ARRIVAL_GRACE_MS) * US_PER_MS;

async function lockedUpload(tx: postgres.TransactionSql, uploadId: string): Promise<LockedUpload | undefined> {
  const [row] = await tx<LockedUpload[]>`
    SELECT status, (EXTRACT(EPOCH FROM url_expires_at) * 1000000)::int8::text AS expires_us
    FROM app.upload WHERE id = ${uploadId} FOR UPDATE
  `;
  return row;
}

/**
 * Removes the pending object; then the job is done once the upload's last URL has ended and its
 * grace passed, or waits until then to remove it again (a put after the first removal).
 */
async function sweep(deps: WorkerDeps, job: ClaimedJob): Promise<CheckOutcome> {
  await deps.storage.remove(PRIVATE_BUCKET.id, [pendingPath(job.subjectId)]);
  return deps.sql.begin(async (tx): Promise<CheckOutcome> => {
    const row = await lockedUpload(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    const endUs = row === undefined ? 0n : BigInt(row.expires_us) + GRACE_US;
    if (now.epochMicroseconds >= endUs) return (await finishJob(tx, job, now)) ? "removed" : "superseded";
    const waitMs = Number((endUs - now.epochMicroseconds + US_PER_MS - 1n) / US_PER_MS);
    return (await waitJob(tx, job, now, waitMs)) ? "sweeping" : "superseded";
  });
}

/** Refuses, as unreadable, a processing upload whose check killed the worker MAX_CRASHES times. */
async function abandon(deps: WorkerDeps, job: ClaimedJob): Promise<CheckOutcome> {
  const refused = await deps.sql.begin(async (tx) => {
    const row = await lockedUpload(tx, job.subjectId);
    if (row?.status !== "processing") return false;
    const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    await tx`
      UPDATE app.upload SET status = 'rejected', rejection = 'unreadable', updated_at = ${at}
      WHERE id = ${job.subjectId}
    `;
    return true;
  });
  const swept = await sweep(deps, job);
  return refused ? "abandoned" : swept;
}

export async function checkUpload(deps: WorkerDeps, job: ClaimedJob): Promise<CheckOutcome> {
  const [upload] = await deps.sql.begin(
    (tx) => tx<UploadFacts[]>`
      SELECT status, purpose, content_type, byte_size FROM app.upload WHERE id = ${job.subjectId}
    `,
  );
  if (!upload) {
    return deps.sql.begin(async (tx) =>
      (await finishJob(tx, job, await deps.clock.sample(tx))) ? "gone" : "superseded",
    );
  }
  // Decided: ready, rejected, or discarded since (./upload-retention.ts).
  if (upload.status === "ready" || upload.status === "rejected" || upload.status === "discarded") {
    return sweep(deps, job);
  }
  // The file arrived and its check stopped the worker each time: never tried again.
  if (upload.status === "processing" && job.crashes >= MAX_CRASHES) return abandon(deps, job);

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
      const expiresUs = BigInt(row.expires_us);
      if (now.epochMicroseconds > expiresUs + GRACE_US) {
        return (await finishJob(tx, job, now)) ? "never_arrived" : "superseded";
      }
      // Counted from the last signing: a replay's fresh URL is looked at often again.
      const urlAgeMs = Number((now.epochMicroseconds - (expiresUs - URL_LIFE_US)) / US_PER_MS);
      return (await waitJob(tx, job, now, nextLookMs(urlAgeMs))) ? "waiting" : "superseded";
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
  if (!moved) return sweep(deps, job);

  const checked: Found =
    read.kind === "too_large" ? { ok: false, rejection: "size" } : await checkRead(read.bytes, upload);
  const small = checked.ok && SMALL_COPIED.has(upload.purpose) ? await smallOf(checked.bytes) : undefined;
  if (checked.ok) {
    const put = (path: string, bytes: Uint8Array, contentType: string) =>
      deps.storage.put(PRIVATE_BUCKET.id, path, bytes, {
        contentType,
        cacheControl: PRIVATE_CACHE_CONTROL,
        upsert: true,
      });
    await put(checkedPath(job.subjectId), checked.bytes, upload.content_type);
    if (small !== undefined) await put(smallPath(job.subjectId), small.bytes, "image/jpeg");
  }
  const decided = await deps.sql.begin(async (tx): Promise<CheckOutcome | undefined> => {
    const row = await lockedUpload(tx, job.subjectId);
    if (row?.status !== "processing") return undefined;
    const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    if (checked.ok) {
      await tx`
        UPDATE app.upload
        SET status = 'ready', ready_at = ${at}, ready_byte_size = ${checked.bytes.length},
            width = ${checked.width ?? null}, height = ${checked.height ?? null}, small_copy = ${small !== undefined},
            sound_ms = ${checked.ms ?? null},
            checksum = ${createHash("sha256").update(checked.bytes).digest("hex")}, updated_at = ${at}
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
  const swept = await sweep(deps, job);
  return decided ?? swept;
}

/** A checked photo's small copy. None when it can't be made: the photo is good, and is shown whole (./photos.ts). */
export async function smallOf(checked: Uint8Array): Promise<Fitted | undefined> {
  try {
    return await fitted(checked, SMALL_SIDE);
  } catch {
    return undefined;
  }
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
