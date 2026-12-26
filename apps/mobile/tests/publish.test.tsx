// B07 · publishing a request as a buyer does it (docs/plans/stage-2-app-requests.md, part 4c), over
// Expo Router's testing library and the fake API in tests/fake-api.ts:
// - B06's « Continuer » opens the check page, « Vérifie ta recherche » (docs/plans/simple-publish.md):
//   what shops will read, the zones and their count, the budget apart (T8, T14);
// - « Ajouter une zone » opens the zones: Mes zones listed fixed, a zone added to this request only
//   and kept in the draft, never in Mes zones (T17); the count is read again with it, naming no
//   branch (T65, T73), and never carries the budget (T8);
// - none eligible shows F16 in the check page's place and offers no way to publish; nothing is sent
//   (ai §7.2);
// - a request without a description goes with the catalog's title of its product (FQ106);
// - "Publier ma recherche" sends the request once, its budget only there, under one key across its
//   retries (T54), kept with the draft before it goes, so leaving B07 or restarting the app sends it
//   again while the request is unchanged; a changed request, or one refused on its merits, takes a
//   new one; a try with no answer says it may have published; a second press while one is out sends
//   nothing; the draft goes on success alone; a retry's answer reads as Envoi en double;
// - a phone number or an email in the description warns first (T14), and "Publier tel quel" sends
//   the same body under the same key; its failures show on the preview, whose retry doesn't warn
//   again;
// - an added zone closed since stops the count on B07 and says how to take it off;
// - NO_ELIGIBLE_BRANCH, ZONE_NOT_ACTIVE, MEDIA_NOT_READY and a catalog that moved on publish nothing
//   and say what to do;
// - a guest signs in from B06 and lands on B07 with the draft carried, marked, within its time; an
//   unmarked guest's draft is never carried, nor one whose guest went back and signed in elsewhere;
// - nothing of a request but its list's whitelisted fields reaches the phone's storage.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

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
  json,
  ouaga2000,
  patteDoie,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  signInThroughB02,
  TV_FAMILY,
  world,
  ZONES,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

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

