// M13 as a shop uses it (Stage 6, slice 7; ux §16; spec §10, §18; docs/plans/stage-6-app-editor.md), over Expo Router's
// testing library and the fake API's plan desk (tests/fake-api.ts), which checks a plan as the contract says:
// - who may, and why not yet; the product chosen from Offres, or already known from Mes produits;
// - the two pages: each says what's wrong on it, on its field, and lets go of nothing wrong; the last shows the
//   server's own reading, and « Publier » sends the hash that names it (T31, T54);
// - what moved between the check and « Publier », the last pieces among it (T23, A09): nothing is published, and it's said;
// - one key for every try, even after the app was closed (T54);
// - the draft on the phone: its branch's, its session's, never in the cache (T9, T20, T52).
import { dehydrate } from "@tanstack/react-query";
import { formatAmount } from "@monbro/domain/format";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, TextInput } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import { changePlan, forgetPlans } from "../src/pro/planDrafts.ts";
import {
  addGrant,
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  pissy,
  pressBack,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  stockAt,
  TV,
  TCL,
  world,
  type Entry,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{
  __items: Map<string, string>;
  getItemAsync: jest.Mock<Promise<string | null>, [string]>;
  setItemAsync: jest.Mock<Promise<void>, [string, string]>;
}>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  forgetDrafts();
  forgetPlans();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const NOTE = "mb.pro.plans.v1";
const FAN: Entry = { ...TCL, id: "var_ventilateur", title: "Ventilateur sur pied 16 pouces", attributes: [] };
const PRODUCT = `bpr_1_${FAN.id}`;
const CHECKS = `/v1/branches/${BRANCH}/campaign-previews`;
const PLANS = `/v1/branches/${BRANCH}/campaigns`;
const OPEN_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const settle = (ms = 700) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(testID: string, text: string) {
  await fireEvent.changeText(screen.getByTestId(testID), text);
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const spoken = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
const says = (words: string) => screen.queryAllByText(words).length;

/** Boutique A in Gounghin (and Pissy), approved, open but on Sundays, with 38 fans in stock. */
function boutique(more: { zones?: (typeof gounghin)[]; free?: number } = {}) {
  const merchant = addMerchant("Boutique A", more.zones ?? [gounghin], "approved");
  const branch = world.branches.get(BRANCH);
  if (branch) branch.hours = OPEN_DAYS.map((day) => ({ day, opens: "08:00", closes: "18:00" }));
  registered(BRANCH, FAN, { availability: "available" });
  stockAt(BRANCH, { id: FAN.id, label: FAN.title } as never, { on_hand: more.free ?? 38 });
  return merchant;
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}
const from = (page: string) => `/pro/produits/creer/${page}?produit=${PRODUCT}`;

async function pieces() {
  await type("plan-places", "30");
}
/** The prices and the deposit typed, on the same page. */
async function priced() {
  // A plan starts from its first piece.
  expect(screen.getByTestId("plan-from-1")).toHaveTextContent("À partir de 1");
  expect(screen.getByTestId("plan-price-1").props.accessibilityLabel).toMatch(/^Prix à partir d’une pièce/u);
  await type("plan-price-1", "15000");
  await type("plan-from-2", "10");
  await type("plan-price-2", "13500");
  await press("plan-add-price");
  await type("plan-from-3", "30");
  await type("plan-price-3", "10000");
  await press("plan-upfront-deposit");
  await type("plan-deposit", "3000");
}
async function prices() {
  await priced();
  await press("plan-next");
}
async function days() {
  await press("plan-warranty");
  await press("plan-warranty-12");
  await press("plan-end-day");
  await press("plan-end-day-2026-12-11");
  await type("plan-end-time", "18 h");
  await settle();
}
/** The whole plan written, on its last page. */
async function written(first = from("pieces")) {
  await open(first);
  await pieces();
  await prices();
  await days();
  expect(screen.getByTestId("plan-edition")).toBeTruthy();
}
const TERMS = {
  places: 30,
  max_each: 1,
  warranty_months: 12,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 10, unit_xof: 13_500 },
    { from: 30, unit_xof: 10_000 },
  ],
  upfront: "deposit",
  deposit_xof: 3_000,
  closes_at: "2026-12-11T18:00:00Z",
  pickup_from: "2026-12-12",
  pickup_until: "2026-12-18",
};

const note = () =>
  JSON.parse(SecureStore.__items.get(NOTE) ?? "null") as {
    tag: string;
    drafts: Record<string, { fields: Record<string, unknown>; sent: { key: string; hash: string } | null }>;
  } | null;
const draft = () => note()?.drafts[`${BRANCH} ${PRODUCT}`];

test("from Offres: the product, two pages, and the plan is published as it was read (T31, T54)", async () => {
  boutique();
  await open("/pro/produits?vue=plans");
  await press("offers-new-plan");
  expect(screen).toHavePathname("/pro/produits/creer");
  await press(`plan-product-${PRODUCT}`);
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(says("38 libres en stock")).toBe(1);
  // One each, unless the shop says more; and no minimum is asked for any more (ADR-098).
  expect(screen.getByTestId("plan-each").props.value).toBe("1");
  expect(screen.getByTestId("plan-each").props.accessibilityLabel).toMatch(/^Maximum par acheteur/u);
  expect(screen.queryByTestId("plan-minimum")).toBeNull();
  await pieces();
  await prices();
  expect(screen).toHavePathname("/pro/produits/creer/publier");
  expect(screen.queryByTestId("plan-edition")).toBeNull();
  await days();
  // What buyers will read, in the server's figures.
  expect(screen.queryByTestId("plan-start")).toBeNull();
  expect(spoken("plan-range")).toBe("Prix de départ : 15000 francs CFA. Peut encore baisser à 10000 francs CFA.");
  expect(spoken("plan-upfront")).toBe("Acompte, 3000 francs CFA");
  expect(screen.queryByTestId("plan-fees")).toBeNull();
  expect(says(tp("plans.publish.cancel"))).toBe(1);
  expect(says("30 pièces, 1 par acheteur")).toBe(1);
  expect(says(tp("plans.publish.atOnce"))).toBe(1);
  // The shop it's published for, by name, over the button that can't be undone (T20, ADR-067).
  expect(screen.getByTestId("plan-locked")).toHaveTextContent("Boutique A · Gounghin · ne se modifie plus après");
  expect(screen.getByText(/^Retrait du 12 décembre au 18 décembre à 18 h$/u)).toBeTruthy();
  expect(spoken("plan-yield")).toBe(
    "Au plus bas, 10000 francs CFA par pièce : 3000 francs CFA versés à la boutique, 7000 francs CFA au comptoir.",
  );
  expect(sent("POST", PLANS)).toHaveLength(0);
  await press("plan-send");
  const [published, ...more] = sent("POST", PLANS);
  expect(more).toHaveLength(0);
  expect(published?.key).toBeTruthy();
  expect(published?.body).toEqual({
    registration_id: PRODUCT,
    terms: TERMS,
    terms_hash: expect.stringMatching(/^[0-9a-f]{64}$/u) as string,
  });
  expect(screen.getByTestId("plan-published")).toBeTruthy();
  expect(says(tp("plans.published.title"))).toBe(1);
  expect(says(tp("plans.published.places", { places: "30" }))).toBe(1);
  expect(SecureStore.__items.has(NOTE)).toBe(false);
  // Back from there doesn't go through the pages again.
  await pressBack();
  await settle();
  expect(screen).toHavePathname("/pro/produits");
});

