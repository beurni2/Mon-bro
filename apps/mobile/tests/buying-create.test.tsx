// Creating a Plan d'achat, closing it, « Partager » and « Signaler » (Stage 7, slice 4; B32, B33; ux §09; spec §7, §29;
// docs/plans/stage-7-app-create.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - those that exist are shown before anything is typed, and nobody joins one by it;
// - what's sent is what the page said, once, under one key (P01, T54); nothing of a private request is in it (P05);
// - each of the server's limits is said, and what was written stays (FQ179); nothing goes without a connection (T52);
// - a guest signs in at the button and finds the page as it was (T19); nothing of it stays after signing out (T14).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Share } from "react-native";

import { CACHE_KEY } from "../src/api/cache.ts";
import { appTokens, queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { destinationOf } from "../src/nav/destination.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { saveDraft } from "../src/requests/draft.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  gounghin,
  HISENSE,
  installFakeApi,
  ouaga,
  ouaga2000,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  suggested,
  TV_FAMILY,
  wanted,
  world,
} from "./fake-api.ts";
import { phoneText } from "./persisted.ts";

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

const IMAGE = {
  id: "img_tv",
  kind: "representative",
  alt_text: "Téléviseur de face",
  sizes: [{ width: 640, url: "https://media.test/public/tv/640.webp" }],
};
beforeEach(async () => {
  await installFakeApi();
  world.families = [{ ...TV_FAMILY, image: IMAGE }];
  world.entries = world.entries.map((one) => (one.id === HISENSE.id ? { ...one, image: IMAGE } : one));
});
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const LIST = "/bons-plans?kind=buying";
const planPage = (id: string, mine = false) => `/plans-d-achat/creer/plan?produit=${id}${mine ? "&mien=1" : ""}`;
const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url: string, zones = [gounghin, pissy]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
const creates = () => sent("POST", "/v1/buying-plans");
const publish = () => press("create-plan-publish");
const notice = () => screen.getByTestId("create-plan-notice");
const isHeld = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean }).disabled === true;
const lost = () => Promise.reject<Response>(new TypeError("Network request failed"));
const price = () => String(screen.getByTestId("create-plan-price").props.value).replace(/\s/gu, " ");

test("from Bons plans to one's own plan: the product, one page, published as the page said (P01, T12, T29)", async () => {
  await open(LIST);
  await press("plans-create");
  expect(screen).toHavePathname("/plans-d-achat/creer");
  await type("create-plan-words", "smart tv");
  await press("create-plan-words-search");
  await press(`find-choose-${TV_FAMILY.id}`);
  expect(screen.getByTestId("create-plan-seen")).toHaveTextContent(
    /« Plan lancé par Ben », ce prix et ces zones\. Jamais ton numéro\./u,
  );
  expect(screen.getByTestId("create-plan-waits")).toHaveTextContent("Aucun paiement pour créer ce plan.");
  expect(screen.queryByTestId("create-plan-name")).toBeNull();
  await type("create-plan-price", "110000");
  expect(price()).toBe("110 000");
  await press("create-plan-condition-either");
  expect(creates()).toEqual([]);
  const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await publish();
  expect(creates()).toHaveLength(1);
  expect(creates()[0]?.body).toEqual({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    details: [
      { type: "number", key: "ecran_pouces", value: 43 },
      { type: "boolean", key: "smart_tv", value: true },
      { type: "boolean", key: "wifi", value: true },
    ],
    condition: "either",
    desired_xof: 110_000,
    zone_ids: [gounghin.id, pissy.id],
    creator_name: "Ben",
  });
  expect(creates()[0]?.key).toBeTruthy();
  expect(heard.mock.calls.map(([text]) => text)).toContain(tb("buying.create.published"));
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
  expect(screen.getByTestId("buying-plan-role")).toHaveTextContent(/Mon plan/u);
  // Nothing is left to write, and Back is the list, with it first.
  expect(queryClient.getQueryData(keys.buyingDraft())).toBeNull();
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen).toHavePathname("/bons-plans");
  expect(screen.getByTestId("my-buying-pa_1")).toBeTruthy();
});

