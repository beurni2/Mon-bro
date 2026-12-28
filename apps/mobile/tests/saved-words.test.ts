// What Favoris and « Mes économies » say (src/saved/savedWords.ts; Stage 3, slice 9): each favourite as it is
// at the server's time (T2), and a saving only where it's proved (T45).
import { labSaved } from "../fixtures/lab.ts";
import type { Favourite, Saving } from "../src/api/saved.ts";
import { tb } from "../src/copy/index.ts";
import { favouriteViewOf, savingViewOf, totalOf } from "../src/saved/savedWords.ts";

const now = Date.parse(labSaved.now);
const plain = (text: string | null | undefined) => text?.replace(/\s/gu, " ");
const [rice, , shop] = labSaved.favourites as Favourite[];
const [proved, bare] = labSaved.savings as Saving[];

if (!rice || !shop || !proved || !bare) throw new Error("the Lab's favourites and purchases");

test("a pack's line is its prices until the first of them ends; then the lowest's own, or none (T2)", () => {
  if (rice.type !== "pack") throw new Error("a pack");
  const line = (at: string) => plain(favouriteViewOf(rice, Date.parse(at), true).line);
  expect(line(labSaved.now)).toBe("3 boutiques · dès 14 000 F");
  // One of the three has ended: how many are left isn't known, the lowest still counts.
  expect(line("2026-12-05T08:05:00.000Z")).toBe("Dès 14 000 F");
  expect(line("2026-12-05T08:09:59.999Z")).toBe("Dès 14 000 F");
  // The other two may still count: « aucun » isn't known until the server is read again.
  expect(line("2026-12-05T08:10:00.000Z")).toBe(tb("daily.outdated"));
  // Read again: none.
  const none = { ...rice, pack: { entry: rice.pack.entry, shops: 0, lowest: null } };
  expect(favouriteViewOf(none, now, true).line).toBe(tb("daily.none"));
  expect(favouriteViewOf(none, now, false).line).toBe(tb("daily.outdated"));
});

test("a pack no longer followed shows no price, whatever was read with it (CAT-07)", () => {
  if (rice.type !== "pack") throw new Error("a pack");
  expect(favouriteViewOf({ ...rice, followed: false }, now, true).line).toBe(tb("ask.notFollowed"));
});

test("a shop names its zone, and says so once it welcomes nobody (T4, FQ42)", () => {
  if (shop.type !== "shop") throw new Error("a shop");
  const open = favouriteViewOf(shop, now, true);
  expect([open.title, open.line, open.kept]).toEqual(["Maison Awa · Gounghin", null, true]);
  const closed = favouriteViewOf({ ...shop, closed: true, keptAs: null }, now, true);
  expect([closed.line, closed.kept]).toEqual(["Boutique indisponible", false]);
  expect(closed.spoken).toBe("Maison Awa · Gounghin. Boutique indisponible");
});

test("a saving names its reference; without one it claims nothing; the year is said once it's another (T45, D11)", () => {
  const view = savingViewOf(proved, labSaved.now);
  expect(plain(view.reference?.shop.text)).toBe("14 300 F CFA · Alimentation Wend · Pissy");
  expect(plain(view.saved?.text)).toBe("500 F CFA économisés");
  expect(plain(view.day.text)).toBe("3 décembre");
  expect(plain(savingViewOf(proved, "2027-01-02T09:00:00.000Z").day.text)).toBe("3 décembre 2026");
  const without = savingViewOf(bare, labSaved.now);
  expect([without.reference, without.saved]).toEqual([null, null]);
  if (!proved.reference) throw new Error("a reference");
  const even = { ...proved, paid: 14_300, reference: { ...proved.reference, saved: 0 } };
  expect(savingViewOf(even, labSaved.now).saved).toBeNull();
  expect(plain(totalOf(500).text)).toBe("500 F CFA");
});

test("money given back since says how much, a part as the whole, and no saving any more (A13)", () => {
  expect(savingViewOf(proved, labSaved.now).givenBack).toBeNull();
  const [part, kept] = labSaved.givenBack.map((one) => savingViewOf(one, labSaved.now));
  expect(plain(part?.givenBack?.text)).toBe("1 000 F CFA remboursés");
  expect(plain(part?.givenBack?.spoken)).toBe("1000 francs CFA remboursés");
  expect([plain(part?.paid.text), part?.saved]).toEqual(["Payé 13 800 F CFA · Maison Awa · Gounghin", null]);
  // What it's compared with stays: only the saving goes.
  expect(plain(part?.reference?.shop.text)).toBe("14 300 F CFA · Alimentation Wend · Pissy");
  // Another purchase keeps its own.
  expect([kept?.givenBack, plain(kept?.saved?.text)]).toEqual([null, "500 F CFA économisés"]);
});
