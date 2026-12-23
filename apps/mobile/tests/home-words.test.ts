// M04's words (slice 8d; docs/plans/stage-2-app-dashboard.md): « À traiter » from the branch's counts,
// in the spec's order (KD11), each only above zero and only for a right held now (T20); which view a
// role reads; F12's time of the last refresh, by the server's clock (T1, T4).
import { labDashboard } from "../fixtures/lab.ts";
import { shopCounts } from "../src/api/dashboard.ts";
import { countsReadAt, homeViewOf, readsEverything, someUnread, todosOf } from "../src/pro/homeWords.ts";

const OWNER = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "confirm_pickups"];
const MANAGER = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"];

test("« À traiter » names what waits and how many: the pickups, what to check, then the requests (KD11)", () => {
  const todos = todosOf(labDashboard.some, OWNER);
  expect(todos.map((one) => one.kind)).toEqual(["pickups", "held", "stock", "leads", "offers"]);
  // No-break spaces: at 200 % text the count goes to the next line with its last word, never alone.
  expect(todos.map((one) => one.label)).toEqual([
    "Retraits en attente\u00a0·\u00a02",
    "Ventes contestées\u00a0·\u00a01",
    "Exceptions à vérifier\u00a0·\u00a01",
    "Demandes sans réponse\u00a0·\u00a03",
    "Offres à reconfirmer\u00a0·\u00a01",
  ]);
  expect(todos[0]?.spoken).toBe("Retraits en attente, 2");
  expect(todosOf({ ...labDashboard.some, leads: 1200 }, OWNER)[3]?.label).toBe(
    "Demandes sans réponse\u00a0·\u00a01\u202f200",
  );
});

test("nothing is listed at zero, for a count the server left out, or for a right not held now (T20)", () => {
  expect(todosOf(labDashboard.nothing, OWNER)).toEqual([]);
  expect(todosOf({ ...labDashboard.some, pickups: null, held: null }, OWNER).map((one) => one.kind)).toEqual([
    "stock",
    "leads",
    "offers",
  ]);
  // Counts kept from before the role changed: only what the role may act on now.
  expect(todosOf(labDashboard.some, MANAGER).map((one) => one.kind)).toEqual(["stock", "leads", "offers"]);
  expect(todosOf(labDashboard.some, ["answer_requests"]).map((one) => one.kind)).toEqual(["leads", "offers"]);
  expect(todosOf(labDashboard.some, ["view_settlements"])).toEqual([]);
});

test("a count missing for a right held now is unread, never a zero (T20)", () => {
  expect(someUnread(labDashboard.nothing, OWNER)).toBe(false);
  // Kept as a manager, read as the counter's too.
  const manager = { ...labDashboard.nothing, pickups: null, held: null };
  expect(someUnread(manager, MANAGER)).toBe(false);
  expect(someUnread(manager, OWNER)).toBe(true);
});

test("the counter's view is for someone whose only task there is the counter; a role with neither reads nothing", () => {
  expect(homeViewOf(["confirm_pickups"])).toBe("counter");
  expect(homeViewOf(["confirm_pickups", "view_settlements"])).toBe("counter");
  expect(homeViewOf(OWNER)).toBe("dashboard");
  expect(homeViewOf(MANAGER)).toBe("dashboard");
  expect(homeViewOf(["answer_requests", "confirm_pickups"])).toBe("dashboard");
  expect(homeViewOf(["view_settlements"])).toBe("none");
  expect(homeViewOf([])).toBe("none");
  // F12's line names pickups, exceptions and requests: true only for someone who reads all three.
  expect(readsEverything(OWNER)).toBe(true);
  expect(readsEverything(MANAGER)).toBe(false);
  expect(readsEverything(["answer_requests"])).toBe(false);
});

test("F12's last refresh, by the server's time, heard in full (T1, T4)", () => {
  expect(countsReadAt("2026-12-02T08:40:00.000Z")).toEqual({
    text: "Dernière actualisation · 2\u00a0décembre à 08:40",
    spoken: "Dernière actualisation · mercredi 2\u00a0décembre\u00a02026 à 08:40",
  });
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
    serverTime: "2026-12-02T08:40:00Z",
  });
});
