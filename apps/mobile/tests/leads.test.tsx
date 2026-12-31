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
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { BADGE_ROOM } from "../src/ui/Card.tsx";
import { ICONS } from "../src/ui/Icon.tsx";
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
  refusal,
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

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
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

test("the list shows each lead on one card: the product, what is required beyond its name, how many and until when; nothing planted reaches the screen, the cache or the phone", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  expect(screen.getByText(tp("leads.line"))).toBeTruthy();
  expect(screen.getByText("Téléviseur 43 pouces")).toBeTruthy();
  // What's required, without what the title says already; "Résolution", a preference, isn't there.
  expect(screen.getByTestId(`leads-needs-${lead.id}`)).toHaveTextContent("Smart TV · Wi-Fi");
  expect(screen.getByTestId(`leads-terms-${lead.id}`)).toHaveTextContent("1 article · Neuf");
  expect(screen.getByText(tp("leads.expires", { date: "12 décembre à 10 h" }))).toBeTruthy();
  // The whole card opens it, and is heard as one, its date in full (T4).
  const card = screen.getByTestId(`leads-item-${lead.id}`);
  expect(card.props.accessibilityRole).toBe("button");
  expect(card.props.accessibilityLabel).toBe(
    [
      "Téléviseur 43 pouces",
      "Smart TV · Wi-Fi",
      "1 article · Neuf",
      tp("leads.expires", { date: formatFullDateTime(lead.expires_at) }),
    ].join(". "),
  );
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
  const lead = addLead(BRANCH, { reference: "P3VN-8JRC" });
  await open();
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.open"))).toBeTruthy();
  expect(screen.getByText("Toutes marques · Smart TV · Wi-Fi")).toBeTruthy();
  expect(screen.getByTestId("lead-terms")).toHaveTextContent("1 article · Neuf");
  expect(screen.getByTestId("lead-wishes").props.children).toBe(tp("leads.wishes", { values: "4K" }));
  // The buyer's own words, quoted, and said as theirs; no warranty asked, so no line about one.
  const words = "Pour le salon, avec la télécommande.";
  expect(screen.getByTestId("lead-description").props.children).toBe(tp("leads.words", { words }));
  expect(screen.getByTestId("lead-description").props.accessibilityLabel).toBe(tp("leads.wordsSpoken", { words }));
  expect(screen.queryByText(/Garantie (?:obligatoire|souhaitée)/u)).toBeNull();
  const photo = lead.photos[0];
  const image = screen.getByTestId(`lead-photo-${photo?.id ?? ""}`);
  // Its small copy; the whole one only once it's opened (tests/photos.test.tsx).
  expect(image.props.source).toEqual([{ uri: photo?.small_url }]);
  // Never cached, in memory or on disk (the contract's PrivatePhoto).
  expect(image.props.cachePolicy).toBe("none");
  expect(screen.getByLabelText(tp("leads.photoSpoken"))).toBeTruthy();
  // The branch's own product it matched, under « Votre offre ».
  expect(within(screen.getByTestId("offer-matches")).getByText("TCL 43″ Smart TV Wi-Fi")).toBeTruthy();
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

/** A request sent to its category's shops, whose buyer takes no other product (ADR-094): the server says nothing the
 * branch may offer. */
const only = {
  accepts_alternatives: false,
  matches: [],
  category: { id: "cat_tv", name: "Téléviseurs" },
};
/** One in the buyer's own words, sent the same way: anything the branch sells of that category may do. */
const wanted = {
  title: "Moulin à maïs électrique",
  product: { kind: "wanted", title: "Moulin à maïs électrique", archived: false } as const,
  requirements: [],
  category: { id: "cat_menager", name: "Électroménager" },
};
type Registered = NonNullable<ReturnType<typeof world.products.get>>[number];
const matchOf = (one: Registered | undefined, alternative = false) => {
  if (!one) throw new Error("no product");
  return { registration_id: one.id, variant: one.variant, condition: one.condition, alternative };
};
/** Back on the request from the tab, once the product was added. */
async function backToLead() {
  const tab = screen.getAllByTestId("tab-demandes").at(-1);
  if (tab) await fireEvent.press(tab);
  await settle();
}

test("a request sent to a category's shops: why it came, and the way to add the product; the offer's form once it's there (ADR-094)", async () => {
  awa();
  const lead = addLead(BRANCH, only);
  await open();
  const note = tp("leads.toCategory", { category: "Téléviseurs" });
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-add-panel")).toBeTruthy();
  expect(screen.getByTestId("lead-note").props.children).toBe(note);
  // Nothing to offer yet: no form, and nothing asked of the guide.
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  expect(sent("GET", `${LEADS}/${lead.id}`)).toHaveLength(1);

  await fireEvent.press(screen.getByTestId("lead-add"));
  await settle();
  expect((screen as unknown as { getPathname(): string }).getPathname()).toBe("/pro/boutique/produits/recherche");
  // Added there with its price; back on the request, it's read again, and the branch may answer.
  lead.matches = [matchOf(world.products.get(BRANCH)?.[0])];
  await backToLead();
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  // The one asked for is there: it's the one offered, with nothing to add.
  expect(screen.queryByTestId("offer-add")).toBeNull();
  expect(screen.queryByTestId(/^offer-choose-/u)).toBeNull();
  expect(sent("GET", `${LEADS}/${lead.id}`).length).toBeGreaterThan(1);
  expect(screen.queryByTestId("lead-add-panel")).toBeNull();
});

test("a request in the buyer's own words: the shop says which of its products answers, or adds the one asked for (ADR-094)", async () => {
  awa();
  const mine = matchOf(world.products.get(BRANCH)?.[0]);
  const lead = addLead(BRANCH, { ...wanted, matches: [mine] });
  await open();
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByText("Moulin à maïs électrique")).toBeTruthy();
  // Its only product of that category isn't taken for the one asked for.
  const choice = () => screen.getByTestId(`offer-choose-${mine.registration_id}`);
  const chosen = () => (choice().props as { accessibilityState?: { checked?: boolean } }).accessibilityState?.checked;
  expect(chosen()).toBe(false);
  expect(within(screen.getByTestId("offer-add")).getByText(tp("leads.addOther"))).toBeTruthy();
  await fireEvent.press(choice());
  expect(chosen()).toBe(true);
  expect(screen.getByTestId("offer-add")).toBeTruthy();

  const reads = sent("GET", `${LEADS}/${lead.id}`).length;
  await fireEvent.press(screen.getByTestId("lead-add"));
  await settle();
  expect((screen as unknown as { getPathname(): string }).getPathname()).toBe("/pro/boutique/produits/recherche");
  const added = {
    ...mine,
    registration_id: "bpr_moulin",
    variant: { ...mine.variant, id: "var_moulin", title: "Moulin" },
  };
  lead.matches = [mine, added];
  await backToLead();
  expect(sent("GET", `${LEADS}/${lead.id}`).length).toBeGreaterThan(reads);
  expect(screen.getByTestId("offer-choose-bpr_moulin")).toBeTruthy();
  // What was chosen before stays chosen.
  expect(chosen()).toBe(true);
});

