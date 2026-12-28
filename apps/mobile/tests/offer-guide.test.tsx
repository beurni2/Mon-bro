// M06's guided offer (Stage 2A slice 6; docs/plans/stage-2a-app-offer-guidance.md section 4), over
// Expo Router's testing library and the fake API in tests/fake-api.ts, which plants in every lead what
// the server never sends a shop (a budget, a buyer's name and phone):
// - a session for a new offer's composer, bound to the branch and the lead; the words sent as one
//   message on « Préremplir mon offre », under one key across a retry (T54);
// - each value the session proposes « À confirmer » in its field's place, never in the form until the
//   shop confirms, changes or removes it; the fees, the stock's confirmation and the photos the
//   shop's own (T22, T67); nothing sent to a buyer but « Envoyer mon offre » (T54);
// - M06 / Explication from the lead's own requirement (T67); Guidage indisponible whenever the
//   guidance can't serve (T69); the session discarded when the composer closes (T20).
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo, BackHandler, StyleSheet } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import { tooManyPro } from "../src/pro/ProductsFlow.tsx";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  guidanceStep,
  held,
  installFakeApi,
  json,
  LEAD_SENTINELS,
  LEAD_TIME,
  offerDraftedTurn,
  offerExplainTurn,
  pissy,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  stockAt,
  TCL,
  world,
  type FakeLead,
  type Variant,
} from "./fake-api.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";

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
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const DRAFTS = "mb.pro.offers.v1";
const PRICE = 145_000;
/** The validity the shop said: 11 December at 18 h, before the lead's expiry (12 December, 10 h). */
const UNTIL = "2026-12-11T18:00:00.000Z";

const createPath = (lead: { id: string }) => `/v1/branches/${BRANCH}/leads/${lead.id}/offer-guidance`;
const sessionPath = (n = 1) => `/v1/branches/${BRANCH}/offer-guidance/aig_offer_${String(n)}`;
const MESSAGES = `${sessionPath()}/messages`;
const ANSWERS = `${sessionPath()}/answers`;
const DISCARD = `${sessionPath()}/discard`;
const guidanceCalls = () => world.calls.filter((call) => call.path.includes("offer-guidance"));

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

const network = () => new TypeError("Network request failed");
const planted = [String(LEAD_SENTINELS.budget), LEAD_SENTINELS.name, LEAD_SENTINELS.phone];
const expectNonePlanted = () => {
  const text = JSON.stringify(screen.toJSON());
  for (const one of planted) expect(text).not.toContain(one);
};

/** Ben owns Maison Awa in Gounghin (and Pissy when asked), the TCL registered; the guidance serves
 * unless told; the lead's page, then « Décrire mon offre avec mes mots ». */
