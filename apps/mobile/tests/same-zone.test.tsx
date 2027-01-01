// Two shops of one business in the same zone (T20): Espace Pro says which one a page is about by its own name, and takes
// no second shop there under a name another already has.
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { registerDraft } from "../src/pro/drafts.ts";
import {
  addGrant,
  addLead,
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  pissy,
  published,
  registered,
  removeFakeApi,
  reply,
  reservation,
  RIZ,
  sent,
  session,
  stockAt,
  TCL,
  theirOffer,
  thread,
  world,
} from "./fake-api.ts";
import { proBranch } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const MARKET = "brn_mer_1_2";

const settle = (ms = 1_000) => act(() => jest.advanceTimersByTimeAsync(ms));
const press = async (testID: string) => {
  await act(() => fireEvent.press(screen.getByTestId(testID)));
  await settle();
};
const type = async (testID: string, words: string) => {
  await act(() => fireEvent.changeText(screen.getByTestId(testID), words));
};

/** Ben's business, approved, with the shops named, each in its zone. */
function business(...shops: { name: string; zone?: typeof gounghin; state?: "rejected" }[]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  const merchant = addMerchant(
    "Maison Awa",
    shops.map((one) => one.zone ?? gounghin),
    "approved",
  );
  shops.forEach(({ name, state }, index) => {
    const id = `brn_mer_1_${String(index + 1)}`;
    const place = world.branches.get(id);
    if (!place) throw new Error(`no shop ${id}`);
    place.ref = { ...place.ref, name };
    merchant.branches[index] = place.ref;
    place.hours = [{ day: "monday", opens: "08:00", closes: "18:00" }];
    if (state) place.check = { state, requested_items: [], reason: "Adresse introuvable.", version: 1 };
    world.pro.branches = world.pro.branches.map((one) =>
      one.branch.id === id
        ? { ...one, branch: { ...one.branch, name }, ...(state ? { check_state: state } : {}) }
        : one,
    );
  });
}

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

test("the header, the switch and its question name each by its own name, and the team's pages too", async () => {
  business({ name: "Maison Awa" }, { name: "Maison Awa · Marché" });
  await open("/pro/accueil");
  expect(proBranch()).toBe("Gounghin");
  await act(() => {
    navigation.push("/pro/boutique/changer");
  });
  await settle();
  const said = screen
    .getAllByTestId(/^switch-branch-/)
    .map((row) => (row.props as { accessibilityLabel: string }).accessibilityLabel.split(", ")[0]);
  expect(said).toEqual(["Gounghin", "Marché"]);
  await press(`switch-branch-${MARKET}`);
  expect(screen.getByText(tp("branches.open", { business: "Maison Awa", zone: "Marché" }))).toBeTruthy();
  await press("switch-open");
  expect(proBranch()).toBe("Marché");
  // Whom one invites, and where: both shops to choose from, apart.
  await act(() => {
    navigation.push("/pro/boutique/inviter");
  });
  await settle();
  for (const zone of ["Gounghin", "Marché"])
    expect(screen.getAllByText(tp("branches.scope", { business: "Maison Awa", zone })).length).toBeGreaterThan(0);
  await press("staff-branch-brn_mer_1_2");
  await type("staff-phone", "70 11 22 27");
  await press("staff-role-cashier");
  await press("staff-send");
  expect(within(screen.getByTestId("staff-sent")).getAllByText(/Maison Awa · Marché/u).length).toBeGreaterThan(0);
});

