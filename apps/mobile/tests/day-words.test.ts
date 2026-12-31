// Le Prix du Jour's words for a buyer (src/daily/dayWords.ts; Stage 3, slice 4a): what a pack's line and a
// shop's price say, the count and the range of the prices that count at the server's time (T2, A06), and
// what finds a pack.
import type { DayComparison, DayPack, DayPrice } from "../src/api/daily.ts";
import type { BuyerEntry } from "../src/api/requests.ts";
import {
  counts,
  endsOfPacks,
  findPacks,
  homePackViewOf,
  packViewOf,
  pastOf,
  pricesViewOf,
  shopProductsOf,
  zonesText,
} from "../src/daily/dayWords.ts";

const NOW = Date.parse("2026-12-09T09:00:00.000Z");
const DAY = 86_400_000;
const plain = (text: string | undefined) => (text ?? "").replace(/\s+/gu, " ");

const entry = (title: string, more: Partial<BuyerEntry> = {}): BuyerEntry =>
  ({ id: "var_riz", kind: "variant", title, attributes: [], ...more }) as BuyerEntry;
const RIZ = entry("Riz parfumé · Marque du Marché · sac de 25 kg");

const price = (shop: string, amount: number, confirmedAt: string, more: Partial<DayPrice> = {}): DayPrice => ({
  id: `qte_${shop}`,
  version: 1,
  shop: { publicId: shop.toLowerCase(), name: shop, zoneId: "zon_gounghin", zone: "Gounghin" },
  amount,
  confirmedAt,
  expiresAt: new Date(Date.parse(confirmedAt) + DAY).toISOString(),
  reservable: false,
  ...more,
});
const comparison = (prices: DayPrice[], more: Partial<DayComparison> = {}): DayComparison => ({
  entry: RIZ,
  followed: true,
  mergedInto: null,
  shops: prices.length,
  highest: prices.at(-1)?.amount ?? null,
  prices,
  serverTime: new Date(NOW).toISOString(),
  ...more,
});
const pack = (shops: number, lowest: DayPrice | null, of = RIZ): DayPack => ({ entry: of, shops, lowest });

test("a price counts to its last instant, and not at it (T2)", () => {
  const one = price("Awa", 14_500, "2026-12-08T09:00:00.000Z");
  expect(counts(one, NOW - 1)).toBe(true);
  expect(counts(one, NOW)).toBe(false);
});

test("a pack's line: how many shops and from what price, one shop's own price, none, and one to read again", () => {
  const today = price("Awa", 14_000, "2026-12-09T08:40:00.000Z");
  const says = (one: DayPack) => plain(packViewOf(one, NOW).line);
  expect(says(pack(3, today))).toBe("3 boutiques · dès 14 000 F");
  expect(says(pack(1, today))).toBe("1 boutique · 14 000 F");
  expect(says(pack(0, null))).toBe("Aucun prix récent");
  expect(says(pack(3, price("Awa", 14_000, "2026-12-08T09:00:00.000Z")))).toBe("Prix à actualiser");
  expect(plain(packViewOf(pack(3, today), NOW).spoken)).toBe(
    "Riz parfumé · Marque du Marché · sac de 25 kg. 3 boutiques · dès 14000 francs CFA",
  );
});

test("once the first of the prices counted has ended, how many is no longer known: the lowest one stands alone (T2)", () => {
  const today = price("Awa", 14_000, "2026-12-09T08:40:00.000Z");
  const one = (shopsUntil: string) => ({ ...pack(3, today), shopsUntil });
  expect(plain(packViewOf(one("2026-12-09T09:00:00.001Z"), NOW).line)).toBe("3 boutiques · dès 14 000 F");
  const ended = one("2026-12-09T09:00:00.000Z");
  expect(plain(packViewOf(ended, NOW).line)).toBe("Dès 14 000 F");
  expect(plain(packViewOf(ended, NOW).spoken)).toMatch(/\. Dès 14000 francs CFA$/u);
  // The page reads again for it, at that instant.
  expect(endsOfPacks([ended])).toContain("2026-12-09T09:00:00.000Z");
  expect([pastOf([ended], NOW - 1), pastOf([ended], NOW)]).toEqual([0, 1]);
});

