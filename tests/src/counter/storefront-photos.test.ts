// A published storefront's photos, public (slice 7's second part, docs/plans/stage-2-storefront.md
// section 5; ADR-010, ADR-056; spec §18; W03, B31; FQ19, FQ88; T1, T9, T14, T24), against Postgres as
// `monbro_app`, with the fake clock and the fake Storage: a photo attached to a published branch is
// copied once by the worker, upright, stripped and at most 1 200 pixels a side, at its key's versioned
// public path, and the public page names it, the same for anyone, with no id; a photo taken off leaves
// the page at once, and its withdrawal removes every copy it had, keeping its checked copy; an
// unpublished merchant's photo, or a branch's added after Studio decided, is never copied; a photo taken
// off while its copy is put has that copy removed too; a checked copy that changed fails the derive as its
// own; the worker's hourly look queues what's missing and what's no longer shown; no log line names a
// photo, a key, a path or a URL.
import { createHash } from "node:crypto";
import {
  branchPhotoPath,
  ensureBranchPhotoCopies,
  FITTED_SIDE,
  imageFacts,
  jobDue,
  MAX_ATTEMPTS,
  plantedPhoto,
  PUBLIC_CACHE_CONTROL,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { addBranch, patchBranch, verify } from "../pro/shops.ts";
import { randomId } from "../random.ts";
import { Counter, type Seller, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const logs: string[] = [];
const log = { write: (line: string) => void logs.push(line) };
const deps: WorkerDeps = { sql: kit.sql, clock: kit.clock, storage: kit.storage };

const PRIVATE = "monbro-private";
const PUBLIC = "monbro-public";

const publicOf = (who: Who, publicId: string) => call(kit, "GET", `/v1/storefronts/${publicId}`, who?.access);

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});
beforeEach(async () => {
  kit.storage.beforeCall = undefined;
  // Other files' jobs share the database: this file's claims meet only its own.
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
});

async function drain(): Promise<void> {
  for (let index = 0; index < 20; index += 1) {
    if ((await workOnce(deps, { log, random: () => 0 })) === "idle") return;
  }
  throw new Error("drain: still working after 20 jobs");
}

/**
 * A ready photo of the owner's, as the worker's check leaves it (as ../pro/shops.ts `plantUpload` plants
 * one, with its checksum): its checked copy a real picture of `width` by `height`.
 */
async function photoOf(at: Seller, width = 2400, height = 1600, format: "jpeg" | "png" = "jpeg"): Promise<string> {
  const id = randomId("upl");
  const contentType = format === "png" ? "image/png" : "image/jpeg";
  const bytes = await plantedPhoto(width, height, format);
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, checksum, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, ${at.merchantId}, ${at.owner.id}, 'branch_photo', ${contentType}, ${bytes.length}, 'ready',
            ${bytes.length}, ${width}, ${height}, ${createHash("sha256").update(bytes).digest("hex")},
            '2026-12-02T10:38:00Z', '2026-12-02T08:40:00Z', '2026-12-02T08:41:00Z', '2026-12-02T08:41:00Z')`;
  kit.storage.objects.set(`${PRIVATE}/checked/${id}`, { bytes, contentType, cacheControl: "no-store" });
  return id;
}

/** The branch's photos made `ids`, as the shop does in M20 (updateBranch). */
async function photos(at: Seller, branchId: string, ids: readonly string[]): Promise<void> {
  const answer = await patchBranch(kit, at.owner.access, branchId, { photo_upload_ids: [...ids] });
  if (answer.statusCode !== 200) throw new Error(`photos: updateBranch answered ${answer.body}`);
}

async function copyOf(photo: string) {
  const [row] = await kit.sql<
    { key: string; made: number; live: number | null; width: number | null; height: number | null }[]
  >`
    SELECT key, made, live, width, height FROM app.branch_photo_copy WHERE photo_id = ${photo}`;
  return row;
}

async function jobsOf(photo: string) {
  return kit.sql<{ kind: string; state: string; last_error: string | null }[]>`
    SELECT kind, state, last_error FROM app.job WHERE subject_id = ${photo} ORDER BY kind, created_at, id`;
}

const publicNames = (key: string) =>
  [...kit.storage.objects.keys()].filter((name) => name.startsWith(`${PUBLIC}/branch/${key}/`)).sort();

async function publicIdOf(branchId: string): Promise<string> {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${branchId}`;
  if (row === undefined) throw new Error("storefront: no such branch");
  return row.public_id;
}

