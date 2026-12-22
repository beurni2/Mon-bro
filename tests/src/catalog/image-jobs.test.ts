// The worker's two jobs for the photo library (ADR-046; cat §4.2, §4.3; T1, T24, T55, T71;
// services/api/src/catalog-image-jobs.ts), against Postgres as `monbro_app`, with the fake clock and
// the fake Storage, on images planted as Studio's commands leave them (the commands themselves are
// tested in images.test.ts): an approved image's four squares are put in the public bucket at their versioned
// paths, with a long cache, and recorded without moving Studio's version; one revoked before or while
// they're made has them withdrawn instead; a revoked image's withdrawal removes every square and
// keeps the private original; a lost original fails the job by its kind, never a path; no log line
// names an image, a path or a URL.
import { createHash } from "node:crypto";
import {
  fakeEmbedding,
  fakeLanguage,
  derivativePath,
  imageFacts,
  jobDue,
  MAX_ATTEMPTS,
  plantedPhoto,
  PUBLIC_CACHE_CONTROL,
  SQUARE_SIDES,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit } from "../identity/kit.ts";
import { buyer } from "../geography/places.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const logs: string[] = [];
const log = { write: (line: string) => void logs.push(line) };
const deps: WorkerDeps = {
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  language: fakeLanguage(),
  embedding: fakeEmbedding(),
};
let operator = "";

beforeAll(async () => {
  // Any account stands for the uploader here: the operations check the Studio role.
  operator = (await buyer(kit)).id;
});
afterAll(async () => {
  await kit.close();
});
beforeEach(async () => {
  kit.storage.beforeCall = undefined;
  // Other files' jobs share the database: this file's claims meet only its own.
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
});

const PRIVATE = "monbro-private";
const PUBLIC = "monbro-public";

const now = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

