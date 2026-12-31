// Over a page shown as last read, in Espace Pro then in the buyer's app, the panel says which of the two it is (T52): the phone has no connection,
// or the connection is there and the server didn't answer. Each page is opened, then read again while the server is down.
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb, tp } from "../src/copy/index.ts";
import {
  addLead,
  addMerchant,
  app,
  askedOf,
  ben,
  gounghin,
  installFakeApi,
  published,
  registered,
  removeFakeApi,
  reservation,
  session,
  stockAt,
  suggested,
  theirOffer,
  thread,
  TCL,
  TV,
  WEND_PISSY,
  world,
  type Branch,
  type Proposal,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
type Role = { roles: string[]; capabilities: string[] };
const CLERK: Role = { roles: ["catalog_clerk"], capabilities: ["confirm_prices"] };
const CASHIER: Role = { roles: ["cashier"], capabilities: ["confirm_pickups"] };
/** One the branch made and Studio hasn't answered. */
const proposalAt = (branch: Branch["ref"]): Proposal => ({
  id: "cpr_tv",
  branch,
  proposed: {
    category_id: "cat_tv",
    product_name: "Smart TV 50 pouces",
    brand: "Écranor",
    pack: { count: 1 },
    specs: [],
    attributes: [],
  },
  photos: [],
  status: "submitted",
  created_at: "2026-12-09T07:00:00.000Z",
  version: 1,
  condition: "new",
  consented_at: "2026-12-09T07:00:00.000Z",
  exchanges: [],
});
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(url: string, role: Role | null = null, status = "approved") {
  addMerchant("Maison Awa", [gounghin], status);
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  if (role) world.pro.branches[0] = { ...access, ...role };
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  stockAt(BRANCH, TV, { on_hand: 10 });
  // Nothing to settle is never said of an old read (tests/catalog.test.tsx): « Stock à régler » has a line here.
  stockAt(BRANCH, TV, { on_hand: 1, free: 0, reserved: 2, uncovered: 1 }, "used");
  askedOf(BRANCH, TCL, ["2026-12-09T07:00:00.000Z"]);
  const lead = addLead(BRANCH);
  const said = { author: "branch", body: "Bonjour, il est en boutique." } as const;
  thread(
    lead.id,
    access.branch,
    Array.from({ length: 35 }, () => said),
  );
  world.money.set(BRANCH, {});
  world.proposals.unshift(proposalAt(access.branch));
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: url });
  await settle();
}
/** Every read of the page asked again, with its own retries. */
async function readAgain() {
  await act(() => {
    void queryClient.refetchQueries({ type: "active" });
  });
  await settle(10_000);
}
const down = () => Promise.resolve(new Response("{}", { status: 503 }));
const cut = () => Promise.reject<Response>(new TypeError("Network request failed"));
const panel = (id: string) => screen.getByTestId(`${id}-stale`);

const PAGES: [name: string, id: string, url: string, role: Role | null][] = [
  ["Accueil", "pro-home", "/pro/accueil", null],
  ["Accueil, a cashier's", "pro-home", "/pro/accueil", CASHIER],
  ["Mes réponses", "answers", "/pro/accueil/reponses", null],
  ["Prix demandés", "asked", `/pro/accueil/prix?id=${TCL.id}`, null],
  ["Offres", "offers", "/pro/offres", null],
  ["Ventes", "sales", "/pro/ventes", null],
  ["Argent de la boutique", "money", "/pro/boutique/argent", null],
  ["Mes produits", "products", "/pro/boutique/produits", null],
  ["Confirmer mes prix", "prices", "/pro/boutique/prix", null],
  ["Stock à régler", "stock", "/pro/boutique/stock", null],
  ["Un article", "stock-history", `/pro/boutique/article?variant=${TV.id}`, null],
  ["Boutique", "shop-menu", "/pro/boutique", null],
  ["Boutique, a clerk's", "shop-menu", "/pro/boutique", CLERK],
  ["La fiche", "fiche", "/pro/boutique/fiche", null],
  ["Les horaires", "hours", "/pro/boutique/horaires", null],
  ["Mon dossier", "file", "/pro/boutique/dossier", null],
  ["Une proposition", "proposal", "/pro/boutique/produits/proposition?id=cpr_tv", null],
  ["L'équipe", "staff", "/pro/boutique/equipe", null],
  ["Une conversation", "thread", "/pro/accueil/conversation?demande=int_1_brn_mer_1_1", null],
  ["Aperçu de la boutique", "preview", "/pro/boutique/apercu", null],
];

