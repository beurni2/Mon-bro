// A request's private threads (slice 4's second part, docs/plans/stage-2-threads.md sections 4 and 5; spec
// §5, §19; FQ48, FQ69, FQ74; T1, T7, T8, T10, T13, T20, T24, T46, T54, T65): openLeadThread and
// openOfferThread open the one thread a request and a branch have; listThreadMessages and sendThreadMessage
// read and write it for the request's buyer and the branch's staff holding `answer_requests` alone, open
// while the lead is, read-only after; listIntentThreads lists the buyer's; reportThreadMessage reports the
// other side's message to Studio; the account's limit on its messages; `thread_id` on the lead and the
// offers; and the races the request's lock settles.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { shop, staff, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const MINUTE_MS = 60_000;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 264_913;
const PRICE = 150_000;
const NOTE = "Pour la boutique du marché: note-sentinelle-T7R";
const ASK = "Il est encore sous garantie ? Ma question-sentinelle-K2P";
const ANSWER = "Oui, un an chez nous. Réponse-sentinelle-J8M";
const THREAD_KEYS = ["id", "intent_id", "branch", "state", "last_message_at", "created_at"];
const MESSAGE_KEYS = ["id", "author", "body", "hidden", "sent_at"];
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let family: Json;
let hisense: Json;

const idOf = (entry: Json) => entry["id"] as string;

interface Person {
  access: string;
  id: string;
  phone: string;
}

type Who = { access: string } | undefined;
type Seller = Shop & { registrations: Json[] };

async function area(): Promise<{ id: string; name: string }> {
  return places.zone(city.id, true, `Zone ${word("z")} ${tag}`);
}

async function shopper(zones: readonly string[]): Promise<Person> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, zones);
  return made;
}

/** Signed in again, after the clock moved past a session (15 minutes). */
async function again<T extends Person>(who: T): Promise<T> {
  const { access } = await kit.signIn(who.phone, kit.installation());
  return { ...who, access };
}

/** A verified shop in `zoneId` registering the Hisense (new unless said), available, its line holding 5 units. */
async function seller(zoneId: string, condition: "new" | "used" = "new"): Promise<Seller> {
  const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  const registered = await call(kit, "POST", `/v1/branches/${made.branchId}/products`, made.owner.access, {
    payload: { selections: [{ variant_id: idOf(hisense), condition, availability: "available" }], confirmed: true },
    headers: { "idempotency-key": randomUUID() },
  });
  if (registered.statusCode !== 201) throw new Error(`threads: registering answered ${registered.body}`);
  const received = await call(kit, "POST", `/v1/branches/${made.branchId}/stock-movements`, made.owner.access, {
    payload: { variant_id: idOf(hisense), reason: "received", quantity: 5, condition },
    headers: { "idempotency-key": randomUUID() },
  });
  if (received.statusCode !== 201) throw new Error(`threads: receiving answered ${received.body}`);
  const registrations = (registered.json<Json>()["results"] as Json[]).map((result) => result["registration"] as Json);
  return { ...made, registrations };
}

const registrationOf = (at: Seller): string => {
  const [first] = at.registrations;
  if (first === undefined) throw new Error("threads: no registration");
  return idOf(first);
};

/** Pauses or resumes the shop's registration as its owner (M07). */
async function set(at: Seller, action: "pause" | "resume"): Promise<void> {
  const registration = registrationOf(at);
  const [row] = await kit.sql<{ version: number }[]>`
    SELECT version FROM app.branch_product WHERE id = ${registration}`;
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
    payload: { changes: [{ action, registration_id: registration, expected_version: row?.version }], confirmed: true },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`threads: changing answered ${answer.body}`);
}

const clerk = (at: Shop) => staff(kit, at.merchantId, at.branchId, "sales_clerk");

async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`threads: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`threads: the switch answered ${applied.body}`);
}

/** A new Smart TV of at least 43″, within the budget. */
const publication = (): Json => ({
  product: { entry_id: idOf(family), version: 1 },
  requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
  condition: "new",
  quantity: 1,
  max_total_xof: BUDGET,
  description: NOTE,
  accepts_alternatives: false,
  warranty: "preferred",
});

async function published(who: Person): Promise<Json> {
  const answer = await call(kit, "POST", "/v1/intents", who.access, {
    payload: publication(),
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`threads: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

const edit = (who: Who, intentId: string, payload: Json, version: number) =>
  call(kit, "PATCH", `/v1/intents/${intentId}`, who?.access, {
    payload,
    headers: { "if-match": `"${String(version)}"` },
  });

const close = (who: Who, intentId: string, version: number) =>
  call(kit, "POST", `/v1/intents/${intentId}/closure`, who?.access, {
    payload: {},
    headers: { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() },
  });

