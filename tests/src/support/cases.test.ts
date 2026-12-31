// Support cases, slice 8's part 1 (docs/plans/stage-2-support.md section 2; spec §14, §17, §19, §32; B30,
// S04; FQ71 to FQ73; ADR-057; T1, T7, T8, T9, T13, T14, T22, T24, T46, T54): a buyer's case through its
// refusals in the contract's order, nothing written on any; the hold a pickup problem puts on its
// reservation, the lapse waiting and the counter refusing; the buyer's reads, additions and appeal;
// Studio's queue, steps and decisions by role, state and version; the hold lifted by FQ73's rule or the
// reservation cancelled once; and the races T24's locks settle, the case's lock first (ADR-057).
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakeEmbedding, lapseReservation, type ClaimedJob } from "@monbro/api/testing";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { BUDGET, Counter, idOf, items, keyed, made, refusalOf, type Seller, type Who } from "../counter/counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const STATEMENT = "Le vendeur ne retrouve pas l'écran réservé.";
const NOTE = "Note interne : le gérant confirme la rupture.";
const REASON = "Raison interne : stock introuvable au comptoir.";
const MESSAGE = "Nous avons contacté la boutique.";

const open = (who: Who, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/support-cases", who?.access, { payload: body, headers: keyed(key) });
const pickup = (reservationId: string, more: Json = {}): Json => ({
  kind: "pickup_problem",
  subject: { type: "reservation", id: reservationId },
  statement: STATEMENT,
  ...more,
});
const mine = (who: Who, caseId: string) => call(kit, "GET", `/v1/support-cases/${caseId}`, who?.access);
const myCases = (who: Who, query = "") => call(kit, "GET", `/v1/me/support-cases${query}`, who?.access);
const add = (who: Who, caseId: string, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/support-cases/${caseId}/messages`, who?.access, { payload: body, headers: keyed(key) });
const appeal = (who: Who, caseId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/support-cases/${caseId}/appeal`, who?.access, {
    payload: { statement: "Je conteste : l'écran était bien là." },
    headers: keyed(key),
  });
const queue = (who: Who, query = "") => call(kit, "GET", `/v1/studio/support-cases${query}`, who?.access);
const seen = (who: Who, caseId: string) => call(kit, "GET", `/v1/studio/support-cases/${caseId}`, who?.access);
const versioned = (version: number | null): Record<string, string> =>
  version === null ? {} : { "if-match": `"${String(version)}"` };
const step = (who: Who, caseId: string, body: Json, version: number | null, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/support-cases/${caseId}/actions`, who?.access, {
    payload: body,
    headers: { ...keyed(key), ...versioned(version) },
  });
const decide = (who: Who, caseId: string, body: Json, version: number | null, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/support-cases/${caseId}/resolution`, who?.access, {
    payload: body,
    headers: { ...keyed(key), ...versioned(version) },
  });
const resolve = (outcome: string): Json => ({ action: "resolve", outcome, message: MESSAGE, reason: REASON });
const reservationOf = (who: Who, id: string) => call(kit, "GET", `/v1/reservations/${id}`, who?.access);
/** The overview's count of cases not resolved (S04's tile). */
const waiting = async (who: Who) =>
  ((await call(kit, "GET", "/v1/studio/overview", who?.access)).json<Json>()["queues"] as Json[]).find(
    (one) => one["queue"] === "support_cases",
  )?.["open"];
/** An answer without its `server_time`, which every read moves. */
const timeless = (answer: LightMyRequestResponse): Json => {
  const { server_time: time, ...rest } = answer.json<Json>();
  expect(time).toEqual(expect.any(String));
  return rest;
};
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const micros = (instant: string): bigint => BigInt(Date.parse(instant)) * 1000n;

/** A ready (or pending) `case_evidence` upload of `ownerId`'s, its checked copy in the fake Storage. */
async function evidence(ownerId: string, status: "ready" | "pending" = "ready", purpose = "case_evidence") {
  const id = `upl_${randomUUID().replaceAll("-", "")}`;
  const ready = status === "ready";
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, NULL, ${ownerId}, ${purpose}, 'image/jpeg', 120000, ${status}, ${ready ? 98000 : null},
            ${ready ? 1200 : null}, ${ready ? 900 : null}, '2026-12-02T10:38:00Z', '2026-12-02T08:40:00Z',
            ${ready ? "2026-12-02T08:41:00Z" : null}, '2026-12-02T08:41:00Z')`;
  if (ready) {
    kit.storage.objects.set(`monbro-private/checked/${id}`, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
  }
  return id;
}

/** The shop's line of the screen: what the ledger holds (T22). */
async function lineOf(at: Seller): Promise<Json> {
  const [line] = await kit.sql<Json[]>`
    SELECT on_hand, free, reserved, version FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(counter.hisense)} AND condition = 'new'`;
  if (line === undefined) throw new Error("cases: no line");
  return line;
}

async function reasons(at: Seller): Promise<string[]> {
  const rows = await kit.sql<{ reason: string }[]>`
    SELECT reason FROM app.stock_move WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(counter.hisense)}
    ORDER BY version_after`;
  return rows.map((row) => row.reason);
}

/** What a refused case must leave as it was: the cases, their steps and photos, the reservation, its request. */
async function untouched(userId: string, reservationId: string) {
  const [row] = await kit.sql<Json[]>`
    SELECT (SELECT pg_catalog.count(*)::int4 FROM app.support_case WHERE user_id = ${userId}) AS cases,
           (SELECT pg_catalog.count(*)::int4 FROM app.support_case_event e JOIN app.support_case c ON c.id = e.case_id
            WHERE c.user_id = ${userId}) AS steps,
           (SELECT pg_catalog.count(*)::int4 FROM app.support_case_photo p JOIN app.support_case c ON c.id = p.case_id
            WHERE c.user_id = ${userId}) AS photos,
           r.state, r.on_hold, r.version, i.version AS intent_version, i.reserved_until::text AS reserved_until
    FROM app.reservation r JOIN app.intent i ON i.id = r.intent_id WHERE r.id = ${reservationId}`;
  return row;
}

async function events(aggregateId: string): Promise<Json[]> {
  return kit.sql<Json[]>`
    SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${aggregateId}
    ORDER BY occurred_at, aggregate_version, event_type`;
}

/** A reservation's `reservation.lapse` job, claimed as the worker would, then handled. */
async function lapseNow(reservationId: string): Promise<string> {
  const [row] = await kit.sql<{ id: string; claims: number; attempts: number }[]>`
    UPDATE app.job SET state = 'running', claims = claims + 1, attempts = attempts + 1,
                       lease_until = '9999-12-31T00:00:00Z', updated_at = updated_at
    WHERE kind = 'reservation.lapse' AND subject_id = ${reservationId} AND state IN ('queued', 'running')
    RETURNING id, claims, attempts`;
  if (row === undefined) throw new Error("cases: no open lapse job");
  const job: ClaimedJob = {
    id: row.id,
    kind: "reservation.lapse",
    subjectId: reservationId,
    claim: row.claims,
    attempt: row.attempts,
    crashes: 0,
  };
  return lapseReservation({ sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() }, job);
}

/** A reservation held by its buyer's pickup problem: the world, the case as the buyer read it. */
async function heldWorld(stock = 2) {
  const world = await counter.world(stock);
  const opened = made(await open(world.awa, pickup(idOf(world.reservation))));
  return { ...world, opened, caseId: idOf(opened) };
}

/** A case Studio opened for `userId`'s account (part 2's createStudioSupportCase), planted as it writes it. */
async function studioOpened(userId: string, operatorId: string): Promise<string> {
  const id = `cas_${randomUUID().replaceAll("-", "")}`;
  const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
  await kit.sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.support_case (id, reference, user_id, opened_by, opener_id, kind, statement, state, version,
                                    opened_at, updated_at)
      VALUES (${id}, app.draw_reference(), ${userId}, 'studio', ${operatorId}, 'account_recovery',
              'Numéro perdu, appel du titulaire.', 'open', 1, ${now}, ${now})`;
    await tx`
      INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
      VALUES (${id}, 1, 'opened', ${now}, 'Numéro perdu, appel du titulaire.', 0, ${operatorId})`;
  });
  return id;
}

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("createSupportCase (B30; spec §14, §17; T1, T7, T46, T54)", () => {
  it("opens a pickup problem that holds the purchase: the reservation on hold one version up, its request reserved without end, the time left kept; ids-only events", async () => {
    const { awa, at, reservation, purchaseId } = await counter.world();
    kit.clock.advance(20 * HOUR_MS);
    const buyer = await counter.again(awa);
    const answer = await open(buyer, pickup(idOf(reservation)));
    expect(answer.statusCode, answer.body).toBe(201);
    const value = answer.json<Json>();
    expect(value).toMatchObject({
      kind: "pickup_problem",
      state: "open",
      statement: STATEMENT,
      evidence: [],
      on_hold: true,
      subject: {
        type: "reservation",
        id: idOf(reservation),
        reference: reservation["reference"],
        branch: { id: at.branchId },
      },
      history: [{ kind: "opened", text: STATEMENT }],
    });
    expect(value["reference"]).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u);
    expect(value).not.toHaveProperty("resolution");
    expect(JSON.stringify(value)).not.toContain(String(BUDGET));
    const read = (await reservationOf(buyer, idOf(reservation))).json<Json>();
    expect(read).toMatchObject({ state: "reserved", on_hold: true, version: (reservation["version"] as number) + 1 });
    const [row] = await kit.sql<{ left: string; reserved_until: string }[]>`
      SELECT c.hold_left::text AS left, i.reserved_until::text AS reserved_until
      FROM app.support_case c JOIN app.reservation r ON r.id = c.reservation_id JOIN app.intent i ON i.id = r.intent_id
      WHERE c.id = ${idOf(value)}`;
    expect(row).toEqual({ left: "04:00:00", reserved_until: "infinity" });
    expect(await events(idOf(value))).toEqual([
      { event_type: "support_case.opened", payload: { case_id: idOf(value) } },
    ]);
    const held = await events(idOf(reservation));
    expect(held.at(-1)).toEqual({
      event_type: "reservation.held",
      payload: {
        reservation_id: idOf(reservation),
        intent_id: expect.any(String) as unknown,
        offer_id: expect.any(String) as unknown,
        branch_id: at.branchId,
      },
    });
    // The counter sees it on hold, without the case (T13).
    const desk = await counter.cashier(at);
    const board = await call(kit, "GET", `/v1/branches/${at.branchId}/purchases/${purchaseId}`, desk.access);
    expect(board.json<Json>()).toMatchObject({ on_hold: true });
    expect(board.body).not.toContain(idOf(value));
    expect(board.body).not.toContain(STATEMENT);
  });

  it("refuses in the contract's order, writing nothing: another's subject or a missing one NOT_FOUND alike; an upload not the caller's evidence; a kind that doesn't fit; a photo not ready; then the subject's state", async () => {
    const { awa, reservation, purchaseId } = await counter.world();
    const other = await counter.shopper([]);
    const before = await untouched(awa.id, idOf(reservation));
    const missing = await open(awa, pickup(`res_${randomUUID().replaceAll("-", "")}`));
    expect([missing.statusCode, missing.json<Json>()["param"]]).toEqual([404, "subject"]);
    const theirs = await open(other, pickup(idOf(reservation)));
    expect([theirs.statusCode, refusalOf(theirs)]).toEqual([404, refusalOf(missing)]);
    const purchase = await open(other, {
      kind: "purchase_problem",
      subject: { type: "purchase", id: purchaseId },
      statement: STATEMENT,
    });
    expect([purchase.statusCode, refusalOf(purchase)]).toEqual([404, refusalOf(missing)]);
    // Uploads: another's, one made for something else, before the kind's fit.
    for (const upload of [await evidence(other.id), await evidence(awa.id, "ready", "request_photo")]) {
      const answer = await open(awa, {
        kind: "purchase_problem",
        subject: { type: "reservation", id: idOf(reservation) },
        statement: STATEMENT,
        photo_upload_ids: [upload],
      });
      expect([answer.statusCode, answer.json<Json>()["code"], answer.json<Json>()["param"]]).toEqual([
        404,
        "NOT_FOUND",
        "photo_upload_ids",
      ]);
    }
    const pending = await evidence(awa.id, "pending");
    const unfit = await open(awa, {
      kind: "purchase_problem",
      subject: { type: "reservation", id: idOf(reservation) },
      statement: STATEMENT,
      photo_upload_ids: [pending],
    });
    expect([unfit.statusCode, unfit.json<Json>()["param"]]).toEqual([422, "subject"]);
    for (const body of [
      { kind: "deletion_request", subject: { type: "reservation", id: idOf(reservation) }, statement: STATEMENT },
      { kind: "pickup_problem", statement: STATEMENT },
    ]) {
      expect((await open(awa, body)).json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "subject" });
    }
    expect(codeOf(await open(awa, pickup(idOf(reservation), { photo_upload_ids: [pending] })))).toBe("MEDIA_NOT_READY");
    // A purchase problem before the handover.
    expect(
      codeOf(
        await open(awa, {
          kind: "purchase_problem",
          subject: { type: "purchase", id: purchaseId },
          statement: STATEMENT,
        }),
      ),
    ).toBe("STATE_CONFLICT");
    expect(await untouched(awa.id, idOf(reservation))).toEqual(before);
    // Without a key, a stranger learns nothing more than a missing subject would tell.
    expect((await open(awa, pickup(idOf(reservation)), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect((await open(undefined, pickup(idOf(reservation)))).statusCode).toBe(401);
  });

  it("refuses a case about a payment that isn't there, a stranger first, and one whose kind and payment don't go together; writes nothing (./payment-cases.test.ts has the rest)", async () => {
    const { awa, reservation } = await counter.world();
    const before = await untouched(awa.id, idOf(reservation));
    const payment = { payment_id: `pay_${randomUUID().replaceAll("-", "")}`, problem: "refund_missing" };
    const asked = { kind: "payment_problem", payment, statement: STATEMENT };
    expect((await open(undefined, asked)).statusCode).toBe(401);
    for (const body of [asked, pickup(idOf(reservation), { payment })])
      expect((await open(awa, body)).json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "payment" });
    expect((await open(awa, { kind: "payment_problem", statement: STATEMENT })).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "payment",
    });
    expect(await untouched(awa.id, idOf(reservation))).toEqual(before);
  });

  it("reads the reservation by the server's clock (T1): reserved until its deadline, STATE_CONFLICT from it; one case not resolved per subject", async () => {
    const { awa, reservation } = await counter.world();
    const deadline = reservation["deadline"] as string;
    kit.clock.set(new Date(Date.parse(deadline)).toISOString());
    const late = await counter.again(awa);
    const before = await untouched(awa.id, idOf(reservation));
    expect(codeOf(await open(late, pickup(idOf(reservation))))).toBe("STATE_CONFLICT");
    expect(await untouched(awa.id, idOf(reservation))).toEqual(before);

    const next = await counter.world();
    made(await open(next.awa, pickup(idOf(next.reservation))));
    expect(codeOf(await open(next.awa, pickup(idOf(next.reservation))))).toBe("STATE_CONFLICT");
    expect(
      codeOf(
        await open(next.awa, {
          kind: "other",
          subject: { type: "reservation", id: idOf(next.reservation) },
          statement: "Autre.",
        }),
      ),
    ).toBe("STATE_CONFLICT");
  });

  it("keeps one case not resolved per subject, an appealed one among them, as the overview counts them; a pickup problem opens beside a case of another kind, or one under appeal (FQ90)", async () => {
    const admin = await operator(kit, "admin");
    const { awa, reservation } = await counter.world();
    const other = (statement: string): Json => ({
      kind: "other",
      subject: { type: "reservation", id: idOf(reservation) },
      statement,
    });
    const before = (await waiting(admin)) as number;
    const asked = made(await open(awa, other("Une question sur le retrait.")));
    // FQ90: the pickup problem holds the reservation beside the other case; nothing else opens beside them.
    const held = made(await open(awa, pickup(idOf(reservation))));
    expect(held).toMatchObject({ on_hold: true });
    expect(codeOf(await open(awa, other("Encore une question.")))).toBe("STATE_CONFLICT");
    expect(codeOf(await open(awa, pickup(idOf(reservation))))).toBe("STATE_CONFLICT");
    expect(await waiting(admin)).toBe(before + 2);
    // Resolved, then appealed: an appealed case is waiting again, on the overview and for its subject.
    const closed = made(await decide(admin, idOf(asked), resolve("closed"), 1));
    expect(codeOf(await appeal(awa, idOf(asked)))).toBe("STATE_CONFLICT");
    made(await decide(admin, idOf(held), resolve("hold_lifted"), 1));
    expect(await waiting(admin)).toBe(before);
    made(await appeal(awa, idOf(asked)));
    made(await appeal(awa, idOf(held)));
    expect(await waiting(admin)).toBe(before + 2);
    expect(codeOf(await open(awa, other("Encore une question.")))).toBe("STATE_CONFLICT");
    // A pickup problem under appeal holds nothing: a new one holds the reservation again (FQ90).
    const again = made(await open(awa, pickup(idOf(reservation), { statement: "Toujours rien au comptoir." })));
    expect(again).toMatchObject({ on_hold: true });
    expect(await waiting(admin)).toBe(before + 3);
    // The appeal answered, the case is resolved again.
    const answer = { action: "answer_appeal", message: "Décision maintenue.", reason: "Rien de neuf." };
    made(await decide(admin, idOf(asked), answer, (closed["version"] as number) + 1));
    expect(await waiting(admin)).toBe(before + 2);
  });

  it("opens a case about the account or a request, holding nothing: the request by its reference and title, never its budget (T8)", async () => {
    const zone = await counter.area();
    await counter.seller(zone.id, 1);
    const awa = await counter.shopper([zone.id]);
    const deletion = made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    expect(deletion).toMatchObject({ kind: "deletion_request", on_hold: false });
    expect(deletion).not.toHaveProperty("subject");
    const intent = await counter.published(awa);
    const about = made(
      await open(awa, { kind: "other", subject: { type: "intent", id: idOf(intent) }, statement: "Une question." }),
    );
    expect(about).toMatchObject({
      on_hold: false,
      subject: { type: "intent", id: idOf(intent), reference: intent["reference"] },
    });
    expect((about["subject"] as Json)["title"]).toEqual(expect.any(String));
    expect(JSON.stringify(about)).not.toContain(String(BUDGET));
    // One for a product the catalog doesn't know, by its buyer's own words (ADR-094).
    const words = await counter.published(awa, {
      product: undefined,
      wanted: "Un support mural",
      category_id: counter.screens,
      requirements: [],
    });
    const named = { kind: "other", subject: { type: "intent", id: idOf(words) }, statement: "Une question." };
    expect(made(await open(awa, named))).toMatchObject({ subject: { title: "Un support mural" } });
    // Once it ended, a newer one about the same request stops its appeal: one goes on at a time (FQ72).
    kit.clock.advance(1_000);
    made(await decide(await operator(kit, "admin"), idOf(about), resolve("closed"), 1));
    kit.clock.advance(1_000);
    const again = { kind: "other", subject: { type: "intent", id: idOf(intent) }, statement: "Une autre question." };
    made(await open(awa, again));
    const contested = await appeal(awa, idOf(about));
    expect([contested.statusCode, codeOf(contested)]).toEqual([409, "STATE_CONFLICT"]);

    // At once, they go in turn at the request's lock: the new one first, and the appeal finds it.
    const other = await counter.published(awa);
    const about2 = { kind: "other", subject: { type: "intent", id: idOf(other) }, statement: "Une question." };
    const ended = idOf(made(await open(awa, about2)));
    made(await decide(await operator(kit, "admin"), ended, resolve("closed"), 1));
    const [fresh, late] = await counter.inTurn(
      async (tx) => {
        await tx`SELECT 1 FROM app.intent WHERE id = ${idOf(other)} FOR UPDATE`;
      },
      () => open(awa, about2),
      () => appeal(awa, ended),
    );
    expect(fresh.statusCode, fresh.body).toBe(201);
    expect(codeOf(late)).toBe("STATE_CONFLICT");
  });

  it("answers a repeat with the same key as first answered; the key with another body 409; evidence attached once, signed for the buyer (T14)", async () => {
    const { awa, reservation } = await counter.world();
    const photos = [await evidence(awa.id), await evidence(awa.id)];
    const key = randomUUID();
    const first = await open(awa, pickup(idOf(reservation), { photo_upload_ids: photos }), key);
    expect(first.statusCode, first.body).toBe(201);
    const value = first.json<Json>();
    const shown = value["evidence"] as Json[];
    expect(shown.map((photo) => photo["id"])).toEqual(photos);
    for (const photo of shown) {
      expect(photo["url"]).toContain(`/checked/${photo["id"] as string}?`);
      expect(photo["small_url"]).toBe(photo["url"]);
      expect(photo["url_expires_at"]).toEqual(expect.any(String));
    }
    expect(value["history"]).toEqual([{ kind: "opened", at: value["opened_at"], text: STATEMENT, photos: 2 }]);
    const again = await open(awa, pickup(idOf(reservation), { photo_upload_ids: photos }), key);
    expect(again.statusCode).toBe(201);
    expect(idOf(again.json<Json>())).toBe(idOf(value));
    expect((await open(awa, pickup(idOf(reservation), { statement: "Autre chose." }), key)).statusCode).toBe(409);
    // Attached once: another case can't take them.
    const other = await counter.world();
    const refused = await open(other.awa, pickup(idOf(other.reservation), { photo_upload_ids: [photos[0] ?? ""] }));
    expect(refused.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "photo_upload_ids" });
    const mineToo = await open(awa, {
      kind: "deletion_request",
      statement: STATEMENT,
      photo_upload_ids: [photos[1] ?? ""],
    });
    expect(mineToo.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "photo_upload_ids" });
  });
});

