// An address's own check, Studio's side (the contract's listStudioBranchChecks, getStudioBranchCheck and
// decideBranchCheck; S03; spec §18, §19; FQ88, FQ146; T1, T6, T7, T9, T13, T14, T46, T54, T55, T65;
// docs/plans/stage-4-branch-check.md): those waiting, the longest sent first; one address with its photos, its
// documents and its history; and each answer with its history, audit and outbox event, what an approval opens and
// what it never does.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import {
  addLater,
  patchBranch,
  plantUpload,
  readyAddress,
  sendCheck,
  shop,
  submit,
  verify,
  withPhoto,
  type Shop,
} from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let zone: { id: string; name: string };
let rizId: string;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  rizId = (await places.category(true, undefined, `Riz ${tag}`)).id;
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

interface Sent extends Shop {
  /** The address with its own check. */
  readonly later: string;
  readonly photo: string;
  readonly document: string;
}

/** An address added after its shop's file was approved, sent with a document and a note. */
async function sent(at?: Shop): Promise<Sent> {
  const boutique = at ?? (await shop(kit, zone.id, [rizId]));
  if (at === undefined) await verify(kit, boutique.merchantId, "approved", ["answer_requests"]);
  const later = await addLater(kit, boutique, zone.id, `Annexe ${label()}`);
  const photo = await readyAddress(kit, boutique, later);
  const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
  const answer = await sendCheck(kit, boutique.owner.access, later, {
    document_upload_ids: [document],
    note: "Le bail est à mon nom.",
  });
  if (answer.statusCode !== 201) throw new Error(`sending answered ${String(answer.statusCode)} ${answer.body}`);
  return { ...boutique, later, photo, document };
}

const read = (token: string | undefined, id: string) => call(kit, "GET", `/v1/studio/branch-checks/${id}`, token);

function decideAs(
  token: string | undefined,
  id: string,
  body: Json,
  version: number | null = 1,
  key: string | null = randomUUID(),
) {
  return call(kit, "POST", `/v1/studio/branch-checks/${id}/decisions`, token, {
    payload: body,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });
}

const published = async (at: Sent) =>
  (await kit.get(`/v1/branches/${at.later}/storefront-preview`, at.owner.access)).json<Json>()["published"];
const ofOwner = async (at: Sent) =>
  (await kit.get(`/v1/merchants/${at.merchantId}`, at.owner.access))
    .json<{ branch_checks: Json[] }>()
    .branch_checks.find((check) => (check["branch"] as Json)["id"] === at.later);

describe("the addresses waiting (listStudioBranchChecks)", () => {
  const list = (token: string | undefined, query: Record<string, string> = {}) =>
    call(kit, "GET", `/v1/studio/branch-checks?${new URLSearchParams(query).toString()}`, token);
  /** Every page of one state, by id, from the first. */
  async function all(query: Record<string, string>): Promise<string[]> {
    const found: string[] = [];
    let cursor: string | undefined;
    do {
      const answer = await list(admin.access, { ...query, ...(cursor === undefined ? {} : { cursor }) });
      expect(answer.statusCode, answer.body).toBe(200);
      const page = answer.json<{ items: Json[]; next_cursor?: string }>();
      found.push(...page.items.map((item) => (item["branch"] as Json)["id"] as string));
      cursor = page.next_cursor;
    } while (cursor !== undefined);
    return found;
  }

  /** How many Studio's overview says are waiting (S01). */
  const counted = async () =>
    (await call(kit, "GET", "/v1/studio/overview", support.access))
      .json<{ queues: { queue: string; open: number }[] }>()
      .queues.find(({ queue }) => queue === "branch_checks")?.open;

  it("lists those sent, the longest first, page by page, with the shop and the address alone; one answered leaves it", async () => {
    const first = await sent();
    kit.clock.advance(1000);
    const second = await sent();
    const mine = (ids: string[]) => ids.filter((id) => [first.later, second.later].includes(id));
    expect(mine(await all({}))).toEqual([first.later, second.later]);
    expect(mine(await all({ state: "submitted", limit: "1" }))).toEqual([first.later, second.later]);
    const page = (await list(support.access, { limit: "50" })).json<{ items: Json[] }>();
    const row = page.items.find((item) => (item["branch"] as Json)["id"] === first.later);
    expect(row).toEqual({
      branch: {
        id: first.later,
        merchant_id: first.merchantId,
        name: expect.any(String) as string,
        zone: { id: zone.id, name: zone.name },
      },
      merchant: { id: first.merchantId, business_name: "Maison Awa" },
      state: "submitted",
      submitted_at: expect.any(String) as string,
    });
    expect((await decideAs(admin.access, first.later, { decision: "approve" })).statusCode).toBe(201);
    expect(mine(await all({}))).toEqual([second.later]);
    expect(mine(await all({ state: "approved" }))).toEqual([first.later]);
    // One not sent yet waits nowhere.
    const later = await addLater(kit, first, zone.id, "Pas encore envoyée");
    expect((await list(admin.access, { state: "to_send" })).statusCode).toBe(422);
    expect(await all({})).not.toContain(later);
  });

  it("has in Studio's overview the count of what it lists, whatever each was answered (S01)", async () => {
    const before = (await all({})).length;
    const [approved, asked, refused, waiting] = [await sent(), await sent(), await sent(), await sent()];
    await addLater(kit, waiting, zone.id, "Pas encore envoyée");
    expect([await counted(), (await all({})).length]).toEqual([before + 4, before + 4]);
    const answers = [
      [approved, { decision: "approve" }],
      [asked, { decision: "request_information", requested_items: ["branch_photo"], reason: "Photo floue." }],
      [refused, { decision: "reject", reason: "Une autre boutique est à cette adresse." }],
    ] as const;
    for (const [i, [at, answer]] of answers.entries()) {
      const { statusCode, body } = await decideAs(admin.access, at.later, answer);
      expect(statusCode, body).toBe(201);
      expect([await counted(), (await all({})).length]).toEqual([before + 3 - i, before + 3 - i]);
    }
    expect(await all({})).toContain(waiting.later);
  });

  it("refuses a cursor it didn't give, the finance role and anyone who isn't an operator", async () => {
    expect((await list(admin.access, { cursor: "bck_nothing" })).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "cursor",
    });
    expect((await list(finance.access)).statusCode).toBe(403);
    expect((await list(undefined)).statusCode).toBe(401);
  });
});

