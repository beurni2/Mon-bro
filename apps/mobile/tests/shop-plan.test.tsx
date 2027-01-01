// M14, M15 and Offres' « Plans d'offre » as a shop uses them (Stage 6, slice 8; ux §16, §17; spec §10, §12, §18;
// docs/plans/stage-6-app-shop-plan.md), over Expo Router's testing library and the fake API's plan desk
// (tests/fake-api.ts), with the contract's own examples:
// - Offres: its plans over its private offers, for whoever may read them; the last three of those over, then the rest;
// - a plan's page: the server's figures, what stops it, what became of it, read again while others pay;
// - « Annuler le plan »: what goes back is said before the question, one key for every try, and a lost answer is settled
//   by reading the plan again (T54);
// - no buyer, network or reference in anything read (T9, T10); another branch's plan never shown (T7, T20); nothing of
//   it on the phone.
import openapi from "@monbro/contracts/openapi.json";
import { formatAmountShort } from "@monbro/domain/format";
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Share } from "react-native";

import { persistOptions } from "../src/api/cache.ts";
import { appTokens, queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import { changePlan, forgetPlans, holdSent, planDraft } from "../src/pro/planDrafts.ts";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  pissy,
  pressBack,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  stockAt,
  TCL,
  world,
  type Entry,
  type Reply,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  forgetDrafts();
  forgetPlans();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const PLANS = `/v1/branches/${BRANCH}/campaigns`;
const FAN = "pl_ventilateur";
const PLAN = `${PLANS}/${FAN}`;
const CANCEL = `${PLAN}/cancellation`;
const PAGE = `/pro/produits/plan?id=${FAN}`;
const PRODUCT: Entry = {
  ...TCL,
  id: "var_ventilateur_sur_pied",
  title: "Ventilateur sur pied 16 pouces",
  attributes: [],
};
const REGISTRATION = `bpr_1_${PRODUCT.id}`;

type Body = Record<string, unknown>;
type Operation = {
  responses: Record<string, { content?: Record<string, { examples?: Record<string, { value: Body }> }> }>;
};
/** The contract's example of a plan, as this branch's own. */
function example(name: string, id = FAN): Body {
  const paths = openapi.paths as unknown as Record<string, Record<string, Operation>>;
  const found =
    paths["/v1/branches/{branch_id}/campaigns/{campaign_id}"]?.get?.responses["200"]?.content?.["application/json"]
      ?.examples?.[name]?.value;
  if (!found) throw new Error(`no example ${name}`);
  const pickup = found.pickup as { place: Body };
  return structuredClone({
    ...found,
    id,
    registration_id: REGISTRATION,
    pickup: { ...pickup, place: { ...pickup.place, id: BRANCH } },
  });
}
/** The branch has these plans; the server's clock is the first one's. */
function has(...plans: Body[]) {
  world.planDesk.published.push(...plans);
  world.priceTime = String(plans[0]?.server_time);
}
/** Of the 27 who had paid or were paying, this many have paid now. */
function paid(confirmed: number) {
  const plan = world.planDesk.published[0];
  Object.assign(plan ?? {}, {
    confirmed,
    being_paid: 27 - confirmed,
    if_cancelled: { buyers: confirmed, pieces: confirmed, back_xof: confirmed * 3_000 },
    next: { ...(plan?.next as Body), missing: 30 - confirmed },
  });
}

const settle = (ms = 700) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const shown = () => plain(JSON.stringify(screen.toJSON()));
const says = (words: string) => shown().split(plain(words)).length - 1;
const answered = (wait: Reply, response: Response) =>
  typeof wait === "function" ? wait(() => response) : Promise.resolve(response);
const reads = (path: string) => sent("GET", path).length;
const noAnswer = new TypeError("Network request failed");
const held24 = "72 000 F CFA reviennent à 24 acheteurs";
/** What the app holds in memory of the branch's `what`. */
const inMemory = (...what: string[]) => queryClient.getQueryData(keys.branch(BRANCH, what[0] ?? "", ...what.slice(1)));

function boutique(zones = [gounghin]) {
  addMerchant("Boutique A", zones, "approved");
  const branch = world.branches.get(BRANCH);
  const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  if (branch) branch.hours = days.map((day) => ({ day, opens: "08:00", closes: "18:00" }));
  registered(BRANCH, PRODUCT, { availability: "available" });
  stockAt(BRANCH, { id: PRODUCT.id, label: PRODUCT.title } as never, { on_hand: 38 });
}
function role(name: string, capabilities: string[]) {
  const own = world.pro.branches[0];
  if (!own) throw new Error("no branch");
  own.roles = [name];
  own.capabilities = capabilities;
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}

describe("Offres", () => {
  test("its plans: those that run, the last three over, then the rest on demand", async () => {
    boutique();
    addOffer(addLead(BRANCH));
    const over = ["un", "deux", "trois", "quatre"].map((id) => example("unsuccessful", `pl_${id}`));
    has(example("running"), example("scheduled", "pl_tv"), ...over);
    await open("/pro/produits?vue=plans");
    const order = () =>
      [...shown().matchAll(/shop-plans-item-(\w+)/gu)]
        .map(([, id]) => id)
        .filter((id, at, all) => all.indexOf(id) === at);
    expect(order()).toEqual([FAN, "pl_tv", "pl_un", "pl_deux", "pl_trois"]);
    const page = shown();
    // Its private offers are Accueil's « Mes réponses » (ADR-108).
    expect(page).not.toContain("offers-item-");
    expect(reads(`/v1/branches/${BRANCH}/offers`)).toBe(0);
    // Its price never goes without what it is (T28), and both are the simulated partner's (T44).
    expect(says("12 000 F")).toBe(1);
    expect(says("24/30")).toBe(1);
    expect(screen.getAllByText("pièces réservées", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("simulated")).toHaveLength(1);
    await press("shop-plans-older");
    expect(order()).toContain("pl_quatre");
    expect(screen.queryByTestId("shop-plans-older")).toBeNull();
    await press(`shop-plans-open-${FAN}`);
    expect(screen).toHavePathname("/pro/produits/plan");
    expect(screen.getByTestId("shop-plan")).toBeTruthy();
  });

  test("a shop with a plan doesn't read « Aucun Plan d’offre »", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    expect(screen.getByTestId(`shop-plans-item-${FAN}`)).toBeTruthy();
    expect(screen.queryByTestId("offers-none")).toBeNull();
  });

  test("whoever only answers requests never asks for the plans, and has the products alone (T20)", async () => {
    boutique();
    role("sales_clerk", ["answer_requests", "confirm_prices"]);
    has(example("running"));
    await open("/pro/produits?vue=plans");
    expect(screen.getByTestId(/^products(-none)?$/u)).toBeTruthy();
    expect(screen.queryByTestId("products-view-plans")).toBeNull();
    expect(reads(PLANS)).toBe(0);
  });

  test("nor opens one by its address (T20)", async () => {
    boutique();
    role("sales_clerk", ["answer_requests", "confirm_prices"]);
    has(example("running"));
    await open(PAGE);
    expect(screen).toHavePathname("/pro/produits");
    expect(reads(PLAN)).toBe(0);
  });

  test("whoever reads the shop's money reads its plans, and changes nothing (T20)", async () => {
    boutique();
    role("finance", ["view_settlements"]);
    has(example("running"));
    await open("/pro/produits?vue=plans");
    expect(screen.getByTestId(`shop-plans-item-${FAN}`)).toBeTruthy();
    expect(screen.queryByTestId("offers-new-plan")).toBeNull();
    expect(reads(`/v1/branches/${BRANCH}/offers`)).toBe(0);
    await press(`shop-plans-open-${FAN}`);
    expect(screen.getByTestId("shop-plan-price")).toBeTruthy();
    expect(screen.queryByTestId("shop-plan-cancel")).toBeNull();
  });

  test("the same person with no plan to read: nothing here is theirs", async () => {
    boutique();
    role("finance", ["view_settlements"]);
    await open("/pro/produits?vue=plans");
    expect(screen.queryByTestId("offers")).toBeNull();
    expect(says("Voir les demandes")).toBe(0);
  });

  test("a server that has no plans yet reads as none", async () => {
    boutique();
    const wait = held();
    reply(`GET ${PLANS}`, () => answered(wait.reply, refusal(404, "NOT_FOUND")));
    await open("/pro/produits?vue=plans");
    expect(says(tp("loading"))).toBe(1);
    await wait.release();
    await settle();
    expect(says(tp("loading"))).toBe(0);
    expect(screen.getByText(tp("empty.offersTitle"))).toBeTruthy();
  });

  test("the plans can't be read: it's said, never that there are none", async () => {
    boutique();
    for (let i = 0; i < 4; i += 1) reply(`GET ${PLANS}`, new TypeError("Network request failed"));
    await open("/pro/produits?vue=plans");
    await settle(20_000);
    expect(says(tp("stopped.unavailableTitle")) + says(tp("stopped.offlineTitle"))).toBeGreaterThan(0);
    expect(screen.queryByText(tp("empty.offersTitle"))).toBeNull();
  });

  test("a branch that's gone, for whoever reads only its plans: Espace Pro reads what's left (T20)", async () => {
    boutique();
    role("finance", ["view_settlements"]);
    has(example("running"));
    await open("/pro/produits?vue=plans");
    queryClient.setQueryData(keys.branch(BRANCH, "settlements"), { data: null, at: null });
    world.pro.branches = [];
    await act(() => {
      void queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "plans") });
    });
    await settle();
    expect(inMemory("settlements")).toBeUndefined();
    expect(says("Ventilateur")).toBe(0);
  });

  test("they can't be read again: said once, over what was read, and one press asks again (T52)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    const before = reads(PLANS);
    reply(`GET ${PLANS}`, ...Array.from({ length: 3 }, () => noAnswer));
    await act(() => {
      void queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "plans") });
    });
    await settle(8_000);
    expect(screen.getAllByTestId("offers-stale")).toHaveLength(1);
    expect(screen.getByTestId(`shop-plans-item-${FAN}`)).toBeTruthy();
    expect(reads(PLANS)).toBe(before + 3);
    await press("offers-retry");
    expect(reads(PLANS)).toBe(before + 4);
    expect(screen.queryByTestId("offers-stale")).toBeNull();
  });

  test("while one of them runs, the plans are read again every half-minute; once none does, no more (T1)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    const first = reads(PLANS);
    world.planDesk.published[0] = example("unsuccessful");
    await settle(30_000);
    expect(reads(PLANS)).toBe(first + 1);
    // Drawn on its card, and heard with it.
    expect(says(tp("plans.own.states.unsuccessful"))).toBe(2);
    await settle(95_000);
    expect(reads(PLANS)).toBe(first + 1);
  });

  test("back on Offres after a while: until it's read again, what's shown says when it was read (T52)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    expect(screen.queryByTestId("offers-refreshing")).toBeNull();
    await fireEvent.press(screen.getByTestId("tab-boutique"));
    await settle(95_000);
    const wait = held();
    reply(`GET ${PLANS}`, wait.reply);
    await fireEvent.press(screen.getByTestId("tab-produits"));
    await settle();
    expect(screen.getByTestId("offers-refreshing")).toBeTruthy();
    await wait.release();
    await settle();
    expect(screen.queryByTestId("offers-refreshing")).toBeNull();
  });
});