/** The storefront's photos as a guest reads them. */
async function shownTo(who: Who, branchId: string): Promise<Json[]> {
  const answer = await publicOf(who, await publicIdOf(branchId));
  expect(answer.statusCode).toBe(200);
  return (answer.json<Json>()["storefront"] as Json)["photos"] as Json[];
}

describe("the branch_photo.derive job (ADR-056)", () => {
  it("copies a published storefront's photo once, upright, stripped and at most 1 200 pixels a side, and the public page names it with no id, the same for anyone", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    expect(await jobsOf(photo)).toEqual([{ kind: "branch_photo.derive", state: "queued", last_error: null }]);
    // Not made yet: left out, the labelled missing-photo state (FQ19).
    expect(await shownTo(undefined, at.branchId)).toEqual([]);

    await drain();
    const copy = await copyOf(photo);
    if (copy === undefined) throw new Error("no copy recorded");
    expect(copy).toMatchObject({ made: 1, live: 1, width: FITTED_SIDE, height: 800 });
    expect(copy.key).toMatch(/^bpc_/u);
    expect(publicNames(copy.key)).toEqual([`${PUBLIC}/${branchPhotoPath(copy.key, 1)}`]);
    const object = kit.storage.objects.get(`${PUBLIC}/${branchPhotoPath(copy.key, 1)}`);
    if (!object) throw new Error("no copy put");
    expect(object.contentType).toBe("image/jpeg");
    expect(object.cacheControl).toBe(PUBLIC_CACHE_CONTROL);
    expect(await imageFacts(object.bytes)).toMatchObject({
      format: "jpeg",
      width: FITTED_SIDE,
      height: 800,
      exif: false,
    });
    // The checked copy stays private, as it was.
    expect(kit.storage.objects.get(`${PRIVATE}/checked/${photo}`)?.cacheControl).toBe("no-store");

    const url = kit.storage.publicUrl(PUBLIC, branchPhotoPath(copy.key, 1));
    const guest = await publicOf(undefined, await publicIdOf(at.branchId));
    expect((guest.json<Json>()["storefront"] as Json)["photos"]).toEqual([{ url, width: FITTED_SIDE, height: 800 }]);
    // Never the photo's own id, which the shop's forms use (T9).
    expect(guest.body).not.toContain(photo);
    for (const who of [at.owner, await counter.shopper([zone.id])]) {
      expect(await shownTo(who, at.branchId)).toEqual([{ url, width: FITTED_SIDE, height: 800 }]);
    }

    // Asked again, it has its copy: nothing is put.
    const puts = kit.storage.calls.filter((made) => made.operation === "put").length;
    await kit.sql.begin(async (tx) =>
      jobDue(tx, "branch_photo.derive", photo, randomId("job"), await kit.clock.sample(tx)),
    );
    await drain();
    expect(kit.storage.calls.filter((made) => made.operation === "put")).toHaveLength(puts);
    expect(await copyOf(photo)).toMatchObject({ made: 1, live: 1 });
  });

  it("never enlarges a small photo, fits a tall one, and keeps the photos' order", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const small = await photoOf(at, 400, 300, "png");
    const tall = await photoOf(at, 1000, 3000);
    await photos(at, at.branchId, [tall, small]);
    await drain();
    expect(await copyOf(small)).toMatchObject({ live: 1, width: 400, height: 300 });
    expect(await copyOf(tall)).toMatchObject({ live: 1, width: 400, height: FITTED_SIDE });
    const shown = await shownTo(undefined, at.branchId);
    expect(shown.map((one) => [one["width"], one["height"]])).toEqual([
      [400, FITTED_SIDE],
      [400, 300],
    ]);
  });

  it("copies nothing of an unpublished merchant's photo, or of a branch added after Studio decided (FQ88)", async () => {
    const zone = await counter.area();
    const pending = await counter.seller(zone.id, 0);
    await verify(kit, pending.merchantId, "submitted");
    const waiting = await photoOf(pending);
    await photos(pending, pending.branchId, [waiting]);
    // A branch the published merchant added since Studio decided.
    const at = await counter.seller(zone.id, 0);
    await kit.sql`UPDATE app.verification SET decided_at = ${new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString()}
                  WHERE merchant_id = ${at.merchantId}`;
    kit.clock.advance(1_000);
    const added = await addBranch(kit, at, zone.id, "Annexe");
    const later = await photoOf(at);
    await photos(at, added, [later]);
    await drain();
    for (const photo of [waiting, later]) {
      expect(await copyOf(photo)).toBeUndefined();
      expect(await jobsOf(photo)).toEqual([{ kind: "branch_photo.derive", state: "done", last_error: null }]);
    }
    expect(
      kit.storage.calls.some(
        (made) => made.operation === "put" && made.bucket === PUBLIC && made.paths[0]?.includes(waiting),
      ),
    ).toBe(false);
  });

  it("has the copy it put removed when the photo is taken off while it's put", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    let detached = false;
    // As the copy is put: the photo taken off, as a direct write, with no withdrawal queued, so only the
    // derive's own check at its record can catch it.
    kit.storage.beforeCall = async () => {
      if (!detached && kit.storage.calls.at(-1)?.operation === "read") {
        detached = true;
        await kit.sql`UPDATE app.branch_photo SET detached_at = ${new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString()}
                      WHERE upload_id = ${photo}`;
      }
    };
    await drain();
    kit.storage.beforeCall = undefined;
    expect(detached).toBe(true);
    const copy = await copyOf(photo);
    expect(copy).toMatchObject({ made: 1, live: null });
    expect(publicNames(copy?.key ?? "none")).toEqual([]);
    expect((await jobsOf(photo)).map((job) => `${job.kind} ${job.state}`)).toEqual([
      "branch_photo.derive done",
      "branch_photo.withdraw done",
    ]);
  });

  it("fails as its own, putting nothing, when the checked copy isn't the bytes the check recorded, naming no photo, key or path", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    kit.storage.objects.set(`${PRIVATE}/checked/${photo}`, {
      bytes: await plantedPhoto(2400, 1600, "jpeg", { r: 200, g: 10, b: 10 }),
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
    logs.length = 0;
    await photos(at, at.branchId, [photo]);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await drain();
      await kit.sql`UPDATE app.job SET run_at = ${new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString()}
                    WHERE subject_id = ${photo} AND state = 'queued'`;
    }
    expect(await jobsOf(photo)).toEqual([
      { kind: "branch_photo.derive", state: "dead", last_error: "checked_changed" },
    ]);
    const copy = await copyOf(photo);
    expect(copy).toMatchObject({ live: null });
    expect(publicNames(copy?.key ?? "none")).toEqual([]);
    for (const line of logs) {
      for (const hidden of [photo, copy?.key ?? "none", "branch/", "checked/", "storage.invalid"]) {
        expect(line).not.toContain(hidden);
      }
    }
  });
});