test("withdrawing an access, changing with a draft open, a stock count and a conversation each name the right one", async () => {
  business({ name: "Maison Awa" }, { name: "Maison Awa · Marché" });
  const merchant = world.merchants.get("mer_1");
  if (!merchant) throw new Error("no business");
  addGrant(merchant, "cashier", { branchAt: 1, member: { display_name: "Awa", phone_suffix: "42" } });
  registered(MARKET, TCL, { condition: "new", availability: "available" });
  stockAt(MARKET, RIZ, { on_hand: 12 });
  const lead = addLead(MARKET);
  thread(lead.id, lead.branch, [{ author: "branch", body: "Bonjour, nous l’avons." }]);
  const branch = world.branches.get(MARKET)?.ref;
  const intent = published({ offers_received: 1, state: "reserved" });
  reservation(theirOffer(intent, { state: "reserved", ...(branch ? { branch } : {}) }), { purchase_id: "pur_ready" });
  await open("/pro/boutique/changer");
  await press(`switch-branch-${MARKET}`);
  await press("switch-open");
  const go = async (url: string) => {
    await act(() => {
      navigation.push(url);
    });
    await settle();
  };
  await go("/pro/boutique/membre?grant=grt_2");
  await press("staff-revoke");
  expect(
    screen.getByText(tp("staff.askBody", { name: "Awa", business: "Maison Awa", zone: "Gounghin (Marché)" })),
  ).toBeTruthy();
  await go(`/pro/produits/comptage?variant=${RIZ.id}&condition=new`);
  // In the header, and on the count itself.
  expect(screen.getAllByText(/Maison Awa · Marché/u)).toHaveLength(2);
  await go("/pro/ventes/remise?id=pur_ready");
  expect(within(screen.getByTestId("handover")).getAllByText(/Maison Awa · Marché/u)).toHaveLength(2);
  await go(`/pro/accueil/conversation?demande=${lead.id}`);
  expect(screen.getByText(tp("thread.you", { zone: "Marché" }))).toBeTruthy();
  const forget = registerDraft(MARKET, { kind: "answer", discard: jest.fn() });
  await go("/pro/boutique/changer");
  await press("switch-branch-brn_mer_1_1");
  await press("switch-open");
  expect(screen.getByText(tp("branches.keepTitle", { zone: "Gounghin (Marché)" }))).toBeTruthy();
  await act(() => {
    forget();
  });
});

test("two shops of one business someone is invited to are told apart on Boutique and on each invitation", async () => {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  world.pro.invitations = ["Marché", "Gare"].map((name) => ({
    grant_id: `grt_${name}`,
    merchant: { id: "mer_wend", business_name: "Wend" },
    branch: { id: `brn_${name}`, merchant_id: "mer_wend", name: `Wend ${name}`, zone: pissy },
    role: "cashier",
    invited_at: "2026-12-08T10:00:00.000Z",
    capabilities: ["confirm_pickups"],
  }));
  await open("/pro/boutique");
  for (const name of ["Marché", "Gare"])
    expect(
      screen.getByLabelText(tp("staff.openInvitationSpoken", { business: "Wend", zone: `Pissy (${name})` })),
    ).toBeTruthy();
  await press("invitation-grt_Gare");
  expect(screen.getByTestId("staff-invitation")).toHaveTextContent(/Gare/u);
  expect(screen.getByTestId("staff-invitation")).not.toHaveTextContent(/Pissy|Marché/u);
});

test("the application as it was sent names the shop it's about", async () => {
  business({ name: "Maison Awa" }, { name: "Maison Awa · Marché" });
  await open("/pro/boutique/changer");
  await press(`switch-branch-${MARKET}`);
  await press("switch-open");
  await act(() => {
    navigation.push("/pro/boutique/dossier");
  });
  await settle();
  expect(within(screen.getByTestId("file-view")).getByLabelText(`${tp("file.branch")}, Marché`)).toBeTruthy();
});

test("a shop completed before its file goes is named the same way over its form", async () => {
  business({ name: "Maison Awa" }, { name: "Maison Awa · Marché" });
  const merchant = world.merchants.get("mer_1");
  if (!merchant) throw new Error("no business");
  merchant.verification = { ...merchant.verification, status: "draft" };
  await open("/pro/boutique/changer");
  await press(`switch-branch-${MARKET}`);
  await press("switch-open");
  await act(() => {
    navigation.push("/inscription/boutique");
  });
  await settle();
  expect(screen.getByTestId("register-branch")).toBeTruthy();
  expect(proBranch()).toBe("Marché");
});

