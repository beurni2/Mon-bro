// B06 · the composer as a buyer uses it (docs/plans/stage-2-app-requests.md, part 4b), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - the entry the draft names is read again, then its category's schema; what the product fixes is
//   drawn fixed, every other attribute "Je ne sais pas" until the buyer picks; "Obligatoire" only on
//   a family;
// - "Continuer vers les zones" refuses an empty budget or description, a decimal amount and a
//   required attribute left unanswered, the first refused taking the focus on each press, and sends
//   nothing to any shop; the budget is in no request at all (T8);
// - the draft keeps every field across a restart, per account, kept half a second after a change
//   and at once on Android's Back;
// - the photo: one `POST /v1/me/uploads`, its file put at the signed URL alone, the picked copy
//   deleted once the server has it; what's typed while it's sent stays when it arrives, and one that
//   arrives after leaving isn't kept; a failed send keeps the other fields and goes again under the
//   same key; one still checked says so; an upload the server no longer has asks for the photo
//   again; a guest adds none;
// - "Reprends ta recherche" resumes or deletes the draft; a product no longer in the catalog says so.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatAmount } from "@monbro/domain/format";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { TextInput } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { SAVE_MS } from "../src/requests/ComposeFlow.tsx";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import type { Terms } from "../src/requests/terms.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  checked,
  HISENSE,
  installFakeApi,
  pressBack,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  TV_FAMILY,
  TV_SCHEMA,
  world,
} from "./fake-api.ts";
import { filesLeft, nextPhoto } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each pick its own key, as on a phone.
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

const TAG = "tag-ben";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = ben();
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

const recently = () => new Date(Date.now() - 60_000).toISOString();
const family = { kind: "family" as const, id: TV_FAMILY.id, title: TV_FAMILY.title, version: 1 };
const terms = (more: Partial<Terms> = {}): Terms => ({
  entryId: TV_FAMILY.id,
  answers: {},
  condition: "new",
  quantity: "1",
  warranty: "not_needed",
  alternatives: true,
  description: "Un téléviseur pour le salon.",
  budget: "150000",
  budgetFor: "1",
  photoId: null,
  ...more,
});

async function openWith(draft: Partial<FindDraft> = {}, url = "/trouve-moi-ca/composer", tag = TAG) {
  await saveDraft(tag, { words: "smart tv", chosen: family, keptAt: recently(), ...draft });
  await renderRouter(app, { initialUrl: url });
  await settle();
}

const kept = async () => {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  return raw === null ? null : (JSON.parse(raw) as { tag: string; draft: FindDraft });
};

/** Every request the app sent, but the composer's reads, the buyer's own photo and profile, and
 * B07's count (a read that names no shop and reaches none, without the budget): a request, a quote
 * or an offer is none. */
const shopFacing = () =>
  world.calls.filter(
    (call) =>
      call.path !== "/v1/intent-previews" &&
      !call.path.startsWith("/v1/catalog/entries/") &&
      !call.path.startsWith("/v1/categories/") &&
      !call.path.startsWith("/v1/me/uploads") &&
      !(call.method === "GET" && call.path === "/v1/me") &&
      call.host !== STORAGE,
  );

/** The upload the worker has now accepted. */
const readyNow = (id: string) => {
  const upload = world.uploads.get(id);
  if (upload) upload.status = "ready";
};

/** The inputs asked for the focus since `focus` was cleared, by their testID (React Native's
 * TextInput mock keeps `focus` as a mock on its prototype; each call's `this` is the input). */
const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
const focused = () => focus.mock.contexts.map((input) => (input as { props: { testID?: string } }).props.testID);

