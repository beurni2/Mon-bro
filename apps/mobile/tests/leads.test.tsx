// M05 · Demandes as a person uses it (docs/plans/stage-2-app-pro-demandes.md), over Expo Router's
// testing library and the fake API in tests/fake-api.ts, which plants in every lead what the server
// never sends a shop (a budget, a buyer's name and phone, LEAD_SENTINELS):
// - the list shows each lead with the registered product it matched, and nothing planted reaches the
//   screen, the cache or the phone's storage (T8, T9); the reference photo's signed URL is shown in
//   the detail and never kept on the phone (T14);
// - another branch chosen shows its own leads and none of the first's; an answer naming another
//   branch is refused (T20);
// - each refresh replaces the kept copy, so a lead the server no longer lists leaves the phone (T65);
//   a lead the branch may no longer read reads "Demande indisponible", like one that ended, and
//   leaves the list (T7, FQ69);
// - F17 to F21 by state, and a role without `answer_requests` reads nothing.
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { formatAmount } from "@monbro/domain/format";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  installFakeApi,
  json,
  LEAD_SENTINELS,
  pissy,
  POLO_M,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const LEADS = `/v1/branches/${BRANCH}/leads`;

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, in Gounghin, and has registered the TCL new. */
function awa(zones = [gounghin]) {
  addMerchant("Maison Awa", zones, "approved");
  registered(BRANCH, TCL);
}

async function open(url = "/pro/demandes") {
  signIn();
  return renderRouter(app, { initialUrl: url });
}

/** The cache's own retries, a second and two apart. */
const waitRetries = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });

const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
const shown = () => JSON.stringify(screen.toJSON());
const planted = [
  String(LEAD_SENTINELS.budget),
  LEAD_SENTINELS.name,
  LEAD_SENTINELS.phone,
  formatAmount(LEAD_SENTINELS.budget),
];

const expectNonePlanted = (text: string) => {
  for (const one of planted) expect(text).not.toContain(one);
};

test("the list shows each lead with the product it matched, its terms and expiry; nothing planted reaches the screen, the cache or the phone", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  expect(screen.getByText(tp("leads.only"))).toBeTruthy();
  expect(screen.getByText("Téléviseur 43 pouces")).toBeTruthy();
  expect(screen.getByTestId(`leads-quantity-${lead.id}`).props.accessibilityLabel).toBe("Quantité, 1");
  expect(screen.getByTestId(`leads-condition-${lead.id}`).props.accessibilityLabel).toBe("État, Neuf");
  // The required attributes alone; "Résolution", a preference, isn't one.
  expect(screen.getByTestId(`leads-required-${lead.id}`).props.accessibilityLabel).toBe(
    "Exigences, 43 pouces · Smart TV · Wi-Fi",
  );
  expect(screen.getByText(tp("leads.expires", { date: "12 décembre à 10 h" }))).toBeTruthy();
  expect(screen.getByText(tp("leads.yours"))).toBeTruthy();
  expect(screen.getByText("TCL 43″ Smart TV Wi-Fi")).toBeTruthy();
  expect(
    (await screen.findByTestId(`leads-registration-${lead.matches[0]?.registration_id ?? ""}`)).props
      .accessibilityLabel,
  ).toBe("Inscription, Active");
  expect(screen.queryByTestId(`leads-badge-${lead.id}`)).toBeNull();
  expectNonePlanted(shown());
  expectNonePlanted(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .findAll()
        .map((one) => one.state.data),
    ),
  );
  const saved = savedCache();
  expect(saved).toContain(lead.id);
  expectNonePlanted(saved);
});

test("a lead's detail shows what the buyer shared, its photo through the signed URL, never kept on the phone", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  await fireEvent.press(await screen.findByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-open")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.open"))).toBeTruthy();
  expect(screen.getByText(tp("leads.allBrands"))).toBeTruthy();
  expect(screen.getByText(tp("leads.version", { revision: 1 }))).toBeTruthy();
  expect(screen.getByTestId("lead-preference-resolution").props.accessibilityLabel).toBe(
    `${tp("leads.preference", { label: "Résolution" })}, 4K`,
  );
  expect(screen.getByTestId("lead-warranty").props.accessibilityLabel).toBe(
    `${tp("leads.warranty")}, ${tp("leads.warranties.not_needed")}`,
  );
  expect(screen.getByTestId("lead-alternatives").props.accessibilityLabel).toBe(
    `${tp("leads.alternatives")}, ${tp("leads.alternativesYes")}`,
  );
  expect(screen.getByTestId("lead-description").props.children).toBe("Pour le salon, avec la télécommande.");
  const photo = lead.photos[0];
  expect(screen.getByTestId(`lead-photo-${photo?.id ?? ""}`).props.source).toEqual({ uri: photo?.url });
  expect(screen.getByLabelText(tp("leads.photoSpoken"))).toBeTruthy();
  // The matched registration, with what Mes produits says of it.
  expect(await screen.findByText(tp("products.availability.unknown"))).toBeTruthy();
  expectNonePlanted(shown());
  // In memory for the screen, never on the phone (T14).
  expect(JSON.stringify(queryClient.getQueryData(keys.branch(BRANCH, "lead", lead.id)))).toContain(
    "lead-photo-sentinel",
  );
  const saved = savedCache();
  expect(saved).not.toContain("lead-photo-sentinel");
  expect(saved).not.toContain(lead.description);
  expectNonePlanted(saved);
});

