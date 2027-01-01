// A storefront's photos, public (slice 7's second part, docs/plans/stage-2-storefront.md section 5;
// ADR-010, ADR-056; spec §18, §21; W03, B31; FQ19, FQ88, FQ89; T1, T9, T14, T24), against Postgres as
// `monbro_app`, with the fake clock and the fake Storage: a photo attached to a published branch is
// copied once by the worker, stripped and at most 1 200 pixels a side, with a small copy of 640 at the next
// number (T52; docs/plans/stage-6-small-shop-photos.md), at its key's versioned public paths, and the public
// page names both, the same for anyone, with no id; a photo taken off leaves the page
// at once, and its withdrawal removes every copy it had, in Storage's batches, keeping its checked copy;
// an unpublished merchant's photo, or a branch's added after Studio decided, is never copied; a copy put
// after its photo was taken off, by the claim that holds the job or by one whose lease ran out, is removed
// too, and a copy a removal running meanwhile takes away is never recorded; a suspension from S14 takes a
// branch's photos off the page at once and has their copies removed, and lifting it shows them again; a
// checked copy that changed fails the derive as its own; the worker's hourly look queues what's missing,
// what's no longer shown and, an hour on, a second removal; no log line names a photo, a key, a path or a
// URL.
import { createHash, randomUUID } from "node:crypto";
import {
  fakeEmbedding,
  branchPhotoPath,
  ensureBranchPhotoCopies,
  FITTED_SIDE,
  imageFacts,
  jobDue,
  MAX_ATTEMPTS,
  plantedPhoto,
  PUBLIC_CACHE_CONTROL,
  REMOVE_BATCH,
  SMALL_SIDE,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { addBranch, patchBranch, verify } from "../pro/shops.ts";
import { randomId } from "../random.ts";
import { Counter, keyed, made, type Seller, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const logs: string[] = [];
const log = { write: (line: string) => void logs.push(line) };
const deps: WorkerDeps = {
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  embedding: fakeEmbedding(),
};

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

/** Every open job but `photo`'s set aside: the hourly look queues for every photo in the database. */
async function onlyFor(photo: string): Promise<void> {
  await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                WHERE state IN ('queued', 'running') AND subject_id <> ${photo}`;
}

/** Queues the photo's derive, or makes the open one due now (a running one's claim moved on). */
async function deriveDue(photo: string): Promise<void> {
  await kit.sql.begin(async (tx) =>
    jobDue(tx, "branch_photo.derive", photo, randomId("job"), await kit.clock.sample(tx)),
  );
}

/** A promise with its resolver, to hold a job at a call to Storage until the test lets it go. */
function gate(): { readonly promise: Promise<void>; readonly open: () => void } {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

const puts = () => kit.storage.calls.filter((made) => made.operation === "put" && made.bucket === PUBLIC).length;

type Key = "requests" | "daily_prices" | "buying_plans" | "offer_plans" | "paid_joins";
const KEYS: readonly Key[] = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"];

/** A feature switch previewed and applied from S14 (previewFeatureSwitch, applyFeatureSwitch). */
async function switched(token: string, key: Key, scope: "merchant" | "branch", scopeId: string, enabled: boolean) {
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", token, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`switches: the preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", token, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Photo signalée" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`switches: the change answered ${applied.body}`);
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
    {
      key: string;
      made: number;
      live: number | null;
      small: number | null;
      width: number | null;
      height: number | null;
    }[]
  >`
    SELECT key, made, live, small, width, height FROM app.branch_photo_copy WHERE photo_id = ${photo}`;
  return row;
}

async function jobsOf(photo: string) {
  return kit.sql<{ kind: string; state: string; last_error: string | null }[]>`
    SELECT kind, state, last_error FROM app.job WHERE subject_id = ${photo} ORDER BY kind, created_at, id`;
}

const publicNames = (key: string) =>
  [...kit.storage.objects.keys()].filter((name) => name.startsWith(`${PUBLIC}/branch/${key}/`)).sort();

/** The two files of a copy whose large one is at `number`, as `publicNames` gives them. */
const filesOf = (key: string, number: number) =>
  [number, number + 1].map((each) => `${PUBLIC}/${branchPhotoPath(key, each)}`).sort();

/** The copy whose large file is at `number` as the public page names it: both files, and the large one's size. */
const named = (key: string, number: number) => ({
  url: kit.storage.publicUrl(PUBLIC, branchPhotoPath(key, number)),
  small_url: kit.storage.publicUrl(PUBLIC, branchPhotoPath(key, number + 1)),
  width: FITTED_SIDE,
  height: 800,
});

const instant = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

/** What the worker from before 0107 writes when it takes a photo's copies away: every number, `small` untouched. */
async function removedByOldWorker(photo: string): Promise<void> {
  const copy = await copyOf(photo);
  if (copy === undefined) throw new Error("no copy recorded");
  await kit.sql`
    UPDATE app.branch_photo_copy SET live = NULL, width = NULL, height = NULL, made = made + 1, removed_at = ${instant()}
    WHERE photo_id = ${photo}`;
  for (let number = 1; number <= copy.made + 1; number += 1) {
    kit.storage.objects.delete(`${PUBLIC}/${branchPhotoPath(copy.key, number)}`);
  }
}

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

/** The shop's image as « Les boutiques » lists it in its zone, and as a buyer who follows it reads it (ADR-099). */
async function imageIn(zoneId: string, branchId: string): Promise<unknown> {
  const publicId = await publicIdOf(branchId);
  const listed = await call(kit, "GET", `/v1/storefronts?zone_id=${zoneId}`, undefined);
  const shop = (listed.json<Json>()["items"] as Json[]).find((one) => one["public_id"] === publicId);
  const kept = await call(kit, "POST", "/v1/me/favourites", (await counter.shopper([])).access, {
    payload: { type: "shop", public_id: publicId },
    headers: keyed(randomUUID()),
  });
  expect((made(kept)["favourite"] as Json)["photo"]).toEqual(shop?.["photo"]);
  return shop?.["photo"];
}

describe("the branch_photo.derive job (ADR-056)", () => {
  it("copies a published storefront's photo once, stripped of its metadata, at 1 200 pixels a side and at 640, and the public page names both with no id, the same for anyone", async () => {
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
    expect(copy).toMatchObject({ made: 2, live: 1, small: 2, width: FITTED_SIDE, height: 800 });
    expect(copy.key).toMatch(/^bpc_/u);
    expect(publicNames(copy.key)).toEqual(filesOf(copy.key, 1));
    for (const [number, width, height] of [
      [1, FITTED_SIDE, 800],
      [2, SMALL_SIDE, 427],
    ] as const) {
      const object = kit.storage.objects.get(`${PUBLIC}/${branchPhotoPath(copy.key, number)}`);
      if (!object) throw new Error("no copy put");
      expect(object.contentType).toBe("image/jpeg");
      expect(object.cacheControl).toBe(PUBLIC_CACHE_CONTROL);
      expect(await imageFacts(object.bytes)).toMatchObject({
        format: "jpeg",
        width,
        height,
        // The checked copy here carries a camera, a place and XMP: a public copy carries none of it.
        exif: false,
        xmp: false,
        icc: false,
        iptc: false,
        orientation: undefined,
      });
    }
    // The checked copy stays private, as it was.
    expect(kit.storage.objects.get(`${PRIVATE}/checked/${photo}`)?.cacheControl).toBe("no-store");

    const guest = await publicOf(undefined, await publicIdOf(at.branchId));
    expect((guest.json<Json>()["storefront"] as Json)["photos"]).toEqual([named(copy.key, 1)]);
    // Never the photo's own id, which the shop's forms use (T9).
    expect(guest.body).not.toContain(photo);
    expect(await imageIn(zone.id, at.branchId)).toEqual(named(copy.key, 1));
    for (const who of [at.owner, await counter.shopper([zone.id])]) {
      expect(await shownTo(who, at.branchId)).toEqual([named(copy.key, 1)]);
    }

    // Asked again, it has its copy: nothing is read or put.
    const calls = kit.storage.calls.length;
    await deriveDue(photo);
    await drain();
    expect(kit.storage.calls).toHaveLength(calls);
    expect(await copyOf(photo)).toMatchObject({ made: 2, live: 1, small: 2 });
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
    // Among the shops, the first of them alone.
    expect(await imageIn(zone.id, at.branchId)).toEqual(shown[0]);
  });

  it("copies nothing of an unpublished merchant's photo, or of a branch added since that Studio hasn't approved (FQ88, FQ146)", async () => {
    const zone = await counter.area();
    const pending = await counter.seller(zone.id, 0);
    await verify(kit, pending.merchantId, "submitted");
    const waiting = await photoOf(pending);
    await photos(pending, pending.branchId, [waiting]);
    // A branch the published merchant added since its file was sent.
    const at = await counter.seller(zone.id, 0);
    kit.clock.advance(1_000);
    const added = await addBranch(kit, at, zone.id, "Annexe");
    const later = await photoOf(at);
    await photos(at, added, [later]);
    const before = puts();
    await drain();
    for (const photo of [waiting, later]) {
      expect(await copyOf(photo)).toBeUndefined();
      expect(await jobsOf(photo)).toEqual([{ kind: "branch_photo.derive", state: "done", last_error: null }]);
    }
    expect(puts()).toBe(before);
  });

  it("has the copy it put removed when the photo is taken off while it's put, with no withdrawal queued", async () => {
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
    // Numbers 1 and 2 the derive's, number 3 the withdrawal's own, which no copy is put at.
    expect(copy).toMatchObject({ made: 3, live: null, small: null });
    expect(publicNames(copy?.key ?? "none")).toEqual([]);
    expect((await jobsOf(photo)).map((job) => `${job.kind} ${job.state}`)).toEqual([
      "branch_photo.derive done",
      "branch_photo.withdraw done",
    ]);
  });

  it.each([
    ["the claim that holds the job", false],
    ["a claim whose lease ran out", true],
  ])(
    "has its copy removed when the shop takes the photo off and its removal runs before the put lands, put by %s",
    async (_, stale) => {
      const zone = await counter.area();
      const at = await counter.seller(zone.id, 0);
      const photo = await photoOf(at);
      await photos(at, at.branchId, [photo]);
      let fired = false;
      // As the copy is put: the shop takes the photo off in M20 (updateBranch queues its withdrawal), and
      // the withdrawal runs to the end before the put reaches Storage. For a stale claim, the job is first
      // taken from it, as when its lease runs out and another claim takes the job.
      kit.storage.beforeCall = async () => {
        if (fired || kit.storage.calls.at(-1)?.operation !== "read") return;
        fired = true;
        await photos(at, at.branchId, []);
        if (stale) await deriveDue(photo);
        await drain();
      };
      await drain();
      kit.storage.beforeCall = undefined;
      expect(fired).toBe(true);
      const copy = await copyOf(photo);
      expect(copy?.live).toBeNull();
      // The copy that landed after the first removal is gone too: the claim that put it queued another.
      expect(publicNames(copy?.key ?? "none")).toEqual([]);
      expect((await jobsOf(photo)).filter((job) => job.state !== "done")).toEqual([]);
    },
  );

  it("has its copy removed by its next try, when its removal ran before the put landed and its second file failed", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await onlyFor(photo);
    let step = 0;
    // As the large file is put: the shop takes the photo off, and its withdrawal runs to the end beside the derive.
    // Then the large file lands, and Storage fails for the small one.
    kit.storage.beforeCall = async () => {
      const last = kit.storage.calls.at(-1)?.operation;
      if (step === 0 && last === "read") {
        step = 1;
        await photos(at, at.branchId, []);
        await workOnce(deps, { log, random: () => 0 });
      } else if (step === 1 && last === "put") {
        step = 2;
        kit.storage.failNext("put", "unavailable");
      }
    };
    await workOnce(deps, { log, random: () => 0 });
    kit.storage.beforeCall = undefined;
    const key = (await copyOf(photo))?.key ?? "none";
    expect(publicNames(key)).toEqual([`${PUBLIC}/${branchPhotoPath(key, 1)}`]);
    expect((await jobsOf(photo)).map((job) => `${job.kind} ${job.state}`)).toEqual([
      "branch_photo.derive queued",
      "branch_photo.withdraw done",
    ]);
    kit.clock.advance(20_000);
    await drain();
    expect(publicNames(key)).toEqual([]);
    expect((await jobsOf(photo)).filter((job) => job.state !== "done")).toEqual([]);
  });

  it("never records a copy that a removal running meanwhile takes away, and makes the photo's copy afresh", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    // The next claim is the derive's: the shop's product queued a look at its prices too (`branch_prices.match`).
    await onlyFor(photo);
    const atPut = gate();
    const putGoes = gate();
    const atRemove = gate();
    const removeGoes = gate();
    let held: "put" | "remove" | "none" = "put";
    kit.storage.beforeCall = async () => {
      if (held === "put" && kit.storage.calls.at(-1)?.operation === "read") {
        held = "remove";
        atPut.open();
        await putGoes.promise;
      } else if (held === "remove") {
        held = "none";
        atRemove.open();
        await removeGoes.promise;
      }
    };
    // The derive takes numbers 1 and 2 and stops at its first put.
    const deriving = workOnce(deps, { log, random: () => 0 });
    await atPut.promise;
    // The merchant leaves publication, and the withdrawal lists numbers 1 to 3, then stops at its removal.
    await verify(kit, at.merchantId, "rejected");
    await kit.sql.begin(async (tx) =>
      jobDue(tx, "branch_photo.withdraw", photo, randomId("job"), await kit.clock.sample(tx)),
    );
    const withdrawing = workOnce(deps, { log, random: () => 0 });
    await atRemove.promise;
    // Published again; the puts land, and the derive finds its numbers aren't the last taken.
    await verify(kit, at.merchantId, "approved");
    putGoes.open();
    expect(await deriving).toBe("worked");
    expect(await copyOf(photo)).toMatchObject({ made: 3, live: null, small: null });
    // The removal takes numbers 1 and 2 away: they were never recorded, so no page names them.
    removeGoes.open();
    expect(await withdrawing).toBe("worked");
    kit.storage.beforeCall = undefined;
    const copy = await copyOf(photo);
    const key = copy?.key ?? "none";
    expect(publicNames(key)).toEqual([]);
    expect(await shownTo(undefined, at.branchId)).toEqual([]);
    // The derive it queued makes the copy afresh, at numbers 4 and 5.
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 5, live: 4, small: 5 });
    expect(publicNames(key)).toEqual(filesOf(key, 4));
    expect(await shownTo(undefined, at.branchId)).toEqual([named(key, 4)]);
  });

  it("names neither file until both are put, and makes both afresh at the next numbers when Storage refuses the small one", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await onlyFor(photo);
    kit.storage.beforeCall = () => {
      const last = kit.storage.calls.at(-1);
      if (last?.operation !== "put" || last.bucket !== PUBLIC) return;
      kit.storage.beforeCall = undefined;
      kit.storage.failNext("put", "refused");
    };
    await workOnce(deps, { log, random: () => 0 });
    expect(kit.storage.beforeCall).toBeUndefined();
    const key = (await copyOf(photo))?.key ?? "none";
    expect(await copyOf(photo)).toMatchObject({ made: 2, live: null, small: null });
    expect(publicNames(key)).toEqual([`${PUBLIC}/${branchPhotoPath(key, 1)}`]);
    expect(await shownTo(undefined, at.branchId)).toEqual([]);
    await deriveDue(photo);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 4, live: 3, small: 4 });
    expect(await shownTo(undefined, at.branchId)).toEqual([named(key, 3)]);
    // Taken off, the file the first try left goes too.
    await photos(at, at.branchId, []);
    await drain();
    expect(publicNames(key)).toEqual([]);
  });

  it("fails as its own, taking no number and putting nothing, when the checked copy isn't the bytes the check recorded, naming no photo, path or URL", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    kit.storage.objects.set(`${PRIVATE}/checked/${photo}`, {
      bytes: await plantedPhoto(2400, 1600, "jpeg", { r: 200, g: 10, b: 10 }),
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
    logs.length = 0;
    const before = puts();
    await photos(at, at.branchId, [photo]);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await drain();
      await kit.sql`UPDATE app.job SET run_at = ${new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString()}
                    WHERE subject_id = ${photo} AND state = 'queued'`;
    }
    expect(await jobsOf(photo)).toEqual([
      { kind: "branch_photo.derive", state: "dead", last_error: "checked_changed" },
    ]);
    // The bytes are checked before a number is taken: no record, no number, nothing put.
    expect(await copyOf(photo)).toBeUndefined();
    expect(puts()).toBe(before);
    for (const line of logs) {
      for (const hidden of [photo, "branch/", "checked/", "storage.invalid"]) {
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
    expect(publicNames(key)).toEqual(filesOf(key, 1));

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
    expect(await copyOf(photo)).toMatchObject({ made: 3, live: null, small: null, width: null, height: null });
    expect(publicNames(key)).toEqual([]);
    expect(kit.storage.objects.has(`${PRIVATE}/checked/${photo}`)).toBe(true);
    // The other photo's copy is untouched.
    expect(publicNames((await copyOf(other))?.key ?? "none")).toHaveLength(2);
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
    expect(await copyOf(photo)).toMatchObject({ made: 2, live: 1, small: 2 });
    expect(publicNames(key)).toEqual(filesOf(key, 1));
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

  it("removes a photo's copies in Storage's batches of 1 000 paths", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    // As if the derive had tried 750 times (each Storage outage on a put takes two numbers).
    await kit.sql`UPDATE app.branch_photo_copy SET made = 1500 WHERE photo_id = ${photo}`;
    const before = kit.storage.calls.length;
    await photos(at, at.branchId, []);
    await drain();
    const removals = kit.storage.calls.slice(before).filter((made) => made.operation === "remove");
    expect(REMOVE_BATCH).toBe(1000);
    expect(removals.map((made) => made.paths.length)).toEqual([1000, 501]);
    expect(removals.map((made) => [made.paths[0], made.paths.at(-1)])).toEqual([
      [branchPhotoPath(key, 1), branchPhotoPath(key, 1000)],
      [branchPhotoPath(key, 1001), branchPhotoPath(key, 1501)],
    ]);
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
    expect(publicNames(goneKey)).toEqual(filesOf(goneKey, 1));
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

  it("removes once more, an hour after its last copy was taken, a photo whose removal ran sooner", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    await photos(at, at.branchId, []);
    await drain();
    expect(publicNames(key)).toEqual([]);
    // A put still on its way when the removal made its list, landing after it, with no claim left to see it.
    for (const late of filesOf(key, 1)) {
      kit.storage.objects.set(late, { bytes: new Uint8Array([1]), contentType: "image/jpeg", cacheControl: "x" });
    }
    const withdrawals = async () =>
      (await jobsOf(photo)).filter((job) => job.kind === "branch_photo.withdraw").map((job) => job.state);
    // Within the hour, nothing yet.
    await ensureBranchPhotoCopies(deps);
    expect(await withdrawals()).toEqual(["done"]);
    kit.clock.advance(3_600_000);
    await ensureBranchPhotoCopies(deps);
    await onlyFor(photo);
    expect(await withdrawals()).toEqual(["done", "queued"]);
    await drain();
    expect(publicNames(key)).toEqual([]);
    // Its list made an hour on: that ends it.
    await ensureBranchPhotoCopies(deps);
    expect(await withdrawals()).toEqual(["done", "done"]);
  });

  it("makes the small copy of a photo copied before there was any, and takes every file away with it (0107)", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    // As the worker from before 0107 leaves it: one number, the large file alone.
    await kit.sql`UPDATE app.job SET state = 'done' WHERE subject_id = ${photo}`;
    const key = randomId("bpc");
    await kit.sql`
      INSERT INTO app.branch_photo_copy (photo_id, key, made, live, width, height, taken_at, updated_at)
      VALUES (${photo}, ${key}, 1, 1, ${FITTED_SIDE}, 800, ${instant()}, ${instant()})`;
    kit.storage.objects.set(`${PUBLIC}/${branchPhotoPath(key, 1)}`, {
      bytes: new Uint8Array([1]),
      contentType: "image/jpeg",
      cacheControl: PUBLIC_CACHE_CONTROL,
    });
    const { url, width, height } = named(key, 1);
    expect(await shownTo(undefined, at.branchId)).toEqual([{ url, width, height }]);

    kit.clock.advance(1_000);
    await ensureBranchPhotoCopies(deps);
    await onlyFor(photo);
    expect((await jobsOf(photo)).map((job) => job.state)).toEqual(["done", "queued"]);
    // The large one stays on the page until both are there.
    expect(await shownTo(undefined, at.branchId)).toEqual([{ url, width, height }]);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 3, live: 2, small: 3 });
    expect(await shownTo(undefined, at.branchId)).toEqual([named(key, 2)]);
    // Looked at again: nothing left to make.
    await ensureBranchPhotoCopies(deps);
    expect((await jobsOf(photo)).map((job) => job.state)).toEqual(["done", "done"]);

    await photos(at, at.branchId, []);
    await drain();
    expect(publicNames(key)).toEqual([]);
  });

  it("names no small copy but the one made with the live one, after the worker from before 0107 made a large one alone", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    // That worker, which removes every number the photo took, leaves neither file.
    await removedByOldWorker(photo);
    expect(publicNames(key)).toEqual([]);
    expect(await copyOf(photo)).toMatchObject({ made: 3, live: null, small: 2 });
    // Then it copies the photo again, shown again: the large file at number 4, `small` as it was.
    await kit.sql`
      UPDATE app.branch_photo_copy SET made = 4, live = 4, width = 1200, height = 800, taken_at = ${instant()}
      WHERE photo_id = ${photo}`;
    const { url, width, height } = named(key, 4);
    expect(await shownTo(undefined, at.branchId)).toEqual([{ url, width, height }]);
    await ensureBranchPhotoCopies(deps);
    await onlyFor(photo);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 6, live: 5, small: 6 });
    expect(await shownTo(undefined, at.branchId)).toEqual([named(key, 5)]);
  });
});