test("a category's shop with other products alone: marked as such, none chosen for it, and the way to add the one asked for", async () => {
  awa();
  const other = matchOf(world.products.get(BRANCH)?.[0], true);
  const lead = addLead(BRANCH, { category: only.category, matches: [other] });
  await open();
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId(`offer-choose-${other.registration_id}`)).toBeTruthy();
  expect(screen.getByText(tp("leads.alternativeNote"))).toBeTruthy();
  expect(screen.getByTestId("offer-add")).toBeTruthy();
});

test("a buyer who wants it cheaper than what's listed: said on the card and on the request, never at what price (T8)", async () => {
  awa();
  const lead = addLead(BRANCH, { wants_cheaper: true });
  const plain = addLead(BRANCH, { id: "int_plain" });
  await open();
  expect(await screen.findByTestId(`leads-note-${lead.id}`)).toHaveTextContent(tp("leads.cheaperShort"));
  expect(screen.getByTestId(`leads-item-${lead.id}`).props.accessibilityLabel).toContain(tp("leads.cheaperShort"));
  expect(screen.queryByTestId(`leads-note-${plain.id}`)).toBeNull();
  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-note")).toHaveTextContent(tp("leads.cheaper"));
  expectNonePlanted(shown());
  expectNonePlanted(savedCache());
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
  // A list holds nothing typed, so nothing is said to be kept.
  expect(within(await screen.findByTestId("leads-stopped")).getByText(tp("stopped.unavailableBody"))).toBeTruthy();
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
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  // Read before, on Mes produits.
  const products = keys.branch(BRANCH, "products");
  await act(() => queryClient.setQueryData(products, { items: [] }));
  world.leads.set(BRANCH, []);
  const before = sent("GET", LEADS).length;
  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-gone")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.gone"))).toBeTruthy();
  expect(screen.getByTestId("lead-closed-line").props.children).toBe(tp("leads.closedBody"));
  expect(screen.queryByTestId("lead-offer")).toBeNull();
  // NOT_FOUND here is no lost access: Mes produits' list stays.
  expect(queryClient.getQueryData(products)).toBeDefined();
  expect(sent("GET", LEADS).length).toBeGreaterThan(before);
  expect(savedCache()).not.toContain(lead.id);
});