test("another branch chosen shows its own leads, none of the first's (T20)", async () => {
  awa([gounghin, pissy]);
  registered("brn_mer_1_2", POLO_M);
  const tv = addLead(BRANCH);
  const polo = addLead("brn_mer_1_2", { title: "Polo en coton", requirements: [] });
  await open();
  expect(await screen.findByTestId(`leads-item-${tv.id}`)).toBeTruthy();
  await act(() => {
    navigation.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  await act(() => {
    navigation.navigate("/pro/demandes");
  });
  expect(await screen.findByTestId(`leads-item-${polo.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`leads-item-${tv.id}`)).toBeNull();
  expect(screen.queryByText("Téléviseur 43 pouces")).toBeNull();
  expect(sent("GET", "/v1/branches/brn_mer_1_2/leads")).toHaveLength(1);
});

test("an answer naming another branch's lead is refused: nothing of it is shown or kept (T20)", async () => {
  awa([gounghin, pissy]);
  const lead = addLead(BRANCH);
  const elsewhere = () =>
    Promise.resolve(
      json(200, {
        items: [{ ...lead, branch: world.pro.branches[1]?.branch, title: "Ailleurs" }],
        server_time: lead.server_time,
      }),
    );
  // The read's own retries too.
  reply(`GET ${LEADS}`, elsewhere, elsewhere, elsewhere);
  await open();
  await waitRetries();
  expect(await screen.findByTestId("leads-stopped")).toBeTruthy();
  expect(screen.queryByText("Ailleurs")).toBeNull();
  expect(savedCache()).not.toContain("Ailleurs");
});

test("each refresh replaces the kept copy: a lead the server no longer lists leaves the screen and the phone (T65)", async () => {
  awa();
  const kept = addLead(BRANCH);
  const dropped = addLead(BRANCH, { title: "Téléviseur 50 pouces" });
  await open();
  expect(await screen.findByTestId(`leads-item-${dropped.id}`)).toBeTruthy();
  expect(savedCache()).toContain(dropped.id);
  world.leads.set(BRANCH, [kept]);
  await act(() => queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "leads"), exact: true }));
  expect(await screen.findByTestId(`leads-item-${kept.id}`)).toBeTruthy();
  expect(screen.queryByTestId(`leads-item-${dropped.id}`)).toBeNull();
  expect(savedCache()).not.toContain(dropped.id);
});

test("a lead the branch may no longer read reads Demande indisponible, keeps the branch's other data, and leaves the list (T7)", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  expect(await screen.findByTestId(`leads-registration-${lead.matches[0]?.registration_id ?? ""}`)).toBeTruthy();
  world.leads.set(BRANCH, []);
  const before = sent("GET", LEADS).length;
  await fireEvent.press(screen.getByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-gone")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.gone"))).toBeTruthy();
  expect(screen.getByTestId("lead-closed-line").props.children).toBe(tp("leads.closedBody"));
  expect(screen.queryByTestId("lead-offer")).toBeNull();
  // NOT_FOUND here is no lost access: Mes produits' list stays.
  expect(queryClient.getQueryData(keys.branch(BRANCH, "products"))).toBeDefined();
  expect(sent("GET", LEADS).length).toBeGreaterThan(before);
  expect(savedCache()).not.toContain(lead.id);
});

test("F18: an offer to reconfirm after the buyer's revision says so, with its old total", async () => {
  awa();
  const lead = addLead(BRANCH, { revision: 2 });
  addOffer(lead, { state: "to_reconfirm" });
  await open();
  expect(await screen.findByTestId(`leads-badge-${lead.id}`)).toBeTruthy();
  expect(screen.getByText(tp("leads.badges.to_reconfirm"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-reconfirm")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.reconfirm"))).toBeTruthy();
  expect(screen.getByText(tp("leads.version", { revision: 2 }))).toBeTruthy();
  expect(await screen.findByText(tp("leads.suspendedBodyOne", { revision: 1 }))).toBeTruthy();
  expect(screen.getByTestId("lead-offer-total").props.accessibilityLabel).toBe(
    `${tp("leads.oldTotalOne")}, ${formatAmount(135_000)}`,
  );
  expect(screen.getByTestId("lead-offer-badge")).toBeTruthy();
});

test("F20: a lead already answered shows the offer's state, total, warranty and validity", async () => {
  awa();
  const lead = addLead(BRANCH, { quantity: 2 });
  addOffer(lead);
  await open();
  expect(await screen.findByText(tp("leads.badges.sent"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-answered")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.answered"))).toBeTruthy();
  expect((await screen.findByTestId("lead-offer-total")).props.accessibilityLabel).toBe(
    `${tp("leads.yourTotal", { count: 2 })}, ${formatAmount(270_000)}`,
  );
  expect(screen.getByTestId("lead-offer-warranty").props.accessibilityLabel).toBe(
    `${tp("leads.offerWarranty")}, ${tp("leads.months", { count: 12 })}`,
  );
  expect(screen.getByText(tp("leads.validUntil", { date: "11 décembre à 18 h" }))).toBeTruthy();
  expectNonePlanted(shown());
});

test("F19: a lead past its expiry by the server's time reads as expired, and Revenir aux demandes reads the list again", async () => {
  awa();
  const lead = addLead(BRANCH, { expires_at: "2026-12-09T08:00:00.000Z" });
  await open();
  await fireEvent.press(await screen.findByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-expired")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.expired"))).toBeTruthy();
  expect(screen.getByText(tp("leads.expiredBody"))).toBeTruthy();
  expect(screen.getByText("9 décembre à 8 h")).toBeTruthy();
  const before = sent("GET", LEADS).length;
  await fireEvent.press(screen.getByTestId("lead-back-list"));
  expect(await screen.findByTestId("leads")).toBeTruthy();
  expect(sent("GET", LEADS).length).toBeGreaterThan(before);
});

test("F21: a lead that ended reads the same neutral words whatever ended it, its offer readable in full", async () => {
  awa();
  const lead = addLead(BRANCH, { state: "ended" });
  addOffer(lead, { state: "ended", fees: [{ label: "Installation", amount_xof: 5_000 }], total_xof: 140_000 });
  await open();
  expect(await screen.findByText(tp("leads.badges.leadEnded"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-closed")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.closed"))).toBeTruthy();
  expect(await screen.findByText(tp("leads.badges.ended"))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("leads.unitPrice")}, ${formatAmount(135_000)}`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("leads.fees")}, ${formatAmount(5_000)}`)).toBeTruthy();
  expect(screen.getByTestId("lead-offer-total").props.accessibilityLabel).toBe(
    `${tp("leads.totalOne")}, ${formatAmount(140_000)}`,
  );
  expect(screen.getByText(tp("leads.historyNote"))).toBeTruthy();
  // The request itself isn't shown again, nor anything the buyer shared.
  expect(screen.queryByTestId("lead-request")).toBeNull();
  expect(screen.queryByTestId("lead-shared")).toBeNull();
});

test("a paused lead says no offer is taken for now", async () => {
  awa();
  const lead = addLead(BRANCH, { state: "paused" });
  await open();
  expect(await screen.findByText(tp("leads.badges.paused"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-open-${lead.id}`));
  expect(await screen.findByTestId("lead-paused")).toBeTruthy();
  expect(screen.getByText(tp("leads.pausedBody"))).toBeTruthy();
});

test("the branch's offer not read says so with Réessayer, which reads it again", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  const lost = new TypeError("Network request failed");
  // The read's own retries too.
  reply(`GET /v1/branches/${BRANCH}/offers/${offer.id}`, lost, lost, lost);
  await open(`/pro/demandes/demande?id=${lead.id}`);
  await waitRetries();
  expect(await screen.findByTestId("lead-offer-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("lead-offer-retry"));
  expect(await screen.findByTestId("lead-offer")).toBeTruthy();
});

test("with no lead, M05 / Aucune demande, with the way to Mes produits", async () => {
  awa();
  const router = await open();
  expect(await screen.findByTestId("pro-requests")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("leads-to-products"));
  expect(router.getPathname()).toBe("/pro/boutique/produits");
});

test("a role without the right to answer sees Demandes refused and reads no lead", async () => {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles: ["cashier"],
        capabilities: ["confirm_pickups"],
      },
    ],
    invitations: [],
  };
  await open();
  expect(await screen.findByTestId("denied-requests")).toBeTruthy();
  expect(world.calls.filter((call) => call.path.includes("/leads"))).toEqual([]);
});

test("offline, the list shows what was read with the time of its last answer", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("leads-stale")).toBeTruthy();
  expect(screen.getByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
});