test("an exact model states its own details: none is sent", async () => {
  await open(planPage(HISENSE.id));
  await type("create-plan-price", "99000");
  await publish();
  expect((creates()[0]?.body as { details: unknown[] }).details).toEqual([]);
});

test("« Un plan existe déjà »: those of their zones for the product, before anything is typed; then their own (ai §9.2)", async () => {
  const near = wanted({ entryId: HISENSE.id, brand: "Hisense" });
  wanted({ entryId: HISENSE.id, zones: [ouaga2000] });
  wanted();
  await open(planPage(TV_FAMILY.id));
  expect(screen.getByTestId("create-plan-exists")).toBeTruthy();
  expect(screen.getByText(tb("buying.create.exists"))).toBeTruthy();
  expect(screen.getAllByTestId(/^buying-pa_/u)).toHaveLength(1);
  await press(`buying-${near.id}`);
  expect(screen).toHavePathname(`/plans-d-achat/${near.id}`);
  expect(near.role).toBeUndefined();
  await act(() => {
    void testRouter.back();
  });
  await settle();
  await press("create-plan-mine");
  expect(screen.getByTestId("create-plan")).toBeTruthy();
  await type("create-plan-price", "1");
  // Back shows them again, even with a plan begun.
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen.getByTestId("create-plan-exists")).toBeTruthy();
});

test("their own open plan for the product: shown alone, with no second one offered (FQ179)", async () => {
  const own = wanted({ entryId: TV_FAMILY.id, role: "creator" });
  wanted({ entryId: TV_FAMILY.id });
  await open(planPage(TV_FAMILY.id));
  expect(screen.getByText(tb("buying.create.own"))).toBeTruthy();
  expect(screen.getByTestId(`my-buying-${own.id}`)).toBeTruthy();
  expect(screen.queryByTestId("create-plan-mine")).toBeNull();
});

test("what's missing is said where it is, and nothing is sent", async () => {
  await open(planPage(TV_FAMILY.id));
  await publish();
  expect(screen.getByText(tb("compose.budgetZero"))).toBeTruthy();
  await type("create-plan-price", "1500,5");
  expect(screen.getByText(tb("compose.budgetWhole", { currency: "F CFA" }))).toBeTruthy();
  await type("create-plan-price", "2000000000");
  await publish();
  expect(creates()).toEqual([]);
});

test("a family's open questions are asked, each answered before it goes", async () => {
  world.families = [
    { ...TV_FAMILY, image: IMAGE, required_attribute_keys: [...TV_FAMILY.required_attribute_keys, "resolution"] },
  ];
  await open(planPage(TV_FAMILY.id));
  await type("create-plan-price", "90000");
  await publish();
  expect(screen.getByTestId("compose-open-resolution-error")).toBeTruthy();
  expect(creates()).toEqual([]);
  await press("compose-open-resolution-uhd_4k");
  await publish();
  expect((creates()[0]?.body as { details: unknown[] }).details).toContainEqual({
    type: "choice",
    key: "resolution",
    value: "uhd_4k",
  });
});

test("no photo approved yet, or no longer in the catalogue: said at once, with another product to choose (FQ67)", async () => {
  world.families = [{ ...TV_FAMILY }];
  await open(planPage(TV_FAMILY.id));
  expect(screen.getByTestId("create-plan-no-photo")).toBeTruthy();
  await press("create-plan-another");
  expect(screen).toHavePathname("/plans-d-achat/creer");
  await act(() => {
    void testRouter.navigate(planPage("prd_inconnu"));
  });
  await settle();
  expect(screen.getByTestId("create-plan-gone")).toBeTruthy();
});