test("F18: an offer to reconfirm after the buyer's revision says so, with its old total", async () => {
  awa();
  const lead = addLead(BRANCH, { revision: 2, reference: "H6PX-2CRV" });
  addOffer(lead, { state: "to_reconfirm" });
  await open();
  expect(await screen.findByTestId(`leads-badge-${lead.id}`)).toBeTruthy();
  expect(screen.getByText(tp("leads.badges.to_reconfirm"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-reconfirm")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.reconfirm"))).toBeTruthy();
  // F18's refresh icon on « Votre offre est suspendue », not a warning.
  const draws = (node: ReturnType<typeof screen.getByTestId>, path: string): boolean =>
    node.props.d === path || node.children.some((child) => typeof child !== "string" && draws(child, path));
  expect(draws(screen.getByTestId("lead-suspended-panel"), ICONS.refresh)).toBe(true);
  expect(screen.getByText(tp("leads.suspendedBody"))).toBeTruthy();
  expect((await screen.findByTestId("lead-offer-total")).props.accessibilityLabel).toBe(
    `${tp("leads.oldTotalOne")}, ${spokenAmount(135_000)}`,
  );
  // On Android the badge read « À », then « À reconfirme » (the shots of ad54963 and fdfc7c2): « À »
  // keeps to « reconfirmer », and the words get a space of room past their width, centred.
  const badge = screen.getByTestId("lead-offer-badge");
  const words = within(badge).getByText(tp("leads.badges.to_reconfirm"));
  expect(words.props.children).toBe(`À\u00A0reconfirmer${BADGE_ROOM}`);
  expect(BADGE_ROOM).toBe(" ");
  expect(StyleSheet.flatten(words.props.style)).toMatchObject({ textAlign: "center" });
});

test("F20: a lead already answered shows the offer's state, total, warranty and validity", async () => {
  awa();
  const lead = addLead(BRANCH, { quantity: 2 });
  addOffer(lead);
  await open();
  expect(await screen.findByText(tp("leads.badges.sent"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-answered")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.answered"))).toBeTruthy();
  expect((await screen.findByTestId("lead-offer-total")).props.accessibilityLabel).toBe(
    `${tp("leads.yourTotal", { count: 2 })}, ${spokenAmount(270_000)}`,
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
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-expired")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.expired"))).toBeTruthy();
  expect(screen.getByText(tp("leads.expiredBody"))).toBeTruthy();
  expect(screen.getByText(tp("leads.expired", { date: "9 décembre à 8 h" }))).toBeTruthy();
  expect(screen.queryByTestId("offer-compose")).toBeNull();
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
  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-closed")).toBeTruthy();
  expect(screen.getByText(tp("leads.titles.closed"))).toBeTruthy();
  expect(await screen.findByText(tp("leads.badges.ended"))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("leads.unitPrice")}, ${spokenAmount(135_000)}`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("leads.fees")}, ${spokenAmount(5_000)}`)).toBeTruthy();
  expect(screen.getByTestId("lead-offer-total").props.accessibilityLabel).toBe(
    `${tp("leads.totalOne")}, ${spokenAmount(140_000)}`,
  );
  expect(screen.getByText(tp("leads.historyNote"))).toBeTruthy();
  // The request itself isn't shown again, nor anything the buyer shared.
  expect(screen.queryByTestId("lead-ask")).toBeNull();
});