describe("the buyer's reads (getSupportCase, listMySupportCases; T7, T9)", () => {
  it("answers another buyer, and a case Studio opened for the account, exactly as a missing case; a guest 401", async () => {
    const { awa, caseId } = await heldWorld();
    const other = await counter.shopper([]);
    const missing = await mine(awa, `cas_${randomUUID().replaceAll("-", "")}`);
    expect(missing.statusCode).toBe(404);
    expect([(await mine(other, caseId)).statusCode, refusalOf(await mine(other, caseId))]).toEqual([
      404,
      refusalOf(missing),
    ]);
    const admin = await operator(kit, "admin");
    const studio = await studioOpened(awa.id, admin.id);
    const hidden = await mine(awa, studio);
    expect([hidden.statusCode, refusalOf(hidden)]).toEqual([404, refusalOf(missing)]);
    for (const answer of [await add(awa, studio, { text: "Bonjour" }), await appeal(awa, studio)]) {
      expect([answer.statusCode, refusalOf(answer)]).toEqual([404, refusalOf(missing)]);
    }
    expect(items(await myCases(awa)).map(idOf)).toEqual([caseId]);
    expect((await mine(undefined, caseId)).statusCode).toBe(401);
    expect((await myCases(undefined)).statusCode).toBe(401);
  });

  it("shows the buyer's eight steps without who acted: never an internal note, nor the resolution's reason", async () => {
    const { awa, caseId } = await heldWorld();
    const admin = await operator(kit, "admin");
    let version = (await seen(admin, caseId)).json<Json>()["version"] as number;
    version = made(await step(admin, caseId, { action: "take" }, version))["version"] as number;
    version = made(await step(admin, caseId, { action: "note", text: NOTE }, version))["version"] as number;
    version = made(await step(admin, caseId, { action: "message", text: MESSAGE }, version))["version"] as number;
    const studio = made(await decide(admin, caseId, resolve("hold_lifted"), version));
    expect(
      (studio["history"] as Json[]).map((event) => [event["kind"], (event["by"] as Json | undefined)?.["user_id"]]),
    ).toEqual([
      ["opened", undefined],
      ["taken", admin.id],
      ["note", admin.id],
      ["support_message", admin.id],
      ["resolved", admin.id],
    ]);
    const read = (await mine(awa, caseId)).json<Json>();
    expect((read["history"] as Json[]).map((event) => event["kind"])).toEqual([
      "opened",
      "taken",
      "support_message",
      "resolved",
    ]);
    expect(read).toMatchObject({
      state: "resolved",
      on_hold: false,
      resolution: {
        outcome: "hold_lifted",
        message: MESSAGE,
        money: { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 },
      },
    });
    const text = JSON.stringify(read);
    for (const word of [NOTE, REASON, admin.id]) expect(text).not.toContain(word);
  });

  it("lists the buyer's cases: those not resolved first, then by last change, then id; one state's; page by page", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 3);
    const awa = await counter.shopper([zone.id]);
    const first = made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    kit.clock.advance(1_000);
    const intent = await counter.published(awa);
    const second = made(
      await open(awa, { kind: "other", subject: { type: "intent", id: idOf(intent) }, statement: "Question." }),
    );
    kit.clock.advance(1_000);
    const admin = await operator(kit, "admin");
    made(await decide(admin, idOf(first), resolve("closed"), 1));
    kit.clock.advance(1_000);
    made(await add(awa, idOf(second), { text: "Une précision." }));
    expect(items(await myCases(awa)).map(idOf)).toEqual([idOf(second), idOf(first)]);
    expect(items(await myCases(awa, "?state=resolved")).map(idOf)).toEqual([idOf(first)]);
    const page = (await myCases(awa, "?limit=1")).json<Json>();
    expect((page["items"] as Json[]).map(idOf)).toEqual([idOf(second)]);
    expect(page["next_cursor"]).toBe(idOf(second));
    const rest = (await myCases(awa, `?limit=1&cursor=${idOf(second)}`)).json<Json>();
    expect((rest["items"] as Json[]).map(idOf)).toEqual([idOf(first)]);
    expect(rest).not.toHaveProperty("next_cursor");
    // Another's case as a cursor is no cursor of theirs.
    const other = await counter.shopper([]);
    expect((await myCases(other, `?cursor=${idOf(second)}`)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "cursor",
    });
    expect(at.branchId).toEqual(expect.any(String));
  });
  it("shows the buyer nothing of a note (T46): their case as it was but the server's time, in the same place in their list", async () => {
    const { awa, caseId } = await heldWorld();
    kit.clock.advance(1_000);
    made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    kit.clock.advance(1_000);
    const before = timeless(await mine(awa, caseId));
    const listed = timeless(await myCases(awa, "?limit=100"));
    const support = await operator(kit, "support");
    made(await step(support, caseId, { action: "note", text: NOTE }, 1));
    kit.clock.advance(1_000);
    expect(timeless(await mine(awa, caseId))).toEqual(before);
    expect(timeless(await myCases(awa, "?limit=100"))).toEqual(listed);
  });
});