test("its zones are chosen for it alone; a plan that fits one added is one line, which opens it (T18)", async () => {
  const far = wanted({ entryId: TV_FAMILY.id, zones: [ouaga2000] });
  await open(planPage(TV_FAMILY.id));
  expect(screen.queryByTestId("create-plan-also")).toBeNull();
  await press("create-plan-zones");
  await press(`create-plan-zone-${pissy.id}`);
  await press(`create-plan-zone-${gounghin.id}`);
  expect(isHeld("create-plan-zones-save")).toBe(true);
  await press(`create-plan-zone-${ouaga2000.id}`);
  await press("create-plan-zones-save");
  expect(screen).toHavePathname("/plans-d-achat/creer/plan");
  expect(screen.getByTestId("create-plan-zones")).toHaveTextContent(/Ouaga 2000/u);
  expect(world.profile.zones).toEqual([gounghin, pissy]);
  await type("create-plan-price", "90000");
  await press("create-plan-also");
  expect(screen).toHavePathname(`/plans-d-achat/${far.id}`);
  await act(() => {
    void testRouter.back();
  });
  await settle();
  await publish();
  expect((creates()[0]?.body as { zone_ids: string[] }).zone_ids).toEqual([ouaga2000.id]);
});

test("an account with no name: asked on the page, saved first, then published under it (T12)", async () => {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  const nameless = ben();
  delete nameless.display_name;
  world.profile = { ...nameless, zones: [gounghin] };
  await renderRouter(app, { initialUrl: planPage(TV_FAMILY.id) });
  await settle();
  await type("create-plan-price", "90000");
  await publish();
  expect(screen.getByText(tb("buying.create.nameMissing"))).toBeTruthy();
  await type("create-plan-name", "Awa");
  expect(screen.getByTestId("create-plan-seen")).toHaveTextContent(/Plan lancé par Awa/u);
  await publish();
  expect(world.profile.display_name).toBe("Awa");
  expect((creates()[0]?.body as { creator_name: string }).creator_name).toBe("Awa");
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
});

test("a name that can't be shown to everyone is asked again (T13)", async () => {
  await open(planPage(TV_FAMILY.id));
  world.profile.display_name = "Ben 70123427";
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.me() });
  });
  await settle();
  await type("create-plan-price", "90000");
  await publish();
  expect(screen.getByText(tb("prefs.nameRefused"))).toBeTruthy();
  const tries = creates().length;
  await publish();
  expect(creates()).toHaveLength(tries);
  await type("create-plan-name", "Ben");
  await publish();
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
});

test("an answer that never comes: the same plan again is the same one, its key kept on the phone (T54)", async () => {
  await open(planPage(TV_FAMILY.id, true));
  await type("create-plan-price", "90000");
  reply("POST /v1/buying-plans", (next) => {
    next();
    return lost();
  });
  await publish();
  expect(notice()).toHaveTextContent(tb("buying.create.lost"));
  expect(screen.getByTestId("create-plan-price").props.value).toBeTruthy();
  await settle(1_500);
  // On the phone: the key it went under, for the next time the app opens.
  expect(phoneText("tag-ben")).toContain(creates()[0]?.key);
  await publish();
  const [first, second] = creates();
  expect(second?.key).toBe(first?.key);
  expect(world.wanted).toHaveLength(1);
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
});

test("changed after that, it's another command, and the server says there's one already", async () => {
  await open(planPage(TV_FAMILY.id, true));
  await type("create-plan-price", "90000");
  reply("POST /v1/buying-plans", (next) => {
    next();
    return lost();
  });
  await publish();
  await type("create-plan-price", "80000");
  await publish();
  const [first, second] = creates();
  expect(second?.key).not.toBe(first?.key);
  expect(notice()).toHaveTextContent(new RegExp(tb("buying.create.limitSame"), "u"));
  await press("create-plan-see");
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
});