test("a paused lead says no offer is taken for now", async () => {
  awa();
  const lead = addLead(BRANCH, { state: "paused" });
  await open();
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  // Nothing on the list to answer: it doesn't ask for a price.
  expect(screen.queryByText(tp("leads.line"))).toBeNull();
  expect(await screen.findByText(tp("leads.badges.paused"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-paused")).toBeTruthy();
  expect(screen.getByText(tp("leads.pausedBody"))).toBeTruthy();
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  // What the buyer wrote and their photo are for whoever may answer (T14).
  expect(screen.getByTestId("lead-ask")).toBeTruthy();
  expect(screen.queryByTestId("lead-description")).toBeNull();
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
  const at = new Date(queryClient.getQueryData<{ at: string }>(keys.branch(BRANCH, "leads"))?.at ?? "");
  expect(screen.getByText(tp("stopped.lastRefresh", { when: formatDateTime(at, { now: at }) }))).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
});

test("offline, a lead not read yet says so and reads it once back online", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("lead-stopped")).toBeTruthy();
  expect(sent("GET", `${LEADS}/${lead.id}`)).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
});

/** A first page of one lead, with the cursor to the rest (the fake API's own, an index). */
const firstPage = async (next: () => Response): Promise<Response> => {
  const body = (await next().json()) as { items: unknown[]; server_time: string };
  return json(200, { items: body.items.slice(0, 1), server_time: body.server_time, next_cursor: "1" });
};

test("every page of the list is read; a refresh whose next page doesn't come keeps the copy read before, none of the new one", async () => {
  awa();
  const first = addLead(BRANCH);
  const second = addLead(BRANCH, { title: "Téléviseur 50 pouces" });
  reply(`GET ${LEADS}`, firstPage);
  await open();
  expect(await screen.findByTestId(`leads-item-${first.id}`)).toBeTruthy();
  expect(screen.getByTestId(`leads-item-${second.id}`)).toBeTruthy();
  expect(sent("GET", LEADS).map((call) => call.query)).toEqual(["?limit=100", "?limit=100&cursor=1"]);
  const kept = () => queryClient.getQueryData(keys.branch(BRANCH, "leads"));
  const before = kept();
  expect(savedCache()).toContain(second.id);
  const third = addLead(BRANCH, { title: "Téléviseur 55 pouces" });
  world.leads.set(BRANCH, [third, first]);
  const lost = new TypeError("Network request failed");
  // The read's own retries too, each from its first page.
  reply(`GET ${LEADS}`, firstPage, lost, firstPage, lost, firstPage, lost);
  await act(() => {
    void queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "leads"), exact: true });
  });
  await waitRetries();
  expect(await screen.findByTestId("leads-stale")).toBeTruthy();
  expect(screen.getByTestId(`leads-item-${first.id}`)).toBeTruthy();
  expect(screen.queryByText("Téléviseur 55 pouces")).toBeNull();
  expect(kept()).toEqual(before);
  expect(savedCache()).toContain(second.id);
  expect(savedCache()).not.toContain(third.id);
});

// After a cursor whose lead left the list, the server starts again from the top (the api lane's
// PR #151): a page may repeat leads but never skips one. Each is shown and kept once, where it
// first came.
test("a lead a later page repeats is shown and kept once, in the place it first came", async () => {
  awa();
  const first = addLead(BRANCH);
  const second = addLead(BRANCH, { title: "Téléviseur 50 pouces" });
  const third = addLead(BRANCH, { title: "Téléviseur 55 pouces" });
  // A first page of two, with a cursor to the fake's second item: the next page repeats it.
  reply(`GET ${LEADS}`, async (next) => {
    const body = (await next().json()) as { items: unknown[]; server_time: string };
    return json(200, { items: body.items.slice(0, 2), server_time: body.server_time, next_cursor: "1" });
  });
  await open();
  expect(await screen.findByTestId(`leads-item-${third.id}`)).toBeTruthy();
  expect(sent("GET", LEADS)).toHaveLength(2);
  expect(screen.getAllByTestId(`leads-item-${second.id}`)).toHaveLength(1);
  const kept = queryClient.getQueryData<{ data: { items: { id: string }[] } }>(keys.branch(BRANCH, "leads"));
  expect(kept?.data.items.map((one) => one.id)).toEqual([first.id, second.id, third.id]);
});

test("a lead or an offer naming another branch is refused: nothing of it is shown (T20)", async () => {
  awa([gounghin, pissy]);
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  const elsewhere = async (next: () => Response): Promise<Response> => {
    const body = (await next().json()) as Record<string, unknown>;
    return json(200, { ...body, branch: world.pro.branches[1]?.branch, description: "Ailleurs" });
  };
  // The reads' own retries too.
  reply(`GET ${LEADS}/${lead.id}`, elsewhere, elsewhere, elsewhere);
  await open(`/pro/demandes/demande?id=${lead.id}`);
  await waitRetries();
  expect(await screen.findByTestId("lead-stopped")).toBeTruthy();
  expect(screen.queryByText("Ailleurs")).toBeNull();
  expect(JSON.stringify(queryClient.getQueryData(keys.branch(BRANCH, "lead", lead.id)) ?? null)).not.toContain(
    "Ailleurs",
  );

  reply(`GET /v1/branches/${BRANCH}/offers/${offer.id}`, elsewhere, elsewhere, elsewhere);
  await fireEvent.press(screen.getByTestId("lead-retry"));
  await waitRetries();
  expect(await screen.findByTestId("lead-offer-stopped")).toBeTruthy();
  expect(screen.queryByTestId("lead-offer")).toBeNull();
});

