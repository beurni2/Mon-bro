// Studio's reported requests (slice 8's part 4, docs/plans/stage-2-support.md section 5; S05; spec §19; ux §19;
// FQ69, FQ71, FQ74; T1, T7, T8, T13, T24, T46, T54): the queue of requests branches reported, open first; a
// reported request as Studio reads it, never its budget; a removal's preview, the operator's own for ten
// minutes; a dismissal of exactly the open reports read; a removal applied as previewed, which every branch,
// offer and thread reads and its buyer reads removed, its reservations kept and still handed over or
// cancelled; reportIntent's limit; the races the request's lock settles; and migration 0035's rules.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { BUDGET, Counter, idOf, items, keyed, made, TOTAL, type Seller, type Who } from "../counter/counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const MINUTE_MS = 60_000;
const REFUSED = "23000";
const NOTE = "Numéro de téléphone dans la description";
const REMOVING = { reason: "Coordonnées dans la description" };
const DISMISSING = "La demande décrit un produit du catalogue.";

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const nowIso = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const inMinutes = (minutes: number) =>
  new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + minutes * MINUTE_MS).toISOString();
const nowhere = (prefix: string) => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 22)}`;

// ---- The routes.

const reportLead = (
  who: Who,
  branchId: string,
  intentId: string,
  body: Json = { reason: "contact_details", note: NOTE },
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/branches/${branchId}/leads/${intentId}/reports`, who?.access, {
    payload: body,
    headers: keyed(key),
  });
const queue = (who: Who, query = "") => call(kit, "GET", `/v1/studio/intent-reports?${query}`, who?.access);
const studioIntent = (who: Who, intentId: string) => call(kit, "GET", `/v1/studio/intents/${intentId}`, who?.access);
const preview = (who: Who, intentId: string) =>
  call(kit, "POST", "/v1/studio/intent-removal-previews", who?.access, { payload: { intent_id: intentId } });