test("the first price is the starting one: no other is asked for or sent (ADR-106)", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  expect(screen.queryByTestId("plan-starting")).toBeNull();
  await type("plan-price-1", "15000");
  await type("plan-from-2", "10");
  await type("plan-price-2", "13500");
  await press("plan-upfront-deposit");
  await type("plan-deposit", "3000");
  await press("plan-next");
  await days();
  expect(spoken("plan-range")).toBe("Prix de départ : 15000 francs CFA. Peut encore baisser à 13500 francs CFA.");
  await press("plan-send");
  expect((sent("POST", PLANS)[0]?.body as { terms: object }).terms).not.toHaveProperty("starting_xof");
});

test("from Mes produits, the product is known, and its tab keeps the way through", async () => {
  boutique();
  world.entries.push(FAN);
  await open("/pro/produits");
  await press(`products-item-${PRODUCT}`);
  await press("products-plan");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  await pieces();
  await prices();
  await days();
  await press("plan-send");
  // Published, its page has Produits beneath it, on the plans; a tab's press leaves nothing of the editor behind.
  await press("plan-see");
  expect(screen).toHavePathname("/pro/produits/plan");
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen).toHavePathname("/pro/produits");
  await fireEvent.press(screen.getByTestId("tab-boutique"));
  await settle();
  expect(screen).toHavePathname("/pro/boutique");
  await fireEvent.press(screen.getByTestId("tab-produits"));
  await settle();
  expect(screen).toHavePathname("/pro/produits");
});

test("a check never carries a key, and every call names its branch (T20)", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await press("plan-next");
  const checks = sent("POST", CHECKS);
  expect(checks.length).toBeGreaterThan(0);
  for (const one of checks) expect(one.key).toBeUndefined();
  expect(checks.at(-1)?.body).toMatchObject({ registration_id: PRODUCT, terms: { places: 30, max_each: 1 } });
});

test("a check that fails says that what's typed stays on the page", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await prices();
  reply(`POST ${CHECKS}`, ...Array.from({ length: 6 }, () => refusal(503, "UNAVAILABLE")));
  await days();
  await settle(8_000);
  expect(screen.getByTestId("plan-stopped")).toBeTruthy();
  expect(says(tp("stopped.keptUnavailable"))).toBe(1);
  expect(screen.getByTestId("plan-end-time").props.value).toBe("18 h");
});

test("typing asks once it rests, not at each figure", async () => {
  boutique();
  await open(from("pieces"));
  const before = sent("POST", CHECKS).length;
  for (const typed of ["3", "30", "300", "30"]) {
    await type("plan-places", typed);
    await settle(100);
  }
  expect(sent("POST", CHECKS)).toHaveLength(before);
  await settle();
  expect(sent("POST", CHECKS)).toHaveLength(before + 1);
});

test("a page says what's wrong on it once left, on each field, and doesn't let go (T31)", async () => {
  boutique();
  await open(from("pieces"));
  // Nothing is said of an untouched page.
  expect(says(tp("plans.errors.places"))).toBe(0);
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  for (const one of ["places", "upfront"] as const) expect(says(tp(`plans.errors.${one}`))).toBe(1);
  expect(says(tp("plans.errors.price"))).toBe(2);
  await type("plan-places", "60");
  // What was said of a field goes as it changes, before the server says more.
  expect(says(tp("plans.errors.places"))).toBe(0);
  await settle();
  expect(says(tp("plans.errors.stock", { count: "38", zone: "Gounghin" }))).toBe(1);
  await type("plan-places", "38");
  // At once, without waiting for the typing to rest.
  await prices();
  expect(screen).toHavePathname("/pro/produits/creer/publier");
  // The last page says its own once « Publier » is pressed.
  expect(says(tp("plans.errors.warranty"))).toBe(0);
  await press("plan-send");
  expect(says(tp("plans.errors.warranty"))).toBe(1);
  await press("plan-warranty");
  await press("plan-warranty-0");
  expect(says(tp("plans.errors.warranty"))).toBe(0);
});

