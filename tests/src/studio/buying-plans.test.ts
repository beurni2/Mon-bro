// Studio's Plans d'achat (listStudioBuyingPlans, listStudioBuyingPlanReports and getStudioBuyingPlan; S05), the Plans
// d'achat an offer answers in S06, and how many of them each of Studio's previews says it touches (S01, S02, S14); spec §19;
// T1, T6, T7, T9, T12, T13, T64, T73; FQ183, FQ186; docs/plans/stage-7-api.md sections 3, 5, 6 and 10), over HTTP against
// Postgres as `monbro_app`. What's decided there is ../requests/buying-plan-reports.test.ts's.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "../pro/joining.ts";
import { answered, Planning, SIMULATED, type Ready } from "../pro/planning.ts";
import { but, Buying, DAY_MS, planOf, PRICE, refused } from "../requests/buying.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const buying = new Buying(counter);
let admin: { access: string; id: string };
let ben: Person;
/** Zones no other test's plan is in. */
let zones: string[];

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  await buying.setUp(true);
});
beforeEach(async () => {
  zones = [(await counter.area()).id, (await counter.area()).id];
  admin = await operator(kit);
  ben = await buying.person();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const NOT_THERE = [404, "NOT_FOUND"];
const REFERENCE = expect.stringMatching(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u) as string;
const studio = (path: string, who: { access: string } = admin): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/studio/${path}`, who.access);
const read = async (path: string, who?: { access: string }): Promise<Json> => answered(await studio(path, who));
const items = (page: Json) => page["items"] as Json[];
/** A plan of somebody's own in the two zones, `change` what's sent: its id. */
const plan = async (change: Json = {}, who = ben): Promise<string> =>
  idOf(planOf(await buying.started(who, { zone_ids: zones, ...change })));
const report = async (who: Person, id: string, reason = "spam"): Promise<string> =>
  idOf(
    made(
      await call(kit, "POST", `/v1/buying-plans/${id}/reports`, who.access, {
        payload: { reason },
        headers: keyed(randomUUID()),
      }),
    ),
  );
async function decided(id: string, outcome: "kept" | "removed", reports: string[]): Promise<Json> {
  const { version } = await read(`buying-plans/${id}`);
  return made(
    await call(kit, "POST", `/v1/studio/buying-plans/${id}/decisions`, admin.access, {
      payload: { outcome, report_ids: reports, reason: "Lu avec l’équipe" },
      headers: { ...keyed(randomUUID()), "if-match": `"${String(version)}"` },
    }),
  );
}
/** Every line of a list, page by page of `limit`, after the cursor `from` if it's given. */
async function every(path: string, limit: number, from = ""): Promise<Json[]> {
  const all: Json[] = [];
  for (let cursor = from; ;) {
    const page = await read(`${path}${path.includes("?") ? "&" : "?"}limit=${String(limit)}${cursor}`);
    all.push(...items(page));
    if (page["next_cursor"] === undefined) return all;
    cursor = `&cursor=${page["next_cursor"] as string}`;
  }
}
/** A shop that lacks nothing, selling the screen in the first zone; and its offer, which answers the plan. */
async function answers(id: string, change?: Json): Promise<{ at: Ready; offer: string }> {
  const before = planning.zone;
  planning.zone = zones[0] ?? "";
  const at = await planning.ready(200, buying.screen).finally(() => {
    planning.zone = before;
  });
  const offer = await joining.plan(at, change);
  await proposed(at, id, offer);
  return { at, offer };
}
const proposed = async (at: Ready, id: string, offer: string) =>
  made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/buying-plans/${id}/proposals`, at.owner.access, {
      payload: { campaign_id: offer },
      headers: keyed(randomUUID()),
    }),
  );