describe("the branch_photo.withdraw job (ADR-056)", () => {
  it("takes a photo off the page at once, then removes every copy it had, keeping its checked copy", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    const other = await photoOf(at, 800, 600);
    await photos(at, at.branchId, [photo, other]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    expect(publicNames(key)).toHaveLength(1);

    await photos(at, at.branchId, [other]);
    // Off the page before the worker runs: the reads ask whether it's attached.
    const shown = await shownTo(undefined, at.branchId);
    expect(shown).toHaveLength(1);
    expect(JSON.stringify(shown)).not.toContain(key);
    expect(await jobsOf(photo)).toEqual([
      { kind: "branch_photo.derive", state: "done", last_error: null },
      { kind: "branch_photo.withdraw", state: "queued", last_error: null },
    ]);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 1, live: null, width: null, height: null });
    expect(publicNames(key)).toEqual([]);
    expect(kit.storage.objects.has(`${PRIVATE}/checked/${photo}`)).toBe(true);
    // The other photo's copy is untouched.
    expect(publicNames((await copyOf(other))?.key ?? "none")).toHaveLength(1);
  });

  it("keeps the copy of a photo still shown, and does nothing for a photo never copied", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    const never = await photoOf(at);
    await kit.sql.begin(async (tx) => {
      const now = await kit.clock.sample(tx);
      await jobDue(tx, "branch_photo.withdraw", photo, randomId("job"), now);
      await jobDue(tx, "branch_photo.withdraw", never, randomId("job"), now);
    });
    const removals = kit.storage.calls.filter((made) => made.operation === "remove").length;
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 1, live: 1 });
    expect(publicNames(key)).toHaveLength(1);
    expect(kit.storage.calls.filter((made) => made.operation === "remove")).toHaveLength(removals);
  });

  it("tries again when Storage fails, and never dies, so a photo taken off never stays public (NEVER_DEAD)", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    kit.storage.failNext("remove", "refused", MAX_ATTEMPTS + 1);
    await photos(at, at.branchId, []);
    for (let attempt = 0; attempt <= MAX_ATTEMPTS; attempt += 1) {
      await drain();
      expect((await jobsOf(photo)).at(-1)).toMatchObject({ state: "queued", last_error: "storage_remove_refused" });
      await kit.sql`UPDATE app.job SET run_at = ${new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString()}
                    WHERE subject_id = ${photo} AND state = 'queued'`;
    }
    await drain();
    expect((await jobsOf(photo)).at(-1)).toEqual({ kind: "branch_photo.withdraw", state: "done", last_error: null });
    expect(publicNames(key)).toEqual([]);
  });
});