test("an offer newer than the version the lead names is shown, and read a bounded number of times", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  // A colleague revised it since: the lead still names version 1.
  world.offers.set(offer.id, { ...offer, version: 2, unit_price_xof: 130_000, total_xof: 130_000 });
  await open(`/pro/demandes/demande?id=${lead.id}`);
  expect((await screen.findByTestId("lead-offer-total")).props.accessibilityLabel).toBe(
    `${tp("leads.yourTotalOne")}, ${spokenAmount(130_000)}`,
  );
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(sent("GET", `/v1/branches/${BRANCH}/offers/${offer.id}`)).toHaveLength(1);
  expect(sent("GET", `${LEADS}/${lead.id}`).length).toBeLessThanOrEqual(2);
});

test("a FORBIDDEN list reads the caller's access again (T20)", async () => {
  awa();
  addLead(BRANCH);
  reply(`GET ${LEADS}`, refusal(403, "FORBIDDEN"));
  await open();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  // Read once to open Espace Pro, then again for the refusal.
  expect(sent("GET", LEADS)).toHaveLength(1);
  expect(sent("GET", "/v1/me/pro")).toHaveLength(2);
});

test("a role that no longer answers requests keeps no lead on the phone, even still at the branch (T20)", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open();
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  expect(savedCache()).toContain(lead.id);
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles: ["cashier"], capabilities: ["confirm_pickups"] };
  await act(() => queryClient.invalidateQueries({ queryKey: keys.pro(), exact: true }));
  expect(await screen.findByTestId("denied-requests")).toBeTruthy();
  expect(savedCache()).not.toContain(lead.id);
});

test("a lead opened at one branch reads nothing for another once it's chosen (T20)", async () => {
  awa([gounghin, pissy]);
  const lead = addLead(BRANCH);
  await open();
  await fireEvent.press(await screen.findByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  await act(() => {
    navigation.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(world.calls.filter((call) => call.path.startsWith("/v1/branches/brn_mer_1_2/leads/"))).toEqual([]);
  expect(world.calls.filter((call) => call.path.startsWith("/v1/branches/brn_mer_1_2/offers/"))).toEqual([]);
});

// The request's short reference (FQ48; the api lane's PR #148) is for support: a shop answers a buyer by
// their product, so its pages leave it out (ADR-067).
test("no page of a lead says its request's reference; the list keeps it on the phone for support", async () => {
  awa();
  const lead = addLead(BRANCH, { reference: "M4QA-7WZE" });
  const ended = addLead(BRANCH, { id: "int_ended", state: "ended", reference: "B9DK-3TSN" });
  addOffer(ended, { state: "ended" });
  await open();
  expect(await screen.findByTestId(`leads-item-${lead.id}`)).toBeTruthy();
  // The list is kept on the phone as the server sent it: the reference as drawn, without the joiners.
  expect(savedCache()).toContain("M4QA-7WZE");

  await fireEvent.press(screen.getByTestId(`leads-item-${lead.id}`));
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  expect(screen.queryByText(/M4QA/u)).toBeNull();
  await act(() => {
    navigation.back();
  });
  await fireEvent.press(screen.getByTestId(`leads-item-${ended.id}`));
  expect(await screen.findByTestId("lead-closed")).toBeTruthy();
  expect(screen.queryByText(/B9DK/u)).toBeNull();
});

test("a lead served without its reference is refused like any answer the app can't read", async () => {
  awa();
  const lead = addLead(BRANCH);
  // Required since the api lane's PR #153: the read and its own retries answer without one.
  const without = async (next: () => Response) => {
    const body = (await next().json()) as { items: Record<string, unknown>[] };
    for (const item of body.items) delete item.reference;
    return json(200, body);
  };
  reply(`GET ${LEADS}`, without, without, without);
  await open();
  await waitRetries();
  expect(await screen.findByTestId("leads-stopped")).toBeTruthy();
  expect(screen.queryByTestId(`leads-item-${lead.id}`)).toBeNull();
});