describe("addSupportCaseMessage and appealSupportCase (B30; FQ72)", () => {
  it("adds a text, photos or both while not resolved; a resolved case STATE_CONFLICT, nothing written", async () => {
    const { awa, reservation, caseId } = await heldWorld();
    const photo = await evidence(awa.id);
    expect(made(await add(awa, caseId, { text: "Le vendeur dit qu'il arrive." }))["history"]).toHaveLength(2);
    const both = made(await add(awa, caseId, { photo_upload_ids: [photo] }));
    expect((both["history"] as Json[]).at(-1)).toMatchObject({ kind: "evidence_added", photos: 1 });
    expect((both["history"] as Json[]).at(-1)).not.toHaveProperty("text");
    expect((both["evidence"] as Json[]).map(idOf)).toEqual([photo]);
    const admin = await operator(kit, "admin");
    const version = (await seen(admin, caseId)).json<Json>()["version"] as number;
    made(await decide(admin, caseId, resolve("hold_lifted"), version));
    const before = await untouched(awa.id, idOf(reservation));
    expect(codeOf(await add(awa, caseId, { text: "Encore une chose." }))).toBe("STATE_CONFLICT");
    expect(await untouched(awa.id, idOf(reservation))).toEqual(before);
    expect((await events(caseId)).map((event) => event["event_type"])).toEqual([
      "support_case.opened",
      "support_case.updated",
      "support_case.updated",
      "support_case.resolved",
    ]);
  });

  it("appeals a resolved case once: appealed until an admin answers, then resolved with the answer and the resolution as it was", async () => {
    const { awa, caseId } = await heldWorld();
    expect(codeOf(await appeal(awa, caseId))).toBe("STATE_CONFLICT");
    const admin = await operator(kit, "admin");
    const resolved = made(await decide(admin, caseId, resolve("hold_lifted"), 1));
    const appealed = made(await appeal(awa, caseId));
    expect(appealed).toMatchObject({ state: "appealed", appeal: { statement: expect.any(String) as unknown } });
    expect(appealed["appeal"]).not.toHaveProperty("answer");
    expect(codeOf(await appeal(awa, caseId))).toBe("STATE_CONFLICT");
    // Support takes it, may not answer it (FQ71); the admin answers.
    const support = await operator(kit, "support");
    const taken = made(await step(support, caseId, { action: "take" }, (resolved["version"] as number) + 1));
    expect(taken).toMatchObject({ state: "appealed", assignee: { user_id: support.id } });
    const answer = { action: "answer_appeal", message: "Décision maintenue.", reason: "Preuves insuffisantes." };
    expect((await decide(support, caseId, answer, taken["version"] as number)).statusCode).toBe(403);
    expect(codeOf(await decide(admin, caseId, resolve("closed"), taken["version"] as number))).toBe("STATE_CONFLICT");
    const answered = made(await decide(admin, caseId, answer, taken["version"] as number));
    expect(answered).toMatchObject({
      state: "resolved",
      resolution: resolved["resolution"],
      appeal: { answer: "Décision maintenue." },
    });
    expect(codeOf(await decide(admin, caseId, answer, answered["version"] as number))).toBe("STATE_CONFLICT");
    expect(codeOf(await appeal(awa, caseId))).toBe("STATE_CONFLICT");
    const read = (await mine(awa, caseId)).json<Json>();
    expect(read).toMatchObject({ state: "resolved", appeal: { answer: "Décision maintenue." } });
    expect(JSON.stringify(read)).not.toContain("Preuves insuffisantes.");
  });
  it("goes on once the purchase is handed over and its request closed or opened again: an appeal, a note, an answer, a new case about it (the hold's rules alone checked)", async () => {
    const admin = await operator(kit, "admin");
    const support = await operator(kit, "support");
    for (const then of ["closure", "renewal"]) {
      const { awa, at, intent, reservation, purchaseId, code, caseId } = await heldWorld();
      const lifted = made(await decide(admin, caseId, resolve("hold_lifted"), 1));
      await counter.handedOver(at, purchaseId, code);
      const [row] = await kit.sql<{ version: number }[]>`SELECT version FROM app.intent WHERE id = ${idOf(intent)}`;
      const moved = await call(kit, "POST", `/v1/intents/${idOf(intent)}/${then}`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), ...versioned(row?.version ?? 0) },
      });
      expect(moved.statusCode, moved.body).toBe(201);
      const version = lifted["version"] as number;
      expect(made(await appeal(awa, caseId))).toMatchObject({ state: "appealed" });
      made(await step(support, caseId, { action: "note", text: NOTE }, version + 1));
      const answer = { action: "answer_appeal", message: "Décision maintenue.", reason: "Retrait fait." };
      expect(made(await decide(admin, caseId, answer, version + 2))).toMatchObject({ state: "resolved" });
      const about = made(
        await open(awa, {
          kind: "other",
          subject: { type: "reservation", id: idOf(reservation) },
          statement: "Le reçu est faux.",
        }),
      );
      expect(about).toMatchObject({ on_hold: false, subject: { type: "reservation", id: idOf(reservation) } });
      made(
        await open(awa, {
          kind: "purchase_problem",
          subject: { type: "purchase", id: purchaseId },
          statement: "L'écran a un défaut.",
        }),
      );
    }
  });
});

