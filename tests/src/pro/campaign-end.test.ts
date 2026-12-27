// How a Plan d'offre that nobody joined ends (cancelBranchCampaign, the worker's `campaign.close` and `campaign.units`;
// M14, M18; spec §12; F07; T1, T3, T7, T20, T22, T24, T36, T54, T55; docs/plans/stage-6-end.md): cancelled by its shop or
// decided at its close, once, whichever comes first; then its pieces go back, once. Who may cancel is
// ../privacy/matrix.ts's; what the database refuses by itself, ../db/campaigns.test.ts's. Races on real connections.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, workOnce } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, refusalOf, type Seller, type Who } from "../counter/counter.ts";
import { call, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { answered, Planning, said, SIMULATED, type Ready } from "./planning.ts";
import { verify } from "./shops.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const instant = (text: unknown) => Date.parse(String(text));
const cancel = (at: Seller, id: string, key: string | null = randomUUID(), who: NonNullable<Who> = at.owner) =>
  call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${id}/cancellation`, who.access, { headers: keyed(key) });
const cancelled = async (at: Seller, id: string): Promise<Json> => made(await cancel(at, id));

type Kind = "campaign.close" | "campaign.units";
/** The plan's jobs of `kind`, by when they're due. */
const jobs = (kind: Kind, id: string) =>
  kit.sql<{ state: string; run_at: Date }[]>`
    SELECT state, run_at FROM app.job WHERE kind = ${kind} AND subject_id = ${id} ORDER BY created_at`;
/** The worker takes the plan's queued job of `kind` before any other: what it did, as its log line says. */
async function works(kind: Kind, id: string): Promise<unknown> {
  const taken = await kit.sql`
    UPDATE app.job SET run_at = '2020-01-01T00:00:00Z' WHERE kind = ${kind} AND subject_id = ${id} AND state = 'queued'`;
  if (taken.count !== 1) throw new Error(`campaign-end: ${kind} isn't queued`);
  const lines: string[] = [];
  const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
  await workOnce(deps, { log: { write: (line) => void lines.push(line) } });
  const line = JSON.parse(lines[0] ?? "{}") as Json;
  if (line["kind"] !== kind) throw new Error(`campaign-end: the worker did something else, ${lines.join("")}`);
  return line["outcome"];
}
/** The clock moves to `ms`, the shop's owner signed in again five minutes before. */
async function until(at: Ready, ms: number): Promise<Ready> {
  const to = (then: number) => {
    kit.clock.advance(then - Number(kit.clock.peek().epochMicroseconds / 1000n));
  };
  to(ms - 5 * 60_000);
  const owner = await counter.again(at.owner);
  to(ms);
  return { ...at, owner };
}
const events = (id: string) =>
  kit.sql<
    Json[]
  >`SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY aggregate_version`;
/** What a plan's page says no more once it has ended (T36, T37). */
const GONE = ["provisional_xof", "next", "if_cancelled", "final_xof", "result"];
const current = (plan: Json) => (plan["tiers"] as Json[]).filter((tier) => tier["current"] === true).length;