test("a family's composer: what it fixes, each other attribute a preference, the defaults of F06", async () => {
  signIn();
  await openWith();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(sent("GET", `/v1/catalog/entries/${TV_FAMILY.id}`)).toHaveLength(1);
  expect(sent("GET", "/v1/categories/cat_tv/schema")).toHaveLength(1);
  const features = within(screen.getByTestId("compose-features"));
  expect(features.getByLabelText(`Écran, ${tb("compose.fixed", { value: "43 pouces" })}`)).toBeTruthy();
  expect(features.getByLabelText(`${tb("compose.brand")}, ${tb("compose.allBrands")}`)).toBeTruthy();
  // A feature the family requires: ticked, held.
  const smart = screen.getByTestId("compose-fixed-smart_tv");
  expect(smart.props.accessibilityState).toEqual({ checked: true, disabled: true });
  expect(within(smart).getByText(tb("compose.required", { label: "Smart TV" }))).toBeTruthy();
  // « Marque · Toutes marques » first, then the values the family fixes, then its features (F07).
  const order = JSON.stringify(screen.toJSON());
  expect(order.indexOf('"compose-brand"')).toBeGreaterThan(-1);
  expect(order.indexOf('"compose-brand"')).toBeLessThan(order.indexOf('"compose-fixed-ecran_pouces"'));
  expect(order.indexOf('"compose-fixed-ecran_pouces"')).toBeLessThan(order.indexOf('"compose-fixed-smart_tv"'));
  // The schema's other attributes: "Je ne sais pas" first and chosen; no feature the family fixes.
  expect(screen.queryByTestId("compose-open-smart_tv")).toBeNull();
  expect(screen.getByText(tb("compose.preference", { label: "Résolution" }))).toBeTruthy();
  expect(checked("compose-open-resolution-unknown")).toBe(true);
  expect(screen.getByTestId("compose-open-resolution-hint").props.children).toBe(tb("compose.unknownHint"));
  expect(screen.queryByTestId("compose-open-resolution-required")).toBeNull();
  expect(checked("compose-condition-new")).toBe(true);
  expect(screen.getByTestId("compose-condition-either")).toBeTruthy();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("1");
  expect(checked("compose-alternatives-yes")).toBe(true);
  expect(screen.getByText(tb("compose.budgetPrivate"))).toBeTruthy();
  expect(screen.getByTestId("compose-photo-add")).toBeTruthy();
  // Each question in its card, as handoff 4's part 3 draws them (F05): Garantie minimale as radio
  // rows, and the budget in its private card.
  expect(checked("compose-warranty-not_needed")).toBe(true);
  expect(within(screen.getByTestId("compose-warranty")).getByText(tb("compose.warrantyHint"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("compose-warranty-required"));
  expect(checked("compose-warranty-required")).toBe(true);
  expect(checked("compose-warranty-not_needed")).toBe(false);
  expect(within(screen.getByTestId("compose-warranty")).getByText(tb("compose.warrantyRequired"))).toBeTruthy();
  const budget = within(screen.getByTestId("compose-budget-private"));
  expect(budget.getByText(tb("publish.onlyYou"))).toBeTruthy();
  expect(budget.getByTestId("compose-budget")).toBeTruthy();
  expect(budget.getByText(tb("compose.budgetPrivate"))).toBeTruthy();
  expect(shopFacing()).toEqual([]);
});

test("a value picked is a preference until marked Obligatoire, and Je ne sais pas takes it back", async () => {
  signIn();
  await openWith();
  await fireEvent.press(await screen.findByTestId("compose-open-resolution-uhd_4k"));
  expect(screen.getByTestId("compose-open-resolution-hint").props.children).toBe(tb("compose.preferredHint"));
  await fireEvent.press(screen.getByTestId("compose-open-resolution-required"));
  expect(screen.getByText(tb("compose.required", { label: "Résolution" }))).toBeTruthy();
  expect(screen.getByTestId("compose-open-resolution-hint").props.children).toBe(tb("compose.requiredHint"));
  await settle();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SAVE_MS);
  });
  expect((await kept())?.draft.terms?.answers).toEqual({ resolution: { value: "uhd_4k", required: true } });
  await fireEvent.press(screen.getByTestId("compose-open-resolution-unknown"));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SAVE_MS);
  });
  expect((await kept())?.draft.terms?.answers).toEqual({});
  expect(screen.queryByTestId("compose-open-resolution-required")).toBeNull();
});