test.each([
  ["five open", refusal(409, "BUYING_PLAN_LIMIT"), "buying.create.limitOpen"],
  ["three today", refusal(409, "BUYING_PLAN_LIMIT", { retry_after_seconds: 7_200 }), "buying.create.limitDay"],
  ["closed for everyone", refusal(409, "STATE_CONFLICT"), "buying.create.closed"],
  ["no photo any more", refusal(409, "STATE_CONFLICT", { param: "product" }), "buying.create.noPhoto"],
  ["the product moved", refusal(422, "INVALID_REQUEST", { param: "version" }), "buying.create.moved"],
  ["a zone closed", refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" }), "prefs.zoneGone"],
  ["anything else", refusal(422, "INVALID_REQUEST", { param: "desired_xof" }), "buying.create.refused"],
] as const)("refused, %s: said, what was written kept, and the next try a new one", async (_, answer, words) => {
  await open(planPage(TV_FAMILY.id, true));
  await type("create-plan-price", "90000");
  reply("POST /v1/buying-plans", answer);
  await publish();
  expect(notice()).toHaveTextContent(new RegExp(tb(words), "u"));
  expect(price()).toBe("90 000");
  expect(screen).toHavePathname("/plans-d-achat/creer/plan");
  // Said of the plan as it was: the day's limit alone goes on.
  await type("create-plan-price", "91000");
  if (words === "buying.create.limitDay") {
    expect(isHeld("create-plan-publish")).toBe(true);
    expect(notice()).toHaveTextContent(/dans 2/u);
    return;
  }
  expect(screen.queryByTestId("create-plan-notice")).toBeNull();
  await publish();
  const [first, second] = creates();
  expect(second?.key).not.toBe(first?.key);
});

test("without a connection: held, and it says why (T52)", async () => {
  await open(planPage(TV_FAMILY.id));
  await type("create-plan-price", "90000");
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(isHeld("create-plan-publish")).toBe(true);
  expect(screen.getByTestId("create-plan-waits")).toHaveTextContent(tb("buying.create.offline"));
  await publish();
  expect(creates()).toEqual([]);
});

test("begun and left: « Ton plan commencé » opens it as it was; signing out leaves nothing of it (T14)", async () => {
  await open(planPage(TV_FAMILY.id));
  await type("create-plan-price", "90000");
  await act(() => {
    void testRouter.navigate("/plans-d-achat/creer");
  });
  await settle();
  await press("create-plan-resume");
  expect(price()).toBe("90 000");
  await settle(1_500);
  expect(phoneText("tag-ben")).toContain("buying-draft");
  await act(() => {
    void testRouter.navigate("/moi");
  });
  await settle();
  await press("me-sign-out");
  await settle(2_000);
  expect((await AsyncStorage.getItem(CACHE_KEY)) ?? "").not.toContain("buying-draft");
  expect(queryClient.getQueryData(keys.buyingDraft())).toBeUndefined();
});

test("a guest fills it, signs in at the button, finds it as it was, and presses again under their name (T19)", async () => {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: planPage(TV_FAMILY.id) });
  await settle();
  expect(screen.getByTestId("create-plan-seen")).toHaveTextContent(/Ton prénom, ce prix et ces zones/u);
  await type("create-plan-price", "90000");
  await press("create-plan-condition-used");
  await publish();
  expect(screen).toHavePathname("/connexion");
  await type("signin-phone", "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle(1_000);
  // A new person has neither a name nor Mes zones yet: asked over the page, their choices as a guest proposed (B03).
  expect(screen).toHavePathname("/preferences");
  expect(creates()).toEqual([]);
  await type("prefs-name-field", "Ben");
  await press("prefs-continue");
  await press("prefs-restored-continue");
  await press("prefs-skip");
  expect(screen).toHavePathname("/plans-d-achat/creer/plan");
  expect(price()).toBe("90 000");
  expect(screen.getByTestId("create-plan-seen")).toHaveTextContent(/Plan lancé par Ben/u);
  await publish();
  expect(creates()[0]?.body).toMatchObject({ condition: "used", desired_xof: 90_000, zone_ids: [gounghin.id] });
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
});

test("the place a sign-in comes back to is this page alone", () => {
  expect(destinationOf(planPage("prd_1", true))).toBe(planPage("prd_1", true));
  for (const other of [
    planPage("prd_1"),
    `${planPage("prd_1", true)}&x=1`,
    "/plans-d-achat/creer/plan?produit=a/b&mien=1",
  ])
    expect(destinationOf(other)).toBe("/accueil");
});

