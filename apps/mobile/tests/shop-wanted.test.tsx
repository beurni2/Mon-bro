// The Plans d'achat a shop could answer (Stage 7, slice 6; M23; spec §7, §8, §18, §29; ux §16; P02, P07; T1, T7, T9, T12, T18,
// T20, T31, T52, T54, T65, T66; docs/plans/stage-7-app-answer.md), over Expo Router's testing library and the fake API:
// - Accueil's own part: how many can collect at this shop, and nothing when there are none or for who may not read them;
// - one of them: the counts by zone, never added up, and never a buyer but the first name its creator agreed to show;
// - answering with a new Plan d'offre, published in one command that names it, or with the one that runs, as it is;
// - a Plan d'achat that ends meanwhile: nothing is published by mistake, and the plan can go without it.
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";
import { onlineManager } from "@tanstack/react-query";

import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import { forgetPlans, restorePlans } from "../src/pro/planDrafts.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  pissy,
  PLAN_SENTINELS,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  stockAt,
  TCL,
  wanted,
  world,
  type Entry,
  type FakeWanted,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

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
  forgetDrafts();
  forgetPlans();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const LIST = `/v1/branches/${BRANCH}/buying-plans`;
const PLANS = `/v1/branches/${BRANCH}/campaigns`;
const TV_A: Entry = { ...TCL, id: "var_tv_a", title: "Hisense 43 pouces", attributes: [] };
const TV_B: Entry = { ...TCL, id: "var_tv_b", title: "Samsung 43 pouces", attributes: [] };
const PRODUCT = `bpr_1_${TV_A.id}`;
const NOTE = "mb.pro.plans.v1";
const CLERK = { roles: ["sales_clerk"], capabilities: ["answer_requests", "confirm_prices"] };
const CASHIER = { roles: ["cashier"], capabilities: ["confirm_pickups"] };
const FINANCE = { roles: ["finance"], capabilities: ["view_settlements"] };

const settle = (ms = 700) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const spoken = (testID: string) => plain(screen.getByTestId(testID).props.accessibilityLabel);
const body = (one: { body?: unknown } | undefined) => one?.body as Record<string, unknown>;

/** Boutique A in Gounghin, approved, with 38 televisions, and Ben's Plan d'achat for one. */
function boutique(role?: { roles: string[]; capabilities: string[] }, more: Partial<FakeWanted> = {}) {
  addMerchant("Boutique A", [gounghin], "approved");
  const branch = world.branches.get(BRANCH);
  if (branch)
    branch.hours = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((day) => ({
      day,
      opens: "08:00",
      closes: "18:00",
    }));
  const access = world.pro.branches[0];
  if (role && access) world.pro.branches[0] = { ...access, ...role };
  registered(BRANCH, TV_A, { availability: "available" });
  stockAt(BRANCH, { id: TV_A.id, label: TV_A.title } as never, { on_hand: 38 });
  return wanted({
    interested: 47,
    inZone: { [gounghin.id]: 38, [pissy.id]: 32 },
    fits: [TV_A.id, TV_B.id],
    ...more,
  });
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}
const page = (plan: FakeWanted) => `/pro/accueil/plan-d-achat?id=${plan.id}`;

/** M13's two pages filled. */
async function write() {
  await type("plan-places", "30");
  await type("plan-price-1", "15000");
  await type("plan-from-2", "10");
  await type("plan-price-2", "13500");
  await press("plan-upfront-deposit");
  await type("plan-deposit", "3000");
  await press("plan-next");
  await press("plan-warranty");
  await press("plan-warranty-12");
  await press("plan-end-day");
  await press("plan-end-day-2026-12-11");
  await type("plan-end-time", "18 h");
  await settle();
  expect(screen.getByTestId("plan-edition")).toBeTruthy();
}
/** A Plan d'offre of the television published before, on its own. */
function runs(more: Record<string, unknown> = {}) {
  const row = world.products.get(BRANCH)?.[0];
  world.planDesk.published.push({
    id: "pl_run",
    state: "open",
    registration_id: PRODUCT,
    product: { variant: row?.variant, condition: "new" },
    stops: [],
    pickup: { place: { id: BRANCH } },
    ...more,
  });
}