describe("a plan's page (getStudioBuyingPlan)", () => {
  it("says what anyone reads, all its zones, who started it by their reference, and nobody who joined", async () => {
    const id = await plan();
    const awa = await buying.person("Awa");
    await buying.joined(id, awa, [zones[1] ?? ""]);
    const one = await report(awa, id);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zones[1] ?? ""}`;
    const everyone = await buying.page(id);
    const page = await read(`buying-plans/${id}`);
    expect(everyone["zones"]).toHaveLength(1);
    expect(page).toEqual({
      ...but(everyone, "zones", "server_time"),
      zones: zones.map((zone) => ({ id: zone, name: expect.any(String) as string })),
      started_at: expect.any(String) as string,
      creator: REFERENCE,
      open_reports: 1,
      offers: [],
      reports: [{ id: one, state: "open", reason: "spam", received_at: expect.any(String) as string }],
      decisions: [],
      version: 2,
      server_time: buying.now(),
    });
    expect(Date.parse(page["ends_at"] as string) - Date.parse(page["started_at"] as string)).toBe(30 * DAY_MS);
    // Two are in it; one of them, who reported it, is nowhere, and neither is its creator's account.
    for (const word of [awa.id, awa.phone, "Awa", ben.id, ben.phone]) expect(JSON.stringify(page)).not.toContain(word);
  });

  it("names the offers that answer it, the last first, those that ended too, as S06 does", async () => {
    const id = await plan();
    const first = await answers(id);
    kit.clock.advance(60_000);
    const second = await answers(id);
    made(
      await call(
        kit,
        "POST",
        `/v1/branches/${first.at.branchId}/campaigns/${first.offer}/cancellation`,
        first.at.owner.access,
        {
          headers: keyed(randomUUID()),
        },
      ),
    );
    admin = await operator(kit);
    const page = await read(`buying-plans/${id}`);
    const offers = page["offers"] as Json[];
    expect(offers.map((line) => [idOf(line), line["state"]])).toEqual([
      [second.offer, "open"],
      [first.offer, "cancelled"],
    ]);
    // One is open: that's how many anyone reads.
    expect(page["proposals"]).toBe(1);
    const running = items(await read(`campaigns?merchant_id=${second.at.merchantId}`));
    expect(offers[0]).toEqual(running[0]);

    // And S06 says which plans it answers, the last answered first, one removed too.
    const other = await plan({ product: buying.named(buying.screen) }, await buying.person());
    expect((await read(`campaigns/${second.offer}`))["answers"]).toEqual([
      { buying_plan_id: id, title: (page["product"] as Json)["title"] },
    ]);
    kit.clock.advance(60_000);
    await proposed(second.at, other, second.offer);
    await buying.removed(id);
    expect(
      ((await read(`campaigns/${second.offer}`))["answers"] as Json[]).map((one) => one["buying_plan_id"]),
    ).toEqual([other, id]);
    const own = await joining.plan(await planning.ready(200), {});
    expect((await read(`campaigns/${own}`))["answers"]).toEqual([]);
  });

  it("is there once it ended or was removed, and isn't for a guessed id", async () => {
    const id = await plan();
    made(await buying.close(id, ben));
    expect(await read(`buying-plans/${id}`)).toMatchObject({ state: "closed", ended_at: buying.now() });
    await buying.removed(id);
    expect(await read(`buying-plans/${id}`)).toMatchObject({ state: "removed", takes_members: false });
    expect(refused(await studio("buying-plans/pa_unknown"))).toEqual(NOT_THERE);
  });
});

describe("the plans (listStudioBuyingPlans)", () => {
  /** The ids of `mine` in the order the list has them, among everyone else's. */
  const among = async (mine: readonly string[], view: string): Promise<string[]> =>
    (await every(`buying-plans?view=${view}`, 2)).map(idOf).filter((id) => mine.includes(id));

  it("are those open, the newest first, then those that ended, the last to end first", async () => {
    const mine: string[] = [];
    for (const name of ["Ben", "Awa", "Koffi", "Mariam"]) {
      mine.push(await plan({ creator_name: name }, await buying.person(name)));
      kit.clock.advance(1_000);
    }
    expect(await among(mine, "open")).toEqual([...mine].reverse());
    const [first = "", second = "", third = "", last = ""] = mine;
    await buying.removed(third);
    kit.clock.advance(1_000);
    await buying.removed(first);
    expect(await among(mine, "open")).toEqual([last, second]);
    expect(await among(mine, "ended")).toEqual([first, third]);
    // Without a view, the open ones; and each line says what anyone reads, and how many reports wait.
    await report(ben, second);
    const line = items(await read("buying-plans?limit=100")).find((one) => idOf(one) === second);
    const shown = but(await buying.page(second), "images", "server_time");
    expect(line).toEqual({ ...shown, started_at: expect.any(String) as string, open_reports: 1 });
  });

  it("has one that lasted to its last moment among the ended, which nobody wrote", async () => {
    const id = await plan();
    const ends = (await buying.page(id))["ends_at"] as string;
    kit.clock.set(new Date(Date.parse(ends) - 120_000).toISOString());
    admin = await operator(kit);
    expect(await among([id], "ended")).toEqual([]);
    expect(await among([id], "open")).toEqual([id]);
    kit.clock.set(ends);
    expect(await among([id], "open")).toEqual([]);
    expect(items(await read("buying-plans?view=ended"))[0]).toMatchObject({ id, state: "closed", ended_at: ends });
  });

  it("misses none that stays when one ends between two pages", async () => {
    const mine: string[] = [];
    for (const name of ["Ben", "Awa", "Koffi"]) {
      mine.push(await plan({ creator_name: name }, await buying.person(name)));
      kit.clock.advance(1_000);
    }
    const [first = "", second = "", third = ""] = mine;
    // They're the newest there are: one on the first page, which ends then, as the next does.
    const page = await read("buying-plans?limit=1");
    expect(items(page).map(idOf)).toEqual([third]);
    await buying.removed(third);
    await buying.removed(second);
    const rest = await every("buying-plans", 2, `&cursor=${page["next_cursor"] as string}`);
    expect(rest.map(idOf).slice(0, 1)).toEqual([first]);
    expect(
      items(await read("buying-plans?view=ended&limit=2"))
        .map(idOf)
        .sort(),
    ).toEqual([second, third].sort());
  });

  it("refuses a cursor it never gave, once it knows who asks", async () => {
    for (const path of ["buying-plans", "buying-plan-reports"]) {
      for (const cursor of ["pa_unknown", "maybe.12.pa_x", "open.x.pa_x"])
        expect(refused(await studio(`${path}?cursor=${cursor}`))).toEqual([
          422,
          "INVALID_REQUEST",
          { param: "cursor" },
        ]);
      expect(refused(await studio(`${path}?cursor=pa_unknown`, ben))).toEqual([403, "FORBIDDEN"]);
    }
  });
});

describe("those somebody reported (listStudioBuyingPlanReports)", () => {
  const among = async (mine: readonly string[], query = ""): Promise<Json[]> =>
    (await every(`buying-plan-reports${query}`, 2)).filter((one) => mine.includes(one["buying_plan_id"] as string));

  it("are one line each, those that wait first, the oldest first, with what was decided once nothing waits", async () => {
    const [awa, koffi] = [await buying.person("Awa"), await buying.person("Koffi")];
    const mine: string[] = [];
    for (const name of ["Ben", "Awa", "Koffi"])
      mine.push(await plan({ creator_name: name }, await buying.person(name)));
    const [first = "", second = "", third = ""] = mine;
    const quiet = await plan();
    const given: string[] = [];
    for (const [who, id, reason] of [
      [awa, second, "spam"],
      [koffi, first, "abusive"],
      [koffi, second, "contact_details"],
      [awa, third, "other"],
    ] as const) {
      kit.clock.advance(1_000);
      given.push(await report(who, id, reason));
    }
    const lines = await among([...mine, quiet]);
    expect(lines.map((one) => one["buying_plan_id"])).toEqual([second, first, third]);
    const product = (await buying.page(second))["product"] as Json;
    expect(lines[0]).toEqual({
      buying_plan_id: second,
      title: product["title"],
      condition: "new",
      creator_name: "Awa",
      creator: REFERENCE,
      plan_state: "open",
      reasons: ["contact_details", "spam"],
      reports: 2,
      state: "open",
      first_reported_at: buying.now(-3_000),
    });

    // One of its two is settled: it waits since the other came. The first plan is removed, with its one.
    await decided(second, "kept", [given[0] ?? ""]);
    await decided(first, "removed", [given[1] ?? ""]);
    const after = await among(mine);
    expect(after.map((one) => [one["buying_plan_id"], one["state"], one["outcome"], one["plan_state"]])).toEqual([
      [second, "open", undefined, "open"],
      [third, "open", undefined, "open"],
      [first, "decided", "removed", "removed"],
    ]);
    expect(after[0]).toMatchObject({ reports: 2, first_reported_at: buying.now(-1_000) });
    expect(after[2]).not.toHaveProperty("creator_name");
    const named = async (query: string) => (await among(mine, query)).map((one) => one["buying_plan_id"]);
    expect(await named("?state=open")).toEqual([second, third]);
    expect(await named("?state=decided")).toEqual([first]);
    await decided(second, "kept", [given[2] ?? ""]);
    expect((await among(mine, "?state=decided")).map((one) => [one["buying_plan_id"], one["outcome"]])).toEqual([
      // By when each was first reported.
      [second, "kept"],
      [first, "removed"],
    ]);
  });

  it("misses none that waits when the one a page ended with is decided before the next", async () => {
    const mine: string[] = [];
    const given: string[] = [];
    for (const name of ["Ben", "Awa", "Koffi"]) {
      mine.push(await plan({ creator_name: name }, await buying.person(name)));
      kit.clock.advance(1_000);
      given.push(await report(await buying.person(), mine.at(-1) ?? ""));
    }
    const [first = "", second = "", third = ""] = mine;
    for (const query of ["", "?state=open"]) {
      // Page by page until the one that's decided next is the last one read.
      const seen: string[] = [];
      let cursor = "";
      while (seen.at(-1) !== (query === "" ? first : second)) {
        const page = await read(`buying-plan-reports${query === "" ? "?" : `${query}&`}limit=1${cursor}`);
        seen.push(...items(page).map((one) => one["buying_plan_id"] as string));
        cursor = `&cursor=${page["next_cursor"] as string}`;
      }
      await decided(seen.at(-1) ?? "", "kept", [given[query === "" ? 0 : 1] ?? ""]);
      const rest = await every(`buying-plan-reports${query}`, 2, cursor);
      const waits = rest.filter((one) => one["state"] === "open").map((one) => one["buying_plan_id"]);
      expect(waits.filter((one) => mine.includes(one as string))).toEqual(query === "" ? [second, third] : [third]);
    }
  });
});

describe("who reads them (T6)", () => {
  it("is support and administration, and the overview counts the reported plans for whoever does", async () => {
    const id = await plan();
    const [awa, koffi] = [await buying.person("Awa"), await buying.person("Koffi")];
    const before = (await read("overview"))["buying_plan_reports"] as number;
    const given = [await report(awa, id), await report(koffi, id)];
    const [support, finance] = [await operator(kit, "support"), await operator(kit, "finance")];
    for (const path of ["buying-plans", "buying-plan-reports", `buying-plans/${id}`]) {
      expect((await studio(path, support)).statusCode, path).toBe(200);
      for (const who of [finance, ben]) expect(refused(await studio(path, who)), path).toEqual([403, "FORBIDDEN"]);
    }
    // Two reports of one plan are one to decide.
    for (const who of [admin, support]) expect((await read("overview", who))["buying_plan_reports"]).toBe(before + 1);
    expect(await read("overview", finance)).not.toHaveProperty("buying_plan_reports");
    await decided(id, "kept", given);
    expect((await read("overview"))["buying_plan_reports"]).toBe(before);
  });
});

describe("how many of them a change touches, for Studio to see before it's made", () => {
  const preview = async (path: string, payload: Json): Promise<Json> =>
    answered(await call(kit, "POST", `/v1/studio/${path}`, admin.access, { payload }));
  const plans = (shown: Json, within: string) => (shown[within] as Json)["open_buying_plans"];

  it("is those open with a zone that closes, or of a switch of Plans d'achat alone", async () => {
    const [zone = "", other = ""] = zones;
    const closing = (target: string, action = "archive_zone") =>
      preview("geography-previews", { action, target_id: target });
    const before = plans(await closing(counter.cityId(), "deactivate_locality"), "impact") as number;
    const first = await plan();
    await plan({ zone_ids: [other], creator_name: "Awa" }, await buying.person("Awa"));
    made(await buying.close(await plan({ creator_name: "Koffi" }, (ben = await buying.person("Koffi"))), ben));
    expect(plans(await closing(zone), "impact")).toBe(1);
    expect(plans(await closing(other), "impact")).toBe(2);
    // The first has two zones in the city: it's one plan.
    const city = plans(await closing(counter.cityId(), "deactivate_locality"), "impact") as number;
    expect(city).toBe(before + 2);
    const switching = (key: string, scope: string, scopeId: string) =>
      preview("feature-switch-previews", { key, scope, scope_id: scopeId, enabled: false });
    expect(plans(await switching("buying_plans", "locality", counter.cityId()), "impact")).toBe(city);
    expect(plans(await switching("buying_plans", "zone", zone), "impact")).toBe(1);
    expect(plans(await switching("requests", "zone", other), "impact")).toBe(0);

    // One that ran out its thirty days, which nobody wrote, is over (T1).
    kit.clock.set((await buying.page(first))["ends_at"] as string);
    admin = await operator(kit);
    expect(plans(await closing(zone), "impact")).toBe(0);
  });

  it("is those for a product that's archived or merged, and one more makes the archive's preview old", async () => {
    const [product, target] = [await buying.product(), await buying.product()];
    const its = (entry: Json) => ({ product: buying.named(entry) });
    const first = await plan(its(product));
    const merging = () =>
      preview("variant-merge-previews", { source_variant_id: idOf(product), target_variant_id: idOf(target) });
    expect(plans(await merging(), "affected")).toBe(1);
    const shown = await preview("catalog-archive-previews", { entry_id: idOf(product) });
    expect(plans(shown, "affected")).toBe(1);
    await plan({ ...its(product), creator_name: "Awa" }, await buying.person("Awa"));
    expect(plans(await merging(), "affected")).toBe(2);
    // One for the product it was merged into counts those of both; one that ran out counts for none.
    const into = await buying.product();
    const merged = await preview("variant-merge-previews", {
      source_variant_id: idOf(target),
      target_variant_id: idOf(into),
    });
    await plan({ ...its(target), creator_name: "Koffi" }, await buying.person("Koffi"));
    made(
      await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
        payload: { preview_id: merged["preview_id"], reason: "Le même produit" },
        headers: keyed(randomUUID()),
      }),
    );
    expect(plans(await preview("catalog-archive-previews", { entry_id: idOf(into) }), "affected")).toBe(1);
    const archive = async (from: Json) =>
      call(kit, "POST", "/v1/studio/catalog-archives", admin.access, {
        payload: { preview_id: from["preview_id"], reason: "Retiré du catalogue" },
        headers: keyed(randomUUID()),
      });
    expect(refused(await archive(shown))).toEqual([409, "PREVIEW_STALE"]);
    made(await archive(await preview("catalog-archive-previews", { entry_id: idOf(product) })));
    expect(await buying.page(first)).toMatchObject({ state: "open", takes_members: false, desired_xof: PRICE });
  });
});