test("a model: its brand and what it states fixed, preferences only, the conditions it allows", async () => {
  signIn();
  world.entries = world.entries.map((one) => (one.id === HISENSE.id ? { ...one, conditions: ["new"] } : one));
  await openWith({ chosen: { kind: "variant", id: HISENSE.id, title: HISENSE.title } });
  expect(await screen.findByTestId("compose")).toBeTruthy();
  const features = within(screen.getByTestId("compose-features"));
  // Each value the model states under its label, with « Fixée par le produit » (handoff 4's part 3 F07).
  expect(features.getByLabelText(`${tb("compose.brand")}, ${tb("compose.fixed", { value: "Hisense" })}`)).toBeTruthy();
  expect(features.getByLabelText(`Smart TV, ${tb("compose.fixed", { value: "Oui" })}`)).toBeTruthy();
  expect(features.getAllByText(tb("compose.fixedTag")).length).toBeGreaterThanOrEqual(2);
  await fireEvent.press(screen.getByTestId("compose-open-resolution-full_hd"));
  expect(screen.queryByTestId("compose-open-resolution-required")).toBeNull();
  expect(screen.getByTestId("compose-condition-new")).toBeTruthy();
  expect(screen.queryByTestId("compose-condition-used")).toBeNull();
  expect(screen.queryByTestId("compose-condition-either")).toBeNull();
});

test("Continuer vers les zones refuses an empty budget and description, focusing the first, then opens B07 and sends nothing", async () => {
  signIn();
  await openWith({ terms: terms({ description: "", budget: "" }) });
  focus.mockClear();
  await fireEvent.press(await screen.findByTestId("compose-next"));
  await settle();
  expect(screen.getByText(tb("compose.descriptionError"))).toBeTruthy();
  expect(screen.getByText(tb("compose.budgetZero"))).toBeTruthy();
  expect(screen.getByTestId("compose")).toBeTruthy();
  // The first refused takes the focus, and on the next press the next one does.
  expect(focused()).toEqual(["compose-description"]);
  focus.mockClear();
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Un téléviseur.");
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect(focused()).toEqual(["compose-budget"]);
  // A decimal amount is refused as such, never joined to the whole part.
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "150 000,50 F CFA");
  expect(screen.getByTestId("compose-budget").props.value).toBe("150\u202f000,50");
  focus.mockClear();
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect(screen.getByText(tb("compose.budgetWhole", { currency: formatAmount(0).replace(/^0\s/u, "") }))).toBeTruthy();
  expect(focused()).toEqual(["compose-budget"]);
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Pour le salon.");
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "150 000");
  expect(screen.getByTestId("compose-budget").props.value).toBe("150\u202f000");
  expect(screen.queryByText(tb("compose.budgetZero"))).toBeNull();
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  // Part 4c: B07's zones, signed in (tests/publish.test.tsx).
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  expect((await kept())?.draft.terms).toMatchObject({ description: "Pour le salon.", budget: "150000" });
  expect(shopFacing().filter((call) => call.method !== "GET")).toEqual([]);
  // The budget is in no request the app sent (T8).
  expect(JSON.stringify(world.calls)).not.toContain("150000");
});

test("the budget follows its quantity only in words: Le montant ne change pas automatiquement (F08)", async () => {
  signIn();
  await openWith({ terms: terms() });
  expect(await screen.findByText(tb("compose.budgetForOne"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  const unchanged = `${tb("compose.budgetFor", { count: 2 })} ${tb("compose.budgetUnchanged")}`;
  expect(screen.getByText(unchanged)).toBeTruthy();
  // Still said once the draft is kept, and after a restart.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SAVE_MS * 3);
  });
  expect(screen.getByText(unchanged)).toBeTruthy();
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/composer" });
  await settle();
  expect(await screen.findByText(unchanged)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "300000");
  expect(screen.getByText(tb("compose.budgetFor", { count: 2 }))).toBeTruthy();
  // A count that can't be one has no line; a thousand is written "1 000".
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "");
  expect(screen.queryByText(/articles? au total/u)).toBeNull();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "1000");
  // The matcher reads every space as one: the narrow no-break space is checked on the text itself.
  expect(screen.getByText(/^Pour 1\s000 articles au total\./u).props.children).toContain("1\u202f000");
});

