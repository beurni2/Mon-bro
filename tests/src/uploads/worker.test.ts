// The worker's `upload.check` job (ADR-010, ADR-024; T1, T14, T24, T55; docs/plans/stage-1-uploads.md
// sections 1 and 2), against Postgres as `monbro_app`, with the fake clock and the fake Storage: a file
// that arrives comes out ready without its metadata, or rejected with its kind, and its original is
// removed either way; one that never arrives leaves its upload pending; a crash after any step ends,
// on the retry, where an unbroken run would; two workers never share a job; a failing Storage backs
// off, then the job is dead; and no log line names a URL, a token, a path or an upload.
import { randomUUID } from "node:crypto";
import {
  ARRIVAL_GRACE_MS,
  backoffMs,
  claimJob,
  finishJob,
  imageFacts,
  LEASE_MS,
  MAX_ATTEMPTS,
  PLANTED_PDF,
  PLANTED_TEXTS,
  plantedJpeg,
  plantedPng,
  runWorker,
  workOnce,
  type ClaimedJob,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, Places } from "../geography/places.ts";
import { shop, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const logs: string[] = [];
const log = { write: (line: string) => void logs.push(line) };
const deps: WorkerDeps = { sql: kit.sql, clock: kit.clock, storage: kit.storage };
let boutique: Shop;
let ownerAccess = "";
let signedAt = 0n;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Dapoya ${tag}`);
  const riz = await places.category(true, undefined, `Riz ${tag}`);
  boutique = await shop(kit, zone.id, [riz.id]);
  ownerAccess = boutique.owner.access;
  signedAt = kit.clock.peek().epochMicroseconds;
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});
beforeEach(() => {
  kit.storage.beforeCall = undefined;
});

const PRIVATE = "monbro-private";

interface Ticket {
  upload_id: string;
  upload_url: string;
}

/** The owner's access token, signed in again once the clock has moved past its life. */
async function owner(): Promise<string> {
  const now = kit.clock.peek().epochMicroseconds;
  if (ownerAccess === "" || now - signedAt > 10n * 60_000_000n) {
    ownerAccess = (await kit.signIn(boutique.owner.phone, kit.installation())).access;
    signedAt = kit.clock.peek().epochMicroseconds;
  }
  return ownerAccess;
}

/** A new upload's ticket, as the owner asks for it. */
async function ticketFor(overrides: Json = {}, key: string = randomUUID()): Promise<Ticket> {
  const answer = await call(kit, "POST", "/v1/uploads", await owner(), {
    payload: {
      purpose: "branch_photo",
      content_type: "image/jpeg",
      byte_size: 1000,
      merchant_id: boutique.merchantId,
      ...overrides,
    },
    headers: { "idempotency-key": key },
  });
  expect(answer.statusCode).toBe(201);
  return answer.json<Ticket>();
}

/** A new upload whose file has arrived at its URL, as the phone sends it. */
async function arrived(bytes: Uint8Array, contentType = "image/jpeg", purpose = "branch_photo"): Promise<Ticket> {
  const ticket = await ticketFor({ content_type: contentType, byte_size: bytes.length, purpose });
  expect(kit.storage.arrive(ticket.upload_url, bytes, contentType)).toBe(true);
  return ticket;
}

/** Works every due job until none is due at the clock's time (at most 50). */
async function drain(): Promise<void> {
  for (let index = 0; index < 50; index += 1) {
    if ((await workOnce(deps, { log, random: () => 0 })) === "idle") return;
  }
  throw new Error("drain: still working after 50 jobs");
}

interface UploadState {
  status: string;
  rejection: string | null;
  ready_byte_size: number | null;
  width: number | null;
  height: number | null;
}

async function upload(id: string): Promise<UploadState | undefined> {
  const [row] = await kit.sql<UploadState[]>`
    SELECT status, rejection, ready_byte_size, width, height FROM app.upload WHERE id = ${id}`;
  return row;
}

interface JobState {
  id: string;
  state: string;
  attempts: number;
  last_error: string | null;
  run_after_ms: number;
}

/** The upload's jobs, newest last, with how long after the clock's time each is due. */
async function jobs(uploadId: string): Promise<JobState[]> {
  const now = kit.clock.peek().epochMicroseconds;
  const rows = await kit.sql<(Omit<JobState, "run_after_ms"> & { run_us: string })[]>`
    SELECT id, state, attempts, last_error, (EXTRACT(EPOCH FROM run_at) * 1000000)::int8::text AS run_us
    FROM app.job WHERE kind = 'upload.check' AND subject_id = ${uploadId}
    ORDER BY created_at, id`;
  return rows.map(({ run_us, ...row }) => ({ ...row, run_after_ms: Number((BigInt(run_us) - now) / 1000n) }));
}

/** Finishes a job claimed by hand. */
async function finishByHand(job: ClaimedJob): Promise<boolean> {
  return kit.sql.begin(async (tx) => finishJob(tx, job, await kit.clock.sample(tx)));
}

/** Leaves the open jobs of this file's earlier uploads done, so a test's claims and failures meet only its own. */
async function settleOthers(): Promise<void> {
  await kit.sql`
    UPDATE app.job SET state = 'done', lease_until = NULL
    WHERE state IN ('queued', 'running')
      AND subject_id IN (SELECT id FROM app.upload WHERE merchant_id = ${boutique.merchantId})`;
}

const object = (path: string) => kit.storage.objects.get(`${PRIVATE}/${path}`);
const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

describe("the upload.check job (T14)", () => {
  it("puts an upright copy of a JPEG without its camera, location, author or XMP, then removes the original", async () => {
    const planted = await plantedJpeg();
    const ticket = await arrived(planted);
    await drain();
    const state = await upload(ticket.upload_id);
    const copy = object(`checked/${ticket.upload_id}`);
    if (!copy) throw new Error("no checked copy");
    expect(state).toEqual({
      status: "ready",
      rejection: null,
      ready_byte_size: copy.bytes.length,
      width: 20,
      height: 40,
    });
    for (const text of PLANTED_TEXTS) expect(contains(copy.bytes, text), text).toBe(false);
    expect(await imageFacts(copy.bytes)).toEqual({
      format: "jpeg",
      width: 20,
      height: 40,
      exif: false,
      xmp: false,
      icc: false,
      iptc: false,
      orientation: undefined,
    });
    expect(copy.contentType).toBe("image/jpeg");
    expect(copy.cacheControl).toBe("no-store");
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "done", last_error: null }]);
    const shown = (await call(kit, "GET", `/v1/uploads/${ticket.upload_id}`, await owner())).json<Json>();
    expect(shown["status"]).toBe("ready");
    expect(typeof shown["ready_at"]).toBe("string");
  });

  it("writes a PNG again as a PNG without its EXIF, and keeps a verification document's PDF as it came", async () => {
    const png = await arrived(await plantedPng(), "image/png");
    const pdf = await arrived(PLANTED_PDF, "application/pdf", "verification_document");
    await drain();
    const pngCopy = object(`checked/${png.upload_id}`);
    if (!pngCopy) throw new Error("no checked PNG");
    expect(contains(pngCopy.bytes, "PlantedPngCamera")).toBe(false);
    expect((await imageFacts(pngCopy.bytes)).format).toBe("png");
    expect(await upload(pdf.upload_id)).toEqual({
      status: "ready",
      rejection: null,
      ready_byte_size: PLANTED_PDF.length,
      width: null,
      height: null,
    });
    expect(object(`checked/${pdf.upload_id}`)?.bytes).toEqual(PLANTED_PDF);
    expect(object(`pending/${png.upload_id}`)).toBeUndefined();
    expect(object(`pending/${pdf.upload_id}`)).toBeUndefined();
  });

  it("rejects another size, another type, a cut file and a file too large, with their kinds, and removes each", async () => {
    const jpeg = await plantedJpeg();
    const cases: { bytes: Uint8Array; declared: number; contentType: string; rejection: string }[] = [
      { bytes: jpeg, declared: jpeg.length + 10, contentType: "image/jpeg", rejection: "size" },
      { bytes: await plantedPng(), declared: 0, contentType: "image/jpeg", rejection: "type" },
      {
        bytes: jpeg.subarray(0, Math.floor(jpeg.length / 2)),
        declared: 0,
        contentType: "image/jpeg",
        rejection: "unreadable",
      },
      { bytes: new Uint8Array(jpeg.length + 2), declared: jpeg.length, contentType: "image/jpeg", rejection: "size" },
    ];
    const tickets: { id: string; rejection: string }[] = [];
    for (const each of cases) {
      const declared = each.declared || each.bytes.length;
      const ticket = await ticketFor({ content_type: each.contentType, byte_size: declared });
      expect(kit.storage.arrive(ticket.upload_url, each.bytes, each.contentType)).toBe(true);
      tickets.push({ id: ticket.upload_id, rejection: each.rejection });
    }
    await drain();
    for (const ticket of tickets) {
      expect(await upload(ticket.id)).toMatchObject({ status: "rejected", rejection: ticket.rejection });
      expect(object(`pending/${ticket.id}`)).toBeUndefined();
      expect(object(`checked/${ticket.id}`)).toBeUndefined();
      expect(await jobs(ticket.id)).toMatchObject([{ state: "done" }]);
    }
  });

  it("looks again for a file not yet there, more slowly as it waits, and leaves it pending once its URL has ended", async () => {
    const key = randomUUID();
    const ticket = await ticketFor({}, key);
    await drain();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", attempts: 0, run_after_ms: 2000 }]);
    kit.clock.advance(30 * 60_000);
    await drain();
    // Half an hour old: a look a minute later (a thirtieth of its age, at most a minute).
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", run_after_ms: 60_000 }]);
    // The URL's end (two hours less two minutes), then the grace for the clocks.
    kit.clock.advance((7200 - 120) * 1000 - 30 * 60_000 + ARRIVAL_GRACE_MS + 1000);
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "pending" });
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "done", last_error: null }]);
    // A replay of the same key signs a fresh URL and makes it due again: the file then arrives.
    const again = await call(kit, "POST", "/v1/uploads", await owner(), {
      payload: {
        purpose: "branch_photo",
        content_type: "image/jpeg",
        byte_size: 1000,
        merchant_id: boutique.merchantId,
      },
      headers: { "idempotency-key": key },
    });
    expect(again.statusCode).toBe(201);
    const jpeg = await plantedJpeg();
    // The declared size was 1 000 bytes, so this file is rejected for its size: what matters is the check ran.
    expect(kit.storage.arrive(again.json<Ticket>().upload_url, jpeg, "image/jpeg")).toBe(true);
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "rejected", rejection: "size" });
    expect((await jobs(ticket.upload_id)).map((job) => job.state)).toEqual(["done", "done"]);
  });

  it("finishes a job whose upload is gone", async () => {
    const ticket = await ticketFor();
    await kit.sql.begin(async (tx) => {
      await tx`UPDATE app.job SET subject_id = ${`upl_${"z".repeat(22)}`} WHERE subject_id = ${ticket.upload_id}`;
    });
    const [job] = await kit.sql<{ id: string }[]>`SELECT id FROM app.job WHERE subject_id = ${`upl_${"z".repeat(22)}`}`;
    await drain();
    const [after] = await kit.sql<{ state: string }[]>`SELECT state FROM app.job WHERE id = ${job?.id ?? ""}`;
    expect(after?.state).toBe("done");
    await kit.sql`DELETE FROM app.job WHERE id = ${job?.id ?? ""}`;
  });
});

describe("a retry after a crash ends where an unbroken run would (T55)", () => {
  it("after Storage failed to put the copy: due again after its backoff, then ready", async () => {
    const ticket = await arrived(await plantedJpeg());
    kit.storage.failNext("put", "unavailable");
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "processing" });
    expect(await jobs(ticket.upload_id)).toMatchObject([
      { state: "queued", attempts: 1, last_error: "storage_put_unavailable", run_after_ms: backoffMs(1, () => 0) },
    ]);
    kit.clock.advance(backoffMs(1, () => 0));
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "done", last_error: null }]);
  });

  it("after the copy was put but before the upload was marked ready: put again, then ready", async () => {
    const ticket = await arrived(await plantedJpeg());
    const put = kit.storage.put.bind(kit.storage);
    kit.storage.put = async (...args) => {
      await put(...args);
      kit.storage.put = put;
      throw new Error("the process stopped here");
    };
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "processing" });
    expect(object(`checked/${ticket.upload_id}`)).toBeDefined();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", last_error: "unexpected" }]);
    kit.clock.advance(backoffMs(1, () => 0));
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
  });

  it("after the upload was decided but before the original was removed: removed, then done", async () => {
    const ticket = await arrived(await plantedPng(), "image/png");
    kit.storage.failNext("remove", "unavailable");
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    expect(object(`pending/${ticket.upload_id}`)).toBeDefined();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", last_error: "storage_remove_unavailable" }]);
    kit.clock.advance(backoffMs(1, () => 0));
    await drain();
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "done" }]);
  });

  it("names Storage's fault when a processing upload's original has gone", async () => {
    const ticket = await ticketFor();
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${ticket.upload_id}`;
    await drain();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", last_error: "pending_missing" }]);
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "processing" });
  });
});