describe("the plan's page", () => {
  test("M14: three figures apart, the price under its first one, what brings the next, until when (T28, T37)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    const words = shown();
    for (const line of [
      "Prix provisoire",
      "12 000 F",
      "Acompte · 3 000 F CFA",
      "24/30",
      "pièces réservées",
      "3 pièces en cours de paiement · 3 pièces libres",
      "Encore 6 pour passer à 10 000 F",
      "Jusqu’au vendredi 4 décembre à 18 h",
    ])
      expect(words).toContain(line);
    // Its first price: its amount alone is crossed out (T49, ADR-106).
    const start = formatAmountShort(Number(example("running").maximum_xof));
    expect(words).toContain("Prix de départ :");
    expect(plain(String(screen.getByTestId("shop-plan-start").props.children))).toBe(plain(start));
    expect(screen.getByTestId("shop-plan-start")).toHaveStyle({ textDecorationLine: "line-through" });
    expect(words).not.toContain("Prix final");
  });

  test("« Partager le plan » sends what its public page says, nothing the shop alone reads (T9)", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction", activityType: undefined });
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-share");
    const said = share.mock.calls.map(([content]) => ("message" in content ? content.message : undefined));
    expect(said).toHaveLength(1);
    expect(plain(said[0])).toBe(
      `${PRODUCT.title} Neuf · garantie 6 mois Boutique A · Gounghin Simulation — aucun argent réel ` +
        `https://monbro-site-dev.fly.dev/plan-offre/${FAN}`,
    );
    expect(said[0]).not.toMatch(/F CFA|paiement|place|acheteur/u);
  });

  test.each(["stopped", "verifying", "successful"])("%s: nothing to share", async (name) => {
    boutique();
    has(example(name));
    await open(PAGE);
    expect(screen.getByTestId("shop-plan")).toBeTruthy();
    expect(screen.queryByTestId("shop-plan-share")).toBeNull();
  });

  test("M15: one final price, what was paid online and what's left to collect, where its pieces are (T36, T38)", async () => {
    boutique();
    has(example("successful"));
    await open(PAGE);
    const words = shown();
    for (const line of ["Prix final", "10 000 F CFA", "30 acheteurs", "90 000 F CFA", "210 000 F CFA", "Retrait du"])
      expect(words).toContain(line);
    expect(words).not.toContain("provisoire");
    expect(screen.queryByTestId("shop-plan-cancel")).toBeNull();
    expect(screen.queryByTestId("shop-plan-again")).toBeNull();
    // Its one filled button: the counter's list of what this plan has to hand over.
    expect(screen.queryByTestId("shop-plan-share")).toBeNull();
    await press("shop-plan-sales");
    expect(screen).toHavePathname("/pro/produits/retraits");
    expect(screen).toHaveSearchParams({ id: FAN });
  });

  test("read again every half-minute in front, at its end, and not under another page (T1)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    const first = reads(PLAN);
    paid(25);
    await settle(30_000);
    expect(reads(PLAN)).toBe(first + 1);
    expect(says("25/30")).toBe(1);
    await act(() => {
      void testRouter.push("/pro/produits/creer");
    });
    await settle(95_000);
    expect(reads(PLAN)).toBe(first + 1);
  });

  test("its end comes by the server's clock: it says it's over, and asks what became of it (T1)", async () => {
    boutique();
    has({ ...example("running"), server_time: "2026-12-04T17:59:50Z" });
    await open(PAGE);
    const first = reads(PLAN);
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    world.planDesk.published[0] = example("verifying");
    world.priceTime = "2026-12-04T18:00:01Z";
    await settle(12_000);
    expect(reads(PLAN)).toBeGreaterThan(first);
    expect(says(tp("plans.own.states.verifying"))).toBeGreaterThan(0);
    expect(says("vers 18:10")).toBeGreaterThan(0);
    expect(said.mock.calls.flat().join(" ")).toContain(tp("plans.own.states.verifying"));
  });

  test("short of promised pieces: it's said, with the way to its stock", async () => {
    boutique();
    has(example("units_missing"));
    await open(PAGE);
    expect(says(tp("plans.own.stops.units_missing"))).toBe(1);
    await press("shop-plan-stock");
    expect(screen).toHavePathname("/pro/produits/article");
    // The article itself, with its counts, not a page that waits for one.
    expect(says(PRODUCT.title)).toBeGreaterThan(0);
    expect(screen.getByTestId("stock-counts")).toBeTruthy();
  });

  test("whoever doesn't count the stock reads what's missing, without a way that isn't theirs (T20)", async () => {
    boutique();
    role("finance", ["view_settlements"]);
    has(example("units_missing"));
    await open(PAGE);
    expect(says(tp("plans.own.stops.units_missing"))).toBe(1);
    expect(says(tp("plans.own.checkStock"))).toBe(0);
    expect(screen.queryByTestId("shop-plan-stock")).toBeNull();
  });

  test("the server answers with another plan: nothing of it is shown (T7)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    reply(`GET ${PLAN}`, ...Array.from({ length: 3 }, () => json(200, example("running", "pl_tv"))));
    await act(() => {
      void testRouter.push(PAGE);
    });
    await settle(8_000);
    expect(screen.queryByTestId("shop-plan")).toBeNull();
    expect(screen.getByTestId("shop-plan-waiting")).toBeTruthy();
  });

  test("back after a while, and when it can't be read again: when it was read is said (T52)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    expect(screen.queryByTestId("shop-plan-refreshing")).toBeNull();
    await fireEvent.press(screen.getByTestId("tab-boutique"));
    await settle(95_000);
    const wait = held();
    reply(`GET ${PLAN}`, wait.reply);
    await fireEvent.press(screen.getByTestId("tab-produits"));
    await settle();
    expect(screen.getByTestId("shop-plan-refreshing")).toBeTruthy();
    await wait.release();
    await settle();
    expect(screen.queryByTestId("shop-plan-refreshing")).toBeNull();
    reply(`GET ${PLAN}`, noAnswer, noAnswer, noAnswer);
    await settle(38_000);
    expect(screen.getByTestId("shop-plan-stale")).toBeTruthy();
    expect(screen.queryByTestId("shop-plan-refreshing")).toBeNull();
    await press("shop-plan-retry");
    expect(screen.queryByTestId("shop-plan-stale")).toBeNull();
  });

  test("the right to read plans gone: what was read of them leaves the memory, and Offres takes the page's place (T20)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    await press(`shop-plans-open-${FAN}`);
    expect([inMemory("plan", FAN), inMemory("plans")].every(Boolean)).toBe(true);
    role("sales_clerk", ["answer_requests", "confirm_prices"]);
    await act(() => {
      void queryClient.invalidateQueries({ queryKey: keys.pro(), exact: true });
    });
    await settle();
    expect(screen).toHavePathname("/pro/produits");
    expect(screen.queryByTestId("shop-plan")).toBeNull();
    expect([inMemory("plan", FAN), inMemory("plans")]).toEqual([undefined, undefined]);
  });

  test("another branch's plan, or none: it isn't in this shop, and nothing says more (T7)", async () => {
    boutique();
    await open(PAGE);
    expect(screen.getByTestId("shop-plan-gone")).toBeTruthy();
    await press("shop-plan-offers");
    expect(screen).toHavePathname("/pro/produits");
  });

  test("another branch chosen meanwhile: Offres takes its place (T20)", async () => {
    boutique([gounghin, pissy]);
    has(example("running"));
    await open(PAGE);
    expect(screen.getByTestId("shop-plan")).toBeTruthy();
    await press("pro-switch");
    await press("switch-branch-brn_mer_1_2");
    await press("switch-open");
    await fireEvent.press(screen.getByTestId("tab-produits"));
    await settle();
    expect(screen).toHavePathname("/pro/produits");
    expect(screen.queryByTestId("shop-plan")).toBeNull();
    expect(sent("GET", `/v1/branches/brn_mer_1_2/campaigns/${FAN}`)).toHaveLength(0);
  });

  test("nothing of the plans is kept on the phone (T9, T52)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    await press(`shop-plans-open-${FAN}`);
    const kept = JSON.stringify(dehydrate(queryClient, persistOptions.dehydrateOptions));
    expect(kept).not.toContain(FAN);
    expect(kept).not.toContain("being_paid");
    expect(kept).not.toContain("beingPaid");
  });
});