/** The shop's offer on `intent`: one unit within the budget, valid until the request expires. */
async function offered(at: Seller, intent: Json): Promise<Json> {
  const answer = await call(kit, "POST", `/v1/intents/${idOf(intent)}/offers`, at.owner.access, {
    payload: {
      branch_id: at.branchId,
      registration_id: registrationOf(at),
      intent_revision: intent["revision"],
      quantity: 1,
      unit_price_xof: PRICE,
      fees: [],
      valid_until: intent["expires_at"],
      warranty_months: 12,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  return made(answer);
}

const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });

const openLead = (who: Who, intentId: string, branchId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/intents/${intentId}/threads`, who?.access, {
    payload: { branch_id: branchId },
    headers: keyed(key),
  });
const openOffer = (who: Who, offerId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/offers/${offerId}/threads`, who?.access, { payload: {}, headers: keyed(key) });
const threads = (who: Who, intentId: string) => call(kit, "GET", `/v1/intents/${intentId}/threads`, who?.access);
const messages = (who: Who, threadId: string, query = "") =>
  call(kit, "GET", `/v1/threads/${threadId}/messages${query}`, who?.access);
const say = (who: Who, threadId: string, body: string, branchId?: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/threads/${threadId}/messages`, who?.access, {
    payload: { body, ...(branchId === undefined ? {} : { branch_id: branchId }) },
    headers: keyed(key),
  });
const report = (who: Who, threadId: string, messageId: string, payload: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/threads/${threadId}/messages/${messageId}/reports`, who?.access, {
    payload,
    headers: keyed(key),
  });
const lead = (who: Who, branchId: string, intentId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/leads/${intentId}`, who?.access);

/** The answer's body, which must be a 201's. */
function made(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 201) throw new Error(`threads: expected 201, answered ${answer.body}`);
  return answer.json<Json>();
}

/** The answer's body, which must be a 200's. */
function read(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 200) throw new Error(`threads: expected 200, answered ${answer.body}`);
  return answer.json<Json>();
}

const items = (answer: LightMyRequestResponse) => read(answer)["items"] as Json[];
const stateOf = async (who: Who, threadId: string) => (read(await messages(who, threadId))["thread"] as Json)["state"];
const nowhere = (prefix: string) => `${prefix}_${word("n")}${randomUUID().slice(0, 8)}`;
const instant = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];

/** A shop, its clerk, a buyer and the buyer's request the shop's lead, in a fresh zone. */
async function scene(): Promise<{ at: Seller; seller: Person; awa: Person; intent: Json; zone: string }> {
  const zone = (await area()).id;
  const at = await seller(zone);
  const awa = await shopper([zone]);
  return { at, seller: await clerk(at), awa, intent: await published(awa), zone };
}

/** The thread's events, in order. */
async function eventsOf(threadId: string): Promise<{ event_type: string; payload: Json }[]> {
  return kit.sql<{ event_type: string; payload: Json }[]>`
    SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${threadId}
    ORDER BY occurred_at, event_id`;
}

/** Waits until a backend waits on any of `pids`' locks, `count` of them. */
async function untilWaitingOn(pids: readonly number[], count = 1): Promise<void> {
  for (let look = 0; ; look += 1) {
    const rows = await kit.sql<{ pid: number }[]>`
      SELECT pid FROM pg_catalog.pg_stat_activity
      WHERE pg_catalog.pg_blocking_pids(pid) && ${[...pids]}::int[]`;
    if (rows.length >= count) return;
    if (look === 250) throw new Error("threads: fewer than expected waited on the locks");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Runs `first` while another transaction holds `lock`, then `second` once `first` waits, and lets both go once
 * `second` waits too: `first` takes the lock first (as ../counter/counter.ts `inTurn`).
 */
async function inTurn(
  lock: (tx: TransactionSql) => Promise<unknown>,
  first: () => Promise<LightMyRequestResponse>,
  second: () => Promise<LightMyRequestResponse>,
): Promise<[LightMyRequestResponse, LightMyRequestResponse]> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(first());
    await untilWaitingOn([me?.pid ?? 0]);
    const waiting = await kit.sql<{ pid: number }[]>`
      SELECT pid FROM pg_catalog.pg_stat_activity WHERE pg_catalog.pg_blocking_pids(pid) && ${[me?.pid ?? 0]}::int[]`;
    started.push(second());
    await untilWaitingOn([me?.pid ?? 0, ...waiting.map((row) => row.pid)], 2);
  });
  const [one, two] = await Promise.all(started);
  if (one === undefined || two === undefined) throw new Error("threads: the requests didn't start");
  return [one, two];
}

/**
 * Runs `requests` while another transaction holds `lock`: once `count` backends wait on it, `during` runs
 * in that transaction and it commits. A request that never waits fails here.
 */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  requests: () => Promise<LightMyRequestResponse>[],
  during: (tx: TransactionSql, me: number) => Promise<void>,
  count = 1,
): Promise<LightMyRequestResponse[]> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(...requests());
    await untilWaitingOn([me?.pid ?? 0], count);
    await during(tx, me?.pid ?? 0);
  });
  return Promise.all(started);
}

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Écrans ${tag}`);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  hisense = await catalog.variant(idOf(family), `Hisense 43 ${word("v")} ${tag}`, {
    attributes: [size(43), { type: "boolean", key: "wifi", value: true }],
    conditions: ["new", "used"],
  });
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("openLeadThread and openOfferThread (M06, B09; spec §5; T7, T8, T10, T20, T54, T65)", () => {
  it("opens one thread per request and branch, from the lead or the offer, the same on every retry and side; ids only in its event", async () => {
    const { at, seller: sam, awa, intent, zone } = await scene();
    const id = idOf(intent);
    const key = randomUUID();
    const opened = await openLead(sam, id, at.branchId, key);
    const thread = made(opened);
    expect(Object.keys(thread)).toEqual(THREAD_KEYS.filter((field) => field !== "last_message_at"));
    expect(thread).toMatchObject({
      intent_id: id,
      branch: { id: at.branchId, merchant_id: at.merchantId, zone: { id: zone } },
      state: "open",
    });
    expect(opened.headers["cache-control"]).toContain("no-store");
    for (const leak of [String(BUDGET), awa.id, awa.phone.slice(-6), NOTE]) expect(opened.body).not.toContain(leak);
    // The same key answers the receipt; another body under it IDEMPOTENCY_MISMATCH; none INVALID_REQUEST.
    expect(made(await openLead(sam, id, at.branchId, key))).toEqual(thread);
    const another = await published(awa);
    expect((await openLead(sam, idOf(another), at.branchId, key)).json<Json>()).toMatchObject({
      code: "IDEMPOTENCY_MISMATCH",
    });
    expect((await openLead(sam, id, at.branchId, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    // The branch's manager and owner, and the buyer from the shop's offer: the same thread (spec §5).
    const manager = await staff(kit, at.merchantId, at.branchId, "manager");
    for (const who of [manager, at.owner]) expect(idOf(made(await openLead(who, id, at.branchId)))).toBe(idOf(thread));
    const offer = await offered(at, intent);
    const fromOffer = await openOffer(awa, idOf(offer));
    expect(made(fromOffer)).toEqual(thread);
    expect(fromOffer.headers["cache-control"]).toContain("no-store");
    const [row] = await kit.sql<{ opened_by: string }[]>`SELECT opened_by FROM app.thread WHERE id = ${idOf(thread)}`;
    expect(row).toEqual({ opened_by: "branch" });
    expect(await eventsOf(idOf(thread))).toEqual([
      { event_type: "thread.opened", payload: { thread_id: idOf(thread), intent_id: id, branch_id: at.branchId } },
    ]);
    // Opened first by the buyer, from the rival's offer: the rival's own thread, the buyer's side.
    const rival = await seller(zone);
    const rivalOffer = await offered(rival, intent);
    const theirs = made(await openOffer(awa, idOf(rivalOffer)));
    expect(idOf(theirs)).not.toBe(idOf(thread));
    expect(idOf(made(await openLead(rival.owner, id, rival.branchId)))).toBe(idOf(theirs));
    const [second] = await kit.sql<
      { opened_by: string }[]
    >`SELECT opened_by FROM app.thread WHERE id = ${idOf(theirs)}`;
    expect(second).toEqual({ opened_by: "buyer" });
  });

  it("refuses the branch's cashier and finance, and answers anyone else as for a missing request or offer (T7, T8, T10, T20)", async () => {
    const { at, awa, intent, zone } = await scene();
    const id = idOf(intent);
    const offer = await offered(at, intent);
    const rival = await seller(zone);
    const ben = await shopper([zone]);
    for (const role of ["cashier", "finance"] as const) {
      const who = await staff(kit, at.merchantId, at.branchId, role);
      const answer = await openLead(who, id, at.branchId);
      expect(answer.statusCode).toBe(403);
      expect(answer.json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    }
    const missing = nowhere("int");
    const elsewhere = nowhere("brn");
    for (const who of [awa, ben, rival.owner, await clerk(rival)]) {
      expect(comparable(await openLead(who, id, at.branchId))).toBe(comparable(await openLead(who, id, elsewhere)));
    }
    // The rival at its own branch, on a request it may answer, isn't refused; on one that isn't there, as missing.
    expect(comparable(await openLead(rival.owner, missing, rival.branchId))).toBe(
      comparable(await openLead(rival.owner, nowhere("int"), rival.branchId)),
    );
    expect((await openLead(rival.owner, missing, rival.branchId)).statusCode).toBe(404);
    // The offer's thread: anyone but its request's buyer as for a missing offer.
    const absent = nowhere("off");
    for (const who of [ben, at.owner, rival.owner]) {
      expect(comparable(await openOffer(who, idOf(offer)))).toBe(comparable(await openOffer(who, absent)));
    }
    // Above the budget now, exactly as a missing one to its own buyer (T8), before the key too.
    expect((await edit(awa, id, { max_total_xof: PRICE - 1 }, 1)).statusCode).toBe(200);
    expect(comparable(await openOffer(awa, idOf(offer)))).toBe(comparable(await openOffer(awa, absent)));
    expect(comparable(await openOffer(awa, idOf(offer), null))).toBe(comparable(await openOffer(awa, absent, null)));
    for (const answer of [await openLead(undefined, id, at.branchId), await openOffer(undefined, idOf(offer))]) {
      expect(answer.statusCode).toBe(401);
    }
    expect(await kit.sql`SELECT id FROM app.thread WHERE intent_id = ${id}`).toEqual([]);
  });

  it("answers STATE_CONFLICT once the lead ended for a branch that offered, NOT_FOUND to one that never did (FQ69; T65)", async () => {
    const { at, awa, intent, zone } = await scene();
    const id = idOf(intent);
    const offer = await offered(at, intent);
    const quiet = await seller(zone);
    // The shop pauses its registration: the request no longer admits it.
    await set(at, "pause");
    expect((await openLead(at.owner, id, at.branchId)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await openOffer(awa, idOf(offer))).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    await set(at, "resume");
    const thread = made(await openOffer(awa, idOf(offer)));
    // Closed by its buyer: no thread opens, not even the one there.
    expect((await close(awa, id, 1)).statusCode).toBe(201);
    expect((await openLead(at.owner, id, at.branchId)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await openOffer(awa, idOf(offer))).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(comparable(await openLead(quiet.owner, id, quiet.branchId))).toBe(
      comparable(await openLead(quiet.owner, nowhere("int"), quiet.branchId)),
    );
    expect(await kit.sql`SELECT id FROM app.thread WHERE intent_id = ${id}`).toEqual([{ id: idOf(thread) }]);
  });
});

describe("sendThreadMessage, listThreadMessages and listIntentThreads (B09, M06; spec §5; FQ48; T7, T10, T13, T46, T54)", () => {
  it("sends as the buyer and as the branch's staff, each message naming its side alone; a retry with the key answers the same message, once", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const thread = made(await openLead(sam, idOf(intent), at.branchId));
    const threadId = idOf(thread);
    const key = randomUUID();
    const asked = await say(awa, threadId, ASK, undefined, key);
    const question = made(asked);
    expect(Object.keys(question)).toEqual(MESSAGE_KEYS);
    expect(question).toMatchObject({ author: "buyer", body: ASK, hidden: false });
    expect(asked.headers["cache-control"]).toContain("no-store");
    expect(made(await say(awa, threadId, ASK, undefined, key))).toEqual(question);
    expect((await say(awa, threadId, `${ASK} !`, undefined, key)).json<Json>()).toMatchObject({
      code: "IDEMPOTENCY_MISMATCH",
    });
    expect((await say(awa, threadId, ASK, undefined, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    // The clerk answers, naming the branch, with the same delivery id: another account's is its own.
    kit.clock.advance(1_000);
    const answered = await say(sam, threadId, ANSWER, at.branchId, key);
    const reply = made(answered);
    expect(reply).toMatchObject({ author: "branch", body: ANSWER, hidden: false });
    for (const leak of [sam.id, sam.phone.slice(-6), awa.id, awa.phone.slice(-6), String(BUDGET)]) {
      expect(answered.body + asked.body).not.toContain(leak);
    }
    // Text that looks like contact details isn't refused (the other side reports it).
    kit.clock.advance(1_000);
    const phone = made(await say(sam, threadId, "Appelez le 70 12 34 56", at.branchId));
    // Both sides read the same page: the thread, then the newest first.
    for (const who of [awa, sam, at.owner]) {
      const page = read(await messages(who, threadId));
      expect(Object.keys(page)).toEqual(["thread", "items", "server_time"]);
      expect(Object.keys(page["thread"] as Json)).toEqual(THREAD_KEYS);
      expect(page["thread"]).toMatchObject({ id: threadId, state: "open", last_message_at: phone["sent_at"] });
      expect(page["items"]).toEqual([phone, reply, question]);
    }
    const [row] = await kit.sql<{ sent_by: string; delivery_id: string }[]>`
      SELECT sent_by, delivery_id FROM app.thread_message WHERE id = ${idOf(reply)}`;
    expect(row).toEqual({ sent_by: sam.id, delivery_id: key });
    expect(await kit.sql`SELECT count(*)::int AS n FROM app.thread_message WHERE thread_id = ${threadId}`).toEqual([
      { n: 3 },
    ]);
    // Ids and the side only in its events, never a body (T13, T46).
    const events = await eventsOf(threadId);
    expect(events.map((event) => event.event_type).sort()).toEqual([
      "thread.message_sent",
      "thread.message_sent",
      "thread.message_sent",
      "thread.opened",
    ]);
    const sentOf = (message: Json) => events.find((event) => event.payload["message_id"] === idOf(message));
    expect([sentOf(question), sentOf(reply)]).toEqual([
      {
        event_type: "thread.message_sent",
        payload: {
          thread_id: threadId,
          message_id: idOf(question),
          intent_id: idOf(intent),
          branch_id: at.branchId,
          author: "buyer",
        },
      },
      {
        event_type: "thread.message_sent",
        payload: {
          thread_id: threadId,
          message_id: idOf(reply),
          intent_id: idOf(intent),
          branch_id: at.branchId,
          author: "branch",
        },
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("sentinelle");
  });

  it("reads and writes for the buyer and the branch's staff holding answer_requests alone; anyone else as for a missing thread (T7, T10, T20)", async () => {
    const { at, seller: sam, awa, intent, zone } = await scene();
    const id = idOf(intent);
    const threadId = idOf(made(await openLead(sam, id, at.branchId)));
    const question = made(await say(awa, threadId, ASK));
    const rival = await seller(zone);
    const rivalThread = idOf(made(await openLead(rival.owner, id, rival.branchId)));
    const ben = await shopper([zone]);
    const missing = nowhere("thr");
    // The branch's other staff: FORBIDDEN where they name it, as missing where they don't.
    for (const role of ["cashier", "finance"] as const) {
      const who = await staff(kit, at.merchantId, at.branchId, role);
      expect(comparable(await messages(who, threadId))).toBe(comparable(await messages(who, missing)));
      for (const answer of [
        await say(who, threadId, ANSWER, at.branchId),
        await report(who, threadId, idOf(question), { reason: "spam", branch_id: at.branchId }),
      ]) {
        expect(answer.statusCode).toBe(403);
        expect(answer.json<Json>()).toMatchObject({ code: "FORBIDDEN" });
      }
      expect(comparable(await threads(who, id))).toBe(comparable(await threads(who, nowhere("int"))));
    }
    // The rival, another buyer, the buyer naming the branch, staff naming none: as for a missing thread.
    for (const who of [rival.owner, await clerk(rival), ben]) {
      expect(comparable(await messages(who, threadId))).toBe(comparable(await messages(who, missing)));
      expect(comparable(await say(who, threadId, ANSWER))).toBe(comparable(await say(who, missing, ANSWER)));
      expect(comparable(await threads(who, id))).toBe(comparable(await threads(who, nowhere("int"))));
    }
    for (const branchId of [rival.branchId, at.branchId]) {
      expect(comparable(await say(rival.owner, threadId, ANSWER, branchId))).toBe(
        comparable(await say(rival.owner, missing, ANSWER, branchId)),
      );
    }
    expect(comparable(await say(awa, threadId, ASK, at.branchId))).toBe(
      comparable(await say(awa, missing, ASK, at.branchId)),
    );
    expect(comparable(await say(sam, threadId, ANSWER))).toBe(comparable(await say(sam, missing, ANSWER)));
    // The shop's staff at the rival's thread, naming their own branch or the rival's.
    expect(comparable(await messages(sam, rivalThread))).toBe(comparable(await messages(sam, missing)));
    expect(comparable(await say(sam, rivalThread, ANSWER, at.branchId))).toBe(
      comparable(await say(sam, missing, ANSWER, at.branchId)),
    );
    for (const answer of [
      await messages(undefined, threadId),
      await say(undefined, threadId, ASK),
      await threads(undefined, id),
      await report(undefined, threadId, idOf(question), { reason: "spam" }),
    ]) {
      expect(answer.statusCode).toBe(401);
    }
    expect(items(await messages(sam, threadId))).toEqual([question]);
  });

  it("pages back from the newest, then id; a cursor naming none of the thread's messages answers INVALID_REQUEST", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const other = await scene();
    const otherThread = idOf(made(await openLead(other.seller, idOf(other.intent), other.at.branchId)));
    const elsewhere = made(await say(other.awa, otherThread, ASK));
    // Three at one instant, then two later.
    const sent: Json[] = [];
    for (const body of ["Un", "Deux", "Trois"]) sent.push(made(await say(awa, threadId, body)));
    kit.clock.advance(1_000);
    for (const body of ["Quatre", "Cinq"]) sent.push(made(await say(sam, threadId, body, at.branchId)));
    const sameInstant = [...sent.slice(0, 3)].sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1));
    const later = [...sent.slice(3)].sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1));
    const order = [...later, ...sameInstant];
    const shown: Json[] = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < 3; pages += 1) {
      const page = read(await messages(awa, threadId, `?limit=2${cursor === undefined ? "" : `&cursor=${cursor}`}`));
      shown.push(...(page["items"] as Json[]));
      cursor = page["next_cursor"] as string | undefined;
      if (pages < 2) expect(cursor).toBe(idOf(shown.at(-1) ?? {}));
    }
    expect(cursor).toBeUndefined();
    expect(shown).toEqual(order);
    expect(items(await messages(sam, threadId))).toEqual(order);
    for (const bad of [idOf(elsewhere), nowhere("msg"), "pas un curseur"]) {
      expect((await messages(awa, threadId, `?cursor=${encodeURIComponent(bad)}`)).json<Json>()).toMatchObject({
        code: "INVALID_REQUEST",
        param: "cursor",
      });
    }
    // Someone who can't read the thread learns nothing from a cursor.
    expect(comparable(await messages(other.awa, threadId, `?cursor=${idOf(elsewhere)}`))).toBe(
      comparable(await messages(other.awa, nowhere("thr"), `?cursor=${idOf(elsewhere)}`)),
    );
  });

  it("pages by the database's microseconds: two messages inside one millisecond are each shown once, in order", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const first = made(await say(awa, threadId, "Un"));
    // Two fast sends a second later, 100 and 900 microseconds into one millisecond (the fake clock keeps
    // milliseconds, the database microseconds): a cursor read through a JS Date would skip the earlier one.
    const early = nowhere("msg");
    const late = nowhere("msg");
    for (const [id, offset, body] of [
      [early, "1.0001 seconds", "Deux"],
      [late, "1.0009 seconds", "Trois"],
    ] as const) {
      await kit.sql`
        INSERT INTO app.thread_message (id, thread_id, author, sent_by, delivery_id, body, sent_at)
        SELECT ${id}, thread_id, author, sent_by, ${randomUUID()}, ${body}, sent_at + ${offset}::interval
        FROM app.thread_message WHERE id = ${idOf(first)}
      `;
    }
    const shown: string[] = [];
    let cursor: string | undefined;
    for (let pages = 0; pages < 4; pages += 1) {
      const page = read(await messages(awa, threadId, `?limit=1${cursor === undefined ? "" : `&cursor=${cursor}`}`));
      shown.push(...(page["items"] as Json[]).map(idOf));
      cursor = page["next_cursor"] as string | undefined;
      if (cursor === undefined) break;
    }
    expect(shown).toEqual([late, early, idOf(first)]);
  });

  it("lists a request's threads for its buyer, the newest message first (one with none by when it opened), each in its state now", async () => {
    const { at, awa, intent, zone } = await scene();
    const id = idOf(intent);
    expect(read(await threads(awa, id))).toEqual({ items: [] });
    const rival = await seller(zone);
    const third = await seller(zone);
    const first = made(await openLead(at.owner, id, at.branchId));
    kit.clock.advance(1_000);
    const second = made(await openLead(rival.owner, id, rival.branchId));
    kit.clock.advance(1_000);
    const last = made(await openLead(third.owner, id, third.branchId));
    kit.clock.advance(1_000);
    const message = made(await say(awa, idOf(first), ASK));
    const listed = items(await threads(awa, id));
    expect(listed.map(idOf)).toEqual([idOf(first), idOf(last), idOf(second)]);
    expect(listed[0]).toMatchObject({ state: "open", last_message_at: message["sent_at"] });
    expect(Object.keys(listed[0] ?? {})).toEqual(THREAD_KEYS);
    expect(Object.keys(listed[1] ?? {})).toEqual(THREAD_KEYS.filter((field) => field !== "last_message_at"));
    // The third shop pauses: its thread read-only, still listed.
    await set(third, "pause");
    expect(items(await threads(awa, id)).map((thread) => thread["state"])).toEqual(["open", "read_only", "open"]);
  });

  it("lets a shop whose only offer is above the budget open its lead's thread, which the buyer reads, never the offer (FQ84; T8)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const id = idOf(intent);
    const offer = await offered(at, intent);
    expect((await edit(awa, id, { max_total_xof: PRICE - 1 }, 1)).statusCode).toBe(200);
    const thread = made(await openLead(sam, id, at.branchId));
    const threadId = idOf(thread);
    made(await say(sam, threadId, ANSWER, at.branchId));
    expect(items(await threads(awa, id)).map(idOf)).toEqual([threadId]);
    expect(items(await messages(awa, threadId))).toMatchObject([{ author: "branch", body: ANSWER }]);
    // The offer stays exactly as a missing one to its buyer (T8): nothing of the thread names it.
    expect(comparable(await openOffer(awa, idOf(offer)))).toBe(comparable(await openOffer(awa, nowhere("off"))));
    expect(read(await call(kit, "GET", `/v1/intents/${id}/matches`, awa.access))["items"]).toEqual([]);
    for (const answer of [await threads(awa, id), await messages(awa, threadId)]) {
      expect(answer.body).not.toContain(idOf(offer));
    }
    // The shop sees its own offer name the thread, as always.
    expect(
      read(await call(kit, "GET", `/v1/branches/${at.branchId}/offers/${idOf(offer)}`, at.owner.access)),
    ).toMatchObject({ thread_id: threadId });
  });

  it("reads read-only for both sides once the lead ended: no send, a report still taken; the holder keeps reading, a branch that never offered no longer (FQ69; FQ74; T1, T65)", async () => {
    const { at, seller: sam, awa, intent, zone } = await scene();
    const id = idOf(intent);
    await offered(at, intent);
    const holder = idOf(made(await openLead(sam, id, at.branchId)));
    const quiet = await seller(zone);
    const chat = idOf(made(await openLead(quiet.owner, id, quiet.branchId)));
    const reply = made(await say(sam, holder, ANSWER, at.branchId));
    // Paused and resumed: read-only, then open again, the same for both sides.
    await set(at, "pause");
    expect([await stateOf(awa, holder), await stateOf(sam, holder)]).toEqual(["read_only", "read_only"]);
    expect((await say(awa, holder, ASK)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await say(sam, holder, ANSWER, at.branchId)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    await set(at, "resume");
    expect([await stateOf(awa, holder), await stateOf(sam, holder)]).toEqual(["open", "open"]);
    // A revision neither shop meets (a third, selling it used, does): the holder reads its thread read-only;
    // the other no longer reads its own.
    await seller(zone, "used");
    expect((await edit(awa, id, { condition: "used" }, 1)).statusCode).toBe(200);
    expect([await stateOf(awa, holder), await stateOf(sam, holder)]).toEqual(["read_only", "read_only"]);
    expect(await stateOf(awa, chat)).toBe("read_only");
    expect(comparable(await messages(quiet.owner, chat))).toBe(comparable(await messages(quiet.owner, nowhere("thr"))));
    expect(comparable(await say(quiet.owner, chat, ANSWER, quiet.branchId))).toBe(
      comparable(await say(quiet.owner, nowhere("thr"), ANSWER, quiet.branchId)),
    );
    // A read-only thread's message may still be reported.
    expect(made(await report(awa, holder, idOf(reply), { reason: "abusive" }))).toMatchObject({});
    // Edited back: open again for both.
    expect((await edit(awa, id, { condition: "new" }, 2)).statusCode).toBe(200);
    expect([await stateOf(awa, holder), await stateOf(quiet.owner, chat)]).toEqual(["open", "open"]);
    // Expired at its instant (T1): read-only from then.
    kit.clock.set(intent["expires_at"] as string);
    const [buyerNow, samNow, quietNow] = [await again(awa), await again(sam), await again(quiet.owner)];
    expect([await stateOf(buyerNow, holder), await stateOf(samNow, holder)]).toEqual(["read_only", "read_only"]);
    expect((await say(buyerNow, holder, ASK)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await messages(quietNow, chat)).statusCode).toBe(404);
    // Removed by Studio (FQ74), as slice 8 will write it.
    admin = await operator(kit, "admin");
    const next = await scene();
    const removed = idOf(made(await openLead(next.seller, idOf(next.intent), next.at.branchId)));
    await offered(next.at, next.intent);
    await kit.sql`UPDATE app.intent SET state = 'removed', version = version + 1 WHERE id = ${idOf(next.intent)}`;
    expect([await stateOf(next.awa, removed), await stateOf(next.seller, removed)]).toEqual(["read_only", "read_only"]);
    expect((await say(next.awa, removed, ASK)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("shows a message Studio hid with an empty body, to both sides and to a retry with its key, and keeps it (spec §19)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const key = randomUUID();
    const message = made(await say(sam, threadId, "Appelez le 70 12 34 56", at.branchId, key));
    await kit.sql`UPDATE app.thread_message SET hidden_at = sent_at WHERE id = ${idOf(message)}`;
    for (const who of [awa, sam]) {
      const page = await messages(who, threadId);
      expect(items(page)).toEqual([{ ...message, body: "", hidden: true }]);
      expect(page.body).not.toContain("70 12 34 56");
    }
    // A retry with the key answers the message as it is now, not as its receipt kept it.
    const retried = await say(sam, threadId, "Appelez le 70 12 34 56", at.branchId, key);
    expect(made(retried)).toEqual({ ...message, body: "", hidden: true });
    expect(retried.body).not.toContain("70 12 34 56");
    const [row] = await kit.sql<{ body: string }[]>`SELECT body FROM app.thread_message WHERE id = ${idOf(message)}`;
    expect(row?.body).toBe("Appelez le 70 12 34 56");
  });

  it("answers the message already sent to a retry whose receipt has gone, once; other words or another conversation are refused (T54; FQ151)", async () => {
    const { at, seller: sam, awa, intent, zone } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const rival = await seller(zone);
    const rivalThread = idOf(made(await openLead(rival.owner, idOf(intent), rival.branchId)));
    const key = randomUUID();
    const asked = made(await say(awa, threadId, ASK, undefined, key));
    // As the worker's `records.sweep` does, thirty days after the command.
    const forget = () => kit.sql`
      DELETE FROM app.idempotency_record WHERE operation_id = 'sendThreadMessage' AND idempotency_key = ${key}`;
    await forget();
    expect(made(await say(awa, threadId, ASK, undefined, key))).toEqual(asked);
    // Its receipt is back, and a refusal leaves none.
    expect(made(await say(awa, threadId, ASK, undefined, key))).toEqual(asked);
    await forget();
    // Over since: that message was sent all the same, and nothing new is.
    await set(at, "pause");
    expect(made(await say(awa, threadId, ASK, undefined, key))).toEqual(asked);
    expect((await say(awa, threadId, ASK)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    await set(at, "resume");
    await forget();
    for (const [thread, words] of [
      [threadId, `${ASK} !`],
      [rivalThread, ASK],
    ] as const) {
      const refused = await say(awa, thread, words, undefined, key);
      expect(refused.statusCode).toBe(409);
      expect(refused.json<Json>()).toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    }
    await kit.sql`UPDATE app.thread_message SET hidden_at = sent_at WHERE id = ${idOf(asked)}`;
    const hidden = await say(awa, threadId, ASK, undefined, key);
    expect(made(hidden)).toEqual({ ...asked, body: "", hidden: true });
    expect(hidden.body).not.toContain(ASK);
    // Nor does its new receipt keep what Studio hid (T13).
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer::text AS answer FROM app.idempotency_record
      WHERE operation_id = 'sendThreadMessage' AND idempotency_key = ${key}`;
    expect(receipt?.answer).toContain(idOf(asked));
    expect(receipt?.answer).not.toContain(ASK);
    expect(items(await messages(awa, threadId))).toHaveLength(1);
    expect(items(await messages(awa, rivalThread))).toHaveLength(0);
    expect((await eventsOf(threadId)).filter((event) => event.event_type === "thread.message_sent")).toHaveLength(1);
  });

  it("leaves no copy of a message hidden while a retry whose receipt has gone answers it, whichever comes first (T13, T24; ADR-059)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const boss = await operator(kit, "admin");
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    for (const retryFirst of [true, false]) {
      const key = randomUUID();
      const text = `Appelez le 70 12 34 ${retryFirst ? "56" : "57"}`;
      const message = made(await say(sam, threadId, text, at.branchId, key));
      const reported = made(await report(awa, threadId, idOf(message), { reason: "contact_details" }));
      await kit.sql`
        DELETE FROM app.idempotency_record WHERE operation_id = 'sendThreadMessage' AND idempotency_key = ${key}`;
      const retry = () => say(sam, threadId, text, at.branchId, key);
      const hide = () => decideMessage(boss, idOf(reported), { outcome: "hidden", reason: "Numéro de téléphone" });
      const [first, second] = await inTurn(
        (tx) => tx`SELECT 1 FROM app.thread_message WHERE id = ${idOf(message)} FOR UPDATE`,
        retryFirst ? retry : hide,
        retryFirst ? hide : retry,
      );
      made(first);
      made(second);
      const [receipt] = await kit.sql<{ answer: string }[]>`
        SELECT answer FROM app.idempotency_record
        WHERE operation_id = 'sendThreadMessage' AND idempotency_key = ${key}`;
      expect(JSON.parse(receipt?.answer ?? "{}")).toMatchObject({ id: idOf(message), body: "", hidden: true });
    }
  });

  it("counts 60 messages in ten minutes per account across its threads, before anything is looked up; an answered key passes", async () => {
    const { at, seller: sam, awa, intent, zone } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const rival = await seller(zone);
    const rivalThread = idOf(made(await openLead(rival.owner, idOf(intent), rival.branchId)));
    await kit.sql`
      INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
      VALUES (${awa.id}, 'thread_messages', ${instant()}, 58)`;
    const key = randomUUID();
    const first = made(await say(awa, threadId, ASK, undefined, key));
    made(await say(awa, rivalThread, ASK));
    const refusedKey = randomUUID();
    for (const answer of [
      await say(awa, threadId, ASK, undefined, refusedKey),
      await say(awa, nowhere("thr"), ASK),
      await say(awa, threadId, ASK, at.branchId),
    ]) {
      expect(answer.statusCode).toBe(429);
      expect(answer.json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: 600 });
      expect(answer.headers["retry-after"]).toBe("600");
    }
    // Nothing kept: the refused key isn't a receipt; the answered one replays.
    expect(made(await say(awa, threadId, ASK, undefined, key))).toEqual(first);
    expect(await kit.sql`SELECT count(*)::int AS n FROM app.thread_message WHERE sent_by = ${awa.id}`).toEqual([
      { n: 2 },
    ]);
    // Another account's turn is its own.
    expect((await say(sam, threadId, ANSWER, at.branchId)).statusCode).toBe(201);
    // A guest is asked to sign in first.
    expect((await say(undefined, threadId, ASK)).statusCode).toBe(401);
    // The window passes: the refused key sends.
    kit.clock.advance(10 * MINUTE_MS);
    const later = await say(awa, threadId, ASK, undefined, refusedKey);
    expect(later.statusCode).toBe(201);
    const [limit] = await kit.sql<{ reads: number }[]>`
      SELECT reads FROM app.read_limit WHERE user_id = ${awa.id} AND scope = 'thread_messages'`;
    expect(limit?.reads).toBe(1);
  });
});

describe("reportThreadMessage (spec §19; T7, T13, T46, T54)", () => {
  it("reports the other side's message to Studio, as sent; one's own side FORBIDDEN; ids only in its event", async () => {
    const { at, seller: sam, awa, intent, zone } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const question = made(await say(awa, threadId, ASK));
    kit.clock.advance(1_000);
    const reply = made(await say(sam, threadId, ANSWER, at.branchId));
    const key = randomUUID();
    const body = { reason: "contact_details", note: "Il donne son numéro" };
    const reported = await report(awa, threadId, idOf(reply), body, key);
    const receipt = made(reported);
    expect(Object.keys(receipt)).toEqual(["id", "received_at"]);
    expect(reported.headers["cache-control"]).toContain("no-store");
    expect(made(await report(awa, threadId, idOf(reply), body, key))).toEqual(receipt);
    expect((await report(awa, threadId, idOf(reply), { reason: "spam" }, key)).json<Json>()).toMatchObject({
      code: "IDEMPOTENCY_MISMATCH",
    });
    expect((await report(awa, threadId, idOf(reply), body, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    // The clerk reports the buyer's, naming the branch; each new key a new report.
    made(await report(sam, threadId, idOf(question), { reason: "abusive", branch_id: at.branchId }));
    made(await report(at.owner, threadId, idOf(question), { reason: "spam", branch_id: at.branchId }));
    // One's own side's: FORBIDDEN.
    for (const answer of [
      await report(awa, threadId, idOf(question), { reason: "spam" }),
      await report(sam, threadId, idOf(reply), { reason: "spam", branch_id: at.branchId }),
    ]) {
      expect(answer.json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    }
    // A message of another thread, or none, as missing; anyone else as for a missing thread.
    const rival = await seller(zone);
    const rivalThread = idOf(made(await openLead(rival.owner, idOf(intent), rival.branchId)));
    const theirs = made(await say(rival.owner, rivalThread, ANSWER, rival.branchId));
    expect(comparable(await report(awa, threadId, idOf(theirs), { reason: "spam" }))).toBe(
      comparable(await report(awa, threadId, nowhere("msg"), { reason: "spam" })),
    );
    const ben = await shopper([zone]);
    for (const [who, branchId] of [
      [ben, undefined],
      [rival.owner, rival.branchId],
      [rival.owner, at.branchId],
    ] as const) {
      const naming = branchId === undefined ? {} : { branch_id: branchId };
      expect(comparable(await report(who, threadId, idOf(reply), { reason: "spam", ...naming }))).toBe(
        comparable(await report(who, nowhere("thr"), idOf(reply), { reason: "spam", ...naming })),
      );
    }
    const rows = await kit.sql<
      { reported_by: string; user_id: string; reason: string; note: string | null; body: string }[]
    >`
      SELECT reported_by, user_id, reason, note, body FROM app.thread_message_report
      WHERE thread_id = ${threadId} ORDER BY created_at, reason`;
    expect(rows).toEqual([
      { reported_by: "branch", user_id: sam.id, reason: "abusive", note: null, body: ASK },
      { reported_by: "buyer", user_id: awa.id, reason: "contact_details", note: "Il donne son numéro", body: ANSWER },
      { reported_by: "branch", user_id: at.owner.id, reason: "spam", note: null, body: ASK },
    ]);
    const events = (await eventsOf(threadId)).filter((event) => event.event_type === "thread.message_reported");
    expect(events.find((event) => event.payload["report_id"] === idOf(receipt))).toEqual({
      event_type: "thread.message_reported",
      payload: { report_id: idOf(receipt), message_id: idOf(reply), thread_id: threadId },
    });
    expect(events).toHaveLength(3);
    expect(JSON.stringify(events)).not.toContain("sentinelle");
    // The author reads the thread as before: not hidden, nothing about who reported it.
    const page = await messages(sam, threadId);
    expect(items(page)).toEqual([reply, question]);
    expect(page.body).not.toContain(awa.id);
  });

  it("counts 20 reports in ten minutes per account across its threads, before anything is looked up; an answered key passes", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const reply = made(await say(sam, threadId, ANSWER, at.branchId));
    await kit.sql`
      INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
      VALUES (${awa.id}, 'thread_reports', ${instant()}, 19)`;
    const key = randomUUID();
    const first = made(await report(awa, threadId, idOf(reply), { reason: "spam" }, key));
    const refusedKey = randomUUID();
    for (const answer of [
      await report(awa, threadId, idOf(reply), { reason: "spam" }, refusedKey),
      await report(awa, nowhere("thr"), idOf(reply), { reason: "spam" }),
    ]) {
      expect(answer.statusCode).toBe(429);
      expect(answer.json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: 600 });
    }
    // Nothing kept: the answered key replays; the refused one reports once the window passes.
    expect(made(await report(awa, threadId, idOf(reply), { reason: "spam" }, key))).toEqual(first);
    expect(await kit.sql`SELECT count(*)::int AS n FROM app.thread_message_report WHERE user_id = ${awa.id}`).toEqual([
      { n: 1 },
    ]);
    // Sending isn't reporting: the account still sends.
    expect((await say(awa, threadId, ASK)).statusCode).toBe(201);
    kit.clock.advance(10 * MINUTE_MS);
    made(await report(await again(awa), threadId, idOf(reply), { reason: "spam" }, refusedKey));
  });
});

/** Every reported message Studio's `who` lists with `query`, page after page. */
async function allMessageReports(who: Who, query = ""): Promise<Json[]> {
  const all: Json[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = read(
      await call(
        kit,
        "GET",
        `/v1/studio/message-reports?limit=100${query}${cursor === undefined ? "" : `&cursor=${cursor}`}`,
        who?.access,
      ),
    );
    all.push(...(page["items"] as Json[]));
    cursor = page["next_cursor"] as string | undefined;
    if (cursor === undefined) return all;
  }
}

const decideMessage = (who: Who, reportId: string, payload: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/message-reports/${reportId}/decision`, who?.access, {
    payload,
    headers: keyed(key),
  });

const PHONE_TEXT = "Appelez-moi au 70 12 34 56, message-sentinelle-W4Q";

describe("Studio's reported messages (S04; spec §19; FQ71; slice 8's part 3)", () => {
  it("lists them for support and admin, open first, then decided, each the oldest first: the snapshot and the sides, never an account; finance and an app account FORBIDDEN", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const [boss, support, finance] = [
      await operator(kit, "admin"),
      await operator(kit, "support"),
      await operator(kit, "finance"),
    ];
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const question = made(await say(awa, threadId, ASK));
    kit.clock.advance(1_000);
    const reply = made(await say(sam, threadId, PHONE_TEXT, at.branchId));
    const byBuyer = made(
      await report(awa, threadId, idOf(reply), { reason: "contact_details", note: "Son numéro, note-sentinelle-N3D" }),
    );
    kit.clock.advance(1_000);
    const byBranch = made(await report(sam, threadId, idOf(question), { reason: "abusive", branch_id: at.branchId }));
    for (const who of [boss, support]) {
      const listed = (await allMessageReports(who)).filter((item) => item["thread_id"] === threadId);
      expect(listed.map(idOf)).toEqual([idOf(byBuyer), idOf(byBranch)]);
      expect(listed[0]).toEqual({
        id: idOf(byBuyer),
        state: "open",
        message_id: idOf(reply),
        thread_id: threadId,
        branch: {
          id: at.branchId,
          merchant_id: at.merchantId,
          name: expect.any(String) as unknown,
          zone: expect.any(Object) as unknown,
        },
        author: "branch",
        body: PHONE_TEXT,
        sent_at: reply["sent_at"],
        reported_by: "buyer",
        reason: "contact_details",
        note: "Son numéro, note-sentinelle-N3D",
        received_at: byBuyer["received_at"],
      });
      expect(listed[1]).toMatchObject({ author: "buyer", body: ASK, reported_by: "branch", reason: "abusive" });
      expect(listed[1]).not.toHaveProperty("note");
      expect(JSON.stringify(listed)).not.toMatch(new RegExp(`${awa.id}|${sam.id}|${awa.phone.slice(-8)}`, "u"));
      // One by its id, as the queue lists it (getStudioMessageReport; part 4, for S04's page of its own).
      for (const item of listed) {
        const one = await call(kit, "GET", `/v1/studio/message-reports/${idOf(item)}`, who.access);
        expect([one.statusCode, one.json<Json>()]).toEqual([200, item]);
      }
    }
    expect((await call(kit, "GET", `/v1/studio/message-reports/${nowhere("rpt")}`, boss.access)).statusCode).toBe(404);
    expect((await allMessageReports(boss, "&state=open")).some((item) => idOf(item) === idOf(byBuyer))).toBe(true);
    expect((await allMessageReports(boss, "&state=decided")).some((item) => idOf(item) === idOf(byBuyer))).toBe(false);
    const page = read(await call(kit, "GET", "/v1/studio/message-reports?limit=1", boss.access));
    expect(page["items"]).toHaveLength(1);
    expect(typeof page["next_cursor"]).toBe("string");
    const badCursor = await call(kit, "GET", `/v1/studio/message-reports?cursor=${nowhere("rpt")}`, boss.access);
    expect([badCursor.statusCode, badCursor.json<Json>()]).toMatchObject([422, { param: "cursor" }]);
    for (const who of [finance, awa]) {
      for (const url of ["/v1/studio/message-reports", `/v1/studio/message-reports/${idOf(byBuyer)}`]) {
        const refused = await call(kit, "GET", url, who.access);
        expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([403, "FORBIDDEN"]);
      }
    }
    expect((await call(kit, "GET", "/v1/studio/message-reports", undefined)).statusCode).toBe(401);
  });

  it("hides a message for an admin: every open report of it decided with it, empty for both sides and its send's retry, its receipt's text gone; reported again STATE_CONFLICT", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const [boss, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const question = made(await say(awa, threadId, ASK));
    const sendKey = randomUUID();
    kit.clock.advance(1_000);
    const reply = made(await say(sam, threadId, PHONE_TEXT, at.branchId, sendKey));
    const first = made(await report(awa, threadId, idOf(reply), { reason: "contact_details" }));
    kit.clock.advance(1_000);
    const second = made(await report(awa, threadId, idOf(reply), { reason: "spam" }));
    const other = made(await report(sam, threadId, idOf(question), { reason: "spam", branch_id: at.branchId }));
    const overview = async () =>
      ((read(await call(kit, "GET", "/v1/studio/overview", boss.access))["queues"] as Json[]).find(
        (queue) => queue["queue"] === "message_reports",
      ) ?? {})["open"];
    const before = await overview();
    const decision = { outcome: "hidden", reason: "Coordonnées dans un message" };
    // Support reads, never decides; a key is needed; a guessed report as missing, first.
    expect((await decideMessage(support, idOf(first), decision)).json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    expect((await decideMessage(boss, idOf(first), decision, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect((await decideMessage(boss, nowhere("rpt"), decision, null)).statusCode).toBe(404);
    expect((await decideMessage(boss, nowhere("rpt"), decision)).statusCode).toBe(404);
    const key = randomUUID();
    const decided = await decideMessage(boss, idOf(first), decision, key);
    const value = made(decided);
    expect(decided.headers["cache-control"]).toContain("no-store");
    expect(value).toMatchObject({
      id: idOf(first),
      state: "decided",
      body: PHONE_TEXT,
      decision: { outcome: "hidden", reason: decision.reason, by: { user_id: boss.id } },
    });
    expect((value["decision"] as Json)["decided_at"]).toBe(instant());
    // The same key answers the decision; another body under it IDEMPOTENCY_MISMATCH; the other report of the
    // message was decided with it; the question's stays open.
    expect(made(await decideMessage(boss, idOf(first), decision, key))).toEqual(value);
    expect((await decideMessage(boss, idOf(first), { ...decision, outcome: "kept" }, key)).json<Json>()).toMatchObject({
      code: "IDEMPOTENCY_MISMATCH",
    });
    expect((await decideMessage(boss, idOf(second), decision)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    const listed = (await allMessageReports(boss)).filter((item) => item["thread_id"] === threadId);
    expect(listed.map((item) => [idOf(item), item["state"]])).toEqual([
      [idOf(other), "open"],
      [idOf(first), "decided"],
      [idOf(second), "decided"],
    ]);
    expect(listed[2]?.["decision"]).toEqual(value["decision"]);
    // Read again by its id after the decision: decided, with it (getStudioMessageReport).
    const again = await call(kit, "GET", `/v1/studio/message-reports/${idOf(second)}`, support.access);
    expect([again.statusCode, again.json<Json>()]).toEqual([200, listed[2]]);
    expect(await overview()).toBe((before as number) - 2);
    // Both sides read it hidden, empty; the send's retry too; the receipt keeps no text; the row keeps it.
    for (const who of [awa, sam]) {
      const page = await messages(who, threadId);
      expect(items(page)).toEqual([{ ...reply, body: "", hidden: true }, question]);
      expect(page.body).not.toContain("70 12 34 56");
    }
    expect(made(await say(sam, threadId, PHONE_TEXT, at.branchId, sendKey))).toEqual({
      ...reply,
      body: "",
      hidden: true,
    });
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE caller_id = ${sam.id} AND operation_id = 'sendThreadMessage' AND idempotency_key = ${sendKey}::uuid`;
    expect(receipt?.answer).not.toContain("70 12 34 56");
    expect(JSON.parse(receipt?.answer ?? "{}")).toMatchObject({ id: idOf(reply), body: "", hidden: true });
    const [row] = await kit.sql<{ body: string }[]>`SELECT body FROM app.thread_message WHERE id = ${idOf(reply)}`;
    expect(row?.body).toBe(PHONE_TEXT);
    // Nothing left to report.
    expect((await report(awa, threadId, idOf(reply), { reason: "spam" })).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    // Its event, ids only; the audit row on the report named, with the reason.
    expect((await eventsOf(threadId)).filter((event) => event.event_type === "thread.message_hidden")).toEqual([
      { event_type: "thread.message_hidden", payload: { thread_id: threadId, message_id: idOf(reply) } },
    ]);
    expect(
      await kit.sql`
        SELECT actor_id, action, target_type, target_id, reason FROM app.audit_event
        WHERE target_id IN (${idOf(first)}, ${idOf(second)}) ORDER BY target_id COLLATE "C"`,
    ).toEqual(
      [idOf(first), idOf(second)].sort().map((target) => ({
        actor_id: boss.id,
        action: "message_report.hide",
        target_type: "thread_message_report",
        target_id: target,
        reason: decision.reason,
      })),
    );
  });

  it("keeps a message for an admin: its reports decided kept, the message shown; a later report opens again", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const boss = await operator(kit, "admin");
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const reply = made(await say(sam, threadId, ANSWER, at.branchId));
    const first = made(await report(awa, threadId, idOf(reply), { reason: "abusive" }));
    const kept = made(await decideMessage(boss, idOf(first), { outcome: "kept", reason: "Rien d'injurieux" }));
    expect(kept).toMatchObject({ state: "decided", decision: { outcome: "kept" } });
    expect(items(await messages(awa, threadId))).toEqual([reply]);
    expect((await eventsOf(threadId)).some((event) => event.event_type === "thread.message_hidden")).toBe(false);
    kit.clock.advance(MINUTE_MS);
    const reported = made(await report(awa, threadId, idOf(reply), { reason: "abusive" }));
    const listed = (await allMessageReports(boss)).filter((item) => item["thread_id"] === threadId);
    expect(listed.map((item) => [idOf(item), item["state"]])).toEqual([
      [idOf(reported), "open"],
      [idOf(first), "decided"],
    ]);
  });

  it("a report waiting on the message's hiding answers STATE_CONFLICT; a hiding waiting on a report decides it too (T24)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const boss = await operator(kit, "admin");
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const one = made(await say(sam, threadId, ANSWER, at.branchId));
    const two = made(await say(sam, threadId, PHONE_TEXT, at.branchId));
    // A report waits on a hiding that holds the message, then finds it hidden.
    const [late] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.thread_message WHERE id = ${idOf(one)} FOR NO KEY UPDATE`,
      () => [report(awa, threadId, idOf(one), { reason: "spam" })],
      async (tx) => {
        await tx`UPDATE app.thread_message SET hidden_at = ${instant()}::timestamptz WHERE id = ${idOf(one)}`;
      },
    );
    expect(late?.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    // A decision waits on a report that holds the message, then decides it with the one named.
    const named = made(await report(awa, threadId, idOf(two), { reason: "contact_details" }));
    const waiting = randomUUID().replaceAll("-", "");
    const [decided] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.thread_message WHERE id = ${idOf(two)} FOR SHARE`,
      () => [decideMessage(boss, idOf(named), { outcome: "hidden", reason: "Coordonnées" })],
      async (tx) => {
        await tx`
          INSERT INTO app.thread_message_report (id, message_id, thread_id, reported_by, user_id, reason, body, created_at)
          VALUES (${`rpt_${waiting}`}, ${idOf(two)}, ${threadId}, 'buyer', ${awa.id}, 'spam', ${PHONE_TEXT},
                  ${instant()}::timestamptz)`;
      },
    );
    expect(decided?.statusCode).toBe(201);
    expect(
      await kit.sql`SELECT outcome FROM app.thread_message_report WHERE message_id = ${idOf(two)} ORDER BY id`,
    ).toEqual([{ outcome: "hidden" }, { outcome: "hidden" }]);
  });

  it("a hiding, then a report, in turn on one message: the report waits, then STATE_CONFLICT; two decisions on its two reports: the second waits, then STATE_CONFLICT, both reports the first's (T24)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const boss = await operator(kit, "admin");
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const one = made(await say(sam, threadId, ANSWER, at.branchId));
    const two = made(await say(sam, threadId, PHONE_TEXT, at.branchId));
    const named = made(await report(awa, threadId, idOf(one), { reason: "spam" }));
    const holding = (messageId: string) => (tx: TransactionSql) =>
      tx`SELECT 1 FROM app.thread_message WHERE id = ${messageId} FOR NO KEY UPDATE`;
    const [hiding, late] = await inTurn(
      holding(idOf(one)),
      () => decideMessage(boss, idOf(named), { outcome: "hidden", reason: "Hors sujet" }),
      () => report(awa, threadId, idOf(one), { reason: "abusive" }),
    );
    expect([hiding.statusCode, late.statusCode, codeOf(late)]).toEqual([201, 409, "STATE_CONFLICT"]);
    expect(await kit.sql`SELECT 1 FROM app.thread_message_report WHERE message_id = ${idOf(one)}`).toHaveLength(1);
    // Two reports of one message, decided at once, each its own way: the first decides both.
    const byBuyer = made(await report(awa, threadId, idOf(two), { reason: "contact_details" }));
    const again = made(await report(awa, threadId, idOf(two), { reason: "spam" }));
    const [kept, refused] = await inTurn(
      holding(idOf(two)),
      () => decideMessage(boss, idOf(byBuyer), { outcome: "kept", reason: "Numéro de la boutique" }),
      () => decideMessage(boss, idOf(again), { outcome: "hidden", reason: "Coordonnées" }),
    );
    expect([kept.statusCode, refused.statusCode, codeOf(refused)]).toEqual([201, 409, "STATE_CONFLICT"]);
    expect(
      await kit.sql`
        SELECT outcome, decision_reason FROM app.thread_message_report WHERE message_id = ${idOf(two)} ORDER BY id`,
    ).toEqual([
      { outcome: "kept", decision_reason: "Numéro de la boutique" },
      { outcome: "kept", decision_reason: "Numéro de la boutique" },
    ]);
    expect(await kit.sql`SELECT hidden_at FROM app.thread_message WHERE id = ${idOf(two)}`).toEqual([
      { hidden_at: null },
    ]);
  });

  it("receives a report that waited on the message's lock at the server's time after it (T1)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const threadId = idOf(made(await openLead(sam, idOf(intent), at.branchId)));
    const reply = made(await say(sam, threadId, ANSWER, at.branchId));
    const [waited] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.thread_message WHERE id = ${idOf(reply)} FOR NO KEY UPDATE`,
      () => [report(awa, threadId, idOf(reply), { reason: "spam" })],
      () => {
        kit.clock.advance(60_000);
        return Promise.resolve();
      },
    );
    expect(waited?.statusCode, waited?.body).toBe(201);
    expect(waited?.json<Json>()["received_at"]).toBe(instant());
  });
});

describe("thread_id on the lead and the offers (spec §5)", () => {
  it("names the request's thread with the branch on its lead and offers, and on the buyer's offers, once open", async () => {
    const { at, awa, intent } = await scene();
    const id = idOf(intent);
    const offer = await offered(at, intent);
    const before = [
      await lead(at.owner, at.branchId, id),
      await call(kit, "GET", `/v1/branches/${at.branchId}/offers/${idOf(offer)}`, at.owner.access),
      await call(kit, "GET", `/v1/offers/${idOf(offer)}`, awa.access),
    ];
    for (const answer of before) expect(read(answer)).not.toHaveProperty("thread_id");
    const thread = made(await openOffer(awa, idOf(offer)));
    const named = { thread_id: idOf(thread) };
    expect(read(await lead(at.owner, at.branchId, id))).toMatchObject(named);
    expect(
      read(await call(kit, "GET", `/v1/branches/${at.branchId}/offers/${idOf(offer)}`, at.owner.access)),
    ).toMatchObject(named);
    const mine = read(await call(kit, "GET", `/v1/offers/${idOf(offer)}`, awa.access));
    expect(mine).toMatchObject(named);
    const keys = Object.keys(mine);
    expect(keys.indexOf("thread_id")).toBe(keys.indexOf("server_time") - 1);
    expect(items(await call(kit, "GET", `/v1/intents/${id}/matches`, awa.access))[0]).toMatchObject(named);
    // Ended for the shop: its lead still names it.
    expect((await close(awa, id, 1)).statusCode).toBe(201);
    expect(read(await lead(at.owner, at.branchId, id))).toMatchObject({ state: "ended", ...named });
  });
});

describe("the races the request's lock settles (T1, T24, T54)", () => {
  it("a send waiting on the buyer's close answers STATE_CONFLICT; a close waiting on a send commits after it", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const id = idOf(intent);
    const threadId = idOf(made(await openLead(sam, id, at.branchId)));
    // The close holds the request (as closeIntent's lock does) and closes it meanwhile.
    const [late] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => [say(awa, threadId, ASK)],
      async (tx) => {
        await tx`UPDATE app.intent SET state = 'closed', version = version + 1 WHERE id = ${id}`;
      },
    );
    expect(late?.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await kit.sql`SELECT id FROM app.thread_message WHERE thread_id = ${threadId}`).toEqual([]);
    // A send holds the request while it waits on its thread's key; the close waits for it, then closes.
    const next = await scene();
    const nextId = idOf(next.intent);
    const nextThread = idOf(made(await openLead(next.seller, nextId, next.at.branchId)));
    const pending: { close?: Promise<LightMyRequestResponse> } = {};
    const [sent] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.thread WHERE id = ${nextThread} FOR UPDATE`,
      () => [say(next.awa, nextThread, ASK)],
      async (_tx, me) => {
        const [sender] = await kit.sql<{ pid: number }[]>`
          SELECT pid FROM pg_catalog.pg_stat_activity WHERE ${me}::int = ANY (pg_catalog.pg_blocking_pids(pid))`;
        pending.close = close(next.awa, nextId, 1);
        await untilWaitingOn([sender?.pid ?? 0]);
      },
    );
    const message = made(sent ?? (await Promise.reject(new Error("threads: the send didn't start"))));
    const closed = await (pending.close ?? Promise.reject(new Error("threads: the close didn't start")));
    expect(closed.statusCode).toBe(201);
    expect(items(await messages(next.awa, nextThread))).toEqual([message]);
    expect(await stateOf(next.awa, nextThread)).toBe("read_only");
  });

  it("two opens at once, from the lead and from the offer, make one thread and one event (T54)", async () => {
    const { at, seller: sam, awa, intent } = await scene();
    const id = idOf(intent);
    const offer = await offered(at, intent);
    const answers = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => [openLead(sam, id, at.branchId), openOffer(awa, idOf(offer))],
      async () => {},
      2,
    );
    const [one, two] = answers.map(made);
    expect(idOf(one ?? {})).toBe(idOf(two ?? {}));
    const opened = await kit.sql<{ event_type: string }[]>`
      SELECT event_type FROM app.outbox_event WHERE aggregate_id = ${idOf(one ?? {})}`;
    expect(opened).toEqual([{ event_type: "thread.opened" }]);
  });
});
