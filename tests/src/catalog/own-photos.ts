// The photos a shop adds to a product it sells (ADR-104; M07), as ./product-photos.test.ts makes them: asked for, put at
// its address in the fake Storage, then checked by the worker, which also makes and removes their public copies.
import { randomUUID } from "node:crypto";
import {
  branchPhotoPath,
  fakeEmbedding,
  plantedPhoto,
  PUBLIC_BUCKET,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import { keyed, made, type Who } from "../counter/counter.ts";
import { call } from "../geography/places.ts";
import type { Json, Kit } from "../identity/kit.ts";
import type { Shop } from "../pro/shops.ts";

const log = { write: () => undefined };

export class OwnPhotos {
  private readonly kit: Kit;
  readonly deps: WorkerDeps;

  constructor(kit: Kit) {
    this.kit = kit;
    this.deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
  }

  /** What `who` is answered for asking where to put one (createUpload); its file put there unless `arrives` is false. */
  async ticket(at: Shop, who: Who = at.owner, arrives = true): Promise<string> {
    const bytes = await plantedPhoto(1600, 1200, "jpeg");
    const ticket = made(
      await call(this.kit, "POST", "/v1/uploads", who.access, {
        payload: {
          purpose: "product_photo",
          content_type: "image/jpeg",
          byte_size: bytes.length,
          merchant_id: at.merchantId,
        },
        headers: keyed(randomUUID()),
      }),
    );
    if (arrives && !this.kit.storage.arrive(ticket["upload_url"] as string, bytes, "image/jpeg"))
      throw new Error("own-photos: the file didn't arrive");
    return ticket["upload_id"] as string;
  }

  /** The worker does the jobs of these kinds whose turn has come; any other waiting is let go. */
  async work(kinds: readonly string[]): Promise<void> {
    await this.kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                       WHERE state IN ('queued', 'running') AND NOT kind = ANY(${[...kinds]})`;
    for (let index = 0; index < 60; index += 1) {
      if ((await workOnce(this.deps, { log, random: () => 0 })) === "idle") return;
    }
    throw new Error("own-photos: still working after 60 jobs");
  }

  /** `count` photos sent by `who`, checked; their ids. */
  async sent(at: Shop, count = 1, who: Who = at.owner): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) ids.push(await this.ticket(at, who));
    await this.work(["upload.check"]);
    return ids;
  }

  /** The public copies made, and removed, as the worker does moments after a save. */
  copies(): Promise<void> {
    return this.work(["branch_photo.derive", "branch_photo.withdraw"]);
  }

  /** The photo's public copy as a buyer's answer names it, or null without one. */
  async copyOf(photoId: string): Promise<Json | null> {
    const [row] = await this.kit.sql<{ key: string; live: number | null; width: number; height: number }[]>`
      SELECT key, live, width, height FROM app.branch_photo_copy WHERE photo_id = ${photoId}`;
    if (row === undefined || row.live === null) return null;
    const { key, live, width, height } = row;
    const at = (number: number) => this.kit.storage.publicUrl(PUBLIC_BUCKET.id, branchPhotoPath(key, number));
    return { url: at(live), small_url: at(live + 1), width, height };
  }

  /** How many files of the photo's copies are in the public bucket. */
  async filesOf(photoId: string): Promise<number> {
    const [row] = await this.kit.sql<{ key: string }[]>`
      SELECT key FROM app.branch_photo_copy WHERE photo_id = ${photoId}`;
    if (row === undefined) return 0;
    return [...this.kit.storage.objects.keys()].filter((name) => name.includes(`/${row.key}/`)).length;
  }
}