describe("« Annuler le plan »", () => {
  const asked = () => screen.queryByTestId("shop-plan-cancel-confirm");

  test("asked with what goes back, then sent once: the plan is cancelled, and its money returns (T34, T54)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    expect(says("72 000 F CFA reviennent à 24 acheteurs")).toBe(1);
    // Three are paying: theirs comes back too, if it goes through.
    expect(says(tp("plans.own.cancel.paying"))).toBeGreaterThan(0);
    expect(sent("POST", CANCEL)).toHaveLength(0);
    await press("shop-plan-cancel-keep");
    expect(asked()).toBeNull();
    // What a draft of the same product was told, one plan at a time, goes with the plan (FQ175).
    queryClient.setQueryData(keys.branch(BRANCH, "plan-check", REGISTRATION, "{}"), { problems: [] });
    const wait = held();
    reply(`POST ${CANCEL}`, wait.reply);
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await press("shop-plan-cancel");
    await press("shop-plan-cancel-confirm");
    await press("shop-plan-cancel-confirm");
    expect(sent("POST", CANCEL)).toHaveLength(1);
    await wait.release();
    await settle();
    expect(asked()).toBeNull();
    expect(inMemory("plan-check", REGISTRATION, "{}")).toBeUndefined();
    expect(screen.queryByTestId("shop-plan-cancel")).toBeNull();
    expect(says(tp("plans.own.states.cancelled"))).toBeGreaterThan(0);
    expect(says("72 000 F CFA reviennent à 24 acheteurs")).toBe(1);
    expect(shown().toLowerCase()).not.toContain("rembours");
    expect(said.mock.calls.flat().join(" ")).toContain("Annulé");
  });

  test("the question waits for what cancelling would do now, read again as it opens (T1)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    paid(25);
    const wait = held();
    reply(`GET ${PLAN}`, wait.reply);
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await press("shop-plan-cancel");
    expect(screen.getByTestId("shop-plan-cancel-reading")).toBeTruthy();
    expect(says(held24)).toBe(0);
    await press("shop-plan-cancel-confirm");
    expect(sent("POST", CANCEL)).toHaveLength(0);
    await wait.release();
    await settle();
    expect(says("75 000 F CFA reviennent à 25 acheteurs")).toBe(1);
    expect(plain(said.mock.calls.flat().join(" "))).toContain("reviennent à 25 acheteurs");
    // One more pays while it's asked: the sum changes, and is said again.
    paid(26);
    await settle(30_000);
    expect(plain(said.mock.calls.flat().join(" "))).toContain("reviennent à 26 acheteurs");
    await press("shop-plan-cancel-confirm");
    expect(sent("POST", CANCEL)).toHaveLength(1);
  });

  test("it can't be read again as it's asked: the question says when its sum was read (T52)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    reply(`GET ${PLAN}`, noAnswer);
    await press("shop-plan-cancel");
    expect(says(held24)).toBe(1);
    expect(screen.getByTestId("shop-plan-cancel-refreshing")).toBeTruthy();
  });

  test("over as it's asked: nothing is asked any more, nor when it's opened again", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    world.planDesk.published[0] = example("successful");
    world.priceTime = "2026-12-04T18:12:00Z";
    await press("shop-plan-cancel");
    expect(asked()).toBeNull();
    expect(says("Prix final")).toBeGreaterThan(0);
  });

  test("while it's sent, nothing closes the question; what's asked of one plan is never another's", async () => {
    boutique();
    has(example("running"), example("running", "pl_tv"));
    await open(PAGE);
    await press("shop-plan-cancel");
    const wait = held();
    reply(`POST ${CANCEL}`, wait.reply);
    await press("shop-plan-cancel-confirm");
    await fireEvent(screen.getByTestId("shop-plan-cancel-ask-window"), "requestClose");
    await press("shop-plan-cancel-keep");
    expect(asked()).toBeTruthy();
    await act(() => {
      void testRouter.setParams({ id: "pl_tv" });
    });
    await settle();
    expect(asked()).toBeNull();
    await wait.release();
    await settle();
    expect(screen.getByTestId("shop-plan-cancel")).toBeTruthy();
    expect(says(tp("plans.own.states.cancelled"))).toBe(0);
  });

  test("offline, nothing is asked nor sent, and it says when it can be (T52)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(says(tp("plans.own.cancel.offline"))).toBeGreaterThan(0);
    await press("shop-plan-cancel-confirm");
    await press("shop-plan-cancel-keep");
    await press("shop-plan-cancel");
    expect(asked()).toBeNull();
    expect(sent("POST", CANCEL)).toHaveLength(0);
    expect(screen.getByTestId("shop-plan-stale")).toBeTruthy();
  });

  test("a read already out doesn't hold the question, nor write over the cancellation's own answer (T54)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    const poll = held();
    reply(`GET ${PLAN}`, poll.reply);
    await settle(30_000);
    await press("shop-plan-cancel");
    expect(says(held24)).toBe(1);
    const [late, send] = [held(), held()];
    reply(`POST ${CANCEL}`, send.reply);
    await press("shop-plan-cancel-confirm");
    // As it was before the cancellation, answered after it.
    reply(`GET ${PLAN}`, () => answered(late.reply, json(200, example("running"))));
    await settle(30_000);
    await send.release();
    await late.release();
    await poll.release();
    await settle();
    expect(says(tp("plans.own.states.cancelled"))).toBeGreaterThan(0);
    expect(says(tp("plans.own.price.provisional"))).toBe(0);
  });

  test("the right gone while it's sent: its answer puts nothing back (T14, T20)", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    await press(`shop-plans-open-${FAN}`);
    await press("shop-plan-cancel");
    const wait = held();
    reply(`POST ${CANCEL}`, wait.reply);
    await press("shop-plan-cancel-confirm");
    role("sales_clerk", ["answer_requests", "confirm_prices"]);
    await act(() => {
      void queryClient.invalidateQueries({ queryKey: keys.pro(), exact: true });
    });
    await settle();
    expect(screen).toHavePathname("/pro/produits");
    role("owner", ["answer_requests", "publish_offers"]);
    await wait.release();
    await settle();
    expect(world.planDesk.published[0]?.state).toBe("cancelled");
    expect(inMemory("plan", FAN)).toBeUndefined();
  });

  test("signed out while it's sent: its answer puts nothing back (T14)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    const wait = held();
    reply(`POST ${CANCEL}`, wait.reply);
    await press("shop-plan-cancel-confirm");
    const tokens = await appTokens.read();
    await act(async () => {
      if (tokens) await appTokens.ended(tokens);
    });
    await wait.release();
    await settle();
    expect(inMemory("plan", FAN)).toBeUndefined();
  });

  test("once cancelled, the list and the stock are read again: its pieces are free", async () => {
    boutique();
    has(example("running"));
    await open("/pro/produits?vue=plans");
    await press(`shop-plans-open-${FAN}`);
    const first = reads(PLANS);
    queryClient.setQueryData(keys.branch(BRANCH, "stock"), { data: null, at: null });
    await press("shop-plan-cancel");
    await press("shop-plan-cancel-confirm");
    expect(queryClient.getQueryState(keys.branch(BRANCH, "stock"))?.isInvalidated).toBe(true);
    await pressBack();
    await settle();
    expect(reads(PLANS)).toBeGreaterThan(first);
    expect(says(tp("plans.own.states.cancelled"))).toBe(2);
  });

  test("a lost answer is said at once, while the plan is still being read again", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    reply(`POST ${CANCEL}`, noAnswer);
    const wait = held();
    reply(`GET ${PLAN}`, wait.reply);
    await press("shop-plan-cancel-confirm");
    expect(says(tp("plans.own.cancel.unknown"))).toBe(1);
    await press("shop-plan-cancel-keep");
    expect(asked()).toBeNull();
    await wait.release();
  });

  test("the server refuses for a plan that still runs: it's said, and nothing is asked any more", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    reply(`POST ${CANCEL}`, refusal(409, "STATE_CONFLICT"));
    await press("shop-plan-cancel-confirm");
    expect(asked()).toBeNull();
    expect(says(tp("plans.own.cancel.conflict"))).toBe(1);
    expect(says(tp("plans.own.states.cancelled"))).toBe(0);
  });

  test("an answer that never came, for a plan that was cancelled: read again, it says so, and nothing is sent twice", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    reply(`POST ${CANCEL}`, (next) => {
      void next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await press("shop-plan-cancel");
    await press("shop-plan-cancel-confirm");
    expect(says(tp("plans.own.states.cancelled"))).toBeGreaterThan(0);
    expect(asked()).toBeNull();
    expect(says(tp("plans.own.cancel.unknown"))).toBe(0);
    expect(sent("POST", CANCEL)).toHaveLength(1);
  });

  test("an answer that never came, for a plan that still runs: the next press sends the same key (T54)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    reply(`POST ${CANCEL}`, new TypeError("Network request failed"));
    await press("shop-plan-cancel");
    await press("shop-plan-cancel-confirm");
    expect(says(tp("plans.own.cancel.unknown"))).toBe(1);
    // Closed, the page keeps saying it.
    await press("shop-plan-cancel-keep");
    expect(says(tp("plans.own.cancel.unknown"))).toBe(1);
    await press("shop-plan-cancel");
    await press("shop-plan-cancel-confirm");
    const tries = sent("POST", CANCEL);
    expect(tries).toHaveLength(2);
    expect(tries[1]?.key).toBe(tries[0]?.key);
    expect(says(tp("plans.own.states.cancelled"))).toBeGreaterThan(0);
  });

  test("decided meanwhile: nothing is cancelled, and the page says what became of it (T36)", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    world.planDesk.published[0] = example("successful");
    world.priceTime = "2026-12-04T18:12:00Z";
    await press("shop-plan-cancel-confirm");
    expect(asked()).toBeNull();
    expect(says("Prix final")).toBeGreaterThan(0);
    expect(screen.queryByTestId("shop-plan-cancel")).toBeNull();
  });

  test("too many tries: how long to wait is said, and the question stays", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    reply(`POST ${CANCEL}`, refusal(429, "RATE_LIMITED", { retry_after: 60 }));
    await press("shop-plan-cancel");
    await press("shop-plan-cancel-confirm");
    expect(asked()).toBeTruthy();
    expect(screen.getByTestId("shop-plan-cancel-notice")).toBeTruthy();
  });

  test("the right to cancel gone meanwhile: it's said", async () => {
    boutique();
    has(example("running"));
    await open(PAGE);
    await press("shop-plan-cancel");
    role("finance", ["view_settlements"]);
    await press("shop-plan-cancel-confirm");
    expect(asked()).toBeNull();
    expect(says(tp("plans.own.cancel.forbidden"))).toBe(1);
    expect(screen.queryByTestId("shop-plan-cancel")).toBeNull();
  });
});