test("Accueil says it in a part of its own: what they want, the price hoped for, and how many can come here", async () => {
  const plan = boutique();
  await open("/pro/accueil");
  expect(screen.getByTestId("wanteds")).toHaveTextContent("Plans d’achat");
  const card = `wanted-${plan.id}`;
  expect(spoken(card)).toMatch(
    /^Téléviseur 43 pouces\. Neuf · Prix souhaité : 110000 francs CFA\. 38 acheteurs à Gounghin/u,
  );
  // No buyer, not even its creator, is named there, and everyone's count isn't this shop's.
  expect(spoken(card)).not.toMatch(/Ben|47/u);
  await press(card);
  expect(screen).toHavePathname("/pro/accueil/plan-d-achat");
  expect(screen.getByTestId("wanted")).toBeTruthy();
});

test("with none there's no part for them, and nothing else changes", async () => {
  boutique(undefined, { fits: [] });
  await open("/pro/accueil");
  expect(screen.queryByTestId("wanteds")).toBeNull();
  expect(screen.getByTestId("pro-home-none")).toBeTruthy();
});

test("one that waits is enough for the page not to say that nothing does", async () => {
  boutique();
  await open("/pro/accueil");
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
});

test("one answered comes after those to answer, and says so", async () => {
  const first = boutique();
  const second = wanted({ title: "Téléviseur à prendre", fits: [TV_A.id], startedAt: "2026-12-01T09:20:00.000Z" });
  runs();
  first.answers = [{ campaign_id: "pl_run", answered_at: world.priceTime }];
  await open("/pro/accueil");
  const cards = screen.getAllByTestId(/^wanted-pa_\d+$/u).map((one) => String(one.props.testID));
  expect(cards).toEqual([`wanted-${second.id}`, `wanted-${first.id}`]);
  expect(screen.getByTestId(`wanted-${first.id}-answered`)).toHaveTextContent("Votre boutique a répondu");
});

test.each([
  ["cashier", CASHIER],
  ["finance", FINANCE],
])("the %s asks for none, and a link leads them back (T20)", async (_, role) => {
  const plan = boutique(role);
  await open(page(plan));
  expect(screen).toHavePathname("/pro/accueil");
  expect(sent("GET", LIST)).toHaveLength(0);
  expect(sent("GET", `${LIST}/${plan.id}`)).toHaveLength(0);
});

test("the list failing is said, over the rest, and read again", async () => {
  const plan = boutique();
  reply(`GET ${LIST}`, () => Promise.resolve(refusal(422, "INVALID_REQUEST")));
  await open("/pro/accueil");
  expect(screen.getByTestId("wanteds-failed")).toBeTruthy();
  expect(screen.getByTestId("pro-home")).toBeTruthy();
  await press("wanteds-retry");
  expect(screen.getByTestId(`wanted-${plan.id}`)).toBeTruthy();
});

test("nothing could be read at all: one panel says it, not one for each part", async () => {
  boutique();
  reply(`GET /v1/branches/${BRANCH}/dashboard`, () => Promise.resolve(refusal(422, "INVALID_REQUEST")));
  reply(`GET ${LIST}`, () => Promise.resolve(refusal(422, "INVALID_REQUEST")));
  await open("/pro/accueil");
  expect(screen.getByTestId("pro-home")).toBeTruthy();
  expect(screen.queryByTestId("wanteds-failed")).toBeNull();
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
});

test("the phone keeps what the list says and nothing planted beside it; the page itself stays in memory", async () => {
  const plan = boutique();
  await open("/pro/accueil");
  await press(`wanted-${plan.id}`);
  const kept = persisted();
  expect(kept).toContain('"wanteds"');
  expect(kept).not.toContain('"wanted"');
  // What the fake planted beside what the contract says (T9).
  for (const planted of Object.values(PLAN_SENTINELS)) expect(kept).not.toContain(String(planted));
});

test("one plan: 38 can come here of the 47, each zone's count apart, and the only name is its creator's", async () => {
  const plan = boutique();
  await open(page(plan));
  expect(spoken("wanted-buyers")).toBe("38 acheteurs peuvent retirer à Gounghin, sur 47 intéressés");
  expect(spoken("wanted-desired")).toBe("Prix souhaité, 110000 francs CFA");
  expect(screen.getByText("Plan lancé par Ben")).toBeTruthy();
  expect(screen.getByText("Chaque acheteur décidera seul de payer ou non.")).toBeTruthy();
  expect(screen.queryByTestId("wanted-zones-list")).toBeNull();
  await press("wanted-zones");
  const zones = screen.getByTestId("wanted-zones-list");
  expect(zones).toHaveTextContent(/Gounghin.*38 acheteurs.*Pissy.*32 acheteurs/u);
  expect(zones).toHaveTextContent(/Le même acheteur peut compter dans plusieurs zones\.$/u);
  // Never a sum of them.
  expect(screen.queryByText(/70/u)).toBeNull();
});

