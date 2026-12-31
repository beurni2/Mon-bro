// M06 · the branch's private offer as a person uses it (docs/plans/stage-2-app-offers.md, part 6a),
// over Expo Router's testing library and the fake API in tests/fake-api.ts, which plants in every
// offer and lead what the server never sends a shop (a budget, a buyer's name and phone):
// - an offer goes from the lead's matched registration, its stock confirmed, for the requested
//   quantity, its validity from the server's time and never past the request's expiry; the preview
//   shows what the buyer will see; every answer reads the same whatever the buyer's budget (T8);
// - one key for every retry of one send, If-Match with the version read on a revision or a
//   withdrawal (T54); the draft kept on the phone as it's typed, never the stock's confirmation,
//   and deleted once sent (T52);
// - a used item needs a photo of the actual item, sent to the signed URL as an `offer_photo` (T14,
//   T71); a revision keeps the offer's photos by id;
// - refusals said where they apply, the draft kept; the offer's states (F25, F26 and those built from
//   components); Offres lists the branch's offers, in memory only.
import { dehydrate } from "@tanstack/react-query";
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import { AccessibilityInfo, TextInput } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { draftKindsFor, forgetDrafts } from "../src/pro/drafts.ts";
import { keepOffer } from "../src/pro/offerDrafts.ts";
import { tooManyPro } from "../src/pro/ProductsFlow.tsx";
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
  LEAD_SENTINELS,
  LEAD_TIME,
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
  type Variant,
} from "./fake-api.ts";
import { filesLeft, nextPhoto } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each new command its own key, as on a phone (tests/setup.ts gives every one the same).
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
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const DRAFTS = "mb.pro.offers.v1";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, in Gounghin, and has registered the TCL (new unless said). */
function awa(condition: "new" | "used" = "new") {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition, availability: "available" });
}

async function open(url: string) {
  signIn();
  return renderRouter(app, { initialUrl: url });
}

const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
const shown = () => JSON.stringify(screen.toJSON());
const planted = [String(LEAD_SENTINELS.budget), LEAD_SENTINELS.name, LEAD_SENTINELS.phone];
const expectNonePlanted = (text: string) => {
  for (const one of planted) expect(text).not.toContain(one);
};

/** The answer page of a new lead: M06's form under what the buyer wants. */
async function compose(lead: { id: string }) {
  await open(`/pro/accueil/demande?id=${lead.id}`);
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
}

/** Maison Awa in Gounghin and Pissy, the TCL registered in Gounghin. */
function awaTwo() {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
}

/** The phone's note of the offers' drafts, or null. */
const draftsNote = () => {
  const raw = SecureStore.__items.get(DRAFTS);
  return raw === undefined
    ? null
    : (JSON.parse(raw) as { tag: string; drafts: Record<string, Record<string, unknown>> });
};

const rest = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });

/** M03 opened from the header, Pissy picked and opened. */
async function toPissy() {
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
}

/** The offer's page, apart from Offres's list it was opened over. */
const onPage = () => within(screen.getByTestId("offer-page"));

type Node = { props: Record<string, unknown>; children: (Node | string)[] };
/** Every word, label and id on the offer's page, in order. */
function pageShown(): string {
  const said: string[] = [];
  const walk = (node: Node | string) => {
    if (typeof node === "string") {
      said.push(node);
      return;
    }
    for (const key of ["testID", "accessibilityLabel"]) {
      const value = node.props[key];
      if (typeof value === "string") said.push(value);
    }
    node.children.forEach(walk);
  };
  walk(screen.getByTestId("offer-page"));
  return said.join("|");
}

const waitRetries = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });

/** The form filled: the stock confirmed, 135 000 F CFA, 12 months. */
async function fill(price = "135000") {
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), price);
  await fireEvent.press(screen.getByTestId("offer-warranty"));
  await fireEvent.press(screen.getByTestId("offer-warranty-12"));
}

/** Whether an iPhone's swipe leaves the screen shown (React Navigation's `gestureEnabled`). */
function swipes(): boolean {
  let enabled = true;
  const walk = (node: Node | string) => {
    if (typeof node === "string") return;
    if (typeof node.props.gestureEnabled === "boolean") enabled = node.props.gestureEnabled;
    node.children.forEach(walk);
  };
  walk(screen.root as unknown as Node);
  return enabled;
}

/** 24 hours after the leads' server time, rounded up to the hour. */
const DAY_AFTER = "2026-12-10T08:00:00.000Z";