test("prices: two to four, each lower and for more pieces, and the deposit's own sums (T31; FQ131, FQ132)", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  expect(screen.queryByTestId("plan-remove-price")).toBeNull();
  await press("plan-add-price");
  await press("plan-add-price");
  expect(screen.queryByTestId("plan-add-price")).toBeNull();
  expect(screen.queryByTestId("plan-price-5")).toBeNull();
  await press("plan-remove-price");
  expect(screen.queryByTestId("plan-price-4")).toBeNull();
  await type("plan-price-1", "15000");
  await type("plan-from-2", "20");
  await type("plan-price-2", "15000");
  await type("plan-from-3", "10");
  await type("plan-price-3", "10000");
  await press("plan-upfront-deposit");
  await type("plan-deposit", "2700");
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(says(tp("plans.errors.notFalling", { amount: formatAmount(15_000) }))).toBe(1);
  expect(says(tp("plans.errors.notRising", { count: "20" }))).toBe(1);
  const range = tp("plans.depositRange", {
    least: formatAmount(2_000),
    most: formatAmount(3_000),
    step: formatAmount(500),
  });
  expect(says(range)).toBeGreaterThan(0);
  // Paid in full instead: no deposit is asked for, nor sent.
  await press("plan-upfront-full");
  expect(screen.queryByTestId("plan-deposit")).toBeNull();
  await type("plan-price-2", "13500");
  await type("plan-from-3", "30");
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/publier");
  expect(sent("POST", CHECKS).at(-1)?.body).not.toHaveProperty("terms.deposit_xof");
  await days();
  expect(spoken("plan-upfront")).toBe("À payer maintenant, 15000 francs CFA");
  expect(spoken("plan-yield")).toBe("Au plus bas, 10000 francs CFA par pièce, versés à la boutique.");
});

test("made-up money says so beside the prices, and where the plan is published (T44)", async () => {
  boutique();
  await open(from("pieces"));
  expect(screen.getByTestId("simulated")).toBeTruthy();
  await pieces();
  await prices();
  expect(screen.getByTestId("plan-publish")).toBeTruthy();
  expect(screen.getByTestId("simulated")).toBeTruthy();
});

test("the end and the days to collect: offered from the server's day, the shop's closed day never the last (T1, FQ133)", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await prices();
  expect(screen.queryByTestId("plan-pickup-from")).toBeNull();
  await press("plan-send");
  expect(says(tp("plans.errors.endDay"))).toBe(1);
  expect(says(tp("plans.errors.endTime"))).toBe(1);
  await press("plan-warranty");
  await press("plan-warranty-12");
  await press("plan-end-day");
  expect(screen.queryByTestId("plan-end-day-2026-12-09")).toBeNull();
  expect(screen.queryByTestId("plan-end-day-2026-12-24")).toBeNull();
  await press("plan-end-day-2026-12-10");
  await type("plan-end-time", "7h30");
  await settle();
  // Wednesday 9 at 8:00 on the server: a day at least, so Thursday 10 at 8:00.
  expect(says(tp("plans.errors.endEarliest", { when: "10 décembre à 8 h" }))).toBe(1);
  await type("plan-end-time", "18h");
  await settle();
  expect(screen.getByTestId("plan-edition")).toBeTruthy();
  // The days follow the end by themselves, on one line that opens their two lists.
  expect(spoken("plan-pickup")).toBe("Retrait en boutique, Du 11 décembre au 17 décembre");
  expect(screen.queryByTestId("plan-pickup-until")).toBeNull();
  await press("plan-pickup");
  await press("plan-pickup-until");
  // Sunday 13: closed.
  expect(screen.queryByTestId("plan-pickup-until-2026-12-13")).toBeNull();
  await press("plan-pickup-until-2026-12-14");
  expect(screen.getByText(/^Retrait du 11 décembre au 14 décembre à 18 h$/u)).toBeTruthy();
  // Another end: the days follow it.
  await press("plan-end-day");
  await press("plan-end-day-2026-12-18");
  expect(screen.getByText(/^Retrait du 19 décembre au 25 décembre à 18 h$/u)).toBeTruthy();
});

test("the owner reads which account is paid; a manager, the sums alone (FQ129)", async () => {
  const merchant = boutique();
  world.accounts.set(merchant.id, {
    account: { network: "Réseau A", suffix: "42", state: "verified", given: "2026-12-08T10:00:00.000Z" },
  });
  await written();
  expect(spoken("plan-yield")).toContain("versés sur Réseau A");
  expect(spoken("plan-yield")).toContain("42");
});

test("a manager reads no account, and asks for none", async () => {
  const merchant = boutique();
  const [own] = world.pro.branches;
  addGrant(merchant, "manager");
  if (own) {
    own.roles = ["manager"];
    own.capabilities = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"];
  }
  await written();
  expect(spoken("plan-yield")).toContain("versés à la boutique");
  expect(world.calls.some((one) => one.path.includes("payout-account"))).toBe(false);
});