test("alone in its zone, and one buyer only: the words follow", async () => {
  const plan = boutique(undefined, { interested: 1, inZone: { [gounghin.id]: 1 }, zones: [gounghin] });
  await open(page(plan));
  expect(spoken("wanted-buyers")).toBe("1 acheteur peut retirer à Gounghin");
  expect(screen.queryByTestId("wanted-zones")).toBeNull();
});

test("a sales clerk reads it without a button (T20)", async () => {
  const plan = boutique(CLERK);
  await open(page(plan));
  expect(screen.getByTestId("wanted-buyers")).toBeTruthy();
  for (const gone of ["wanted-create", "wanted-propose", "wanted-see"]) expect(screen.queryByTestId(gone)).toBeNull();
});

test("« Créer un Plan d'offre » opens the two pages for its product, which say what they answer, and one command answers it", async () => {
  const plan = boutique();
  await open(page(plan));
  await press("wanted-create");
  expect(screen).toHavePathname("/pro/produits/creer/pieces");
  expect(screen.getByTestId("plan-answers")).toHaveTextContent(
    /^En réponse au Plan d’achat lancé par Ben : 38 acheteurs à Gounghin\. Prix souhaité : 110 000 F\.$/u,
  );
  await write();
  expect(screen.getByTestId("plan-answers")).toBeTruthy();
  // The app closed meanwhile would still know it.
  expect(SecureStore.__items.get(NOTE)).toContain(`"answers":"${plan.id}"`);
  await press("plan-send");
  const [publication] = sent("POST", PLANS);
  expect(body(publication)).toMatchObject({ registration_id: PRODUCT, buying_plan_id: plan.id });
  expect(screen.getByTestId("plan-answered")).toHaveTextContent("Il répond au Plan d’achat.");
  expect(plan.answers).toHaveLength(1);
  expect(SecureStore.__items.has(NOTE)).toBe(false);
});

test("a plan begun from Produits names no Plan d'achat, even after one was looked at", async () => {
  const plan = boutique();
  await open(page(plan));
  await press("wanted-create");
  const { router } = jest.requireActual<typeof import("expo-router")>("expo-router");
  await act(() => {
    router.dismissTo("/pro/produits/creer");
  });
  await settle();
  await press(`plan-product-${PRODUCT}`);
  expect(screen.queryByTestId("plan-answers")).toBeNull();
  await write();
  await press("plan-send");
  expect(body(sent("POST", PLANS)[0])).not.toHaveProperty("buying_plan_id");
});

test("a lost answer goes again with the same key and the same words, the Plan d'achat among them (T54)", async () => {
  const plan = boutique();
  await open(page(plan));
  await press("wanted-create");
  await write();
  reply(`POST ${PLANS}`, new TypeError("Network request failed"));
  await press("plan-send");
  expect(screen.getByTestId("plan-held")).toBeTruthy();
  await press("plan-send");
  const [first, again] = sent("POST", PLANS);
  expect(again?.headers["Idempotency-Key"]).toBe(first?.headers["Idempotency-Key"]);
  expect(again?.body).toEqual(first?.body);
  expect(screen.getByTestId("plan-answered")).toBeTruthy();
});

/** The command reaches the server, and its answer never comes back. */
const lostAfter = (next: () => Response) => {
  next();
  return Promise.reject<Response>(new TypeError("Network request failed"));
};

test("published, its answer lost, the app closed and the Plan d'achat ended since: the same command says it's published, once (T54)", async () => {
  const plan = boutique();
  await open(page(plan));
  await press("wanted-create");
  await write();
  reply(`POST ${PLANS}`, lostAfter);
  await press("plan-send");
  // What was sent is said, and there's no way to change it.
  expect(screen.getByTestId("plan-held")).toBeTruthy();
  expect(screen.getByTestId("plan-answers")).toHaveTextContent("En réponse à un Plan d’achat.");
  expect(screen.queryByTestId("plan-alone")).toBeNull();
  plan.state = "closed";
  forgetPlans();
  await act(() => restorePlans("tag-ben"));
  await settle();
  await press("plan-send");
  const [first, again] = sent("POST", PLANS);
  expect(again?.headers["Idempotency-Key"]).toBe(first?.headers["Idempotency-Key"]);
  expect(again?.body).toEqual(first?.body);
  expect(world.planDesk.published).toHaveLength(1);
  expect(plan.answers).toHaveLength(1);
  expect(screen.getByTestId("plan-answered")).toBeTruthy();
});