test("an offer goes from the lead's own page: what the buyer wants, the matched product with its free units, the price; then what the buyer will read", async () => {
  awa();
  stockAt(BRANCH, { id: "var_tcl_43", label: "TCL 43″ Smart TV Wi-Fi" } as Variant, {
    on_hand: 50,
    reserved: 5,
    pooled: 30,
    free: 15,
  });
  const lead = addLead(BRANCH, { reference: "P3VN-8JRC" });
  await compose(lead);
  expect(screen.getByText(tp("leads.titles.open"))).toBeTruthy();
  expect(screen.getByTestId("lead-terms")).toHaveTextContent("1 article · Neuf");
  // The units free, never those held for a reservation or a campaign (T22).
  await waitFor(() => {
    expect(screen.getByTestId("offer-product-says")).toHaveTextContent("Neuf · 15 disponibles");
  });
  expect(screen.queryByTestId("offer-stock-note")).toBeNull();

  // Nothing is previewed before the stock is confirmed, a price typed and a warranty chosen.
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(screen.getByTestId("offer-confirm-error")).toBeTruthy();
  expect(screen.getByTestId("offer-warranty-error")).toBeTruthy();
  expect(screen.queryByTestId("offer-preview-screen")).toBeNull();

  await fill();
  // One article and no fees: the total would only say the price again.
  expect(screen.queryByTestId("offer-total")).toBeNull();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();
  expect(screen.getByText(tp("offers.preview.line"))).toBeTruthy();
  for (const id of ["offer-card-unit-price", "offer-card-fees", "offer-preview-photos"])
    expect(screen.queryByTestId(id)).toBeNull();
  expect(screen.getByTestId("offer-card-total").props.accessibilityLabel).toBe(
    "Total pour 1 article, 135000 francs CFA",
  );
  expect(screen.getByTestId("offer-card-warranty").props.accessibilityLabel).toBe("Garantie, 12 mois");
  // As the buyer reads it: what the shop has just confirmed.
  expect(screen.getByTestId("offer-card-condition").props.accessibilityLabel).toBe("État, Neuf · en stock");
  expect(screen.getByTestId("offer-card-validity").props.accessibilityLabel).toBe(
    `Validité, ${formatDateTime(DAY_AFTER, { now: LEAD_TIME })}`,
  );

  await fireEvent.press(screen.getByTestId("offer-send"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  // The page takes the composer's place, inside Accueil.
  expect(screen).toHavePathname("/pro/accueil/mon-offre");
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  expect(onPage().getByText(tp("offers.page.sentNow"))).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.titles.sent"))).toBeTruthy();
  const sends = sent("POST", `/v1/intents/${lead.id}/offers`);
  expect(sends).toHaveLength(1);
  expect(sends[0]?.key).toBeTruthy();
  expect(sends[0]?.body).toEqual({
    branch_id: BRANCH,
    registration_id: lead.matches[0]?.registration_id,
    intent_revision: 1,
    quantity: 1,
    unit_price_xof: 135_000,
    fees: [],
    valid_until: DAY_AFTER,
    warranty_months: 12,
  });
  // The offer's price is the shop's private answer: in memory only, never on the phone.
  expectNonePlanted(shown());
  const saved = savedCache();
  expect(saved).not.toContain("off_1");
  expect(saved).not.toContain("135000");
  expect(SecureStore.__items.get(DRAFTS)).toBeUndefined();
});

test("several articles and fees: the price for one, the total under it, and both on the check page and in the offer", async () => {
  awa();
  const lead = addLead(BRANCH, { quantity: 2 });
  await compose(lead);
  expect(screen.getByTestId("lead-terms")).toHaveTextContent("2 articles · Neuf");
  expect(screen.getByText(tp("offers.compose.unitPriceEach"))).toBeTruthy();
  expect(screen.getByText(tp("offers.compose.confirmMany", { count: 2 }))).toBeTruthy();
  await fill();
  expect(screen.getByTestId("offer-total").props.accessibilityLabel).toBe(
    `Total pour 2 articles, ${spokenAmount(270_000)}`,
  );
  // The photos and the fees wait behind one line.
  expect(screen.queryByTestId("offer-fees")).toBeNull();
  expect(screen.getByTestId("offer-options-open").props.accessibilityState).toMatchObject({ expanded: false });
  await fireEvent.press(screen.getByTestId("offer-options-open"));
  await fireEvent.changeText(screen.getByTestId("offer-fees"), "2500");
  expect(screen.getByTestId("offer-total").props.accessibilityLabel).toBe(
    `Total pour 2 articles, ${spokenAmount(272_500)}`,
  );
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect((await screen.findByTestId("offer-card-unit-price")).props.accessibilityLabel).toBe(
    `Prix unitaire, ${spokenAmount(135_000)}`,
  );
  expect(screen.getByTestId("offer-card-fees").props.accessibilityLabel).toBe(
    `Frais obligatoires, ${spokenAmount(2500)}`,
  );
  expect(screen.getByTestId("offer-card-total").props.accessibilityLabel).toBe(
    "Total pour 2 articles, 272500 francs CFA",
  );
  await fireEvent.press(screen.getByTestId("offer-send"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(sent("POST", `/v1/intents/${lead.id}/offers`)[0]?.body).toMatchObject({
    quantity: 2,
    unit_price_xof: 135_000,
    fees: [{ label: "Frais obligatoires", amount_xof: 2500 }],
  });
});

test("a product not marked available in Mes produits says so under it: no offer leaves without it (T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "unknown" });
  const lead = addLead(BRANCH);
  await compose(lead);
  await waitFor(() => {
    expect(screen.getByTestId("offer-stock-note")).toHaveTextContent(tp("offers.compose.notAvailable"));
  });
});

test("a product with no stock counted here says so under it", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await waitFor(() => {
    expect(screen.getByTestId("offer-stock-note")).toHaveTextContent(tp("offers.compose.stockNone"));
  });
  expect(screen.getByTestId("offer-product-says")).toHaveTextContent("Neuf");
});

test("several of the branch's products match: a choice, asked for when the offer has none, and the stock of the one chosen", async () => {
  awa();
  stockAt(BRANCH, { id: "var_tcl_43", label: "TCL 43″ Smart TV Wi-Fi" } as Variant, { on_hand: 1, free: 1 });
  const lead = addLead(BRANCH);
  const [first] = lead.matches;
  if (!first) throw new Error("a match");
  lead.matches.push({ ...first, registration_id: "bpr_second", alternative: true });
  await compose(lead);
  const chosen = screen.getByTestId(`offer-choose-${first.registration_id}`);
  expect(chosen.props.accessibilityState).toMatchObject({ checked: false });
  // One that isn't what was asked for says so, and that the buyer has to agree.
  expect(within(screen.getByTestId("offer-match-bpr_second")).getByText(tp("leads.alternativeNote"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(screen.getByTestId("offer-error-registration")).toHaveTextContent(tp("offers.compose.errors.registration"));
  await fireEvent.press(chosen);
  await waitFor(() => {
    expect(screen.getByTestId(`offer-choose-${first.registration_id}`).props.accessibilityLabel).toContain(
      "Neuf · 1 disponible",
    );
  });
  expect(screen.queryByTestId("offer-error-registration")).toBeNull();
});

test("Back from the check page is the form with what was typed; while the offer is on its way, Back leaves for the list and nothing opens there", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("135000");
  await fireEvent.press(screen.getByTestId("offer-preview"));
  const hold = held();
  reply(`POST /v1/intents/${lead.id}/offers`, hold.reply);
  await fireEvent.press(await screen.findByTestId("offer-send"));
  await pressBack();
  expect(screen).toHavePathname("/pro/accueil");
  await hold.release();
  await rest();
  expect(screen).toHavePathname("/pro/accueil");
  expect(world.offers.size).toBe(1);
});

test("an address with no offer to revise is the lead's own page", async () => {
  awa();
  const lead = addLead(BRANCH);
  await open(`/pro/accueil/offre?demande=${lead.id}`);
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil/demande");
});

test("an offer above the buyer's budget reads exactly like one within it, sent and afterwards (T8)", async () => {
  awa();
  const inside = addLead(BRANCH, { id: "int_inside", reference: "P3VN-8JRC" });
  const above = addLead(BRANCH, { id: "int_above", reference: "P3VN-8JRC" });
  const pages: string[] = [];
  for (const lead of [inside, above]) {
    await compose(lead);
    await fill(lead === above ? "999000" : "135000");
    await fireEvent.press(screen.getByTestId("offer-preview"));
    await fireEvent.press(await screen.findByTestId("offer-send"));
    expect(await screen.findByTestId("offer-page")).toBeTruthy();
    pages.push(
      pageShown()
        .replace(/999\s?000/gu, "PRICE")
        .replace(/135\s?000/gu, "PRICE")
        .replace(/int_(inside|above)/gu, "LEAD")
        .replace(/off_\d+/gu, "OFFER"),
    );
    await screen.unmount();
  }
  expect(pages[0]).toBe(pages[1]);
});

test("a send whose answer was lost is sent again with its first key; the preview holds it until then", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-send-stopped")).toBeTruthy();
  expect(screen.getByTestId("offer-edit").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("offer-send-retry"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  const sends = sent("POST", `/v1/intents/${lead.id}/offers`);
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).toBe(sends[0]?.key);
});

test("the draft is kept on the phone as it's typed, without the stock's confirmation, and opens again", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill("120000");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  const note = SecureStore.__items.get(DRAFTS) ?? "";
  expect(note).toContain("120000");
  expect(note).not.toContain("confirmed");
  expect(draftKindsFor(BRANCH)?.at(-1)).toBe("answer");
  await screen.unmount();
  await compose(lead);
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("120000");
  expect(screen.getByTestId("offer-confirm").props.accessibilityState).toMatchObject({ checked: false });
});

test("a used item needs a photo of the actual item, sent to its signed URL as an offer_photo; its copy goes", async () => {
  awa("used");
  const lead = addLead(BRANCH, { condition: "used" });
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(screen.getByTestId("offer-error-photos")).toBeTruthy();
  const uri = nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(screen.getByTestId("offer-add-photo"));
  expect(await screen.findByText(tp("offers.compose.photoPicked", { n: 1 }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  const uploads = sent("POST", "/v1/uploads");
  expect(uploads).toHaveLength(1);
  expect(uploads[0]?.body).toMatchObject({ purpose: "offer_photo" });
  const body = sent("POST", `/v1/intents/${lead.id}/offers`)[0]?.body as { photo_upload_ids?: string[] };
  expect(body.photo_upload_ids).toEqual(["upl_1"]);
  expect(filesLeft()).not.toContain(uri);
});

test("refusals are said where they apply and keep the draft: an older revision, the stock, the warranty", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(409, "OFFER_STALE"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.refusals.stale"))).toBeTruthy();
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("135000");
  // Another request than the one it was ticked for: the availability is ticked afresh.
  expect(screen.getByTestId("offer-confirm").props.accessibilityState).toMatchObject({ checked: false });
  await fireEvent.press(screen.getByTestId("offer-confirm"));

  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(409, "STOCK_CONFLICT", { available: 0 }));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.refusals.stock", { available: 0 }))).toBeTruthy();

  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(409, "STOCK_CONFLICT"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.refusals.stockUnconfirmed"))).toBeTruthy();

  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(422, "INVALID_REQUEST", { param: "warranty_months" }));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-warranty-error")).toBeTruthy();
  expect(world.offers.size).toBe(0);
});

test("F13: a preview the phone refuses says why at each field, moves the reader to the first, and waits until each is put right", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  const isHeld = () =>
    (screen.getByTestId("offer-preview").props.accessibilityState as { disabled?: boolean } | undefined)?.disabled ===
    true;
  const at = () => (focus.mock.calls.at(-1)?.[0] as { props?: { testID?: string } } | undefined)?.props?.testID;
  const typing = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
  typing.mockClear();
  expect(isHeld()).toBe(false);
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(screen.getByText("Confirmez la disponibilité de ce produit.")).toBeTruthy();
  expect(screen.getByText("Saisissez un prix entier en F CFA.")).toBeTruthy();
  expect(screen.getByText("Choisissez une garantie.")).toBeTruthy();
  expect(isHeld()).toBe(true);
  // The first one is the price, which takes the keyboard; nothing else takes the focus.
  expect(typing.mock.contexts.map((input) => (input as { props: { testID?: string } }).props.testID)).toEqual([
    "offer-unit-price",
  ]);
  expect(focus).not.toHaveBeenCalled();

  // Each reason goes as its field is put right, and comes back if it's undone; the focus stays.
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  expect(screen.queryByTestId("offer-confirm-error")).toBeNull();
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  expect(screen.getByTestId("offer-confirm-error")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "135000");
  expect(screen.queryByText("Saisissez un prix entier en F CFA.")).toBeNull();
  expect(isHeld()).toBe(true);
  await fireEvent.press(screen.getByTestId("offer-warranty"));
  await fireEvent.press(screen.getByTestId("offer-warranty-12"));
  expect(screen.queryByTestId("offer-warranty-error")).toBeNull();
  expect(isHeld()).toBe(false);
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();

  // The availability alone refused: its box takes the focus.
  await fireEvent.press(screen.getByTestId("offer-edit"));
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  focus.mockClear();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(screen.getByTestId("offer-confirm-error")).toBeTruthy();
  expect(focus).toHaveBeenCalledTimes(1);
  expect(at()).toBe("offer-confirm");
});

test("a field the server refused takes the focus as the form reopens, says so until it changes, and never holds the preview", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(422, "INVALID_REQUEST", { param: "warranty_months" }));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-warranty-error")).toBeTruthy();
  expect(focus).toHaveBeenCalledTimes(1);
  expect((focus.mock.calls[0]?.[0] as { props?: { testID?: string } } | undefined)?.props?.testID).toBe(
    "offer-warranty",
  );
  expect(screen.getByTestId("offer-preview").props.accessibilityState).not.toMatchObject({ disabled: true });
  // Another field changed leaves it; its own takes it away.
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "130000");
  expect(screen.getByTestId("offer-warranty-error")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-warranty"));
  await fireEvent.press(screen.getByTestId("offer-warranty-6"));
  expect(screen.queryByTestId("offer-warranty-error")).toBeNull();
});

test("a price the server refused takes the keyboard as the form reopens; a total too high moves nothing while the fees are typed", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  // React Native's TextInput mock keeps `focus` on its prototype; each call's `this` is the input.
  const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
  const focused = () => focus.mock.contexts.map((input) => (input as { props: { testID?: string } }).props.testID);
  focus.mockClear();
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(422, "INVALID_REQUEST", { param: "unit_price_xof" }));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.refusals.field"))).toBeTruthy();
  expect(focused()).toEqual(["offer-unit-price"]);

  // Refused for its stock, not confirmed; then a total past the most, said under the price while the
  // fees are typed.
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "999999999");
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(screen.getByTestId("offer-options-open"));
  focus.mockClear();
  await fireEvent.changeText(screen.getByTestId("offer-fees"), "999999999");
  expect(screen.getByText(/^Le total ne peut pas dépasser/u)).toBeTruthy();
  expect(focused()).toEqual([]);
});