test("a family's required attribute it doesn't state is asked, with no Je ne sais pas, before going on", async () => {
  signIn();
  world.families = world.families.map((one) => ({
    ...one,
    attributes: one.attributes.filter((attribute) => attribute.key !== "ecran_pouces"),
  }));
  await openWith({ terms: terms() });
  const size = await screen.findByTestId("compose-open-ecran_pouces-value");
  expect(screen.queryByTestId("compose-fixed-ecran_pouces")).toBeNull();
  expect(screen.queryByTestId("compose-open-ecran_pouces-required")).toBeNull();
  expect(within(screen.getByTestId("compose-open-ecran_pouces")).getByText(/· obligatoire$/u)).toBeTruthy();
  // Asked first, before Tes caractéristiques (handoff 4's part 3 F06).
  const tree = JSON.stringify(screen.toJSON());
  expect(tree.indexOf('"compose-open-ecran_pouces"')).toBeGreaterThan(-1);
  expect(tree.indexOf('"compose-open-ecran_pouces"')).toBeLessThan(tree.indexOf('"compose-features"'));
  expect(tree.indexOf('"compose-open-resolution"')).toBeGreaterThan(tree.indexOf('"compose-features"'));
  focus.mockClear();
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect(screen.getByText(tb("compose.numberNeeded"))).toBeTruthy();
  expect(focused()).toEqual(["compose-open-ecran_pouces-value"]);
  expect(screen.getByTestId("compose")).toBeTruthy();
  await fireEvent.changeText(size, "50");
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  expect((await kept())?.draft.terms?.answers).toEqual({ ecran_pouces: { value: "50", required: false } });
});

test("the first refused takes the focus in the screen's order: a required value asked first, before a preference's number", async () => {
  signIn();
  world.families = world.families.map((one) => ({
    ...one,
    attributes: one.attributes.filter((attribute) => attribute.key !== "ecran_pouces"),
  }));
  // The schema lists the weight before the size, which the screen asks first.
  world.schemas = { cat_tv: { ...TV_SCHEMA, attributes: [...TV_SCHEMA.attributes].reverse() } };
  await openWith({ terms: terms() });
  await fireEvent.changeText(await screen.findByTestId("compose-open-poids-value"), "lourd");
  focus.mockClear();
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect(screen.getByText(tb("compose.numberInvalid"))).toBeTruthy();
  expect(screen.getByText(tb("compose.numberNeeded"))).toBeTruthy();
  expect(focused()).toEqual(["compose-open-ecran_pouces-value"]);
});

test("an answer the category's schema no longer takes is Je ne sais pas again", async () => {
  signIn();
  await openWith({ terms: terms({ answers: { resolution: { value: "8k", required: true } } }) });
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(checked("compose-open-resolution-unknown")).toBe(true);
  expect(screen.queryByTestId("compose-open-resolution-required")).toBeNull();
  expect(screen.getByTestId("compose-open-resolution-hint").props.children).toBe(tb("compose.unknownHint"));
});

test("the draft keeps every field across a restart, for this account alone", async () => {
  signIn();
  await openWith();
  await fireEvent.changeText(await screen.findByTestId("compose-quantity"), "3");
  await fireEvent.press(screen.getByTestId("compose-condition-used"));
  await fireEvent.press(screen.getByTestId("compose-alternatives-no"));
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Trois écrans pour la boutique.");
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "400000");
  await fireEvent.changeText(screen.getByTestId("compose-open-poids-value"), "9,5");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SAVE_MS);
  });
  const draft = (await kept())?.draft;
  expect(draft?.terms).toEqual({
    entryId: TV_FAMILY.id,
    answers: { poids: { value: "9,5", required: false } },
    condition: "used",
    quantity: "3",
    warranty: "not_needed",
    alternatives: false,
    description: "Trois écrans pour la boutique.",
    budget: "400000",
    budgetFor: "3",
    photoId: null,
  });
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/composer" });
  await settle();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("3");
  expect(checked("compose-condition-used")).toBe(true);
  expect(screen.getByTestId("compose-budget").props.value).toBe("400\u202f000");
  expect(screen.getByTestId("compose-open-poids-value").props.value).toBe("9,5");
  // Another account's draft is never read: it's deleted.
  queryClient.clear();
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-other" }));
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/composer" });
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
});