async function openWith(draft: Partial<FindDraft> = {}, url = "/trouve-moi-ca/apercu", tag = TAG) {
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

/** The zones on the check page. */
const zonesSaid = () => within(screen.getByTestId("preview-zones")).getByText(/Gounghin/u).props.children as string;

const onPreview = async () => {
  expect(await screen.findByTestId("preview")).toBeTruthy();
};

/** « Valider » on the zones: the check page again, its count read for them. */
async function zonesDone() {
  await fireEvent.press(screen.getByTestId("zones-done"));
  await settle();
  await onPreview();
}

/** B06, changed to `quantity`, then « Continuer ». */
async function changeQuantity(quantity: string) {
  await fireEvent.changeText(await screen.findByTestId("compose-quantity"), quantity);
  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  await onPreview();
}

test("Ajouter une zone lists Mes zones fixed, adds a zone for this request alone and counts again, without the budget", async () => {
  signIn();
  await openWith();
  await onPreview();
  expect(screen.getByText(tb("publish.reach", { count: "3" }))).toBeTruthy();
  const first = sent("POST", "/v1/intent-previews");
  expect(first).toHaveLength(1);
  expect(first[0]?.body).toEqual({
    product: { entry_id: TV_FAMILY.id, version: 1 },
    requirements: FIXED,
    condition: "new",
    quantity: 1,
  });

  world.eligible = 5;
  await fireEvent.press(screen.getByTestId("publish-add"));
  await settle();
  expect(await screen.findByTestId("publish-zones")).toBeTruthy();
  for (const zone of [gounghin, pissy, patteDoie]) {
    expect(checked(`publish-default-${zone.id}`)).toBe(true);
    expect(screen.getByTestId(`publish-default-${zone.id}`).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  }
  // The city's other open zones: Ouaga 2000 alone, as Ben's Mes zones hold the rest.
  expect(await screen.findByTestId(`publish-zone-${ouaga2000.id}`)).toBeTruthy();
  for (const zone of ZONES.filter((one) => one.id !== ouaga2000.id))
    expect(screen.queryByTestId(`publish-zone-${zone.id}`)).toBeNull();
  await fireEvent.press(screen.getByTestId(`publish-zone-${ouaga2000.id}`));
  await settle();
  expect(await screen.findByTestId(`publish-extra-${ouaga2000.id}`)).toBeTruthy();
  expect((await kept())?.draft.extraZones).toEqual([ouaga2000]);
  await zonesDone();
  expect(await screen.findByText(tb("publish.reach", { count: "5" }))).toBeTruthy();
  expect(zonesSaid()).toBe("Gounghin · Pissy · Patte d’Oie · Ouaga 2000");
  const again = sent("POST", "/v1/intent-previews").at(-1);
  expect(again?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
  // Mes zones never change here (spec §28).
  expect(world.calls.filter((call) => call.method !== "GET" && call.path.startsWith("/v1/me"))).toEqual([]);
  // No count carried the budget, and no read named it (T8).
  expect(JSON.stringify(world.calls)).not.toContain("150000");

  // Ticked again: off this request, and counted again without it. Android's Back is « Valider ».
  world.eligible = 3;
  await fireEvent.press(screen.getByTestId("publish-add"));
  await settle();
  await fireEvent.press(await screen.findByTestId(`publish-extra-${ouaga2000.id}`));
  await settle();
  expect(await pressBack()).toBe(true);
  await settle();
  await onPreview();
  expect(await screen.findByText(tb("publish.reach", { count: "3" }))).toBeTruthy();
  expect(zonesSaid()).toBe("Gounghin · Pissy · Patte d’Oie");
  expect((await kept())?.draft.extraZones ?? []).toEqual([]);
});

test("none eligible: F16 with the criteria, no way to publish, the draft kept on the phone", async () => {
  signIn();
  world.eligible = 0;
  await openWith();
  expect(await screen.findByTestId("publish-none")).toBeTruthy();
  expect(screen.getByText(tb("publish.noneTitle"))).toBeTruthy();
  expect(screen.queryByTestId("preview")).toBeNull();
  expect(screen.queryByTestId("preview-publish")).toBeNull();
  await fireEvent.press(screen.getByTestId("publish-keep"));
  await settle();
  expect(await screen.findByTestId("home")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  expect((await kept())?.draft.terms?.budget).toBe("150000");
});

test("none eligible, then a zone added: the check page with its count, ready to publish", async () => {
  signIn();
  world.eligible = 0;
  await openWith();
  await fireEvent.press(await screen.findByTestId("publish-add"));
  await settle();
  world.eligible = 2;
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  await settle();
  await zonesDone();
  expect(await screen.findByText(tb("publish.reach", { count: "2" }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")[0]?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
});

test("no description: the check page shows none, and the request goes with its product's title (FQ106)", async () => {
  signIn();
  await openWith({ terms: terms({ description: "  " }) });
  await onPreview();
  expect(screen.queryByTestId("preview-description")).toBeNull();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")[0]?.body).toMatchObject({ description: TV_FAMILY.title });
});

test("the check page says each thing shops will read once, and nothing of what the buyer left open", async () => {
  signIn();
  await openWith({
    terms: terms({
      quantity: "2",
      answers: { resolution: { value: "uhd_4k", required: true }, poids: { value: "9", required: false } },
      warranty: "preferred",
      alternatives: false,
    }),
  });
  await onPreview();
  const shops = within(screen.getByTestId("preview-shops"));
  expect(shops.getByText(TV_FAMILY.title)).toBeTruthy();
  const row = (id: string, label: string, value: string) => {
    expect(within(screen.getByTestId(id)).getByText(label)).toBeTruthy();
    expect(within(screen.getByTestId(id)).getByText(value)).toBeTruthy();
  };
  row("preview-quantity", tb("publish.quantity"), "2");
  row("preview-condition", tb("publish.condition"), tb("compose.conditions.new"));
  row("preview-required-resolution", "Résolution", tb("publish.must", { value: "4K" }));
  row("preview-warranty", tb("compose.warranty"), tb("compose.warranties.preferred"));
  row("preview-alternatives", tb("publish.similar"), tb("publish.similarNo"));
  // The budget for the quantity, apart from them (T8).
  expect(shops.queryByText(/150/u)).toBeNull();
  expect(screen.getByTestId("private-budget-amount").props.children).toBe(
    tb("publish.yoursFor", { amount: formatAmount(150_000), count: "2" }),
  );
});

test("Publier ma recherche sends the request once, with its budget there alone; the draft goes once published", async () => {
  signIn();
  await openWith();
  await onPreview();
  // What shops will read, then what only the buyer sees (T8).
  const shops = screen.getByTestId("preview-shops");
  expect(within(shops).getByText("Un téléviseur pour le salon.")).toBeTruthy();
  expect(within(shops).queryByText(formatAmount(150_000))).toBeNull();
  expect(screen.getByTestId("private-budget-amount").props.children).toBe(
    tb("publish.yours", { amount: formatAmount(150_000) }),
  );
  expect(zonesSaid()).toBe("Gounghin · Pissy · Patte d’Oie");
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
  await onPreview();
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  // Sent, and no answer: it may have published.
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  expect(screen.getByText(tb("publish.lostBody"))).toBeTruthy();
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

test("a try with no answer keeps its key with the draft: after a restart the same key goes again", async () => {
  signIn();
  await openWith();
  await onPreview();
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  const first = sent("POST", "/v1/intents")[0];
  // Kept with the draft before it went (T54).
  expect((await kept())?.draft.pending?.key).toBe(first?.key);

  // The app starts again and the buyer comes back to the preview: the same key, and the server's
  // answer is the request it made.
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/apercu" });
  await settle();
  await onPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).toBe(first?.key);
  expect(world.intents).toHaveLength(1);
  expect(await kept()).toBeNull();
});

test("too many tries judge nothing: the server's wait said; after a try with no answer the key stays, a first try's goes", async () => {
  signIn();
  await openWith();
  await onPreview();
  const press = async (id = "preview-publish") => {
    await fireEvent.press(screen.getByTestId(id));
    await settle();
  };
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  const wait = async (ms: number) => {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  };
  const offline = async (to: boolean) => {
    await act(() => {
      onlineManager.setOnline(!to);
    });
  };
  // A first try refused for too many tries: the wait said, nothing judged, and no key kept for the
  // next; offline afterwards, nothing says a try may have published.
  reply("POST /v1/intents", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press();
  expect(await screen.findByTestId("preview-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:30" }))).toBeTruthy();
  expect(screen.getByText(tb("publish.rateLimitedBody"))).toBeTruthy();
  expect(screen.queryByTestId("preview-retry")).toBeNull();
  expect((await kept())?.draft.pending).toBeUndefined();
  // « Publier ma recherche » waits for the wait's end, counted down on the screen (handoff 4's part
  // 3, F24); at its end the panel goes and nothing is sent until the buyer presses.
  expect(held("preview-publish")).toBe(true);
  await wait(10_000);
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:20" }))).toBeTruthy();
  await wait(20_000);
  expect(screen.queryByTestId("preview-rateLimited")).toBeNull();
  expect(held("preview-publish")).toBe(false);
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  await offline(true);
  await press();
  expect(screen.getByText(tb("publish.offlineTitle"))).toBeTruthy();
  // Its « Réessayer » sends again; the dock waits meanwhile (F22).
  expect(held("preview-publish")).toBe(true);
  await offline(false);

  // A try with no answer, then too many tries: the lost try may have published, so its key stays,
  // and the wait says so.
  reply(
    "POST /v1/intents",
    (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    },
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }),
  );
  await press("preview-retry");
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  // The try may have published: the draft can't change under it (F23).
  expect(held("preview-publish")).toBe(true);
  expect(held("preview-edit")).toBe(true);
  expect(held("publish-add")).toBe(true);
  await press("preview-retry");
  expect(await screen.findByTestId("preview-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("publish.lostBody"))).toBeTruthy();
  expect(held("preview-edit")).toBe(true);
  const lost = sent("POST", "/v1/intents")[1];
  expect((await kept())?.draft.pending?.key).toBe(lost?.key);
  // At the wait's end the lost try is still unknown: « Réessayer » sends it again (F23).
  await wait(30_000);
  expect(screen.getByTestId("preview-lost")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toHaveLength(3);
  await offline(true);
  await press("preview-retry");
  expect(screen.getByTestId("preview-lost")).toBeTruthy();
  await offline(false);

  // The next try sends that key again: the server's answer is the request the lost try made.
  await press("preview-retry");
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(4);
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
  expect(posts.slice(1).map((one) => one.key)).toEqual([lost?.key, lost?.key, lost?.key]);
  expect(world.intents).toHaveLength(1);
});

test("a changed request refused for too many tries gives back the try with no answer before it", async () => {
  signIn();
  await openWith({}, "/trouve-moi-ca/composer");
  await fireEvent.press(await screen.findByTestId("compose-next"));
  await settle();
  await onPreview();
  reply("POST /v1/intents", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  const first = (await kept())?.draft.pending;
  expect(first?.key).toBe(sent("POST", "/v1/intents")[0]?.key);
  // The quantity changed on B06: another request, under another key, refused without being judged.
  await act(() => {
    router.back();
  });
  await settle();
  await changeQuantity("2");
  reply("POST /v1/intents", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("publish.rateLimitedBody"))).toBeTruthy();
  expect(sent("POST", "/v1/intents")[1]?.key).not.toBe(first?.key);
  // The lost try's key is held again, for its own terms.
  expect((await kept())?.draft.pending).toEqual(first);
  expect(world.intents).toEqual([]);
});

test("a zone added after a try with no answer and a restart is another request, under a new key", async () => {
  signIn();
  await openWith();
  await onPreview();
  reply("POST /v1/intents", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  // Held while that try may have published.
  expect(screen.getByTestId("publish-add")).toBeDisabled();
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/apercu" });
  await settle();
  await onPreview();
  await fireEvent.press(screen.getByTestId("publish-add"));
  await settle();
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  await settle();
  await zonesDone();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
  expect(posts[1]?.body).toMatchObject({ extra_zone_ids: [ouaga2000.id] });
});

test("a stop goes with the zones opened after it: nothing publishes before the new count is read", async () => {
  signIn();
  await openWith();
  await onPreview();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-retry")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  await fireEvent.press(screen.getByTestId("publish-add"));
  await settle();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED"));
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  await settle();
  await zonesDone();
  expect(screen.queryByTestId("preview-retry")).toBeNull();
  expect(screen.queryByTestId("preview-stopped")).toBeNull();
  expect(screen.getByTestId("preview-publish")).toBeDisabled();
  expect(sent("POST", "/v1/intents")).toEqual([]);
});

test("a changed request after a try with no answer is a new key; a refusal on its merits keeps none", async () => {
  signIn();
  await openWith({}, "/trouve-moi-ca/composer");
  await fireEvent.press(await screen.findByTestId("compose-next"));
  await settle();
  await onPreview();
  reply("POST /v1/intents", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  expect((await kept())?.draft.pending).toBeDefined();
  // Back to B06, the quantity changed: another request, under another key.
  await act(() => {
    router.back();
  });
  await settle();
  await changeQuantity("2");
  world.eligible = 0;
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("publish-none")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
  // Refused on its merits: nothing published, and no key kept for the next try.
  expect((await kept())?.draft.pending).toBeUndefined();
  expect(world.intents).toEqual([]);
});

test("a second press while Publier ma recherche is out sends nothing more", async () => {
  signIn();
  await openWith();
  await onPreview();
  const button = screen.getByTestId("preview-publish");
  // Two presses before the screen draws again.
  await act(async () => {
    void fireEvent.press(button);
    void fireEvent.press(button);
    await Promise.resolve();
  });
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toHaveLength(1);
  expect(world.intents).toHaveLength(1);
});

test("a phone number or an email in the description warns first; Publier tel quel sends the same body", async () => {
  signIn();
  await openWith({ terms: terms({ description: "Appelle-moi au 70 12 34 56 pour le salon." }) });
  await onPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
  expect(
    within(screen.getByTestId("contact-text")).getByText("Appelle-moi au 70 12 34 56 pour le salon."),
  ).toBeTruthy();
  expect(sent("POST", "/v1/intents")).toEqual([]);
  // "Modifier ma description": back to B06, where it's open to change, nothing sent.
  await fireEvent.press(screen.getByTestId("contact-edit"));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(screen.getByTestId("compose-description").props.value).toBe("Appelle-moi au 70 12 34 56 pour le salon.");
  expect(sent("POST", "/v1/intents")).toEqual([]);

  await fireEvent.press(screen.getByTestId("compose-next"));
  await settle();
  await onPreview();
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
  await openWith({ terms: terms({ description: "Écris à ben (at) exemple.com pour le salon." }) });
  await onPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("contact-warning")).toBeTruthy();
});

test("a failure after Publier tel quel shows on the preview, whose retry doesn't warn again", async () => {
  signIn();
  await openWith({ terms: terms({ description: "Appelle-moi au 70 12 34 56 pour le salon." }) });
  await onPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  reply("POST /v1/intents", json(500, { code: "INTERNAL", message: "x", request_id: "r" }));
  await fireEvent.press(await screen.findByTestId("contact-publish"));
  await settle();
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  expect(screen.queryByTestId("contact-warning")).toBeNull();
  await fireEvent.press(screen.getByTestId("preview-retry"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts).toHaveLength(2);
  expect(posts[1]?.key).toBe(posts[0]?.key);
  expect(world.intents).toHaveLength(1);
});

test("an added zone closed since stops the count on B07, until it's taken off", async () => {
  signIn();
  world.openZones = ZONES.filter((zone) => zone.id !== ouaga2000.id);
  await openWith({ extraZones: [ouaga2000] });
  expect(await screen.findByTestId("publish-count-zone-closed")).toBeTruthy();
  expect(screen.getByText(tb("publish.zoneClosed"))).toBeTruthy();
  expect(screen.getByTestId("preview-publish").props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByTestId("publish-count-to-zones"));
  await settle();
  await fireEvent.press(await screen.findByTestId(`publish-extra-${ouaga2000.id}`));
  await settle();
  await zonesDone();
  expect(await screen.findByTestId("publish-count")).toBeTruthy();
  expect(screen.queryByTestId("publish-count-zone-closed")).toBeNull();
});

// The count shares the publication's limit (the api lane's PR #148: previewIntent, createIntent and
// a material edit, 60 in 10 minutes): the server's wait said, nothing sent before it ends, then the
// count read again on its own; no publishing meanwhile.
test("too many count reads on B07: the server's wait said, then the count read again on its own", async () => {
  signIn();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await openWith();
  expect(await screen.findByTestId("publish-count-limited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:30" }))).toBeTruthy();
  expect(screen.getByText(tb("publish.countLimited"))).toBeTruthy();
  expect(screen.queryByTestId("publish-count-retry")).toBeNull();
  const reads = () => sent("POST", "/v1/intent-previews").length;
  const before = reads();
  // The wait counts down on the screen (handoff 4's part 3, F20).
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10_000);
  });
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:20" }))).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(19_000);
  });
  expect(reads()).toBe(before);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_500);
  });
  await settle();
  expect(await screen.findByTestId("publish-count")).toBeTruthy();
  expect(reads()).toBe(before + 1);
  expect(screen.queryByTestId("publish-count-limited")).toBeNull();
});

