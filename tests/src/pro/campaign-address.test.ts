// A shop that moves while one of its Plans d'offre runs (confirmCampaignAddress; M14, B17, B20, B23, W01; spec §10.2, §11;
// FQ176; T1, T7, T18, T31, T54, T72; docs/plans/stage-6-plan-address.md): nobody new joins until it says where they
// collect, and whoever already joined reads both addresses. Who may say it, in each state, is ../privacy/matrix.ts's.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, items, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { ahead, Joining } from "./joining.ts";
import { answered, Planning, said, SIMULATED, type Ready } from "./planning.ts";
import { patchBranch } from "./shops.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);

const NEW = { address: "Avenue de la Liberté", landmark: "À côté de la station-service" };
const NEWER = { address: "Rue de la Chance" };
let at: Ready;
let planId: string;
let first: string;
let buyers: Person[] = [];
const buyer = (index: number) => (): Person => {
  const person = buyers[index];
  if (person === undefined) throw new Error("campaign-address: too few buyers");
  return person;
};
const [awa, moussa] = [buyer(0), buyer(1)];

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
beforeEach(async () => {
  kit.clock.advance(20 * 60_000);
  buyers = [await counter.shopper([planning.zone]), await counter.shopper([planning.zone])];
  at = await planning.ready();
  planId = await joining.plan(at);
  const [row] = await kit.sql<{ address: string }[]>`SELECT address FROM app.branch WHERE id = ${at.branchId}`;
  first = row?.address ?? "";
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const moves = async (change: Json): Promise<void> => {
  const answer = await patchBranch(kit, at.owner.access, at.branchId, change);
  if (answer.statusCode !== 200) throw new Error(`campaign-address: moving answered ${answer.body}`);
};
const confirm = (address: string, who: Who | null = at.owner, key: string | null = randomUUID(), plan = planId) =>
  call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${plan}/address`, who?.access, {
    payload: { address },
    headers: keyed(key),
  });
/** Confirmed, and a second later: a quote made from then on says where the buyer collects. */
const confirmed = async (address: string): Promise<Json> => {
  const answer = made(await confirm(address));
  kit.clock.advance(1_000);
  return answer;
};
const placeOf = (answer: Json) => (answer["pickup"] as Json)["place"] as Json;
const shopPage = async () => answered(await planning.page(at, planId));
const publicPage = async () => answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));

describe("a shop that moves while its plan runs (FQ176)", () => {
  it("stops new buyers until it confirms the new address, and says both to everyone who reads the plan", async () => {
    await joining.joins(planId, awa());
    expect((await shopPage())["stops"]).toEqual([]);
    expect(placeOf(await shopPage())).not.toHaveProperty("moved_to");
    await moves(NEW);

    // Its shop reads why it takes nobody new, on its line and on its page; the published address stays (T72).
    const stopped = await shopPage();
    expect([stopped["state"], stopped["stops"]]).toEqual(["open", ["address_changed"]]);
    expect(items(await planning.list(at))[0]?.["stops"]).toEqual(["address_changed"]);
    expect(placeOf(stopped)).toMatchObject({ address: first, moved_to: NEW });
    // Whoever joined already reads both at once, and so does anyone who opens the plan.
    for (const answer of [await publicPage(), await joining.mine(planId, awa())])
      expect(placeOf((answer["campaign"] as Json | undefined) ?? answer)).toMatchObject({
        address: first,
        moved_to: NEW,
      });
    expect(said(await joining.quote(planId, moussa()))).toEqual([409, "STATE_CONFLICT"]);

    const read = planning.now();
    expect(await confirmed(NEW.address)).toEqual({ ...stopped, stops: [], server_time: read });
    const quote = await joining.quoted(planId, moussa());
    // Where the shop said is what the next one agrees to, and what their plan says from then on, whatever it does next.
    const hours = placeOf(stopped)["hours"];
    expect(placeOf(quote)).toEqual({ ...NEW, hours });
    expect((await joining.pay(planId, moussa(), joining.accepts(quote))).statusCode).toBe(202);
    const mine = async (person: Person) => placeOf((await joining.mine(planId, person))["campaign"] as Json);
    expect(await mine(moussa())).toEqual({ ...NEW, hours });
    kit.clock.advance(1_000);
    await moves(NEWER);
    expect(await mine(moussa())).toEqual({ ...NEW, hours, moved_to: NEWER });
    await confirmed(NEWER.address);
    expect(await mine(moussa())).toEqual({ ...NEW, hours, moved_to: NEWER });
    expect(await mine(awa())).toMatchObject({ address: first, moved_to: NEWER });
    expect([
      ...(await kit.sql`SELECT number, address, landmark, confirmed_by FROM app.campaign_address
                        WHERE campaign_id = ${planId} ORDER BY number`),
    ]).toEqual([
      { number: 1, ...NEW, confirmed_by: at.owner.id },
      { number: 2, ...NEWER, landmark: null, confirmed_by: at.owner.id },
    ]);
  });

  it("takes no one on what they read before: the quote is over (T32)", async () => {
    const quote = await joining.quoted(planId, moussa());
    await moves(NEW);
    expect(said(await joining.pay(planId, moussa(), joining.accepts(quote)))).toEqual([409, "STATE_CONFLICT"]);
    await confirmed(NEW.address);
    expect(said(await joining.pay(planId, moussa(), joining.accepts(quote)))).toEqual([409, "QUOTE_STALE"]);
    expect((await joining.joins(planId, moussa()))["resumed"]).toBe(false);
  });

  it("confirms only what its shop read, once, while the plan takes buyers", async () => {
    // Nothing to confirm: it hasn't moved.
    expect(said(await confirm(first))).toEqual([409, "STATE_CONFLICT"]);
    await moves(NEW);
    await moves(NEWER);
    expect(said(await confirm(NEW.address))).toEqual([409, "PREVIEW_STALE"]);
    const key = randomUUID();
    const answer = await confirm(NEWER.address, at.owner, key);
    expect(answer.statusCode).toBe(201);
    // Asked again under its key, the same answer (T54); without one, or said again, refused.
    const again = await confirm(NEWER.address, at.owner, key);
    expect([again.statusCode, again.json<Json>()]).toEqual([201, answer.json<Json>()]);
    expect(said(await confirm(NEWER.address, at.owner, null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    expect(said(await confirm(NEWER.address))).toEqual([409, "STATE_CONFLICT"]);
    // Back where it was published: new buyers were told the other one, so it says so again.
    await moves({ address: first });
    const back = await shopPage();
    expect([back["stops"], placeOf(back)["moved_to"]]).toEqual([["address_changed"], undefined]);
    expect((await confirm(first)).statusCode).toBe(201);
    expect((await shopPage())["stops"]).toEqual([]);

    await moves(NEW);
    const over = await call(
      ...([kit, "POST", `/v1/branches/${at.branchId}/campaigns/${planId}/cancellation`, at.owner.access] as const),
      { headers: keyed(randomUUID()) },
    );
    expect(over.statusCode).toBe(201);
    expect(said(await confirm(NEW.address))).toEqual([409, "STATE_CONFLICT"]);
  });

  it("is its own shop's to say: another branch's plan isn't there (T7)", async () => {
    const other = await planning.ready();
    const theirs = await joining.plan(other);
    for (const key of [randomUUID(), null])
      expect(said(await confirm(NEW.address, at.owner, key, theirs))).toEqual([404, "NOT_FOUND"]);
    expect(said(await confirm(NEW.address, awa()))).toEqual([404, "NOT_FOUND"]);
    expect(said(await confirm(NEW.address, null))).toEqual([401, "UNAUTHENTICATED"]);
  });

  it("changes nothing when only the landmark does, and a plan published afterwards has the new address", async () => {
    await moves({ landmark: "En face de l’école" });
    expect((await shopPage())["stops"]).toEqual([]);
    await moves(NEW);
    const next = await planning.supplied(at, 30, await planning.photographed());
    const plan = await planning.published(next, ahead(planning, 4));
    expect([plan["stops"], placeOf(plan)["address"]]).toEqual([[], NEW.address]);
    expect(idOf(plan)).not.toBe(planId);
  });
});