test("Android's Back keeps the draft at once, before the pause", async () => {
  signIn();
  await saveDraft(TAG, { words: "smart tv", chosen: family, keptAt: recently() });
  await renderRouter(app, { initialUrl: "/accueil" });
  await act(() => {
    navigation.push("/trouve-moi-ca/composer");
  });
  await settle();
  await fireEvent.changeText(await screen.findByTestId("compose-budget"), "90000");
  expect(await pressBack()).toBe(true);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10);
  });
  expect((await kept())?.draft.terms?.budget).toBe("90000");
});

test("the photo goes to the signed URL alone, its copy deleted once the server has it, kept by its id", async () => {
  signIn();
  await openWith({ terms: terms() });
  const uri = nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(await screen.findByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  const created = sent("POST", "/v1/me/uploads");
  expect(created).toHaveLength(1);
  expect(created[0]?.body).toEqual({ purpose: "request_photo", content_type: "image/jpeg", byte_size: 240_000 });
  const puts = world.calls.filter((call) => call.host === STORAGE);
  expect(puts).toHaveLength(1);
  expect(puts[0]?.headers).not.toHaveProperty("Authorization");
  expect(filesLeft()).not.toContain(uri);
  await settle();
  expect((await kept())?.draft.terms?.photoId).toBe("upl_1");
  // Removed: the draft no longer names it.
  await fireEvent.press(screen.getByTestId("compose-photo-remove"));
  await settle();
  expect((await kept())?.draft.terms?.photoId).toBeNull();
  expect(screen.getByTestId("compose-photo-add")).toBeTruthy();
});

test("what's typed while the photo is sent stays when it arrives; one arriving after leaving isn't kept", async () => {
  signIn();
  await saveDraft(TAG, { words: "smart tv", chosen: family, keptAt: recently(), terms: terms() });
  await renderRouter(app, { initialUrl: "/accueil" });
  await act(() => {
    navigation.push("/trouve-moi-ca/composer");
  });
  await settle();
  nextPhoto({ name: "tele.jpg" });
  world.verdicts = ["processing"];
  await fireEvent.press(await screen.findByTestId("compose-photo-add"));
  await settle();
  expect(screen.getByTestId("compose-photo-sending")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "90000");
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Pour la chambre.");
  readyNow("upl_1");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_500);
  });
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  expect(screen.getByTestId("compose-budget").props.value).toBe("90\u202f000");
  expect((await kept())?.draft.terms).toMatchObject({
    budget: "90000",
    description: "Pour la chambre.",
    photoId: "upl_1",
  });

  // Leaving while another is sent: the draft as left stands, the late photo isn't kept.
  await fireEvent.press(screen.getByTestId("compose-photo-remove"));
  nextPhoto({ name: "autre.jpg" });
  world.verdicts = ["processing"];
  await fireEvent.press(screen.getByTestId("compose-photo-add"));
  await settle();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "80000");
  expect(await pressBack()).toBe(true);
  await settle();
  readyNow("upl_2");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_500);
  });
  expect((await kept())?.draft.terms).toMatchObject({ budget: "80000", photoId: null });
  expect(filesLeft()).toEqual([]);
});

test("a photo still being checked says so, keeps Continuer open, and Réessayer asks again", async () => {
  signIn();
  await openWith({ terms: terms() });
  nextPhoto({ name: "tele.jpg" });
  world.verdicts = ["processing"];
  await fireEvent.press(await screen.findByTestId("compose-photo-add"));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(65_000);
  });
  expect(await screen.findByTestId("compose-photo-checking")).toBeTruthy();
  expect(screen.getByTestId("compose-next").props.accessibilityState).toMatchObject({ disabled: false });
  readyNow("upl_1");
  await fireEvent.press(screen.getByTestId("compose-photo-retry"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  expect(sent("POST", "/v1/me/uploads")).toHaveLength(1);
});

