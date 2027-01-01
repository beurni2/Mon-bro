// The worker's two jobs for a branch's photos' public copies (ADR-010, ADR-056; spec §18, §25; ux W03,
// B31; FQ89; T1, T14, T24, T52, T55; db/migrations/0031, 0107; docs/plans/stage-2-storefront.md section 5,
// docs/plans/stage-6-small-shop-photos.md), its page's and, by the same rules, its own photos of a product
// (ADR-104; B11; db/migrations/0115; docs/plans/stage-6-own-photos.md). A photo's public copy is two files made
// together: the large one, at 1 200 pixels, and the small one, at 640, at the next number (T52). A photo
// is shown while it's attached (`shopPhotos`: on the page, or in the details its product has now, which Studio
// left) and the authorization module shows its branch's photos (the storefront
// published, and neither the branch nor its merchant suspended: `storefrontPhotosShown`, read through
// ./storefront-facts.ts `photosShownOn`): only then may a public copy of it exist.
// - `branch_photo.derive`, queued when a photo is attached (./photos.ts), after a command that may change
//   whether a merchant's, a branch's or a product's photos are shown (`photosMoved`: Studio's verification decision,
//   a switch at the merchant or the branch from S14, a product's save) and by the worker's hourly look
//   (`ensureBranchPhotoCopies`): under the copy's row lock, a photo not shown has nothing made (and any
//   copy of it that may still be public withdrawn), one with both files live is done; otherwise, with
//   no transaction open, it reads the checked copy and makes the two (./media/fitted.ts), so a fault takes
//   no number; then takes the next two numbers under the lock, asking all that again; puts the files at
//   `branch/<key>/<n>.jpg` and `branch/<key>/<n + 1>.jpg` (the key drawn for the photo's copies, so no
//   public address names the photo's own id: T9); and, under the lock again, queues the withdrawal if the
//   photo stopped being shown meanwhile, whichever claim holds the job (a claim whose lease ran out has
//   still put its files), or else records them live if their numbers are still the last taken, or else
//   queues another derive.
// - `branch_photo.withdraw`, queued when a photo is taken off (./photos.ts), by a derive that finds it not
//   shown, after `photosMoved`, and by the hourly look: under the lock, a photo shown again keeps its
//   copy; otherwise the copy stops being live, takes a number no copy is put at (so a derive in flight
//   finds its numbers aren't the last and records nothing this removal removes), and Storage removes every
//   number the photo took. The photo's checked copy and its record stay (F25; spec §19). ADR-056 approves
//   this removal, and ADR-104 a product's photo's; any other deletion of a stored object stays on `CLAUDE.md`'s
//   ask-first list.
// A number is taken before its copy is put, so a removal knows every place a copy may be, and a URL never
// serves two pictures (ADR-046's versioned paths). A put that reaches Storage after a removal made its
// list (a claim stalled past its lease, or a request that outlived its answer) is caught twice: the claim
// that put it queues the withdrawal again if the photo isn't shown (or its next try does, when it failed in between: a
// removal isn't recorded while a derive is open), and the hourly look removes once more,
// an hour after the last number was taken, a photo not shown whose last removal's list was made sooner.
// Each step is safe to run again after a crash; Storage is called with no transaction open (T24); the
// clock is read after the locks (T1). Each job locks the copy's row, then job rows: its own, and the one
// it queues, in whichever order its step needs, always after the copy's; no command locks a copy, so T24's
// order gains nothing. The log line names the outcome alone (./worker-loop.ts).

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { finishJob, jobDue, jobsDue, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { newId } from "./ids.ts";
import { fitted, SMALL_SIDE, type Fitted } from "./media/fitted.ts";
import { branchPhotoPath, PRIVATE_BUCKET, PUBLIC_BUCKET, PUBLIC_CACHE_CONTROL } from "./storage/buckets.ts";
import { photosShownOn } from "./storefront-facts.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";
import { checkedPath } from "./uploads.ts";

/** What the derive job did, for its log line. */
export type DeriveOutcome = "made" | "current" | "again" | "not_shown" | "withdrawn" | "gone" | "superseded";
/** What the withdraw job did, for its log line. */
export type WithdrawOutcome = "withdrawn" | "kept" | "none" | "superseded";

/** The most paths one removal asks Storage for: its own cap on one call (Supabase's "Delete objects"). */
export const REMOVE_BATCH = 1000;

/**
 * Whether a copy of the photo may still be public, on the copy `c`: a live one, or a number taken after
 * the last removal's list was made (or with no removal yet). A number is taken under the copy's lock,
 * which the removal holds while it makes its list, and each reads the clock after it (T1), so a number
 * taken before the list was made is never taken after it.
 */
const mayBePublic = (tx: postgres.TransactionSql) =>
  tx`(c.live IS NOT NULL OR c.removed_at IS NULL OR c.removed_at < c.taken_at)`;

/** Whether both files of the copy `c` are live: a photo copied before 0107 has no small one yet. */
const whole = (tx: postgres.TransactionSql) => tx`(c.live IS NOT NULL AND c.small IS NOT DISTINCT FROM c.live + 1)`;

/** The copy's record, as the worker reads it under its lock. */
interface CopyRow {
  readonly key: string;
  readonly made: number;
  readonly whole: boolean;
  readonly public: boolean;
}

/** A photo's facts: whether it's shown, and its checked copy's checksum (null for one checked before 0017). */
interface PhotoFacts {
  readonly shown: boolean;
  readonly checksum: string | null;
}

/**
 * The photos shops show, each once, with whose they are and whether they're still attached: a branch's on its page,
 * until it's taken off (./photos.ts); and a product's (ADR-104), while the details the product has now have it and
 * Studio hasn't taken them off (./product-details.ts). A fragment, whose caller names the photos it wants: each
 * column has one type in both halves, so Postgres looks only for those.
 */
const shopPhotos = (tx: postgres.TransactionSql) => tx`(
  SELECT p.upload_id AS id, p.merchant_id, p.branch_id, NULL::app.id AS registration_id, p.detached_at IS NULL AS attached
  FROM app.branch_photo p
  UNION ALL
  SELECT x.upload_id, b.merchant_id, r.branch_id, d.registration_id,
         pg_catalog.bool_or(d.ended_at IS NULL AND d.hidden_at IS NULL)
  FROM app.product_photo x
  JOIN app.product_details d ON d.id = x.details_id
  JOIN app.branch_product r ON r.id = d.registration_id
  JOIN app.branch b ON b.id = r.branch_id
  GROUP BY x.upload_id, b.merchant_id, r.branch_id, d.registration_id
)`;

/** The photo's facts, or null when there's no such photo. */
async function photoOf(tx: postgres.TransactionSql, photoId: string): Promise<PhotoFacts | null> {
  const [photo] = await tx<{ branch_id: string; attached: boolean; checksum: string | null }[]>`
    SELECT p.branch_id, p.attached, u.checksum
    FROM ${shopPhotos(tx)} p JOIN app.upload u ON u.id = p.id WHERE p.id = ${photoId}
  `;
  if (!photo) return null;
  const shown = photo.attached && (await photosShownOn(tx, [photo.branch_id])).has(photo.branch_id);
  return { shown, checksum: photo.checksum };
}

/** The copy's record locked, or undefined when the photo has none yet. */
async function lockCopy(tx: postgres.TransactionSql, photoId: string): Promise<CopyRow | undefined> {
  const [row] = await tx<CopyRow[]>`
    SELECT c.key, c.made, ${whole(tx)} AS whole, ${mayBePublic(tx)} AS public
    FROM app.branch_photo_copy c WHERE c.photo_id = ${photoId} FOR UPDATE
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

/**
 * Under the copy's lock, after the clock: the derive finished, when the photo is gone, not shown (any
 * copy that may still be public withdrawn) or has both files live; or null when a copy is to be made.
 */
async function settled(
  tx: postgres.TransactionSql,
  job: ClaimedJob,
  now: ServerNow,
  row: CopyRow | undefined,
  photo: PhotoFacts | null,
): Promise<DeriveOutcome | null> {
  if (photo === null) return finishWith(tx, job, now, "gone");
  if (!photo.shown) {
    if (row?.public !== true) return finishWith(tx, job, now, "not_shown");
    await withdrawLater(tx, job.subjectId, now);
    return finishWith(tx, job, now, "withdrawn");
  }
  if (row?.whole === true) return finishWith(tx, job, now, "current");
  return null;
}

/** A public copy's two files. */
interface Copies {
  readonly large: Fitted;
  readonly small: Fitted;
}

/** The public copy made from the photo's checked copy, read with no transaction open (T24). */
async function copyOf(deps: WorkerDeps, photoId: string, checksum: string | null): Promise<Copies> {
  const read = await deps.storage.read(PRIVATE_BUCKET.id, checkedPath(photoId), PRIVATE_BUCKET.fileSizeLimit);
  // A photo is attached only once checked, and a checked copy is never removed: Storage lost it.
  if (read.kind !== "found") throw new BranchPhotoFault("checked_missing");
  // The bytes the check wrote, by the checksum it recorded: nothing else goes public. A photo checked
  // before 0017 has none, and its checked copy is the one the same check wrote then.
  if (checksum !== null && createHash("sha256").update(read.bytes).digest("hex") !== checksum) {
    throw new BranchPhotoFault("checked_changed");
  }
  let made: Copies;
  try {
    made = { large: await fitted(read.bytes), small: await fitted(read.bytes, SMALL_SIDE) };
  } catch {
    // sharp's message can quote the file's own text, so it isn't kept.
    throw new BranchPhotoFault("checked_unreadable");
  }
  if (Math.max(made.large.bytes.length, made.small.bytes.length) > PUBLIC_BUCKET.fileSizeLimit) {
    throw new BranchPhotoFault("copy_too_large");
  }
  return made;
}

/** The numbers this claim's two files go at, and the key of the photo's copies. */
interface Taken {
  readonly key: string;
  readonly largeAt: number;
  readonly smallAt: number;
}

/**
 * The next two numbers, under the copy's lock, if the photo still needs a copy made (the look of `settled`
 * again: things may have moved since the first). A photo with no record yet gets one, with numbers 1 and 2; if
 * another claim made it meanwhile, the look is taken again under its lock.
 */
async function takeNumbers(
  deps: WorkerDeps,
  tx: postgres.TransactionSql,
  job: ClaimedJob,
): Promise<Taken | DeriveOutcome> {
  for (let pass = 0; pass < 2; pass += 1) {
    const row = await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    const done = await settled(tx, job, now, row, await photoOf(tx, job.subjectId));
    if (done !== null) return done;
    const at = pgInstant(now.epochMicroseconds);
    if (row !== undefined) {
      const [largeAt, smallAt] = [row.made + 1, row.made + 2];
      await tx`
        UPDATE app.branch_photo_copy SET made = ${smallAt}, taken_at = ${at}, updated_at = ${at}
        WHERE photo_id = ${job.subjectId}
      `;
      return { key: row.key, largeAt, smallAt };
    }
    const key = newId("bpc");
    const inserted = await tx`
      INSERT INTO app.branch_photo_copy (photo_id, key, made, taken_at, updated_at)
      VALUES (${job.subjectId}, ${key}, 2, ${at}, ${at})
      ON CONFLICT (photo_id) DO NOTHING RETURNING 1
    `;
    if (inserted.length > 0) return { key, largeAt: 1, smallAt: 2 };
  }
  throw new Error("branch_photo: the copy's record was neither found nor made");
}

export async function deriveBranchPhoto(deps: WorkerDeps, job: ClaimedJob): Promise<DeriveOutcome> {
  // 1. The look, under the copy's lock: a photo gone, not shown or with both files live is settled here.
  const first = await deps.sql.begin(async (tx): Promise<DeriveOutcome | { readonly checksum: string | null }> => {
    const row = await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    const photo = await photoOf(tx, job.subjectId);
    return (await settled(tx, job, now, row, photo)) ?? { checksum: photo?.checksum ?? null };
  });
  if (typeof first === "string") return first;

  // 2. The public copy made, before its numbers are taken, so a fault of the photo's own takes none.
  const made = await copyOf(deps, job.subjectId, first.checksum);

  // 3. Its numbers, under the lock.
  const taken = await deps.sql.begin(async (tx) => takeNumbers(deps, tx, job));
  if (typeof taken === "string") return taken;

  // 4. Both files put, with no transaction open (T24).
  for (const [number, file] of [
    [taken.largeAt, made.large],
    [taken.smallAt, made.small],
  ] as const) {
    await deps.storage.put(PUBLIC_BUCKET.id, branchPhotoPath(taken.key, number), file.bytes, {
      contentType: "image/jpeg",
      cacheControl: PUBLIC_CACHE_CONTROL,
      upsert: true,
    });
  }

  // 5. Under the lock again: withdrawn if the photo stopped being shown meanwhile, by whichever claim put
  // them; otherwise recorded live by the claim that holds the job, if their numbers are still the last taken.
  return deps.sql.begin(async (tx): Promise<DeriveOutcome> => {
    const row = await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    const finished = await finishJob(tx, job, now);
    if ((await photoOf(tx, job.subjectId))?.shown !== true) {
      // Its removal covers these numbers, which are now among those the photo took.
      await withdrawLater(tx, job.subjectId, now);
      return finished ? "withdrawn" : "superseded";
    }
    // A claim whose lease ran out records nothing: the claim that holds the job now does.
    if (!finished) return "superseded";
    if (row === undefined || row.whole) return "current";
    if (row.made === taken.smallAt) {
      await tx`
        UPDATE app.branch_photo_copy
        SET live = ${taken.largeAt}, small = ${taken.smallAt}, width = ${made.large.width},
            height = ${made.large.height}, updated_at = ${pgInstant(now.epochMicroseconds)}
        WHERE photo_id = ${job.subjectId}
      `;
      return "made";
    }
    // A later number was taken meanwhile, by a claim whose lease ran out or by a removal: this copy may
    // be removed, so it's never recorded, and another derive makes the photo's copy afresh.
    await jobDue(tx, "branch_photo.derive", job.subjectId, newId("job"), now);
    return "again";
  });
}

/** A withdrawal's list: the key of the photo's copies, how many numbers it took, and when it was made. */
interface Listed {
  readonly key: string;
  readonly made: number;
  readonly at: ServerNow;
}

export async function withdrawBranchPhoto(deps: WorkerDeps, job: ClaimedJob): Promise<WithdrawOutcome> {
  // 1. Under the copy's lock: a photo shown again keeps its copy; otherwise it stops being live, and its
  // list of numbers is made, with one more taken that no copy is put at.
  const listed = await deps.sql.begin(async (tx): Promise<Listed | { readonly outcome: WithdrawOutcome }> => {
    const row = await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    if (row === undefined) return { outcome: await finishWith(tx, job, now, "none") };
    if ((await photoOf(tx, job.subjectId))?.shown === true) return { outcome: await finishWith(tx, job, now, "kept") };
    const made = row.made + 1;
    await tx`
      UPDATE app.branch_photo_copy SET live = NULL, small = NULL, width = NULL, height = NULL, made = ${made},
             updated_at = ${pgInstant(now.epochMicroseconds)}
      WHERE photo_id = ${job.subjectId}
    `;
    return { key: row.key, made, at: now };
  });
  if ("outcome" in listed) return listed.outcome;

  // 2. Every number the photo took, removed with no transaction open (T24), in Storage's batches; one
  // never put is fine.
  const paths = Array.from({ length: listed.made }, (_, index) => branchPhotoPath(listed.key, index + 1));
  for (let start = 0; start < paths.length; start += REMOVE_BATCH) {
    await deps.storage.remove(PUBLIC_BUCKET.id, paths.slice(start, start + REMOVE_BATCH));
  }

  // 3. Done: when its list was made, recorded for the hourly look's second removal. Not while a derive of the photo is
  // open: it may yet put the files of the numbers it took, and fail before its own look; its next try, or the hourly
  // look, then finds a copy that may still be public, and has it removed.
  return deps.sql.begin(async (tx) => {
    await lockCopy(tx, job.subjectId);
    const now = await deps.clock.sample(tx);
    if (!(await finishJob(tx, job, now))) return "superseded";
    await tx`
      UPDATE app.branch_photo_copy
      SET removed_at = GREATEST(removed_at, ${pgInstant(listed.at.epochMicroseconds)}::timestamptz)
      WHERE photo_id = ${job.subjectId} AND NOT EXISTS (
        SELECT 1 FROM app.job j
        WHERE j.kind = 'branch_photo.derive' AND j.subject_id = ${job.subjectId} AND j.state IN ('queued', 'running')
      )
    `;
    return "withdrawn";
  });
}

/** Whose photos a command may have shown or hidden: a merchant's, a branch's, or those of products a branch lists. */
type Scope =
  { readonly merchantId: string } | { readonly branchId: string } | { readonly registrationIds: readonly string[] };

/** The photos of `scope`, on `p`: a merchant's or a branch's attached ones, a product's all, one it no longer has too. */
function inScope(tx: postgres.TransactionSql, scope: Scope) {
  if ("merchantId" in scope) return tx`p.attached AND p.merchant_id = ${scope.merchantId}`;
  if ("branchId" in scope) return tx`p.attached AND p.branch_id = ${scope.branchId}`;
  return tx`p.registration_id = ANY(${[...scope.registrationIds]})`;
}

/**
 * After a command that may change whether a merchant's, a branch's or a product's photos are shown (Studio's
 * verification decision, ./studio-verification.ts; a switch at the merchant or the branch from S14,
 * ./studio-switches.ts, FQ89; a product saved, taken out of the shop or merged, or its details taken off,
 * ADR-104): each photo there gets its public copy queued if it's shown and has no live copy, or its removal if it
 * isn't and a copy of it may still be public, or may be about to be: one under way can have looked before this command
 * is committed. A product's photo is queued shown or not, as a page's is when attached (./photos.ts): a decision that
 * shows the shop's photos, committed at the same moment, can't see it, and the job looks again. The job rows are locked
 * last, after the command's own locks, the copies to make before the ones to remove, each by id (T24); the command's
 * clock is `now`.
 */
export async function photosMoved(tx: postgres.TransactionSql, scope: Scope, now: ServerNow): Promise<void> {
  interface Found {
    readonly id: string;
    readonly branch_id: string;
    readonly attached: boolean;
    readonly live: boolean;
    /** A copy of it may be public now, or once the derive open now ends. */
    readonly public: boolean;
  }
  const photos = await tx<Found[]>`
    SELECT p.id, p.branch_id, p.attached, c.live IS NOT NULL AS live,
           (c.photo_id IS NOT NULL AND ${mayBePublic(tx)})
             OR EXISTS (SELECT 1 FROM app.job j WHERE j.kind = 'branch_photo.derive' AND j.subject_id = p.id
                          AND j.state IN ('queued', 'running')) AS public
    FROM ${shopPhotos(tx)} p LEFT JOIN app.branch_photo_copy c ON c.photo_id = p.id
    WHERE ${inScope(tx, scope)}
  `;
  const branches = await photosShownOn(tx, [...new Set(photos.map((photo) => photo.branch_id))]);
  const shown = (photo: Found) => photo.attached && branches.has(photo.branch_id);
  const toMake = (photo: Found) => !photo.live && ("registrationIds" in scope ? photo.attached : shown(photo));
  const idsOf = (some: readonly Found[]) => some.map((photo) => photo.id);
  await jobsDue(tx, "branch_photo.derive", idsOf(photos.filter(toMake)), now);
  await jobsDue(tx, "branch_photo.withdraw", idsOf(photos.filter((photo) => !shown(photo) && photo.public)), now);
}

/** The most photos the hourly look queues of each kind in one run; the next run takes the rest. */
export const ENSURE_BATCH = 500;

/**
 * The worker's hourly look (./worker-loop.ts, beside `ensureRetention`), at most ENSURE_BATCH of each
 * kind a run, in code-point order:
 * - a derive for each shown photo without both files live and no derive open or dead (a derive that failed as
 *   its own waits for its next round, ./late-work.ts): photos attached before 0031, those copied before 0107,
 *   and any whose derive was lost;
 * - a withdrawal, with none open, for each photo not shown of which a copy may still be public, or whose
 *   last removal's list was made less than an hour after its last number was taken, once that hour has
 *   passed: a put still on its way then is removed too, and that removal's list, made after the hour,
 *   ends it.
 * It catches a branch that stops showing its photos by any path within the hour. Whether a branch shows
 * its photos is the authorization module's to decide, so the branches are asked first, then their photos.
 */
export async function ensureBranchPhotoCopies(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const at = pgInstant(now.epochMicroseconds);
    const branches = await tx<{ branch_id: string }[]>`
      SELECT DISTINCT p.branch_id FROM ${shopPhotos(tx)} p WHERE p.attached
    `;
    const shown = [
      ...(await photosShownOn(
        tx,
        branches.map((branch) => branch.branch_id),
      )),
    ];
    const uncopied = await tx<{ id: string }[]>`
      SELECT p.id
      FROM ${shopPhotos(tx)} p LEFT JOIN app.branch_photo_copy c ON c.photo_id = p.id
      WHERE p.attached AND ${whole(tx)} IS NOT TRUE AND p.branch_id = ANY(${shown}::text[])
        AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.kind = 'branch_photo.derive' AND j.subject_id = p.id
                          AND j.state IN ('queued', 'running', 'dead'))
      ORDER BY p.id COLLATE "C" LIMIT ${ENSURE_BATCH}
    `;
    const unshown = await tx<{ id: string }[]>`
      SELECT p.id
      FROM app.branch_photo_copy c JOIN ${shopPhotos(tx)} p ON p.id = c.photo_id
      WHERE (NOT p.attached OR NOT p.branch_id = ANY(${shown}::text[]))
        AND (${mayBePublic(tx)}
             OR (c.removed_at < c.taken_at + interval '1 hour' AND c.taken_at + interval '1 hour' <= ${at}::timestamptz))
        AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.kind = 'branch_photo.withdraw' AND j.subject_id = p.id
                          AND j.state IN ('queued', 'running'))
      ORDER BY p.id COLLATE "C" LIMIT ${ENSURE_BATCH}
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
