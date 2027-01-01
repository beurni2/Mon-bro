// The worker's `upload.check` job (ADR-010, ADR-024; T1, T14, T24, T55; docs/plans/stage-1-uploads.md
// sections 1 and 2), against Postgres as `monbro_app`, with the fake clock and the fake Storage: a file
// that arrives comes out ready without its metadata, or rejected with its kind, and its original is
// removed either way, and again once its URL has ended; one that never arrives leaves its upload
// pending; a crash after any step ends, on the retry, where an unbroken run would; a check that kills
// the worker is not tried a fourth time; two workers never share a job, and a claim's number fences
// its finish; a failing Storage backs off and never kills a job, a refusing one does; and no log line
// names a URL, a token, a path or an upload.
import { createHash, randomUUID } from "node:crypto";
import {
  fakeEmbedding,
  ARRIVAL_GRACE_MS,
  backoffMs,
  claimJob,
  finishJob,
  imageFacts,
  LEASE_MS,
  MAX_ATTEMPTS,
  MAX_CRASHES,
  PLANTED_PDF,
  PLANTED_TEXTS,
  plantedJpeg,
  plantedPhoto,
  plantedPng,
  runWorker,
  URL_LIFE_US,
  waitJob,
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
const deps: WorkerDeps = {
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  embedding: fakeEmbedding(),
};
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
  // The first tests drain every due job: other files' (their catalog entries' embeddings, for one) would
  // be worked here too, and past 50 the drain gives up.
  await settleOthers();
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

/** The same for a buyer's own request photo. */
async function arrivedOfBuyer(bytes: Uint8Array): Promise<Ticket> {
  const answer = await call(kit, "POST", "/v1/me/uploads", await owner(), {
    payload: { content_type: "image/jpeg", byte_size: bytes.length, purpose: "request_photo" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`worker: the buyer's upload answered ${answer.body}`);
  const ticket = answer.json<Ticket>();
  expect(kit.storage.arrive(ticket.upload_url, bytes, "image/jpeg")).toBe(true);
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
  claims: number;
  attempts: number;
  crashes: number;
  last_error: string | null;
  run_after_ms: number;
}

/** The upload's jobs, newest last, with how long after the clock's time each is due. */
async function jobs(uploadId: string): Promise<JobState[]> {
  const now = kit.clock.peek().epochMicroseconds;
  const rows = await kit.sql<(Omit<JobState, "run_after_ms"> & { run_us: string })[]>`
    SELECT id, state, claims, attempts, crashes, last_error,
           (EXTRACT(EPOCH FROM run_at) * 1000000)::int8::text AS run_us
    FROM app.job WHERE kind = 'upload.check' AND subject_id = ${uploadId}
    ORDER BY created_at, id`;
  return rows.map(({ run_us, ...row }) => ({ ...row, run_after_ms: Number((BigInt(run_us) - now) / 1000n) }));
}

/** How long after its last signing a decided upload's job sweeps its pending object a last time. */
const SWEEP_MS = Number(URL_LIFE_US / 1000n) + ARRIVAL_GRACE_MS;

/**
 * The decided upload's job waits to sweep once its last URL has ended: queued, nothing failed, due
 * when the URL's end and the grace have passed (to the millisecond above).
 */
async function expectSweeping(uploadId: string): Promise<void> {
  const job = (await jobs(uploadId)).at(-1);
  expect(job).toMatchObject({ state: "queued", attempts: 0, crashes: 0, last_error: null });
  const [row] = await kit.sql<{ end_us: string; run_us: string }[]>`
    SELECT (EXTRACT(EPOCH FROM u.url_expires_at) * 1000000)::int8::text AS end_us,
           (EXTRACT(EPOCH FROM j.run_at) * 1000000)::int8::text AS run_us
    FROM app.upload u JOIN app.job j ON j.subject_id = u.id AND j.id = ${job?.id ?? ""}
    WHERE u.id = ${uploadId}`;
  const late = BigInt(row?.run_us ?? "0") - (BigInt(row?.end_us ?? "0") + BigInt(ARRIVAL_GRACE_MS) * 1000n);
  expect(late >= 0n && late < 1000n, `due ${String(late)} µs after the URL's end and grace`).toBe(true);
  expect(job?.run_after_ms).toBeGreaterThan(0);
}

/** Moves the clock past every sweep due, works them, and checks this upload's job is done and its object gone. */
async function sweepDone(uploadId: string): Promise<void> {
  kit.clock.advance(SWEEP_MS);
  await drain();
  expect((await jobs(uploadId)).at(-1)).toMatchObject({ state: "done", last_error: null });
  expect(object(`pending/${uploadId}`)).toBeUndefined();
}

/** Finishes a job claimed by hand. */
async function finishByHand(job: ClaimedJob): Promise<boolean> {
  return kit.sql.begin(async (tx) => finishJob(tx, job, await kit.clock.sample(tx)));
}

/**
 * Leaves every open job done, so a test's claims and failures meet only its own: other files' tests
 * share the database, and their jobs would be claimed here too.
 */
async function settleOthers(): Promise<void> {
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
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
    // The checked copy's SHA-256, from migration 0017 (ADR-046's checksum, kept for every upload).
    const [sum] = await kit.sql<{ checksum: string | null }[]>`
      SELECT checksum FROM app.upload WHERE id = ${ticket.upload_id}`;
    expect(sum?.checksum).toBe(createHash("sha256").update(copy.bytes).digest("hex"));
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
    await expectSweeping(ticket.upload_id);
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

  it("puts a small copy beside each private photo's, whole and upright, at most 640 pixels, with none of its metadata; none for a public photo's or a document (T52)", async () => {
    const [jpeg, png] = [await plantedPhoto(2400, 1600, "jpeg"), await plantedPhoto(300, 900, "png")];
    const offered = await arrived(jpeg, "image/jpeg", "offer_photo");
    const proof = await arrived(png, "image/png", "case_evidence");
    // Taken sideways, 40 by 20 with the phone's note of how it was held: smaller than 640, so not made larger.
    const asked = await arrivedOfBuyer(await plantedJpeg());
    const others = [
      await arrived(await plantedPhoto(1200, 900, "jpeg")),
      await arrived(await plantedJpeg(), "image/jpeg", "verification_document"),
    ];
    await drain();
    const kept = async (id: string) =>
      (await kit.sql<{ small_copy: boolean }[]>`SELECT small_copy FROM app.upload WHERE id = ${id}`)[0]?.small_copy;
    for (const [ticket, width, height] of [
      [offered, 640, 427],
      [proof, 213, 640],
      [asked, 20, 40],
    ] as const) {
      const small = object(`small/${ticket.upload_id}`);
      if (!small) throw new Error("no small copy");
      expect(await imageFacts(small.bytes)).toEqual({
        format: "jpeg",
        width,
        height,
        exif: false,
        xmp: false,
        icc: false,
        iptc: false,
        orientation: undefined,
      });
      for (const text of PLANTED_TEXTS) expect(contains(small.bytes, text), text).toBe(false);
      expect([small.contentType, small.cacheControl]).toEqual(["image/jpeg", "no-store"]);
      expect(await kept(ticket.upload_id)).toBe(true);
    }
    // The upload's own facts stay its checked copy's.
    expect(await upload(offered.upload_id)).toMatchObject({ width: 2400, height: 1600 });
    for (const other of others) {
      expect(await upload(other.upload_id)).toMatchObject({ status: "ready" });
      expect(object(`small/${other.upload_id}`)).toBeUndefined();
      expect(await kept(other.upload_id)).toBe(false);
    }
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
      await expectSweeping(ticket.id);
    }
  });

  it("removes a file put again at its URL after the check, once the URL has ended, and only then is done", async () => {
    const planted = await plantedPng();
    const ticket = await arrived(planted, "image/png");
    await drain();
    const copy = object(`checked/${ticket.upload_id}`);
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    // The URL still works: the phone puts the file again, with its metadata, where nothing checks it.
    expect(kit.storage.arrive(ticket.upload_url, planted, "image/png")).toBe(true);
    kit.clock.advance(SWEEP_MS - 120_000);
    await drain();
    expect(object(`pending/${ticket.upload_id}`)).toBeDefined();
    await expectSweeping(ticket.upload_id);
    kit.clock.advance(120_000);
    await drain();
    expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
    expect((await jobs(ticket.upload_id)).at(-1)).toMatchObject({ state: "done", last_error: null });
    // The checked copy and the decision stay as they were.
    expect(object(`checked/${ticket.upload_id}`)).toBe(copy);
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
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
    expect((await jobs(ticket.upload_id)).map((job) => job.state)).toEqual(["done", "queued"]);
    await sweepDone(ticket.upload_id);
  });

  it("counts the waits between looks from the last signing, so a replay's fresh URL is looked at soon", async () => {
    const key = randomUUID();
    const ticket = await ticketFor({}, key);
    kit.clock.advance(30 * 60_000);
    await drain();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", run_after_ms: 60_000 }]);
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
    await drain();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", run_after_ms: 2000 }]);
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
    await expectSweeping(ticket.upload_id);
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

  it("after a private photo's checked copy was put but not its small one: not ready until both are (T52)", async () => {
    const ticket = await arrived(await plantedJpeg(), "image/jpeg", "offer_photo");
    const put = kit.storage.put.bind(kit.storage);
    kit.storage.put = async (...args) => {
      if (args[1].startsWith("small/")) {
        kit.storage.put = put;
        throw new Error("the process stopped here");
      }
      await put(...args);
    };
    await drain();
    expect(object(`checked/${ticket.upload_id}`)).toBeDefined();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "processing" });
    expect(object(`small/${ticket.upload_id}`)).toBeUndefined();
    kit.clock.advance(backoffMs(1, () => 0));
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    expect(object(`small/${ticket.upload_id}`)).toBeDefined();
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
    await expectSweeping(ticket.upload_id);
  });

  it("names Storage's fault when a processing upload's original has gone", async () => {
    const ticket = await ticketFor();
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${ticket.upload_id}`;
    await drain();
    expect(await jobs(ticket.upload_id)).toMatchObject([{ state: "queued", last_error: "pending_missing" }]);
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "processing" });
  });

  it("checks a file whose check stopped the worker twice, and refuses as unreadable one that stopped it three times", async () => {
    const planted = await plantedPng();
    for (const [stops, status] of [
      [MAX_CRASHES - 1, "ready"],
      [MAX_CRASHES, "rejected"],
    ] as const) {
      await settleOthers();
      const ticket = await arrived(planted, "image/png");
      // The file arrived and is processing; then each claim stops the worker before it ends.
      await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${ticket.upload_id}`;
      for (let stop = 0; stop < stops; stop += 1) {
        expect(await claimJob(deps)).toMatchObject({ subjectId: ticket.upload_id, crashes: stop });
        kit.clock.advance(LEASE_MS);
      }
      await drain();
      const line = logs.map((each) => JSON.parse(each) as Json).at(-1);
      expect(line).toMatchObject({ msg: "done", crashes: stops });
      if (status === "ready") {
        expect(line?.["outcome"]).toBe("ready");
        expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
      } else {
        expect(line?.["outcome"]).toBe("abandoned");
        expect(await upload(ticket.upload_id)).toMatchObject({ status: "rejected", rejection: "unreadable" });
        expect(object(`checked/${ticket.upload_id}`)).toBeUndefined();
      }
      expect(object(`pending/${ticket.upload_id}`)).toBeUndefined();
      await expectSweeping(ticket.upload_id);
    }
  });
});