describe("a plan its shop cancels (cancelBranchCampaign; M14; spec §12)", () => {
  it("ends for good, takes nobody, and gives its pieces back once", async () => {
    const at = await planning.ready();
    const plan = idOf(await planning.published(at));
    const key = randomUUID();
    const answer = await cancel(at, plan, key);
    const page = made(answer);
    expect(page).toMatchObject({ id: plan, state: "cancelled", stops: [], back_xof: 0 });
    expect(page).toMatchObject({ confirmed: 0, being_paid: 0, free: 0, places: 30, maximum_xof: 15_000 });
    expect(page["cancelled"]).toEqual({ at: page["server_time"], by: "shop" });
    expect(Object.keys(page).filter((field) => [...GONE, "decided_at"].includes(field))).toEqual([]);
    expect(current(page)).toBe(0);
    // The same press again answers the same; another finds it ended (T54, T36).
    expect([answer.statusCode, (await cancel(at, plan, key)).body]).toEqual([201, answer.body]);
    expect(said(await cancel(at, plan))).toEqual([409, "STATE_CONFLICT"]);
    expect(answered(await planning.page(at, plan))).toMatchObject({ state: "cancelled", cancelled: page["cancelled"] });
    expect(await events(plan)).toEqual([
      { event_type: "campaign.published", payload: { branch_id: at.branchId } },
      { event_type: "campaign.cancelled", payload: { branch_id: at.branchId } },
    ]);

    // Its pieces go back by a job of their own, due at once.
    expect(await planning.units(at)).toEqual([38, 8, 30]);
    expect(await works("campaign.units", plan)).toBe("returned");
    expect(await planning.units(at)).toEqual([38, 38, 0]);
    const [move] = await kit.sql`
      SELECT reason, pooled_delta, recorder_id, idempotency_key FROM app.stock_move
      WHERE campaign_id = ${plan} AND reason <> 'pool'`;
    expect(move).toEqual({ reason: "unpool", pooled_delta: -30, recorder_id: at.owner.id, idempotency_key: null });
    // The job of its close finds it ended, and moves nothing.
    expect(await works("campaign.close", plan)).toBe("ended");
    expect((await events(plan)).length).toBe(2);
  });

  it("can be cancelled before it opens, once it has closed, and by a shop that may publish no more (FQ143)", async () => {
    const at = await planning.ready(90);
    const [later, soon] = [
      idOf(await planning.published(at, { opens_at: "2026-12-03T08:00:00Z" })),
      idOf(await planning.published(at)),
    ];
    expect((await cancelled(at, later))["state"]).toBe("cancelled");
    await verify(kit, at.merchantId, "restricted", []);
    await counter.switched("offer_plans", "branch", at.branchId, false);
    const closes = instant(answered(await planning.page(at, soon))["closes_at"]);
    const after = await until(at, closes);
    expect(answered(await planning.page(after, soon))["state"]).toBe("verifying");
    expect((await cancelled(after, soon))["state"]).toBe("cancelled");
    expect(await works("campaign.close", soon)).toBe("ended");
  });

  it("is its owner's and its managers' to cancel, at their branch (T7, T20)", async () => {
    const [at, rival] = [await planning.ready(), await planning.ready()];
    const plan = idOf(await planning.published(at, laterPlan()));
    for (const who of [await counter.finance(at), await counter.cashier(at)])
      expect(said(await cancel(at, plan, randomUUID(), who))).toEqual([403, "FORBIDDEN"]);
    expect(said(await cancel(at, plan, null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    const missing = refusalOf(await cancel(rival, uid("pl")));
    expect(said(await cancel(rival, uid("pl")))).toEqual([404, "NOT_FOUND"]);
    expect(refusalOf(await cancel(rival, plan))).toBe(missing);
    // Nor does a press without its key, or with one its own shop has used, tell it apart.
    const used = randomUUID();
    made(await cancel(rival, idOf(await planning.published(rival, laterPlan())), used));
    for (const key of [null, used]) expect(refusalOf(await cancel(rival, plan, key))).toBe(missing);
    expect(said(await cancel(at, plan, randomUUID(), rival.owner))).toEqual([404, "NOT_FOUND"]);
    expect(answered(await planning.page(at, plan))["state"]).toBe("open");
  });

  it("first makes up the pieces its shop's stock lacks (spec §9), and those of an archived product go back too (FQ78)", async () => {
    const own = await planning.photographed();
    const at = await planning.ready(12, own);
    const tiers = [
      { from: 1, unit_xof: 15_000 },
      { from: 2, unit_xof: 13_000 },
    ];
    const plan = idOf(await planning.published(at, { ...laterPlan(), places: 10, minimum: 2, tiers }));
    // Five are found missing: the two free ones, then three of the plan's.
    await planning.move(at, own, { reason: "discrepancy", quantity: 5, note: "Cartons mouillés" });
    expect(await planning.units(at, own)).toEqual([7, 0, 10]);
    const lacking = () =>
      kit.sql`SELECT closed_at IS NULL AS open FROM app.stock_exception WHERE variant_id = ${idOf(own)}`;
    expect(await lacking()).toEqual([{ open: true }]);
    await cancelled(at, plan);
    await kit.sql`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${idOf(own)}`;
    expect(await works("campaign.units", plan)).toBe("returned");
    expect(await planning.units(at, own)).toEqual([7, 7, 0]);
    expect(await lacking()).toEqual([{ open: false }]);
  });
});

describe("a plan nobody joined, at its close (F07)", () => {
  it("is decided from that instant on, unsuccessful, and gives its pieces back once", async () => {
    const at = await planning.ready();
    const plan = idOf(await planning.published(at, laterPlan()));
    const closes = instant(answered(await planning.page(at, plan))["closes_at"]);
    const [due] = await jobs("campaign.close", plan);
    expect(due).toEqual({ state: "queued", run_at: new Date(closes) });
    // A worker that comes early waits for it, an hour at most.
    const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
    expect(await works("campaign.close", plan)).toBe("early");
    expect(await jobs("campaign.close", plan)).toEqual([{ state: "queued", run_at: new Date(now + 3_600_000) }]);
    const then = await until(at, closes - 1);
    expect(await works("campaign.close", plan)).toBe("early");
    expect(await jobs("campaign.close", plan)).toEqual([{ state: "queued", run_at: new Date(closes) }]);
    expect(answered(await planning.page(then, plan))["state"]).toBe("open");

    kit.clock.advance(1);
    expect(answered(await planning.page(then, plan))["state"]).toBe("verifying");
    expect(await works("campaign.close", plan)).toBe("unsuccessful");
    const page = answered(await planning.page(then, plan));
    expect(page).toMatchObject({ state: "unsuccessful", back_xof: 0, confirmed: 0, being_paid: 0, free: 0, stops: [] });
    expect(page["decided_at"]).toBe(page["server_time"]);
    expect(Object.keys(page).filter((field) => [...GONE, "cancelled"].includes(field))).toEqual([]);
    expect(current(page)).toBe(0);
    expect((await events(plan)).map((event) => event["event_type"])).toEqual([
      "campaign.published",
      "campaign.decided",
    ]);
    expect(said(await cancel(then, plan))).toEqual([409, "STATE_CONFLICT"]);

    expect(await works("campaign.units", plan)).toBe("returned");
    expect(await planning.units(at)).toEqual([38, 38, 0]);
    // The same job once more, as when another worker took it meanwhile.
    await kit.sql`UPDATE app.job SET state = 'queued' WHERE kind = 'campaign.units' AND subject_id = ${plan}`;
    expect(await works("campaign.units", plan)).toBe("returned");
    expect(await planning.units(at)).toEqual([38, 38, 0]);
  });

  it("ends once, by its close or by its shop, whichever comes first (T24, T36)", async () => {
    const at = await planning.ready(120);
    const plans: string[] = [];
    for (let n = 0; n < 4; n += 1) plans.push(idOf(await planning.published(at, laterPlan())));
    const [first = "", second = "", third = "", fourth = ""] = plans;
    const then = await until(at, instant(answered(await planning.page(at, first))["closes_at"]));
    /** Both wait for the plan's lock, `one` before `two`. */
    const race = <A, B>(plan: string, one: () => Promise<A>, two: () => Promise<B>) =>
      counter.inTurn(
        async (tx) => {
          await tx`SELECT 1 FROM app.campaign WHERE id = ${plan} FOR UPDATE`;
        },
        one,
        two,
      );
    const shop = (plan: string) => async () => said(await cancel(then, plan));
    expect(await race(first, () => works("campaign.close", first), shop(first))).toEqual([
      "unsuccessful",
      [409, "STATE_CONFLICT"],
    ]);
    expect(await race(second, shop(second), () => works("campaign.close", second))).toEqual([
      [201, undefined],
      "ended",
    ]);
    expect(await race(third, shop(third), shop(third))).toEqual([
      [201, undefined],
      [409, "STATE_CONFLICT"],
    ]);
    // Two workers at one close: the first was slow, and its job was given to another (T55). What it did stays, and
    // the other finds it done.
    const again = async () => {
      await kit.sql`
        UPDATE app.job SET state = 'queued', lease_until = NULL WHERE kind = 'campaign.close' AND subject_id = ${fourth}`;
      return works("campaign.close", fourth);
    };
    expect(await race(fourth, () => works("campaign.close", fourth), again)).toEqual(["superseded", "ended"]);
    const ends = await kit.sql`
      SELECT e.outcome, (SELECT count(*)::int FROM app.outbox_event o WHERE o.aggregate_id = e.campaign_id) AS events,
             (SELECT count(*)::int FROM app.job j WHERE j.kind = 'campaign.units' AND j.subject_id = e.campaign_id) AS jobs
      FROM app.campaign_end e WHERE e.campaign_id = ANY (${plans}) ORDER BY array_position(${plans}, e.campaign_id::text)`;
    expect(ends).toEqual(
      ["unsuccessful", "cancelled", "cancelled", "unsuccessful"].map((outcome) => ({ outcome, events: 2, jobs: 1 })),
    );
  });
});

/** A plan of the same product some days from now, `more` days later than the first, collected on days its shop opens. */
function laterPlan(more = 0): Json {
  const open = (ahead: number) => {
    const day = new Date(Date.parse(planning.now()) + ahead * 86_400_000);
    return new Date(day.getTime() + (day.getUTCDay() === 0 ? 86_400_000 : 0)).toISOString().slice(0, 10);
  };
  return { closes_at: `${open(4 + more)}T18:00:00Z`, pickup_from: open(6 + more), pickup_until: open(12 + more) };
}

describe("the shop's plans once some have ended (listBranchCampaigns; M14, M18)", () => {
  it("come after those that run, the last to end first, page by page, even when one ends between two pages", async () => {
    const at = await planning.ready(200);
    const plans: string[] = [];
    for (let n = 0; n < 5; n += 1) plans.push(idOf(await planning.published(at, laterPlan())));
    // All close together: their ids decide, byte by byte.
    const [a = "", b = "", c = "", d = "", e = ""] = [...plans].sort();
    // These two end at the same instant.
    for (const plan of [b, a]) await cancelled(at, plan);
    const list = async (query = "") => {
      const page = answered(await planning.list(at, query));
      return { ids: (page["items"] as Json[]).map(idOf), next: page["next_cursor"] as string | undefined };
    };
    expect((await list()).ids).toEqual([c, d, e, a, b]);
    expect((await list("?view=running")).ids).toEqual([c, d, e]);
    expect((await list("?view=ended")).ids).toEqual([a, b]);
    const first = await list("?limit=1");
    expect(first.ids).toEqual([c]);
    // The plan the page ended on ends before the next is asked for: none is missed.
    kit.clock.advance(1_000);
    await cancelled(at, c);
    const second = await list(`?limit=3&cursor=${first.next ?? ""}`);
    expect(second.ids).toEqual([d, e, c]);
    expect((await list(`?cursor=${second.next ?? ""}`)).ids).toEqual([a, b]);
    expect((await list(`?view=running&cursor=${second.next ?? ""}`)).ids).toEqual([]);
    const ended = await list("?view=ended&limit=2");
    expect(ended.ids).toEqual([c, a]);
    expect((await list(`?view=ended&cursor=${ended.next ?? ""}`)).ids).toEqual([b]);
    // A cursor of an end that hasn't come, of no plan, or of another shape.
    for (const wrong of [`e.${d}`, `r.${uid("pl")}`, d, "r."])
      expect(said(await planning.list(at, `?cursor=${wrong}`))).toEqual([422, "INVALID_REQUEST", "cursor"]);
    const [card] = answered(await planning.list(at, "?view=ended"))["items"] as Json[];
    expect(card).toMatchObject({ state: "cancelled", free: 0, stops: [] });
    expect(card?.["provisional_xof"]).toBeUndefined();
  });

  it("are in their ids' order when they ended together, whenever each was to close: none is missed", async () => {
    const at = await planning.ready(120);
    const plans: string[] = [];
    for (let n = 0; n < 3; n += 1) plans.push(idOf(await planning.published(at, laterPlan(n))));
    // The last id closed first and the first one last, or any order but the ids': every one is read.
    for (const plan of plans) await cancelled(at, plan);
    const read: string[] = [];
    let next: string | undefined = "";
    while (next !== undefined && read.length < 9) {
      const page: Json = answered(await planning.list(at, `?limit=1${next === "" ? "" : `&cursor=${next}`}`));
      read.push(...(page["items"] as Json[]).map(idOf));
      next = page["next_cursor"] as string | undefined;
    }
    expect(read).toEqual([...plans].sort());
  });
});
