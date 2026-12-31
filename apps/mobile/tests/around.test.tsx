// Other shops' plans where a buyer already is, and « Partager » (Stage 6, slice 11; B04, B16, B20, B31, M14; ux §11,
// §21; docs/plans/stage-6-app-around.md), over Expo Router's testing library and the fake API:
// - Accueil: the plans they take part in, then others of their zones that take people, two in all, each once;
// - a shop's page: its own plans, a section apart (T66), the first three, then the rest;
// - what's shared: the product, its shop and its public page's address, never a price, a place, a buyer or what the
//   shop alone reads (T9).
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { Share } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import {
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  offered,
  ouaga,
  PLAN_SENTINELS,
  pissy,
  removeFakeApi,
  reply,
  sent,
  session,
  WEND_PICKUP,
  world,
  type FakePlan,
} from "./fake-api.ts";
import { phoneCopy } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let share: jest.SpiedFunction<typeof Share.share>;
beforeEach(async () => {
  await installFakeApi();
  share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction", activityType: undefined });
});
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** The time that passes with the page open, the server's too. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) {
    const step = Math.min(left, 10_000);
    world.priceTime = new Date(Date.parse(world.priceTime) + step).toISOString();
    await settle(step);
  }
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function open(path: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones: [gounghin] };
  await renderRouter(app, { initialUrl: path });
  await settle();
}
const lost = () => Promise.reject(new TypeError("Network request failed"));
const day = (n: number) => `2026-12-${String(n)}T18:00:00.000Z`;

/** A plan Ben takes part in, his payment confirmed or still being checked. */
function joined(more: Partial<FakePlan> = {}, paid: "confirmed" | "to_verify" = "confirmed") {
  const plan = offered({ confirmed: 18, ...more });
  const payment = `pay_${plan.id}`;
  world.payments.push({
    id: payment,
    reference: "P7QM-4TXD",
    kind: plan.upfront.kind,
    state: paid,
    simulated: true,
    entry: plan.entry,
    shop: plan.shop,
    zone: plan.zone,
    amount: plan.upfront.amount,
    startedAt: world.priceTime,
    ...(paid === "confirmed" ? { confirmedAt: world.priceTime } : {}),
    plan: plan.id,
  });
  plan.place = { state: paid === "confirmed" ? "confirmed" : "checking", payment };
  return plan;
}
/** The plans on the page, theirs and the others', in its order. */
const shown = () => screen.queryAllByTestId(/^(?:my-)?plan-pl_/u).map((one) => String(one.props.testID));