describe("claims, leases and backoff (T1, T55)", () => {
  it("never gives two workers the same job", async () => {
    await settleOthers();
    const tickets = [await arrived(await plantedPng(), "image/png"), await arrived(await plantedPng(), "image/png")];
    const claims = await Promise.all([claimJob(deps), claimJob(deps), claimJob(deps)]);
    const taken = claims.filter((claim): claim is ClaimedJob => claim !== undefined);
    // Two jobs were due, so three claims at once take each of them once, and the third finds none.
    expect(taken).toHaveLength(2);
    expect(taken.map((claim) => claim.subjectId).sort()).toEqual(tickets.map((ticket) => ticket.upload_id).sort());
    // Leave the claimed jobs to run out their leases, then work them: each a crash, then checked.
    kit.clock.advance(LEASE_MS);
    await drain();
    for (const ticket of tickets) expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
  });

  it("takes apart what concerns someone who's paying, what else asks the partner, what opens a file and what asks a model, each by its hour (T35, F15)", async () => {
    await settleOthers();
    const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
    const due = [
      ["payment.follow", 0],
      ["refund.follow", 5],
      ["payout.follow", 6],
      ["payout_account.check", 4],
      ["statements.fetch", 7],
      ["partner.message", 1],
      ["campaign.place", 3],
      ["campaign.close", 2],
      ["upload.check", 9],
      ["branch_photo.derive", 10],
      ["branch_photo.withdraw", 11],
      ["catalog.embed", 8],
      ["ai.evaluate", 12],
    ] as const;
    for (const [kind, minutes] of due) {
      const at = new Date(now - minutes * 60_000).toISOString();
      await kit.sql`
        INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
        VALUES (${`job_${randomUUID().replaceAll("-", "")}`}, ${kind}, 'nobody', 'queued', 0, 0, 0, ${at}, ${at}, ${at})`;
    }
    const taken = async (which?: "payers" | "askers" | "files" | "models" | "others") => {
      const kinds: string[] = [];
      for (let job = await claimJob(deps, which); job; job = await claimJob(deps, which)) kinds.push(job.kind);
      await kit.sql`UPDATE app.job SET state = 'queued', lease_until = NULL WHERE subject_id = 'nobody'`;
      return kinds;
    };
    expect(await taken("payers")).toEqual(["campaign.close", "partner.message", "payment.follow"]);
    const askers = ["statements.fetch", "payout.follow", "refund.follow", "payout_account.check"];
    expect(await taken("askers")).toEqual(askers);
    expect(await taken("files")).toEqual(["branch_photo.derive", "upload.check"]);
    expect(await taken("models")).toEqual(["ai.evaluate", "catalog.embed"]);
    // A picture taken down waits behind no file.
    expect(await taken("others")).toEqual(["branch_photo.withdraw", "campaign.place"]);
    expect(await taken()).toEqual([
      ...["ai.evaluate", "branch_photo.withdraw", "branch_photo.derive", "upload.check", "catalog.embed"],
      ...askers,
      ...["campaign.place", "campaign.close", "partner.message", "payment.follow"],
    ]);
    await kit.sql`DELETE FROM app.job WHERE subject_id = 'nobody'`;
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
    expect(second).toMatchObject({ id: first.id, claim: first.claim + 1, attempt: 2, crashes: 1 });
    expect(await finishByHand(first)).toBe(false);
    expect((await jobs(ticket.upload_id))[0]).toMatchObject({ state: "running", attempts: 2 });
    if (!second) throw new Error("not claimed again");
    expect(await finishByHand(second)).toBe(true);
  });

  it("fences a finish by the claim's own number, whatever the job's attempts did meanwhile", async () => {
    await settleOthers();
    const ticket = await ticketFor();
    const first = await claimJob(deps);
    if (first?.subjectId !== ticket.upload_id) throw new Error("another job was due");
    // Its lease runs out; the next claim waits for the file, which starts the attempts over; a third
    // claim has the first's attempt number again, but not its claim.
    kit.clock.advance(LEASE_MS);
    const second = await claimJob(deps);
    if (!second) throw new Error("not claimed again");
    expect(await kit.sql.begin(async (tx) => waitJob(tx, second, await kit.clock.sample(tx), 0))).toBe(true);
    const third = await claimJob(deps);
    expect(third).toMatchObject({ id: first.id, attempt: first.attempt, claim: first.claim + 2, crashes: 0 });
    expect(await finishByHand(first)).toBe(false);
    expect(await finishByHand(second)).toBe(false);
    expect((await jobs(ticket.upload_id))[0]).toMatchObject({ state: "running" });
    if (!third) throw new Error("no third claim");
    expect(await finishByHand(third)).toBe(true);
  });

  it("takes a running job from its claim when a replay makes it due, so the worker looks again at once", async () => {
    await settleOthers();
    const key = randomUUID();
    const ticket = await ticketFor({}, key);
    const first = await claimJob(deps);
    if (first?.subjectId !== ticket.upload_id) throw new Error("another job was due");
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
    expect(await jobs(ticket.upload_id)).toMatchObject([
      { state: "queued", claims: first.claim + 1, attempts: 0, crashes: 0, run_after_ms: 0 },
    ]);
    // The first claim's wait is refused; the next claim is a fresh one, not a crash.
    expect(await kit.sql.begin(async (tx) => waitJob(tx, first, await kit.clock.sample(tx), 60_000))).toBe(false);
    expect(await claimJob(deps)).toMatchObject({ id: first.id, claim: first.claim + 2, attempt: 1, crashes: 0 });
  });

  it("backs off while Storage is out of reach, doubling to at most ten minutes, and never kills the job", async () => {
    await settleOthers();
    const ticket = await arrived(await plantedPng(), "image/png");
    const failures = MAX_ATTEMPTS + 2;
    kit.storage.failNext("read", "unavailable", failures);
    const waits: number[] = [];
    for (let attempt = 1; attempt <= failures; attempt += 1) {
      await drain();
      const [job] = await jobs(ticket.upload_id);
      expect(job).toMatchObject({ state: "queued", attempts: attempt, last_error: "storage_read_unavailable" });
      waits.push(job?.run_after_ms ?? 0);
      kit.clock.advance(job?.run_after_ms ?? 0);
    }
    expect(waits).toEqual([
      5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 320_000, 600_000, 600_000, 600_000, 600_000, 600_000,
    ]);
    // Storage answers again: the file is checked.
    await drain();
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    await expectSweeping(ticket.upload_id);
  });

  it("backs off while Storage refuses, then the job is dead after its tries", async () => {
    await settleOthers();
    const ticket = await arrived(await plantedPng(), "image/png");
    kit.storage.failNext("read", "refused", MAX_ATTEMPTS);
    const waits: number[] = [];
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      await drain();
      const [job] = await jobs(ticket.upload_id);
      expect(job).toMatchObject({ attempts: attempt, last_error: "storage_read_refused" });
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
    expect(dead).toMatchObject({ level: 50, msg: "failed", kind: "upload.check", failure: "storage_read_refused" });
  });

  it("goes on with the rest while it reads a file, and has a place for each kind of work", async () => {
    await settleOthers();
    const ticket = await arrived(await plantedPng(), "image/png");
    const at = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    const kinds = ["payment.follow", "refund.follow", "catalog.embed", "reservation.lapse"] as const;
    const waiting = new Map<string, string>(kinds.map((kind) => [`job_${randomUUID().replaceAll("-", "")}`, kind]));
    for (const [id, kind] of waiting)
      await kit.sql`
        INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
        VALUES (${id}, ${kind}, 'nobody', 'queued', 0, 0, 0, ${at}, ${at}, ${at})`;
    // Storage answers once all the others have been done, whatever became of them.
    const others = Promise.withResolvers<undefined>();
    kit.storage.beforeCall = () => others.promise;
    const write = (line: string) => {
      log.write(line);
      waiting.delete(String((JSON.parse(line) as Json)["job"]));
      if (waiting.size === 0) others.resolve(undefined);
    };
    const stop = new AbortController();
    const working = runWorker(deps, stop.signal, { log: { write }, idleMs: 10 });
    await others.promise;
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "pending" });
    stop.abort();
    await working;
    expect(await upload(ticket.upload_id)).toMatchObject({ status: "ready" });
    await kit.sql`DELETE FROM app.job WHERE subject_id = 'nobody'`;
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
    await expectSweeping(ticket.upload_id);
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
          [
            "level",
            "time",
            "msg",
            "kind",
            "job",
            "attempt",
            "crashes",
            "outcome",
            "failure",
            "error",
            "state",
            "ms",
          ].includes(key),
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