describe("a suspension from S14 (FQ89's default)", () => {
  it("takes a branch's photos off its public page at once and has their copies removed; lifting it copies them again", async () => {
    const admin = await operator(kit, "admin");
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    const key = (await copyOf(photo))?.key ?? "none";
    const queued = async () => (await jobsOf(photo)).filter((job) => job.state === "queued").map((job) => job.kind);
    // Every feature off at the branch: suspended, still published, closed (spec §21), with no photo.
    for (const feature of KEYS) await switched(admin.access, feature, "branch", at.branchId, false);
    const page = await publicOf(undefined, await publicIdOf(at.branchId));
    expect(page.statusCode).toBe(200);
    expect(page.json<Json>()["storefront"]).toMatchObject({ photos: [], standing: "closed" });
    expect(page.body).not.toContain(key);
    expect(await queued()).toEqual(["branch_photo.withdraw"]);
    await drain();
    expect(publicNames(key)).toEqual([]);
    expect(await copyOf(photo)).toMatchObject({ live: null });
    // One feature back on: no longer suspended, and the photo copied again.
    await switched(admin.access, "requests", "branch", at.branchId, true);
    expect(await queued()).toEqual(["branch_photo.derive"]);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 5, live: 4, small: 5 });
    expect(await shownTo(undefined, at.branchId)).toEqual([named(key, 4)]);
    // Its merchant suspended: the same, for every branch of it.
    for (const feature of KEYS) await switched(admin.access, feature, "merchant", at.merchantId, false);
    expect(await shownTo(undefined, at.branchId)).toEqual([]);
    expect(await queued()).toEqual(["branch_photo.withdraw"]);
    await drain();
    expect(publicNames(key)).toEqual([]);
  });
});