test("nothing found: proposed to Mon Bro, apart from Trouve-moi ça's search (T66)", async () => {
  await open("/plans-d-achat/creer");
  await type("create-plan-words", "zzz");
  await press("create-plan-words-search");
  expect(screen.getByTestId("create-plan-none")).toBeTruthy();
  await press("create-plan-suggest");
  expect(screen).toHavePathname("/plans-d-achat/creer/proposer");
  expect(screen.getByDisplayValue("zzz")).toBeTruthy();
  expect(screen.getAllByText(tb("buying.title")).length).toBeGreaterThan(0);
  expect(screen.queryByText(tb("find.title"))).toBeNull();
  // A number in it is said first, under the same name (T14).
  await type("suggest-details", "Appelle-moi au 70 12 34 56.");
  await press("suggest-send");
  expect(screen.getByTestId("suggest-contact")).toBeTruthy();
  expect(screen.getAllByText(tb("buying.title")).length).toBeGreaterThan(0);
  await press("suggest-contact-edit");
  await type("suggest-details", "");
  // No answer: the same suggestion goes again, under its key (T54).
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-send");
  expect(screen.getByTestId("suggest-lost")).toBeTruthy();
  await press("suggest-retry");
  const proposed = sent("POST", "/v1/catalog/suggestions");
  expect(proposed.map((one) => one.body)).toEqual([1, 2].map(() => ({ product_name: "zzz", feature: "buying_plans" })));
  expect(proposed[1]?.headers["Idempotency-Key"]).toBe(proposed[0]?.headers["Idempotency-Key"]);
  // Sent: no search to publish afterwards, and none a shop could have received.
  expect(screen.getByTestId("suggest-sent")).toBeTruthy();
  for (const word of ["suggest.sent.after", "suggest.sent.nothing"] as const)
    expect(screen.queryByText(tb(word))).toBeNull();
  // In Recherches, in a part of its own: neither a search's nor Le Prix du Jour's.
  await press("suggest-sent-see");
  expect(screen.getByTestId("searches-planned")).toHaveTextContent(tb("searches.planned"));
  for (const other of ["searches-drafts", "searches-proposed"]) expect(screen.queryByTestId(other)).toBeNull();
  await press("suggestion-sug_1-open");
  expect(screen.getByText(tb("suggest.plans.submitted"))).toBeTruthy();
  expect(screen.queryByText(tb("suggest.view.reviewBody"))).toBeNull();
});

test("once in the catalogue, the product opens its Plan d'achat, and never Trouve-moi ça's search or draft (T64, T66)", async () => {
  await saveDraft("tag-ben", { words: "une moto", chosen: null, keptAt: new Date().toISOString() });
  const before = await AsyncStorage.getItem(FIND_DRAFT);
  expect(before).toContain("une moto");
  suggested({ feature: "buying_plans", status: "resolved", entry: { ...HISENSE }, decided_at: world.intentTime });
  const added = "/trouve-moi-ca/suggestion/sug_1";
  await open("/recherches");
  expect(screen.getByText(tb("suggest.plans.resolved"))).toBeTruthy();
  await open(added);
  for (const word of ["suggest.view.addedBody", "suggest.view.addedAsk"] as const)
    expect(screen.queryByText(tb(word))).toBeNull();
  expect(screen.getByTestId("suggestion-resume")).toHaveTextContent("Créer un Plan d’achat");
  await press("suggestion-resume");
  expect(screen).toHavePathname("/plans-d-achat/creer/plan");
  expect(screen).toHaveSearchParams({ produit: HISENSE.id });
  await open(added);
  await press("suggestion-not-mine");
  expect(screen).toHavePathname("/plans-d-achat/creer");
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBe(before);
});

