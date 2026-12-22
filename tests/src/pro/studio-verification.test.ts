// Studio's verification queue, S03 (the contract's listStudioVerifications, getStudioVerification,
// createDocumentReadUrl and decideVerification; spec §18, §19, §32; ADR-010; FQ37; T9, T13, T14,
// T24, T54, T55; docs/plans/stage-1-verification.md section 2): the queue's order, the dossier
// masked, a document read only through an audited short-lived attachment URL, and each decision
// with its history, audit and outbox events.
import { randomUUID } from "node:crypto";
import {
  fakeEmbedding,
  fakeLanguage,
  branchPhotoPath,
  plantedPhoto,
  workOnce,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places, uid } from "../geography/places.ts";
import { plantUpload, shop, submit, withPhoto, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let zoneId: string;
let rizId: string;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  zoneId = (await places.zone(city.id, true, `Gounghin ${tag}`)).id;
  rizId = (await places.category(true, undefined, `Riz ${tag}`)).id;
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

interface Submitted extends Shop {
  readonly verificationId: string;
  readonly photo: string;
  readonly document: string;
}

/** A shop with its photo, submitted with an identity document and a note. */
async function submitted(): Promise<Submitted> {
  const boutique = await shop(kit, zoneId, [rizId]);
  const photo = await withPhoto(kit, boutique);
  const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
  const answer = await submit(kit, boutique.owner.access, boutique.merchantId, {
    documents: [{ upload_id: document, kind: "identity_document" }],
    note: "Ouvert depuis 2019.",
  });
  if (answer.statusCode !== 201) throw new Error(`submitting answered ${String(answer.statusCode)} ${answer.body}`);
  return { ...boutique, verificationId: answer.json<Json>()["id"] as string, photo, document };
}

const dossier = (token: string, id: string) => kit.get(`/v1/studio/verifications/${id}`, token);

function decideAs(
  token: string | undefined,
  id: string,
  body: Json,
  version: number | null = 2,
  key: string | null = randomUUID(),
) {
  return call(kit, "POST", `/v1/studio/verifications/${id}/decisions`, token, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });
}

/** One page of the queue, as admin. */
async function queuePage(query: {
  status?: string;
  cursor?: string;
  limit: number;
}): Promise<{ items: Json[]; next_cursor?: string }> {
  const search = new URLSearchParams({
    limit: String(query.limit),
    ...(query.status ? { status: query.status } : {}),
    ...(query.cursor ? { cursor: query.cursor } : {}),
  });
  const answer = await kit.get(`/v1/studio/verifications?${search.toString()}`, admin.access);
  expect(answer.statusCode).toBe(200);
  return answer.json<{ items: Json[]; next_cursor?: string }>();
}

/** Every page of the queue from `cursor` (or the start), as admin, filtered by `status` if given. */
async function queue(status?: string, from?: string, limit = 2): Promise<Json[]> {
  const items: Json[] = [];
  let cursor = from;
  for (;;) {
    const page = await queuePage({ limit, ...(status ? { status } : {}), ...(cursor ? { cursor } : {}) });
    items.push(...page.items);
    if (page.next_cursor === undefined) return items;
    cursor = page.next_cursor;
  }
}