describe("Studio's queue and steps (S04; spec §19, §32; FQ71; T13, T54)", () => {
  it("lets support and admin read, take, note and write; only an admin decides; a case that isn't about money is missing to finance, and a buyer has nothing", async () => {
    const { awa, caseId } = await heldWorld();
    const finance = await operator(kit, "finance");
    const support = await operator(kit, "support");
    for (const who of [finance, support])
      expect((await decide(who, caseId, resolve("hold_lifted"), 1)).statusCode).toBe(403);
    for (const id of [caseId, `cas_${randomUUID().replaceAll("-", "")}`])
      for (const answer of [await seen(finance, id), await step(finance, id, { action: "take" }, 1)])
        expect([answer.statusCode, codeOf(answer)]).toEqual([404, "NOT_FOUND"]);
    // Missing at once, and not after whoever holds the case is done with it (T7).
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
      const waits = new Promise((resolve) => setTimeout(resolve, 2_000, "waits"));
      const answer = await Promise.race([step(finance, caseId, { action: "take" }, 1), waits]);
      expect(answer).toMatchObject({ statusCode: 404 });
    });
    const listed = await queue(finance);
    expect(listed.statusCode).toBe(200);
    expect(listed.body).not.toContain(caseId);
    for (const answer of [await queue(awa), await seen(awa, caseId), await step(awa, caseId, { action: "take" }, 1)]) {
      expect([401, 403]).toContain(answer.statusCode);
    }
    expect((await queue(undefined)).statusCode).toBe(401);
    expect((await seen(support, `cas_${randomUUID().replaceAll("-", "")}`)).statusCode).toBe(404);
    expect(made(await step(support, caseId, { action: "take" }, 1))).toMatchObject({ state: "in_review" });
  });

  it("takes an open or appealed case, notes in any state, writes to the buyer while not resolved; If-Match missing or stale refused; each audited", async () => {
    const { awa, caseId } = await heldWorld();
    const support = await operator(kit, "support");
    expect((await step(support, caseId, { action: "take" }, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "If-Match",
    });
    expect((await step(support, caseId, { action: "take" }, 7)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 1,
    });
    const key = randomUUID();
    // Each step a second apart, so the trail's order is the steps'.
    const taken = made(await step(support, caseId, { action: "take" }, 1, key));
    kit.clock.advance(1_000);
    expect(taken).toMatchObject({ state: "in_review", version: 2, assignee: { user_id: support.id } });
    // The same key answers as it did, whatever the case has become.
    expect(idOf(made(await step(support, caseId, { action: "take" }, 1, key)))).toBe(caseId);
    expect(codeOf(await step(support, caseId, { action: "take" }, 2))).toBe("STATE_CONFLICT");
    const noted = made(await step(support, caseId, { action: "note", text: NOTE }, 2));
    kit.clock.advance(1_000);
    const written = made(await step(support, caseId, { action: "message", text: MESSAGE }, noted["version"] as number));
    kit.clock.advance(1_000);
    const admin = await operator(kit, "admin");
    const resolved = made(await decide(admin, caseId, resolve("hold_lifted"), written["version"] as number));
    kit.clock.advance(1_000);
    expect(
      codeOf(await step(support, caseId, { action: "message", text: MESSAGE }, resolved["version"] as number)),
    ).toBe("STATE_CONFLICT");
    expect(codeOf(await step(support, caseId, { action: "take" }, resolved["version"] as number))).toBe(
      "STATE_CONFLICT",
    );
    made(await step(support, caseId, { action: "note", text: "Après coup." }, resolved["version"] as number));
    const trail = await kit.sql<{ action: string; actor_id: string; reason: string | null }[]>`
      SELECT action, actor_id, reason FROM app.audit_event WHERE target_id = ${caseId} ORDER BY occurred_at`;
    expect(trail.map((row) => [row.action, row.actor_id, row.reason])).toEqual([
      ["support_case.take", support.id, null],
      ["support_case.note", support.id, null],
      ["support_case.message", support.id, null],
      ["support_case.resolve", admin.id, REASON],
      ["support_case.note", support.id, null],
    ]);
    // The buyer's events: never a note's (T46); the words stay in the history alone.
    const outbox = await events(caseId);
    expect(outbox.map((event) => event["event_type"])).toEqual([
      "support_case.opened",
      "support_case.updated",
      "support_case.updated",
      "support_case.resolved",
    ]);
    expect(JSON.stringify(outbox)).not.toContain(NOTE);
    expect(JSON.stringify(trail)).not.toContain(NOTE);
    expect(awa.id).toEqual(expect.any(String));
  });

  it("queues holds first, then the cases waiting, the oldest first; filters by state and kind; each account masked (T13)", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 3);
    const awa = await counter.shopper([zone.id]);
    const deletion = made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    kit.clock.advance(1_000);
    const bought = await counter.bought(at, zone.id);
    const held = made(await open(bought.awa, pickup(idOf(bought.reservation))));
    const support = await operator(kit, "support");
    const shown = items(await queue(support, "?limit=100"));
    const position = (id: string) => shown.findIndex((item) => idOf(item) === id);
    expect(position(idOf(held))).toBeGreaterThanOrEqual(0);
    expect(position(idOf(held))).toBeLessThan(position(idOf(deletion)));
    expect(shown.slice(0, position(idOf(held)) + 1).every((item) => item["on_hold"] === true)).toBe(true);
    const [phone] = await kit.sql<{ reference: string }[]>`SELECT reference FROM app.app_user WHERE id = ${awa.id}`;
    expect(shown[position(idOf(deletion))]).toEqual({
      id: idOf(deletion),
      reference: deletion["reference"],
      kind: "deletion_request",
      state: "open",
      opened_by: "buyer",
      account: { account_id: awa.id, reference: phone?.reference, phone_suffix: awa.phone.slice(-2) },
      on_hold: false,
      opened_at: deletion["opened_at"],
      updated_at: deletion["updated_at"],
    });
    expect(JSON.stringify(shown)).not.toContain(awa.phone);
    // None of them is about a payment of a Plan d'offre, whichever plan is asked about.
    const ofPlan = await queue(support, "?campaign_id=cmp_guessed");
    expect([ofPlan.statusCode, items(ofPlan), ofPlan.json<Json>()["next_cursor"]]).toEqual([200, [], undefined]);
    const filtered = items(await queue(support, "?kind=deletion_request&state=open&limit=100"));
    expect(filtered.every((item) => item["kind"] === "deletion_request" && item["state"] === "open")).toBe(true);
    expect(filtered.map(idOf)).toContain(idOf(deletion));
    expect(filtered.map(idOf)).not.toContain(idOf(held));
    // Studio's read of the subject: states and amounts, never the code (T13) or the budget (T8).
    const read = (await seen(support, idOf(held))).json<Json>();
    expect(read).toMatchObject({
      opened_by: "buyer",
      subject: {
        ...{ type: "reservation", quantity: 1, reservation_state: "reserved", purchase_state: "ready" },
        amount_due_xof: 152_500,
      },
    });
    expect(JSON.stringify(read)).not.toContain(bought.code);
    expect(JSON.stringify(read)).not.toContain(String(BUDGET));
  });

  it("signs the evidence for the operator only once the read is in the audit trail (spec §32): each read audited, none without evidence", async () => {
    const { awa, reservation } = await counter.world();
    const photo = await evidence(awa.id);
    const opened = made(await open(awa, pickup(idOf(reservation), { photo_upload_ids: [photo] })));
    const plain = made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    const support = await operator(kit, "support");
    const read = (await seen(support, idOf(opened))).json<Json>();
    expect(((read["evidence"] as Json[])[0] as Json)["url"]).toContain(`/checked/${photo}?`);
    await seen(support, idOf(opened));
    await seen(support, idOf(plain));
    const reads = await kit.sql<{ target_id: string; actor_id: string }[]>`
      SELECT target_id, actor_id FROM app.audit_event
      WHERE action = 'support_case.evidence_read' AND target_id IN (${idOf(opened)}, ${idOf(plain)})`;
    expect(reads).toEqual([
      { target_id: idOf(opened), actor_id: support.id },
      { target_id: idOf(opened), actor_id: support.id },
    ]);
  });
  it("keeps a case Studio opened (part 2) from its account's buyer: words to them STATE_CONFLICT, their steps as on a missing case, no event at a take, a note or a resolution", async () => {
    const awa = await counter.shopper([]);
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const caseId = await studioOpened(awa.id, admin.id);
    const words = { action: "message", text: MESSAGE };
    expect(codeOf(await step(support, caseId, words, 1))).toBe("STATE_CONFLICT");
    expect((await add(awa, caseId, { text: "Bonjour." })).statusCode).toBe(404);
    const taken = made(await step(support, caseId, { action: "take" }, 1));
    const noted = made(await step(support, caseId, { action: "note", text: NOTE }, taken["version"] as number));
    expect(codeOf(await step(support, caseId, words, noted["version"] as number))).toBe("STATE_CONFLICT");
    const closed = made(await decide(admin, caseId, resolve("closed"), noted["version"] as number));
    expect(closed).toMatchObject({ state: "resolved", opened_by: "studio", resolution: { outcome: "closed" } });
    expect((await appeal(awa, caseId)).statusCode).toBe(404);
    expect(await events(caseId)).toEqual([]);
  });

  it("pages the queue by its cursor: every case once, in the queue's order; the resolved after those waiting, the oldest first", async () => {
    const awa = await counter.shopper([]);
    const admin = await operator(kit, "admin");
    const first = made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    kit.clock.advance(1_000);
    const second = made(await open(awa, { kind: "other", statement: "Une question." }));
    kit.clock.advance(1_000);
    const third = made(await open(awa, { kind: "other", statement: "Une autre question." }));
    made(await decide(admin, idOf(first), resolve("closed"), 1));
    const walk = async (limit: number): Promise<Json[]> => {
      const seen: Json[] = [];
      let cursor: string | undefined;
      do {
        const page = (
          await queue(admin, `?limit=${String(limit)}${cursor === undefined ? "" : `&cursor=${cursor}`}`)
        ).json<Json>();
        seen.push(...(page["items"] as Json[]));
        cursor = page["next_cursor"] as string | undefined;
      } while (cursor !== undefined);
      return seen;
    };
    const paged = await walk(2);
    expect(paged.map(idOf)).toEqual((await walk(100)).map(idOf));
    expect(new Set(paged.map(idOf)).size).toBe(paged.length);
    const rank = (item: Json) => [
      item["on_hold"] === true ? 0 : 1,
      item["state"] === "resolved" ? 1 : 0,
      Date.parse(item["opened_at"] as string),
    ];
    const inOrder = (a: Json, b: Json) => {
      const [x, y] = [rank(a), rank(b)];
      const at = x.findIndex((value, i) => value !== y[i]);
      return at < 0 || (x[at] ?? 0) < (y[at] ?? 0);
    };
    expect(paged.every((item, i) => i === 0 || inOrder(paged[i - 1] as Json, item))).toBe(true);
    const position = (one: Json) => paged.findIndex((item) => idOf(item) === idOf(one));
    expect(position(second)).toBeLessThan(position(third));
    expect(position(third)).toBeLessThan(position(first));
  });

  it("goes on from the last case's own place, though it was resolved since, and refuses a cursor that isn't one of the queue's", async () => {
    const awa = await counter.shopper([]);
    const admin = await operator(kit, "admin");
    const waiting: Json[] = [];
    for (const statement of ["Une.", "Deux.", "Trois."]) {
      kit.clock.advance(1_000);
      waiting.push(made(await open(awa, { kind: "other", statement })));
    }
    const [one, two, three] = waiting.map(idOf);
    const all = items(await queue(admin, "?kind=other&limit=100")).map(idOf);
    const at = all.indexOf(one ?? "");
    const page = async (query: string) => (await queue(admin, `?kind=other${query}`)).json<Json>();
    // The page ends on the first of the three, which is resolved before the next one is asked for.
    const cursor = (await page(`&limit=${String(at + 1)}`))["next_cursor"] as string;
    made(await decide(admin, one ?? "", resolve("closed"), 1));
    const next = await page(`&limit=2&cursor=${encodeURIComponent(cursor)}`);
    expect((next["items"] as Json[]).map(idOf)).toEqual([two, three]);
    // One names a group of the queue and a case, nothing else.
    for (const wrong of [one, `x.${one ?? ""}`, `w.${one ?? ""}.1`, "w.", "w.cas_none", "."]) {
      const refused = await queue(admin, `?cursor=${encodeURIComponent(wrong ?? "")}`);
      expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([422, "INVALID_REQUEST"]);
    }
  });
});