describe("Accueil: others of their zones after theirs (B04)", () => {
  test("theirs, then one other: two in all, and one of theirs never twice", async () => {
    const fan = joined();
    const [soon] = [offered({ closesAt: day(10) }), offered({ closesAt: day(12) })];
    offered({ zone: pissy, closesAt: day(9) });
    await open("/accueil");
    expect(shown()).toEqual([`my-plan-${fan.id}`, `plan-${soon.id}`]);
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
    await press(`plan-${soon.id}`);
    expect(screen).toHavePathname(`/plans-d-offre/${soon.id}`);
  });

  test("two of theirs: no other is asked for", async () => {
    joined();
    joined();
    offered();
    await open("/accueil");
    expect(shown()).toEqual(["my-plan-pl_1", "my-plan-pl_2"]);
    expect(sent("GET", "/v1/campaigns")).toHaveLength(0);
  });

  test("each says its next price: with the pieces missing from a server that gives them, how low it can go otherwise (ADR-106)", async () => {
    offered({ closesAt: day(11), nextOnLine: { missing: 3, unit_xof: 12_000 } });
    offered({ closesAt: day(12) });
    await open("/accueil");
    const [first, second] = screen.getAllByTestId("home-plan-next");
    expect(first).toHaveTextContent(/^12 000 F/u);
    expect(second).toHaveTextContent(/^10 000 F/u);
    const [missing, all] = screen.getAllByTestId("plan-count");
    expect(missing).toHaveTextContent(/Encore 3 pièces pour passer à 12 000 F\./u);
    expect(all).toHaveTextContent(/17\/30 pièces réservées\. Peut encore baisser à 10 000 F\./u);
  });

  test("in none: two of their zones, the way to the rest, and what's paid now on each", async () => {
    offered({ closesAt: day(12) });
    offered({ closesAt: day(11) });
    offered({ closesAt: day(13) });
    await open("/accueil");
    expect(shown()).toEqual(["plan-pl_2", "plan-pl_1"]);
    expect(String(screen.getByTestId("plan-pl_2").props.accessibilityLabel)).toContain("Boutique A");
    await press("home-plans-all");
    expect(screen).toHavePathname("/bons-plans");
  });

  test("one that takes nobody for now is left out: full, suspended or not open yet", async () => {
    offered({ full: true, closesAt: day(10) });
    offered({ suspended: true, closesAt: day(10) });
    offered({ opensAt: "2026-12-10T08:00:00.000Z", closesAt: day(11) });
    const fan = offered({ closesAt: day(14) });
    await open("/accueil");
    expect(shown()).toEqual([`plan-${fan.id}`]);
  });

  test("one whose payment is being checked isn't offered to them as another", async () => {
    const fan = joined({}, "to_verify");
    await open("/accueil");
    expect(screen.getByTestId("home-payment")).toBeTruthy();
    expect(screen.queryByTestId(`plan-${fan.id}`)).toBeNull();
    expect(screen.queryByTestId("home-plans")).toBeNull();
  });

  test("until theirs are read, none is offered to them", async () => {
    offered();
    reply("GET /v1/me/participations", ...Array.from({ length: 6 }, () => lost));
    await open("/accueil");
    await settle(20_000);
    expect(screen.queryByTestId("home-plans")).toBeNull();
    expect(sent("GET", "/v1/campaigns")).toHaveLength(0);
  });

  test("a guest has those of the zones they chose (T19)", async () => {
    const fan = offered();
    offered({ zone: pissy });
    await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
    await renderRouter(app, { initialUrl: "/accueil" });
    await settle();
    expect(shown()).toEqual([`plan-${fan.id}`]);
    expect(sent("GET", "/v1/me/participations")).toHaveLength(0);
  });

  test("one that closes while Accueil is open leaves it (T1), and none is read again for nothing (T53)", async () => {
    offered({ closesAt: "2026-12-09T08:01:00.000Z" });
    await open("/accueil");
    expect(shown()).toHaveLength(1);
    await pass(70_000);
    expect(screen.queryByTestId("home-plans")).toBeNull();
    const read = sent("GET", "/v1/campaigns").length;
    await pass(120_000);
    expect(sent("GET", "/v1/campaigns")).toHaveLength(read);
  });

  test("they can't be read again: their age is said, once (T52)", async () => {
    joined();
    offered();
    await open("/accueil");
    expect(screen.queryByTestId("home-plans-read-at")).toBeNull();
    reply("GET /v1/campaigns", ...Array.from({ length: 40 }, () => lost));
    await pass(70_000);
    expect(screen.getAllByTestId("home-plans-read-at")).toHaveLength(1);
  });

  test("one joined from another phone stops being offered as another, and theirs are read as long as one is", async () => {
    const fan = offered();
    await open("/accueil");
    expect(shown()).toEqual([`plan-${fan.id}`]);
    const place = joined();
    Object.assign(fan, { place: place.place });
    world.plans.pop();
    await pass(40_000);
    expect(shown()).toEqual([`my-plan-${fan.id}`]);
  });

  test("theirs can't be read again: no other is offered on the word of an old answer", async () => {
    const fan = offered();
    await open("/accueil");
    expect(shown()).toEqual([`plan-${fan.id}`]);
    reply("GET /v1/me/participations", ...Array.from({ length: 40 }, () => lost));
    await pass(100_000);
    expect(screen.queryByTestId("home-plans")).toBeNull();
  });

  test("neither can be read again: what was read together stays, with its age (T52)", async () => {
    const fan = offered();
    await open("/accueil");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await pass(200_000);
    expect(shown()).toEqual([`plan-${fan.id}`]);
    expect(screen.getByTestId("home-plans-read-at")).toBeTruthy();
  });

  test("only one that's full: nothing to show, and nothing followed (T53)", async () => {
    offered({ full: true });
    await open("/accueil");
    expect(screen.queryByTestId("home-plans")).toBeNull();
    const read = sent("GET", "/v1/campaigns").length;
    await pass(120_000);
    expect(sent("GET", "/v1/campaigns")).toHaveLength(read);
  });

  test("one age for both parts, the older's (T52)", async () => {
    joined();
    offered();
    await open("/accueil");
    const at = () => String(screen.getByTestId("home-plans-read-at").props.children);
    reply("GET /v1/campaigns", ...Array.from({ length: 40 }, () => lost));
    await pass(70_000);
    const first = at();
    // Theirs are read all the while; then the connection goes.
    await pass(120_000);
    await act(() => {
      onlineManager.setOnline(false);
    });
    await pass(10_000);
    expect(shown()).toHaveLength(2);
    expect(at()).toBe(first);
  });

  test("theirs, all still being checked, don't give their age to the others (T52)", async () => {
    joined({ closesAt: day(10) }, "to_verify");
    offered({ closesAt: day(12) });
    await open("/accueil");
    // One try of theirs fails: the plan shown was read just now all the same.
    reply("GET /v1/me/participations", ...Array.from({ length: 40 }, () => lost));
    await pass(50_000);
    expect(shown()).toEqual(["plan-pl_2"]);
    expect(screen.queryByTestId("home-plans-read-at")).toBeNull();
  });

  test("a server without a list of plans yet: Accueil says nothing of it", async () => {
    offered();
    const none = () => Promise.resolve(new Response("{}", { status: 404 }));
    reply("GET /v1/campaigns", ...Array.from({ length: 6 }, () => none));
    await open("/accueil");
    await settle(20_000);
    expect(screen.queryByTestId("home-plans")).toBeNull();
    expect(screen.getByTestId("home-find")).toBeTruthy();
  });
});

