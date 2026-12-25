// The alerts' words (Stage 3, slice 8; B25; docs/plans/stage-3-app-alerts.md): what an alert comes to at the
// server's time (T1, T2), and whether a lost change was made (T54).
import { labAlerts } from "../fixtures/lab.ts";
import type { PriceAlert } from "../src/api/alerts.ts";
import { tb } from "../src/copy/index.ts";
import {
  alertsLine,
  alertViewOf,
  endedOf,
  endsOf,
  isAsAsked,
  lowestLine,
  stateOf,
  targetOf,
} from "../src/daily/alertWords.ts";

const plain = (text: string | null | undefined) => (text ?? "").replace(/\s+/gu, " ");
const now = Date.parse(labAlerts.later);
const [hit, oil] = labAlerts.reached as PriceAlert[];
const [paused, over, dropped] = labAlerts.still as PriceAlert[];
if (!hit?.reached || !oil || !paused || !over || !dropped) throw new Error("five alerts, the first one reached");
const priceEnds = Date.parse(hit.reached.expiresAt);
const ends = Date.parse(hit.expiresAt);
const view = (alert: PriceAlert, at = now) => {
  const { target, stands, facts, reached } = alertViewOf(alert, at);
  return [plain(target.text), stands && plain(stands.text), plain(facts.text), reached?.id ?? null];
};

test("an alert says its target, its zones and its end the same way whatever it comes to; its price apart (D9)", () => {
  expect(view(hit)).toEqual(["Prix cible · 13 500 F CFA", null, "Gounghin et Pissy · jusqu’au 1er janvier 2027", "a"]);
  expect(view(paused)).toEqual([
    "Prix cible · 13 500 F CFA",
    "En pause",
    "Gounghin et Pissy · jusqu’au 1er janvier 2027",
    null,
  ]);
  expect(view(over)[1]).toBe("Terminée le 3 décembre");
  expect(view(over)[2]).not.toContain("jusqu’au");
  expect(view(dropped)[1]).toBe("Le Prix du Jour ne suit plus ce produit.");
  expect(plain(alertViewOf(hit, now).facts.spoken)).toMatch(/^Gounghin et Pissy · jusqu’au vendredi 1er janvier 2027/u);
});

test("the price that reached it counts until its last instant, never at it, and never on an alert paused or over (T2, T27)", () => {
  expect(view(hit, priceEnds - 1)[3]).toBe("a");
  expect(view(hit, priceEnds)[3]).toBeNull();
  for (const state of ["paused", "expired", "not_followed"] as const)
    expect([state, view({ ...hit, state })[3]]).toEqual([state, null]);
  expect(view({ ...hit, expiresAt: labAlerts.later })[3]).toBeNull();
});

test("an alert is over at its last instant, in pause or not; one on a pack no longer followed stays so (T1)", () => {
  expect(stateOf(hit, ends - 1)).toBe("active");
  expect(stateOf(hit, ends)).toBe("expired");
  expect(stateOf({ ...hit, state: "paused" }, ends)).toBe("expired");
  expect(stateOf({ ...hit, state: "not_followed" }, ends)).toBe("not_followed");
});

test("the server is read again at each of these ends, and at no other", () => {
  expect(endsOf([hit, oil])).toEqual([hit.expiresAt, hit.reached?.expiresAt, oil.expiresAt]);
  expect(endedOf([hit, over, dropped], now)).toBe(0);
  expect(endedOf([hit, oil], priceEnds)).toBe(1);
});

test("Recherches counts the prices that reached a target, else the alerts", () => {
  const line = (items: PriceAlert[], at = now) => plain(alertsLine({ items }, at));
  expect(line([hit, oil, paused])).toBe("1 prix cible atteint");
  expect(line([hit, { ...hit, id: "alr_2" }])).toBe("2 prix cibles atteints");
  expect(line([hit, oil, paused], priceEnds)).toBe("3 alertes");
  expect(line([oil])).toBe("1 alerte");
});

test("the lowest price under the field has its hour (D10); none is said as on the pack's page", () => {
  const price = { amount: 14_000, confirmedAt: "2026-12-04T08:40:00.000Z" };
  expect(plain(lowestLine(price, now).text)).toBe("Prix le plus bas confirmé aujourd’hui à 08:40 · 14 000 F CFA");
  expect(plain(lowestLine(price, now + 24 * 3_600_000).text)).toContain("confirmé le 4 décembre à 08:40");
  expect(lowestLine(null, now).text).toBe(tb("daily.none"));
});

test("a target is a whole amount from 1 franc to the contract's most (T32)", () => {
  expect(targetOf("13500")).toEqual({ amount: 13_500 });
  expect(targetOf("1")).toEqual({ amount: 1 });
  expect(targetOf("1000000000")).toEqual({ amount: 1_000_000_000 });
  for (const typed of ["", "0", "13,5", "1000000001", "abc"])
    expect([typed, "error" in targetOf(typed)]).toEqual([typed, true]);
});

test("a change whose answer was lost was made only if the alert reads as asked, in a newer version (T54)", () => {
  const read = (change: Partial<PriceAlert>): PriceAlert => ({ ...hit, version: hit.version + 1, ...change });
  const zones = [...hit.zones].reverse();
  const ids = hit.zones
    .map((zone) => zone.id)
    .sort()
    .join(",");
  const later = new Date(ends + 1_000).toISOString();
  const cases: [string, boolean][] = [
    ["the target", isAsAsked(hit, { target: 13_000 }, read({ target: 13_000 }), now)],
    ["the zones, in any order", isAsAsked(hit, { zones: ids }, read({ zones }), now)],
    ["a pause", isAsAsked(hit, { paused: true }, read({ state: "paused" }), now)],
    ["taken up again", isAsAsked(paused, { paused: false }, read({}), now)],
    [
      "30 days more",
      isAsAsked(over, { renew: true }, { ...read({}), version: over.version + 1, expiresAt: later }, now),
    ],
  ];
  expect(cases.filter(([, made]) => !made)).toEqual([]);
  const not: [string, boolean][] = [
    ["the same version", isAsAsked(hit, { target: hit.target }, hit, now)],
    ["another target", isAsAsked(hit, { target: 13_000 }, read({ target: 12_000 }), now)],
    ["other zones", isAsAsked(hit, { zones: ids }, read({ zones: zones.slice(1) }), now)],
    ["still watching", isAsAsked(hit, { paused: true }, read({}), now)],
    [
      "the target, but paused elsewhere",
      isAsAsked(hit, { target: 13_000, paused: false }, read({ target: 13_000, state: "paused" }), now),
    ],
    ["still over", isAsAsked(over, { renew: true }, { ...over, version: over.version + 1 }, now)],
  ];
  expect(not.filter(([, made]) => made)).toEqual([]);
});