describe("resolving a held case (resolveStudioSupportCase; spec §14, §17; FQ71, FQ73; T22, T23)", () => {
  it("lifts the hold: the deadline the time left from now, never less than FQ47's window; the lapse due then; the handover goes ahead", async () => {
    const { awa, at, reservation, purchaseId, code } = await counter.world();
    kit.clock.advance(20 * HOUR_MS);
    const buyer = await counter.again(awa);
    const opened = made(await open(buyer, pickup(idOf(reservation))));
    // Past the old deadline: still held; the lapse finds it held and leaves it.
    kit.clock.advance(10 * HOUR_MS);
    expect(await lapseNow(idOf(reservation))).toBe("held");
    const later = await counter.again(awa);
    expect((await reservationOf(later, idOf(reservation))).json<Json>()).toMatchObject({
      state: "reserved",
      on_hold: true,
    });
    const admin = await operator(kit, "admin");
    const lifted = made(await decide(admin, idOf(opened), resolve("hold_lifted"), 1));
    const now = kit.clock.peek().epochMicroseconds;
    // FQ73: max(4 hours left, 24 hours with no opening hours) from now.
    const deadline = now + BigInt(DAY_MS) * 1000n;
    expect(micros((lifted["resolution"] as Json)["new_deadline"] as string)).toBe(deadline);
    expect(lifted).toMatchObject({
      state: "resolved",
      on_hold: false,
      resolution: { outcome: "hold_lifted", reason: REASON, by: { user_id: admin.id } },
    });
    const read = (await reservationOf(later, idOf(reservation))).json<Json>();
    expect(read).toMatchObject({ state: "reserved", on_hold: false });
    expect(micros(read["deadline"] as string)).toBe(deadline);
    const [job] = await kit.sql<{ run_us: string; state: string }[]>`
      SELECT (EXTRACT(EPOCH FROM run_at) * 1000000)::int8::text AS run_us, state FROM app.job
      WHERE kind = 'reservation.lapse' AND subject_id = ${idOf(reservation)} AND state = 'queued'`;
    expect(BigInt(job?.run_us ?? "0")).toBe(deadline);
    const [until] = await kit.sql<{ until_us: string }[]>`
      SELECT (EXTRACT(EPOCH FROM i.reserved_until) * 1000000)::int8::text AS until_us
      FROM app.intent i JOIN app.reservation r ON r.intent_id = i.id WHERE r.id = ${idOf(reservation)}`;
    expect(BigInt(until?.until_us ?? "0")).toBe(deadline);
    expect((await events(idOf(reservation))).at(-1)).toMatchObject({ event_type: "reservation.hold_lifted" });
    const handed = await counter.handedOver({ ...at, owner: await counter.again(at.owner) }, purchaseId, code);
    expect(handed).toMatchObject({ state: "collected" });
  });

  it("cancels the reservation once: its units free, its code void, its request active again, the reservation resolved and its purchase cancelled; the money 0", async () => {
    const { awa, at, reservation, purchaseId, caseId } = await heldWorld(2);
    const before = await lineOf(at);
    const admin = await operator(kit, "admin");
    const decided = made(await decide(admin, caseId, resolve("reservation_cancelled"), 1));
    expect(decided).toMatchObject({
      state: "resolved",
      on_hold: false,
      subject: { reservation_state: "resolved", purchase_state: "cancelled", amount_due_xof: 0 },
      resolution: {
        outcome: "reservation_cancelled",
        money: { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 },
      },
    });
    expect(decided["resolution"]).not.toHaveProperty("new_deadline");
    expect(await lineOf(at)).toMatchObject({
      free: (before["free"] as number) + 1,
      reserved: (before["reserved"] as number) - 1,
    });
    expect(await reasons(at)).toEqual(["received", "reserve", "release"]);
    expect((await reservationOf(awa, idOf(reservation))).json<Json>()).toMatchObject({
      state: "resolved",
      on_hold: false,
    });
    // Its buyer's list dates its end by the case's resolution.
    expect(items(await call(kit, "GET", "/v1/me/reservations", awa.access))).toMatchObject([
      { id: idOf(reservation), state: "resolved", ended_at: (decided["resolution"] as Json)["decided_at"] },
    ]);
    expect(codeOf(await call(kit, "GET", `/v1/reservations/${idOf(reservation)}/pickup-code`, awa.access))).toBe(
      "STATE_CONFLICT",
    );
    const [intent] = await kit.sql<{ state: string; reserved_until: string | null }[]>`
      SELECT i.state, i.reserved_until::text AS reserved_until FROM app.intent i
      JOIN app.reservation r ON r.intent_id = i.id WHERE r.id = ${idOf(reservation)}`;
    expect(intent).toEqual({ state: "active", reserved_until: null });
    expect((await events(idOf(reservation))).at(-1)).toMatchObject({ event_type: "reservation.resolved" });
    expect((await call(kit, "GET", `/v1/purchases/${purchaseId}`, awa.access)).json<Json>()).toMatchObject({
      state: "cancelled",
    });
  });

  it("refuses an outcome that doesn't fit what the case holds (INVALID_REQUEST naming outcome); a buyer's cancellation ends the hold and leaves the case to close", async () => {
    const { awa, reservation, caseId } = await heldWorld();
    const admin = await operator(kit, "admin");
    expect((await decide(admin, caseId, resolve("closed"), 1)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "outcome",
    });
    const deletion = made(await open(awa, { kind: "deletion_request", statement: "Supprimez mon compte." }));
    for (const outcome of ["hold_lifted", "reservation_cancelled"]) {
      expect((await decide(admin, idOf(deletion), resolve(outcome), 1)).json<Json>()).toMatchObject({
        code: "INVALID_REQUEST",
        param: "outcome",
      });
    }
    // The buyer cancels the held reservation: released once, as any cancellation; the case holds nothing.
    const read = (await reservationOf(awa, idOf(reservation))).json<Json>();
    const cancelled = await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, awa.access, {
      headers: { ...keyed(randomUUID()), ...versioned(read["version"] as number) },
    });
    expect(cancelled.statusCode, cancelled.body).toBe(201);
    expect((await mine(awa, caseId)).json<Json>()).toMatchObject({ state: "open", on_hold: false });
    expect(codeOf(await decide(admin, caseId, resolve("hold_lifted"), 1))).toBe("INVALID_REQUEST");
    expect(made(await decide(admin, caseId, resolve("closed"), 1))).toMatchObject({
      state: "resolved",
      subject: { reservation_state: "cancelled" },
      resolution: { outcome: "closed" },
    });
  });
  it("one held past its deadline is dated in its buyer's list by what ended it later: the case's decision, or the buyer's own cancellation", async () => {
    const decided = await heldWorld();
    const own = await heldWorld();
    const past = Math.max(
      ...[decided, own].map(({ reservation }) => Date.parse(reservation["deadline"] as string) + HOUR_MS),
    );
    kit.clock.set(new Date(past).toISOString());
    const ended = async (who: Who, reservation: Json) => {
      const [item = {}] = items(await call(kit, "GET", "/v1/me/reservations", who?.access));
      expect(idOf(item)).toBe(idOf(reservation));
      const deadline = micros(reservation["deadline"] as string);
      expect(micros(item["ended_at"] as string) - deadline).toBeGreaterThanOrEqual(BigInt(HOUR_MS) * 1000n);
      return [item["state"], item["ended_at"]];
    };
    const admin = await operator(kit, "admin");
    const resolved = made(await decide(admin, decided.caseId, resolve("reservation_cancelled"), 1));
    const first = await counter.again(decided.awa);
    expect(await ended(first, decided.reservation)).toEqual([
      "resolved",
      (resolved["resolution"] as Json)["decided_at"],
    ]);
    const second = await counter.again(own.awa);
    const read = (await reservationOf(second, idOf(own.reservation))).json<Json>();
    const cancelled = made(
      await call(kit, "POST", `/v1/reservations/${idOf(own.reservation)}/cancellation`, second.access, {
        headers: { ...keyed(randomUUID()), ...versioned(read["version"] as number) },
      }),
    );
    expect(await ended(second, own.reservation)).toEqual(["cancelled", cancelled["server_time"]]);
  });

  it("lifts the hold to the end of the branch's next opening period when the time left ends while it's closed (FQ73, FQ47), the time left winning", async () => {
    // Wednesday 6 January 2027 at 08:40, in branch time (UTC+0): 24 hours fall on Thursday, closed, so the
    // deadline is Saturday at 13:00, 76 hours 20 minutes away. (The clock only moves forward here.)
    kit.clock.set("2027-01-06T08:40:00Z");
    const hours = [
      { day: "saturday", opens: "09:00", closes: "13:00" },
      { day: "monday", opens: "08:00", closes: "19:00" },
    ];
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 2);
    await kit.sql`UPDATE app.branch SET hours = ${kit.sql.json(hours)}, version = version + 1 WHERE id = ${at.branchId}`;
    const { awa, reservation } = await counter.bought(at, zone.id);
    expect(reservation["deadline"]).toBe("2027-01-09T13:00:00.000Z");
    const opened = made(await open(awa, pickup(idOf(reservation))));
    // Thursday at 10:00: the time left ends on Sunday at 14:20, closed, so Monday at 19:00; FQ47's 24 hours
    // alone would give Saturday at 13:00.
    kit.clock.set("2027-01-07T10:00:00Z");
    const admin = await operator(kit, "admin");
    const lifted = made(await decide(admin, idOf(opened), resolve("hold_lifted"), 1));
    expect((lifted["resolution"] as Json)["new_deadline"]).toBe("2027-01-11T19:00:00.000Z");
    const read = (await reservationOf(await counter.again(awa), idOf(reservation))).json<Json>();
    expect(read).toMatchObject({ state: "reserved", on_hold: false, deadline: "2027-01-11T19:00:00.000Z" });
  });
});