describe("what moved between the check and « Publier »", () => {
  test("the plan would say something else: nothing is published, and it's read again (T54)", async () => {
    boutique();
    await written();
    world.planDesk.revision = 2;
    await press("plan-send");
    expect(says(tp("plans.publish.changed"))).toBe(1);
    expect(world.planDesk.published).toHaveLength(0);
    expect(draft()?.sent).toBeNull();
    await press("plan-send");
    const [first, second] = sent("POST", PLANS);
    expect(second?.key).not.toBe(first?.key);
    expect(world.planDesk.published).toHaveLength(1);
    expect(screen.getByTestId("plan-published")).toBeTruthy();
  });

  test("what was read before isn't sent again: the page waits for the new reading", async () => {
    boutique();
    await written();
    world.planDesk.revision = 2;
    const wait = held();
    reply(`POST ${CHECKS}`, wait.reply);
    await press("plan-send");
    expect(screen.queryByTestId("plan-edition")).toBeNull();
    await press("plan-send");
    expect(sent("POST", PLANS)).toHaveLength(1);
    await wait.release();
    await settle();
    expect(screen.getByTestId("plan-edition")).toBeTruthy();
    await press("plan-send");
    expect(world.planDesk.published).toHaveLength(1);
  });

  test("the last pieces went: M11's page with the branch's counts, then the pieces to correct (T23, A09)", async () => {
    boutique();
    await written();
    const [line] = world.stock.get(BRANCH) ?? [];
    if (line) line.counts = { on_hand: 38, free: 22, reserved: 16, pooled: 0 };
    await press("plan-send");
    expect(screen.getByTestId("stock-allocation-refused")).toBeTruthy();
    expect(world.planDesk.published).toHaveLength(0);
    await press("stock-allocation-change");
    expect(screen).toHavePathname("/pro/produits/creer/pieces");
    expect(says(tp("plans.errors.stock", { count: "22", zone: "Gounghin" }))).toBe(1);
    expect(screen.getByTestId("plan-places").props.value).toBe("30");
  });

  test("from there, its stock is the article's own page, with its counts", async () => {
    boutique();
    await written();
    const [line] = world.stock.get(BRANCH) ?? [];
    if (line) line.counts = { on_hand: 38, free: 22, reserved: 16, pooled: 0 };
    await press("plan-send");
    await fireEvent.press(screen.getByText(tp("stock.allocSee")));
    await settle();
    expect(screen).toHavePathname("/pro/produits/article");
    expect(screen.getByTestId("stock-counts")).toBeTruthy();
  });

  test("a plan written from the product's page: its stock counted from there, the plan is still beneath, as it was left (ADR-096)", async () => {
    boutique();
    world.variants.push({ ...TV, id: FAN.id, label: FAN.title });
    await written(`/pro/produits/creer/pieces?produit=${PRODUCT}`);
    const [line] = world.stock.get(BRANCH) ?? [];
    if (line) line.counts = { on_hand: 38, free: 22, reserved: 16, pooled: 0 };
    await press("plan-send");
    await fireEvent.press(screen.getByText(tp("stock.allocSee")));
    await settle();
    await press("stock-count");
    await settle();
    expect(screen).toHavePathname("/pro/produits/comptage");
    await fireEvent.changeText(screen.getByTestId("stock-counted"), "60");
    await press("stock-count-save");
    await settle();
    expect(screen).toHavePathname("/pro/produits/article");
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    expect(draft()?.fields.places).toBe("30");
  });

  test("a server that can't say yet whether the shop may publish: it's said, and what's read of the shop stays", async () => {
    boutique();
    const READY = `/v1/branches/${BRANCH}/campaign-readiness`;
    reply(`GET ${READY}`, ...Array.from({ length: 3 }, () => refusal(404, "NOT_FOUND")));
    await open("/pro/produits/creer");
    await settle(8_000);
    expect(says(tp("stopped.unavailableTitle"))).toBeGreaterThan(0);
    expect(queryClient.getQueryData(keys.branch(BRANCH, "products"))).toBeDefined();
  });

  test("the shop may not any more: it reads why, and the draft stays", async () => {
    boutique();
    await written();
    world.planDesk.status = "suspended";
    await press("plan-send");
    expect(screen.getByTestId("plan-waits-suspended")).toBeTruthy();
    expect(draft()?.fields.places).toBe("30");
    expect(draft()?.sent).toBeNull();
  });
});