test("a photo that can't be sent says why, before the form's own « Ajoutez au moins une photo… »", async () => {
  awa("used");
  const lead = addLead(BRANCH, { condition: "used" });
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  const reason = () => screen.getByTestId("offer-error-photos").props.children as string;
  expect(reason()).toBe(tp("offers.compose.errors.photo"));
  // The title that takes the focus says it too.
  expect(screen.getByLabelText(tp("offers.compose.photos")).props.accessibilityHint).toBe(reason());
  nextPhoto({ name: "tele.gif", mimeType: "image/gif" });
  await fireEvent.press(screen.getByTestId("offer-add-photo"));
  await waitFor(() => {
    expect(reason()).toBe(tp("attach.errors.photoType"));
  });
  nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(screen.getByTestId("offer-add-photo"));
  expect(await screen.findByText(tp("offers.compose.photoPicked", { n: 1 }))).toBeTruthy();
  expect(screen.queryByTestId("offer-error-photos")).toBeNull();
});

test("a request requiring a warranty offers no 'Sans garantie'; the validities stop at its expiry", async () => {
  awa();
  // 30 hours left: 24 hours fits, 2 and 3 days don't; "fin de la demande" does.
  const lead = addLead(BRANCH, { warranty: "required", expires_at: "2026-12-10T14:00:00.000Z" });
  await compose(lead);
  await fireEvent.press(screen.getByTestId("offer-warranty"));
  expect(screen.queryByTestId("offer-warranty-0")).toBeNull();
  expect(screen.getByTestId("offer-warranty-3")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-warranty-3"));
  await fireEvent.press(screen.getByTestId("offer-validity"));
  expect(screen.getByTestId("offer-validity-day")).toBeTruthy();
  expect(screen.getByTestId("offer-validity-end")).toBeTruthy();
  expect(screen.queryByTestId("offer-validity-twoDays")).toBeNull();
  expect(screen.queryByTestId("offer-validity-threeDays")).toBeNull();
});

test("'Réviser mon offre' opens the composer with its terms; the revision sends If-Match and keeps its photos by id", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.titles.sent"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-revise"));
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("135000");
  expect(screen.getByText(tp("offers.compose.photoKept", { n: 1 }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "130000");
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.page.revisedNow"))).toBeTruthy();
  const revisions = sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/revisions`);
  expect(revisions).toHaveLength(1);
  expect(revisions[0]?.ifMatch).toBe('"1"');
  expect(revisions[0]?.body).toMatchObject({
    intent_revision: 1,
    unit_price_xof: 130_000,
    photo_upload_ids: ["upl_offer_photo"],
  });
});

test("from a lead, its offer opens inside Accueil; each revision comes back to it and is said; Back returns to the lead", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  await open(`/pro/accueil/demande?id=${lead.id}`);
  await fireEvent.press(await screen.findByTestId("lead-offer-open"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil/mon-offre");
  for (const price of ["130000", "128000"]) {
    await fireEvent.press(screen.getByTestId("offer-revise"));
    expect(await screen.findByTestId("offer-compose")).toBeTruthy();
    expect(screen).toHavePathname("/pro/accueil/offre");
    await fireEvent.press(screen.getByTestId("offer-confirm"));
    await fireEvent.changeText(screen.getByTestId("offer-unit-price"), price);
    await fireEvent.press(screen.getByTestId("offer-preview"));
    await fireEvent.press(await screen.findByTestId("offer-send"));
    expect(await screen.findByTestId("offer-done")).toBeTruthy();
    expect(onPage().getByText(tp("offers.page.revisedNow"))).toBeTruthy();
    expect(screen).toHavePathname("/pro/accueil/mon-offre");
    // One page for the offer: the composer gave its place back.
    expect(screen.getAllByTestId("offer-page")).toHaveLength(1);
    expect(screen.queryByTestId("offer-compose")).toBeNull();
  }
  expect(sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/revisions`).map((one) => one.ifMatch)).toEqual([
    '"1"',
    '"2"',
  ]);
  await act(() => {
    navigation.back();
  });
  expect(await screen.findByTestId("lead-answered")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil/demande");
});