describe("races T24's locks settle, the case's first (ADR-057)", () => {
  const lockIntentOf = (reservationId: string) => async (tx: TransactionSql) => {
    await tx`SELECT 1 FROM app.intent WHERE id = (SELECT intent_id FROM app.reservation WHERE id = ${reservationId}) FOR UPDATE`;
  };

  it("two pickup problems at once on one reservation: one opens, the other STATE_CONFLICT; one case, held once", async () => {
    const { awa, reservation } = await counter.world();
    const [first, second] = await counter.inTurn(
      lockIntentOf(idOf(reservation)),
      () => open(awa, pickup(idOf(reservation))),
      () => open(awa, pickup(idOf(reservation), { statement: "Deuxième essai." })),
    );
    expect(first.statusCode, first.body).toBe(201);
    expect(codeOf(second)).toBe("STATE_CONFLICT");
    const [row] = await kit.sql<{ cases: number }[]>`
      SELECT pg_catalog.count(*)::int4 AS cases FROM app.support_case WHERE reservation_id = ${idOf(reservation)}`;
    expect(row?.cases).toBe(1);
    expect((await reservationOf(awa, idOf(reservation))).json<Json>()["version"]).toBe(
      (reservation["version"] as number) + 1,
    );
  });

  it("a hold racing the handover: whichever takes the request first wins, the other refused", async () => {
    for (const holdFirst of [true, false]) {
      const { awa, at, reservation, purchaseId, code } = await counter.world();
      const desk = await counter.cashier(at);
      const hold = () => open(awa, pickup(idOf(reservation)));
      const hand = () =>
        call(kit, "POST", `/v1/purchases/${purchaseId}/redeem`, desk.access, {
          payload: {
            branch_id: at.branchId,
            code,
            expected_balance_xof: 152_500,
            counter_receipt_reference: "Reçu 0042",
          },
          headers: keyed(randomUUID()),
        });
      if (holdFirst) {
        const [held, handed] = await counter.inTurn(lockIntentOf(idOf(reservation)), hold, hand);
        expect(held.statusCode, held.body).toBe(201);
        expect(codeOf(handed)).toBe("PURCHASE_ON_HOLD");
      } else {
        const [handed, held] = await counter.inTurn(lockIntentOf(idOf(reservation)), hand, hold);
        expect(handed.statusCode, handed.body).toBe(201);
        expect(codeOf(held)).toBe("STATE_CONFLICT");
      }
    }
  });

  it("a resolution racing the buyer's cancellation: the units released once, whichever comes first", async () => {
    for (const resolveFirst of [true, false]) {
      const { awa, at, reservation, caseId } = await heldWorld();
      const admin = await operator(kit, "admin");
      const version = (await reservationOf(awa, idOf(reservation))).json<Json>()["version"] as number;
      const settle = () => decide(admin, caseId, resolve("reservation_cancelled"), 1);
      const cancel = () =>
        call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, awa.access, {
          headers: { ...keyed(randomUUID()), ...versioned(version) },
        });
      if (resolveFirst) {
        const [settled, cancelled] = await counter.inTurn(lockIntentOf(idOf(reservation)), settle, cancel);
        expect(settled.statusCode, settled.body).toBe(201);
        expect(codeOf(cancelled)).toBe("STATE_CONFLICT");
      } else {
        const [cancelled, settled] = await counter.inTurn(lockIntentOf(idOf(reservation)), cancel, settle);
        expect(cancelled.statusCode, cancelled.body).toBe(201);
        expect(settled.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "outcome" });
      }
      expect(await reasons(at)).toEqual(["received", "reserve", "release"]);
    }
  });

  it("a take racing a resolution on the same version: the second VERSION_CONFLICT", async () => {
    const { caseId } = await heldWorld();
    const support = await operator(kit, "support");
    const admin = await operator(kit, "admin");
    const [taken, decided] = await counter.inTurn(
      async (tx) => {
        await tx`SELECT 1 FROM app.support_case WHERE id = ${caseId} FOR UPDATE`;
      },
      () => step(support, caseId, { action: "take" }, 1),
      () => decide(admin, caseId, resolve("hold_lifted"), 1),
    );
    expect(taken.statusCode, taken.body).toBe(201);
    expect(decided.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
  });

  it("a hold at the deadline after the lapse took the reservation: released once, the case refused (T1)", async () => {
    const { awa, at, reservation } = await counter.world();
    kit.clock.set(new Date(Date.parse(reservation["deadline"] as string)).toISOString());
    const late = await counter.again(awa);
    // Both take the reservation (the lapse after the line, the case after the request).
    const [lapsed, held] = await counter.inTurn(
      async (tx) => {
        await tx`SELECT 1 FROM app.reservation WHERE id = ${idOf(reservation)} FOR UPDATE`;
      },
      () => lapseNow(idOf(reservation)),
      () => open(late, pickup(idOf(reservation))),
    );
    expect(lapsed).toBe("released");
    expect(codeOf(held)).toBe("STATE_CONFLICT");
    expect(await reasons(at)).toEqual(["received", "reserve", "release"]);
  });

  it("a hold waiting on its photo across the deadline while the lapse waits on it: the clock read after the locks decides (T1); held, or released once", async () => {
    for (const holdWins of [true, false]) {
      const { awa, at, reservation } = await counter.world();
      const deadline = Date.parse(reservation["deadline"] as string);
      const photo = await evidence(awa.id);
      kit.clock.set(new Date(deadline - 1).toISOString());
      const buyer = await counter.again(awa);
      let hold: Promise<LightMyRequestResponse> | undefined;
      let lapse: Promise<string> | undefined;
      await kit.sql.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
        await tx`SELECT 1 FROM app.upload WHERE id = ${photo} FOR UPDATE`;
        // The case takes the request and the reservation, then waits on its photo, the clock not read yet.
        hold = open(buyer, pickup(idOf(reservation), { photo_upload_ids: [photo] }));
        const held = await counter.waitingOn([me?.pid ?? 0], 1);
        // The lapse, due, reads the reservation not held and waits on its lock to release it.
        kit.clock.set(new Date(deadline).toISOString());
        lapse = lapseNow(idOf(reservation));
        await counter.waitingOn([me?.pid ?? 0, ...held], 2);
        // The case reads the clock once its photo is let go: just before the deadline (as if it had read it
        // before the lapse did, then committed while the lapse waited), or at it.
        kit.clock.set(new Date(holdWins ? deadline - 1 : deadline).toISOString());
      });
      if (hold === undefined || lapse === undefined) throw new Error("cases: the race didn't start");
      const [opened, lapsed] = await Promise.all([hold, lapse]);
      const jobs = await kit.sql<{ state: string }[]>`
        SELECT state FROM app.job WHERE kind = 'reservation.lapse' AND subject_id = ${idOf(reservation)}`;
      expect(jobs.map((job) => job.state)).toEqual(["done"]);
      if (holdWins) {
        expect(opened.statusCode, opened.body).toBe(201);
        expect(lapsed).toBe("held");
        expect(await reasons(at)).toEqual(["received", "reserve"]);
        expect((await reservationOf(buyer, idOf(reservation))).json<Json>()).toMatchObject({
          state: "reserved",
          on_hold: true,
        });
      } else {
        expect(codeOf(opened)).toBe("STATE_CONFLICT");
        expect(lapsed).toBe("released");
        expect(await reasons(at)).toEqual(["received", "reserve", "release"]);
      }
    }
  });
});