describe("« Confirmer cette adresse » (FQ176)", () => {
  const CONFIRM = `${PLAN}/address`;
  const NEW = "Avenue de la Liberté";
  const button = () => screen.queryByTestId("shop-plan-address-confirm");
  const moved = () => {
    boutique();
    has(example("address_changed"));
    return open(PAGE);
  };

  test("the address to confirm is there; the one read is sent, once, and new buyers can join again (T18, T54)", async () => {
    await moved();
    expect(says(tp("plans.own.stops.address_changed"))).toBe(1);
    expect(screen.getByTestId("shop-plan-address")).toHaveTextContent(`${NEW}À côté de la station-service`);
    const lists = reads(PLANS);
    const wait = held();
    reply(`POST ${CONFIRM}`, wait.reply);
    await press("shop-plan-address-confirm");
    await press("shop-plan-address-confirm");
    expect(sent("POST", CONFIRM).map(({ body }) => body)).toEqual([{ address: NEW }]);
    await wait.release();
    await settle();
    expect(button()).toBeNull();
    expect(says(tp("plans.own.stopped"))).toBe(0);
    expect(says(NEW)).toBe(0);
    expect(reads(PLANS)).toBe(lists);
  });

  test("Produits says which plan waits for it", async () => {
    boutique();
    has(example("address_changed"));
    await open("/pro/produits?vue=plans");
    expect(says(tp("plans.own.move.waits"))).toBeGreaterThan(0);
  });

  test("whoever only reads the plans is told who does it (T20)", async () => {
    boutique();
    role("finance", ["view_settlements"]);
    has(example("address_changed"));
    await open(PAGE);
    expect(says(NEW)).toBe(1);
    expect(says(tp("plans.own.move.someoneElse"))).toBe(1);
    expect(button()).toBeNull();
  });

  test("an answer that never came: said, and the next press sends the same key (T54)", async () => {
    await moved();
    reply(`POST ${CONFIRM}`, noAnswer);
    await press("shop-plan-address-confirm");
    expect(says(tp("plans.own.move.unknown"))).toBe(1);
    await press("shop-plan-address-confirm");
    const tries = sent("POST", CONFIRM);
    expect(tries).toHaveLength(2);
    expect(tries[1]?.key).toBe(tries[0]?.key);
    expect(button()).toBeNull();
  });

  test("the shop moved again meanwhile: nothing is confirmed, and the newest address is the one asked for (T18)", async () => {
    await moved();
    const place = (world.planDesk.published[0]?.pickup as { place: Body }).place;
    place.moved_to = { address: "Rue 30" };
    await press("shop-plan-address-confirm");
    expect(says(tp("plans.own.move.changed"))).toBe(1);
    expect(screen.getByTestId("shop-plan-address")).toHaveTextContent("Rue 30");
    await press("shop-plan-address-confirm");
    const tries = sent("POST", CONFIRM);
    expect(tries.map(({ body }) => body)).toEqual([{ address: NEW }, { address: "Rue 30" }]);
    expect(tries[1]?.key).not.toBe(tries[0]?.key);
    expect(button()).toBeNull();
  });

  test.each([
    ["conflict", refusal(409, "STATE_CONFLICT")],
    ["refused", refusal(422, "INVALID_REQUEST")],
  ] as const)("refused, it says so (%s)", async (words, answer) => {
    await moved();
    reply(`POST ${CONFIRM}`, answer);
    await press("shop-plan-address-confirm");
    expect(says(tp(`plans.own.move.${words}`))).toBe(1);
  });

  test("too many tries: how long to wait is said", async () => {
    await moved();
    reply(`POST ${CONFIRM}`, refusal(429, "RATE_LIMITED", { retry_after: 60 }));
    await press("shop-plan-address-confirm");
    expect(screen.getByTestId("shop-plan-address-notice")).toBeTruthy();
  });

  test("offline, it waits with its reason (T52)", async () => {
    await moved();
    await act(() => {
      onlineManager.setOnline(false);
    });
    await settle();
    expect(button()).toBeDisabled();
    expect(says(tp("plans.own.move.offline"))).toBeGreaterThan(0);
  });
});