test("F26: an offer to reconfirm shows the current request and the draft kept; reconfirming sends the same terms on the new revision", async () => {
  awa();
  const lead = addLead(BRANCH, { revision: 2 });
  const offer = addOffer(lead, { state: "to_reconfirm" });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("offer-current")).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.titles.to_reconfirm"))).toBeTruthy();
  expect(screen.getByText(tp("offers.page.kept", { revision: 1 }))).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("offer-reconfirm"));
  expect(await screen.findByText(tp("offers.page.revisedNow"))).toBeTruthy();
  const revisions = sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/revisions`);
  expect(revisions[0]?.body).toMatchObject({
    intent_revision: 2,
    quantity: 1,
    unit_price_xof: 135_000,
    valid_until: offer.valid_until,
    warranty_months: 12,
  });
});

test("an offer to reconfirm for another quantity can only be revised: 'Reconfirmer sans modification' is held", async () => {
  awa();
  const lead = addLead(BRANCH, { revision: 2, quantity: 2 });
  const offer = addOffer(lead, { state: "to_reconfirm", quantity: 1, total_xof: 135_000 });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("offer-current")).toBeTruthy();
  expect(screen.getByText(tp("offers.page.reconfirmBody", { revision: 2, count: 2 }))).toBeTruthy();
  expect(screen.getByTestId("offer-reconfirm").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("offer-reconfirm"));
  expect(sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/revisions`)).toHaveLength(0);
  expect(screen.getByTestId("offer-revise")).toBeTruthy();
});