test("on Accueil a pack also says when its lowest price was confirmed, heard with the full date (T4), and never of one past its hour", () => {
  const today = price("Awa", 14_000, "2026-12-09T08:40:00.000Z");
  const several = homePackViewOf(pack(3, today), NOW);
  expect(plain(several.line)).toBe("3 boutiques · dès 14 000 F");
  expect(plain(several.confirmed ?? "")).toBe("Prix le plus bas confirmé aujourd’hui à 08:40");
  expect(plain(several.spoken)).toMatch(/Prix le plus bas confirmé le mercredi 9 décembre 2026 à 08:40$/u);
  // One shop's price is the lowest of nobody.
  expect(plain(homePackViewOf(pack(1, today), NOW).confirmed ?? "")).toBe("Prix confirmé aujourd’hui à 08:40");
  // On its card, the price alone on its line; a count no longer known isn't said.
  const tile = (shops: number) =>
    Object.values(homePackViewOf(pack(shops, today), NOW).tile ?? {}).map((one) => plain(one ?? ""));
  expect(tile(3)).toEqual(["Dès 14 000 F", "Confirmé aujourd’hui à 08:40", "3 boutiques"]);
  expect(tile(1)).toEqual(["14 000 F", "Confirmé aujourd’hui à 08:40", "1 boutique"]);
  const uncounted = homePackViewOf({ ...pack(3, today), shopsUntil: "2026-12-09T09:00:00.000Z" }, NOW);
  expect([plain(uncounted.tile?.price), uncounted.tile?.shops]).toEqual(["Dès 14 000 F", null]);
  const past = homePackViewOf(pack(3, price("Awa", 14_000, "2026-12-08T09:00:00.000Z")), NOW);
  expect([past.line, past.confirmed, past.tile]).toEqual(["Prix à actualiser", null, null]);
});

test("what a shop sells: those with a price that counts first, each to its last instant; then « Prix à voir en boutique » (B31; T2, T4)", () => {
  const own = (id: string, amount: number, confirmedAt: string) => {
    const { expiresAt } = price("Awa", amount, confirmedAt);
    return { entry: { ...RIZ, id }, price: { id: `prq_${id}`, amount, confirmedAt, expiresAt } };
  };
  const views = shopProductsOf(
    [
      { entry: { ...RIZ, id: "asked" }, price: null },
      own("ended", 9_000, "2026-12-08T09:00:00.000Z"),
      own("a", 14_500, "2026-12-09T08:40:00.000Z"),
    ],
    NOW,
  );
  // `id` is the pack's: its card opens that product at this shop.
  expect(
    views.map(({ id, tile, line }) => [id, plain(tile?.price), plain(tile?.confirmed), tile?.shops, plain(line)]),
  ).toEqual([
    ["a", "14 500 F", "Confirmé aujourd’hui à 08:40", null, "14 500 F CFA"],
    ["asked", "", "", undefined, "Prix à voir en boutique"],
    ["ended", "", "", undefined, "Prix à voir en boutique"],
  ]);
  expect(plain(views[0]?.spoken)).toBe(
    "Riz parfumé · Marque du Marché · sac de 25 kg. 14500 francs CFA. En stock · confirmé le mercredi 9 décembre 2026 à 08:40",
  );
  expect(plain(views[2]?.spoken)).toBe("Riz parfumé · Marque du Marché · sac de 25 kg. Prix à voir en boutique");
});

test("a shop's price names the shop, its zone and when it was confirmed, heard with the full date (T4)", () => {
  const view = pricesViewOf(comparison([price("Awa", 14_500, "2026-12-09T08:40:00.000Z")]), NOW);
  const [row] = view.prices;
  expect(plain(row?.shop)).toBe("Awa · Gounghin");
  expect(plain(row?.amount)).toBe("14 500 F CFA");
  expect(plain(row?.says)).toBe("En stock · confirmé aujourd’hui à 08:40");
  expect(plain(row?.spoken)).toBe(
    "Awa · Gounghin. 14500 francs CFA. En stock · confirmé le mercredi 9 décembre 2026 à 08:40",
  );
  const [old] = pricesViewOf(comparison([price("Awa", 14_500, "2026-12-08T17:05:00.000Z")]), NOW).prices;
  expect(plain(old?.says)).toBe("En stock · confirmé le 8 décembre à 17:05");
});

