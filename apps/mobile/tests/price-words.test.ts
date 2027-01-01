// M08's words and rules, a line at a time (src/pro/priceWords.ts; docs/plans/stage-3-shop-prices.md):
// where a line stands at the server's time, what may be ticked, what comes first and what is said.
import type { OwnPrice } from "../src/api/prices.ts";
import {
  byNeed,
  confirmWord,
  mayTick,
  preselected,
  priceLineOf,
  priceStateOf,
  resultWords,
  sameAgain,
  untilWords,
  wayOf,
} from "../src/pro/priceWords.ts";

const END = "2026-12-24T18:00:00Z";
const at = (iso: string) => Date.parse(iso);
const NOON = at("2026-12-24T12:00:00Z");
const plain = (text: string | undefined) => text?.replace(/[\u00a0\u202f]/gu, " ");

const price = (fields: Partial<OwnPrice> = {}, id = "v-1"): OwnPrice => ({
  variant: { id, title: "Riz brisé · sac de 50 kg", attributes: [] },
  version: 3,
  last: { availability: "in_stock", amount: 32_000, expiresAt: END },
  ...fields,
});

/** A product never priced here. */
const never = (reason: OwnPrice["reason"], id = "v-1"): OwnPrice => ({
  variant: { id, title: "Riz brisé · sac de 50 kg", attributes: [] },
  version: 0,
  ...(reason === undefined ? {} : { reason }),
});

test("a price counts to its last instant and not at it, whatever the answer kept says (T2)", () => {
  expect(priceStateOf(price(), at(END) - 1)).toBe("shown");
  expect(priceStateOf(price(), at(END))).toBe("expired");
  // The server had ended it already: the phone's reckoning of its time never brings it back.
  expect(priceStateOf(price({ reason: "expired" }), at(END) - 60_000)).toBe("expired");
  expect(priceStateOf(price({ reason: "no_free_unit" }), at(END) - 1)).toBe("noUnit");
  expect(priceStateOf(price({ reason: "no_free_unit" }), at(END))).toBe("expired");
});

test("one state for each line, the first that has to be settled", () => {
  const states: [Partial<OwnPrice>, string, boolean, string][] = [
    [{ reason: "product_unavailable" }, "inProducts", false, "products"],
    [
      { last: { availability: "unavailable", amount: 32_000, expiresAt: END }, reason: "unavailable" },
      "unavailable",
      false,
      "edit",
    ],
    [{ withdrawn: "different_amount", reason: "withdrawn" }, "withdrawn", false, "edit"],
    [{ reason: "expired" }, "expired", true, "edit"],
    [{ reason: "no_free_unit" }, "noUnit", true, "edit"],
    [{}, "shown", true, "edit"],
  ];
  for (const [fields, state, ticked, way] of states) {
    const got = priceStateOf(price(fields), NOON);
    expect([got, mayTick(got), wayOf(got)]).toEqual([state, ticked, way]);
  }
  const first = priceStateOf(never("never_priced"), NOON);
  expect([first, mayTick(first), wayOf(first)]).toEqual(["never", false, "add"]);
  // Out of stock in Mes produits comes before all the rest: it's what keeps the price from counting. With no
  // price, the line speaks of none.
  expect(priceStateOf(never("product_unavailable"), NOON)).toBe("inProducts");
  expect(priceLineOf(never("product_unavailable"), NOON)).toMatchObject({
    price: "Aucun prix",
    says: "Stock épuisé.",
  });
  expect(plain(priceLineOf(price({ reason: "product_unavailable" }), NOON).says)).toBe(
    "Stock épuisé : les acheteurs ne voient pas ce prix.",
  );
});

test("the times are the branch's, by day: today, tomorrow, or the date when no such day fits (T48)", () => {
  const until = (end: string, now: string) => plain(untilWords(end, Date.parse(now)));
  expect(until("2026-12-24T18:00:00Z", "2026-12-24T12:00:00Z")).toBe("visible jusqu’à aujourd’hui à 18 h");
  expect(until("2026-12-25T08:10:00Z", "2026-12-24T12:00:00Z")).toBe("visible jusqu’à demain à 08:10");
  expect(until("2026-12-25T00:00:00Z", "2026-12-24T23:59:00Z")).toBe("visible jusqu’à demain à 0 h");
});

test("a price shown to buyers says nothing under it, one past its 24 hours « Prix expiré » (ADR-108); a screen reader hears until when", () => {
  expect(priceLineOf(price(), NOON).says).toBeUndefined();
  expect(priceLineOf(price({ reason: "expired" }), NOON).says).toBe("Prix expiré");
  expect(priceLineOf(price({ reason: "expired" }), NOON).spoken).toContain("prix expiré le");
});