test("a photo that couldn't be sent keeps the other fields, and goes again under the same key", async () => {
  signIn();
  await openWith({ terms: terms() });
  const uri = nextPhoto({ name: "tele.jpg" });
  reply(`PUT ${STORAGE}`, new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-failed")).toBeTruthy();
  expect(screen.getByText(tb("compose.photoFailedBody"))).toBeTruthy();
  expect(filesLeft()).toContain(uri);
  expect(screen.getByTestId("compose-budget").props.value).toBe("150\u202f000");
  await fireEvent.press(screen.getByTestId("compose-photo-retry"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  expect(filesLeft()).not.toContain(uri);
  const keys = sent("POST", "/v1/me/uploads").map((call) => call.key);
  expect(new Set(keys).size).toBe(1);
});

test("a refused photo says why and its copy goes; leaving deletes an unsent copy", async () => {
  signIn();
  await saveDraft(TAG, { words: "smart tv", chosen: family, keptAt: recently(), terms: terms() });
  await renderRouter(app, { initialUrl: "/accueil" });
  await act(() => {
    navigation.push("/trouve-moi-ca/composer");
  });
  await settle();
  world.verdicts = ["size"];
  const first = nextPhoto({ name: "lourde.jpg" });
  await fireEvent.press(await screen.findByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByText(tb("compose.photoErrors.size"))).toBeTruthy();
  expect(filesLeft()).not.toContain(first);
  const second = nextPhoto({ name: "tele.jpg" });
  reply(`PUT ${STORAGE}`, new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("compose-photo-add"));
  await settle();
  expect(filesLeft()).toContain(second);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(filesLeft()).not.toContain(second);
});

test("a draft's photo the server no longer has asks for it again; a guest adds none", async () => {
  signIn();
  await openWith({ terms: terms({ photoId: "upl_9" }) });
  expect(await screen.findByTestId("compose-photo-gone")).toBeTruthy();
  expect(sent("GET", "/v1/me/uploads/upl_9")).toHaveLength(1);
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  expect((await kept())?.draft.terms?.photoId).toBeNull();

  queryClient.clear();
  SecureStore.__items.clear();
  await openWith({ terms: terms() }, "/trouve-moi-ca/composer", "guest");
  expect(await screen.findByTestId("compose-photo-guest")).toBeTruthy();
  expect(screen.queryByTestId("compose-photo-add")).toBeNull();
});

test("Reprends ta recherche: the draft unseen by any shop, resumed or deleted", async () => {
  signIn();
  await openWith({ terms: terms() }, "/trouve-moi-ca/composer?reprendre=1");
  expect(await screen.findByTestId("compose-resume")).toBeTruthy();
  expect(screen.getByText(tb("compose.noShop"))).toBeTruthy();
  expect(screen.getByLabelText(`${tb("compose.privateBudget")}, ${formatAmount(150_000)}`)).toBeTruthy();
  // Nothing read before the buyer goes on: the draft is on the phone.
  expect(world.calls).toEqual([]);
  await fireEvent.press(screen.getByTestId("compose-continue"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();

  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/composer?reprendre=1" });
  await settle();
  await fireEvent.press(await screen.findByTestId("compose-delete"));
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBeNull();
});

test("deleting a guided draft discards its session once, under a key, and never retries (ai §13)", async () => {
  signIn();
  await openWith({ terms: terms(), guidance: { id: "aig_kept", version: 3 } }, "/trouve-moi-ca/composer?reprendre=1");
  reply("POST /v1/intent-guidance/aig_kept/discard", new TypeError("Network request failed"));
  await fireEvent.press(await screen.findByTestId("compose-delete"));
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  const discards = world.calls.filter((call) => call.path === "/v1/intent-guidance/aig_kept/discard");
  expect(discards).toHaveLength(1);
  expect(discards[0]?.method).toBe("POST");
  expect(discards[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  await settle();
  expect(world.calls.filter((call) => call.path === "/v1/intent-guidance/aig_kept/discard")).toHaveLength(1);
});

test("a product no longer in the catalog says so, and Changer de produit opens the search", async () => {
  signIn();
  world.families = world.families.map((one) => ({ ...one, status: "archived" }));
  await openWith({ terms: terms() });
  expect(await screen.findByTestId("compose-gone")).toBeTruthy();
  expect(sent("GET", "/v1/categories/cat_tv/schema")).toHaveLength(0);
  await fireEvent.press(screen.getByTestId("compose-change"));
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  // The draft and its fields are kept for the next product.
  expect((await kept())?.draft.terms?.budget).toBe("150000");
});
