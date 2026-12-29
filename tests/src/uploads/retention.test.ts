// The worker's `upload.retention` job (FQ40; spec §32; T1, T7, T14, T24, T55;
// docs/plans/stage-1-upload-retention.md section 2), against Postgres as `monbro_app`, with the fake clock
// and the fake Storage: a ready upload that nothing attached is discarded a day after it became ready,
// not a microsecond sooner, and its objects removed; an attached, detached or submitted one, or one not
// ready, is never touched; batches, a failed removal and an attach at the same moment end right; the
// database refuses what the job must never do; a discarded upload is gone for the API; and the worker
// makes the job once, and again after it died.
import { randomUUID } from "node:crypto";
import {
  fakeEmbedding,
  claimJob,
  ensureRetention,
  LEASE_MS,
  RETENTION_EVERY_MS,
  retainUploads,
  runWorker,
  UNATTACHED_KEEP_MS,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, Places, uid } from "../geography/places.ts";
import { comparable, patchBranch, plantUpload, shop, submit, withPhoto, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const logs: string[] = [];
const log = { write: (line: string) => void logs.push(line) };
const deps: WorkerDeps = {
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  embedding: fakeEmbedding(),
};
const mine: string[] = [];
let zoneId = "";
let rizId = "";

const PRIVATE = "monbro-private";
const DAY_US = BigInt(UNATTACHED_KEEP_MS) * 1000n;
const HOUR_US = 3_600_000_000n;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  zoneId = (await places.zone(city.id, true, `Pissy ${tag}`)).id;
  rizId = (await places.category(true, undefined, `Riz ${tag}`)).id;
  // Past every upload the other files planted, so the first run here sweeps them away.
  kit.clock.advance(3 * UNATTACHED_KEEP_MS);
});
afterAll(async () => {
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                WHERE kind = 'upload.retention' AND state IN ('queued', 'running')`;
  await places.remove();
  await kit.close();
});

const nowUs = () => kit.clock.peek().epochMicroseconds;

/** An instant to the microsecond, as Postgres reads it. */
function iso(us: bigint): string {
  const rest = (us % 1000n).toString().padStart(3, "0");
  return new Date(Number(us / 1000n)).toISOString().replace("Z", `${rest}Z`);
}

/** A ready upload of the shop's owner, made ready at `readyUs`, with its checked copy, a pending object and, for an offer's photo, its small copy. */
async function plantReady(
  at: Shop,
  readyUs: bigint,
  purpose: "branch_photo" | "offer_photo" | "verification_document" = "branch_photo",
): Promise<string> {
  const id = uid("upl");
  const small = purpose === "offer_photo";
  const pdf = purpose === "verification_document";
  const created = readyUs - 60_000_000n;
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                            ready_byte_size, width, height, small_copy, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, ${at.merchantId}, ${at.owner.id}, ${purpose}, ${pdf ? "application/pdf" : "image/jpeg"}, 120000,
            'ready', 98000, ${pdf ? null : 1200}, ${pdf ? null : 900}, ${small}, ${iso(created + 2n * HOUR_US)},
            ${iso(created)}, ${iso(readyUs)}, ${iso(readyUs)})`;
  for (const place of ["checked", "pending", ...(small ? ["small"] : [])]) {
    kit.storage.objects.set(`${PRIVATE}/${place}/${id}`, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType: pdf ? "application/pdf" : "image/jpeg",
      cacheControl: "no-store",
    });
  }
  mine.push(id);
  return id;
}

interface UploadState {
  status: string;
  discarded_us: string | null;
  removed_us: string | null;
}

async function state(id: string): Promise<UploadState | undefined> {
  const [row] = await kit.sql<UploadState[]>`
    SELECT status, (EXTRACT(EPOCH FROM discarded_at) * 1000000)::int8::text AS discarded_us,
           (EXTRACT(EPOCH FROM removed_at) * 1000000)::int8::text AS removed_us
    FROM app.upload WHERE id = ${id}`;
  return row;
}

const objects = (id: string) =>
  ["checked", "pending", "small"].filter((place) => kit.storage.objects.has(`${PRIVATE}/${place}/${id}`));