test("the count and the range are those of the prices shown: one past its last instant leaves all three (A06)", () => {
  const prices = [
    price("Wend", 14_000, "2026-12-08T09:30:00.000Z"),
    price("Awa", 14_500, "2026-12-09T08:40:00.000Z"),
    price("Boutique A", 15_000, "2026-12-09T08:00:00.000Z"),
  ];
  const before = pricesViewOf(comparison(prices), NOW);
  expect(plain(before.summary?.text)).toBe("3 boutiques · 14 000 à 15 000 F CFA");
  expect(plain(before.summary?.spoken)).toBe("3 boutiques, de 14000 francs CFA à 15000 francs CFA");
  expect(before.over).toBe(0);
  const after = pricesViewOf(comparison(prices), NOW + 30 * 60_000);
  expect(after.prices.map((one) => plain(one.shop))).toEqual(["Awa · Gounghin", "Boutique A · Gounghin"]);
  expect(plain(after.summary?.text)).toBe("2 boutiques · 14 500 à 15 000 F CFA");
  expect(after.over).toBe(1);
  const none = pricesViewOf(comparison(prices), NOW + DAY);
  expect(none.summary).toBeNull();
  expect(none.prices).toEqual([]);
});

test("one shop, or several at one price: the amount once", () => {
  const today = "2026-12-09T08:40:00.000Z";
  const summary = (prices: DayPrice[]) => plain(pricesViewOf(comparison(prices), NOW).summary?.text);
  expect(summary([price("Awa", 14_500, today)])).toBe("1 boutique · 14 500 F CFA");
  expect(summary([price("Awa", 14_500, today), price("Wend", 14_500, today)])).toBe("2 boutiques · 14 500 F CFA");
});

test("past the first hundred, the count and the highest are the server's, and it says what's shown", () => {
  const today = "2026-12-09T08:40:00.000Z";
  const hundred = Array.from({ length: 100 }, (_, index) => price(`B${String(index)}`, 14_000 + index, today));
  const view = pricesViewOf(comparison(hundred, { shops: 130, highest: 16_000 }), NOW);
  expect(plain(view.summary?.text)).toBe("130 boutiques · 14 000 à 16 000 F CFA");
  expect(plain(view.capped ?? "")).toBe("Les 100 prix les plus bas sont affichés.");
  // One of those not shown may have ended: neither how many nor the highest is known (T2).
  const until = { shops: 130, highest: 16_000, shopsUntil: new Date(NOW).toISOString() };
  const past = pricesViewOf(comparison(hundred, until), NOW);
  expect(past.summary).toBeNull();
  expect([past.prices.length, plain(past.capped ?? "")]).toEqual([100, "Les 100 prix les plus bas sont affichés."]);
});

test("typing finds a pack by every word, in any order, accents, case and « 25kg » included, a number being that number", () => {
  const riz = pack(0, null);
  const finds = (typed: string, one = riz) => {
    const found = findPacks([one], typed);
    return found.packs.length === 1 && !found.otherFormats;
  };
  for (const typed of ["riz", "RIZ parfume", "25 kg riz", "25kg", "marche", "  "]) expect(finds(typed)).toBe(true);
  for (const typed of ["riz brisé", "50 kg", "5 kg", "riz 2 kg", "huile"]) expect(finds(typed)).toBe(false);
  expect(finds("grain d'or", pack(0, null, entry("Riz brisé", { brand: "Grain d’Or" })))).toBe(true);
  expect(finds("5 l", pack(0, null, entry("Huile · bidon de 1,5 L")))).toBe(false);
});

test("a format nobody follows answers with the product's others, said as such, and nothing else with none", () => {
  const packs = [pack(1, null), pack(0, null, entry("Huile végétale · bidon de 5 L"))];
  expect(findPacks(packs, "riz 5 kg")).toEqual({ packs: [packs[0]], otherFormats: true });
  expect(findPacks(packs, "attiéké 5 kg")).toEqual({ packs: [], otherFormats: false });
  expect(findPacks(packs, "attiéké")).toEqual({ packs: [], otherFormats: false });
});

test("the zones are named up to four, then counted", () => {
  expect(zonesText(["Gounghin"])).toBe("Gounghin");
  expect(zonesText(["Gounghin", "Pissy"])).toBe("Gounghin et Pissy");
  expect(zonesText(["A", "B", "C", "D"])).toBe("A, B, C et D");
  expect(zonesText(["A", "B", "C", "D", "E"])).toBe("A, B, C et 2 autres zones");
});
