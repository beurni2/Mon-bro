// B07 · publishing a request as a buyer does it (docs/plans/stage-2-app-requests.md, part 4c), over
// Expo Router's testing library and the fake API in tests/fake-api.ts:
// - Mes zones are listed fixed, a zone is added to this request only and kept in the draft, never
//   in Mes zones (T17); the count is read again with it, naming no branch (T65, T73), and never
//   carries the budget (T8);
// - none eligible shows F16 and offers no way to publish; nothing is sent (ai §7.2);
// - "Publier ma recherche" sends the request once, its budget only there, under one key across its
//   retries (T54); the draft goes on success alone; a retry's answer reads as Envoi en double;
// - a phone number or an email in the description warns first (T14), and "Publier tel quel" sends
//   the same body under the same key;
// - NO_ELIGIBLE_BRANCH, ZONE_NOT_ACTIVE, MEDIA_NOT_READY and a catalog that moved on publish nothing
//   and say what to do;
// - a guest signs in from B06 and lands on B07 with the draft carried, marked, within its time; an
//   unmarked guest's draft is never carried;
// - nothing of a request but its list's whitelisted fields reaches the phone's storage.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatAmount } from "@monbro/domain/format";
import { dehydrate } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import type { Terms } from "../src/requests/terms.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  checked,
  gounghin,
  installFakeApi,
  ouaga2000,
  patteDoie,
  pissy,
  pressBack,
  removeFakeApi,
  reply,
  sent,
  session,
  signInThroughB02,
  TV_FAMILY,
  world,
  ZONES,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each command its own key, as on a phone.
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

async function openWith(draft: Partial<FindDraft> = {}, url = "/trouve-moi-ca/zones", tag = TAG) {
  await saveDraft(tag, { words: "smart tv", chosen: family, keptAt: recently(), terms: terms(), ...draft });
  await renderRouter(app, { initialUrl: url });
  await settle();
}

const kept = async () => {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  return raw === null ? null : (JSON.parse(raw) as { tag: string; draft: FindDraft });
};

/** What the family fixes, sent with every request as the server wants it (T64). */
const FIXED = [
  { type: "number", value: 43, key: "ecran_pouces", importance: "required", source: "default" },
  { type: "boolean", value: true, key: "smart_tv", importance: "required", source: "default" },
  { type: "boolean", value: true, key: "wifi", importance: "required", source: "default" },
];

/** What the cache would put on the phone now (src/api/cache.ts). */
const persisted = () => JSON.stringify(dehydrate(queryClient, persistOptions.dehydrateOptions));

async function toPreview() {
  await fireEvent.press(await screen.findByTestId("publish-to-preview"));
  await settle();
  expect(await screen.findByTestId("preview")).toBeTruthy();
}