test("« Publier sans y répondre »: what's written stays, and it goes without the Plan d'achat", async () => {
  const plan = boutique();
  await open(page(plan));
  await press("wanted-create");
  await type("plan-places", "30");
  await press("plan-alone");
  expect(screen.queryByTestId("plan-answers")).toBeNull();
  expect(screen.getByTestId("plan-places").props.value).toBe("30");
  await write();
  await press("plan-send");
  expect(body(sent("POST", PLANS)[0])).not.toHaveProperty("buying_plan_id");
  expect(plan.answers ?? []).toHaveLength(0);
});

test("pressed while the phone couldn't read its plans: it still answers once it can", async () => {
  const plan = boutique();
  await open(page(plan));
  const { getItemAsync } = jest.requireMock<{ getItemAsync: jest.Mock }>("expo-secure-store");
  const reads = getItemAsync.getMockImplementation();
  getItemAsync.mockImplementation((name: string) =>
    name === NOTE ? Promise.reject(new Error("locked")) : Promise.resolve(SecureStore.__items.get(name) ?? null),
  );
  await act(() => restorePlans("tag-ben").catch(() => undefined));
  await press("wanted-create");
  expect(screen.getByTestId("plan-waiting")).toBeTruthy();
  getItemAsync.mockImplementation(reads);
  await act(() => restorePlans("tag-ben"));
  await settle();
  expect(screen.getByTestId("plan-answers")).toHaveTextContent(/^En réponse au Plan d’achat lancé par Ben/u);
});

test("the Plan d'achat ends while the shop writes: the page says so, and the plan can go without it", async () => {
  const plan = boutique();
  await open(page(plan));
  await press("wanted-create");
  await write();
  plan.state = "closed";
  await press("plan-send");
  expect(world.planDesk.published).toHaveLength(0);
  expect(screen.getByText(/^Rien n’est publié/u)).toBeTruthy();
  expect(screen.queryByTestId("plan-answers")).toBeNull();
  await press("plan-send");
  const [first, again] = sent("POST", PLANS);
  expect(body(first)).toHaveProperty("buying_plan_id", plan.id);
  expect(body(again)).not.toHaveProperty("buying_plan_id");
  expect(again?.headers["Idempotency-Key"]).not.toBe(first?.headers["Idempotency-Key"]);
  expect(screen.getByTestId("plan-published")).toBeTruthy();
  expect(screen.queryByTestId("plan-answered")).toBeNull();
});

test("known to have ended before the press, it's said on the page and left out of what's sent", async () => {
  const plan = boutique();
  await open(page(plan));
  plan.state = "closed";
  await press("wanted-create");
  await settle(40_000);
  await act(() => queryClient.refetchQueries({ queryKey: ["branch", BRANCH, "wanted"] }));
  await settle();
  expect(screen.getByTestId("plan-answers-over")).toHaveTextContent(/ne peut plus répondre/u);
  await write();
  await press("plan-send");
  expect(sent("POST", PLANS)).toHaveLength(1);
  expect(body(sent("POST", PLANS)[0])).not.toHaveProperty("buying_plan_id");
});

test("« Proposer mon plan en cours »: the plan that runs answers as it is, once, and the page leads to it", async () => {
  const plan = boutique();
  runs();
  await open(page(plan));
  expect(screen.queryByTestId("wanted-create")).toBeNull();
  await press("wanted-propose");
  const [proposal] = sent("POST", `${LIST}/${plan.id}/proposals`);
  expect(proposal?.body).toEqual({ campaign_id: "pl_run" });
  expect(proposal?.headers["Idempotency-Key"]).toBeTruthy();
  expect(screen.getByTestId("wanted-answered")).toHaveTextContent(/^Votre boutique a répondu/u);
  expect(screen.queryByTestId("wanted-propose")).toBeNull();
  await press("wanted-see");
  expect(screen).toHavePathname("/pro/produits/plan");
});