test("the phone's clock set back while another page is over B07: its count is read again after the server's wait, not an hour on (T1)", async () => {
  signIn();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await openWith();
  expect(await screen.findByTestId("publish-count-limited")).toBeTruthy();
  const reads = () => sent("POST", "/v1/intent-previews").length;
  const before = reads();
  await act(() => {
    router.push("/preferences");
  });
  await settle();
  jest.setSystemTime(Date.now() - 3_600_000);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.getByTestId("publish-count-limited")).toBeTruthy();
  expect(reads()).toBe(before);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(31_000);
  });
  await settle();
  expect(reads()).toBe(before + 1);
  expect(await screen.findByTestId("publish-count")).toBeTruthy();
});

test("too many count reads with no wait given: « plus tard », and nothing read again on its own", async () => {
  signIn();
  reply("POST /v1/intent-previews", refusal(429, "RATE_LIMITED"));
  await openWith();
  expect(await screen.findByTestId("publish-count-limited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimitedLater"))).toBeTruthy();
  expect(screen.getByText(tb("publish.countLimitedLater"))).toBeTruthy();
  const before = sent("POST", "/v1/intent-previews").length;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600_000);
  });
  expect(sent("POST", "/v1/intent-previews")).toHaveLength(before);
});

test("NO_ELIGIBLE_BRANCH at publishing shows F16 and publishes nothing; the draft stays", async () => {
  signIn();
  await openWith();
  await onPreview();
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
  await onPreview();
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
  await zonesDone();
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

test("a guided session that isn't the buyer's: NOT_FOUND naming guidance_id, the draft goes on without it, and the next press publishes", async () => {
  signIn();
  await openWith({ guidance: { id: "aig_other", version: 2 } });
  await onPreview();
  reply("POST /v1/intents", refusal(404, "NOT_FOUND", { param: "guidance_id" }));
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-stopped")).toBeTruthy();
  expect(world.intents).toEqual([]);
  expect((await kept())?.draft.guidance).toBeUndefined();
  await fireEvent.press(screen.getByTestId("preview-retry"));
  await settle();
  expect(await screen.findByTestId("published")).toBeTruthy();
  const posts = sent("POST", "/v1/intents");
  expect(posts[0]?.body).toMatchObject({ guidance_id: "aig_other" });
  expect(posts[1]?.body).not.toHaveProperty("guidance_id");
  expect(posts[1]?.key).not.toBe(posts[0]?.key);
});

test("a photo the server no longer has: NOT_FOUND naming it, and Modifier ma recherche back to B06", async () => {
  signIn();
  world.uploads.set("upl_7", {
    id: "upl_7",
    purpose: "request_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    status: "ready",
  });
  await openWith({ terms: terms({ photoId: "upl_7" }) });
  await onPreview();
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

test("the same photo stop with B06 still under the check page: its precisions opened, the photo read again", async () => {
  signIn();
  world.uploads.set("upl_7", {
    id: "upl_7",
    purpose: "request_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    status: "ready",
  });
  await openWith({ terms: terms({ photoId: "upl_7" }) }, "/trouve-moi-ca/composer");
  await fireEvent.press(await screen.findByTestId("compose-next"));
  await settle();
  await onPreview();
  world.uploads.delete("upl_7");
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  await fireEvent.press(await screen.findByTestId("preview-to-photo"));
  await settle();
  expect(await screen.findByTestId("compose-photo-gone")).toBeTruthy();
  expect(screen.queryByTestId("compose-photo-sent")).toBeNull();
});

test("no shop can answer: Modifier mes exigences opens the precisions asked", async () => {
  signIn();
  world.eligible = 0;
  await openWith({ terms: terms({ answers: { resolution: { value: "uhd_4k", required: true } } }) });
  await fireEvent.press(await screen.findByTestId("publish-none-edit"));
  await settle();
  expect(await screen.findByTestId("compose-precisions")).toBeTruthy();
});

test("no shop can answer a request with no precision: Modifier mes exigences leaves them closed", async () => {
  signIn();
  world.eligible = 0;
  await openWith({ terms: terms({ description: "" }) });
  await fireEvent.press(await screen.findByTestId("publish-none-edit"));
  await settle();
  expect(await screen.findByTestId("compose-precise")).toBeTruthy();
});

test("a photo not checked yet at publishing: MEDIA_NOT_READY, the same stop, nothing published", async () => {
  signIn();
  world.uploads.set("upl_7", {
    id: "upl_7",
    purpose: "request_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    status: "ready",
  });
  await openWith({ terms: terms({ photoId: "upl_7" }) });
  await onPreview();
  const upload = world.uploads.get("upl_7");
  if (upload) upload.status = "processing";
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-photoLapsed")).toBeTruthy();
  expect(sent("POST", "/v1/intents").at(-1)?.body).toMatchObject({ photo_upload_ids: ["upl_7"] });
  expect(world.intents).toEqual([]);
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
  await onPreview();
  const taken = await kept();
  expect(taken?.tag).not.toBe("guest");
  expect(taken?.draft.carryUntil).toBeUndefined();
  expect(taken?.draft.terms?.description).toBe("Un téléviseur pour le salon.");
  // « Revenir à la première page » is B06, though nothing is under the check page.
  await fireEvent.press(screen.getByLabelText(tb("publish.backPreview")));
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  expect(screen.getByTestId("compose-budget").props.value).toBe("150\u202f000");
});

test("a guest who goes back from B02 and signs in elsewhere carries nothing into the account", async () => {
  world.profile = ben();
  await openWith({}, "/trouve-moi-ca/composer", "guest");
  await fireEvent.press(await screen.findByTestId("compose-next"));
  await settle();
  expect((await kept())?.draft.carryUntil).toBeDefined();
  // Back to B06 without signing in, then signed in from elsewhere (Moi, say).
  await act(() => {
    router.back();
  });
  await settle();
  expect(await screen.findByTestId("compose")).toBeTruthy();
  await act(() => {
    router.push({ pathname: "/connexion", params: { next: "/moi" } });
  });
  await settle();
  await signInThroughB02();
  await settle();
  expect(await kept()).toBeNull();
});

test("a guest's draft not marked, or past its time, never goes into an account", async () => {
  await saveDraft("guest", { words: "smart tv", chosen: family, keptAt: recently(), terms: terms() });
  signIn();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/apercu" });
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
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/apercu" });
  await settle();
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(await kept()).toBeNull();
});

// The request's short reference (FQ48; the api lane's PR #148) is drawn by the server at publication and
// said by support alone (ADR-067): here, when it was published.
test("« Recherche publiée » says when, by the server's time, and no reference", async () => {
  signIn();
  await openWith();
  await onPreview();
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("published-reach")).toBeTruthy();
  const reference = world.intents[0]?.reference ?? "";
  expect(reference).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/u);
  const line = screen.getByTestId("published-line");
  expect(String(line.props.children)).toMatch(/^Publiée le \d/u);
  expect(line.props.accessibilityLabel).toMatch(/^Publiée le \p{L}+ \d/u);
  expect(screen.queryByText(new RegExp(reference.slice(0, 4), "u"))).toBeNull();
});

test("« Envoi en double » says when the one request was published", async () => {
  signIn();
  await openWith();
  await onPreview();
  reply("POST /v1/intents", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  await fireEvent.press(await screen.findByTestId("preview-retry"));
  await settle();
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  expect(world.intents).toHaveLength(1);
  expect(String(screen.getByTestId("published-line").props.children)).toMatch(/^Publiée le \d/u);
});

test("a publication answered without its reference can't be read: said as not confirmed, never as published", async () => {
  signIn();
  await openWith();
  await onPreview();
  // Required since the api lane's PR #153: an answer the app can't read may still have published.
  reply("POST /v1/intents", async (next) => {
    const body = (await next().json()) as Record<string, unknown>;
    delete body.reference;
    return json(201, body);
  });
  await fireEvent.press(screen.getByTestId("preview-publish"));
  await settle();
  expect(await screen.findByTestId("preview-lost")).toBeTruthy();
  expect(screen.queryByTestId("published-reach")).toBeNull();
  // Sent again under the same key, the server's own answer: published once.
  await fireEvent.press(screen.getByTestId("preview-retry"));
  await settle();
  expect(await screen.findByTestId("published-double")).toBeTruthy();
  const tries = sent("POST", "/v1/intents");
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.intents).toHaveLength(1);
});
