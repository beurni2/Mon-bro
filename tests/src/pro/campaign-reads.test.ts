// The Plans d'offre as buyers and guests read them (listCampaigns, getCampaign, getMyCampaign, listMyParticipations, and
// a shop's plans in getPublicStorefront; B04, B15, B16, B31, W01, W03; spec §10, §30; T1, T3, T7, T9, T10, T16, T18, T28,
// T36, T37, T72; A14; FQ134, FQ143; docs/plans/stage-6-reads.md). Who reads each in each state is ../privacy/matrix.ts's.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, workOnce } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Counter, idOf, keyed, made } from "../counter/counter.ts";
import { call, operator, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { nextVersion } from "./campaign-rows.ts";
import { answered, FOUNDERS, Planning, said, SIMULATED, type Ready } from "./planning.ts";
import { patchBranch, verify } from "./shops.ts";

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

/** What anyone reads, signed in or not. */
const guest = (path: string, access?: string) => call(kit, "GET", path, access);
const open = async (id: string): Promise<Json> => answered(await guest(`/v1/campaigns/${id}`));
const listed = (zones: readonly string[], more = "") =>
  guest(`/v1/campaigns?${zones.map((zone) => `zone_id=${zone}`).join("&")}${more}`);
const items = (page: Json) => page["items"] as Json[];
const ids = (page: Json) => items(page).map(idOf);
const publicId = async (branchId: string): Promise<string> => {
  const [branch] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${branchId}`;
  return branch?.public_id ?? "";
};
const cancel = async (at: Ready, id: string): Promise<Json> =>
  made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${id}/cancellation`, at.owner.access, {
      headers: keyed(randomUUID()),
    }),
  );
/** A shop that lacks nothing, in a zone of its own. */
async function alone(units = 200): Promise<Ready & { readonly zone: string }> {
  const zone = await counter.area();
  const before = planning.zone;
  planning.zone = zone.id;
  try {
    return { ...(await planning.ready(units)), zone: zone.id };
  } finally {
    planning.zone = before;
  }
}
/** What a buyer or a guest never reads of a plan: how many are paying, its shop's stock, why it takes nobody (T9, T10). */
const HIDDEN = [
  "being_paid",
  "free",
  "stops",
  "registration_id",
  "if_cancelled",
  "back_xof",
  "cancelled",
  "terms_hash",
];