describe("a shop's page has its own plans (B31, T66)", () => {
  const SHOP = "boutique_a";
  const front = {
    public_id: SHOP,
    business_name: "Boutique A",
    name: "Boutique A",
    locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
    zone: gounghin,
    address: WEND_PICKUP.address,
    hours: WEND_PICKUP.hours,
    photos: [],
    category_ids: ["cat_electronique"],
    standing: "verified",
  };
  const shop = () => world.shops.set(SHOP, { storefront: front, other_branches: [] });
  const reads = () => sent("GET", `/v1/storefronts/${SHOP}`).length;

  test("the first three, then all of them; each opens its page", async () => {
    shop();
    for (const n of [1, 2, 3, 4]) offered({ closesAt: day(10 + n) });
    offered({ shop: "Boutique C" });
    await open(`/boutique/${SHOP}`);
    expect(screen.getByTestId("shop-plans")).toHaveTextContent(/^Les bons plans/u);
    expect(shown()).toEqual(["plan-pl_1", "plan-pl_2", "plan-pl_3"]);
    // The page names its shop: no line says it again.
    expect(String(screen.getByTestId("plan-pl_1").props.accessibilityLabel)).not.toContain("Boutique A");
    await press("shop-plans-all");
    expect(shown()).toHaveLength(4);
    await press("plan-pl_4");
    expect(screen).toHavePathname("/plans-d-offre/pl_4");
  });

  test("none: no section, and the page isn't read again for nothing", async () => {
    shop();
    await open(`/boutique/${SHOP}`);
    expect(screen.getByTestId("shop-name")).toBeTruthy();
    expect(screen.queryByTestId("shop-plans")).toBeNull();
    const before = reads();
    await pass(120_000);
    expect(reads()).toBe(before);
  });

  test("others pay while it's open: its price follows, and it leaves at its end (T1)", async () => {
    shop();
    const fan = offered({ closesAt: "2026-12-09T08:03:00.000Z" });
    await open(`/boutique/${SHOP}`);
    const label = () => String(screen.getByTestId(`plan-${fan.id}`).props.accessibilityLabel);
    const before = label();
    fan.confirmed = 20;
    await pass(40_000);
    expect(label()).not.toBe(before);
    await pass(150_000);
    expect(screen.queryByTestId("shop-plans")).toBeNull();
  });

  test("no connection any more: it still leaves at its end, by the server's clock (T1, T52)", async () => {
    shop();
    offered({ closesAt: "2026-12-09T08:03:10.000Z" });
    await open(`/boutique/${SHOP}`);
    await act(() => {
      onlineManager.setOnline(false);
    });
    await pass(180_000);
    expect(screen.getByTestId("shop-plans")).toBeTruthy();
    await pass(12_000);
    expect(screen.queryByTestId("shop-plans")).toBeNull();
  });

  test("every read lost: its age is said, and stays there while each new try is out (T52)", async () => {
    shop();
    offered();
    await open(`/boutique/${SHOP}`);
    expect(screen.queryByText(/^Dernière actualisation/u)).toBeNull();
    reply(`GET /v1/storefronts/${SHOP}`, ...Array.from({ length: 60 }, () => lost));
    await pass(70_000);
    for (let n = 0; n < 12; n += 1) {
      expect(screen.getByText(/^Dernière actualisation/u)).toBeTruthy();
      await pass(10_000);
    }
  });

  test("opened again after ten minutes: its age is said until it's read (T52)", async () => {
    shop();
    offered();
    await open(`/boutique/${SHOP}`);
    await act(() => {
      void testRouter.replace("/recherches");
    });
    await pass(600_000);
    const slow = held();
    reply(`GET /v1/storefronts/${SHOP}`, slow.reply);
    await act(() => {
      void testRouter.push(`/boutique/${SHOP}`);
    });
    await settle();
    expect(screen.getByTestId("shop-read-at")).toHaveTextContent(/^Dernière actualisation/u);
    await slow.release();
    await settle();
    expect(screen.queryByTestId("shop-read-at")).toBeNull();
  });

  test("the notice that no money is real is there once (T44)", async () => {
    shop();
    offered();
    offered();
    await open(`/boutique/${SHOP}`);
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
  });

  test("nothing planted in a plan reaches the page or the phone (T9)", async () => {
    shop();
    offered();
    await open(`/boutique/${SHOP}`);
    const page = JSON.stringify(screen.toJSON());
    for (const secret of [PLAN_SENTINELS.member, "zone_sentinelle", "8765", "8 765"]) {
      expect(page).not.toContain(secret);
      expect(JSON.stringify(phoneCopy("tag-ben"))).not.toContain(secret);
    }
  });
});