test("Mon Bro's question and its refusal speak of no search either; refused, the way on is a plan's product (T66)", async () => {
  const asked = { kind: "request" as const, message: "Quelle taille ?", at: world.intentTime };
  suggested({ feature: "buying_plans", status: "needs_information", exchanges: [asked] });
  suggested({ feature: "buying_plans", status: "rejected", reason: "Pas vendu ici.", decided_at: world.intentTime });
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Appelle-moi au 70 12 34 56.");
  await press("suggestion-answer-send");
  expect(screen.getByTestId("suggestion-contact")).toBeTruthy();
  expect(screen.getAllByText(tb("buying.title")).length).toBeGreaterThan(0);
  await open("/trouve-moi-ca/suggestion/sug_2");
  expect(screen.queryByText(tb("suggest.view.rejectedBody"))).toBeNull();
  await press("suggestion-search");
  expect(screen).toHavePathname("/plans-d-achat/creer");
});

test("« Fermer mon plan »: asked once, closed for good, its offers left alone (P06)", async () => {
  const own = wanted({ role: "creator" });
  await open(`/plans-d-achat/${own.id}`);
  await press("buying-plan-leave");
  expect(screen.getByTestId("buying-plan-leave-ask")).toHaveTextContent(/Les offres déjà faites par des boutiques/u);
  reply(`POST /v1/buying-plans/${own.id}/closure`, lost);
  await press("buying-plan-leave-confirm");
  expect(screen.getByTestId("buying-plan-leave-notice")).toHaveTextContent(tb("buying.close.lost"));
  await press("buying-plan-leave");
  await press("buying-plan-leave-confirm");
  const closes = sent("POST", `/v1/buying-plans/${own.id}/closure`);
  expect(closes).toHaveLength(2);
  expect(closes[0]?.key).toBe(closes[1]?.key);
  expect(screen.getByTestId("buying-plan-status")).toHaveTextContent(/Plan fermé/u);
  expect(screen.queryByTestId("buying-plan-leave")).toBeNull();
});

test("« Partager »: the product and its public page, never a price or a name (T12, T28)", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction", activityType: undefined });
  const tv = wanted();
  const own = wanted({ role: "creator" });
  await open(`/plans-d-achat/${tv.id}`);
  await press("buying-plan-share");
  const message = (share.mock.calls[0]?.[0] as { message: string }).message;
  expect(message).toContain(`/plan-achat/${tv.id}`);
  expect(message).toContain("Téléviseur 43 pouces");
  expect(message).not.toMatch(/110|Ben/u);
  await act(() => {
    void testRouter.navigate(`/plans-d-achat/${own.id}`);
  });
  await settle();
  expect(screen.getAllByTestId("buying-plan-share").at(-1)).toHaveTextContent("Partager mon plan");
});

test("« Signaler »: a reason, sent once; its creator has none of it, and a guest signs in first (spec §19)", async () => {
  const tv = wanted();
  const own = wanted({ role: "creator" });
  await open(`/plans-d-achat/${tv.id}`);
  await press("buying-plan-report");
  await press("buying-plan-report-reason-spam");
  await press("buying-plan-report-send");
  expect(sent("POST", `/v1/buying-plans/${tv.id}/reports`).map(({ body }) => body)).toEqual([{ reason: "spam" }]);
  expect(screen.getByTestId("buying-plan-reported")).toHaveTextContent(tb("buying.report.done"));
  await act(() => {
    void testRouter.replace(`/plans-d-achat/${own.id}`);
  });
  await settle();
  expect(screen.queryByTestId("buying-plan-report")).toBeNull();
});

test("the session ended by the server while it's being written: nothing of it is shown or kept (T14)", async () => {
  await open(planPage(TV_FAMILY.id));
  await type("create-plan-price", "90000");
  const held = await appTokens.read();
  await act(async () => {
    if (held) await appTokens.ended(held);
  });
  await settle();
  expect(SecureStore.__items.has("mb.session")).toBe(false);
  expect(queryClient.getQueryData(keys.buyingDraft()) ?? null).toBeNull();
  expect(screen.queryByDisplayValue(/90/u)).toBeNull();
});

/** A guest presses « Publier », then signs in. */
async function asGuest() {
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: planPage(TV_FAMILY.id) });
  await settle();
  await type("create-plan-price", "90000");
  await publish();
}
async function signIn() {
  await type("signin-phone", "70123427");
  await press("signin-number-submit");
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await press("signin-code-submit");
  await settle(1_000);
}