async function compose({
  on = true,
  zones = [gounghin],
  more = {},
}: { on?: boolean; zones?: (typeof gounghin)[]; more?: Partial<FakeLead> } = {}) {
  addMerchant("Maison Awa", zones, "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  const lead = addLead(BRANCH, { reference: "P3VN-8JRC", ...more });
  signIn();
  world.offerGuide.on = on;
  await renderRouter(app, { initialUrl: `/pro/demandes/demande?id=${lead.id}` });
  await fireEvent.press(await screen.findByTestId("offer-guide-open"));
  await settle();
  return lead;
}

/** The words typed and « Préremplir mon offre » pressed. */
async function prefill(words = "TCL neuf à 145 000, garantie 6 mois, valable jusqu'au 11 décembre 18 h") {
  await fireEvent.changeText(screen.getByTestId("offer-guide-words"), words);
  await press("offer-guide-prefill");
}

const registrationOf = (lead: FakeLead) => lead.matches[0]?.registration_id ?? "";

/** Android's Back as the newest screen listening hears it (React Native's preset mocks
 * `BackHandler.addEventListener`, so its calls name the handlers). */
function pressAndroidBack() {
  const { calls } = jest.spyOn(BackHandler, "addEventListener").mock;
  const handler = calls.filter(([name]) => name === "hardwareBackPress").at(-1)?.[1];
  return handler?.({ type: "hardwareBackPress", timeStamp: 0 });
}

/** The lead read again (its detail's GETs). */
const leadReads = (lead: { id: string }) => sent("GET", `/v1/branches/${BRANCH}/leads/${lead.id}`).length;

test("« Décrire mon offre avec mes mots » opens one session for the branch and the lead, and draws M06 / Décrire l'offre with nothing of the buyer (T8, T20)", async () => {
  const lead = await compose();
  expect(sent("POST", createPath(lead))).toHaveLength(1);
  expect(sent("POST", createPath(lead))[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
  expect(screen.getByText(tp("offers.guide.describeTitle"))).toBeTruthy();
  expect(screen.queryByText(/P3VN/u)).toBeNull();
  expect(screen.getByTestId("offer-guide-lead")).toHaveTextContent(/Téléviseur 43 pouces · neuf · quantité 1/u);
  expect(screen.getByTestId("offer-guide-lead")).toHaveTextContent(/43 pouces · Smart TV · Wi-Fi/u);
  expectNonePlanted();
  // Nothing goes as the shop types.
  await fireEvent.changeText(screen.getByTestId("offer-guide-words"), "TCL à 145 000");
  await settle(2_000);
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  expect(screen.getByTestId("offer-guide-prefill").props.accessibilityState).toMatchObject({ disabled: false });
});

test("« Préremplir mon offre » sends the words as one message at the version; each value waits « À confirmer » outside the form (T67)", async () => {
  const lead = await compose();
  await prefill("  TCL neuf à 145 000  ");
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(1);
  expect(messages[0]?.ifMatch).toBe('"1"');
  expect(messages[0]?.body).toEqual({ text: "TCL neuf à 145 000" });
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByText(tp("offers.guide.confirmEach"))).toBeTruthy();
  for (const field of ["registration", "unitPrice", "warranty", "validity"]) {
    expect(screen.getByTestId(`offer-proposal-mark-${field}`)).toHaveTextContent(/À confirmer/u);
    // A value still to confirm has a dashed tag, never colour alone (part 1's F27).
    expect(StyleSheet.flatten(screen.getByTestId(`offer-proposal-tag-${field}`).props.style)).toMatchObject({
      borderStyle: "dashed",
    });
  }
  expect(screen.getByTestId("offer-proposal-value-unitPrice")).toHaveTextContent(formatAmount(PRICE));
  expect(screen.getByTestId("offer-proposal-value-warranty")).toHaveTextContent("6 mois");
  expect(screen.getByTestId("offer-proposal-value-validity")).toHaveTextContent(
    formatDateTime(UNTIL, { now: LEAD_TIME }),
  );
  // The fields the values wait for aren't on the form; the fees, the stock's confirmation and the
  // photos are, the shop's own.
  expect(screen.queryByTestId("offer-unit-price")).toBeNull();
  expect(screen.queryByTestId("offer-warranty")).toBeNull();
  expect(screen.queryByTestId("offer-validity")).toBeNull();
  // The fees and the photos stay the shop's own, closed until asked for.
  expect(screen.queryByTestId("offer-options")).toBeNull();
  expect(screen.getByTestId("offer-confirm").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByTestId("offer-guide-waiting")).toHaveTextContent("4 valeurs à confirmer");
  expect(screen.getByTestId("offer-preview").props.accessibilityState).toMatchObject({ disabled: true });
  // A waiting value is never kept on the phone.
  await settle(1_000);
  expect(SecureStore.__items.get(DRAFTS)).toBeUndefined();
  expect(sent("POST", `/v1/intents/${lead.id}/offers`)).toHaveLength(0);
  expectNonePlanted();
});

test("each value confirmed goes into the form; the preview then tells the session the offer's four values, and only « Envoyer mon offre » sends it (T54)", async () => {
  const lead = await compose();
  await prefill();
  for (const field of ["registration", "unitPrice", "warranty", "validity"]) {
    await press(`offer-proposal-confirm-${field}`);
    expect(screen.getByTestId(`offer-proposal-mark-${field}`)).toHaveTextContent(/Confirmé/u);
    expect(StyleSheet.flatten(screen.getByTestId(`offer-proposal-tag-${field}`).props.style)).not.toMatchObject({
      borderStyle: "dashed",
    });
    expect(screen.getByTestId(`offer-proposal-confirm-${field}`).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    // The button says « Confirmé » where the press left the focus, the value named (T51).
    expect(screen.getByTestId(`offer-proposal-confirm-${field}`)).toHaveTextContent(/Confirmé/u);
    expect(screen.getByTestId(`offer-proposal-confirm-${field}`).props.accessibilityLabel).toMatch(/^Confirmé, /u);
  }
  expect(screen.queryByTestId("offer-guide-waiting")).toBeNull();
  // A confirmed value is the shop's: kept in the draft like typing (T52).
  await settle(1_000);
  expect(SecureStore.__items.get(DRAFTS)).toContain(String(PRICE));
  expect(sent("POST", ANSWERS)).toHaveLength(0);
  await press("offer-confirm");
  await press("offer-preview");
  expect(screen.getByTestId("offer-preview-screen")).toBeTruthy();
  const answers = sent("POST", ANSWERS);
  expect(answers).toHaveLength(1);
  expect(answers[0]?.ifMatch).toBe('"2"');
  expect(answers[0]?.body).toEqual({
    registration_id: registrationOf(lead),
    unit_price_xof: PRICE,
    warranty_months: 6,
    valid_until: UNTIL,
  });
  expect(sent("POST", `/v1/intents/${lead.id}/offers`)).toHaveLength(0);
  await press("offer-send");
  expect(await screen.findByTestId("offer-page")).toBeTruthy();
  const offers = sent("POST", `/v1/intents/${lead.id}/offers`);
  expect(offers).toHaveLength(1);
  expect(offers[0]?.body).toEqual({
    branch_id: BRANCH,
    registration_id: registrationOf(lead),
    intent_revision: 1,
    quantity: 1,
    unit_price_xof: PRICE,
    fees: [],
    valid_until: UNTIL,
    warranty_months: 6,
  });
  // The composer closed: its session is discarded once.
  await settle();
  expect(sent("POST", DISCARD)).toHaveLength(1);
});

test("« Modifier » gives the field's own control with the value; « Retirer » gives it as the shop left it", async () => {
  await compose();
  await prefill();
  await press("offer-proposal-modify-unitPrice");
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
  expect(screen.getByTestId("offer-unit-price").props.value).toBe(String(PRICE));
  await fireEvent.changeText(screen.getByTestId("offer-unit-price"), "140000");
  await press("offer-proposal-remove-warranty");
  expect(screen.queryByTestId("offer-proposal-warranty")).toBeNull();
  expect(screen.getByTestId("offer-warranty")).toBeTruthy();
  await press("offer-proposal-modify-validity");
  // The exact validity is offered first beside the four choices, already chosen.
  expect(screen.getAllByText(`${formatDateTime(UNTIL, { now: LEAD_TIME })} · date précise`).length).toBeGreaterThan(0);
  expect(screen.getByTestId("offer-guide-waiting")).toHaveTextContent("1 valeur à confirmer");
  await press("offer-proposal-confirm-registration");
  expect(screen.queryByTestId("offer-guide-waiting")).toBeNull();
  await press("offer-confirm");
  await press("offer-preview");
  // No warranty yet: the form says so where it applies.
  expect(screen.getByTestId("offer-warranty-error")).toBeTruthy();
});

test("« Retirer » gives back what the shop had typed before asking for the guidance; the product keeps its free units once confirmed (T67, T22)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  stockAt(BRANCH, { id: "var_tcl_43", label: "TCL 43″ Smart TV Wi-Fi" } as Variant, { on_hand: 4, free: 4 });
  const lead = addLead(BRANCH, { reference: "P3VN-8JRC" });
  signIn();
  world.offerGuide.on = true;
  await renderRouter(app, { initialUrl: `/pro/demandes/demande?id=${lead.id}` });
  await fireEvent.changeText(await screen.findByTestId("offer-unit-price"), "130000");
  await press("offer-guide-open");
  await prefill();
  expect(screen.getByTestId("offer-proposal-unitPrice")).toHaveTextContent(/145/u);
  await press("offer-proposal-remove-unitPrice");
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("130000");
  await press("offer-proposal-confirm-registration");
  expect(screen.getByTestId("offer-product-says")).toHaveTextContent("Neuf · 4 disponibles");
});

test("Décrire left while the words are on their way, then opened again, sends its own words", async () => {
  await compose();
  const slow = held();
  reply(`POST ${MESSAGES}`, slow.reply);
  await prefill("TCL neuf à 145 000");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  await press("offer-guide-manual");
  await press("offer-guide-open");
  await prefill("TCL neuf à 140 000, garantie 6 mois");
  expect(sent("POST", `${sessionPath(2)}/messages`)).toHaveLength(1);
  await slow.release();
  await settle();
  expect(screen.queryByTestId("offer-describe")).toBeNull();
});

test("a value taken from the shop's words that the server refuses says so under its card, which takes the focus", async () => {
  const lead = await compose();
  await prefill();
  for (const field of ["registration", "unitPrice", "warranty", "validity"])
    await press(`offer-proposal-confirm-${field}`);
  await press("offer-confirm");
  await press("offer-preview");
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  reply(`POST /v1/intents/${lead.id}/offers`, refusal(422, "INVALID_REQUEST", { param: "warranty_months" }));
  await press("offer-send");
  expect(screen.getByTestId("offer-proposal-warranty")).toBeTruthy();
  expect(screen.getByTestId("offer-error-warranty").props.accessibilityLabel).toBe(tp("offers.refusals.warranty"));
  expect((focus.mock.calls.at(-1)?.[0] as { props?: { testID?: string } } | undefined)?.props?.testID).toBe(
    "offer-error-warranty",
  );
});

test("a price taken from the shop's words that makes the total too high says so under its card, the amount in full (T48)", async () => {
  await compose();
  await prefill();
  for (const field of ["registration", "unitPrice", "warranty", "validity"])
    await press(`offer-proposal-confirm-${field}`);
  await press("offer-options-open");
  await fireEvent.changeText(screen.getByTestId("offer-fees"), "1000000000");
  await press("offer-confirm");
  await press("offer-preview");
  const refused = screen.getByTestId("offer-error-unitPrice");
  expect(refused).toHaveTextContent(tp("offers.compose.errors.total", { amount: formatAmount(1_000_000_000) }));
  expect(refused.props.accessibilityLabel).toBe("Le total ne peut pas dépasser 1000000000 francs CFA.");
});

test("a warranty the shop said beyond the five choices is offered and sent as said", async () => {
  const lead = await compose();
  world.offerGuide.next.push({
    step: guidanceStep("confirm_values", "confirm_values"),
    draft: {
      registration_id: { value: registrationOf(lead), source: "inferred", confirmation_required: true },
      unit_price_xof: { value: PRICE, source: "explicit", confirmation_required: true },
      warranty_months: { value: 18, source: "explicit", confirmation_required: false },
    },
  });
  await prefill("145 000, garantie 18 mois");
  for (const field of ["registration", "unitPrice", "warranty"]) await press(`offer-proposal-confirm-${field}`);
  expect(screen.getByTestId("offer-validity")).toBeTruthy();
  await press("offer-confirm");
  await press("offer-preview");
  await press("offer-send");
  expect(sent("POST", `/v1/intents/${lead.id}/offers`)[0]?.body).toMatchObject({ warranty_months: 18 });
});

test("a value the form can't take isn't proposed: another registration, a validity past the request's expiry, no warranty where one is required", async () => {
  const lead = await compose({ more: { warranty: "required" } });
  world.offerGuide.next.push({
    step: guidanceStep("confirm_values", "confirm_values"),
    draft: {
      registration_id: { value: "bpr_other", source: "inferred", confirmation_required: true },
      unit_price_xof: { value: PRICE, source: "explicit", confirmation_required: true },
      warranty_months: { value: 0, source: "explicit", confirmation_required: false },
      valid_until: { value: "2026-12-20T18:00:00Z", source: "explicit", confirmation_required: true },
    },
  });
  await prefill();
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
  for (const field of ["registration", "warranty", "validity"])
    expect(screen.queryByTestId(`offer-proposal-${field}`)).toBeNull();
  expect(screen.getByTestId(`offer-match-${registrationOf(lead)}`)).toBeTruthy();
});

test("« Remplir le formulaire » opens the form as built, discards the session and drops an answer on its way", async () => {
  await compose();
  const on = held();
  reply(`POST ${MESSAGES}`, on.reply);
  await prefill();
  expect(screen.getByTestId("offer-guide-reading")).toBeTruthy();
  // Nothing moves under the shop's fingers when a try fails: its words are still while they're read.
  expect(screen.getByTestId("offer-guide-words").props.editable).toBe(false);
  // A second press while the words are on their way sends nothing more.
  await press("offer-guide-prefill");
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  await press("offer-guide-manual");
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(sent("POST", DISCARD)).toHaveLength(1);
  await on.release();
  await settle();
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
  expect(screen.getByTestId("offer-unit-price")).toBeTruthy();
  expect(screen.queryByTestId("offer-guide-note")).toBeNull();
});

test("the step `explain` draws the lead's own requirement in the app's words; Android's back returns to the values (T67)", async () => {
  const lead = await compose();
  world.offerGuide.next.push(offerExplainTurn(registrationOf(lead)));
  await prefill("que veut dire wifi obligatoire ?");
  expect(screen.getByTestId("offer-explain")).toBeTruthy();
  expect(screen.getAllByText("Wi-Fi · obligatoire").length).toBeGreaterThan(0);
  expect(screen.getByTestId("offer-explain-value").props.accessibilityLabel).toBe("Valeur demandée, Oui");
  expect(screen.getByText(tp("offers.guide.meansRequired"))).toBeTruthy();
  expect(screen.queryByText(/P3VN/u)).toBeNull();
  expectNonePlanted();
  let handled: boolean | null | undefined;
  await act(() => {
    handled = pressAndroidBack();
  });
  await settle();
  expect(handled).toBe(true);
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("« Revenir au formulaire » returns from M06 / Explication to the values the session holds", async () => {
  const lead = await compose();
  world.offerGuide.next.push(offerExplainTurn(registrationOf(lead)));
  await prefill("que veut dire wifi obligatoire ?");
  await press("offer-explain-back");
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("an explanation of a key the lead doesn't state, or another mode's question, is Guidage indisponible, never the answer's words", async () => {
  await compose();
  world.offerGuide.next.push({
    status: "awaiting_clarification",
    step: guidanceStep("explain", "explain_requirement", { attribute_key: "hdmi_ports" }),
  });
  await prefill("hdmi ?");
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.queryByTestId("offer-explain")).toBeNull();
});

test("guidance off: the form as built with Guidage indisponible's line, one opening and nothing else (T69)", async () => {
  const lead = await compose({ on: false });
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.getByTestId("offer-unit-price")).toBeTruthy();
  expect(guidanceCalls()).toHaveLength(1);
  expect(sent("POST", createPath(lead))).toHaveLength(1);
});

test("AI_UNAVAILABLE at the message: Guidage indisponible, the form as built", async () => {
  await compose();
  world.offerGuide.on = false;
  await prefill();
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.getByTestId("offer-unit-price")).toBeTruthy();
});

test("a session naming another lead is no answer: Guidage indisponible (T20)", async () => {
  await compose();
  reply(`POST ${MESSAGES}`, () =>
    Promise.resolve(json(201, { ...world.offerGuide.session, version: 2, intent_id: "int_other" })),
  );
  await prefill();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
});

test("a session of another branch at a message is no answer (T20)", async () => {
  const lead = await compose();
  const other = (one: object) => {
    const held = world.offerGuide.session;
    return json(201, { ...held, ...one, branch: { ...held?.branch, id: "brn_mer_9_1" } });
  };
  reply(`POST ${MESSAGES}`, () => Promise.resolve(other({ version: 2 })));
  await prefill();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
  expect(sent("POST", createPath(lead))).toHaveLength(1);
});

test("a session read `failed` is Guidage indisponible", async () => {
  await compose();
  world.offerGuide.next.push({ status: "failed", step: guidanceStep("describe", "describe_offer") });
  await prefill();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.getByTestId("offer-unit-price")).toBeTruthy();
});

test("FORBIDDEN at a message: Espace Pro's access read again, and the form with Guidage indisponible's line", async () => {
  await compose();
  reply(`POST ${MESSAGES}`, refusal(403, "FORBIDDEN"));
  await prefill();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
});

test("a session on another revision than the lead read: the lead read again, and the form with nothing proposed", async () => {
  const lead = await compose();
  const reads = leadReads(lead);
  reply(`POST ${MESSAGES}`, () =>
    Promise.resolve(
      json(201, {
        ...world.offerGuide.session,
        ...offerDraftedTurn(registrationOf(lead)),
        status: "ready_for_review",
        version: 2,
        intent_revision: 2,
      }),
    ),
  );
  await prefill();
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
  expect(leadReads(lead)).toBeGreaterThan(reads);
});

test("nothing the form can take, or a manual step: the form with the manual line", async () => {
  await compose();
  world.offerGuide.next.push({ status: "awaiting_clarification", step: guidanceStep("manual", "manual_form") });
  await prefill("bonjour");
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.manualNote"));
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
});

test("a manual step that still holds values the form takes proposes them, without the manual line", async () => {
  const lead = await compose();
  world.offerGuide.next.push({
    ...offerDraftedTurn(registrationOf(lead)),
    status: "awaiting_clarification",
    step: guidanceStep("no_match", "manual_form"),
  });
  await prefill();
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
  expect(screen.queryByTestId("offer-guide-note")).toBeNull();
});

test("SESSION_EXPIRED: a new session, and the same words sent to it once", async () => {
  const lead = await compose();
  if (world.offerGuide.session) world.offerGuide.session.status = "expired";
  await prefill("TCL à 145 000");
  expect(sent("POST", createPath(lead))).toHaveLength(2);
  expect(sent("POST", `${sessionPath(2)}/messages`)[0]?.body).toEqual({ text: "TCL à 145 000" });
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("SESSION_EXPIRED again at the new session: no third, Guidage indisponible", async () => {
  const lead = await compose();
  if (world.offerGuide.session) world.offerGuide.session.status = "expired";
  reply(`POST ${sessionPath(2)}/messages`, refusal(409, "SESSION_EXPIRED"));
  await prefill();
  expect(sent("POST", createPath(lead))).toHaveLength(2);
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
});

test("SESSION_EXPIRED, then the new session's opening lost: the words kept, and « Préremplir mon offre » opens one again", async () => {
  const lead = await compose();
  if (world.offerGuide.session) world.offerGuide.session.status = "expired";
  reply(`POST ${createPath(lead)}`, network());
  await prefill("TCL à 145 000");
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
  expect(screen.getByTestId("offer-guide-line")).toHaveTextContent(tp("offers.guide.lostOffline"));
  expect(screen.getByTestId("offer-guide-words").props.value).toBe("TCL à 145 000");
  await press("offer-guide-prefill");
  expect(sent("POST", createPath(lead))).toHaveLength(3);
  expect(sent("POST", `${sessionPath(3)}/messages`)[0]?.body).toEqual({ text: "TCL à 145 000" });
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("« Remplir le formulaire » while a new session opens: that session is discarded as it comes, never used", async () => {
  const lead = await compose();
  if (world.offerGuide.session) world.offerGuide.session.status = "expired";
  const opening = held();
  reply(`POST ${createPath(lead)}`, opening.reply);
  await prefill();
  await press("offer-guide-manual");
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  await opening.release();
  await settle();
  expect(sent("POST", `${sessionPath(2)}/discard`)).toHaveLength(1);
  expect(sent("POST", `${sessionPath(2)}/messages`)).toHaveLength(0);
  expect(screen.queryByTestId("offer-proposal-unitPrice")).toBeNull();
  expect(screen.queryByTestId("offer-guide-note")).toBeNull();
});

test("Décrire is drawn while the session opens: words sent meanwhile go once it opens", async () => {
  const opening = held();
  reply(`POST /v1/branches/${BRANCH}/leads/int_slow/offer-guidance`, opening.reply);
  await compose({ more: { id: "int_slow" } });
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
  await prefill();
  expect(screen.getByTestId("offer-guide-prefill").props.accessibilityState).toMatchObject({ busy: true });
  expect(sent("POST", MESSAGES)).toHaveLength(0);
  await opening.release();
  await settle();
  expect(sent("POST", MESSAGES)).toHaveLength(1);
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("the form is a tap away while the session opens; the session opened afterwards is discarded", async () => {
  const opening = held();
  reply(`POST /v1/branches/${BRANCH}/leads/int_slow/offer-guidance`, opening.reply);
  await compose({ more: { id: "int_slow" } });
  await press("offer-guide-manual");
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  await opening.release();
  await settle();
  expect(sent("POST", DISCARD)).toHaveLength(1);
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(screen.queryByTestId("offer-guide-note")).toBeNull();
});

test("a guidance the opening can't serve: Décrire gives way to the form with Guidage indisponible's line", async () => {
  const opening = held();
  reply(`POST /v1/branches/${BRANCH}/leads/int_slow/offer-guidance`, opening.reply);
  await compose({ on: false, more: { id: "int_slow" } });
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
  await opening.release();
  await settle();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
});

test("VERSION_CONFLICT: the session read again, and the same key sent once more at its version", async () => {
  await compose();
  if (world.offerGuide.session) world.offerGuide.session.version = 2;
  await prefill();
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(messages[1]?.key).toBe(messages[0]?.key);
  expect(messages[1]?.ifMatch).toBe('"2"');
  expect(sent("GET", sessionPath())).toHaveLength(1);
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("RATE_LIMITED says the server's wait in vous, nothing sent, the words kept", async () => {
  await compose();
  reply(`POST ${MESSAGES}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await prefill("TCL à 145 000");
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
  expect(screen.getByTestId("offer-guide-line")).toHaveTextContent(tooManyPro(30));
  expect(screen.getByTestId("offer-guide-words").props.value).toBe("TCL à 145 000");
});

test("what a try came to is brought into view each time: on a small phone it's under the bar", async () => {
  await compose();
  const scrolls = laidOut("offer-describe");
  for (const nth of [1, 2]) {
    reply(`POST ${MESSAGES}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
    await prefill("TCL à 145 000");
    expect(screen.getByTestId("offer-guide-line")).toBeTruthy();
    expect(scrolls()).toHaveLength(nth);
  }
  forgetLayout();
});

test("a lost answer keeps the words; « Préremplir mon offre » sends them again under the same key (T54)", async () => {
  await compose();
  reply(`POST ${MESSAGES}`, network());
  await prefill("TCL à 145 000");
  expect(screen.getByTestId("offer-guide-line")).toBeTruthy();
  expect(screen.getByTestId("offer-guide-words").props.value).toBe("TCL à 145 000");
  await press("offer-guide-prefill");
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(messages[1]?.key).toBe(messages[0]?.key);
  expect(screen.getByTestId("offer-proposal-unitPrice")).toBeTruthy();
});

test("STATE_CONFLICT again once the session is read open: the lead ended, read again, and the form (FQ69)", async () => {
  const lead = await compose();
  const reads = leadReads(lead);
  reply(`POST ${MESSAGES}`, refusal(409, "STATE_CONFLICT"), refusal(409, "STATE_CONFLICT"));
  await prefill();
  const messages = sent("POST", MESSAGES);
  expect(messages).toHaveLength(2);
  expect(messages[1]?.key).toBe(messages[0]?.key);
  expect(sent("GET", sessionPath())).toHaveLength(1);
  expect(leadReads(lead)).toBeGreaterThan(reads);
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.unavailable"));
});

test("OFFER_STALE reads the lead again and opens the form", async () => {
  const lead = await compose();
  const reads = sent("GET", `/v1/branches/${BRANCH}/leads/${lead.id}`).length;
  reply(`POST ${MESSAGES}`, refusal(409, "OFFER_STALE"));
  await prefill();
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(sent("GET", `/v1/branches/${BRANCH}/leads/${lead.id}`).length).toBeGreaterThan(reads);
});

test("the session's answer to the preview's values is refused: nothing changes, and the offer goes", async () => {
  const lead = await compose();
  await prefill();
  for (const field of ["registration", "unitPrice", "warranty", "validity"])
    await press(`offer-proposal-confirm-${field}`);
  reply(`POST ${ANSWERS}`, refusal(409, "STATE_CONFLICT"));
  await press("offer-confirm");
  await press("offer-preview");
  await press("offer-send");
  expect(sent("POST", `/v1/intents/${lead.id}/offers`)).toHaveLength(1);
});

test("no session opens until « Décrire mon offre avec mes mots » asks for one: a new lead, a kept draft, a revision, offline (ADR-067)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  const answered = addLead(BRANCH, { id: "int_answered", reference: "P3VN-8JRC" });
  const offer = addOffer(answered);
  const kept = addLead(BRANCH, { id: "int_kept", reference: "P3VN-8JRC" });
  const plain = addLead(BRANCH, { id: "int_plain", reference: "P3VN-8JRC" });
  signIn();
  world.offerGuide.on = true;
  // The draft the shop typed on this lead before, on the phone.
  SecureStore.__items.set(
    DRAFTS,
    JSON.stringify({
      tag: "tag-ben",
      drafts: {
        [`${BRANCH} ${kept.id}`]: {
          base: null,
          registration: null,
          unitPrice: "130000",
          fees: "0",
          warranty: "",
          validity: "day",
        },
      },
    }),
  );
  await renderRouter(app, { initialUrl: `/pro/demandes/offre?demande=${answered.id}&offre=${offer.id}` });
  await settle();
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  // A revision has no way to it: its terms are the offer's.
  expect(screen.queryByTestId("offer-guide-open")).toBeNull();
  await renderRouter(app, { initialUrl: `/pro/demandes/demande?id=${kept.id}` });
  await settle();
  expect(screen.getByTestId("offer-unit-price").props.value).toBe("130000");
  await renderRouter(app, { initialUrl: `/pro/demandes/demande?id=${plain.id}` });
  await settle();
  expect(screen.getByTestId("offer-unit-price")).toBeTruthy();
  expect(screen.queryByTestId("offer-guide-note")).toBeNull();
  expect(guidanceCalls()).toHaveLength(0);
  // Offline, the way to it is held; back online, it opens one session.
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("offer-guide-open");
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(guidanceCalls()).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await press("offer-guide-open");
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
  expect(guidanceCalls()).toHaveLength(1);
  // Android's Back is the form again; the session goes, and asking again opens another.
  await act(() => {
    pressAndroidBack();
  });
  await settle();
  expect(screen.getByTestId("offer-compose")).toBeTruthy();
  expect(world.calls.filter((call) => call.path.endsWith("/discard"))).toHaveLength(1);
  await press("offer-guide-open");
  expect(screen.getByTestId("offer-describe")).toBeTruthy();
});

test("the composer closed: the session is discarded once", async () => {
  await compose();
  await prefill();
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  expect(sent("POST", DISCARD)).toHaveLength(1);
});

test("another branch chosen discards the session once (T20); nothing of it is in the persisted cache", async () => {
  await compose({ zones: [gounghin, pissy] });
  await prefill();
  await settle();
  const saved = JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
  expect(saved).not.toContain("aig_offer_1");
  expect(saved).not.toContain(String(PRICE));
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  await settle();
  expect(screen.queryByTestId("offer-compose")).toBeNull();
  expect(sent("POST", DISCARD)).toHaveLength(1);
});

test("the messages a session no longer takes: the form with the manual line, nothing sent", async () => {
  await compose();
  if (world.offerGuide.session) world.offerGuide.session.messages_left = 0;
  // The session as read at the opening still said 30: the server's refusal reads it again.
  await prefill();
  expect(screen.getByTestId("offer-guide-note")).toHaveTextContent(tp("offers.guide.manualNote"));
  expect(sent("POST", MESSAGES)).toHaveLength(1);
});