describe("a publication nobody answered (T54)", () => {
  test("the same key and the same terms go again, and only them; the plan is published once", async () => {
    boutique();
    await written();
    // The server took it, and the answer was lost.
    reply(`POST ${PLANS}`, (next) => {
      next();
      return Promise.reject(new Error("offline"));
    });
    await press("plan-send");
    expect(screen.getByTestId("plan-held")).toBeTruthy();
    expect(screen.queryByTestId("plan-end-time")).toBeNull();
    expect(screen.queryByTestId("plan-edition")).toBeNull();
    const checks = sent("POST", CHECKS).length;
    // Whatever the shop became since, the same thing is asked.
    world.planDesk.revision = 5;
    await press("plan-send");
    const [first, second] = sent("POST", PLANS);
    expect([second?.key, second?.body]).toEqual([first?.key, first?.body]);
    expect(world.planDesk.published).toHaveLength(1);
    expect(screen.getByTestId("plan-published")).toBeTruthy();
    expect(sent("POST", CHECKS)).toHaveLength(checks);
  });

  test("after the app was closed too: every page leads to it", async () => {
    boutique();
    await written();
    reply(`POST ${PLANS}`, new Error("offline"));
    await press("plan-send");
    const kept = draft()?.sent;
    expect(kept?.key).toBe(sent("POST", PLANS)[0]?.key);
    await screen.unmount();
    forgetPlans();
    queryClient.clear();
    await open(from("pieces"));
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    expect(screen.getByTestId("plan-held")).toBeTruthy();
    await press("plan-send");
    const calls = sent("POST", PLANS);
    expect(calls.map((one) => one.key)).toEqual([kept?.key, kept?.key]);
    expect(calls[1]?.body).toEqual(calls[0]?.body);
    expect(screen.getByTestId("plan-published")).toBeTruthy();
    expect(SecureStore.__items.has(NOTE)).toBe(false);
  });

  test("Back from it leaves the plan, never to a page that could change it", async () => {
    boutique();
    await written();
    reply(`POST ${PLANS}`, new Error("offline"));
    await press("plan-send");
    await act(() => {
      void testRouter.back();
    });
    await settle();
    expect(screen).toHavePathname("/pro/produits");
    expect(draft()?.sent).toBeTruthy();
  });

  test("the key is on the phone before anything leaves; when it can't be, nothing does", async () => {
    boutique();
    await written();
    const wait = held();
    reply(`POST ${PLANS}`, wait.reply);
    await fireEvent.press(screen.getByTestId("plan-send"));
    await settle(0);
    expect(draft()?.sent?.key).toBe(sent("POST", PLANS)[0]?.key);
    // Neither Back nor a second press while it's on its way.
    await fireEvent.press(screen.getByTestId("plan-send"));
    expect(sent("POST", PLANS)).toHaveLength(1);
    await wait.release();
    await settle();
    expect(screen.getByTestId("plan-published")).toBeTruthy();
  });

  test("tried again and again without an answer: one button, one key, one plan", async () => {
    boutique();
    await written();
    reply(
      `POST ${PLANS}`,
      (next) => {
        next();
        return Promise.reject(new Error("offline"));
      },
      new Error("offline"),
      refusal(429, "RATE_LIMITED"),
    );
    for (let tries = 0; tries < 3; tries += 1) {
      await press("plan-send");
      expect(screen.getByTestId("plan-held")).toBeTruthy();
      expect(screen.queryByTestId("plan-retry")).toBeNull();
    }
    expect(screen.getByTestId("plan-refusal")).toBeTruthy();
    // Which one it is, as the phone kept it.
    expect(plain(screen.getByText(tp("plans.publish.pieces", { places: "30" })).props.children)).toBe("30 pièces");
    expect(spoken("plan-held-end")).toBe("Fin du plan, vendredi 11 décembre 2026 à 18 h");
    await press("plan-send");
    expect(new Set(sent("POST", PLANS).map((one) => one.key)).size).toBe(1);
    expect(sent("POST", PLANS)).toHaveLength(4);
    expect(world.planDesk.published).toHaveLength(1);
    expect(screen.getByTestId("plan-published")).toBeTruthy();
  });

  test("on its way, the page stays as read, and Android's Back waits for the answer", async () => {
    boutique();
    await written();
    const wait = held();
    reply(`POST ${PLANS}`, wait.reply);
    await fireEvent.press(screen.getByTestId("plan-send"));
    await settle(0);
    expect(screen.queryByTestId("plan-held")).toBeNull();
    expect(screen.getByTestId("plan-edition")).toBeTruthy();
    expect(await pressBack()).toBe(true);
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    await wait.release();
    await settle();
    expect(screen.getByTestId("plan-published")).toBeTruthy();
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen).toHavePathname("/pro/produits");
  });

  test("the answer comes once the page is left: the plan stays as sent, and the same key says it's published", async () => {
    boutique();
    await written();
    const wait = held();
    reply(`POST ${PLANS}`, wait.reply);
    await fireEvent.press(screen.getByTestId("plan-send"));
    await settle(0);
    await act(() => {
      void testRouter.navigate("/pro/produits/creer");
    });
    await settle();
    await wait.release();
    await settle();
    expect(screen).toHavePathname("/pro/produits/creer");
    expect(says(tp("plans.pick.sent"))).toBe(1);
    await press(`plan-product-${PRODUCT}`);
    await settle();
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    await press("plan-send");
    const [first, second] = sent("POST", PLANS);
    expect(second?.key).toBe(first?.key);
    expect(world.planDesk.published).toHaveLength(1);
    expect(screen.getByTestId("plan-published")).toBeTruthy();
  });

  test.each([
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
  ])("refused with %s after a try nobody answered, nothing is known yet: the key stays", async (status, code) => {
    boutique();
    await written();
    reply(
      `POST ${PLANS}`,
      (next) => {
        next();
        return Promise.reject(new Error("offline"));
      },
      refusal(status, code),
    );
    await press("plan-send");
    const kept = draft()?.sent;
    await press("plan-send");
    expect(draft()?.sent).toEqual(kept);
    expect(screen.getByTestId("plan-held")).toBeTruthy();
    await press("plan-send");
    expect(world.planDesk.published).toHaveLength(1);
    expect(screen.getByTestId("plan-published")).toBeTruthy();
  });

  test("refused with 403 at the first try: nothing left, and the draft is there", async () => {
    boutique();
    await written();
    reply(`POST ${PLANS}`, refusal(403, "FORBIDDEN"));
    await press("plan-send");
    expect(says(tp("plans.publish.forbidden"))).toBe(1);
    expect(draft()?.sent).toBeNull();
    expect(screen.getByTestId("plan-end-time")).toBeTruthy();
  });

  test("another branch meanwhile: neither its pages nor M03 touch the plan sent (T20)", async () => {
    boutique({ zones: [gounghin, pissy] });
    await written();
    reply(`POST ${PLANS}`, new Error("offline"));
    await press("plan-send");
    const kept = draft()?.sent;
    await press("pro-switch");
    await press("switch-branch-brn_mer_1_2");
    await press("switch-open");
    // It's no draft to give up: nothing is asked.
    expect(screen.queryByTestId("switch-drop-draft")).toBeNull();
    await act(() => {
      void testRouter.push("/pro/produits/creer");
    });
    await settle();
    expect(says(tp("plans.pick.sent"))).toBe(0);
    expect(draft()?.sent).toEqual(kept);
  });

  test("published, then another branch: its pages never say it (T20)", async () => {
    boutique({ zones: [gounghin, pissy] });
    await written();
    await press("plan-send");
    expect(screen.getByTestId("plan-published")).toBeTruthy();
    // Chosen from another tab, while this one keeps its page.
    await fireEvent.press(screen.getByRole("tab", { name: tp("tabs.home") }));
    await settle();
    await press("pro-switch");
    await press("switch-branch-brn_mer_1_2");
    await press("switch-open");
    await fireEvent.press(screen.getByRole("tab", { name: tp("tabs.products") }));
    await settle();
    expect(screen.queryByTestId("plan-published")).toBeNull();
  });

  test("the phone couldn't read its note: no plan is written before it has", async () => {
    boutique();
    await written();
    reply(`POST ${PLANS}`, new Error("offline"));
    await press("plan-send");
    const kept = SecureStore.__items.get(NOTE);
    await screen.unmount();
    forgetPlans();
    queryClient.clear();
    const read = SecureStore.getItemAsync.getMockImplementation();
    SecureStore.getItemAsync.mockImplementation((key) =>
      key === NOTE ? Promise.reject(new Error("keystore")) : (read?.(key) ?? Promise.resolve(null)),
    );
    await open(from("pieces"));
    expect(screen.getByTestId("plan-waiting")).toBeTruthy();
    expect(screen.queryByTestId("plan-places")).toBeNull();
    expect(SecureStore.__items.get(NOTE)).toBe(kept);
    SecureStore.getItemAsync.mockImplementation(read);
    await press("pro-retry");
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    expect(screen.getByTestId("plan-held")).toBeTruthy();
  });

  test("nothing goes when the phone can't keep the key", async () => {
    boutique();
    await written();
    SecureStore.setItemAsync.mockRejectedValueOnce(new Error("full"));
    await press("plan-send");
    expect(says(tp("plans.publish.unready"))).toBe(1);
    expect(sent("POST", PLANS)).toHaveLength(0);
    expect(screen.getByTestId("plan-end-time")).toBeTruthy();
  });
});