describe("« Partager » (ux §11, §21)", () => {
  const WHAT =
    "Ventilateur sur pied 16 pouces\nTCL · Neuf · garantie 6 mois\nBoutique A · Gounghin\nSimulation — aucun argent réel\nhttps://monbro-site-dev.fly.dev/plan-offre/";
  const messages = () =>
    share.mock.calls.map(([content]) => ("message" in content ? content.message?.replace(/\u00A0/gu, " ") : null));

  test("the product, its shop and its public page: no price, no place, nobody (T9)", async () => {
    const fan = joined();
    await open(`/plans-d-offre/${fan.id}`);
    // In the bar at the top for everyone; for someone who takes part, the page's button too.
    expect(screen.getByTestId("plan-share").props.accessibilityLabel).toBe(tb("plan.shareLess"));
    expect(screen.getByTestId("plan-share-first")).toHaveTextContent(tb("plan.shareLess"));
    await press("plan-share");
    await press("plan-share-first");
    expect(messages()).toEqual([`${WHAT}${fan.id}`, `${WHAT}${fan.id}`]);
    expect(messages().join()).not.toMatch(/F CFA|participe|Ben|\d+ paiements/u);
  });

  test("someone who isn't in it shares it too, and joining stays the page's button", async () => {
    const fan = offered();
    await open(`/plans-d-offre/${fan.id}`);
    expect(screen.getByTestId("plan-join")).toBeEnabled();
    await press("plan-share");
    expect(messages()).toEqual([`${WHAT}${fan.id}`]);
  });

  test("full for now: someone who isn't in it has it once, at the top, and no button", async () => {
    const fan = offered({ full: true });
    await open(`/plans-d-offre/${fan.id}`);
    expect(screen.queryByTestId("plan-join")).toBeNull();
    expect(screen.getAllByTestId("plan-share")).toHaveLength(1);
    expect(screen.queryByTestId("plan-share-first")).toBeNull();
  });

  test("the lowest price is reached with places left: « Partager » too (D20)", async () => {
    const fan = joined({ confirmed: 30, places: 40 });
    await open(`/plans-d-offre/${fan.id}`);
    expect(screen.getByTestId("plan-count").props.accessibilityLabel).toContain(tb("plan.best"));
    expect(screen.getByTestId("plan-share-first")).toHaveTextContent(tb("plan.share"));
  });

  test("the lowest price is reached: « Partager », which promises nothing", async () => {
    const fan = joined({ confirmed: 30, full: true });
    await open(`/plans-d-offre/${fan.id}`);
    expect(screen.getByTestId("plan-share-first")).toHaveTextContent(new RegExp(`^${tb("plan.share")}$`, "u"));
  });

  test.each([
    ["suspended", { suspended: true }],
    ["over", { closesAt: "2026-12-09T07:00:00.000Z" }],
  ] satisfies [string, Partial<FakePlan>][])("%s: nothing to share", async (_, more) => {
    const fan = joined(more);
    await open(`/plans-d-offre/${fan.id}`);
    expect(screen.getByTestId("plan-status")).toBeTruthy();
    expect(screen.queryByTestId("plan-share")).toBeNull();
  });

  test("asked whether they leave, they have that question's buttons alone", async () => {
    const fan = joined();
    await open(`/plans-d-offre/${fan.id}`);
    await press("plan-leave");
    expect(screen.queryByTestId("plan-share-first")).toBeNull();
    await press("plan-leave-keep");
    expect(screen.getByTestId("plan-share-first")).toBeEnabled();
  });

  test("the sheet put away, or refused by the phone: the page stays as it is", async () => {
    share.mockRejectedValueOnce(new Error("no sheet"));
    const fan = joined();
    await open(`/plans-d-offre/${fan.id}`);
    await press("plan-share");
    expect(screen.getByTestId("plan-share")).toBeEnabled();
  });
});