test("the withdrawal is asked first, then sent with the version read", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  await fireEvent.press(await screen.findByTestId("offer-withdraw"));
  expect(screen.getByText(tp("offers.page.withdrawBody"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-withdraw-cancel"));
  expect(screen.queryByTestId("offer-withdraw-ask")).toBeNull();
  expect(sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/withdrawal`)).toHaveLength(0);
  await fireEvent.press(screen.getByTestId("offer-withdraw"));
  await fireEvent.press(screen.getByTestId("offer-withdraw-confirm"));
  expect(await screen.findByText(tp("offers.page.withdrawnNow"))).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.titles.withdrawn"))).toBeTruthy();
  const withdrawals = sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/withdrawal`);
  expect(withdrawals).toHaveLength(1);
  expect(withdrawals[0]?.ifMatch).toBe('"1"');
  expect(screen.queryByTestId("offer-revise")).toBeNull();
});

test("F15: a withdrawal nobody knows the end of says so in its sheet, held but for « Réessayer »; closed, the page says it and holds its own actions", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  const route = `/v1/branches/${BRANCH}/offers/${offer.id}/withdrawal`;
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  await fireEvent.press(await screen.findByTestId("offer-withdraw"));
  const isHeld = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  reply(`POST ${route}`, new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("offer-withdraw-confirm"));
  const sheet = () => within(screen.getByTestId("offer-withdraw-ask"));
  // Nothing is typed to withdraw an offer, so nothing is said to be kept.
  expect(within(await sheet().findByTestId("offer-command-stopped")).getByText(tp("stopped.offlineBody"))).toBeTruthy();
  expect(isHeld("offer-withdraw-confirm")).toBe(true);
  expect(isHeld("offer-withdraw-cancel")).toBe(false);

  await fireEvent.press(screen.getByTestId("offer-withdraw-cancel"));
  expect(screen.queryByTestId("offer-withdraw-ask")).toBeNull();
  expect(onPage().getByTestId("offer-command-stopped")).toBeTruthy();
  expect(isHeld("offer-revise")).toBe(true);
  expect(isHeld("offer-withdraw")).toBe(true);
  // Too many tries judged nothing: it may still have gone, so the page still says so and holds.
  reply(`POST ${route}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await fireEvent.press(screen.getByTestId("offer-command-retry"));
  expect((await screen.findByTestId("offer-command-refusal")).props.children).toBe(tooManyPro(42));
  expect(screen.getByTestId("offer-command-stopped")).toBeTruthy();
  expect(isHeld("offer-revise")).toBe(true);
  expect(isHeld("offer-withdraw")).toBe(true);

  const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  said.mockClear();
  await fireEvent.press(screen.getByTestId("offer-command-retry"));
  expect(await screen.findByText(tp("offers.page.withdrawnNow"))).toBeTruthy();
  expect(said).toHaveBeenCalledWith(tp("offers.page.withdrawnNow"));
  const tries = sent("POST", route);
  expect(tries).toHaveLength(3);
  expect(new Set(tries.map((one) => one.key)).size).toBe(1);
});

test("F17: an expired offer can be revised, and not withdrawn", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead, { state: "expired" });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("offer-revise")).toBeTruthy();
  expect(screen.queryByTestId("offer-withdraw")).toBeNull();
  expect(screen.queryByTestId("offer-leads")).toBeNull();
});

test("F25: a declined offer says so neutrally, with the way back to Accueil", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead, { state: "declined" });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.titles.declined"))).toBeTruthy();
  expect(screen.getByText(tp("offers.page.declinedLine"))).toBeTruthy();
  expect(screen.queryByTestId("offer-withdraw")).toBeNull();
  expect(screen.queryByTestId("offer-revise")).toBeNull();
  // F25's way back is a link under the offer, not a dock button.
  expect(screen.getByTestId("offer-leads").props.accessibilityRole).toBe("link");
  await fireEvent.press(screen.getByTestId("offer-leads"));
  expect(screen).toHavePathname("/pro/accueil");
});

test("F24: a revision the buyer reserved says which version is in force, and leads to the branch's reservations", async () => {
  awa();
  const lead = addLead(BRANCH);
  const first = addOffer(lead);
  const offer = addOffer(lead, {
    state: "reserved",
    version: 2,
    accepted_at: "2026-12-08T09:20:00Z",
    previous: { ...first, quantity: 1, unit_price_xof: 140_000, total_xof: 140_000 },
  });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(onPage().getByRole("header", { name: tp("offers.page.titles.accepted") })).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.acceptedLine", { version: 2 }))).toBeTruthy();
  expect(onPage().getByText(tp("offers.page.acceptedBody"))).toBeTruthy();
  expect(onPage().getByText("Acceptée le 8 décembre à 09:20")).toBeTruthy();
  expect(screen.getByTestId("offer-replaced")).toHaveTextContent(
    tp("offers.page.replacedOne", { version: 1, amount: formatAmount(140_000) }),
  );
  expect(screen.getByTestId("offer-replaced")).toHaveAccessibleName(/francs CFA/u);
  expect(within(screen.getByTestId("offer-history")).getByTestId("offer-line")).toBeTruthy();
  // Nothing left to revise or withdraw; nothing says what the buyer could pay (T8).
  expect(screen.queryByTestId("offer-revise")).toBeNull();
  expect(screen.queryByTestId("offer-withdraw")).toBeNull();
  expectNonePlanted(pageShown());
  // The sending's date is heard in full; the request's reference is for support (ADR-067).
  expect(screen.queryByText(new RegExp(lead.reference.slice(0, 4), "u"))).toBeNull();
  expect(screen.getByTestId("offer-line").props.accessibilityLabel).toContain(
    formatFullDateTime(String(offer.sent_at)),
  );
  await fireEvent.press(screen.getByTestId("offer-reservations"));
  expect(screen).toHavePathname("/pro/ventes");
  const reads = () => sent("GET", `/v1/branches/${BRANCH}/reservations`).length;
  await waitFor(() => {
    expect(reads()).toBe(1);
  });
  // The reservation ended meanwhile: back on Offres, the page says what the offer is now.
  world.offers.set(offer.id, { ...offer, state: "expired" });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await act(() => {
    navigation.navigate(`/pro/accueil/mon-offre?id=${offer.id}`);
  });
  expect(await onPage().findByRole("header", { name: tp("offers.page.titles.expired") })).toBeTruthy();
  expect(screen.queryByTestId("offer-history")).toBeNull();
});

test("the way from a reserved offer to the reservations reads them again each time, on Ventes", async () => {
  awa();
  const offer = addOffer(addLead(BRANCH), { state: "reserved" });
  const reads = () => sent("GET", `/v1/branches/${BRANCH}/reservations`).length;
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  await fireEvent.press(await screen.findByTestId("offer-reservations"));
  await waitFor(() => {
    expect(reads()).toBe(1);
  });
  // Again within the copy's half minute: read again, since the list may be from before this reservation.
  await act(() => {
    navigation.navigate(`/pro/accueil/mon-offre?id=${offer.id}`);
  });
  await fireEvent.press(screen.getByTestId("offer-reservations"));
  await waitFor(() => {
    expect(reads()).toBe(2);
  });
  expect(screen).toHavePathname("/pro/ventes");
});

test("a reserved offer offers no way to the reservations to a role that can't hand them over (T20)", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead, { state: "reserved" });
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles: ["sales_clerk"], capabilities: ["answer_requests", "confirm_prices"] };
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await onPage().findByText(tp("offers.page.reservedLine"))).toBeTruthy();
  expect(screen.queryByTestId("offer-reservations")).toBeNull();
});

test("« Mes réponses » lists the branch's offers, newest first, in memory only; each card opens its own", async () => {
  awa();
  const first = addOffer(addLead(BRANCH, { id: "int_a" }), { sent_at: "2026-12-08T09:00:00.000Z" });
  const second = addOffer(addLead(BRANCH, { id: "int_b" }), { sent_at: "2026-12-08T10:00:00.000Z" });
  await open("/pro/accueil/reponses");
  expect(await screen.findByTestId(`offers-item-${second.id}`)).toBeTruthy();
  expect(screen.getByTestId(`offers-item-${first.id}`)).toBeTruthy();
  const order = screen.getAllByTestId(/^offers-item-/).map((one) => String(one.props.testID));
  expect(order).toEqual([`offers-item-${second.id}`, `offers-item-${first.id}`]);
  expectNonePlanted(shown());
  expect(savedCache()).not.toContain(first.id);
  await fireEvent.press(screen.getByTestId(`offers-open-${first.id}`));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
});

test("« Mes réponses » with no offer says so, and leads back to Accueil", async () => {
  awa();
  await open("/pro/accueil/reponses");
  expect(await screen.findByText(tp("offers.answers.noneTitle"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("answers-back"));
  expect(await screen.findByTestId("pro-home")).toBeTruthy();
});

test("an answer naming another branch's offer is no answer (T20)", async () => {
  awa();
  const offer = addOffer(addLead(BRANCH));
  const elsewhere = () =>
    Promise.resolve(
      json(200, { items: [{ ...offer, branch: { ...offer.branch, id: "brn_other" } }], server_time: LEAD_TIME }),
    );
  // The read's own retries too.
  reply(`GET /v1/branches/${BRANCH}/offers`, elsewhere, elsewhere, elsewhere);
  await open("/pro/accueil/reponses");
  await waitRetries();
  // A list holds nothing typed, so nothing is said to be kept.
  expect(within(await screen.findByTestId("answers-stopped")).getByText(tp("stopped.unavailableBody"))).toBeTruthy();
  expect(screen.queryByTestId(`offers-item-${offer.id}`)).toBeNull();
});

test("nothing is kept before something is typed; the draft holds no photo; a photo sent once isn't sent again on a retry", async () => {
  awa("used");
  const lead = addLead(BRANCH, { condition: "used" });
  await compose(lead);
  await rest();
  expect(draftsNote()).toBeNull();
  expect(draftKindsFor(BRANCH)).toBeNull();
  await fill();
  nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(screen.getByTestId("offer-add-photo"));
  expect(await screen.findByText(tp("offers.compose.photoPicked", { n: 1 }))).toBeTruthy();
  await rest();
  const kept = draftsNote()?.drafts[`${BRANCH} ${lead.id}`] ?? {};
  expect(Object.keys(kept).sort()).toEqual(["base", "fees", "registration", "unitPrice", "validity", "warranty"]);
  expect(kept.base).toBeNull();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-send-stopped")).toBeTruthy();
  expect(screen.getByText(tp("offers.refusals.lost"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-send-retry"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
  const sends = sent("POST", `/v1/intents/${lead.id}/offers`);
  expect(sends.map((one) => (one.body as { photo_upload_ids?: string[] }).photo_upload_ids)).toEqual([
    ["upl_1"],
    ["upl_1"],
  ]);
  // Sent, the draft is deleted (it was there until then).
  expect(draftsNote()).toBeNull();
  expect(draftKindsFor(BRANCH)).toBeNull();
});

test("a send refused before anything was done (too many tries) is sent again with its key; a changed term takes a new one", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(
    `POST /v1/intents/${lead.id}/offers`,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-send-refusal")).toBeTruthy();
  expect(screen.queryByTestId("offer-send-stopped")).toBeNull();
  // Not held: the person may send again, or change a term.
  expect(screen.getByTestId("offer-edit").props.accessibilityState).toMatchObject({ disabled: false });
  reply(
    `POST /v1/intents/${lead.id}/offers`,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(screen.getByTestId("offer-send"));
  await fireEvent.press(await screen.findByTestId("offer-edit"));
  await fireEvent.changeText(await screen.findByTestId("offer-unit-price"), "134000");
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  const keys = sent("POST", `/v1/intents/${lead.id}/offers`).map((one) => one.key);
  expect(keys).toHaveLength(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

test("a new offer refused on its merits says why and keeps the form: closed, a photo still checked, a role that no longer answers", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  const refusedWith = async (answer: Response, words: string) => {
    await fireEvent.press(screen.getByTestId("offer-preview"));
    reply(`POST /v1/intents/${lead.id}/offers`, answer);
    await fireEvent.press(await screen.findByTestId("offer-send"));
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByTestId("offer-unit-price").props.value).toBe("135000");
  };
  await refusedWith(refusal(404, "NOT_FOUND"), tp("offers.refusals.closed"));
  await refusedWith(refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }), tp("offers.refusals.photo"));
  await refusedWith(refusal(403, "FORBIDDEN"), tp("offers.refusals.forbidden"));
  expect(world.offers.size).toBe(0);
});

test("a lead a colleague answered meanwhile says so on its page, with the way to their offer; the form is gone", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  const theirs = addOffer(lead);
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("lead-answered")).toBeTruthy();
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  await fireEvent.press(screen.getByTestId("lead-offer-open"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil/mon-offre");
  expect(sent("GET", `/v1/branches/${BRANCH}/offers/${theirs.id}`).length).toBeGreaterThan(0);
});

/** The lead read again, as on the way back to the app. */
const readAgain = async (lead: { id: string }) => {
  await act(() => queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "lead", lead.id), exact: true }));
  await rest();
};

test("a request the buyer revises under the form, or its check page, is confirmed afresh: the box unticked, the price kept, the change said (T22)", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();
  Object.assign(lead, { revision: 2, quantity: 3 });
  await readAgain(lead);
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-refusal")).toHaveTextContent(tp("offers.refusals.stale"));
  expect(screen.getByText(tp("offers.compose.confirmMany", { count: 3 }))).toBeTruthy();
  expect(screen.getByTestId("offer-confirm").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("135000");
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(screen.getByTestId("offer-confirm-error")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  expect(sent("POST", `/v1/intents/${lead.id}/offers`)[0]?.body).toMatchObject({ intent_revision: 2, quantity: 3 });
});

test("a product that no longer matches gives way to the one that does, said once a price is typed (T65)", async () => {
  awa();
  const lead = addLead(BRANCH);
  const [first] = lead.matches;
  if (!first) throw new Error("a match");
  await compose(lead);
  // Nothing typed yet: the product changes, and nothing else needs saying.
  lead.matches = [{ ...first, registration_id: "bpr_second" }];
  await readAgain(lead);
  expect(screen.getByTestId("offer-match-bpr_second")).toBeTruthy();
  expect(screen.queryByTestId("offer-refusal")).toBeNull();
  await fill();
  lead.matches = [first];
  await readAgain(lead);
  expect(screen.getByTestId("offer-refusal")).toHaveTextContent(tp("offers.compose.productChanged"));
  expect(screen.getByTestId("offer-confirm").props.accessibilityState).toMatchObject({ checked: false });
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.press(screen.getByTestId("offer-preview"));
  // The one that matches is chosen: nothing asks for a product the page doesn't offer to choose.
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();
});

test("an offer refused because the request paused says so on the page that takes the form's place, the draft kept; an iPhone's swipe leaves it", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await rest();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();
  expect(swipes()).toBe(false);
  lead.state = "paused";
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(screen.getByTestId("offer-send"));
  expect(await screen.findByTestId("lead-paused")).toBeTruthy();
  expect(screen.getByTestId("lead-refusal")).toHaveTextContent(tp("offers.refusals.closed"));
  expect(swipes()).toBe(true);
  expect(Object.values(draftsNote()?.drafts ?? {})).toHaveLength(1);
});

test("a send nobody knows the end of keeps its page while the request pauses: « Réessayer » goes with its first key (T54)", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  reply(`POST /v1/intents/${lead.id}/offers`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByTestId("offer-send-stopped")).toBeTruthy();
  lead.state = "paused";
  await readAgain(lead);
  expect(screen.getByTestId("offer-preview-screen")).toBeTruthy();
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(screen.getByTestId("offer-send-retry"));
  expect(await screen.findByTestId("lead-paused")).toBeTruthy();
  expect(screen.getByTestId("lead-refusal")).toHaveTextContent(tp("offers.refusals.closed"));
  const sends = sent("POST", `/v1/intents/${lead.id}/offers`);
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).toBe(sends[0]?.key);
});

test("fewer units free than the request asks for says so under the product; the shop still decides (T22)", async () => {
  awa();
  stockAt(BRANCH, { id: "var_tcl_43", label: "TCL 43″ Smart TV Wi-Fi" } as Variant, {
    on_hand: 3,
    reserved: 2,
    free: 1,
  });
  const lead = addLead(BRANCH, { quantity: 2 });
  await compose(lead);
  await waitFor(() => {
    expect(screen.getByTestId("offer-product-says")).toHaveTextContent("Neuf · 1 disponible");
  });
  expect(screen.getByTestId("offer-stock-note")).toHaveTextContent(tp("offers.compose.stockShort"));
  await fill();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  expect(await screen.findByTestId("offer-preview-screen")).toBeTruthy();
});

test("the optional part opens with the reader on its title, where its button was (T51)", async () => {
  awa();
  const lead = addLead(BRANCH);
  await compose(lead);
  expect(screen.getByText(tp("offers.compose.optionsHint"))).toBeTruthy();
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  await fireEvent.press(screen.getByTestId("offer-options-open"));
  expect(screen.queryByTestId("offer-options-open")).toBeNull();
  expect(focus.mock.calls.filter(([, event]) => event === "focus")).toHaveLength(1);
});

test("a lead already answered shows its offer, never a form", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  await open(`/pro/accueil/offre?demande=${lead.id}`);
  expect(await screen.findByTestId("lead-answered")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil/demande");
  expect(await screen.findByTestId("lead-offer")).toBeTruthy();
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  expect(sent("GET", `/v1/branches/${BRANCH}/offers/${offer.id}`).length).toBeGreaterThan(0);
});

test("a revision whose offer moved on meanwhile starts again from the new version and says so; its older draft goes", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  await open(`/pro/accueil/offre?demande=${lead.id}&offre=${offer.id}`);
  expect(await screen.findByTestId("offer-compose")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "130000");
  await rest();
  expect(draftsNote()?.drafts[`${BRANCH} ${lead.id}`]?.base).toEqual({ offer: offer.id, version: 1 });
  // A colleague revises it first.
  offer.version = 2;
  offer.unit_price_xof = 128_000;
  offer.total_xof = 128_000;
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.compose.changed"))).toBeTruthy();
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("128000");
  await rest();
  expect(draftsNote()).toBeNull();
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "127000");
  await fireEvent.press(screen.getByTestId("offer-preview"));
  await fireEvent.press(await screen.findByTestId("offer-send"));
  expect(await screen.findByText(tp("offers.page.revisedNow"))).toBeTruthy();
  expect(sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/revisions`).map((one) => one.ifMatch)).toEqual([
    '"1"',
    '"2"',
  ]);
});