test("its answer lost: the same key goes again, and the page says what became of it", async () => {
  const plan = boutique();
  runs();
  const path = `${LIST}/${plan.id}/proposals`;
  await open(page(plan));
  reply(`POST ${path}`, new TypeError("Network request failed"));
  await press("wanted-propose");
  expect(screen.getByTestId("wanted-notice")).toHaveTextContent("Pas encore confirmé. Réessayez.");
  await press("wanted-propose");
  const [first, again] = sent("POST", path);
  expect(again?.headers["Idempotency-Key"]).toBe(first?.headers["Idempotency-Key"]);
  expect(screen.getByTestId("wanted-answered")).toBeTruthy();
});

test("« Proposer » went through and only its answer was lost: the plan read again says so, and nothing says the contrary", async () => {
  const plan = boutique();
  runs();
  const announced = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await open(page(plan));
  reply(`POST ${LIST}/${plan.id}/proposals`, lostAfter);
  await press("wanted-propose");
  expect(screen.getByTestId("wanted-answered")).toBeTruthy();
  expect(screen.queryByTestId("wanted-notice")).toBeNull();
  expect(plan.answers).toHaveLength(1);
  const heard = announced.mock.calls.map(([text]) => plain(text));
  expect(heard.filter((one) => one.startsWith("Votre boutique a répondu"))).toHaveLength(1);
  expect(heard).not.toContain("Pas encore confirmé. Réessayez.");
});

test("asked to wait, the button waits as long as it's told", async () => {
  const plan = boutique();
  runs();
  const path = `${LIST}/${plan.id}/proposals`;
  await open(page(plan));
  reply(`POST ${path}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 5 }));
  await press("wanted-propose");
  expect(screen.getByTestId("wanted-notice")).toBeTruthy();
  await press("wanted-propose");
  expect(sent("POST", path)).toHaveLength(1);
  await settle(6_000);
  await press("wanted-propose");
  expect(sent("POST", path)).toHaveLength(2);
  expect(screen.getByTestId("wanted-answered")).toBeTruthy();
});

test("a plan that's stopped can't answer, and no other can be created beside it: the page says so", async () => {
  const plan = boutique();
  runs({ stops: ["stopped"] });
  await open(page(plan));
  expect(screen.getByTestId("wanted-stopped")).toBeTruthy();
  for (const none of ["wanted-create", "wanted-propose"]) expect(screen.queryByTestId(none)).toBeNull();
  await press("wanted-see");
  expect(screen).toHavePathname("/pro/produits/plan");
});

test("several of its products fit: the one chosen says what the button does", async () => {
  const plan = boutique();
  registered(BRANCH, TV_B, { availability: "available" });
  runs();
  await open(page(plan));
  expect(screen.getByTestId(`wanted-product-${PRODUCT}`).props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("wanted-propose")).toBeTruthy();
  await press(`wanted-product-bpr_2_${TV_B.id}`);
  expect(screen.queryByTestId("wanted-propose")).toBeNull();
  await press("wanted-create");
  expect(screen).toHaveSearchParams({ produit: `bpr_2_${TV_B.id}` });
});

test("closed by its creator, or never this shop's: the page says one thing for both, and leads back (T7)", async () => {
  const plan = boutique();
  plan.state = "removed";
  await open(page(plan));
  const words = tp("wanted.one.gone");
  expect(screen.getByText(words)).toBeTruthy();
  await press("wanted-home");
  expect(screen).toHavePathname("/pro/accueil");
});

test("it's over at its last moment by the server's clock, without a read (T1)", async () => {
  const plan = boutique();
  plan.endsAt = new Date(Date.parse(world.priceTime) + 20_000).toISOString();
  await open(page(plan));
  expect(screen.getByTestId("wanted")).toBeTruthy();
  await settle(25_000);
  expect(screen.getByTestId("wanted-gone")).toBeTruthy();
});

test("without a connection it's read as it was, and the running plan isn't proposed", async () => {
  const plan = boutique();
  runs();
  await open(page(plan));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("wanted-stale")).toBeTruthy();
  expect(screen.getByTestId("wanted-offline")).toHaveTextContent("Vous pourrez répondre quand la connexion reviendra.");
  await press("wanted-propose");
  expect(sent("POST", `${LIST}/${plan.id}/proposals`)).toHaveLength(0);
});