describe("the queue (listStudioVerifications)", () => {
  it("lists those waiting first, oldest submission first, then the rest, never-submitted last, page by page", async () => {
    const draft = await shop(kit, zoneId, [rizId]);
    const older = await submitted();
    kit.clock.advance(60_000);
    const newer = await submitted();
    kit.clock.advance(60_000);
    const decided = await submitted();
    expect(
      (await decideAs(admin.access, decided.verificationId, { decision: "reject", reason: "Adresse introuvable." }))
        .statusCode,
    ).toBe(201);
    const mine = new Set([draft.merchantId, older.merchantId, newer.merchantId, decided.merchantId]);
    const order = (await queue())
      .filter((item) => mine.has((item["merchant"] as Json)["id"] as string))
      .map((item) => (item["merchant"] as Json)["id"]);
    expect(order).toEqual([older.merchantId, newer.merchantId, decided.merchantId, draft.merchantId]);
    const summary = (await queue("submitted")).find((item) => item["id"] === older.verificationId);
    expect(summary).toEqual({
      id: older.verificationId,
      merchant: { id: older.merchantId, business_name: "Maison Awa" },
      status: "submitted",
      branch_count: 1,
      document_count: 1,
      submitted_at: expect.any(String) as string,
    });
    expect((await queue("rejected")).map((item) => item["id"])).toContain(decided.verificationId);
    expect((await queue("submitted")).map((item) => item["id"])).not.toContain(decided.verificationId);
  });

  it("orders those not waiting by their last submission, whatever the order of Studio's decisions", async () => {
    const first = await submitted();
    kit.clock.advance(60_000);
    const second = await submitted();
    kit.clock.advance(60_000);
    const asked = await submitted();
    for (const at of [second, first]) {
      const answer = await decideAs(admin.access, at.verificationId, {
        decision: "reject",
        reason: "Adresse introuvable.",
      });
      expect(answer.statusCode).toBe(201);
    }
    await decideAs(admin.access, asked.verificationId, {
      decision: "request_information",
      requested_items: ["branch_hours"],
      reason: "Ajoutez vos horaires.",
    });
    const mine = new Set([first.verificationId, second.verificationId, asked.verificationId]);
    const order = (await queue(undefined, undefined, 100))
      .map((item) => item["id"])
      .filter((id) => mine.has(id as string));
    expect(order).toEqual([first.verificationId, second.verificationId, asked.verificationId]);
  });

  /** The cursor after `id` in the queue filtered by `status`: its page ends with it. */
  async function cursorAfter(id: string, status: string): Promise<string> {
    let cursor: string | undefined;
    for (;;) {
      const page = await queuePage({ status, limit: 100, ...(cursor ? { cursor } : {}) });
      const index = page.items.findIndex((item) => item["id"] === id);
      if (index >= 0) {
        const exact = await queuePage({ status, limit: index + 1, ...(cursor ? { cursor } : {}) });
        expect(exact.items.at(-1)?.["id"]).toBe(id);
        if (exact.next_cursor === undefined) throw new Error("studio-verification: nothing after the item");
        return exact.next_cursor;
      }
      if (page.next_cursor === undefined) throw new Error("studio-verification: the item isn't in the queue");
      cursor = page.next_cursor;
    }
  }

  it("keeps the next page where the last one ended when its last item is decided meanwhile", async () => {
    const ended = await submitted();
    kit.clock.advance(60_000);
    const next = await submitted();
    kit.clock.advance(60_000);
    const after = await submitted();
    const cursor = await cursorAfter(ended.verificationId, "submitted");
    expect(cursor).not.toContain(ended.verificationId);
    await decideAs(admin.access, ended.verificationId, { decision: "reject", reason: "Adresse introuvable." });
    const rest = (await queue("submitted", cursor, 100)).map((item) => item["id"]);
    expect(rest).not.toContain(ended.verificationId);
    expect(rest.filter((id) => id === next.verificationId || id === after.verificationId)).toEqual([
      next.verificationId,
      after.verificationId,
    ]);
  });

  it("keeps the next page where the last one ended when its last item is resubmitted meanwhile, and shows it once", async () => {
    const ended = await submitted();
    kit.clock.advance(60_000);
    const next = await submitted();
    const cursor = await cursorAfter(ended.verificationId, "submitted");
    await decideAs(admin.access, ended.verificationId, {
      decision: "request_information",
      requested_items: ["branch_hours"],
      reason: "Ajoutez vos horaires.",
    });
    kit.clock.advance(60_000);
    expect((await submit(kit, ended.owner.access, ended.merchantId)).statusCode).toBe(201);
    const rest = (await queue("submitted", cursor, 100)).map((item) => item["id"]);
    expect(rest.filter((id) => id === next.verificationId || id === ended.verificationId)).toEqual([
      next.verificationId,
      ended.verificationId,
    ]);
  });

  it("refuses a cursor that names no place in the queue, and the finance role", async () => {
    const decided = await submitted();
    await decideAs(admin.access, decided.verificationId, { decision: "reject", reason: "Adresse introuvable." });
    const [decision] = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.verification_event WHERE verification_id = ${decided.verificationId} AND by_party = 'studio'`;
    for (const cursor of [
      "ver_nothing",
      decided.verificationId,
      `0.${uid("vev")}`,
      `1.${decision?.id ?? ""}`,
      `n.${uid("ver")}`,
      `2.${uid("vev")}`,
    ]) {
      const answer = await kit.get(`/v1/studio/verifications?cursor=${encodeURIComponent(cursor)}`, admin.access);
      expect([cursor, answer.statusCode, answer.json<Json>()["param"]]).toEqual([cursor, 422, "cursor"]);
    }
    expect((await kit.get("/v1/studio/verifications", finance.access)).statusCode).toBe(403);
  });

  it("counts those waiting in the overview's queue", async () => {
    const count = async () =>
      (await kit.get("/v1/studio/overview", admin.access))
        .json<{ queues: { queue: string; open: number }[] }>()
        .queues.find((queue) => queue.queue === "verifications")?.open ?? -1;
    const before = await count();
    await submitted();
    expect(await count()).toBeGreaterThanOrEqual(before + 1);
  });
});

describe("a dossier (getStudioVerification)", () => {
  it("shows admin and support the same dossier: the number's last two digits, branches with photos, documents' facts, the note, the history", async () => {
    const boutique = await submitted();
    const forAdmin = await dossier(admin.access, boutique.verificationId);
    const forSupport = await dossier(support.access, boutique.verificationId);
    expect(forAdmin.statusCode).toBe(200);
    expect(forSupport.statusCode).toBe(200);
    const body = forAdmin.json<Json>();
    expect(body["merchant"]).toEqual({
      id: boutique.merchantId,
      business_name: "Maison Awa",
      business_phone_suffix: "56",
      category_ids: [rizId],
      created_at: expect.any(String) as string,
    });
    expect(forAdmin.body).not.toContain("70123456");
    const branches = body["branches"] as { id: string; photos: { id: string; url: string }[] }[];
    expect(branches.map((branch) => branch.id)).toEqual([boutique.branchId]);
    expect(branches[0]?.photos.map((photo) => photo.id)).toEqual([boutique.photo]);
    expect(kit.storage.readSigned(branches[0]?.photos[0]?.url ?? "")?.name).toBe(
      `monbro-private/checked/${boutique.photo}`,
    );
    expect(body["documents"]).toEqual([
      {
        id: boutique.document,
        kind: "identity_document",
        content_type: "application/pdf",
        byte_size: 98000,
        uploaded_at: "2026-12-02T08:41:00.000Z",
      },
    ]);
    expect(body["note"]).toBe("Ouvert depuis 2019.");
    expect(body["history"]).toEqual([{ status: "submitted", at: expect.any(String) as string, by: "merchant" }]);
    expect(body["campaign_eligibility"]).toEqual({
      status: "not_started",
      missing: ["settlement_identity", "operational_readiness", "paid_feature"],
    });
    // The same dossier to support, but for each photo's URL, signed anew for each answer.
    const withoutBranches = (value: Json) =>
      Object.fromEntries(Object.entries(value).filter(([key]) => key !== "branches"));
    expect(withoutBranches(forSupport.json<Json>())).toEqual(withoutBranches(body));
  });

  it("shows, once resubmitted, the request the resubmission answers", async () => {
    const boutique = await submitted();
    await decideAs(admin.access, boutique.verificationId, {
      decision: "request_information",
      requested_items: ["branch_document", "branch_photo"],
      reason: "Ajoutez un justificatif de la boutique.",
    });
    const asked = (await dossier(admin.access, boutique.verificationId)).json<Json>();
    expect(asked).toMatchObject({ status: "needs_information", requested_items: ["branch_photo", "branch_document"] });
    const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    const again = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [{ upload_id: document, kind: "branch_document", branch_id: boutique.branchId }],
    });
    expect(again.statusCode).toBe(201);
    const resubmitted = (await dossier(admin.access, boutique.verificationId)).json<Json>();
    expect(resubmitted).toMatchObject({ status: "submitted", requested_items: ["branch_photo", "branch_document"] });
    expect((resubmitted["history"] as Json[]).map((event) => [event["status"], event["by"], event["reason"]])).toEqual([
      ["submitted", "merchant", undefined],
      ["needs_information", "studio", "Ajoutez un justificatif de la boutique."],
      ["submitted", "merchant", undefined],
    ]);
    expect(
      (resubmitted["documents"] as Json[]).map((item) => [item["kind"], (item["branch"] as Json | undefined)?.["id"]]),
    ).toEqual([
      ["identity_document", undefined],
      ["branch_document", boutique.branchId],
    ]);
  });

  it("answers NOT_FOUND for no verification, and FORBIDDEN to the finance role", async () => {
    expect((await dossier(admin.access, "ver_nothing")).statusCode).toBe(404);
    const boutique = await submitted();
    expect((await dossier(finance.access, boutique.verificationId)).statusCode).toBe(403);
  });
});

describe("a document's contents (createDocumentReadUrl; ADR-010; FQ37)", () => {
  const read = (token: string, id: string, reason = "Vérification de la pièce d'identité.") =>
    call(kit, "POST", `/v1/studio/documents/${id}/read-urls`, token, { payload: { reason } });

  it("audits the reason, then signs a 5-minute URL of the checked copy, served as an attachment", async () => {
    const boutique = await submitted();
    const seen: number[] = [];
    kit.storage.beforeCall = async () => {
      const [row] = await kit.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM app.audit_event WHERE target_id = ${boutique.document}`;
      seen.push(row?.n ?? 0);
    };
    let answer;
    try {
      answer = await read(admin.access, boutique.document);
    } finally {
      kit.storage.beforeCall = undefined;
    }
    expect(answer.statusCode).toBe(200);
    expect(seen).toEqual([1]);
    const body = answer.json<{ url: string; expires_at: string; server_time: string }>();
    expect(Object.keys(body).sort()).toEqual(["expires_at", "server_time", "url"]);
    const url = new URL(body.url);
    expect(url.searchParams.get("download")).toBe(`${boutique.document}.pdf`);
    expect(kit.storage.readSigned(body.url)).toEqual({
      name: `monbro-private/checked/${boutique.document}`,
      seconds: 300,
    });
    expect(Date.parse(body.expires_at) - Date.parse(body.server_time)).toBe(270_000);
    const audits = await kit.sql<{ actor_id: string; action: string; target_type: string; reason: string }[]>`
      SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${boutique.document}`;
    expect(audits).toEqual([
      {
        actor_id: admin.id,
        action: "document.read",
        target_type: "document",
        reason: "Vérification de la pièce d'identité.",
      },
    ]);
    // Each call is audited and signs anew.
    const second = await read(admin.access, boutique.document);
    expect(second.json<Json>()["url"]).not.toBe(body.url);
  });

  it("answers NOT_FOUND for an id that isn't a submitted document, and FORBIDDEN to support", async () => {
    const boutique = await submitted();
    expect((await read(admin.access, boutique.photo)).statusCode).toBe(404);
    expect((await read(admin.access, "upl_nothing")).statusCode).toBe(404);
    expect((await read(support.access, boutique.document)).statusCode).toBe(403);
    const [row] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.audit_event WHERE target_id IN (${boutique.photo}, ${boutique.document})`;
    expect(row?.n).toBe(0);
  });
});

describe("a decision (decideVerification; spec §19)", () => {
  it("approves with the activities: the verification, its history, the audit and the outbox; the owner sees it, without the reason", async () => {
    const boutique = await submitted();
    const answer = await decideAs(admin.access, boutique.verificationId, {
      decision: "approve",
      permitted_activities: ["offer_plans", "answer_requests"],
      reason: "Adresse et façade vérifiées.",
    });
    expect(answer.statusCode).toBe(201);
    const body = answer.json<Json>();
    expect(body).toMatchObject({
      status: "approved",
      permitted_activities: ["answer_requests", "offer_plans"],
      requested_items: [],
      version: 3,
    });
    expect((body["history"] as Json[]).map((event) => [event["status"], event["reason"]])).toEqual([
      ["submitted", undefined],
      ["approved", "Adresse et façade vérifiées."],
    ]);
    const owner = (await kit.get(`/v1/merchants/${boutique.merchantId}`, boutique.owner.access)).json<{
      verification: Json;
    }>().verification;
    expect(owner).toMatchObject({
      status: "approved",
      permitted_activities: ["answer_requests", "offer_plans"],
      decided_at: expect.any(String) as string,
    });
    // The contract's Verification carries Studio's reason only with needs_information, restricted or
    // rejected: an approval's is Studio's own.
    expect(owner).not.toHaveProperty("reason");
    const [audit] = await kit.sql<{ actor_id: string; action: string; reason: string }[]>`
      SELECT actor_id, action, reason FROM app.audit_event WHERE target_id = ${boutique.verificationId}`;
    expect(audit).toEqual({
      actor_id: admin.id,
      action: "verification.approve",
      reason: "Adresse et façade vérifiées.",
    });
    const [event] = await kit.sql<{ event_type: string; aggregate_version: number; payload: Json }[]>`
      SELECT event_type, aggregate_version, payload FROM app.outbox_event WHERE aggregate_id = ${boutique.verificationId}`;
    expect(event).toEqual({
      event_type: "verification.decided",
      aggregate_version: 3,
      payload: { merchant_id: boutique.merchantId, status: "approved" },
    });
    const preview = (
      await kit.get(`/v1/branches/${boutique.branchId}/storefront-preview`, boutique.owner.access)
    ).json<{
      published: boolean;
      storefront: Json;
    }>();
    expect([preview.published, preview.storefront["standing"]]).toEqual([true, "verified"]);
  });

  it("approves without a reason, audited without one", async () => {
    const boutique = await submitted();
    const answer = await decideAs(admin.access, boutique.verificationId, {
      decision: "approve",
      permitted_activities: ["answer_requests"],
    });
    expect(answer.statusCode).toBe(201);
    const [audit] = await kit.sql<{ reason: string | null }[]>`
      SELECT reason FROM app.audit_event WHERE target_id = ${boutique.verificationId}`;
    expect(audit).toEqual({ reason: null });
  });

  it("queues the public copy of each photo an approval or a restriction publishes, and none for any other decision (ADR-056)", async () => {
    const derives = (photo: string) => kit.sql<{ state: string }[]>`
      SELECT state FROM app.job WHERE kind = 'branch_photo.derive' AND subject_id = ${photo}`;
    for (const [decision, published] of [
      [{ decision: "approve", permitted_activities: ["answer_requests"] }, true],
      [{ decision: "restrict", permitted_activities: ["answer_requests"], reason: "Pas encore de plans." }, true],
      [{ decision: "request_information", requested_items: ["identity_document"], reason: "Illisible." }, false],
      [{ decision: "reject", reason: "Adresse introuvable." }, false],
    ] as const) {
      const boutique = await submitted();
      // The worker's look at the photo when it was attached, before Studio decided: nothing to copy yet.
      await kit.sql`UPDATE app.job SET state = 'done' WHERE subject_id = ${boutique.photo}`;
      expect((await decideAs(admin.access, boutique.verificationId, decision)).statusCode).toBe(201);
      expect((await derives(boutique.photo)).map((job) => job.state).sort()).toEqual(
        published ? ["done", "queued"] : ["done"],
      );
    }
  });

  it("has the worker copy a photo attached before Studio decided once it approves, for the public page (ADR-056)", async () => {
    const boutique = await submitted();
    const bytes = await plantedPhoto(1600, 1200, "jpeg");
    kit.storage.objects.set(`monbro-private/checked/${boutique.photo}`, {
      bytes,
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
    const deps: WorkerDeps = {
      sql: kit.sql,
      clock: kit.clock,
      storage: kit.storage,
      language: fakeLanguage(),
      embedding: fakeEmbedding(),
    };
    const work = async () => {
      // Other files' jobs share the database: the worker here meets only this photo's.
      await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL
                    WHERE state IN ('queued', 'running') AND subject_id <> ${boutique.photo}`;
      for (let index = 0; index < 10; index += 1) {
        if ((await workOnce(deps, { log: { write: () => undefined }, random: () => 0 })) === "idle") return;
      }
      throw new Error("work: still working after 10 jobs");
    };
    const copies = () => kit.sql<{ key: string; live: number | null }[]>`
      SELECT key, live FROM app.branch_photo_copy WHERE photo_id = ${boutique.photo}`;
    // The derive queued when it was attached finds it not shown: its merchant isn't published yet.
    await work();
    expect(await copies()).toEqual([]);
    expect(
      (
        await decideAs(admin.access, boutique.verificationId, {
          decision: "approve",
          permitted_activities: ["answer_requests"],
        })
      ).statusCode,
    ).toBe(201);
    await work();
    const [copy] = await copies();
    expect(copy?.live).toBe(1);
    const [branch] = await kit.sql<
      { public_id: string }[]
    >`SELECT public_id FROM app.branch WHERE id = ${boutique.branchId}`;
    const page = await kit.get(`/v1/storefronts/${branch?.public_id ?? "none"}`);
    expect(page.statusCode).toBe(200);
    expect((page.json<Json>()["storefront"] as Json)["photos"]).toEqual([
      {
        url: kit.storage.publicUrl("monbro-public", branchPhotoPath(copy?.key ?? "none", 1)),
        width: 1200,
        height: 900,
      },
    ]);
  });

  it("requests information with the items and the reason the shop reads", async () => {
    const boutique = await submitted();
    const answer = await decideAs(admin.access, boutique.verificationId, {
      decision: "request_information",
      requested_items: ["identity_document"],
      reason: "La pièce est illisible.",
    });
    expect(answer.json<Json>()).toMatchObject({ status: "needs_information", requested_items: ["identity_document"] });
    const owner = (await kit.get(`/v1/merchants/${boutique.merchantId}`, boutique.owner.access)).json<{
      verification: Json;
    }>().verification;
    expect(owner).toMatchObject({
      status: "needs_information",
      requested_items: ["identity_document"],
      reason: "La pièce est illisible.",
    });
  });

  it("restricts to the activities still permitted, never all three", async () => {
    const boutique = await submitted();
    const all = await decideAs(admin.access, boutique.verificationId, {
      decision: "restrict",
      permitted_activities: ["answer_requests", "confirm_daily_prices", "offer_plans"],
      reason: "Rien à restreindre.",
    });
    expect([all.statusCode, all.json<Json>()["param"]]).toEqual([422, "permitted_activities"]);
    const answer = await decideAs(admin.access, boutique.verificationId, {
      decision: "restrict",
      permitted_activities: ["answer_requests"],
      reason: "Plans d'offre après la première vente.",
    });
    expect(answer.json<Json>()).toMatchObject({ status: "restricted", permitted_activities: ["answer_requests"] });
    const preview = (
      await kit.get(`/v1/branches/${boutique.branchId}/storefront-preview`, boutique.owner.access)
    ).json<{
      published: boolean;
      storefront: Json;
    }>();
    expect([preview.published, preview.storefront["standing"]]).toEqual([true, "restricted"]);
  });

  it("rejects with its reason, and nothing decided can be decided again (STATE_CONFLICT)", async () => {
    const boutique = await submitted();
    const answer = await decideAs(admin.access, boutique.verificationId, {
      decision: "reject",
      reason: "Adresse introuvable.",
    });
    expect(answer.json<Json>()).toMatchObject({ status: "rejected", permitted_activities: [] });
    const again = await decideAs(
      admin.access,
      boutique.verificationId,
      { decision: "approve", permitted_activities: ["answer_requests"] },
      3,
    );
    expect([again.statusCode, again.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    const draft = await shop(kit, zoneId, [rizId]);
    const [row] = await kit.sql<
      { id: string }[]
    >`SELECT id FROM app.verification WHERE merchant_id = ${draft.merchantId}`;
    const notYet = await decideAs(admin.access, row?.id ?? "", { decision: "reject", reason: "Pas encore." }, 1);
    expect(notYet.json<Json>()["code"]).toBe("STATE_CONFLICT");
  });

  it("decides only a submitted verification: STATE_CONFLICT from each other state", async () => {
    const draft = await shop(kit, zoneId, [rizId]);
    const [row] = await kit.sql<
      { id: string }[]
    >`SELECT id FROM app.verification WHERE merchant_id = ${draft.merchantId}`;
    const states: [string, string, number][] = [[row?.id ?? "", "draft", 1]];
    const decisions: Json[] = [
      { decision: "request_information", requested_items: ["branch_hours"], reason: "Ajoutez vos horaires." },
      { decision: "approve", permitted_activities: ["answer_requests"] },
      { decision: "restrict", permitted_activities: ["answer_requests"], reason: "Plans d'offre plus tard." },
      { decision: "reject", reason: "Adresse introuvable." },
    ];
    for (const decision of decisions) {
      const boutique = await submitted();
      const answer = await decideAs(admin.access, boutique.verificationId, decision);
      expect(answer.statusCode).toBe(201);
      states.push([boutique.verificationId, answer.json<Json>()["status"] as string, 3]);
    }
    expect(states.map(([, status]) => status)).toEqual([
      "draft",
      "needs_information",
      "approved",
      "restricted",
      "rejected",
    ]);
    for (const [id, status, version] of states) {
      for (const decision of decisions) {
        const answer = await decideAs(admin.access, id, decision, version);
        expect([status, decision["decision"], answer.statusCode, answer.json<Json>()["code"]]).toEqual([
          status,
          decision["decision"],
          409,
          "STATE_CONFLICT",
        ]);
      }
    }
  });

  it("approves a resubmission at its version, the whole history in order", async () => {
    const boutique = await submitted();
    await decideAs(admin.access, boutique.verificationId, {
      decision: "request_information",
      requested_items: ["branch_hours"],
      reason: "Ajoutez vos horaires.",
    });
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    const stale = await decideAs(
      admin.access,
      boutique.verificationId,
      { decision: "reject", reason: "Trop tard." },
      3,
    );
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 4 });
    const answer = await decideAs(
      admin.access,
      boutique.verificationId,
      { decision: "approve", permitted_activities: ["confirm_daily_prices"] },
      4,
    );
    expect(answer.statusCode).toBe(201);
    const body = answer.json<Json>();
    expect(body).toMatchObject({ status: "approved", permitted_activities: ["confirm_daily_prices"], version: 5 });
    expect((body["history"] as Json[]).map((event) => [event["status"], event["by"]])).toEqual([
      ["submitted", "merchant"],
      ["needs_information", "studio"],
      ["submitted", "merchant"],
      ["approved", "studio"],
    ]);
    expect(body["requested_items"]).toEqual([]);
  });

  it("keeps the decision when Storage can't sign after the commit, and the retry with the key answers it", async () => {
    const boutique = await submitted();
    const key = randomUUID();
    const body = { decision: "approve", permitted_activities: ["answer_requests"] };
    kit.storage.failNext("sign_read", "unavailable");
    expect((await decideAs(admin.access, boutique.verificationId, body, 2, key)).statusCode).toBe(500);
    const [row] = await kit.sql<{ status: string; version: number }[]>`
      SELECT status, version FROM app.verification WHERE id = ${boutique.verificationId}`;
    expect(row).toEqual({ status: "approved", version: 3 });
    const again = await decideAs(admin.access, boutique.verificationId, body, 2, key);
    expect(again.statusCode).toBe(201);
    const photo = (again.json<Json>()["branches"] as { photos: { url: string }[] }[])[0]?.photos[0];
    expect(kit.storage.readSigned(photo?.url ?? "")?.name).toBe(`monbro-private/checked/${boutique.photo}`);
  });

  it("checks If-Match and the key, replays the first answer for the same key, and writes once (T54)", async () => {
    const boutique = await submitted();
    const body = { decision: "reject", reason: "Adresse introuvable." };
    const stale = await decideAs(admin.access, boutique.verificationId, body, 1);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    expect((await decideAs(admin.access, boutique.verificationId, body, null)).json<Json>()["param"]).toBe("If-Match");
    expect((await decideAs(admin.access, boutique.verificationId, body, 2, null)).json<Json>()["param"]).toBe(
      "Idempotency-Key",
    );
    const key = randomUUID();
    const first = await decideAs(admin.access, boutique.verificationId, body, 2, key);
    const again = await decideAs(admin.access, boutique.verificationId, body, 2, key);
    expect(again.statusCode).toBe(201);
    const strip = (text: string) => {
      const value = JSON.parse(text) as { branches: { photos: Json[] }[] };
      for (const branch of value.branches) for (const photo of branch.photos) delete photo["url"];
      return value;
    };
    expect(strip(again.body)).toEqual(strip(first.body));
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record WHERE operation_id = 'decideVerification' AND idempotency_key = ${key}`;
    expect(receipt?.answer).not.toContain("token");
    const [row] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.verification_event WHERE verification_id = ${boutique.verificationId}`;
    expect(row?.n).toBe(2);
  });

  it("is admin's alone", async () => {
    const boutique = await submitted();
    const body = { decision: "reject", reason: "Adresse introuvable." };
    expect((await decideAs(support.access, boutique.verificationId, body)).statusCode).toBe(403);
    expect((await decideAs(finance.access, boutique.verificationId, body)).statusCode).toBe(403);
    expect((await decideAs(boutique.owner.access, boutique.verificationId, body)).statusCode).toBe(403);
    expect((await decideAs(undefined, boutique.verificationId, body)).statusCode).toBe(401);
    expect((await decideAs(admin.access, "ver_nothing", body)).statusCode).toBe(404);
  });
});