describe("the copy's record (db/migrations/0031, 0107)", () => {
  it("keeps its photo, its key and the numbers it took, names a live copy only with its size, and is never deleted", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await photoOf(at);
    await photos(at, at.branchId, [photo]);
    await drain();
    expect(await copyOf(photo)).toMatchObject({ made: 2, live: 1, small: 2 });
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
    await refused(kit.sql`UPDATE app.branch_photo_copy SET live = 3 WHERE photo_id = ${photo}`, /check constraint/u);
    // A small copy is only ever at a number taken, after its large one (0107).
    for (const small of [1, 3]) {
      await refused(
        kit.sql`UPDATE app.branch_photo_copy SET small = ${small} WHERE photo_id = ${photo}`,
        /check constraint/u,
      );
    }
    await refused(
      kit.sql`UPDATE app.branch_photo_copy SET width = NULL WHERE photo_id = ${photo}`,
      /check constraint/u,
    );
    await refused(kit.sql`DELETE FROM app.branch_photo_copy WHERE photo_id = ${photo}`, /kept on record/u);
    await refused(
      kit.sql`INSERT INTO app.branch_photo_copy (photo_id, key, made, taken_at, updated_at)
              VALUES (${randomId("upl")}, ${randomId("bpc")}, 1, now(), now())`,
      /a public copy is of a photo/u,
    );
    expect(await copyOf(photo)).toMatchObject({ made: 2, live: 1, small: 2 });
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