/** A library image whose file was checked, as createStudioCatalogUpload and the worker leave it; its ids. */
async function checkedImage(): Promise<{ image: string; upload: string; original: Uint8Array }> {
  const photo = await plantedPhoto(800, 600, "jpeg");
  const upload = randomId("upl");
  const image = randomId("img");
  const at = now();
  const checksum = createHash("sha256").update(photo).digest("hex");
  await kit.sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                              width, height, checksum, url_expires_at, created_at, ready_at, updated_at)
      VALUES (${upload}, NULL, ${operator}, 'catalog_image', 'image/jpeg', ${photo.length}, 'ready', ${photo.length},
              800, 600, ${checksum}, ${at}::timestamptz + interval '15 minutes', ${at}, ${at}, ${at})`;
    await tx`
      INSERT INTO app.catalog_image (id, upload_id, derivatives, sides, uploaded_by, version, created_at, updated_at)
      VALUES (${image}, ${upload}, 0, '{}', ${operator}, 1, ${at}, ${at})`;
  });
  kit.storage.objects.set(`${PRIVATE}/checked/${upload}`, {
    bytes: photo,
    contentType: "image/jpeg",
    cacheControl: "no-store",
  });
  return { image, upload, original: photo };
}

/** Studio's approval, as decideCatalogImage writes it, with its derive job. */
async function approve(image: string): Promise<void> {
  kit.clock.advance(1_000);
  await kit.sql.begin(async (tx) => {
    await tx`
      UPDATE app.catalog_image
      SET decision = 'approved', kind = 'representative', rights_basis = 'owned', source = 'Photo de Mon Bro',
          alt_text = 'Sac de riz de 25 kg', approved_by = ${operator}, approved_at = ${now()}, decided_by = ${operator},
          decided_at = ${now()}, version = version + 1, updated_at = ${now()}
      WHERE id = ${image}`;
    await jobDue(tx, "catalog_image.derive", image, randomId("job"), await kit.clock.sample(tx));
  });
}

/** Studio's revocation, as revokeCatalogImage writes it, with its withdraw job. */
async function revoke(image: string): Promise<void> {
  kit.clock.advance(1_000);
  await kit.sql.begin(async (tx) => {
    await tx`
      UPDATE app.catalog_image
      SET decision = 'revoked', reason = 'Droits retirés par le photographe', decided_by = ${operator},
          decided_at = ${now()}, version = version + 1, updated_at = ${now()}
      WHERE id = ${image}`;
    await jobDue(tx, "catalog_image.withdraw", image, randomId("job"), await kit.clock.sample(tx));
  });
}

async function drain(): Promise<void> {
  for (let index = 0; index < 20; index += 1) {
    if ((await workOnce(deps, { log, random: () => 0 })) === "idle") return;
  }
  throw new Error("drain: still working after 20 jobs");
}

async function record(image: string) {
  const [row] = await kit.sql<{ decision: string; derivatives: number; sides: number[]; version: number }[]>`
    SELECT decision, derivatives, sides, version FROM app.catalog_image WHERE id = ${image}`;
  return row;
}

async function jobsOf(image: string) {
  return kit.sql<{ kind: string; state: string; last_error: string | null }[]>`
    SELECT kind, state, last_error FROM app.job WHERE subject_id = ${image} ORDER BY created_at, id`;
}

const squaresOf = (image: string) =>
  [...kit.storage.objects.keys()].filter((name) => name.startsWith(`${PUBLIC}/catalog/${image}/`)).sort();

describe("the catalog_image.derive job (ADR-046)", () => {
  it("puts an approved image's four squares at their versioned public paths, then records them, keeping Studio's version", async () => {
    const { image, upload } = await checkedImage();
    await approve(image);
    await drain();
    expect(await record(image)).toEqual({ decision: "approved", derivatives: 1, sides: [...SQUARE_SIDES], version: 2 });
    expect(squaresOf(image)).toEqual(SQUARE_SIDES.map((side) => `${PUBLIC}/${derivativePath(image, 1, side)}`).sort());
    for (const side of SQUARE_SIDES) {
      const square = kit.storage.objects.get(`${PUBLIC}/catalog/${image}/1/${String(side)}.jpg`);
      if (!square) throw new Error(`no ${String(side)}`);
      expect(square.contentType).toBe("image/jpeg");
      expect(square.cacheControl).toBe(PUBLIC_CACHE_CONTROL);
      expect(await imageFacts(square.bytes)).toMatchObject({ format: "jpeg", width: side, height: side, exif: false });
    }
    expect(await jobsOf(image)).toEqual([{ kind: "catalog_image.derive", state: "done", last_error: null }]);
    // The original stays private, as it was.
    expect(kit.storage.objects.get(`${PRIVATE}/checked/${upload}`)?.cacheControl).toBe("no-store");
    // Asked again, it has its squares: nothing is put.
    const puts = kit.storage.calls.filter((made) => made.operation === "put").length;
    await kit.sql.begin(async (tx) =>
      jobDue(tx, "catalog_image.derive", image, randomId("job"), await kit.clock.sample(tx)),
    );
    await drain();
    expect(kit.storage.calls.filter((made) => made.operation === "put")).toHaveLength(puts);
    expect((await record(image))?.derivatives).toBe(1);
  });

  it("withdraws again when the image was revoked, and withdrawn, while its squares were being put", async () => {
    const { image } = await checkedImage();
    await approve(image);
    let revoked = false;
    // After the first square is put: Studio revokes, and the withdrawal runs at once, before the other
    // three land; only the derive job's own check at its record can catch those.
    kit.storage.beforeCall = async () => {
      const put = kit.storage.calls.at(-1)?.operation === "put";
      if (!revoked && put) {
        revoked = true;
        await revoke(image);
        expect(await workOnce(deps, { log, random: () => 0 })).toBe("worked");
      }
    };
    await drain();
    kit.storage.beforeCall = undefined;
    expect(revoked).toBe(true);
    // Not recorded: a revoked image's count never moves; the squares put meanwhile are gone.
    expect(await record(image)).toMatchObject({ decision: "revoked", derivatives: 0, sides: [] });
    expect(squaresOf(image)).toEqual([]);
    expect((await jobsOf(image)).map((job) => `${job.kind} ${job.state}`)).toEqual([
      "catalog_image.derive done",
      "catalog_image.withdraw done",
      "catalog_image.withdraw done",
    ]);
  });

  it("makes nothing for an image revoked before it ran, and queues the withdrawal", async () => {
    const { image } = await checkedImage();
    await approve(image);
    await revoke(image);
    await kit.sql`UPDATE app.job SET state = 'done' WHERE kind = 'catalog_image.withdraw' AND subject_id = ${image}`;
    await drain();
    expect(kit.storage.calls.some((made) => made.operation === "put" && made.paths[0]?.includes(image))).toBe(false);
    expect((await jobsOf(image)).map((job) => `${job.kind} ${job.state}`)).toEqual([
      "catalog_image.derive done",
      "catalog_image.withdraw done",
      "catalog_image.withdraw done",
    ]);
  });

  it("fails by its kind when the original is lost, naming no image, path or URL", async () => {
    const { image, upload } = await checkedImage();
    kit.storage.objects.delete(`${PRIVATE}/checked/${upload}`);
    logs.length = 0;
    await approve(image);
    await drain();
    expect(await jobsOf(image)).toEqual([
      { kind: "catalog_image.derive", state: "queued", last_error: "original_missing" },
    ]);
    expect((await record(image))?.derivatives).toBe(0);
    const failed = logs
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((line) => line["msg"] === "failed");
    expect(failed).toMatchObject({ kind: "catalog_image.derive", failure: "original_missing", state: "queued" });
    for (const line of logs) {
      expect(line).not.toContain(image);
      expect(line).not.toContain(upload);
      expect(line).not.toContain("catalog/");
      expect(line).not.toContain("https://");
    }
  });
});

describe("the catalog_image.derive job's original (ADR-046)", () => {
  it("makes nothing from an original that isn't the bytes the check recorded", async () => {
    const { image, upload, original } = await checkedImage();
    const changed = new Uint8Array(original);
    changed[changed.length - 3] = (changed[changed.length - 3] ?? 0) ^ 0xff;
    kit.storage.objects.set(`${PRIVATE}/checked/${upload}`, {
      bytes: changed,
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
    await approve(image);
    await drain();
    expect(await jobsOf(image)).toEqual([
      { kind: "catalog_image.derive", state: "queued", last_error: "original_changed" },
    ]);
    expect(squaresOf(image)).toEqual([]);
    expect((await record(image))?.derivatives).toBe(0);
  });
});

describe("the catalog_image.withdraw job (ADR-046)", () => {
  it("removes a revoked image's squares and keeps its private original", async () => {
    const { image, upload, original } = await checkedImage();
    await approve(image);
    await drain();
    expect(squaresOf(image)).toHaveLength(4);
    await revoke(image);
    await drain();
    expect(squaresOf(image)).toEqual([]);
    expect(kit.storage.objects.get(`${PRIVATE}/checked/${upload}`)?.bytes).toEqual(original);
    // It asked Storage to remove every number made and the next.
    const removal = kit.storage.calls.filter((made) => made.operation === "remove" && made.bucket === PUBLIC).at(-1);
    expect(removal?.paths).toEqual(
      [1, 2].flatMap((number) => SQUARE_SIDES.map((side) => derivativePath(image, number, side))),
    );
    expect(await record(image)).toMatchObject({ decision: "revoked", derivatives: 1 });
  });

  it("leaves an image that isn't revoked as it is", async () => {
    const { image } = await checkedImage();
    await approve(image);
    await drain();
    await kit.sql.begin(async (tx) =>
      jobDue(tx, "catalog_image.withdraw", image, randomId("job"), await kit.clock.sample(tx)),
    );
    await drain();
    expect(squaresOf(image)).toHaveLength(4);
  });

  it("tries again when Storage fails, and never kills the job for it", async () => {
    const { image } = await checkedImage();
    await approve(image);
    await drain();
    await revoke(image);
    kit.storage.failNext("remove", "unavailable");
    await drain();
    expect((await jobsOf(image)).at(-1)).toEqual({
      kind: "catalog_image.withdraw",
      state: "queued",
      last_error: "storage_remove_unavailable",
    });
    expect(squaresOf(image)).toHaveLength(4);
    kit.clock.advance(700_000);
    await drain();
    expect(squaresOf(image)).toEqual([]);
    expect((await jobsOf(image)).at(-1)).toMatchObject({ state: "done", last_error: null });
  });

  it("never dies, whatever fails, so a revoked image never stays public (NEVER_DEAD)", async () => {
    const { image } = await checkedImage();
    await approve(image);
    await drain();
    await revoke(image);
    // Past MAX_ATTEMPTS refusals, each of which would kill another job.
    for (let attempt = 0; attempt <= MAX_ATTEMPTS; attempt += 1) {
      kit.storage.failNext("remove", "refused");
      await drain();
      expect((await jobsOf(image)).at(-1)).toEqual({
        kind: "catalog_image.withdraw",
        state: "queued",
        last_error: "storage_remove_refused",
      });
      kit.clock.advance(700_000);
    }
    expect(squaresOf(image)).toHaveLength(4);
    await drain();
    expect(squaresOf(image)).toEqual([]);
    expect((await jobsOf(image)).at(-1)).toMatchObject({ state: "done", last_error: null });
  });
});