const dismiss = (
  who: Who,
  intentId: string,
  reportIds: readonly string[],
  reason = DISMISSING,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/studio/intents/${intentId}/report-dismissals`, who?.access, {
    payload: { report_ids: [...reportIds], reason },
    headers: keyed(key),
  });
const remove = (who: Who, previewId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/studio/intent-removals", who?.access, {
    payload: { preview_id: previewId, ...REMOVING },
    headers: keyed(key),
  });
const buyerIntent = (who: Who, intentId: string) => call(kit, "GET", `/v1/intents/${intentId}`, who?.access);
const buyerOffer = (who: Who, offerId: string) => call(kit, "GET", `/v1/offers/${offerId}`, who?.access);
const branchOffer = (who: Who, branchId: string, offerId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/offers/${offerId}`, who?.access);
const leads = (who: Who, branchId: string) => call(kit, "GET", `/v1/branches/${branchId}/leads`, who?.access);
const lead = (who: Who, branchId: string, intentId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/leads/${intentId}`, who?.access);
const openLead = (who: Who, intentId: string, branchId: string) =>
  call(kit, "POST", `/v1/intents/${intentId}/threads`, who?.access, {
    payload: { branch_id: branchId },
    headers: keyed(randomUUID()),
  });
const threadState = async (who: Who, threadId: string) =>
  ((await call(kit, "GET", `/v1/threads/${threadId}/messages`, who?.access)).json<Json>()["thread"] as Json)["state"];
const edit = (who: Who, intentId: string, version: number) =>
  call(kit, "PATCH", `/v1/intents/${intentId}`, who?.access, {
    payload: { quantity: 2 },
    headers: { "if-match": `"${String(version)}"` },
  });
const close = (who: Who, intentId: string, version: number) =>
  call(kit, "POST", `/v1/intents/${intentId}/closure`, who?.access, {
    payload: {},
    headers: { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() },
  });
const cancel = (who: Who, reservationId: string, version: number) =>
  call(kit, "POST", `/v1/reservations/${reservationId}/cancellation`, who?.access, {
    payload: {},
    headers: { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() },
  });
const reissue = (who: Who, reservationId: string) =>
  call(kit, "POST", `/v1/reservations/${reservationId}/pickup-code-reissues`, who?.access, {
    payload: {},
    headers: keyed(randomUUID()),
  });

/** Every page of the queue `query` filters, at 50 a page. */
async function allQueued(who: Who, query = ""): Promise<Json[]> {
  const listed: Json[] = [];
  let cursor: string | undefined;
  do {
    const answer = await queue(who, `limit=50${query}${cursor === undefined ? "" : `&cursor=${cursor}`}`);
    expect(answer.statusCode, answer.body).toBe(200);
    const page = answer.json<Json>();
    listed.push(...(page["items"] as Json[]));
    cursor = page["next_cursor"] as string | undefined;
  } while (cursor !== undefined);
  return listed;
}

async function referenceOf(userId: string): Promise<string> {
  const [row] = await kit.sql<{ reference: string }[]>`SELECT reference FROM app.app_user WHERE id = ${userId}`;
  if (row === undefined) throw new Error("moderation: an account without its reference");
  return row.reference;
}

async function versionOf(intentId: string): Promise<number> {
  const [row] = await kit.sql<{ version: number }[]>`SELECT version FROM app.intent WHERE id = ${intentId}`;
  return row?.version ?? 0;
}

/**
 * A fresh zone and shop, a buyer's request there and the shop's offer on it, then `reports` reports of the
 * request by a clerk of the shop's, a minute apart: the request, the shop, the clerk and the reports' ids.
 */
async function reported(reports = 1, zone?: { id: string }, at?: Seller) {
  const where = zone ?? (await counter.area());
  const shop = at ?? (await counter.seller(where.id, 2));
  const awa = await counter.shopper([where.id]);
  const intent = await counter.published(awa);
  const offer = await counter.offered(intent, shop);
  const clerk = await counter.clerk(shop);
  const reportIds: string[] = [];
  for (let n = 0; n < reports; n += 1) {
    if (n > 0) kit.clock.advance(MINUTE_MS);
    const reason = n === 0 ? "contact_details" : "spam";
    reportIds.push(idOf(made(await reportLead(clerk, shop.branchId, idOf(intent), { reason, note: NOTE }))));
  }
  return { zone: where, at: shop, awa, intent, offer, clerk, reportIds };
}

/** Runs `write` in a savepoint and answers its SQLSTATE, or "ok", undoing it either way. */
async function sqlState(tx: TransactionSql, write: (sp: TransactionSql) => Promise<unknown>): Promise<string> {
  try {
    await tx.savepoint(async (sp) => {
      await write(sp);
      await sp`SELECT 1/0`;
    });
    return "ok";
  } catch (error) {
    const code = (error as { code?: string }).code ?? "unknown";
    return code === "22012" ? "ok" : code;
  }
}

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("S05's queue and a reported request (spec §19; ux §19; T7, T8, T13)", () => {
  it("lists the reported requests for support and admin, open first, each by its first report: the product, the buyer's account reference, the reasons; never the budget; finance and an app account FORBIDDEN", async () => {
    const zone = await counter.area();
    const first = await reported(2, zone);
    kit.clock.advance(MINUTE_MS);
    const second = await reported(1, zone, first.at);
    const [admin, support, finance] = [
      await operator(kit, "admin"),
      await operator(kit, "support"),
      await operator(kit, "finance"),
    ];
    const reportedAt = async (reportId: string) => {
      const [row] = await kit.sql<
        { at: Date }[]
      >`SELECT created_at AS at FROM app.intent_report WHERE id = ${reportId}`;
      return row?.at.toISOString();
    };
    const rowOf = async (scene: Awaited<ReturnType<typeof reported>>, reasons: string[]) => ({
      intent_id: idOf(scene.intent),
      title: expect.stringContaining("Smart TV") as unknown,
      condition: "new",
      quantity: 1,
      buyer: await referenceOf(scene.awa.id),
      reasons,
      reports: reasons.length,
      state: "open",
      first_reported_at: await reportedAt(scene.reportIds[0] ?? ""),
    });
    const expected = [await rowOf(first, ["contact_details", "spam"]), await rowOf(second, ["contact_details"])];
    for (const who of [admin, support]) {
      const answer = await queue(who, `zone_id=${zone.id}`);
      expect(answer.statusCode, answer.body).toBe(200);
      expect(answer.json<Json>()).toEqual({ items: expected, server_time: nowIso() });
      for (const leak of [String(BUDGET), "271 846", first.awa.id, first.awa.phone.slice(-8), NOTE]) {
        expect(answer.body).not.toContain(leak);
      }
    }
    expect(await allQueued(admin, `&zone_id=${zone.id}&state=decided`)).toEqual([]);
    expect((await allQueued(admin, "&state=open")).map((item) => item["intent_id"])).toEqual(
      expect.arrayContaining([idOf(first.intent), idOf(second.intent)]),
    );
    for (const who of [finance, first.awa]) {
      for (const answer of [await queue(who), await studioIntent(who, idOf(first.intent))]) {
        expect([answer.statusCode, codeOf(answer)]).toEqual([403, "FORBIDDEN"]);
      }
    }
    expect((await queue(undefined)).statusCode).toBe(401);
  });

  it("pages the queue from where each page left it: a request decided between two pages leaves the open ones after it in place; a cursor that isn't one INVALID_REQUEST", async () => {
    const zone = await counter.area();
    const first = await reported(1, zone);
    kit.clock.advance(MINUTE_MS);
    const second = await reported(1, zone, first.at);
    const admin = await operator(kit, "admin");
    const page = async (query: string) => {
      const answer = await queue(admin, `zone_id=${zone.id}&limit=1${query}`);
      expect(answer.statusCode, answer.body).toBe(200);
      const read = answer.json<Json>();
      return {
        ids: (read["items"] as Json[]).map((item) => item["intent_id"]),
        cursor: read["next_cursor"] as string | undefined,
      };
    };
    const one = await page("&state=open");
    expect(one.ids).toEqual([idOf(first.intent)]);
    made(await dismiss(admin, idOf(first.intent), first.reportIds));
    const next = await page(`&state=open&cursor=${one.cursor ?? ""}`);
    expect([next.ids, next.cursor]).toEqual([[idOf(second.intent)], undefined]);
    const open = await page("");
    expect(open.ids).toEqual([idOf(second.intent)]);
    const decided = await page(`&cursor=${open.cursor ?? ""}`);
    expect([decided.ids, decided.cursor]).toEqual([[idOf(first.intent)], undefined]);
    expect((await queue(admin, `zone_id=${zone.id}&state=decided`)).json<Json>()["items"]).toEqual([
      expect.objectContaining({ intent_id: idOf(first.intent), state: "decided", outcome: "dismissed" }),
    ]);
    for (const cursor of [idOf(second.intent), `o.${nowhere("int")}`, `x.${idOf(second.intent)}`, "o."]) {
      const refused = await queue(admin, `cursor=${encodeURIComponent(cursor)}`);
      expect([refused.statusCode, refused.json<Json>()["param"]]).toEqual([422, "cursor"]);
    }
  });

  it("reads a reported request for support and admin: its terms, its buyer by reference, its reports with their notes, its offers by branch with their totals, its threads and reservations counted; never the budget; one no one reported, or none, NOT_FOUND", async () => {
    const { at, awa, intent, offer, clerk, reportIds } = await reported(1);
    made(await openLead(clerk, idOf(intent), at.branchId));
    const [admin, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    const [report] = await kit.sql<
      { at: Date }[]
    >`SELECT created_at AS at FROM app.intent_report WHERE id = ${reportIds[0] ?? ""}`;
    for (const who of [admin, support]) {
      const answer = await studioIntent(who, idOf(intent));
      expect(answer.statusCode, answer.body).toBe(200);
      const value = answer.json<Json>();
      expect(value).toMatchObject({
        id: idOf(intent),
        state: "active",
        buyer: await referenceOf(awa.id),
        condition: "new",
        quantity: 1,
        description: "Un écran pour le salon",
        accepts_alternatives: false,
        warranty: "preferred",
        photos: [],
        reports: [
          {
            id: reportIds[0],
            state: "open",
            branch: { id: at.branchId, merchant_id: at.merchantId },
            reason: "contact_details",
            note: NOTE,
            received_at: report?.at.toISOString(),
          },
        ],
        offers: [{ id: idOf(offer), branch: { id: at.branchId }, state: "sent", total_xof: TOTAL }],
        threads: 1,
        reservations: 0,
        decisions: [],
        expires_at: intent["expires_at"],
        created_at: intent["created_at"],
        server_time: nowIso(),
      });
      expect(value["requirements"]).toEqual(intent["requirements"]);
      expect(value["zones"]).toEqual([expect.objectContaining({ id: expect.any(String) as unknown })]);
      for (const leak of [String(BUDGET), awa.id, awa.phone.slice(-8), clerk.id])
        expect(answer.body).not.toContain(leak);
    }
    const unreported = await counter.published(awa);
    for (const id of [idOf(unreported), nowhere("int")]) {
      expect([(await studioIntent(admin, id)).statusCode, codeOf(await studioIntent(admin, id))]).toEqual([
        404,
        "NOT_FOUND",
      ]);
    }
  });
});

describe("previewStudioIntentRemoval (ux §19's review before deciding; T1, T7)", () => {
  it("counts what a removal would do: the open offers by branch, the threads open, the reservations held; the operator's own for ten minutes; changes nothing", async () => {
    const { zone, at, awa, intent, offer, clerk } = await reported(1);
    const other = await counter.seller(zone.id, 2);
    const second = await counter.offered(intent, other);
    made(await openLead(clerk, idOf(intent), at.branchId));
    const [admin, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    const before = await versionOf(idOf(intent));
    for (const who of [admin, support]) {
      const answer = await preview(who, idOf(intent));
      expect(answer.statusCode, answer.body).toBe(200);
      const value = answer.json<Json>();
      expect(value).toEqual({
        preview_id: expect.stringMatching(/^prv_/u) as unknown,
        intent_id: idOf(intent),
        buyer: await referenceOf(awa.id),
        offers: expect.arrayContaining([
          expect.objectContaining({ id: idOf(offer), state: "sent", total_xof: TOTAL }),
          expect.objectContaining({ id: idOf(second), state: "sent", total_xof: TOTAL }),
        ]) as unknown,
        effect: { offers_suspended: 2, threads_read_only: 1, reservations_kept: 0 },
        expires_at: inMinutes(10),
        server_time: nowIso(),
      });
      expect(answer.body).not.toContain(String(BUDGET));
      const [row] = await kit.sql<{ operator_id: string }[]>`
        SELECT operator_id FROM app.intent_removal_preview WHERE id = ${value["preview_id"] as string}`;
      expect(row?.operator_id).toBe(who.id);
    }
    expect(await versionOf(idOf(intent))).toBe(before);
  });

  it("answers NOT_FOUND naming intent_id for a request no one reported; STATE_CONFLICT for one removed or closed by its buyer; FORBIDDEN for finance", async () => {
    const { awa, intent } = await reported(1);
    const [admin, finance] = [await operator(kit, "admin"), await operator(kit, "finance")];
    for (const id of [idOf(await counter.published(awa)), nowhere("int")]) {
      expect((await preview(admin, id)).json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "intent_id" });
    }
    expect(codeOf(await preview(finance, idOf(intent)))).toBe("FORBIDDEN");
    expect((await close(awa, idOf(intent), await versionOf(idOf(intent)))).statusCode).toBe(201);
    expect(codeOf(await preview(admin, idOf(intent)))).toBe("STATE_CONFLICT");
    const next = await reported(1);
    made(await remove(admin, idOf(made200(await preview(admin, idOf(next.intent))))));
    expect(codeOf(await preview(admin, idOf(next.intent)))).toBe("STATE_CONFLICT");
  });
});

/** A 200's body, its preview's id under `id`. */
function made200(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 200) throw new Error(`moderation: expected 200, answered ${answer.body}`);
  const value = answer.json<Json>();
  return { ...value, id: value["preview_id"] };
}

describe("removeStudioIntent (spec §19; FQ69, FQ71, FQ74; T46, T54)", () => {
  it("removes the request as previewed, for an admin: removed one version up; out of every branch's queue, its offer ended for its branch and suspended for its buyer, its thread read-only; its buyer reads it removed and can't change it; every open report decided; the audit row and intent.removed with its id alone", async () => {
    const { zone, at, awa, intent, offer, clerk, reportIds } = await reported(2);
    const threadId = idOf(made(await openLead(clerk, idOf(intent), at.branchId)));
    // A branch the request admits that never offered: its lead open until the removal.
    const quiet = await counter.seller(zone.id, 2);
    const quietClerk = await counter.clerk(quiet);
    expect(items(await leads(quietClerk, quiet.branchId)).map(idOf)).toContain(idOf(intent));
    const [admin, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    const previewed = made200(await preview(admin, idOf(intent)));
    expect(codeOf(await remove(support, idOf(previewed)))).toBe("FORBIDDEN");
    expect((await remove(admin, idOf(previewed), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    const before = await versionOf(idOf(intent));
    kit.clock.advance(MINUTE_MS);
    const key = randomUUID();
    const answer = await remove(admin, idOf(previewed), key);
    expect(answer.statusCode, answer.body).toBe(201);
    const decision = answer.json<Json>();
    expect(decision).toEqual({
      id: expect.stringMatching(/^dec_/u) as unknown,
      intent_id: idOf(intent),
      outcome: "removed",
      reason: REMOVING.reason,
      by: expect.objectContaining({ user_id: admin.id }) as unknown,
      decided_at: nowIso(),
      reports_decided: 2,
      applied: { offers_suspended: 1, threads_read_only: 1, reservations_kept: 0 },
      suspended_offers: [
        {
          id: idOf(offer),
          branch: expect.objectContaining({ id: at.branchId }) as unknown,
          state: "ended",
          total_xof: TOTAL,
        },
      ],
    });
    expect(made(await remove(admin, idOf(previewed), key))).toEqual(decision);
    expect(codeOf(await remove(admin, idOf(previewed)))).toBe("PREVIEW_STALE");
    // The request: removed, one version up, its reports decided by the removal.
    expect(await kit.sql`SELECT state, version FROM app.intent WHERE id = ${idOf(intent)}`).toEqual([
      { state: "removed", version: before + 1 },
    ]);
    expect(
      await kit.sql`SELECT id, decision_id FROM app.intent_report WHERE intent_id = ${idOf(intent)} ORDER BY id COLLATE "C"`,
    ).toEqual([...reportIds].sort().map((id) => ({ id, decision_id: idOf(decision) })));
    // Studio reads it removed, its offer ended for its branch, the removal first among its decisions.
    expect((await studioIntent(admin, idOf(intent))).json<Json>()).toMatchObject({
      state: "removed",
      offers: [{ id: idOf(offer), state: "ended" }],
      decisions: [decision],
    });
    expect((await allQueued(admin, "&state=decided")).find((item) => item["intent_id"] === idOf(intent))).toMatchObject(
      { state: "decided", outcome: "removed", reports: 2 },
    );
    // Every branch: no longer an open lead. The one that offered reads its lead, offer and thread ended
    // (FQ69: "Demande indisponible", whatever ended it); the one that never offered no longer reads it (T7).
    expect(items(await leads(clerk, at.branchId)).find((item) => idOf(item) === idOf(intent))).toMatchObject({
      state: "ended",
    });
    expect((await lead(clerk, at.branchId, idOf(intent))).json<Json>()).toMatchObject({ state: "ended" });
    expect(items(await leads(quietClerk, quiet.branchId)).map(idOf)).not.toContain(idOf(intent));
    expect((await lead(quietClerk, quiet.branchId, idOf(intent))).statusCode).toBe(404);
    expect((await branchOffer(at.owner, at.branchId, idOf(offer))).json<Json>()["state"]).toBe("ended");
    expect([await threadState(awa, threadId), await threadState(clerk, threadId)]).toEqual(["read_only", "read_only"]);
    // Its buyer: removed, the offer suspended, nothing to change; never who reported it or why.
    const seen = await buyerIntent(awa, idOf(intent));
    expect(seen.json<Json>()["state"]).toBe("removed");
    for (const leak of [NOTE, REMOVING.reason, clerk.id, "report"]) expect(seen.body).not.toContain(leak);
    expect((await buyerOffer(awa, idOf(offer))).json<Json>()["state"]).toBe("suspended");
    expect(codeOf(await edit(awa, idOf(intent), before + 1))).toBe("STATE_CONFLICT");
    expect(codeOf(await close(awa, idOf(intent), before + 1))).toBe("STATE_CONFLICT");
    // No branch reports it any more: it's no lead (T7).
    expect([(await reportLead(clerk, at.branchId, idOf(intent))).statusCode]).toEqual([404]);
    // Its event, its id alone (T46); the audit row with the reason.
    expect(
      await kit.sql`SELECT payload FROM app.outbox_event WHERE aggregate_id = ${idOf(intent)} AND event_type = 'intent.removed'`,
    ).toEqual([{ payload: { intent_id: idOf(intent) } }]);
    expect(
      await kit.sql`SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${idOf(intent)}`,
    ).toEqual([{ actor_id: admin.id, action: "intent.remove", target_type: "intent", reason: REMOVING.reason }]);
  });

  it("goes stale: another operator's preview NOT_FOUND naming preview_id; one past its ten minutes, or whose offers or counts moved, or whose request was closed since, PREVIEW_STALE", async () => {
    const { zone, awa, intent } = await reported(1);
    const [admin, other] = [await operator(kit, "admin"), await operator(kit, "admin")];
    const previewed = made200(await preview(admin, idOf(intent)));
    expect((await remove(other, idOf(previewed))).json<Json>()).toMatchObject({
      code: "NOT_FOUND",
      param: "preview_id",
    });
    expect((await remove(admin, nowhere("prv"))).json<Json>()).toMatchObject({
      code: "NOT_FOUND",
      param: "preview_id",
    });
    // A new offer since: the counts moved.
    await counter.offered(intent, await counter.seller(zone.id, 2));
    expect(codeOf(await remove(admin, idOf(previewed)))).toBe("PREVIEW_STALE");
    // Past its ten minutes (T1): stale at the instant.
    const fresh = made200(await preview(admin, idOf(intent)));
    kit.clock.advance(10 * MINUTE_MS);
    const late = await operator(kit, "admin");
    expect(codeOf(await remove(admin, idOf(fresh)))).toBe("PREVIEW_STALE");
    // Closed by its buyer since.
    const last = made200(await preview(late, idOf(intent)));
    const buyer = await counter.again(awa);
    expect((await close(buyer, idOf(intent), await versionOf(idOf(intent)))).statusCode).toBe(201);
    expect(codeOf(await remove(late, idOf(last)))).toBe("PREVIEW_STALE");
    expect(await kit.sql`SELECT state FROM app.intent WHERE id = ${idOf(intent)}`).toEqual([{ state: "closed" }]);
    expect(await kit.sql`SELECT 1 FROM app.intent_decision WHERE intent_id = ${idOf(intent)}`).toHaveLength(0);
  });

  it("keeps a removed request's reservations: counted in the preview; the code reissued and the goods handed over at the counter, or the reservation cancelled by its buyer, the request staying removed; a pickup problem holds it", async () => {
    const admin = await operator(kit, "admin");
    const reportedBy = async (intent: Json, at: Seller) => {
      const clerk = await counter.clerk(at);
      made(await reportLead(clerk, at.branchId, idOf(intent)));
      return clerk;
    };
    // Handed over after the removal.
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 3);
    const awa = await counter.shopper([zone.id]);
    const intent = await counter.published(awa);
    await reportedBy(intent, at);
    const reservation = await counter.reserved(awa, await counter.offered(intent, at));
    const previewed = made200(await preview(admin, idOf(intent)));
    expect(previewed["effect"]).toEqual({ offers_suspended: 0, threads_read_only: 0, reservations_kept: 1 });
    expect(made(await remove(admin, idOf(previewed)))["applied"]).toEqual(previewed["effect"]);
    expect(await kit.sql`SELECT state, reserved_until FROM app.intent WHERE id = ${idOf(intent)}`).toEqual([
      { state: "removed", reserved_until: null },
    ]);
    expect((await reissue(awa, idOf(reservation))).statusCode).toBe(201);
    const code = await counter.codeOf(awa, reservation);
    const handed = await counter.handedOver(at, reservation["purchase_id"] as string, code);
    expect(handed["receipt"]).toBeDefined();
    expect(await kit.sql`SELECT state FROM app.intent WHERE id = ${idOf(intent)}`).toEqual([{ state: "removed" }]);
    expect((await buyerIntent(awa, idOf(intent))).json<Json>()["state"]).toBe("removed");
    // Cancelled by its buyer after the removal.
    const bea = await counter.shopper([zone.id]);
    const other = await counter.published(bea);
    await reportedBy(other, at);
    const held = await counter.reserved(bea, await counter.offered(other, at));
    made(await remove(admin, idOf(made200(await preview(admin, idOf(other))))));
    const cancelled = await cancel(bea, idOf(held), held["version"] as number);
    expect(cancelled.statusCode, cancelled.body).toBe(201);
    expect(await kit.sql`SELECT state FROM app.intent WHERE id = ${idOf(other)}`).toEqual([{ state: "removed" }]);
    // A pickup problem on a reservation of a removed request holds it; the request keeps no end.
    const cleo = await counter.shopper([zone.id]);
    const third = await counter.published(cleo);
    await reportedBy(third, at);
    const kept = await counter.reserved(cleo, await counter.offered(third, at));
    made(await remove(admin, idOf(made200(await preview(admin, idOf(third))))));
    await counter.held(cleo, idOf(kept));
    expect(await kit.sql`SELECT on_hold, state FROM app.reservation WHERE id = ${idOf(kept)}`).toEqual([
      { on_hold: true, state: "reserved" },
    ]);
    expect(await kit.sql`SELECT state, reserved_until FROM app.intent WHERE id = ${idOf(third)}`).toEqual([
      { state: "removed", reserved_until: null },
    ]);
  });
});

describe("dismissStudioIntentReports (spec §19; FQ71; T54)", () => {
  it("dismisses exactly the open reports read, for an admin: the request stays as it is; a report since, or one named decided, STATE_CONFLICT; a later report opens it again; the audit row, and no event", async () => {
    const { at, awa, intent, clerk, reportIds } = await reported(2);
    const [admin, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    expect(codeOf(await dismiss(support, idOf(intent), reportIds))).toBe("FORBIDDEN");
    expect((await dismiss(admin, idOf(intent), reportIds, DISMISSING, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect(codeOf(await dismiss(admin, nowhere("int"), reportIds))).toBe("NOT_FOUND");
    expect(codeOf(await dismiss(admin, idOf(await counter.published(awa)), reportIds))).toBe("NOT_FOUND");
    // Not every open report named: read the request again.
    expect(codeOf(await dismiss(admin, idOf(intent), reportIds.slice(0, 1)))).toBe("STATE_CONFLICT");
    expect(codeOf(await dismiss(admin, idOf(intent), [...reportIds, nowhere("rpt")]))).toBe("STATE_CONFLICT");
    const before = await versionOf(idOf(intent));
    // S01's overview counts the requests with a report not decided (getStudioOverview's intent_reports).
    const overview = async () =>
      (((await call(kit, "GET", "/v1/studio/overview", admin.access)).json<Json>()["queues"] as Json[]).find(
        (one) => one["queue"] === "intent_reports",
      ) ?? {})["open"] as number;
    const counted = await overview();
    kit.clock.advance(MINUTE_MS);
    const key = randomUUID();
    const answer = await dismiss(admin, idOf(intent), [...reportIds].reverse(), DISMISSING, key);
    expect(answer.statusCode, answer.body).toBe(201);
    const decision = answer.json<Json>();
    expect(decision).toEqual({
      id: expect.stringMatching(/^dec_/u) as unknown,
      intent_id: idOf(intent),
      outcome: "dismissed",
      reason: DISMISSING,
      by: expect.objectContaining({ user_id: admin.id }) as unknown,
      decided_at: nowIso(),
      reports_decided: 2,
    });
    expect(made(await dismiss(admin, idOf(intent), [...reportIds].reverse(), DISMISSING, key))).toEqual(decision);
    // The same key with the reports in another order is another body (T54).
    expect(codeOf(await dismiss(admin, idOf(intent), reportIds, DISMISSING, key))).toBe("IDEMPOTENCY_MISMATCH");
    expect(codeOf(await dismiss(admin, idOf(intent), reportIds))).toBe("STATE_CONFLICT");
    expect(await versionOf(idOf(intent))).toBe(before);
    expect(await overview()).toBe(counted - 1);
    expect((await buyerIntent(awa, idOf(intent))).json<Json>()["state"]).toBe("active");
    expect(items(await leads(clerk, at.branchId)).map(idOf)).toContain(idOf(intent));
    expect(
      await kit.sql`SELECT 1 FROM app.outbox_event WHERE aggregate_id = ${idOf(intent)} AND event_type = 'intent.removed'`,
    ).toHaveLength(0);
    expect(
      await kit.sql`SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${idOf(intent)}`,
    ).toEqual([{ actor_id: admin.id, action: "intent_reports.dismiss", target_type: "intent", reason: DISMISSING }]);
    // A report since: open again, first among the open by its first report; dismissed in turn.
    kit.clock.advance(MINUTE_MS);
    const third = idOf(made(await reportLead(clerk, at.branchId, idOf(intent))));
    expect((await allQueued(admin, "&state=open")).find((item) => item["intent_id"] === idOf(intent))).toMatchObject({
      state: "open",
      reports: 3,
    });
    expect(await overview()).toBe(counted);
    // Each report says whether a decision decided it: the dismissal names the open ones.
    expect(
      ((await studioIntent(admin, idOf(intent))).json<Json>()["reports"] as Json[]).map((one) => [
        one["id"],
        one["state"],
      ]),
    ).toEqual([...reportIds.map((id) => [id, "decided"]), [third, "open"]]);
    kit.clock.advance(MINUTE_MS);
    const again = made(await dismiss(admin, idOf(intent), [third]));
    expect(again["reports_decided"]).toBe(1);
    expect(
      ((await studioIntent(admin, idOf(intent))).json<Json>()["decisions"] as Json[]).map((one) => one["id"]),
    ).toEqual([idOf(again), idOf(decision)]);
    // A removed request's reports: nothing to dismiss.
    const next = await reported(1);
    made(await remove(admin, idOf(made200(await preview(admin, idOf(next.intent))))));
    expect(codeOf(await dismiss(admin, idOf(next.intent), next.reportIds))).toBe("STATE_CONFLICT");
  });
});

describe("reportIntent's limit (spec §19; the app lane's rule of 14 December)", () => {
  it("counts 20 reports in ten minutes per account, before anything is looked up; an answered key passes and nothing refused is kept", async () => {
    const { at, intent, clerk } = await reported(0);
    await kit.sql`
      INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
      VALUES (${clerk.id}, 'intent_reports', ${nowIso()}, 19)`;
    const key = randomUUID();
    const first = made(await reportLead(clerk, at.branchId, idOf(intent), { reason: "spam" }, key));
    const refusedKey = randomUUID();
    for (const answer of [
      await reportLead(clerk, at.branchId, idOf(intent), { reason: "spam" }, refusedKey),
      await reportLead(clerk, at.branchId, nowhere("int"), { reason: "spam" }),
    ]) {
      expect(answer.statusCode).toBe(429);
      expect(answer.json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: 600 });
    }
    expect(made(await reportLead(clerk, at.branchId, idOf(intent), { reason: "spam" }, key))).toEqual(first);
    expect(await kit.sql`SELECT count(*)::int AS n FROM app.intent_report WHERE user_id = ${clerk.id}`).toEqual([
      { n: 1 },
    ]);
    kit.clock.advance(10 * MINUTE_MS);
    const later = await counter.again(clerk);
    expect((await reportLead(later, at.branchId, idOf(intent), { reason: "spam" }, refusedKey)).statusCode).toBe(201);
  });
});

describe("the request's lock settles a decision and a report (T24; ADR-042's request)", () => {
  const lockOf = (intentId: string) => (tx: TransactionSql) =>
    tx`SELECT 1 FROM app.intent WHERE id = ${intentId} FOR UPDATE`;

  it("a removal and a branch's report: the removal first, the report NOT_FOUND; the report first, the removal decides it too", async () => {
    const admin = await operator(kit, "admin");
    const one = await reported(1);
    const previewed = made200(await preview(admin, idOf(one.intent)));
    const [removal, late] = await counter.inTurn(
      lockOf(idOf(one.intent)),
      () => remove(admin, idOf(previewed)),
      () => reportLead(one.clerk, one.at.branchId, idOf(one.intent)),
    );
    expect([removal.statusCode, late.statusCode]).toEqual([201, 404]);
    expect(removal.json<Json>()["reports_decided"]).toBe(1);
    const two = await reported(1);
    const second = made200(await preview(admin, idOf(two.intent)));
    const [report, removed] = await counter.inTurn(
      lockOf(idOf(two.intent)),
      () => reportLead(two.clerk, two.at.branchId, idOf(two.intent)),
      () => remove(admin, idOf(second)),
    );
    expect([report.statusCode, removed.statusCode]).toEqual([201, 201]);
    expect(removed.json<Json>()["reports_decided"]).toBe(2);
    expect(
      await kit.sql`SELECT count(*)::int AS n FROM app.intent_report WHERE intent_id = ${idOf(two.intent)} AND decision_id IS NULL`,
    ).toEqual([{ n: 0 }]);
  });

  it("a dismissal and a branch's report: the dismissal first, the report opens it again; the report first, the dismissal STATE_CONFLICT; two removals: one, the other PREVIEW_STALE", async () => {
    const admin = await operator(kit, "admin");
    const one = await reported(1);
    const [dismissal, report] = await counter.inTurn(
      lockOf(idOf(one.intent)),
      () => dismiss(admin, idOf(one.intent), one.reportIds),
      () => reportLead(one.clerk, one.at.branchId, idOf(one.intent)),
    );
    expect([dismissal.statusCode, report.statusCode]).toEqual([201, 201]);
    expect(
      await kit.sql`SELECT count(*)::int AS n FROM app.intent_report WHERE intent_id = ${idOf(one.intent)} AND decision_id IS NULL`,
    ).toEqual([{ n: 1 }]);
    const two = await reported(1);
    const [first, after] = await counter.inTurn(
      lockOf(idOf(two.intent)),
      () => reportLead(two.clerk, two.at.branchId, idOf(two.intent)),
      () => dismiss(admin, idOf(two.intent), two.reportIds),
    );
    expect([first.statusCode, codeOf(after)]).toEqual([201, "STATE_CONFLICT"]);
    const three = await reported(1);
    const other = await operator(kit, "admin");
    const [a, b] = [
      made200(await preview(admin, idOf(three.intent))),
      made200(await preview(other, idOf(three.intent))),
    ];
    const both = await counter.inTurn(
      lockOf(idOf(three.intent)),
      () => remove(admin, idOf(a)),
      () => remove(other, idOf(b)),
    );
    expect(both.map((answer) => [answer.statusCode, codeOf(answer)])).toEqual([
      [201, undefined],
      [409, "PREVIEW_STALE"],
    ]);
    expect(
      await kit.sql`SELECT count(*)::int AS n FROM app.intent_decision WHERE intent_id = ${idOf(three.intent)}`,
    ).toEqual([{ n: 1 }]);
  });

  it("a removal and its buyer's reservation: the reservation first, the removal PREVIEW_STALE (its counts moved); the removal first, the offer suspended and nothing reserved", async () => {
    const admin = await operator(kit, "admin");
    const one = await reported(1);
    const previewed = made200(await preview(admin, idOf(one.intent)));
    const [reserving, removal] = await counter.inTurn(
      lockOf(idOf(one.intent)),
      () =>
        call(kit, "POST", "/v1/reservations", one.awa.access, {
          payload: {
            source: { type: "offer", offer_id: idOf(one.offer), offer_version: one.offer["version"] },
            branch_id: one.at.branchId,
            variant_id: ((one.offer["product"] as Json)["variant"] as Json)["id"],
            quantity: one.offer["quantity"],
            accepted_total_xof: one.offer["total_xof"],
          },
          headers: keyed(randomUUID()),
        }),
      () => remove(admin, idOf(previewed)),
    );
    expect([reserving.statusCode, codeOf(removal)]).toEqual([201, "PREVIEW_STALE"]);
    const two = await reported(1);
    const second = made200(await preview(admin, idOf(two.intent)));
    const [removed, late] = await counter.inTurn(
      lockOf(idOf(two.intent)),
      () => remove(admin, idOf(second)),
      () =>
        call(kit, "POST", "/v1/reservations", two.awa.access, {
          payload: {
            source: { type: "offer", offer_id: idOf(two.offer), offer_version: two.offer["version"] },
            branch_id: two.at.branchId,
            variant_id: ((two.offer["product"] as Json)["variant"] as Json)["id"],
            quantity: two.offer["quantity"],
            accepted_total_xof: two.offer["total_xof"],
          },
          headers: keyed(randomUUID()),
        }),
    );
    expect(removed.statusCode).toBe(201);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await kit.sql`SELECT 1 FROM app.reservation WHERE intent_id = ${idOf(two.intent)}`).toHaveLength(0);
  });
});

describe("the database keeps the decisions (db/migrations/0035)", () => {
  it("decides a report once, by a decision on its request made after it; takes no report on a removed request, nor one decided already", async () => {
    const admin = await operator(kit, "admin");
    const one = await reported(1);
    const other = await reported(1);
    const decided = made(await dismiss(admin, idOf(other.intent), other.reportIds));
    await kit.sql
      .begin(async (tx) => {
        const at = nowIso();
        const reportId = one.reportIds[0] ?? "";
        // A dismissal of this request, by hand, at the report's own instant or later.
        const own = `dec_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
        await tx`
        INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at, reports_decided)
        VALUES (${own}, ${idOf(one.intent)}, 'dismissed', ${DISMISSING}, ${admin.id}, ${at}, 1)`;
        // Another request's decision, a report's other fields, a deletion: refused.
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.intent_report SET decision_id = ${idOf(decided)} WHERE id = ${reportId}`,
          ),
        ).toBe(REFUSED);
        expect(await sqlState(tx, (sp) => sp`UPDATE app.intent_report SET note = 'autre' WHERE id = ${reportId}`)).toBe(
          REFUSED,
        );
        expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_report WHERE id = ${reportId}`)).toBe(REFUSED);
        expect(
          await sqlState(tx, (sp) => sp`UPDATE app.intent_report SET decision_id = ${own} WHERE id = ${reportId}`),
        ).toBe("ok");
        // Decided once: never again, nor undone.
        await tx`UPDATE app.intent_report SET decision_id = ${own} WHERE id = ${reportId}`;
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.intent_report SET decision_id = ${idOf(decided)} WHERE id = ${reportId}`,
          ),
        ).toBe(REFUSED);
        expect(
          await sqlState(tx, (sp) => sp`UPDATE app.intent_report SET decision_id = NULL WHERE id = ${reportId}`),
        ).toBe(REFUSED);
        // A report comes undecided, on a request still shown.
        const fresh = (decision: string | null) => (sp: TransactionSql) =>
          sp`INSERT INTO app.intent_report (id, intent_id, branch_id, user_id, revision, reason, created_at, decision_id)
           VALUES (${`rpt_${randomUUID().replaceAll("-", "").slice(0, 22)}`}, ${idOf(one.intent)}, ${one.at.branchId},
                   ${one.clerk.id}, 1, 'spam', ${at}, ${decision})`;
        expect(await sqlState(tx, fresh(own))).toBe(REFUSED);
        expect(await sqlState(tx, fresh(null))).toBe("ok");
        await tx`UPDATE app.intent SET state = 'removed', version = version + 1, updated_at = ${at} WHERE id = ${idOf(one.intent)}`;
        expect(await sqlState(tx, fresh(null))).toBe(REFUSED);
        // A decision and a preview never change.
        expect(await sqlState(tx, (sp) => sp`UPDATE app.intent_decision SET reason = 'autre' WHERE id = ${own}`)).toBe(
          REFUSED,
        );
        expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_decision WHERE id = ${own}`)).toBe(REFUSED);
        await tx`SELECT 1/0`.catch(() => undefined);
        throw new Error("rollback");
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== "rollback") throw error;
      });
  });

  it("takes a removal only of a request removed at its instant, from that operator's own preview of it before it expired, once; a dismissal only of a request still shown, deciding at least one report", async () => {
    const [admin, other] = [await operator(kit, "admin"), await operator(kit, "admin")];
    const one = await reported(1);
    const previewed = made200(await preview(admin, idOf(one.intent)));
    await kit.sql
      .begin(async (tx) => {
        const at = nowIso();
        const id = () => `dec_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
        const removal =
          (by: string, previewId: string, decidedAt = at) =>
          (sp: TransactionSql) =>
            sp`INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at, reports_decided,
                                            preview_id, offers_suspended, threads_read_only, reservations_kept, offer_ids)
           VALUES (${id()}, ${idOf(one.intent)}, 'removed', ${REMOVING.reason}, ${by}, ${decidedAt}, 1, ${previewId},
                   1, 0, 0, ${[idOf(one.offer)]}::app.id[])`;
        const dismissal = (reports: number) => (sp: TransactionSql) =>
          sp`INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at, reports_decided)
           VALUES (${id()}, ${idOf(one.intent)}, 'dismissed', ${DISMISSING}, ${admin.id}, ${at}, ${reports})`;
        // Not removed yet: no removal; a dismissal of no report: refused by its CHECK.
        expect(await sqlState(tx, removal(admin.id, idOf(previewed)))).toBe(REFUSED);
        expect(await sqlState(tx, dismissal(0))).toBe("23514");
        expect(await sqlState(tx, dismissal(1))).toBe("ok");
        await tx`UPDATE app.intent SET state = 'removed', version = version + 1, updated_at = ${at} WHERE id = ${idOf(one.intent)}`;
        // Removed: another operator's preview, a decision at another instant, a dismissal: refused.
        expect(await sqlState(tx, removal(other.id, idOf(previewed)))).toBe(REFUSED);
        expect(await sqlState(tx, removal(admin.id, idOf(previewed), inMinutes(1)))).toBe(REFUSED);
        expect(await sqlState(tx, dismissal(1))).toBe(REFUSED);
        // Its preview past its ten minutes: refused at the request's instant then.
        expect(
          await sqlState(tx, async (sp) => {
            await sp`UPDATE app.intent SET version = version + 1, updated_at = ${inMinutes(11)} WHERE id = ${idOf(one.intent)}`;
            await removal(admin.id, idOf(previewed), inMinutes(11))(sp);
          }),
        ).toBe(REFUSED);
        // A removal missing what it applied: refused by its CHECK, after the trigger let it by.
        expect(
          await sqlState(
            tx,
            (sp) => sp`INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at,
                                                        reports_decided, preview_id)
                       VALUES (${id()}, ${idOf(one.intent)}, 'removed', ${REMOVING.reason}, ${admin.id}, ${at}, 1,
                               ${idOf(previewed)})`,
          ),
        ).toBe("23514");
        expect(await sqlState(tx, removal(admin.id, idOf(previewed)))).toBe("ok");
        await removal(admin.id, idOf(previewed))(tx);
        expect(await sqlState(tx, removal(admin.id, idOf(previewed)))).toBe("23505");
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.intent_removal_preview SET offers_suspended = 0 WHERE id = ${idOf(previewed)}`,
          ),
        ).toBe(REFUSED);
        throw new Error("rollback");
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== "rollback") throw error;
      });
    // Rolled back: the request as it was.
    expect(await kit.sql`SELECT state FROM app.intent WHERE id = ${idOf(one.intent)}`).toEqual([{ state: "active" }]);
  });
});
