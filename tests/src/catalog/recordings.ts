// The recordings a shop sends for its products (ADR-092; M07), as the tests of ./shop-details.test.ts and the privacy
// world make them: asked for, put at its address in the fake Storage, then checked by the worker.
import { randomUUID } from "node:crypto";
import { ensureRetention, fakeEmbedding, plainM4a, workOnce, type WorkerDeps } from "@monbro/api/testing";
import { keyed, made, type Who } from "../counter/counter.ts";
import { call } from "../geography/places.ts";
import type { Json, Kit } from "../identity/kit.ts";
import type { Shop } from "../pro/shops.ts";

export const RECORDING_TYPE = "audio/mp4";
const log = { write: () => undefined };

export class Recorder {
  private readonly kit: Kit;
  private readonly deps: WorkerDeps;
  /** Where each recording's file goes, by its id. */
  private readonly addresses = new Map<string, string>();

  constructor(kit: Kit) {
    this.kit = kit;
    this.deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
  }

  /** A file as a phone records it: three seconds unless said. */
  file = plainM4a;

  /** What the branch is answered for asking where to put one (createShopRecording). */
  asking(at: Shop, who: Who = at.owner, byteSize = 2_000, key: string | null = randomUUID()) {
    return call(this.kit, "POST", `/v1/branches/${at.branchId}/recordings`, who.access, {
      payload: { content_type: RECORDING_TYPE, byte_size: byteSize },
      headers: keyed(key),
    });
  }

  async ticket(at: Shop, who: Who, byteSize: number): Promise<Json> {
    const ticket = made(await this.asking(at, who, byteSize));
    this.addresses.set(ticket["recording_id"] as string, ticket["upload_url"] as string);
    return ticket;
  }

  /** Puts the file at the ticket's address, as the phone does. */
  send(ticket: Json, file: Uint8Array): void {
    if (!this.kit.storage.arrive(ticket["upload_url"] as string, file, RECORDING_TYPE)) {
      throw new Error("recordings: the file didn't arrive");
    }
  }

  sendTo(recordingId: string, file: Uint8Array): void {
    this.send({ upload_url: this.addresses.get(recordingId) }, file);
  }

  /** What `who` reads of a recording on its way (getShopRecordingUpload). */
  reading(at: Shop, recordingId: string, who: Who) {
    return call(this.kit, "GET", `/v1/branches/${at.branchId}/recordings/${recordingId}`, who?.access);
  }

  /** The worker checks the uploads whose turn has come; any other job waiting is let go. */
  async work(kind = "upload.check"): Promise<void> {
    await this.kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                       WHERE state IN ('queued', 'running') AND kind <> ${kind}`;
    for (let index = 0; index < 50; index += 1) {
      if ((await workOnce(this.deps, { log, random: () => 0 })) === "idle") return;
    }
    throw new Error("recordings: still working after 50 jobs");
  }

  /** A recording sent by `who`, checked; its id. */
  async recorded(at: Shop, who: Who = at.owner, options: Parameters<typeof plainM4a>[0] = {}): Promise<string> {
    const file = this.file(options);
    const ticket = await this.ticket(at, who, file.length);
    this.send(ticket, file);
    await this.work();
    return ticket["recording_id"] as string;
  }

  /** The uploads nobody attached within a day, removed (FQ40). */
  async sweep(): Promise<void> {
    await ensureRetention(this.deps);
    await this.work("upload.retention");
    // Its next turn, in an hour, is no other test's.
    await this.kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                       WHERE kind = 'upload.retention' AND state IN ('queued', 'running')`;
  }
}