test("a reconfirmation or a withdrawal whose answer was lost goes again with its first key; the draft goes once done", async () => {
  awa();
  const lead = addLead(BRANCH, { revision: 2 });
  const offer = addOffer(lead, { state: "to_reconfirm" });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  reply(`POST /v1/branches/${BRANCH}/offers/${offer.id}/revisions`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("offer-reconfirm"));
  expect(await screen.findByTestId("offer-command-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-command-retry"));
  expect(await screen.findByText(tp("offers.page.revisedNow"))).toBeTruthy();
  const revisions = sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/revisions`);
  expect(revisions).toHaveLength(2);
  expect(revisions[1]?.key).toBe(revisions[0]?.key);

  reply(`POST /v1/branches/${BRANCH}/offers/${offer.id}/withdrawal`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("offer-withdraw"));
  await fireEvent.press(screen.getByTestId("offer-withdraw-confirm"));
  expect(await screen.findByTestId("offer-command-stopped")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("offer-command-retry"));
  expect(await screen.findByText(tp("offers.page.withdrawnNow"))).toBeTruthy();
  const withdrawals = sent("POST", `/v1/branches/${BRANCH}/offers/${offer.id}/withdrawal`);
  expect(withdrawals).toHaveLength(2);
  expect(withdrawals[1]?.key).toBe(withdrawals[0]?.key);
  expect(withdrawals[0]?.ifMatch).toBe('"2"');
});

test("the page's refusals are its own: an offer that can't be withdrawn any more, a request that changed again", async () => {
  awa();
  const lead = addLead(BRANCH, { revision: 2 });
  const offer = addOffer(lead, { state: "to_reconfirm" });
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  reply(`POST /v1/branches/${BRANCH}/offers/${offer.id}/revisions`, refusal(409, "OFFER_STALE"));
  await fireEvent.press(await screen.findByTestId("offer-reconfirm"));
  expect(await screen.findByText(tp("offers.refusals.reconfirmStale"))).toBeTruthy();
  reply(`POST /v1/branches/${BRANCH}/offers/${offer.id}/withdrawal`, refusal(409, "STATE_CONFLICT"));
  await fireEvent.press(screen.getByTestId("offer-withdraw"));
  await fireEvent.press(screen.getByTestId("offer-withdraw-confirm"));
  expect(await screen.findByText(tp("offers.refusals.withdrawEnded"))).toBeTruthy();
});

test("another branch chosen closes the composer; its answer arriving afterwards opens nothing there (T20)", async () => {
  awaTwo();
  const lead = addLead(BRANCH);
  await compose(lead);
  await fill();
  await rest();
  await fireEvent.press(screen.getByTestId("offer-preview"));
  const hold = held();
  reply(`POST /v1/intents/${lead.id}/offers`, hold.reply);
  await fireEvent.press(await screen.findByTestId("offer-send"));
  await toPissy();
  await fireEvent.press(await screen.findByTestId("switch-keep-draft"));
  expect(await screen.findByTestId("shop-menu")).toBeTruthy();
  await hold.release();
  await rest();
  expect(screen).toHavePathname("/pro/boutique");
  expect(screen.queryByTestId("offer-page")).toBeNull();
  expect(world.calls.filter((call) => call.path.startsWith("/v1/branches/brn_mer_1_2/offers"))).toEqual([]);
});

test("M03 counts the branch's offers' drafts and 'Supprimer et changer' deletes them; sign-out deletes them too", async () => {
  awaTwo();
  const one = addLead(BRANCH, { id: "int_one" });
  const two = addLead(BRANCH, { id: "int_two" });
  for (const lead of [one, two]) {
    await compose(lead);
    await fill();
    await rest();
    await screen.unmount();
  }
  expect(Object.keys(draftsNote()?.drafts ?? {}).sort()).toEqual([`${BRANCH} int_one`, `${BRANCH} int_two`]);
  await compose(one);
  await toPissy();
  expect(await screen.findByText(tp("branches.keepTitleMany", { zone: "Gounghin" }))).toBeTruthy();
  expect(
    screen.getByText(tp("branches.keepBodyMany", { count: 2, business: "Maison Awa", zone: "Gounghin" })),
  ).toBeTruthy();
  await fireEvent.press(screen.getByTestId("switch-drop-draft"));
  expect(await screen.findByTestId("shop-menu")).toBeTruthy();
  await rest();
  expect(draftsNote()).toBeNull();
  expect(draftKindsFor(BRANCH)).toBeNull();
  await screen.unmount();

  // Kept again, then signed out: gone, and nothing typed before writes it back.
  SecureStore.__items.delete("mb.pro.branch.v1");
  await compose(two);
  await fireEvent.press(screen.getByTestId("offer-confirm"));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "131000");
  await rest();
  expect(draftsNote()).not.toBeNull();
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "132000");
  reply("POST /v1/auth/sign-out", refusal(401, "UNAUTHENTICATED"));
  await act(() => {
    navigation.navigate("/moi");
  });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  await rest();
  expect(draftsNote()).toBeNull();
  // A keep still under way as the session ended writes nothing back.
  const late = { registration: null, confirmed: false, unitPrice: "1", fees: "0", warranty: "", validity: "day" };
  await act(() => keepOffer("tag-ben", BRANCH, two.id, late, null));
  expect(draftsNote()).toBeNull();
});

test("a role without answer_requests reaches neither the composer, an offer's page nor « Mes réponses »", async () => {
  awa();
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles: ["cashier"], capabilities: ["confirm_pickups"] };
  await open(`/pro/accueil/offre?demande=${lead.id}`);
  expect(await screen.findByTestId("pro-home-counter")).toBeTruthy();
  await screen.unmount();
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  expect(await screen.findByTestId("pro-home-counter")).toBeTruthy();
  await screen.unmount();
  await open("/pro/accueil/reponses");
  expect(await screen.findByTestId("pro-home-counter")).toBeTruthy();
  expect(world.calls.filter((call) => call.path.includes("/offers") || call.path.includes("/leads"))).toEqual([]);
});