test.each(PAGES)(
  "%s: the server doesn't answer, and the page says so, not that the phone is offline (T52)",
  async (_, id, url, role) => {
    await open(url, role);
    expect(screen.queryByTestId(`${id}-stale`)).toBeNull();
    jest.spyOn(globalThis, "fetch").mockImplementation(down);
    await readAgain();
    expect(panel(id)).toHaveTextContent(new RegExp(tp("stopped.unavailableTitle"), "u"));
    expect(panel(id)).toHaveTextContent(/Dernière actualisation\s·\s9\sdécembre/u);
    expect(panel(id)).not.toHaveTextContent(/Hors\sconnexion/u);
  },
);

test.each(PAGES)(
  "%s: what leaves the phone doesn't arrive, and the page says it has no connection (T52)",
  async (_, id, url, role) => {
    await open(url, role);
    jest.spyOn(globalThis, "fetch").mockImplementation(cut);
    await readAgain();
    expect(panel(id)).toHaveTextContent(new RegExp(tp("stopped.staleTitle"), "u"));
    expect(panel(id)).not.toHaveTextContent(new RegExp(tp("stopped.unavailableTitle"), "u"));
  },
);

test("without a connection and with a server that failed before, the page says the phone is offline (T52)", async () => {
  await open("/pro/ventes");
  jest.spyOn(globalThis, "fetch").mockImplementation(down);
  await readAgain();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(panel("sales")).toHaveTextContent(new RegExp(tp("stopped.staleTitle"), "u"));
});

/** The reads whose address matches fail as given; the others go through. */
function failing(...ways: [address: RegExp, how: () => Promise<Response>][]) {
  const real = jest.mocked(globalThis.fetch).getMockImplementation();
  if (!real) throw new Error("no fake API");
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    return ways.find(([one]) => one.test(address))?.[1]() ?? real(input, init);
  });
}

test.each([
  ["Accueil, its prices asked for", "pro-home", "/pro/accueil", /price-inquiries/u],
  ["Accueil, its requests", "pro-home", "/pro/accueil", /\/leads/u],
  ["Accueil, its counts", "pro-home", "/pro/accueil", /\/dashboard/u],
  ["Un article, its history", "stock-history", `/pro/boutique/article?variant=${TV.id}`, /\/stock-movements/u],
  ["Mon dossier, its branch", "file", "/pro/boutique/dossier", new RegExp(`/branches/${BRANCH}$`, "u")],
])("%s alone not answered: the page says so all the same (T52)", async (_, id, url, address) => {
  await open(url);
  failing([address, down]);
  await readAgain();
  expect(panel(id)).toHaveTextContent(new RegExp(tp("stopped.unavailableTitle"), "u"));
});

test.each([
  ["not sent yet", "draft", "file"],
  ["under review", "submitted", "verification"],
  ["sent back", "needs_information", "verification"],
])("Boutique, its file %s: the page says the server didn't answer (T52)", async (_, status, id) => {
  await open("/pro/boutique", null, status);
  jest.spyOn(globalThis, "fetch").mockImplementation(down);
  await readAgain();
  expect(panel(id)).toHaveTextContent(new RegExp(tp("stopped.unavailableTitle"), "u"));
});

test("one read not answered and one that never left: the phone has no connection (T52)", async () => {
  await open("/pro/accueil");
  failing([/price-inquiries/u, cut], [/\/leads/u, down]);
  await readAgain();
  expect(panel("pro-home")).toHaveTextContent(new RegExp(tp("stopped.staleTitle"), "u"));
});

test("an article whose history never came: said once, with one « Réessayer », and never « Rien d’enregistré » (T53)", async () => {
  failing([/\/stock-movements/u, down]);
  await open(`/pro/boutique/article?variant=${TV.id}`);
  await settle(10_000);
  expect(screen.getByTestId("stock-counts")).toBeTruthy();
  expect(screen.queryByText(tp("stock.noMovements"))).toBeNull();
  expect(screen.getAllByText(tp("stopped.retry"))).toHaveLength(1);
  expect(screen.queryByTestId("stock-history-stale")).toBeNull();
  // Then the whole server goes: one panel still, over the page.
  jest.spyOn(globalThis, "fetch").mockImplementation(down);
  await readAgain();
  expect(panel("stock-history")).toBeTruthy();
  expect(screen.getAllByText(tp("stopped.retry"))).toHaveLength(1);
});

const openShopThread = () => open("/pro/accueil/conversation?demande=int_1_brn_mer_1_1");

/** Ben's, with one of each: a request with an offer and its conversation, a reservation, a suggestion. */
async function openBuyer(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  const offer = theirOffer(published({ offers_received: 1 }));
  const said = { author: "branch", body: "Bonjour, il est en boutique." } as const;
  thread(
    "int_1",
    WEND_PISSY,
    Array.from({ length: 35 }, () => said),
  );
  reservation(offer);
  suggested();
  await renderRouter(app, { initialUrl: url });
  await settle();
}