test("B07 lists Mes zones fixed, adds a zone for this request alone and counts again, without the budget", async () => {
  signIn();
  await openWith();
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  for (const zone of [gounghin, pissy, patteDoie]) {
    expect(checked(`publish-default-${zone.id}`)).toBe(true);
    expect(screen.getByTestId(`publish-default-${zone.id}`).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  }
  expect(screen.getByText(tb("publish.count", { count: "3" }))).toBeTruthy();
  const first = sent("POST", "/v1/intent-previews");
  expect(first).toHaveLength(1);
  expect(first[0]?.body).toEqual({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    requirements: FIXED,
    condition: "new",
    quantity: 1,
  });

  // The city's other open zones: Ouaga 2000 alone, as Ben's Mes zones hold the rest.
  world.eligible = 5;
  await fireEvent.press(screen.getByTestId("publish-add"));
  await settle();
  expect(await screen.findByTestId(`publish-zone-${ouaga2000.id}`)).toBeTruthy();
  for (const zone of ZONES.filter((one) => one.id !== ouaga2000.id))
    expect(screen.queryByTestId(`publish-zone-${zone.id}`)).toBeNull();
  await fireEvent.press(screen.getByTestId(`publish-zone-${ouaga2000.id}`));
  await settle();
  expect(await screen.findByTestId(`publish-extra-${ouaga2000.id}`)).toBeTruthy();
  expect(await screen.findByText(tb("publish.count", { count: "5" }))).toBeTruthy();
  const again = sent("POST", "/v1/intent-previews").at(-1);
  expect(again?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
  expect((await kept())?.draft.extraZones).toEqual([ouaga2000]);
  // Mes zones never change here (spec §28).
  expect(world.calls.filter((call) => call.method !== "GET" && call.path.startsWith("/v1/me"))).toEqual([]);
  // No count carried the budget, and no read named it (T8).
  expect(JSON.stringify(world.calls)).not.toContain("150000");

  // Ticked again: off this request, and counted again without it.
  world.eligible = 3;
  await fireEvent.press(screen.getByTestId(`publish-extra-${ouaga2000.id}`));
  await settle();
  expect(await screen.findByText(tb("publish.count", { count: "3" }))).toBeTruthy();
  expect((await kept())?.draft.extraZones ?? []).toEqual([]);
});

test("none eligible: F16 with the criteria, no way to publish, the draft kept on the phone", async () => {
  signIn();
  world.eligible = 0;
  await openWith();
  expect(await screen.findByTestId("publish-none")).toBeTruthy();
  expect(screen.getByText(tb("publish.noneTitle"))).toBeTruthy();
  expect(screen.queryByTestId("publish-to-preview")).toBeNull();
  expect(screen.queryByTestId("preview-publish")).toBeNull();
  await fireEvent.press(screen.getByTestId("publish-keep"));
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  expect((await kept())?.draft.terms?.budget).toBe("150000");
});

test("Publier ma recherche sends the request once, with its budget there alone; the draft goes once published", async () => {
  signIn();
  await openWith();
  await toPreview();
  // What shops will read, then what only the buyer sees (T8).
  const shops = screen.getByTestId("preview-shops");
  expect(within(shops).getByText("Un téléviseur pour le salon.")).toBeTruthy();
  expect(within(shops).queryByText(formatAmount(150_000))).toBeNull();
  expect(screen.getByTestId("private-budget-amount").props.children).toBe(formatAmount(150_000));
  expect(screen.getByTestId("preview-zones").props.children).toBe("Gounghin · Pissy · Patte d’Oie");
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(screen.queryByTestId("published-double")).toBeNull();
  expect(screen.getByText(tb("publish.reach", { count: "3" }))).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
  expect(posts[0]?.body).toEqual({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    requirements: FIXED,
    condition: "new",
    quantity: 1,
    max_total_xof: 150_000,
    description: "Un téléviseur pour le salon.",
    accepts_alternatives: true,
    warranty: "not_needed",
  });
  // The budget went in that body alone (T8).
  expect(world.calls.filter((call) => JSON.stringify(call).includes("150000"))).toEqual(posts);
  expect(await kept()).toBeNull();
  expect(world.intents).toHaveLength(1);

  // Recherches is beneath it: its back shows the list, with the request.
  expect(await pressBack()).toBe(true);
  await settle();
  expect(await screen.findByTestId("searches")).toBeTruthy();
  expect(await screen.findByTestId("mine-int_1")).toBeTruthy();
  // On the phone: the list's fields alone, no budget, no description, no request (T8, T52).
  expect(persisted()).toContain('"my-intents"');
  expect(persisted()).not.toContain("150000");
  expect(persisted()).not.toContain("Un téléviseur pour le salon.");
  expect(persisted()).not.toContain('"intent"');
});

test("a retry goes under the same key, and its answer reads as Envoi en double; Voir ma recherche opens it", async () => {
  signIn();
  await openWith();
  await toPreview();
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-stopped")).toBeTruthy();
  expect(screen.getByText(tb("publish.offlineTitle"))).toBeTruthy();
  // Kept, and the server has it: the answer was lost on the way.
  expect((await kept())?.draft.terms?.budget).toBe("150000");
  expect(world.intents).toHaveLength(1);
  await fireEvent.press(screen.getByTestId("preview-retry"));
  await settle();
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).toBe(posts[0]?.key);
  expect(posts[1]?.body).toEqual(posts[0]?.body);
  // One request, as the server keeps one per key (T54).
  expect(world.intents).toHaveLength(1);
  expect(await kept()).toBeNull();
  await fireEvent.press(screen.getByTestId("published-see"));
  await settle();
  expect(await screen.findByTestId("request")).toBeTruthy();
  expect(screen.getByTestId("request-no-answer")).toBeTruthy();
});

test("a phone number or an email in the description warns first; Publier tel quel sends the same body", async () => {
  signIn();
  await openWith({ terms: terms({ description: "Appelle-moi au 70 12 34 56 pour le salon." }) });
  await toPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
  expect(
    within(screen.getByTestId("contact-text")).getByText("Appelle-moi au 70 12 34 56 pour le salon."),
  ).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  // "Modifier ma description": back to B06, nothing sent.
  await fireEvent.press(screen.getByTestId("contact-edit"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);

  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  await toPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  await fireEvent.press(await screen.findByTestId("contact-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.body).toMatchObject({ description: "Appelle-moi au 70 12 34 56 pour le salon." });

  // An email, however it's written, warns too.
  queryClient.clear();
  await openWith({ terms: terms({ description: "Écris à ben (at) exemple . com pour le salon." }) });
  await toPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
});

test("NO_ELIGIBLE_BRANCH at publishing shows F16 and publishes nothing; the draft stays", async () => {
  signIn();
  await openWith();
  await toPreview();
  world.eligible = 0;
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("publish-none")).toBeTruthy();
  expect(world.intents).toEqual([]);
  expect((await kept())?.draft.terms?.description).toBe("Un téléviseur pour le salon.");
  // "Modifier mes exigences": back to B06.
  await fireEvent.press(screen.getByTestId("publish-none-edit"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
});

test("an added zone closed, a photo gone or a catalog moved on: nothing published, and the way on", async () => {
  signIn();
  await openWith({ extraZones: [ouaga2000] });
  await toPreview();
  world.openZones = ZONES.filter((zone) => zone.id !== ouaga2000.id);
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-zoneClosed")).toBeTruthy();
  expect(world.intents).toEqual([]);
  await fireEvent.press(screen.getByTestId("preview-to-zones"));
  await settle();
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`publish-extra-${ouaga2000.id}`));
  await settle();
  expect((await kept())?.draft.extraZones ?? []).toEqual([]);

  // The catalog moved on (T64): the product is read again, and the next press sends its version.
  await toPreview();
  world.families = world.families.map((one) => ({ ...one, version: 2 }));
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-productMoved")).toBeTruthy();
  expect(world.intents).toEqual([]);
  await settle();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents").at(-1)?.body).toMatchObject({ product: { entry_id: TV_FAMILY.id, version: 2 } });
});

test("a photo the server no longer has: MEDIA_NOT_READY, and Modifier ma recherche back to B06", async () => {
  signIn();
  world.uploads.set("upl_7", {
    id: "upl_7",
    purpose: "request_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    status: "ready",
  });
  await openWith({ terms: terms({ photoId: "upl_7" }) });
  await toPreview();
  expect(screen.getByTestId("preview-photo")).toBeTruthy();
  world.uploads.delete("upl_7");
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-photoLapsed")).toBeTruthy();
  expect(world.intents).toEqual([]);
  await fireEvent.press(screen.getByTestId("preview-to-photo"));
  await settle();
  expect(await screen.findByTestId("compose-photo-gone")).toBeTruthy();
});

test("a guest signs in from B06 and lands on B07 with the draft carried into the account", async () => {
  world.profile = ben();
  await openWith({}, "/trouve-moi-ca/composer", "guest");
  await fireEvent.press(await screen.findByTestId("compose-next"));
  await settle();
  // Marked to carry, for a code's life.
  const marked = (await kept())?.draft;
  expect(marked?.carryUntil).toBeDefined();
  expect(Date.parse(marked?.carryUntil ?? "") - Date.now()).toBeLessThanOrEqual(15 * 60_000);
  await signInThroughB02();
  await settle();
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  const taken = await kept();
  expect(taken?.tag).not.toBe("guest");
  expect(taken?.draft.carryUntil).toBeUndefined();
  expect(taken?.draft.terms?.description).toBe("Un téléviseur pour le salon.");
});

test("a guest's draft not marked, or past its time, never goes into an account", async () => {
  await saveDraft("guest", { words: "smart tv", chosen: family, keptAt: recently(), terms: terms() });
  signIn();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/zones" });
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(await kept()).toBeNull();

  queryClient.clear();
  await saveDraft("guest", {
    words: "smart tv",
    chosen: family,
    keptAt: recently(),
    terms: terms(),
    carryUntil: new Date(Date.now() - 1_000).toISOString(),
  });
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/zones" });
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(await kept()).toBeNull();
});