describe("who may, and why not yet (T20; spec §18)", () => {
  test("without the right to publish: no way in from either tab, and a link is refused", async () => {
    boutique();
    const [own] = world.pro.branches;
    if (own) {
      own.roles = ["sales_clerk"];
      own.capabilities = ["answer_requests", "confirm_prices"];
    }
    await open("/pro/produits?vue=plans");
    expect(screen.queryByTestId("offers-new-plan")).toBeNull();
    await act(() => {
      void testRouter.push("/pro/produits");
    });
    await settle();
    expect(screen.queryByTestId(`products-plan-${PRODUCT}`)).toBeNull();
    await act(() => {
      void testRouter.push(from("pieces"));
    });
    await settle();
    expect(screen.queryByTestId("plan-pieces")).toBeNull();
    expect(world.calls.some((one) => one.path.includes("campaign"))).toBe(false);
  });

  test("what the shop lacks, and the way to its payout account", async () => {
    boutique();
    Object.assign(world.planDesk, { status: "pending", missing: ["settlement_identity", "operational_readiness"] });
    await open("/pro/produits/creer");
    expect(screen.getByTestId("plan-waits-checks")).toBeTruthy();
    expect(says(tp("plans.waits.check.settlement_identity"))).toBe(1);
    expect(says(tp("plans.waits.check.operational_readiness"))).toBe(1);
    await press("plan-to-account");
    expect(screen).toHavePathname("/pro/boutique/argent/compte");
  });

  test("an address added later waits for its own check", async () => {
    boutique();
    world.planDesk.check = "submitted";
    await open(from("pieces"));
    expect(screen.getByTestId("plan-waits-address")).toBeTruthy();
    expect(screen.queryByTestId("plan-to-account")).toBeNull();
  });

  test("a product with no photo, or no longer sold, says so in place of the page (FQ67)", async () => {
    boutique();
    world.planDesk.noPhoto = [FAN.id];
    await open(from("pieces"));
    expect(screen.getByTestId("plan-waits-photo")).toBeTruthy();
    expect(screen.queryByTestId("plan-places")).toBeNull();
  });

  test("a product one of its plans sells already says so, and leads to the shop's plans (FQ175)", async () => {
    boutique();
    await written();
    await press("plan-send");
    await press("plan-see");
    await screen.unmount();
    await open(from("pieces"));
    expect(screen.getByTestId("plan-waits-planned")).toBeTruthy();
    expect(says(tp("plans.waits.plannedTitle"))).toBe(1);
    expect(screen.queryByTestId("plan-places")).toBeNull();
    await press("plan-to-plans");
    expect(screen).toHavePathname("/pro/produits");
  });

  test("a first price above the shop's own of the day is said under it, and goes as it's corrected (FQ175)", async () => {
    boutique();
    world.planDesk.dayPrice = 14_000;
    await open(from("pieces"));
    await pieces();
    await prices();
    const words = tp("plans.errors.aboveDay", { amount: formatAmount(14_000) });
    expect(says(words)).toBe(1);
    expect(screen.getByTestId("plan-pieces")).toBeTruthy();
    await type("plan-price-1", "14000");
    expect(says(words)).toBe(0);
    await press("plan-next");
    expect(screen.queryByTestId("plan-pieces")).toBeNull();
  });

  test("a product that isn't the branch's any more", async () => {
    boutique();
    const [row] = world.products.get(BRANCH) ?? [];
    if (row) row.state = "paused";
    await open(from("pieces"));
    expect(screen.getByTestId("plan-waits-sold")).toBeTruthy();
    await press("plan-to-products");
    expect(screen).toHavePathname("/pro/produits");
  });

  test("a refusal of another field never says the product is gone: it's tried again", async () => {
    boutique();
    reply(`POST ${CHECKS}`, ...Array.from({ length: 6 }, () => refusal(422, "INVALID_REQUEST", { param: "terms" })));
    await open(from("pieces"));
    expect(screen.queryByTestId("plan-waits-sold")).toBeNull();
    expect(screen.getByTestId("plan-waiting")).toBeTruthy();
  });

  test("a branch with no product says where to add one", async () => {
    addMerchant("Boutique A", [gounghin], "approved");
    await open("/pro/produits/creer");
    expect(says(tp("plans.pick.none"))).toBe(1);
    await press("plan-to-products");
    expect(screen).toHavePathname("/pro/produits");
  });
});