const BUYERS: [name: string, id: string, url: string][] = [
  ["Mes recherches", "searches", "/recherches"],
  ["Mes réservations", "my-reservations", "/moi/reservations"],
  ["Ma réservation", "reservation", "/reservations/res_1"],
  ["Une conversation", "thread-read", "/recherches/int_1/conversation?offre=off_1"],
  ["Une suggestion", "suggestion", "/trouve-moi-ca/suggestion/sug_1"],
];

/** A page's own words, where it has some. */
const FAILED: Record<string, string> = { reservation: tb("reserve.pageFailed") };

test.each(BUYERS)("%s: the server doesn't answer, and the page says so with its time (T52)", async (_, id, url) => {
  await openBuyer(url);
  expect(screen.queryByTestId(`${id}-stale`)).toBeNull();
  const server = jest.mocked(globalThis.fetch).getMockImplementation();
  jest.spyOn(globalThis, "fetch").mockImplementation(down);
  await readAgain();
  expect(panel(id)).toHaveTextContent(new RegExp(FAILED[id] ?? tb("prefs.unavailableTitle"), "u"));
  expect(panel(id)).toHaveTextContent(/Dernière actualisation\s·\s9\sdécembre/u);
  expect(panel(id)).not.toHaveTextContent(/Hors\sconnexion|dernière visite/u);
  // The server back, the panel goes.
  jest.spyOn(globalThis, "fetch").mockImplementation(server);
  await readAgain();
  expect(screen.queryByTestId(`${id}-stale`)).toBeNull();
});

test.each(BUYERS)("%s: what leaves the phone doesn't arrive, and the page says so (T52)", async (_, id, url) => {
  await openBuyer(url);
  jest.spyOn(globalThis, "fetch").mockImplementation(cut);
  await readAgain();
  expect(panel(id)).toHaveTextContent(/Hors\sconnexion/u);
  expect(panel(id)).not.toHaveTextContent(new RegExp(FAILED[id] ?? tb("prefs.unavailableTitle"), "u"));
});

test("Mes recherches: its suggestions alone not answered, the page says so all the same (T52)", async () => {
  await openBuyer("/recherches");
  failing([/\/me\/catalog-suggestions/u, down]);
  await readAgain();
  expect(panel("searches")).toHaveTextContent(new RegExp(tb("prefs.unavailableTitle"), "u"));
});

test.each([
  ["a buyer's", "thread-read", tb("prefs.unavailableTitle"), () => openBuyer(BUYERS[3]?.[2] ?? "")],
  ["a shop's", "thread", tp("stopped.unavailableTitle"), () => openShopThread()],
])(
  "Une conversation, %s: older messages not answered are said, and a read that comes ends it (T52)",
  async (_, id, words, start) => {
    await start();
    const server = jest.mocked(globalThis.fetch).getMockImplementation();
    jest.spyOn(globalThis, "fetch").mockImplementation(down);
    await fireEvent.press(screen.getByTestId("thread-older"));
    await settle(10_000);
    expect(panel(id)).toHaveTextContent(new RegExp(words, "u"));
    jest.spyOn(globalThis, "fetch").mockImplementation(server);
    await readAgain();
    expect(screen.queryByTestId(`${id}-stale`)).toBeNull();
  },
);

test("Mes recherches as last read, the server down: a new request can still be started; offline it can't (T52)", async () => {
  await openBuyer("/recherches");
  jest.spyOn(globalThis, "fetch").mockImplementation(down);
  await readAgain();
  expect(screen.getByTestId("searches-create")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.queryByTestId("searches-create")).toBeNull();
});

test("Mes économies not read again: the savings are named with their time, and no price is said to expire (T47)", async () => {
  await openBuyer("/economies");
  jest.spyOn(globalThis, "fetch").mockImplementation(down);
  await readAgain();
  expect(screen.getByTestId("day-stale")).toHaveTextContent(new RegExp(tb("savings.failed"), "u"));
  expect(screen.getByTestId("day-stale")).toHaveTextContent(/9\sdécembre/u);
  expect(screen.queryByText(tb("daily.stale"))).toBeNull();
});

test("Mes économies never read: the savings are named, not the prices (T47)", async () => {
  failing([/\/me\/savings/u, down]);
  await openBuyer("/economies");
  await settle(10_000);
  expect(screen.getByTestId("day-failed")).toHaveTextContent(new RegExp(tb("savings.failed"), "u"));
  expect(screen.queryByText(tb("daily.failed"))).toBeNull();
});