test("one shop in each zone reads by its zone, whatever its name", async () => {
  business({ name: "Maison Awa" }, { name: "Maison Awa · Marché", zone: pissy });
  await open("/pro/boutique/changer");
  const said = screen
    .getAllByTestId(/^switch-branch-/)
    .map((row) => (row.props as { accessibilityLabel: string }).accessibilityLabel.split(", ")[0]);
  expect(said).toEqual(["Gounghin", "Pissy"]);
});

const SAME = () => tp("storefront.errors.sameName", { zone: "Gounghin" });

/** « Ajouter une boutique », filled for Gounghin. */
async function adding(name?: string) {
  await open("/pro/boutique/ajouter");
  await type("register-address", "Rue 12.34");
  if (name !== undefined) await type("register-branch-name", name);
  await press("register-zone");
  await press(`register-zone-${gounghin.id}`);
}

test("a second shop in the zone under the same name is refused on its name, and goes with another", async () => {
  business({ name: "Maison Awa" });
  await adding("maison awa ");
  await press("register-add-branch");
  expect(screen.getByText(SAME())).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/branches")).toHaveLength(0);
  await type("register-branch-name", "Maison Awa · Marché");
  await press("register-add-branch");
  await settle(3_000);
  expect(sent("POST", "/v1/merchants/mer_1/branches").map((call) => call.body)).toEqual([
    expect.objectContaining({ name: "Maison Awa · Marché" }),
  ]);
});

test("a try whose answer was lost is sent again as it was: its own shop, listed since, isn't another", async () => {
  business({ name: "Maison Awa" });
  await adding("Maison Awa · Marché");
  reply("POST /v1/merchants/mer_1/branches", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("register-add-branch");
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["pro"] });
  });
  await settle();
  await press("register-retry");
  await settle(3_000);
  expect(screen.queryByText(SAME())).toBeNull();
  const [first, second] = sent("POST", "/v1/merchants/mer_1/branches");
  expect(second?.key).toBe(first?.key);
});

test("a shop that was refused is added again under its own name (FQ146)", async () => {
  business({ name: "Maison Awa", zone: pissy }, { name: "Maison Awa · Marché", state: "rejected" });
  await adding("Maison Awa · Marché");
  await press("register-add-branch");
  await settle(3_000);
  expect(screen.queryByText(SAME())).toBeNull();
  expect(sent("POST", "/v1/merchants/mer_1/branches")).toHaveLength(1);
});

test("a shop's fiche refuses the name of another in its zone, and keeps its own", async () => {
  business({ name: "Maison Awa" }, { name: "Maison Awa · Marché" });
  await open("/pro/boutique/fiche");
  await type("fiche-name", "Maison Awa · marché");
  await press("fiche-save");
  expect(screen.getByText(SAME())).toBeTruthy();
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1")).toHaveLength(0);
  // Its own, written another way, is no one else's.
  await type("fiche-name", "MAISON AWA");
  await press("fiche-save");
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1").map((call) => call.body)).toEqual([{ name: "MAISON AWA" }]);
});

test("two shops that already share a name: another change of the fiche goes, the name alone is asked about", async () => {
  business({ name: "Maison Awa" }, { name: "maison awa" });
  await open("/pro/boutique/fiche");
  await type("fiche-address", "Rue 14.20");
  await press("fiche-save");
  expect(screen.queryByText(SAME())).toBeNull();
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1").map((call) => call.body)).toEqual([{ address: "Rue 14.20" }]);
});

test("a name refused in one zone goes in another: choosing the zone takes the refusal away", async () => {
  business({ name: "Maison Awa" });
  await adding("Maison Awa · Gounghin");
  await press("register-add-branch");
  expect(screen.getByText(SAME())).toBeTruthy();
  await press("register-zone");
  await press(`register-zone-${pissy.id}`);
  expect(screen.queryByText(SAME())).toBeNull();
  await press("register-add-branch");
  await settle(3_000);
  expect(sent("POST", "/v1/merchants/mer_1/branches")).toHaveLength(1);
});