test("what confirming again settles is ticked as the page opens, those to see to first, fifty at most (ADR-108)", () => {
  const lines = [
    price({}, "shown"),
    price({ reason: "expired" }, "expired"),
    price({ withdrawn: "unavailable", reason: "withdrawn" }, "withdrawn"),
    price({ reason: "product_unavailable" }, "products"),
    never("never_priced", "never"),
  ];
  expect([...preselected(lines, new Map(), NOON).keys()]).toEqual(["expired", "shown"]);
  const { version } = price({}, "shown");
  expect([...preselected(lines, new Map([["shown", version]]), NOON).keys()]).toEqual(["expired"]);
  // Changed since it was unticked: it's another price.
  expect([...preselected(lines, new Map([["shown", version + 1]]), NOON).keys()]).toEqual(["expired", "shown"]);
  const many = Array.from({ length: 53 }, (_, n) => price({ reason: "expired" }, `p${String(n)}`));
  expect(preselected(many, new Map(), NOON).size).toBe(50);
});

/** Confirmed that many days before noon: it ended 24 hours later (T2). */
const confirmed = (days: number, id: string) =>
  price(
    {
      reason: "expired",
      last: {
        availability: "in_stock",
        amount: 32_000,
        expiresAt: new Date(NOON - (days - 1) * 24 * 60 * 60 * 1000).toISOString(),
      },
    },
    id,
  );

test("a price confirmed more than seven days ago isn't ticked for the shop, which may tick it (FQ172)", () => {
  const lines = [confirmed(7.001, "old"), confirmed(7, "week"), confirmed(2, "recent"), price({}, "shown")];
  expect([...preselected(lines, new Map(), NOON).keys()]).toEqual(["week", "recent", "shown"]);
  expect(mayTick(priceStateOf(confirmed(40, "old"), NOON))).toBe(true);
  // What's ticked is at the top: the old one comes after the prices buyers see, before what ticking wouldn't settle.
  const rest = [never("never_priced", "never"), price({ reason: "product_unavailable" }, "products")];
  expect(byNeed([...rest, ...lines], NOON)).toEqual(["week", "recent", "shown", "old", "products", "never"]);
});

test("a price that ended before today says since which day (FQ172, T4)", () => {
  const says = (one: OwnPrice) => plain(priceLineOf(one, NOON).says);
  expect(says(confirmed(1.25, "today"))).toBe("Prix expiré");
  expect(says(confirmed(2, "yesterday"))).toBe("Prix expiré depuis le 23 décembre");
  expect(says(confirmed(41, "november"))).toBe("Prix expiré depuis le 14 novembre");
});

test("while none of the shop's prices reaches buyers, no line says until when they see it", () => {
  expect(priceLineOf(price(), NOON, true).says).toBe("En stock");
  expect(priceLineOf(price({ reason: "expired" }), NOON, true).says).toBe("En stock");
});

test("a line is read whole by a screen reader: product, amount, then its full date", () => {
  expect(plain(priceLineOf(price(), NOON).spoken)).toBe(
    "Riz brisé · sac de 50 kg, 32000 francs CFA, En stock, visible jusqu’au jeudi 24 décembre 2026 à 18 h",
  );
});

test("what's to settle comes first, then what buyers see, the soonest over first; the server's order within each", () => {
  const until = (expiresAt: string) => ({ last: { availability: "in_stock" as const, amount: 32_000, expiresAt } });
  const lines = [
    never("never_priced", "never"),
    price(until("2026-12-25T09:00:00Z"), "shown-later"),
    price({}, "shown-1"),
    price({ reason: "product_unavailable" }, "products"),
    price({ reason: "expired" }, "expired"),
    price({}, "shown-2"),
    price({ withdrawn: "unavailable", reason: "withdrawn" }, "withdrawn"),
  ];
  expect(byNeed(lines, NOON)).toEqual([
    "expired",
    "withdrawn",
    "shown-1",
    "shown-2",
    "shown-later",
    "products",
    "never",
  ]);
});

test("the button and the outcome count in the singular and the plural", () => {
  expect([0, 1, 2].map((count) => plain(confirmWord(count)))).toEqual([
    "Confirmer mes prix",
    "Confirmer ce prix",
    "Confirmer les 2 prix",
  ]);
  expect(plain(resultWords(1, 0, []))).toBe("1 prix confirmé.");
  expect(plain(resultWords(2, 1, []))).toBe("2 prix confirmés. 1 prix reste à vérifier.");
  expect(plain(resultWords(0, 2, []))).toBe("2 prix restent à vérifier.");
});

test("a price confirmed again goes as it stands: in stock, its amount, the version read (T2)", () => {
  expect(sameAgain(price())).toEqual({
    availability: "in_stock",
    variant_id: "v-1",
    expected_version: 3,
    amount_xof: 32_000,
  });
});