describe("claims, leases and backoff (T1, T55)", () => {
  it("never gives two workers the same job", async () => {
    await settleOthers();
    const tickets = [await arrived(await plantedPng(), "image/png"), await arrived(await plantedPng(), "image/png")];
    const claims = await Promise.all([claimJob(deps), claimJob(deps), claimJob(deps)]);
    const taken = claims.filter((claim): claim is ClaimedJob => claim !== undefined);
    expect(new Set(taken.map((claim) => claim.id)).size).toBe(taken.length);
    for (const ticket of tickets) {
      expect(taken.filter((claim) => claim.subjectId === ticket.upload_id).length).toBeLessThanOrEqual(1);
    }
    // Leave the claimed jobs to run out their leases, then work them.
    kit.clock.advance(LEASE_MS);
    await drain();
    for (const ticket of tickets) expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
  });

  it("gives a job whose lease ran out to the next claim, and refuses the first claim's finish", async () => {
    await settleOthers();
    const ticket = await ticketFor();
    const first = await claimJob(deps);
    if (first?.subjectId !== ticket.upload_id) throw new Error("another job was due");
    expect((await jobs(ticket.upload_id))[0]).toMatchObject({ state: "running", attempts: 1 });
    kit.clock.advance(LEASE_MS - 1000);
    expect((await claimJob(deps))?.id).not.toBe(first.id);
    kit.clock.advance(1000);
    const second = await claimJob(deps);
    expect(second).toMatchObject({ id: first.id, attempt: 2 });
    expect(await finishByHand(first)).toBe(false);
    expect((await jobs(ticket.upload_id))[0]).toMatchObject({ state: "running", attempts: 2 });
    if (!second) throw new Error("not claimed again");
    expect(await finishByHand(second)).toBe(true);
  });

  it("backs off while Storage is unavailable, doubling to at most ten minutes, then the job is dead", async () => {
    await settleOthers();
    const ticket = await arrived(await plantedPng(), "image/png");
    kit.storage.failNext("read", "unavailable", MAX_ATTEMPTS);
    const waits: number[] = [];
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      await drain();
      const [job] = await jobs(ticket.upload_id);
      expect(job).toMatchObject({ attempts: attempt, last_error: "storage_read_unavailable" });
      if (attempt < MAX_ATTEMPTS) {
        expect(job?.state).toBe("queued");
        waits.push(job?.run_after_ms ?? 0);
        kit.clock.advance(job?.run_after_ms ?? 0);
      } else {
        expect(job?.state).toBe("dead");
      }
    }
    expect(waits).toEqual([5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 320_000, 600_000, 600_000]);
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "pending" });
    const dead = logs.map((line) => JSON.parse(line) as Json).find((line) => line["state"] === "dead");
    expect(dead).toMatchObject({ level: 50, msg: "failed", kind: "upload.check", failure: "storage_read_unavailable" });
  });

  it("finishes the job in hand when told to stop, then stops", async () => {
    await settleOthers();
    const ticket = await arrived(await plantedPng(), "image/png");
    const stop = new AbortController();
    // Told to stop at its first call to Storage, the read of the file.
    kit.storage.beforeCall = () => {
      stop.abort();
    };
    await runWorker(deps, stop.signal, { log, idleMs: 10 });
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "done" }]);
    expect(logs.slice(-2).map((line) => (JSON.parse(line) as Json)["msg"])).toEqual(["done", "stopped"]);
  });
});

describe("the worker's log lines (ADR-022; T13, T57)", () => {
  it("are JSON naming the job, never a URL, a token, a path, an upload or a planted text", async () => {
    expect(logs.length).toBeGreaterThan(10);
    const uploads = await kit.sql<
      { id: string }[]
    >`SELECT id FROM app.upload WHERE merchant_id = ${boutique.merchantId}`;
    for (const line of logs) {
      const parsed = JSON.parse(line) as Json;
      expect(
        Object.keys(parsed).every((key) =>
          ["level", "time", "msg", "kind", "job", "attempt", "outcome", "failure", "error", "state", "ms"].includes(
            key,
          ),
        ),
        line,
      ).toBe(true);
      for (const text of [
        "storage.invalid",
        "token",
        "pending/",
        "checked/",
        "monbro-private",
        "sb_secret",
        ...PLANTED_TEXTS,
      ]) {
        expect(line.includes(text), `${text} in ${line}`).toBe(false);
      }
      for (const { id } of uploads) expect(line.includes(id), line).toBe(false);
    }
  });
});