describe("a plan's page (getCampaign; B16, W01)", () => {
  it("says what's sold, where, every price, what's paid now and what's left, and nothing of its shop's side", async () => {
    const at = await planning.ready();
    const own = await planning.published(at);
    const page = await open(idOf(own));
    const [branch] = await kit.sql<{ name: string; zone: string }[]>`
      SELECT b.name, z.name AS zone FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${at.branchId}`;
    expect(page).toEqual({
      ...Object.fromEntries(Object.entries(own).filter(([field]) => !HIDDEN.includes(field))),
      shop: {
        public_id: await publicId(at.branchId),
        name: branch?.name,
        zone: { id: planning.zone, name: branch?.zone },
      },
      full_for_now: false,
      suspended: false,
      images: [((own["product"] as Json)["variant"] as Json)["image"]],
      lowest_xof: 10_000,
      balance: { now_xof: 10_000, most_xof: 10_000 },
      server_time: planning.now(),
    });
    expect(page).toMatchObject({ state: "open", provisional_xof: 13_000, maximum_xof: 13_000, confirmed: 0 });
    // The same for its own shop, for a buyer, and for nobody in particular.
    const buyer = await counter.shopper([planning.zone]);
    for (const who of [at.owner.access, buyer.access])
      expect(answered(await guest(`/v1/campaigns/${idOf(own)}`, who))).toEqual({
        ...page,
        server_time: planning.now(),
      });
  });

  it("shows every photograph of the version it sells, whatever the catalogue shows since (ADR-084, T72)", async () => {
    const [first, second, third] = [await planning.photo(), await planning.photo(), await planning.photo()];
    const own = await counter.variant({ image: { source: "library", image_id: first } });
    const admin = await operator(kit, "admin");
    const now = async (photos: readonly string[]) =>
      kit.sql.begin((tx) =>
        nextVersion(tx, idOf(own), {
          by: admin.id,
          at: "2026-12-02T08:45:00Z",
          ...{ imageId: photos[0] ?? "", moreImageIds: photos.slice(1) },
        }),
      );
    await now([first, second, third]);
    const at = await planning.ready(38, own);
    const plan = idOf(await planning.published(at));
    const shown = async () => (await open(plan))["images"] as Json[];
    expect((await shown()).map(idOf)).toEqual([first, second, third]);
    await now([third]);
    expect((await shown()).map(idOf)).toEqual([first, second, third]);
    expect((await shown())[0]).toEqual((((await open(plan))["product"] as Json)["variant"] as Json)["image"]);
    // One withdrawn leaves it too, and the next is the main one, on the page and on a list's card.
    await kit.sql`
      UPDATE app.catalog_image SET decision = 'revoked', reason = 'Droits retirés', decided_by = ${admin.id},
             decided_at = ${planning.now()}, version = version + 1, updated_at = ${planning.now()}
      WHERE id = ${first}`;
    expect((await shown()).map(idOf)).toEqual([second, third]);
    expect((await shown())[0]).toEqual((((await open(plan))["product"] as Json)["variant"] as Json)["image"]);
    // Never on a list's card.
    expect(items(answered(await listed([planning.zone]))).find((item) => idOf(item) === plan)).not.toHaveProperty(
      "images",
    );
  });

  it("leaves nothing to pay at pickup when the whole price is paid online (T32)", async () => {
    const at = await planning.ready();
    const page = await open(idOf(await planning.published(at, { upfront: "full", deposit_xof: undefined })));
    expect([page["upfront"], page["balance"]]).toEqual([
      { kind: "full", amount_xof: 13_000, fees_xof: 0, total_xof: 13_000 },
      { now_xof: 0, most_xof: 0 },
    ]);
  });

  it("says a price for fewer buyers than it needs as its starting price alone (ADR-085, ADR-087, T28)", async () => {
    const at = await alone();
    // The founder's own plan, published before the rule: its 15 000 was nobody's to pay.
    const id = await planning.older(at, FOUNDERS);
    const page = await open(id);
    expect(page).toMatchObject({
      ...{ provisional_xof: 14_000, maximum_xof: 14_000, lowest_xof: 12_500, starting_xof: 15_000 },
      tiers: [
        { from: 3, to: 6, unit_xof: 14_000, current: true },
        { from: 7, to: 9, unit_xof: 13_000, current: false },
        { from: 10, to: 10, unit_xof: 12_500, current: false },
      ],
      next: { missing: 7, unit_xof: 13_000 },
      balance: { now_xof: 11_000, most_xof: 11_000 },
    });
    const [line] = items(answered(await listed([at.zone])));
    const prices = { provisional_xof: 14_000, maximum_xof: 14_000, lowest_xof: 12_500, starting_xof: 15_000 };
    expect(line).toMatchObject({ id, ...prices });
    expect(JSON.stringify([page, line]).split("15000")).toHaveLength(3);
    // Its shop reads the same, on its line and on its page.
    const shops = [answered(await planning.page(at, id)), items(answered(await planning.list(at)))[0]];
    for (const read of shops) expect(read).toMatchObject({ id, maximum_xof: 14_000, starting_xof: 15_000 });
    // One from before that needs every place has one price left, and no next one.
    const single = await open(await planning.older(at, { ...FOUNDERS, minimum: 10 }));
    expect(single["tiers"]).toEqual([{ from: 10, to: 10, unit_xof: 12_500, current: true }]);
    expect(single).not.toHaveProperty("next");
    expect(single["starting_xof"]).toBe(15_000);
    // One from before says such a price up to twice its highest, as a shop may give one today, and no dearer (FQ154).
    for (const [first, said] of [
      [28_000, 28_000],
      [28_001, undefined],
    ] as const) {
      const steps = [[1, first] as const, ...FOUNDERS.steps.slice(1)];
      const its = await open(await planning.older(at, { ...FOUNDERS, steps }));
      expect([its["starting_xof"], its["maximum_xof"]]).toEqual([said, 14_000]);
    }
  });

  it("says the shop's price without the plan, which counts in nothing; and none when it gave none (ADR-087)", async () => {
    const at = await alone(76);
    const [given, none] = [await planning.published(at, { starting_xof: 15_000 }), await planning.published(at)];
    const [one, other] = [await open(idOf(given)), await open(idOf(none))];
    expect(one).toMatchObject({ starting_xof: 15_000, maximum_xof: 13_000, balance: { most_xof: 10_000 } });
    expect(given["starting_xof"]).toBe(15_000);
    for (const read of [other, none]) expect(read).not.toHaveProperty("starting_xof");
    // But for it, the two plans say the same.
    const said = (plan: Json) => ({ ...plan, ...{ id: "", starting_xof: 0, opens_at: "", server_time: "" } });
    expect(said(one)).toEqual(said(other));
    const lines = items(answered(await listed([at.zone]))).map((line) => [line["id"], line["starting_xof"]]);
    expect(new Map(lines as [string, number][])).toEqual(
      new Map<unknown, unknown>([
        [idOf(given), 15_000],
        [idOf(none), undefined],
      ]),
    );
  });

  it("keeps the terms of a plan paid in full that was published before: from one buyer (ADR-085, T31)", async () => {
    const at = await planning.ready();
    const steps = [
      [1, 15_000],
      [2, 13_000],
      [4, 12_000],
    ] as const;
    const page = await open(await planning.older(at, { places: 4, minimum: 2, steps, full: true }));
    // Its first price is paid, so it isn't one to compare with (ADR-087).
    expect(page).not.toHaveProperty("starting_xof");
    expect(page).toMatchObject({
      ...{ provisional_xof: 15_000, maximum_xof: 15_000, lowest_xof: 12_000 },
      upfront: { kind: "full", amount_xof: 15_000 },
      tiers: [
        { from: 1, to: 1, unit_xof: 15_000, current: true },
        { from: 2, to: 3, unit_xof: 13_000, current: false },
        { from: 4, to: 4, unit_xof: 12_000, current: false },
      ],
      next: { missing: 2, unit_xof: 13_000 },
      balance: { now_xof: 0, most_xof: 0 },
    });
  });

  it("keeps the product, the place and the hours as published, whatever changes after (T72; CAT-08)", async () => {
    const own = await planning.photographed();
    const at = await planning.ready(38, own);
    const id = idOf(await planning.published(at));
    const before = await open(id);
    await planning.republish(idOf(own), at.owner.id, "Un autre titre");
    await patchBranch(kit, at.owner.access, at.branchId, { address: "Rue 12.34, ailleurs", landmark: "La pharmacie" });
    const after = await open(id);
    for (const field of ["product", "pickup", "tiers", "closes_at"]) expect(after[field], field).toEqual(before[field]);
  });

  it("stays for good, and says how it ended with no price, no balance and no reason (T16, T36, T37)", async () => {
    const at = await alone();
    const [closing, leaving] = [idOf(await planning.published(at)), idOf(await planning.published(at))];
    const { closes_at: closes, product } = await open(closing);
    await cancel(at, leaving);
    const cancelled = await open(leaving);
    expect(cancelled).toMatchObject({
      state: "cancelled",
      product,
      confirmed: 0,
      full_for_now: false,
      suspended: false,
    });
    const gone = ["provisional_xof", "final_xof", "next", "balance"];
    expect(Object.keys(cancelled).filter((field) => [...gone, ...HIDDEN, "decided_at"].includes(field))).toEqual([]);

    kit.clock.advance(Date.parse(String(closes)) - 1 - Date.parse(planning.now()));
    expect((await open(closing))["state"]).toBe("open");
    kit.clock.advance(1);
    // Its shop's switch changes nothing any more: nobody joins a plan that has closed.
    await counter.switched("offer_plans", "branch", at.branchId, false);
    const verifying = await open(closing);
    expect(verifying).toMatchObject({ state: "verifying", suspended: false, provisional_xof: 13_000 });
    expect(verifying["next"]).toBeUndefined();
    await kit.sql`
      UPDATE app.job SET run_at = '2020-01-01T00:00:00Z' WHERE kind = 'campaign.close' AND subject_id = ${closing}`;
    const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
    await workOnce(deps, { log: { write: () => undefined } });
    const decided = await open(closing);
    expect(decided).toMatchObject({ state: "unsuccessful", decided_at: decided["server_time"], confirmed: 0 });
    expect(Object.keys(decided).filter((field) => [...gone, ...HIDDEN].includes(field))).toEqual([]);
    expect((decided["tiers"] as Json[]).some((tier) => tier["current"] === true)).toBe(false);
  });

  it("takes nobody new, whatever the cause, and never says which (A14, T10; FQ143)", async () => {
    const at = await alone();
    const id = idOf(await planning.published(at, { closes_at: closesAhead(4), ...pickupAhead(6) }));
    const free = await open(id);
    const zoneOff = () => counter.switched("offer_plans", "zone", at.zone, false);
    const zoneOn = () => counter.switched("offer_plans", "zone", at.zone, true);
    const stopped: Json[] = [];
    const causes: readonly (readonly [() => Promise<unknown>, () => Promise<unknown>])[] = [
      [
        () => verify(kit, at.merchantId, "restricted", []),
        () => verify(kit, at.merchantId, "approved", ["offer_plans"]),
      ],
      [zoneOff, zoneOn],
      [
        () => counter.switched("paid_joins", "branch", at.branchId, false),
        () => counter.switched("paid_joins", "branch", at.branchId, true),
      ],
      [
        () => planning.move(at, planning.fan, { reason: "discrepancy", quantity: 190, note: "Cartons mouillés" }),
        () => planning.move(at, planning.fan, { reason: "received", quantity: 190 }),
      ],
    ];
    for (const [stop, start] of causes) {
      await stop();
      stopped.push({ ...(await open(id)), server_time: free["server_time"] });
      expect(items(answered(await listed([at.zone])))[0]?.["suspended"]).toBe(true);
      await start();
      expect({ ...(await open(id)), server_time: free["server_time"] }).toEqual(free);
    }
    for (const page of stopped) expect(page).toEqual({ ...free, suspended: true });
  });

  it("opens and ends at its answer's own time, though it was published or cancelled as it was read (T1)", async () => {
    const at = await alone();
    /** The next `times` times the server asks, its clock says a second before now. */
    const behind = async (times: number): Promise<void> => {
      const now = await kit.sql.begin((tx) => kit.clock.sample(tx));
      const spy = vi.spyOn(kit.clock, "sample");
      const before = { ...now, epochMicroseconds: now.epochMicroseconds - 1_000_000n };
      for (let n = 0; n < times; n += 1) spy.mockImplementationOnce(() => Promise.resolve(before));
    };
    try {
      const plan = idOf(await planning.published(at, { closes_at: closesAhead(4), ...pickupAhead(6) }));
      await behind(1);
      expect(await open(plan)).toMatchObject({ state: "open", server_time: planning.now() });
      await behind(1);
      const page = answered(await listed([at.zone]));
      expect([items(page).map((line) => line["state"]), page["server_time"]]).toEqual([["open"], planning.now()]);
      await behind(2);
      const shop = answered(await guest(`/v1/storefronts/${await publicId(at.branchId)}`));
      expect((shop["campaigns"] as Json[]).map((line) => line["state"])).toEqual(["open"]);
      expect(shop["server_time"]).toBe(planning.now());
      // Cancelled a second later, then read by a clock that had just said the second before.
      kit.clock.advance(1_000);
      await cancel(at, plan);
      await behind(1);
      expect(await open(plan)).toMatchObject({ state: "cancelled", server_time: planning.now() });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("answers NOT_FOUND for a plan that isn't there", async () => {
    expect(said(await guest(`/v1/campaigns/${uid("pl")}`))).toEqual([404, "NOT_FOUND"]);
  });
});

describe("« Bons plans » (listCampaigns; B15, B04; FQ134)", () => {
  it("lists the zones' plans, open or about to open, the soonest to close first, then id, page by page", async () => {
    const [one, two] = [await alone(), await alone()];
    const zones = [one.zone, two.zone];
    expect(answered(await listed(zones))).toEqual({ items: [], server_time: planning.now() });
    const publish = async (at: Ready, day: number, more: Json = {}) => {
      const change = { closes_at: `2026-12-${String(day).padStart(2, "0")}T18:00:00Z`, ...more };
      return idOf(await planning.published(at, change));
    };
    const late = { pickup_from: "2026-12-14", pickup_until: "2026-12-19" };
    const last = await publish(one, 11, late);
    const soon = await publish(two, 10, late);
    // About to open, and closing with the first.
    const tied = await publish(one, 10, { ...late, opens_at: planning.now(86_400_000) });
    const gone = await publish(two, 9, late);
    await cancel(two, gone);
    const order = [...[soon, tied].sort(), last];

    const page = answered(await listed(zones));
    expect(ids(page)).toEqual(order);
    expect(page["next_cursor"]).toBeUndefined();
    const line = items(page).find((item) => idOf(item) === tied) ?? {};
    expect(line).toMatchObject({ state: "scheduled", full_for_now: false, suspended: false });
    // A line is its page's own words, and none of its shop's (T9, T28).
    const whole = await open(tied);
    expect(line).toEqual(Object.fromEntries(Object.keys(line).map((field) => [field, whole[field]])));
    expect(Object.keys(line).filter((field) => HIDDEN.includes(field))).toEqual([]);
    expect(line).toHaveProperty("maximum_xof");

    expect(ids(answered(await listed([one.zone, uid("zon")])))).toEqual([tied, last]);
    expect(answered(await listed([uid("zon")]))["items"]).toEqual([]);

    // The plan a page ended on is cancelled before the next is asked for: none is missed.
    const first = answered(await listed(zones, "&limit=1"));
    expect(ids(first)).toEqual(order.slice(0, 1));
    await cancel(order[0] === soon ? two : one, order[0] ?? "");
    const second = answered(await listed(zones, `&limit=1&cursor=${String(first["next_cursor"])}`));
    expect(ids(second)).toEqual(order.slice(1, 2));
    const third = answered(await listed(zones, `&limit=1&cursor=${String(second["next_cursor"])}`));
    expect([ids(third), third["next_cursor"]]).toEqual([order.slice(2), undefined]);
    for (const wrong of [uid("pl"), "not a place"])
      expect(said(await listed(zones, `&cursor=${encodeURIComponent(wrong)}`))).toEqual([
        422,
        "INVALID_REQUEST",
        "cursor",
      ]);
  });

  it("leaves out a plan from its close, by the server's clock, whatever the worker has done (T1, T3)", async () => {
    const at = await alone();
    const plan = await planning.published(at, { closes_at: closesAhead(4), ...pickupAhead(6) });
    kit.clock.advance(Date.parse(String(plan["closes_at"])) - 1 - Date.parse(planning.now()));
    expect(ids(answered(await listed([at.zone])))).toEqual([idOf(plan)]);
    kit.clock.advance(1);
    expect(ids(answered(await listed([at.zone])))).toEqual([]);
  });

  it("has nothing in a zone or a city that isn't open any more, though the plan keeps its page", async () => {
    const at = await alone();
    const id = idOf(await planning.published(at, { closes_at: closesAhead(4), ...pickupAhead(6) }));
    const shown = async () => ids(answered(await listed([at.zone])));
    const closed = async (close: (active: boolean) => Promise<unknown>) => {
      await close(false);
      try {
        expect(await shown()).toEqual([]);
        const plan = await open(id);
        expect(plan).toMatchObject({ state: "open", suspended: true });
        // Its shop's page still lists it, as one that takes nobody new.
        const shop = answered(await guest(`/v1/storefronts/${await publicId(at.branchId)}`));
        expect((shop["campaigns"] as Json[]).map((one) => [idOf(one), one["suspended"]])).toEqual([[id, true]]);
      } finally {
        await close(true);
      }
      expect(await shown()).toEqual([id]);
    };
    await closed((active) => kit.sql`UPDATE app.zone SET active = ${active} WHERE id = ${at.zone}`);
    await closed((active) => kit.sql`UPDATE app.locality SET active = ${active} WHERE id = ${counter.cityId()}`);
  });
});

/** Days ahead of the kit's clock, a Sunday moved on: the shop is closed then. */
function day(ahead: number): string {
  const then = new Date(Date.parse(planning.now()) + ahead * 86_400_000);
  return new Date(then.getTime() + (then.getUTCDay() === 0 ? 86_400_000 : 0)).toISOString().slice(0, 10);
}
const closesAhead = (ahead: number): string => `${day(ahead)}T18:00:00Z`;
const pickupAhead = (ahead: number): Json => ({ pickup_from: day(ahead), pickup_until: day(ahead + 6) });

describe("a plan for someone signed in (getMyCampaign, listMyParticipations; B15, B16)", () => {
  it("says whether its shop is outside their zones (T18), and that they have no place", async () => {
    const at = await alone();
    const id = idOf(await planning.published(at, { closes_at: closesAhead(4), ...pickupAhead(6) }));
    const campaign = await open(id);
    const [near, far] = [await counter.shopper([planning.zone, at.zone]), await counter.shopper([planning.zone])];
    for (const [who, outside] of [
      [near, false],
      [far, true],
    ] as const) {
      const mine = answered(await guest(`/v1/me/campaigns/${id}`, who.access));
      expect(mine).toEqual({ campaign: { ...campaign, server_time: planning.now() }, outside_my_zones: outside });
      expect(answered(await guest("/v1/me/participations", who.access))).toEqual({
        items: [],
        server_time: planning.now(),
      });
    }
    expect(said(await guest(`/v1/me/campaigns/${uid("pl")}`, near.access))).toEqual([404, "NOT_FOUND"]);
    expect(said(await guest("/v1/me/participations?cursor=x", near.access))).toEqual([
      422,
      "INVALID_REQUEST",
      "cursor",
    ]);
    for (const path of [`/v1/me/campaigns/${id}`, "/v1/me/participations"])
      expect(said(await guest(path))).toEqual([401, "UNAUTHENTICATED"]);
  });
});

describe("a shop's plans on its page (getPublicStorefront; B31, W03)", () => {
  it("are its own that take buyers now or will, as « Bons plans » says them, whatever its standing (FQ143)", async () => {
    const [at, other] = [await alone(), await alone()];
    const terms = { ...pickupAhead(8) };
    const [later, soon, gone] = [
      idOf(await planning.published(at, { closes_at: closesAhead(5), ...terms })),
      idOf(await planning.published(at, { closes_at: closesAhead(3), ...terms })),
      idOf(await planning.published(at, { closes_at: closesAhead(3), ...terms })),
    ];
    await planning.published(other, { closes_at: closesAhead(3), ...terms });
    await cancel(at, gone);
    const shop = async () => answered(await guest(`/v1/storefronts/${await publicId(at.branchId)}`))["campaigns"];
    expect((await shop()) as Json[]).toEqual(items(answered(await listed([at.zone]))));
    expect(((await shop()) as Json[]).map(idOf)).toEqual([soon, later]);
    await verify(kit, at.merchantId, "restricted", []);
    expect(((await shop()) as Json[]).map((plan) => plan["suspended"])).toEqual([true, true]);
  });

  it("put it among the first of « Les boutiques » until the last of them closes (ADR-099)", async () => {
    const at = await alone();
    const plain = await counter.seller(at.zone, 0);
    for (const [branchId, name] of [
      [at.branchId, "Zinc et Fer"],
      [plain.branchId, "Alimentation Awa"],
    ] as const)
      await kit.sql`UPDATE app.branch SET name = ${name}, version = version + 1 WHERE id = ${branchId}`;
    const names = async () =>
      items(answered(await guest(`/v1/storefronts?zone_id=${at.zone}`))).map((one) => one["name"]);
    expect(await names()).toEqual(["Alimentation Awa", "Zinc et Fer"]);
    // Not before it opens: there's nothing to join yet.
    await planning.published(at, { opens_at: planning.now(86_400_000), closes_at: closesAhead(3), ...pickupAhead(8) });
    expect(await names()).toEqual(["Alimentation Awa", "Zinc et Fer"]);
    kit.clock.advance(86_400_000);
    expect(await names()).toEqual(["Zinc et Fer", "Alimentation Awa"]);
    kit.clock.advance(2 * 86_400_000);
    expect(await names()).toEqual(["Alimentation Awa", "Zinc et Fer"]);
  });
});
