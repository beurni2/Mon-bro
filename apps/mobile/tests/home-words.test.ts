// M04's words (slice 8d, docs/plans/stage-2-app-dashboard.md; docs/plans/simple-home.md): « À faire
// maintenant » from the branch's counts, in the spec's order (KD11), each only above zero and only for
// a right held now (T20); which view a role reads.
import { labDashboard } from "../fixtures/lab.ts";
import { shopCounts } from "../src/api/dashboard.ts";
import { homeViewOf, readsEverything, someUnread, todosOf } from "../src/pro/homeWords.ts";

const OWNER = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
  "confirm_pickups",
  "manage_branches",
  "view_settlements",
];
const MANAGER = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"];

test("« À faire maintenant » says how many of each wait: what to hand over, to put right, then the requests (KD11)", () => {
  const todos = todosOf(labDashboard.some, OWNER);
  expect(todos.map((one) => one.kind)).toEqual([
    "pickups",
    "questions",
    "held",
    "stock",
    "leads",
    "offers",
    "prices",
    "asked",
  ]);
  // A no-break space: at 200 % text the number never stands alone at the end of a line.
  expect(todos.map((one) => one.label)).toEqual([
    "2\u00a0réservations à remettre",
    "1\u00a0question de Mon Bro",
    "1\u00a0réservation contestée, à ne pas remettre",
    "1\u00a0problème de stock à régler",
    "3\u00a0demandes sans réponse",
    "1\u00a0offre à reconfirmer",
    "2\u00a0prix à confirmer",
    "1\u00a0prix demandé",
  ]);
  const others = {
    ...labDashboard.some,
    pickups: 1,
    held: 2,
    stock: 4,
    leads: 1,
    offers: 3,
    prices: 1,
    asked: 2,
    questions: 4,
  };
  expect(todosOf(others, OWNER).map((one) => one.label)).toEqual([
    "1\u00a0réservation à remettre",
    "4\u00a0questions de Mon Bro",
    "2\u00a0réservations contestées, à ne pas remettre",
    "4\u00a0problèmes de stock à régler",
    "1\u00a0demande sans réponse",
    "3\u00a0offres à reconfirmer",
    "1\u00a0prix à confirmer",
    "2\u00a0prix demandés",
  ]);
  expect(todosOf({ ...labDashboard.some, leads: 1200 }, OWNER)[4]?.label).toBe("1\u202f200\u00a0demandes sans réponse");
});

test("nothing is listed at zero, for a count the server left out, or for a right not held now (T20)", () => {
  expect(todosOf(labDashboard.nothing, OWNER)).toEqual([]);
  expect(todosOf({ ...labDashboard.some, pickups: null, held: null }, OWNER).map((one) => one.kind)).toEqual([
    "questions",
    "stock",
    "leads",
    "offers",
    "prices",
    "asked",
  ]);
  // Counts kept from before the role changed: only what the role may act on now.
  expect(todosOf(labDashboard.some, MANAGER).map((one) => one.kind)).toEqual([
    "questions",
    "stock",
    "leads",
    "offers",
    "prices",
    "asked",
  ]);
  expect(todosOf(labDashboard.some, ["answer_requests"]).map((one) => one.kind)).toEqual(["leads", "offers"]);
  // Mon Bro's question reaches whoever may read a case there: who follows the money too, and never the counter alone.
  expect(todosOf(labDashboard.some, ["view_settlements"]).map((one) => one.kind)).toEqual(["questions"]);
  expect(todosOf(labDashboard.some, ["confirm_pickups"]).map((one) => one.kind)).toEqual(["pickups", "held"]);
});

test("a count missing for a right held now is unread, never a zero (T20)", () => {
  expect(someUnread(labDashboard.nothing, OWNER)).toBe(false);
  // Kept as a manager, read as the counter's too.
  const manager = { ...labDashboard.nothing, pickups: null, held: null };
  expect(someUnread(manager, MANAGER)).toBe(false);
  expect(someUnread(manager, OWNER)).toBe(true);
  // The prices to confirm are left out while the shop's prices reach no buyer: that's no count to wait
  // for, in an answer as in a copy kept from before they existed.
  expect(someUnread({ ...labDashboard.nothing, prices: null, asked: null }, OWNER)).toBe(false);
  // Nor are Mon Bro's questions one, until every server counts them.
  expect(someUnread({ ...labDashboard.nothing, questions: null }, OWNER)).toBe(false);
  expect(todosOf({ ...labDashboard.some, questions: null }, OWNER).map((one) => one.kind)).not.toContain("questions");
  expect(todosOf({ ...labDashboard.some, prices: null }, OWNER).map((one) => one.kind)).not.toContain("prices");
});

test("the counter's view is for someone whose only task there is the counter; who only follows the money finds the way to it; a role with neither reads nothing", () => {
  expect(homeViewOf(["confirm_pickups"])).toBe("counter");
  expect(homeViewOf(["confirm_pickups", "view_settlements"])).toBe("counter");
  expect(homeViewOf(OWNER)).toBe("dashboard");
  expect(homeViewOf(MANAGER)).toBe("dashboard");
  expect(homeViewOf(["answer_requests", "confirm_pickups"])).toBe("dashboard");
  expect(homeViewOf(["view_settlements"])).toBe("money");
  expect(homeViewOf([])).toBe("none");
  // F12's line names pickups, exceptions and requests: true only for someone who reads all three.
  expect(readsEverything(OWNER)).toBe(true);
  expect(readsEverything(MANAGER)).toBe(false);
  expect(readsEverything(["answer_requests"])).toBe(false);
  // The line doesn't name the prices.
  expect(readsEverything(OWNER.filter((one) => one !== "confirm_prices"))).toBe(true);
});

test("a count the server leaves out is kept as none, never as zero, and nothing else is kept (T9, T20)", () => {
  const branch = {
    id: "brn_1",
    merchant_id: "mer_1",
    name: "Maison Awa",
    zone: { id: "z_1", name: "Gounghin" },
  };
  const answer = { branch, pickups_due: 0, on_hold: 2, server_time: "2026-12-02T08:40:00Z", buyer: "x" };
  expect(shopCounts(answer)).toEqual({
    pickups: 0,
    held: 2,
    stock: null,
    leads: null,
    offers: null,
    prices: null,
    asked: null,
    questions: null,
    serverTime: "2026-12-02T08:40:00Z",
  });
});