describe("the worker's hourly look (ensureBranchPhotoCopies)", () => {
  it("queues a copy for a shown photo with none, never a dead one's again, and the removal of a copy no longer shown", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const shown = await photoOf(at);
    const failing = await photoOf(at);
    await photos(at, at.branchId, [shown, failing]);
    // As if attached before 0031: no job at all for the first; the second's derive dead.
    await kit.sql`DELETE FROM app.job WHERE subject_id = ${shown}`;
    await kit.sql`UPDATE app.job SET state = 'dead', last_error = 'checked_changed' WHERE subject_id = ${failing}`;
    // Another merchant's live copy, its merchant no longer published (by a path no command takes yet).
    const gone = await counter.seller(zone.id, 0);
    const unpublished = await photoOf(gone);
    await photos(gone, gone.branchId, [unpublished]);
    await drain();
    const goneKey = (await copyOf(unpublished))?.key ?? "none";
    expect(publicNames(goneKey)).toHaveLength(1);
    await verify(kit, gone.merchantId, "rejected");

    await ensureBranchPhotoCopies(deps);
    expect(await jobsOf(shown)).toEqual([{ kind: "branch_photo.derive", state: "queued", last_error: null }]);
    expect((await jobsOf(failing)).map((job) => job.state)).toEqual(["dead"]);
    expect((await jobsOf(unpublished)).at(-1)).toEqual({
      kind: "branch_photo.withdraw",
      state: "queued",
      last_error: null,
    });
    await drain();
    expect(await copyOf(shown)).toMatchObject({ live: 1 });
    expect(publicNames(goneKey)).toEqual([]);
    // Looked at again: nothing left to queue.
    await ensureBranchPhotoCopies(deps);
    expect((await jobsOf(shown)).map((job) => job.state)).toEqual(["done"]);
    expect((await jobsOf(unpublished)).at(-1)?.state).toBe("done");
  });
});

describe("the copy's record (db/migrations/0031)", () => {
  it("keeps its photo, its key and the numbers it took, names a live copy only with its size, and is never deleted", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 1, live: 1 });
    const refused = async (write: Promise<unknown>, message: RegExp) => {
      await expect(write).rejects.toThrow(message);
    };
    await refused(
      kit.sql`UPDATE app.branch_photo_copy SET key = ${randomId("bpc")} WHERE photo_id = ${photo}`,
      /keeps its photo, its key/u,
    );
    await refused(
      kit.sql`UPDATE app.branch_photo_copy SET made = 0, live = NULL, width = NULL, height = NULL WHERE photo_id = ${photo}`,
      /the numbers it took/u,
    );
    await refused(kit.sql`UPDATE app.branch_photo_copy SET live = 2 WHERE photo_id = ${photo}`, /check constraint/u);
    await refused(
      kit.sql`UPDATE app.branch_photo_copy SET width = NULL WHERE photo_id = ${photo}`,
      /check constraint/u,
    );
    await refused(kit.sql`DELETE FROM app.branch_photo_copy WHERE photo_id = ${photo}`, /kept on record/u);
    await refused(
      kit.sql`INSERT INTO app.branch_photo_copy (photo_id, key, made, updated_at) VALUES (${randomId("upl")}, ${randomId("bpc")}, 0, now())`,
      /foreign key/u,
    );
    expect(await copyOf(photo)).toMatchObject({ made: 1, live: 1 });
  });
});

describe("the storefront's preview (M20) keeps every photo, signed", () => {
  it("still signs a read URL of each attached photo's checked copy, copied or not", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/storefront-preview`, at.owner.access);
    expect(answer.statusCode).toBe(200);
    const [shown] = (answer.json<Json>()["storefront"] as Json)["photos"] as Json[];
    expect(String(shown?.["url"])).toContain(`/object/sign/${PRIVATE}/checked/${photo}?token=`);
  });
});