describe("the draft", () => {
  test("is found again, where it was left, after the app was closed (T52)", async () => {
    boutique();
    await open(from("pieces"));
    await pieces();
    await type("plan-price-1", "15000");
    await settle();
    expect(note()?.tag).toBe("tag-ben");
    await screen.unmount();
    forgetPlans();
    queryClient.clear();
    await open("/pro/produits/creer");
    expect(says(tp("plans.pick.written"))).toBe(1);
    await press(`plan-product-${PRODUCT}`);
    expect(screen.getByTestId("plan-places").props.value).toBe("30");
    expect(screen.getByTestId("plan-price-1").props.value).toBe("15000");
  });

  /** The phone's note as a version from before ADR-098 left it, then the app opened again. */
  async function keptWithMinimum(minimum: string) {
    await screen.unmount();
    forgetPlans();
    queryClient.clear();
    const kept = note();
    const one = kept?.drafts[`${BRANCH} ${PRODUCT}`];
    if (!kept || !one) throw new Error("no draft kept");
    Object.assign(one.fields, { minimum });
    delete one.fields.each;
    SecureStore.__items.set(NOTE, JSON.stringify(kept));
    await open(from("pieces"));
  }

  test("one kept with a minimum has none any more: said on its first page, once, and never sent (ADR-098)", async () => {
    boutique();
    await written();
    await keptWithMinimum("10");
    expect(says(tp("plans.said.noMinimum"))).toBe(1);
    expect(screen.getByTestId("plan-places").props.value).toBe("30");
    expect(screen.getByTestId("plan-each").props.value).toBe("1");
    await press("plan-next");
    await press("plan-send");
    const [body] = sent("POST", PLANS).map((one) => one.body);
    expect(body).toMatchObject({ terms: TERMS });
    expect(JSON.stringify(body)).not.toContain("minimum");
  });

  test("one kept with no more than one piece as its minimum says nothing of it", async () => {
    boutique();
    await written();
    await keptWithMinimum("1");
    expect(screen.queryByTestId("plan-said")).toBeNull();
  });

  test("one sent with a minimum goes again as it was, and says it (T54, ADR-098)", async () => {
    boutique();
    await written();
    reply(`POST ${PLANS}`, new Error("offline"));
    await press("plan-send");
    await keptWithMinimum("10");
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    expect(screen.getByTestId("plan-held-one")).toHaveTextContent(/Moins de 10 pièces réservées à la fin/u);
    reply(`POST ${PLANS}`, new Error("offline"));
    await press("plan-send");
    const [first, second] = sent("POST", PLANS);
    expect(second?.key).toBe(first?.key);
    const terms = (second?.body as { terms: Record<string, unknown> }).terms;
    expect([terms.minimum, "max_each" in terms]).toEqual([10, false]);
  });

  test("never goes into the cache, nor does its check (T9)", async () => {
    boutique();
    await written();
    const kept = JSON.stringify(
      asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
    );
    for (const one of ["campaign", "plan-check", "13500", "terms_hash"]) expect(kept).not.toContain(one);
  });

  test("another branch: its own pages, never this one's draft (T20)", async () => {
    boutique({ zones: [gounghin, pissy] });
    await open(from("pieces"));
    await pieces();
    await press("pro-switch");
    await press("switch-branch-brn_mer_1_2");
    await press("switch-open");
    // The draft is asked about first, as an offer's (M03), and kept for its own branch.
    expect(screen.getByText(new RegExp(tp("branches.drafts.plan"), "u"))).toBeTruthy();
    await press("switch-keep-draft");
    await act(() => {
      void testRouter.push("/pro/produits/creer");
    });
    await settle();
    expect(screen.queryByTestId(`plan-product-${PRODUCT}`)).toBeNull();
    await act(() => {
      void testRouter.push(from("publier"));
    });
    await settle();
    expect(screen.queryByTestId("plan-publish")).toBeNull();
    expect(draft()?.fields.places).toBe("30");
  });

  test("dropped as the branch changes, it's gone from the phone", async () => {
    boutique({ zones: [gounghin, pissy] });
    await open(from("pieces"));
    await pieces();
    await press("pro-switch");
    await press("switch-branch-brn_mer_1_2");
    await press("switch-open");
    await press("switch-drop-draft");
    expect(SecureStore.__items.has(NOTE)).toBe(false);
  });

  test("a note that isn't what the app wrote is deleted, never trusted", async () => {
    boutique();
    SecureStore.__items.set(NOTE, JSON.stringify({ tag: "tag-ben", drafts: { [`${BRANCH} ${PRODUCT}`]: { a: 1 } } }));
    await open(from("pieces"));
    expect(SecureStore.__items.has(NOTE)).toBe(false);
    expect(screen.getByTestId("plan-places").props.value).toBe("");
  });

  test("another session's note is deleted too", async () => {
    boutique();
    SecureStore.__items.set(NOTE, JSON.stringify({ tag: "tag-other", drafts: {} }));
    await open(from("pieces"));
    expect(SecureStore.__items.has(NOTE)).toBe(false);
  });
});

test("no answer to « Continuer »: the page stays as typed, says so, and « Réessayer » goes on", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await priced();
  reply(`POST ${CHECKS}`, new Error("offline"), new Error("offline"), new Error("offline"), new Error("offline"));
  await fireEvent.press(screen.getByTestId("plan-next"));
  await settle(20_000);
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(screen.getByTestId("plan-places").props.value).toBe("30");
  world.replies.delete(`POST ${CHECKS}`);
  await press("plan-retry");
  expect(screen).toHavePathname("/pro/produits/creer/publier");
});

test("the server refuses a check for now: how long to wait is said", async () => {
  boutique();
  await open(from("pieces"));
  await type("plan-places", "30");
  reply(`POST ${CHECKS}`, refusal(429, "RATE_LIMITED"), refusal(429, "RATE_LIMITED"));
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(screen.getByTestId("plan-refusal")).toBeTruthy();
});

test("an answer that failed goes as the page changes, and « Réessayer » sends what's typed now", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await priced();
  await settle();
  reply(`POST ${CHECKS}`, ...Array.from({ length: 4 }, () => new Error("offline")));
  await type("plan-places", "31");
  await fireEvent.press(screen.getByTestId("plan-next"));
  await settle(20_000);
  expect(screen.getByTestId("plan-retry")).toBeTruthy();
  world.replies.delete(`POST ${CHECKS}`);
  await type("plan-places", "32");
  expect(screen.queryByTestId("plan-retry")).toBeNull();
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/publier");
  expect(sent("POST", CHECKS).at(-1)?.body).toMatchObject({ terms: { places: 32 } });
});

test("« Continuer » left behind takes nobody anywhere", async () => {
  boutique();
  await open("/pro/produits/creer");
  await press(`plan-product-${PRODUCT}`);
  await pieces();
  const wait = held();
  reply(`POST ${CHECKS}`, wait.reply);
  await fireEvent.press(screen.getByTestId("plan-next"));
  await settle(0);
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/produits/creer");
  await wait.release();
  await settle();
  expect(screen).toHavePathname("/pro/produits/creer");
});

test("a fourth draft says that it takes the oldest's place", async () => {
  boutique();
  for (const one of ["a", "b", "c"]) registered(BRANCH, { ...FAN, id: `var_${one}` }, { availability: "available" });
  await open(from("pieces"));
  const full = tp("plans.full");
  for (const one of ["a", "b", "c"]) {
    expect(says(full)).toBe(0);
    changePlan("tag-ben", BRANCH, `bpr_1_var_${one}`, { places: "12" });
  }
  await settle();
  expect(says(full)).toBe(1);
  await type("plan-places", "30");
  await settle();
  expect(says(full)).toBe(0);
});