describe("one address (getStudioBranchCheck)", () => {
  it("shows admin and support its facts, its photos signed, its shop with the number's last two digits, the documents and the history", async () => {
    const at = await sent();
    const answer = await read(admin.access, at.later);
    expect(answer.statusCode).toBe(200);
    const body = answer.json<Json>();
    const [file] = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.verification WHERE merchant_id = ${at.merchantId}`;
    expect(body["merchant"]).toEqual({
      id: at.merchantId,
      business_name: "Maison Awa",
      business_phone_suffix: "56",
      verification_id: file?.id,
      verification_status: "approved",
    });
    expect(answer.body).not.toContain("70123456");
    const branch = body["branch"] as Json;
    expect(branch).toMatchObject({ id: at.later, address: "Rue 4", check_state: "submitted" });
    const photos = branch["photos"] as { id: string; url: string }[];
    expect(photos.map((photo) => photo.id)).toEqual([at.photo]);
    expect(kit.storage.readSigned(photos[0]?.url ?? "")?.name).toBe(`monbro-private/checked/${at.photo}`);
    expect(body).toMatchObject({
      state: "submitted",
      note: "Le bail est à mon nom.",
      requested_items: [],
      history: [{ status: "submitted", at: expect.any(String) as string, by: "merchant" }],
      version: 1,
      documents: [
        {
          id: at.document,
          kind: "branch_document",
          branch: { id: at.later, merchant_id: at.merchantId, name: branch["name"], zone: branch["zone"] },
          content_type: "application/pdf",
          byte_size: 98000,
          uploaded_at: "2026-12-02T08:41:00.000Z",
        },
      ],
      // The instant the page writes its dates against (T1): the server's, not the sending's.
      server_time: new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString(),
    });
    expect((await read(support.access, at.later)).json<Json>()["documents"]).toEqual(body["documents"]);
    // Its document's contents are read as the file's are: by admin, the reason audited first.
    const contents = await call(kit, "POST", `/v1/studio/documents/${at.document}/read-urls`, admin.access, {
      payload: { reason: "Vérification du bail." },
    });
    expect(contents.statusCode).toBe(200);
    expect(await kit.sql`SELECT action, reason FROM app.audit_event WHERE target_id = ${at.document}`).toEqual([
      { action: "document.read", reason: "Vérification du bail." },
    ]);
  });

  it("answers NOT_FOUND for an address with no check, one not sent, or none at all; FORBIDDEN to the finance role", async () => {
    const at = await sent();
    const later = await addLater(kit, at, zone.id, "Pas encore envoyée");
    for (const id of [at.branchId, later, "brn_nothing"]) {
      expect((await read(admin.access, id)).statusCode).toBe(404);
      expect((await decideAs(admin.access, id, { decision: "approve" })).statusCode).toBe(404);
    }
    expect((await read(finance.access, at.later)).statusCode).toBe(403);
  });
});

describe("an answer (decideBranchCheck; spec §19)", () => {
  it("approves: the address meets buyers, its photo's public copy is queued, the owner reads it approved; its history, the audit and the outbox keep it", async () => {
    const at = await sent();
    await kit.sql`UPDATE app.job SET state = 'done' WHERE subject_id = ${at.photo}`;
    expect(await published(at)).toBe(false);
    kit.clock.advance(1000);
    const answer = await decideAs(admin.access, at.later, { decision: "approve", reason: "Façade reconnue." });
    expect(answer.statusCode, answer.body).toBe(201);
    const body = answer.json<Json>();
    expect(body).toMatchObject({ state: "approved", requested_items: [], version: 2 });
    expect((body["history"] as Json[]).map((step) => [step["status"], step["by"], step["reason"]])).toEqual([
      ["submitted", "merchant", undefined],
      ["approved", "studio", "Façade reconnue."],
    ]);
    expect(await published(at)).toBe(true);
    expect(
      await kit.sql`SELECT state FROM app.job WHERE kind = 'branch_photo.derive' AND subject_id = ${at.photo}
                    ORDER BY state`,
    ).toEqual([{ state: "done" }, { state: "queued" }]);
    const owner = await ofOwner(at);
    expect(owner).toMatchObject({ state: "approved", version: 2, decided_at: expect.any(String) as string });
    // An approval's reason is Studio's own.
    expect(owner).not.toHaveProperty("reason");
    expect(
      await kit.sql`SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${at.later}`,
    ).toEqual([
      { actor_id: admin.id, action: "branch_check.approve", target_type: "branch_check", reason: "Façade reconnue." },
    ]);
    expect(
      await kit.sql`SELECT event_type, aggregate_type, aggregate_version, payload FROM app.outbox_event
                    WHERE aggregate_id = ${at.later} AND aggregate_type = 'branch_check'`,
    ).toEqual([
      {
        event_type: "branch_check.decided",
        aggregate_type: "branch_check",
        aggregate_version: 2,
        payload: { merchant_id: at.merchantId, state: "approved" },
      },
    ]);
  });

  it("asks for more: the owner reads what and why, sends it again, and Studio sees the request it answers", async () => {
    const at = await sent();
    const asked = await decideAs(admin.access, at.later, {
      decision: "request_information",
      requested_items: ["branch_photo", "branch_zone"],
      reason: "La photo est floue.",
    });
    expect(asked.statusCode).toBe(201);
    expect(asked.json<Json>()).toMatchObject({
      state: "needs_information",
      requested_items: ["branch_zone", "branch_photo"],
    });
    expect(await ofOwner(at)).toMatchObject({
      state: "needs_information",
      requested_items: ["branch_zone", "branch_photo"],
      reason: "La photo est floue.",
    });
    expect(await published(at)).toBe(false);
    kit.clock.advance(1000);
    expect((await sendCheck(kit, at.owner.access, at.later)).statusCode).toBe(201);
    const again = (await read(admin.access, at.later)).json<Json>();
    expect(again).toMatchObject({
      state: "submitted",
      requested_items: ["branch_zone", "branch_photo"],
      version: 3,
    });
    // The second sending had no note; the first's document is still there.
    expect(again).not.toHaveProperty("note");
    expect((again["documents"] as Json[]).map((document) => document["id"])).toEqual([at.document]);
    expect(await ofOwner(at)).toMatchObject({ state: "submitted", requested_items: [] });
  });

  it("refuses for good, and says why; the owner may add the address afresh, which has its own check", async () => {
    const at = await sent();
    const refused = await decideAs(admin.access, at.later, {
      decision: "reject",
      reason: "Ce n'est pas une boutique.",
    });
    expect(refused.json<Json>()).toMatchObject({ state: "rejected", version: 2 });
    expect(await ofOwner(at)).toMatchObject({ state: "rejected", reason: "Ce n'est pas une boutique." });
    expect(await published(at)).toBe(false);
    for (const body of [{ decision: "approve" }, { decision: "reject", reason: "Encore." }]) {
      expect((await decideAs(admin.access, at.later, body, 2)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    }
    const afresh = await addLater(kit, at, zone.id, "Annexe, bis");
    expect((await kit.get(`/v1/branches/${afresh}`, at.owner.access)).json<Json>()["check_state"]).toBe("to_send");
  });

  it("asks a shop for nothing more once its own file is refused, since it can send nothing: it still answers", async () => {
    const at = await sent();
    await verify(kit, at.merchantId, "rejected");
    const more = { decision: "request_information", requested_items: ["branch_photo"], reason: "La photo est floue." };
    const refused = await decideAs(admin.access, at.later, more);
    expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    expect((await read(admin.access, at.later)).json<Json>()).toMatchObject({ state: "submitted", version: 1 });
    const over = await decideAs(admin.access, at.later, { decision: "reject", reason: "Le dossier est refusé." });
    expect(over.json<Json>()).toMatchObject({ state: "rejected", version: 2 });
  });

  it("never opens an address whose shop's file isn't approved: it does once the file is, with nothing more to do", async () => {
    const boutique = await shop(kit, zone.id, [rizId]);
    await withPhoto(kit, boutique);
    const file = (await submit(kit, boutique.owner.access, boutique.merchantId)).json<Json>();
    const at = await sent(boutique);
    expect((await decideAs(admin.access, at.later, { decision: "approve" })).statusCode).toBe(201);
    expect(await published(at)).toBe(false);
    const decided = await call(
      kit,
      "POST",
      `/v1/studio/verifications/${file["id"] as string}/decisions`,
      admin.access,
      {
        payload: { decision: "approve", permitted_activities: ["answer_requests"] },
        headers: { "if-match": `"${String(file["version"])}"`, "idempotency-key": randomUUID() },
      },
    );
    expect(decided.statusCode).toBe(201);
    expect(await published(at)).toBe(true);
  });

  it("is refused on a page out of date: the address changed since, or no version sent (T54)", async () => {
    const at = await sent();
    expect((await patchBranch(kit, at.owner.access, at.later, { address: "Rue 5, porte 2" })).statusCode).toBe(200);
    const stale = await decideAs(admin.access, at.later, { decision: "approve" });
    expect([stale.statusCode, stale.json<Json>()]).toMatchObject([
      409,
      { code: "VERSION_CONFLICT", current_version: 2 },
    ]);
    expect((await decideAs(admin.access, at.later, { decision: "approve" }, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "If-Match",
    });
    expect((await decideAs(admin.access, at.later, { decision: "approve" }, 2)).statusCode).toBe(201);
  });

  it("answers a repeated key as it did, its photos signed anew; one of two answers at once is taken", async () => {
    const at = await sent();
    const key = randomUUID();
    const first = await decideAs(admin.access, at.later, { decision: "approve" }, 1, key);
    const replayed = await decideAs(admin.access, at.later, { decision: "approve" }, 1, key);
    expect([replayed.statusCode, replayed.json<Json>()["version"]]).toEqual([201, 2]);
    expect(replayed.json<Json>()["server_time"]).toBe(first.json<Json>()["server_time"]);
    const urls = [first, replayed].map(
      (answer) => ((answer.json<Json>()["branch"] as Json)["photos"] as { url: string }[])[0]?.url,
    );
    expect(urls[0]).not.toBe(urls[1]);
    const changed = await decideAs(admin.access, at.later, { decision: "reject", reason: "Non." }, 1, key);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const other = await sent();
    const both = await Promise.all([
      decideAs(admin.access, other.later, { decision: "approve" }),
      decideAs(admin.access, other.later, { decision: "reject", reason: "Introuvable." }),
    ]);
    expect(both.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
  });

  it("is admin's alone, with a reason for what the shop must do or for a refusal", async () => {
    const at = await sent();
    expect((await decideAs(support.access, at.later, { decision: "approve" })).statusCode).toBe(403);
    expect((await decideAs(finance.access, at.later, { decision: "approve" })).statusCode).toBe(403);
    expect((await decideAs(at.owner.access, at.later, { decision: "approve" })).statusCode).toBe(403);
    expect((await decideAs(undefined, at.later, { decision: "approve" })).statusCode).toBe(401);
    for (const body of [
      { decision: "reject" },
      { decision: "request_information", requested_items: ["branch_photo"] },
      { decision: "request_information", requested_items: [], reason: "Quoi ?" },
      { decision: "request_information", requested_items: ["identity_document"], reason: "Pas pour une adresse." },
      { decision: "restrict", reason: "Non.", permitted_activities: ["answer_requests"] },
    ]) {
      expect((await decideAs(admin.access, at.later, body)).statusCode, JSON.stringify(body)).toBe(422);
    }
    expect((await decideAs(admin.access, at.later, { decision: "approve" }, 1, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
  });
});