describe("after « Publier »", () => {
  test("« Voir le plan » opens it over Offres, once", async () => {
    boutique();
    await open("/pro/produits?vue=plans");
    await press("offers-new-plan");
    await act(() => {
      changePlan("tag-ben", BRANCH, REGISTRATION, {
        warranty: "6",
        places: "30",
        rows: [
          { from: "", price: "15000" },
          { from: "30", price: "10000" },
        ],
        upfront: "deposit",
        deposit: "3000",
        endDay: "2026-12-11",
        endTime: "18 h",
      });
    });
    await press(`plan-product-${REGISTRATION}`);
    await press("plan-next");
    await press("plan-send");
    await press("plan-see");
    expect(screen).toHavePathname("/pro/produits/plan");
    expect(says("0/30")).toBe(1);
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen).toHavePathname("/pro/produits");
    expect(screen.getByTestId("shop-plans-item-pl_shop_1")).toBeTruthy();
    expect(screen.queryByTestId("plan-published")).toBeNull();
  });
});

describe("another plan", () => {
  test("from a cancelled one: the editor opens with its prices, and none of its days", async () => {
    boutique();
    has(example("cancelled"));
    await open(PAGE);
    await press("shop-plan-again");
    expect(screen).toHavePathname("/pro/produits/creer/pieces");
    expect(screen.getByTestId("plan-places").props.value).toBe("30");
    // The plan it's taken from needed 10 pieces; this one goes ahead from its first (ADR-098).
    expect(example("cancelled").minimum).toBe(10);
    expect(says(tp("plans.said.noMinimum"))).toBe(1);
    // The price from the fewest pieces it needed: the new plan's first one.
    const { tiers, minimum } = example("cancelled") as { tiers: { from: number; unit_xof: number }[]; minimum: number };
    const first = tiers.filter((one) => one.from <= minimum).at(-1);
    expect(plain(screen.getByTestId("plan-price-1").props.value)).toBe(String(first?.unit_xof));
    await press("plan-next");
    expect(screen).toHavePathname("/pro/produits/creer/publier");
    expect(screen.queryByTestId("plan-edition")).toBeNull();
  });

  test("one already begun for that product stays as it was typed", async () => {
    boutique();
    has(example("unsuccessful"));
    await open(PAGE);
    await act(() => {
      changePlan("tag-ben", BRANCH, REGISTRATION, { places: "12" });
    });
    // The button says which of the two it opens.
    expect(says(tp("plans.own.resume"))).toBeGreaterThan(0);
    expect(says(tp("plans.own.again"))).toBe(0);
    await press("shop-plan-again");
    expect(screen.getByTestId("plan-places").props.value).toBe("12");
  });

  test("its prices taken up, and nothing typed since: the button stays what it was", async () => {
    boutique();
    has(example("unsuccessful"));
    await open(PAGE);
    await press("shop-plan-again");
    expect(await pressBack()).toBe(true);
    await settle();
    expect(screen).toHavePathname("/pro/produits/plan");
    expect(says(tp("plans.own.again"))).toBeGreaterThan(0);
    expect(says(tp("plans.own.resume"))).toBe(0);
  });

  test("three others begun already: that this one takes the oldest's place is said before the press", async () => {
    boutique();
    has(example("unsuccessful"));
    await open(PAGE);
    expect(says(tp("plans.full"))).toBe(0);
    await act(() => {
      for (const one of ["un", "deux", "trois"]) changePlan("tag-ben", BRANCH, `bpr_${one}`, { places: "12" });
    });
    expect(says(tp("plans.full"))).toBe(1);
  });

  test("one whose publication isn't known: it's taken up where it was sent, and its words don't change", async () => {
    boutique();
    has(example("unsuccessful"));
    await open(PAGE);
    await act(async () => {
      await holdSent("tag-ben", BRANCH, REGISTRATION, planDraft(BRANCH, REGISTRATION).fields, {
        key: "00000000-0000-4000-8000-0000000000aa",
        hash: "a".repeat(64),
      });
    });
    expect(says(tp("plans.own.resume"))).toBeGreaterThan(0);
    await press("shop-plan-again");
    expect(screen).toHavePathname("/pro/produits/creer/publier");
  });
});