/** The open retention jobs, with how long after the clock's time each is due. */
async function retentionJobs(): Promise<{ id: string; state: string; last_error: string | null; after_ms: number }[]> {
  const rows = await kit.sql<{ id: string; state: string; last_error: string | null; run_us: string }[]>`
    SELECT id, state, last_error, (EXTRACT(EPOCH FROM run_at) * 1000000)::int8::text AS run_us
    FROM app.job WHERE kind = 'upload.retention' AND state IN ('queued', 'running') ORDER BY id`;
  return rows.map(({ run_us, ...row }) => ({ ...row, after_ms: Number((BigInt(run_us) - nowUs()) / 1000n) }));
}

/**
 * Only the retention job open and due now: every other open job is set aside (as the worker's tests
 * do), so a run here works this one alone.
 */
async function dueNow(): Promise<void> {
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                WHERE kind <> 'upload.retention' AND state IN ('queued', 'running')`;
  await ensureRetention(deps);
  await kit.sql`UPDATE app.job SET run_at = ${iso(nowUs())}
                WHERE kind = 'upload.retention' AND state = 'queued'`;
}

/** Works the retention job until it isn't due (at most 50 runs). */
async function drain(): Promise<void> {
  for (let index = 0; index < 50; index += 1) {
    if ((await workOnce(deps, { log, random: () => 0 })) === "idle") return;
  }
  throw new Error("drain: still working after 50 runs");
}

/** Clears every upload due before the test, so the test sees only its own. */
async function sweepAll(): Promise<void> {
  await dueNow();
  await drain();
}

const newShop = () => shop(kit, zoneId, [rizId]);

/**
 * The worker's deps, paused at the job's second clock sample, the one after its locks, while
 * `meanwhile` starts work that must wait for those locks; `waited` says whether it was seen waiting.
 */
function pausedAfterLocks(meanwhile: () => void): { deps: WorkerDeps; waited: () => boolean } {
  let samples = 0;
  let seen = false;
  return {
    deps: {
      ...deps,
      clock: {
        ...kit.clock,
        sample: async (tx) => {
          samples += 1;
          if (samples === 2) {
            const [held] = await tx`SELECT pg_backend_pid() AS pid`;
            meanwhile();
            for (let look = 0; look < 300 && !seen; look += 1) {
              const [blocked] = await kit.sql<{ n: number }[]>`
                SELECT count(*)::int AS n FROM pg_stat_activity
                WHERE ${Number(held?.["pid"] ?? 0)} = ANY(pg_blocking_pids(pid))`;
              if ((blocked?.n ?? 0) > 0) seen = true;
              else await new Promise((resolve) => setTimeout(resolve, 10));
            }
          }
          return kit.clock.sample(tx);
        },
      },
    },
    waited: () => seen,
  };
}

describe("the upload.retention job (FQ40)", () => {
  it("discards a ready upload nothing attached a day after it became ready, not a microsecond sooner, and removes its objects", async () => {
    await sweepAll();
    const boutique = await newShop();
    const due = await plantReady(boutique, nowUs() - DAY_US);
    const early = await plantReady(boutique, nowUs() - DAY_US + 1n, "offer_photo");
    await dueNow();
    await drain();
    expect(await state(due)).toEqual({
      status: "discarded",
      discarded_us: nowUs().toString(),
      removed_us: nowUs().toString(),
    });
    expect(objects(due)).toEqual([]);
    expect(await state(early)).toEqual({ status: "ready", discarded_us: null, removed_us: null });
    expect(objects(early)).toEqual(["checked", "pending", "small"]);
    // Due again in an hour, with nothing failed.
    expect(await retentionJobs()).toMatchObject([{ state: "queued", last_error: null, after_ms: RETENTION_EVERY_MS }]);
    const line = JSON.parse(logs.at(-1) ?? "{}") as Json;
    expect(line).toMatchObject({ msg: "done", kind: "upload.retention", outcome: "swept" });

    kit.clock.advance(1);
    await dueNow();
    await drain();
    expect(await state(early)).toMatchObject({ status: "discarded", removed_us: nowUs().toString() });
    expect(objects(early)).toEqual([]);
  });

  it("never touches an attached photo, a detached one, a submitted document, or an upload that isn't ready", async () => {
    const boutique = await newShop();
    const replaced = await withPhoto(kit, boutique);
    const kept = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    expect(
      (await patchBranch(kit, boutique.owner.access, boutique.branchId, { photo_upload_ids: [kept] })).statusCode,
    ).toBe(200);
    const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    const submitted = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [{ kind: "identity_document", upload_id: document }],
    });
    expect(submitted.statusCode).toBe(201);
    const others = await Promise.all(
      (["pending", "processing", "rejected"] as const).map((status) =>
        plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo", { status }),
      ),
    );
    const detached = await kit.sql<{ detached: boolean }[]>`
      SELECT detached_at IS NOT NULL AS detached FROM app.branch_photo WHERE upload_id = ${replaced}`;
    expect(detached).toEqual([{ detached: true }]);

    kit.clock.advance(2 * UNATTACHED_KEEP_MS);
    await dueNow();
    await drain();
    for (const id of [replaced, kept, document]) {
      expect(await state(id), id).toEqual({ status: "ready", discarded_us: null, removed_us: null });
      expect(kit.storage.objects.has(`${PRIVATE}/checked/${id}`)).toBe(true);
    }
    // Not one refused by the database's backstop: the job never tried.
    expect(await retentionJobs()).toMatchObject([{ state: "queued", last_error: null, after_ms: RETENTION_EVERY_MS }]);
    expect(await Promise.all(others.map(async (id) => (await state(id))?.status))).toEqual([
      "pending",
      "processing",
      "rejected",
    ]);
  });

  it("is due again at once after a full batch, and in an hour after a short one", async () => {
    await sweepAll();
    const boutique = await newShop();
    const oldest = await plantReady(boutique, nowUs() - DAY_US - 3n * HOUR_US);
    const older = await plantReady(boutique, nowUs() - DAY_US - 2n * HOUR_US);
    const old = await plantReady(boutique, nowUs() - DAY_US - HOUR_US);
    await dueNow();
    const first = await claimJob(deps);
    expect(first?.kind).toBe("upload.retention");
    if (!first) throw new Error("no job");
    expect(await retainUploads(deps, first, 2)).toBe("more");
    expect([(await state(oldest))?.status, (await state(older))?.status, (await state(old))?.status]).toEqual([
      "discarded",
      "discarded",
      "ready",
    ]);
    expect(await retentionJobs()).toMatchObject([{ state: "queued", after_ms: 0 }]);
    const second = await claimJob(deps);
    if (!second) throw new Error("no job");
    expect(await retainUploads(deps, second, 2)).toBe("swept");
    expect(await state(old)).toMatchObject({ status: "discarded", removed_us: nowUs().toString() });
    expect(await retentionJobs()).toMatchObject([{ state: "queued", after_ms: RETENTION_EVERY_MS }]);
  });

  it("leaves an upload discarded when Storage fails to remove its objects, and removes them on the next run", async () => {
    await sweepAll();
    const boutique = await newShop();
    const photo = await plantReady(boutique, nowUs() - DAY_US);
    await dueNow();
    kit.storage.failNext("remove", "unavailable");
    await drain();
    expect(await state(photo)).toEqual({ status: "discarded", discarded_us: nowUs().toString(), removed_us: null });
    expect(objects(photo)).toEqual(["checked", "pending"]);
    const [failed] = await retentionJobs();
    expect(failed).toMatchObject({ state: "queued", last_error: "storage_remove_unavailable" });

    kit.clock.advance(failed?.after_ms ?? 0);
    const calls = kit.storage.calls.length;
    await drain();
    expect(await state(photo)).toMatchObject({ status: "discarded", removed_us: nowUs().toString() });
    expect(objects(photo)).toEqual([]);
    const removal = kit.storage.calls.slice(calls).find((made) => made.operation === "remove");
    expect(removal?.paths).toEqual(expect.arrayContaining([`checked/${photo}`, `pending/${photo}`]));
  });

  it("leaves an upload a command is attaching for the next run, which then finds it attached", async () => {
    await sweepAll();
    const boutique = await newShop();
    const photo = await plantReady(boutique, nowUs() - DAY_US);
    await kit.sql.begin(async (tx) => {
      // As updateBranch's `lockUploads` holds it, then attaches it.
      await tx`SELECT id FROM app.upload WHERE id = ${photo} FOR UPDATE`;
      await dueNow();
      await drain();
      expect(await state(photo)).toMatchObject({ status: "ready" });
      await tx`INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
               VALUES (${photo}, ${boutique.merchantId}, ${boutique.branchId}, 0, ${iso(nowUs())})`;
    });
    kit.clock.advance(RETENTION_EVERY_MS);
    await dueNow();
    await drain();
    expect(await state(photo)).toEqual({ status: "ready", discarded_us: null, removed_us: null });
    expect(objects(photo)).toContain("checked");
  });

  it("makes an attach that waited for its lock answer NOT_FOUND once the upload is discarded", async () => {
    await sweepAll();
    const boutique = await newShop();
    const photo = await plantReady(boutique, nowUs() - DAY_US);
    const version = (await kit.get(`/v1/branches/${boutique.branchId}`, boutique.owner.access)).json<Json>()[
      "version"
    ] as number;
    await dueNow();
    const job = await claimJob(deps);
    if (!job) throw new Error("no job");
    let attach: ReturnType<typeof patchBranch> | undefined;
    // The attach starts while the job holds the upload's lock, and waits for it.
    const paused = pausedAfterLocks(() => {
      attach = patchBranch(kit, boutique.owner.access, boutique.branchId, { photo_upload_ids: [photo] }, version);
    });
    expect(await retainUploads(paused.deps, job)).toBe("swept");
    expect(paused.waited()).toBe(true);
    const answer = await attach;
    expect([answer?.statusCode, answer?.json<Json>()["code"], answer?.json<Json>()["param"]]).toEqual([
      404,
      "NOT_FOUND",
      "photo_upload_ids",
    ]);
    expect(await state(photo)).toMatchObject({ status: "discarded" });
    expect(await kit.sql`SELECT 1 FROM app.branch_photo WHERE upload_id = ${photo}`).toHaveLength(0);
  });

  it("lets only the latest claim set the next run when a lease ran out mid-run, and the files go once", async () => {
    await sweepAll();
    const boutique = await newShop();
    const photo = await plantReady(boutique, nowUs() - DAY_US);
    await dueNow();
    const first = await claimJob(deps);
    kit.clock.advance(LEASE_MS);
    const second = await claimJob(deps);
    if (!first || !second) throw new Error("no job");
    expect([first.kind, second.kind, second.id === first.id, second.crashes]).toEqual([
      "upload.retention",
      "upload.retention",
      true,
      1,
    ]);
    const removals = () => kit.storage.calls.filter((made) => made.paths.includes(`checked/${photo}`)).length;
    expect(await retainUploads(deps, first)).toBe("superseded");
    expect(await state(photo)).toMatchObject({ status: "discarded", removed_us: nowUs().toString() });
    expect(await retainUploads(deps, second)).toBe("swept");
    expect(removals()).toBe(1);
    expect(await retentionJobs()).toMatchObject([{ state: "queued", last_error: null, after_ms: RETENTION_EVERY_MS }]);
  });
});

describe("a discarded upload (FQ40; T7)", () => {
  it("answers NOT_FOUND to its uploader exactly as an id that names nothing, and to every attach", async () => {
    await sweepAll();
    const boutique = await newShop();
    await withPhoto(kit, boutique);
    const photo = await plantReady(boutique, nowUs() - DAY_US);
    const document = await plantReady(boutique, nowUs() - DAY_US, "verification_document");
    await dueNow();
    await drain();
    expect([(await state(photo))?.status, (await state(document))?.status]).toEqual(["discarded", "discarded"]);

    const token = boutique.owner.access;
    const read = await kit.get(`/v1/uploads/${photo}`, token);
    const nothing = await kit.get(`/v1/uploads/${uid("upl")}`, token);
    expect(read.statusCode).toBe(404);
    expect(comparable(read)).toEqual(comparable(nothing));

    const refusal = (answer: typeof read) => [
      answer.statusCode,
      answer.json<Json>()["code"],
      answer.json<Json>()["param"],
    ];
    expect(refusal(await patchBranch(kit, token, boutique.branchId, { photo_upload_ids: [photo] }))).toEqual([
      404,
      "NOT_FOUND",
      "photo_upload_ids",
    ]);
    const created = await call(kit, "POST", `/v1/merchants/${boutique.merchantId}/branches`, token, {
      payload: { name: "Pissy 2", address: "Rue 9", hours: [], zone_id: zoneId, photo_upload_ids: [photo] },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(refusal(created)).toEqual([404, "NOT_FOUND", "photo_upload_ids"]);
    const submitted = await submit(kit, token, boutique.merchantId, {
      documents: [{ kind: "identity_document", upload_id: document }],
    });
    expect(refusal(submitted)).toEqual([404, "NOT_FOUND", "documents"]);
  });

  it("answers a replay of its createUpload STATE_CONFLICT, and its check job only sweeps", async () => {
    await sweepAll();
    const boutique = await newShop();
    const key = randomUUID();
    const body = {
      purpose: "branch_photo",
      content_type: "image/jpeg",
      byte_size: 1000,
      merchant_id: boutique.merchantId,
    };
    const made = await call(kit, "POST", "/v1/uploads", boutique.owner.access, {
      payload: body,
      headers: { "idempotency-key": key },
    });
    expect(made.statusCode).toBe(201);
    const id = made.json<Json>()["upload_id"] as string;
    mine.push(id);
    // The worker's decision, as upload.check writes it.
    const at = iso(nowUs());
    await kit.sql`UPDATE app.upload SET status = 'processing', updated_at = ${at} WHERE id = ${id}`;
    await kit.sql`UPDATE app.upload SET status = 'ready', ready_at = ${at}, ready_byte_size = 900, width = 10,
                  height = 10, updated_at = ${at} WHERE id = ${id}`;
    kit.clock.advance(UNATTACHED_KEEP_MS);
    await dueNow();
    await drain();
    expect(await state(id)).toMatchObject({ status: "discarded" });

    const owner = await kit.signIn(boutique.owner.phone, kit.installation());
    const replay = await call(kit, "POST", "/v1/uploads", owner.access, {
      payload: body,
      headers: { "idempotency-key": key },
    });
    expect([replay.statusCode, replay.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);

    // A check job for it, should one run: it removes the pending object and leaves the upload discarded.
    kit.storage.objects.set(`${PRIVATE}/pending/${id}`, {
      bytes: new Uint8Array([1]),
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
    await kit.sql`
      UPDATE app.job SET state = 'queued', run_at = ${iso(nowUs())}
      WHERE id = (SELECT id FROM app.job WHERE kind = 'upload.check' AND subject_id = ${id} ORDER BY created_at DESC LIMIT 1)`;
    await drain();
    expect(objects(id)).toEqual([]);
    expect(await state(id)).toMatchObject({ status: "discarded" });
  });
});

describe("the database's backstops (FQ40)", () => {
  it("refuses to discard an attached or unready upload, to bring a discarded one back, or to change its facts", async () => {
    await sweepAll();
    const boutique = await newShop();
    const attached = await withPhoto(kit, boutique);
    const pending = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo", {
      status: "pending",
    });
    const gone = await plantReady(boutique, nowUs() - DAY_US);
    await dueNow();
    await drain();
    const at = iso(nowUs());
    await expect(
      kit.sql`UPDATE app.upload SET status = 'discarded', discarded_at = ${at}, updated_at = ${at} WHERE id = ${attached}`,
    ).rejects.toThrow(/an attached upload is never discarded/u);
    await expect(
      kit.sql`UPDATE app.upload SET status = 'discarded', discarded_at = ${at}, updated_at = ${at} WHERE id = ${pending}`,
    ).rejects.toThrow(/only a ready upload is discarded/u);
    await expect(
      kit.sql`UPDATE app.upload SET status = 'ready', discarded_at = NULL, removed_at = NULL WHERE id = ${gone}`,
    ).rejects.toThrow(/a decided upload keeps its status/u);
    await expect(kit.sql`UPDATE app.upload SET width = 11 WHERE id = ${gone}`).rejects.toThrow(
      /keeps its checked copy's facts/u,
    );
    // Its small copy (T52) is such a fact, and only a private photo's, once it's ready.
    const private_ = await plantReady(boutique, nowUs(), "offer_photo");
    await expect(kit.sql`UPDATE app.upload SET small_copy = false WHERE id = ${private_}`).rejects.toThrow(
      /keeps its checked copy's facts/u,
    );
    await expect(kit.sql`UPDATE app.upload SET small_copy = true WHERE id = ${pending}`).rejects.toThrow(
      /upload_small_copy/u,
    );
    await expect(
      kit.sql`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                                ready_byte_size, width, height, small_copy, url_expires_at, created_at, ready_at,
                                updated_at)
        SELECT ${uid("upl")}, merchant_id, uploader_id, 'branch_photo', content_type, byte_size, status, ready_byte_size,
               width, height, true, url_expires_at, created_at, ready_at, updated_at
        FROM app.upload WHERE id = ${private_}`,
    ).rejects.toThrow(/upload_small_copy/u);
    await expect(kit.sql`UPDATE app.upload SET removed_at = ${iso(nowUs() + 1n)} WHERE id = ${gone}`).rejects.toThrow(
      /keeps when it was discarded and removed/u,
    );
    await expect(
      kit.sql`UPDATE app.upload SET status = 'rejected', rejection = 'type' WHERE id = ${attached}`,
    ).rejects.toThrow(/stays ready until it is discarded/u);
    await expect(
      kit.sql`INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
              VALUES (${gone}, ${boutique.merchantId}, ${boutique.branchId}, 1, ${at})`,
    ).rejects.toThrow(/only a ready branch_photo upload is attached/u);
  });
});

describe("the database's backstops for attaches (FQ40)", () => {
  it("refuses an attach that skipped the API's lock and waited for the job's, once the job discarded the upload", async () => {
    await sweepAll();
    const boutique = await newShop();
    const photo = await plantReady(boutique, nowUs() - DAY_US);
    await dueNow();
    const job = await claimJob(deps);
    if (!job) throw new Error("no job");
    let insert: Promise<unknown> | undefined;
    // Straight into the table, as a command that forgot `lockUploads` would.
    const paused = pausedAfterLocks(() => {
      insert = kit.sql`
        INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
        VALUES (${photo}, ${boutique.merchantId}, ${boutique.branchId}, 0, ${iso(nowUs())})`.then(
        () => "attached",
        (error: unknown) => error,
      );
    });
    expect(await retainUploads(paused.deps, job)).toBe("swept");
    expect(paused.waited()).toBe(true);
    expect(String(await insert)).toMatch(/only a ready branch_photo upload is attached/u);
    expect(await state(photo)).toMatchObject({ status: "discarded" });
    expect(await kit.sql`SELECT 1 FROM app.branch_photo WHERE upload_id = ${photo}`).toHaveLength(0);
  });

  it("names in app.upload_in_use every table that attaches an upload, each behind app.attachable_upload", async () => {
    const tables = (
      await kit.sql<{ name: string }[]>`
        SELECT DISTINCT c.conrelid::regclass::text AS name FROM pg_catalog.pg_constraint c
        WHERE c.contype = 'f' AND c.confrelid = 'app.upload'::regclass ORDER BY 1`
    ).map((row) => row.name);
    expect(tables).toEqual(expect.arrayContaining(["app.branch_photo", "app.verification_document"]));
    const [definition] = await kit.sql<{ body: string }[]>`
      SELECT pg_catalog.pg_get_functiondef('app.upload_in_use'::regproc) AS body`;
    // The library's image is made with its upload, in one command, so its guard is its own insert
    // check (db/migrations/0017, `app.keep_catalog_image`): the uploader's own library upload, never a
    // discarded one, read under a share lock as app.attachable_upload reads it. A shop's own details take a
    // ready recording of their branch, read the same way (0108, `app.keep_product_details`).
    const guards: Record<string, string> = {
      "app.catalog_image": "app.keep_catalog_image",
      "app.product_details": "app.keep_product_details",
    };
    const guarded = await kit.sql<{ name: string; guard: string }[]>`
      SELECT t.tgrelid::regclass::text AS name, t.tgfoid::regproc::text AS guard FROM pg_catalog.pg_trigger t
      WHERE t.tgfoid IN ('app.attachable_upload'::regproc, 'app.keep_catalog_image'::regproc,
                         'app.keep_product_details'::regproc)
        AND (t.tgtype & 4) <> 0`;
    for (const table of tables) {
      const guard = guards[table] ?? "app.attachable_upload";
      expect(definition?.body, `${table} in app.upload_in_use`).toContain(`${table} `);
      expect(
        guarded.map((row) => `${row.name} ${row.guard}`),
        `${table} behind ${guard}`,
      ).toContain(`${table} ${guard}`);
    }
  });
});

describe("the worker and the retention job", () => {
  it("makes one open job however often it's asked at once, and a new one after it died", async () => {
    await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                  WHERE kind = 'upload.retention' AND state IN ('queued', 'running')`;
    await Promise.all([ensureRetention(deps), ensureRetention(deps), ensureRetention(deps)]);
    const [made, ...more] = await retentionJobs();
    expect([made?.state, made?.after_ms, more]).toEqual(["queued", 0, []]);
    await kit.sql`UPDATE app.job SET state = 'dead', last_error = 'storage_remove_refused' WHERE id = ${made?.id ?? ""}`;
    await ensureRetention(deps);
    const [again, ...rest] = await retentionJobs();
    expect([again?.id === made?.id, again?.state, rest]).toEqual([false, "queued", []]);
    const [dead] = await kit.sql<{ state: string }[]>`SELECT state FROM app.job WHERE id = ${made?.id ?? ""}`;
    expect(dead?.state).toBe("dead");
  });

  it("is made by the worker when it starts, and a failure to make it is logged and tried again", async () => {
    await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    // Stopped by what it logged, however slow the machine, and by the time only when it never does.
    const until = (enough: (line: Json) => boolean) => {
      const stop = new AbortController();
      const lines: Json[] = [];
      const write = (text: string) => {
        log.write(text);
        const line = JSON.parse(text) as Json;
        lines.push(line);
        if (enough(line)) stop.abort();
      };
      return { lines, log: { write }, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(4_000)]) };
    };
    const made = until((line) => line["kind"] === "upload.retention" && line["outcome"] === "swept");
    await runWorker(deps, made.signal, { log: made.log, idleMs: 10 });
    expect(await retentionJobs()).toMatchObject([{ state: "queued", after_ms: RETENTION_EVERY_MS }]);

    const broken: WorkerDeps = {
      ...deps,
      clock: { ...kit.clock, sample: () => Promise.reject(Object.assign(new Error("down"), { code: "ECONNREFUSED" })) },
    };
    const failed = (line: Json) => line["msg"] === "ensure_failed" && line["look"] === "retention";
    const again = until((line) => failed(line) && again.lines.filter(failed).length === 2);
    await runWorker(broken, again.signal, { log: again.log, idleMs: 10, claimRetryMs: 20 });
    expect(again.lines.filter(failed)).toMatchObject([
      { level: 50, error: "Error:ECONNREFUSED" },
      { level: 50, error: "Error:ECONNREFUSED" },
    ]);
  });

  it("logs a run's outcome by its word, never an upload", () => {
    const runs = logs.map((line) => JSON.parse(line) as Json).filter((line) => line["kind"] === "upload.retention");
    expect(runs.length).toBeGreaterThan(5);
    for (const run of runs) {
      expect(["swept", "more", undefined]).toContain(run["outcome"]);
      for (const id of mine) expect(JSON.stringify(run).includes(id)).toBe(false);
    }
  });
});