test("a refused press puts the focus on the first field to correct, once the answer says which", async () => {
  boutique({ free: 22 });
  await open(from("pieces"));
  await pieces();
  const { focus } = TextInput.prototype as unknown as { focus: jest.Mock };
  focus.mockClear();
  const wait = held();
  reply(`POST ${CHECKS}`, wait.reply);
  await fireEvent.press(screen.getByTestId("plan-next"));
  await settle(0);
  expect(focus).not.toHaveBeenCalled();
  await wait.release();
  await settle();
  expect(says(tp("plans.errors.stock", { count: "22", zone: "Gounghin" }))).toBe(1);
  expect(focus).toHaveBeenCalledTimes(1);
  // Typed over, nothing moves the focus again.
  await type("plan-places", "20");
  await settle();
  expect(focus).toHaveBeenCalledTimes(1);
});

test("« Publier » with nothing chosen says what's missing on its fields, and sends nothing", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await prices();
  await press("plan-send");
  expect(says(tp("plans.errors.endDay"))).toBe(1);
  expect(says(tp("plans.errors.endTime"))).toBe(1);
  expect(sent("POST", PLANS)).toHaveLength(0);
});

test("the plan to read is announced once, and so is its publication", async () => {
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  boutique();
  await open(from("pieces"));
  await pieces();
  await prices();
  say.mockClear();
  await days();
  const heard = () => say.mock.calls.map(([words]) => words);
  expect(heard().filter((words) => words === tp("plans.publish.ready"))).toHaveLength(1);
  await press("plan-send");
  expect(heard().filter((words) => words === tp("plans.published.title"))).toHaveLength(1);
  say.mockRestore();
});

test("a second price is for more than one piece: its row says so, and takes the focus (T31)", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await type("plan-price-1", "15000");
  await type("plan-from-2", "1");
  await type("plan-price-2", "13500");
  await press("plan-upfront-full");
  const { focus } = TextInput.prototype as unknown as { focus: jest.Mock };
  focus.mockClear();
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(says(tp("plans.errors.notRising", { count: "1" }))).toBe(1);
  expect(focus).toHaveBeenCalledTimes(1);
  await type("plan-from-2", "2");
  expect(says(tp("plans.errors.notRising", { count: "1" }))).toBe(0);
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/publier");
});

test("the deposits a lowest price allows are offered for the prices typed, not for those before", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await type("plan-price-1", "15000");
  await type("plan-from-2", "10");
  await type("plan-price-2", "10000");
  await press("plan-upfront-deposit");
  await settle();
  const hint = tp("plans.depositRange", {
    least: formatAmount(2_000),
    most: formatAmount(3_000),
    step: formatAmount(500),
  });
  expect(says(hint)).toBe(1);
  const wait = held();
  reply(`POST ${CHECKS}`, wait.reply);
  await type("plan-price-2", "14000");
  await settle();
  expect(says(hint)).toBe(0);
  await wait.release();
});

test("several pieces each: the shop says how many, up to its pieces, and reads what buyers will (T31; ADR-098)", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  // Never none: a 0 isn't taken.
  await type("plan-each", "0");
  expect(screen.getByTestId("plan-each").props.value).toBe("");
  await type("plan-each", "3");
  await settle();
  expect(draft()?.fields.each).toBe("3");
  // What one buyer pays is then said for each piece.
  await press("plan-upfront-deposit");
  expect(says(tp("plans.prices.amountEach"))).toBe(1);
  await prices();
  await days();
  expect(says("30 pièces, 3 par acheteur au maximum")).toBe(1);
  expect(spoken("plan-upfront")).toBe("Acompte par pièce, 3000 francs CFA");
  await press("plan-send");
  expect(sent("POST", PLANS)[0]?.body).toMatchObject({ terms: { ...TERMS, max_each: 3 } });
});

test("the number for one buyer wiped: one each, as the last page says before anything is published", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await type("plan-each", "");
  await prices();
  await days();
  expect(says("30 pièces, 1 par acheteur")).toBe(1);
});

test("fewer pieces than a buyer may take: said on that number, which stays as typed until the shop changes it", async () => {
  boutique();
  await open(from("pieces"));
  await type("plan-each", "5");
  await type("plan-places", "3");
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(says("3 au plus : c’est le nombre de pièces.")).toBe(1);
  expect(screen.getByTestId("plan-each").props.value).toBe("5");
  await type("plan-each", "4");
  await settle();
  // 4 is still one too many, by the server's new check.
  expect(says("3 au plus : c’est le nombre de pièces.")).toBe(1);
  await type("plan-each", "3");
  await settle();
  expect(says("3 au plus : c’est le nombre de pièces.")).toBe(0);
});

test("the whole price now: what the buyer pays and what comes back is said with the first price typed", async () => {
  boutique();
  await open(from("pieces"));
  await press("plan-upfront-full");
  expect(says(tp("plans.prices.differenceNone"))).toBe(1);
  await type("plan-price-1", "15000");
  expect(spoken("plan-difference")).toBe(
    "L’acheteur paie 15000 francs CFA maintenant. Si le prix baisse, la différence lui revient.",
  );
  // Several for one buyer: the sum is each piece's.
  await type("plan-each", "3");
  expect(spoken("plan-difference")).toBe(
    "L’acheteur paie 15000 francs CFA par pièce maintenant. Si le prix baisse, la différence lui revient.",
  );
});

test("more for one buyer than any plan allows is refused in words, never cut to fewer", async () => {
  boutique();
  await open(from("pieces"));
  await pieces();
  await type("plan-each", "100");
  expect(screen.getByTestId("plan-each").props.value).toBe("100");
  await press("plan-next");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(says("30 au plus : c’est le nombre de pièces.")).toBe(1);
});

test("a day to collect refused opens the two lists, which stay open while it's corrected", async () => {
  boutique();
  await written();
  expect(screen.queryByTestId("plan-pickup-until")).toBeNull();
  // Too soon after the first one, as a page left before could hold it.
  await act(() => {
    changePlan("tag-ben", BRANCH, PRODUCT, { pickupFrom: "2026-12-12", pickupUntil: "2026-12-13" });
  });
  await settle();
  expect(screen.getByTestId("plan-pickup-until-error")).toBeTruthy();
  await press("plan-pickup-from");
  await press("plan-pickup-from-2026-12-14");
  expect(screen.queryByTestId("plan-pickup-until-error")).toBeNull();
  expect(screen.getByTestId("plan-pickup-until")).toBeTruthy();
});