test("their city left unsaid: « Publier » asks for it first, and nothing is sent (T18)", async () => {
  await asGuest();
  await signIn();
  await act(() => {
    void testRouter.back();
  });
  await settle();
  if (screen.queryByTestId("create-plan") === null) throw new Error("not back on the page");
  await type("create-plan-name", "Ben");
  await publish();
  expect(screen).toHavePathname("/preferences");
  expect(creates()).toEqual([]);
});

test("what a guest wrote goes through the sign-in « Publier » opened alone (T19)", async () => {
  await asGuest();
  await act(() => {
    void testRouter.navigate("/connexion?next=%2Fmoi");
  });
  await settle();
  world.profile = { ...ben(), zones: [gounghin] };
  await signIn();
  await act(() => {
    void testRouter.navigate("/plans-d-achat/creer");
  });
  await settle();
  expect(screen.getByTestId("create-plan-find")).toBeTruthy();
  expect(screen.queryByTestId("create-plan-resume")).toBeNull();
});

test("no zone yet: chosen from the page, the plans already there are said (ai §9.2)", async () => {
  const near = wanted({ entryId: TV_FAMILY.id });
  await open(planPage(TV_FAMILY.id), []);
  expect(screen.queryByTestId("create-plan-also")).toBeNull();
  world.profile = { ...ben(), zones: [gounghin] };
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.me() });
  });
  await settle();
  await press("create-plan-also");
  expect(screen).toHavePathname(`/plans-d-achat/${near.id}`);
});

test("those already shown aren't said again on the page", async () => {
  wanted({ entryId: TV_FAMILY.id });
  await open(planPage(TV_FAMILY.id));
  await press("create-plan-mine");
  expect(screen.getByTestId("create-plan")).toBeTruthy();
  expect(screen.queryByTestId("create-plan-also")).toBeNull();
});

test("a profile that can't be read: said, with another try", async () => {
  const read = [1, 2, 3, 4, 5, 6].map(() => refusal(503, "INTERNAL"));
  world.replies.set("GET /v1/me", read);
  await open(planPage(TV_FAMILY.id));
  await settle(20_000);
  expect(screen.queryByTestId("create-plan")).toBeNull();
  expect(screen.getByTestId("create-plan-waiting")).toBeTruthy();
  world.replies.delete("GET /v1/me");
  await fireEvent.press(screen.getByText(tb("prefs.retry")));
  await settle(1_000);
  expect(screen.getByTestId("create-plan")).toBeTruthy();
});

test("while it's published nothing else opens, and two presses are one", async () => {
  await open(planPage(TV_FAMILY.id));
  await type("create-plan-price", "90000");
  let answer: () => void = () => undefined;
  reply(
    "POST /v1/buying-plans",
    (next) =>
      new Promise<Response>((resolve) => {
        answer = () => {
          resolve(next());
        };
      }),
  );
  const button = screen.getByTestId("create-plan-publish");
  await act(() => {
    void fireEvent.press(button);
    void fireEvent.press(button);
  });
  await settle();
  expect(creates()).toHaveLength(1);
  await press("create-plan-zones");
  await press("create-plan-change");
  expect(screen).toHavePathname("/plans-d-achat/creer/plan");
  await act(() => {
    answer();
  });
  await settle();
  expect(screen).toHavePathname("/plans-d-achat/pa_1");
});

test("« Ton plan commencé » isn't offered while they have a plan for that product (FQ179)", async () => {
  await open(planPage(TV_FAMILY.id, true));
  await type("create-plan-price", "90000");
  reply("POST /v1/buying-plans", (next) => {
    next();
    return lost();
  });
  await publish();
  await act(() => {
    void testRouter.navigate("/plans-d-achat/creer");
  });
  await settle();
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["my-buying-plans"] });
  });
  await settle();
  expect(screen.queryByTestId("create-plan-resume")).toBeNull();
});
