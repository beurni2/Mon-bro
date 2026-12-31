// "Modifier ma recherche", as a buyer uses it (docs/plans/stage-2-app-requests.md, part 4f), over
// Expo Router's testing library and the fake API in tests/fake-api.ts:
// - an active request's terms open in B06's form, budget included (T8); nothing changed sends
//   nothing; only what changed goes, with `If-Match` at the version the edit opened on (spec §4);
// - a material edit says the offers received will need their shop again (T26), and the answer's
//   counts follow (FQ69); a lower budget changes nothing for shops and says so (T8);
// - a try whose answer was lost: the form shut, "Réessayer" sends the same, and VERSION_CONFLICT
//   then a read holding the edit says it was saved, once; a read not holding it, or a request
//   changed elsewhere, is never written over; too many tries keep the try held;
// - the edit kept in memory alone: nothing of it, the budget least of all, in what's persisted (T8);
// - each refusal said; leaving with changes asks first; with a try held, leaving reads the request.
// - part 4g: "Changer de produit" opens B05 inside the edit, nothing of it in Trouve-moi ça's draft
//   (T66); the form rebuilt on the product chosen, answers kept where it takes them; one PATCH with
//   the product, its version and the requirements whole; an archived product's request changes its
//   product the same way; a product archived meanwhile saves nothing;
// - a request in the buyer's own words (ADR-094): its words said, nothing of a catalog asked, and only
//   what changed sent; « Changer de produit » gives it a product of the catalog.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { saveDraft } from "../src/requests/draft.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  checked,
  HISENSE,
  installFakeApi,
  json,
  pressBack,
  published,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TV_FAMILY,
  world,
} from "./fake-api.ts";
import { nextPhoto } from "./files.ts";
import { persisted } from "./persisted.ts";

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

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};
const lostOnTheWay = () => Promise.reject(new TypeError("Network request failed"));
const edits = () => sent("PATCH", "/v1/intents/int_1");
const lastEdit = () => edits().at(-1)?.body as Record<string, unknown> | undefined;

/** From the detail, "Modifier ma recherche", then the form. */
async function startEdit() {
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-edit"));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
}

/** « Modifier mes précisions », or « Ajouter une précision »: the optional part of the form. */
async function openPrecisions() {
  await fireEvent.press(await screen.findByTestId("compose-precise"));
  expect(screen.getByTestId("compose-precisions")).toBeTruthy();
}

async function toReview() {
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-review")).toBeTruthy();
}

async function save() {
  await fireEvent.press(screen.getByTestId("edit-save"));
  await settle();
}

/** A request in the buyer's own words, sent to its category's shops (ADR-094). */
const WORDS = "Moulin à maïs électrique";
const inWords = () =>
  published({
    product: { kind: "wanted", title: WORDS, archived: false },
    requirements: [],
    category: { id: "cat_menager", name: "Électroménager" },
  });

test("a request in the buyer's own words: its form asks nothing of a catalog, and only what changed goes (ADR-094)", async () => {
  signIn();
  inWords();
  await startEdit();
  expect(within(screen.getByTestId("compose-product")).getByText(WORDS)).toBeTruthy();
  expect(world.calls.filter((call) => call.path.startsWith("/v1/catalog/entries/"))).toEqual([]);
  await openPrecisions();
  expect(screen.queryByText("Résolution")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "150000");
  await toReview();
  await save();
  expect(edits()).toHaveLength(1);
  expect(lastEdit()).toEqual({ max_total_xof: 150_000 });
  expect(sent("POST", "/v1/listed-product-searches")).toEqual([]);
});

test("a request in the buyer's own words takes a product of the catalog by « Changer de produit »", async () => {
  signIn();
  inWords();
  await startEdit();
  await fireEvent.press(screen.getByTestId("compose-change"));
  await fireEvent.changeText(await screen.findByTestId("find-words"), "smart tv");
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
  await fireEvent.press(await screen.findByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(within(await screen.findByTestId("compose-product")).getByText(HISENSE.title)).toBeTruthy();
  await toReview();
  await save();
  expect(lastEdit()).toMatchObject({ product: { entry_id: HISENSE.id, version: 1 } });
  expect(lastEdit()).not.toHaveProperty("wanted");
});

test("the form opens on the request's terms, budget included; nothing changed sends nothing", async () => {
  signIn();
  published();
  await startEdit();
  expect(screen.getByText(tb("edit.heading"))).toBeTruthy();
  // "Changer de produit" too (part 4g).
  expect(screen.getByTestId("compose-change")).toBeTruthy();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("1");
  expect(screen.getByTestId("compose-budget").props.value).toBe("185 000");
  // What it asks beyond them is said on one line, and opened to change it.
  expect(screen.getByTestId("compose-precisions-said").props.children).toBe(
    [tb("compose.precisions.required"), tb("compose.precisions.exactOnly"), tb("compose.precisions.description")].join(
      " · ",
    ),
  );
  await openPrecisions();
  expect(screen.getByTestId("compose-description").props.value).toBe("Pour le salon, avec la télécommande.");
  expect(checked("compose-alternatives")).toBe(false);

  // Nothing changed yet: « Vérifier mes modifications » waits, « Tu n’as rien modifié. » above it.
  expect(screen.getByTestId("edit-nothing")).toBeTruthy();
  expect(screen.getByTestId("edit-next")).toBeDisabled();
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(screen.queryByTestId("edit-review")).toBeNull();
  // A change frees it; the same value again holds it again.
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  expect(screen.queryByTestId("edit-nothing")).toBeNull();
  expect(screen.getByTestId("edit-next")).toBeEnabled();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "1");
  expect(screen.getByTestId("edit-nothing")).toBeTruthy();
  expect(screen.getByTestId("edit-next")).toBeDisabled();
  // Said to a screen reader on the button too.
  expect(screen.getByTestId("edit-next").props.accessibilityHint).toBe(tb("edit.nothing"));
  expect(edits()).toHaveLength(0);
});

test("a field cleared or not a whole number is a change: « Vérifier » free, its press says what's wrong", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "");
  expect(screen.queryByTestId("edit-nothing")).toBeNull();
  expect(screen.getByTestId("edit-next")).toBeEnabled();
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByText(tb("compose.quantityError"))).toBeTruthy();
  expect(screen.queryByTestId("edit-review")).toBeNull();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "1");
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "185000,5");
  expect(screen.queryByTestId("edit-nothing")).toBeNull();
  expect(screen.getByTestId("edit-next")).toBeEnabled();
  expect(edits()).toHaveLength(0);
});

test("a material edit: only what changed goes, at the version opened, and the counts follow", async () => {
  signIn();
  published({ offers_received: 3 });
  world.editOffers = { reconfirm: ["off_1", "off_2"], withdrawn: ["off_3"] };
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-open-resolution-uhd_4k"));
  await toReview();
  expect(screen.getByTestId("edit-material")).toBeTruthy();
  expect(screen.getByText(tb("edit.materialTitle"))).toBeTruthy();
  // Each field changed with its value before (F24, F31), then the conditions as shops will read them.
  expect(screen.getByTestId("edit-change-quantity-before").props.children).toBe("1");
  expect(screen.getByTestId("edit-change-quantity-after").props.children).toBe("2");
  expect(screen.getByTestId("edit-change-answer-resolution-before").props.children).toBe(tb("publish.dontKnow"));
  expect(screen.getByTestId("edit-change-answer-resolution-after").props.children).toBe(
    tb("compose.preference", { label: "4K" }),
  );
  expect(screen.getByTestId("edit-terms-quantity")).toBeTruthy();
  expect(screen.getByTestId("edit-terms-preference-resolution")).toBeTruthy();
  expect(screen.getByTestId("edit-zones")).toBeTruthy();
  // The budget for the new quantity, apart, for the buyer alone (T8).
  expect(screen.getByTestId("private-budget")).toBeTruthy();

  // Two quick presses: one edit.
  const button = screen.getByTestId("edit-save");
  await act(async () => {
    void fireEvent.press(button);
    void fireEvent.press(button);
    await Promise.resolve();
  });
  await settle();
  expect(edits()).toHaveLength(1);
  expect(edits()[0]?.ifMatch).toBe('"1"');
  expect(edits()[0]?.key).toBeUndefined();
  const body = lastEdit() ?? {};
  expect(Object.keys(body).sort()).toEqual(["quantity", "requirements"]);
  expect(body.quantity).toBe(2);
  expect(body.requirements).toEqual(
    expect.arrayContaining([
      { type: "choice", key: "resolution", importance: "preferred", source: "explicit", value: "uhd_4k" },
    ]),
  );
  // Nothing of the budget, which didn't change (T8).
  expect(JSON.stringify(body)).not.toContain("185000");

  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  expect(screen.getByText(tb("edit.doneReconfirm", { count: "2" }))).toBeTruthy();
  expect(screen.getByText(tb("edit.doneWithdrawnOne"))).toBeTruthy();
  expect(world.intents[0]?.quantity).toBe(2);
  expect(world.intents[0]?.revision).toBe(2);

  await fireEvent.press(screen.getByTestId("edit-see"));
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
});

test("a lower budget alone: not material, said so, and the shops told nothing", async () => {
  signIn();
  published({ offers_received: 1 });
  world.editOffers = { reconfirm: ["off_1"], withdrawn: [] };
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-budget"), "150000");
  await toReview();
  expect(screen.getByTestId("edit-minor")).toBeTruthy();
  expect(screen.queryByTestId("edit-material")).toBeNull();
  expect(screen.getByText(tb("edit.lowerBudget"))).toBeTruthy();
  expect(within(screen.getByTestId("private-budget")).getByTestId("private-budget-amount")).toBeTruthy();
  await save();
  expect(lastEdit()).toEqual({ max_total_xof: 150_000 });
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  expect(screen.getByText(tb("edit.doneMinor"))).toBeTruthy();
  // A minor edit keeps the request's revision: no shop has anything to confirm.
  expect(world.intents[0]?.revision).toBe(1);
  // Nothing of the edit or the request's budget kept on the phone (T8).
  expect(persisted()).not.toContain("150000");
  expect(persisted()).not.toContain("185000");
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  expect(JSON.stringify(stored)).not.toContain("150000");
  expect(JSON.stringify(stored)).not.toContain("185000");
});

test("the catalog moved since: changed requirements name the product's current version, a description alone doesn't", async () => {
  signIn();
  published();
  world.families = world.families.map((one) => (one.id === TV_FAMILY.id ? { ...one, version: 2 } : one));
  await startEdit();
  await openPrecisions();
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Pour la chambre.");
  await toReview();
  // No offer received: nothing waits for a shop, and nothing says so.
  expect(screen.getByText(tb("edit.minorNoneTitle"))).toBeTruthy();
  await save();
  expect(lastEdit()).toEqual({ description: "Pour la chambre." });
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  expect(screen.queryByText(tb("edit.doneMinor"))).toBeNull();
  await fireEvent.press(await screen.findByTestId("edit-see"));

  await fireEvent.press(await screen.findByTestId("manage-edit"));
  await screen.findByTestId("edit-form");
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-open-resolution-hd"));
  await toReview();
  expect(screen.getByText(tb("edit.materialNoneTitle"))).toBeTruthy();
  await save();
  expect(lastEdit()?.product).toEqual({ entry_id: TV_FAMILY.id, version: 2 });
  expect(edits()[1]?.ifMatch).toBe('"2"');
});

test("an answer lost: Réessayer sends the same edit, and the request read again says it was saved, once", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "3");
  await toReview();
  reply("PATCH /v1/intents/int_1", lostAfterDone);
  await save();
  expect(await screen.findByTestId("edit-stop-lost")).toBeTruthy();
  expect(world.intents[0]?.version).toBe(2);
  // The form stays shut while the try is held: only it may go again (F27).
  expect(screen.getByTestId("edit-keep-editing")).toBeDisabled();
  expect(screen.getByTestId("edit-save")).toBeDisabled();

  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(edits()).toHaveLength(2);
  expect(edits()[1]?.ifMatch).toBe('"1"');
  expect(edits()[1]?.body).toEqual(edits()[0]?.body);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  // Without the answer, the counts aren't known: none claimed.
  expect(screen.getByText(tb("edit.doneMaterial"))).toBeTruthy();
  expect(world.intents[0]?.version).toBe(2);
  expect(world.intents[0]?.quantity).toBe(3);
});

test("a try lost before it arrived, then changed on another phone: Réessayer finds it changed, nothing written over", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "3");
  await toReview();
  reply("PATCH /v1/intents/int_1", lostOnTheWay);
  await save();
  expect(await screen.findByTestId("edit-stop-lost")).toBeTruthy();
  const intent = world.intents[0];
  if (intent) Object.assign(intent, { version: 2, description: "Changée ailleurs." });

  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(edits()[1]?.ifMatch).toBe('"1"');
  expect(edits()[1]?.body).toEqual({ quantity: 3 });
  expect(await screen.findByTestId("edit-stop-changed")).toBeTruthy();
  expect(world.intents[0]?.quantity).toBe(1);
  expect(world.intents[0]?.description).toBe("Changée ailleurs.");
});

test("a held try goes again as it was sent, even once the catalog read again moved on", async () => {
  signIn();
  published();
  await startEdit();
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-open-resolution-hd"));
  await toReview();
  reply("PATCH /v1/intents/int_1", lostOnTheWay);
  await save();
  expect(await screen.findByTestId("edit-stop-lost")).toBeTruthy();
  world.families = world.families.map((one) => (one.id === TV_FAMILY.id ? { ...one, version: 2 } : one));
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.composeEntry(TV_FAMILY.id) });
    await jest.advanceTimersByTimeAsync(400);
  });

  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(edits()).toHaveLength(2);
  expect(edits()[1]?.body).toEqual(edits()[0]?.body);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
});

test("too many tries keep a lost try held; the next Réessayer finds it saved", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "3");
  await toReview();
  reply(
    "PATCH /v1/intents/int_1",
    lostAfterDone,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await save();
  expect(await screen.findByTestId("edit-stop-lost")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(await screen.findByTestId("edit-rate-limited")).toBeTruthy();
  // The lost try may have saved: the wait doesn't say nothing changed.
  expect(within(screen.getByTestId("edit-rate-limited")).getByText(tb("edit.lostBody"))).toBeTruthy();
  expect(screen.getByTestId("edit-keep-editing")).toBeDisabled();

  await save();
  expect(edits()).toHaveLength(3);
  expect(edits()[2]?.body).toEqual(edits()[0]?.body);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  expect(world.intents[0]?.version).toBe(2);
});

test("a first try refused for too many tries: the server's wait, and nothing changed", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "3");
  await toReview();
  reply(
    "PATCH /v1/intents/int_1",
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await save();
  expect(await screen.findByTestId("edit-rate-limited")).toBeTruthy();
  expect(within(screen.getByTestId("edit-rate-limited")).getByText(tb("manage.rateLimitedBody"))).toBeTruthy();
  expect(world.intents[0]?.version).toBe(1);
});

test("with a try held, leaving goes back to the request and reads it again", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "3");
  await toReview();
  reply("PATCH /v1/intents/int_1", lostAfterDone);
  await save();
  expect(await screen.findByTestId("edit-stop-lost")).toBeTruthy();
  const reads = sent("GET", "/v1/intents/int_1").length;
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  await settle();
  expect(sent("GET", "/v1/intents/int_1").length).toBeGreaterThan(reads);
  expect(edits()).toHaveLength(1);
});

test("changed on another phone meanwhile: never written over, and said", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  await toReview();
  // Another phone changed it, and this one read it again meanwhile: the edit stays about the
  // version it opened on.
  const intent = world.intents[0];
  if (intent) Object.assign(intent, { version: 2, description: "Changée ailleurs." });
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.intent("int_1") });
    await jest.advanceTimersByTimeAsync(400);
  });
  await save();
  expect(edits()[0]?.ifMatch).toBe('"1"');
  expect(await screen.findByTestId("edit-stop-changed")).toBeTruthy();
  expect(screen.getByTestId("edit-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(world.intents[0]?.quantity).toBe(1);
  await fireEvent.press(screen.getByTestId("edit-stop-see"));
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
});

test("no shop can take the new terms: nothing changed, and back to the form with the edit kept", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  await toReview();
  world.eligible = 0;
  await save();
  expect(await screen.findByTestId("edit-stop-none")).toBeTruthy();
  expect(world.intents[0]?.quantity).toBe(1);
  await fireEvent.press(screen.getByTestId("edit-stop-form"));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("2");
});

test("expired meanwhile, offline, the photo still checked: each said, nothing saved", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  await toReview();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await save();
  expect(await screen.findByTestId("edit-stop-offline")).toBeTruthy();
  expect(edits()).toHaveLength(0);
  // Only the notice's Réessayer sends again (handoff 4's part 4 notices).
  expect(screen.getByTestId("edit-save")).toBeDisabled();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();

  reply("PATCH /v1/intents/int_1", refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }));
  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(await screen.findByTestId("edit-stop-photo")).toBeTruthy();
  expect(screen.getByTestId("edit-retry")).toBeTruthy();

  reply("PATCH /v1/intents/int_1", refusal(422, "INVALID_REQUEST", { param: "version" }));
  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(await screen.findByTestId("edit-stop-productMoved")).toBeTruthy();
  // Its own button goes back to the form; the dock's and the save wait.
  expect(screen.getByTestId("edit-stop-form")).toBeEnabled();
  expect(screen.getByTestId("edit-keep-editing")).toBeDisabled();
  expect(screen.getByTestId("edit-save")).toBeDisabled();
  await fireEvent.press(screen.getByTestId("edit-stop-form"));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  await toReview();

  world.intentTime = "2026-12-16T08:00:00.000Z";
  await save();
  expect(await screen.findByTestId("edit-stop-expired")).toBeTruthy();
  // The request moved on: no way back into the form, and back goes to the request.
  expect(screen.queryByTestId("edit-keep-editing")).toBeNull();
  expect(world.intents[0]?.quantity).toBe(1);
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("request")).toBeTruthy();
});

test("leaving with changes asks first; leaving without changes doesn't", async () => {
  signIn();
  published();
  await startEdit();
  // Nothing changed: Back is the navigation's own, straight back to the request.
  await pressBack();
  await waitFor(() => {
    expect(screen.queryByTestId("edit-form")).toBeNull();
  });
  expect(screen.queryByTestId("edit-leave")).toBeNull();
  expect(screen.getByTestId("manage-commands")).toBeTruthy();

  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("edit-leave")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-leave-stay"));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("2");

  // The review goes back to the form.
  await toReview();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("edit-form")).toBeTruthy();

  expect(await pressBack()).toBe(true);
  await fireEvent.press(await screen.findByTestId("edit-leave-drop"));
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  expect(edits()).toHaveLength(0);
});

test("a contact detail in the new description is flagged before saving (T14)", async () => {
  signIn();
  published();
  await startEdit();
  await openPrecisions();
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Appelle-moi au 70 12 34 56.");
  await toReview();
  expect(screen.getByTestId("edit-contact")).toBeTruthy();
  // Back to the form, the words to change are there, not behind « Modifier les précisions ».
  await fireEvent.press(screen.getByTestId("edit-keep-editing"));
  expect((await screen.findByTestId("compose-description")).props.value).toBe("Appelle-moi au 70 12 34 56.");
});

test("the request's photo removed: an empty list goes, and the review says Retirée", async () => {
  signIn();
  published({
    photos: [
      {
        id: "pho_1",
        url: "https://example.supabase.co/object/sign/private/requests/upl_1?token=ticket-sentinel-1",
        url_expires_at: "2026-12-08T09:40:00.000Z",
      },
    ],
  });
  await startEdit();
  await openPrecisions();
  expect(screen.getByTestId("compose-photo-sent")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("compose-photo-remove"));
  await toReview();
  expect(within(screen.getByTestId("edit-change-photo")).getByText(tb("edit.photoRemoved"))).toBeTruthy();
  await save();
  expect(lastEdit()).toEqual({ photo_upload_ids: [] });
});

// A new photo whose upload lapsed before the save answers NOT_FOUND with no param, as a missing
// request does (the api lane's PR #148): the request read again says which.
test("a new photo gone before the save: said as the photo, the request's own kept, nothing saved", async () => {
  signIn();
  published({
    photos: [
      {
        id: "pho_1",
        url: "https://example.supabase.co/object/sign/private/requests/upl_1?token=ticket-sentinel-1",
        url_expires_at: "2026-12-08T09:40:00.000Z",
      },
    ],
  });
  await startEdit();
  // Replaced: the request's photo removed, a new one added.
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-photo-remove"));
  nextPhoto({ name: "tele.jpg" });
  await fireEvent.press(await screen.findByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  const uploadId = [...world.uploads.keys()].at(-1) ?? "";
  world.uploads.delete(uploadId);
  await toReview();
  await save();
  expect(await screen.findByTestId("edit-stop-photoGone")).toBeTruthy();
  expect(screen.getByText(tb("edit.photoGoneTitle"))).toBeTruthy();
  // One way back to the form, the notice's (F32): the dock's waits, and so does the save of an edit
  // that may now be empty.
  expect(screen.getByTestId("edit-stop-form")).toBeEnabled();
  expect(screen.getByTestId("edit-keep-editing")).toBeDisabled();
  expect(screen.getByTestId("edit-save")).toBeDisabled();
  expect(lastEdit()).toEqual({ photo_upload_ids: [uploadId] });
  expect(world.intents[0]?.photos.map((one) => one.id)).toEqual(["pho_1"]);
  // Back to the form: the request's own photo, and nothing left to save.
  await fireEvent.press(screen.getByTestId("edit-stop-form"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-nothing")).toBeTruthy();
  expect(edits()).toHaveLength(1);
});

test("a new photo gone before the save, on a request with none: the form back to no photo", async () => {
  signIn();
  published();
  await startEdit();
  nextPhoto({ name: "tele.jpg" });
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  world.uploads.delete([...world.uploads.keys()].at(-1) ?? "");
  await toReview();
  await save();
  expect(await screen.findByTestId("edit-stop-photoGone")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-stop-form"));
  await settle();
  // No photo said, and one may be added again.
  expect(await screen.findByTestId("compose-photo-add")).toBeTruthy();
  expect(screen.queryByTestId("compose-photo-sent")).toBeNull();
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-nothing")).toBeTruthy();
  expect(world.intents[0]?.photos).toEqual([]);
});

test("a new photo refused and the request not read again: said as a failure, nothing claimed", async () => {
  signIn();
  published();
  await startEdit();
  nextPhoto({ name: "tele.jpg" });
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  world.uploads.delete([...world.uploads.keys()].at(-1) ?? "");
  await toReview();
  reply("GET /v1/intents/int_1", refusal(503, "SERVICE_UNAVAILABLE"));
  await save();
  expect(await screen.findByTestId("edit-stop-failed")).toBeTruthy();
  expect(screen.queryByTestId("edit-stop-photoGone")).toBeNull();
  expect(screen.queryByTestId("request-gone")).toBeNull();
});

test("a new photo refused and the request changed meanwhile: said as changed, not the photo", async () => {
  signIn();
  published();
  await startEdit();
  nextPhoto({ name: "tele.jpg" });
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  world.uploads.delete([...world.uploads.keys()].at(-1) ?? "");
  await toReview();
  // Edited elsewhere since the form opened (another phone): a later version.
  const intent = world.intents[0];
  if (intent) intent.version += 1;
  reply("PATCH /v1/intents/int_1", refusal(404, "NOT_FOUND"));
  await save();
  expect(await screen.findByTestId("edit-stop-changed")).toBeTruthy();
  expect(screen.queryByTestId("edit-stop-photoGone")).toBeNull();
});

test("a new photo and a request gone meanwhile: said as the request gone, not the photo", async () => {
  signIn();
  published();
  await startEdit();
  nextPhoto({ name: "tele.jpg" });
  await openPrecisions();
  await fireEvent.press(screen.getByTestId("compose-photo-add"));
  await settle();
  expect(await screen.findByTestId("compose-photo-sent")).toBeTruthy();
  world.intents.length = 0;
  await toReview();
  await save();
  expect(await screen.findByTestId("request-gone")).toBeTruthy();
  expect(screen.queryByTestId("edit-stop-photoGone")).toBeNull();
});

/** B05 inside the edit: the words searched. */
async function searchFor(words: string) {
  await fireEvent.changeText(await screen.findByTestId("find-words"), words);
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
}

const resolution4k = {
  type: "choice" as const,
  key: "resolution",
  label: "Résolution",
  display: "4K",
  value: "uhd_4k",
  importance: "preferred" as const,
  source: "explicit" as const,
};

/** The Hisense model, new only, and stating its resolution when `stated`. */
function hisenseNewOnly(stated = false) {
  world.entries = world.entries.map((one) =>
    one.id === HISENSE.id
      ? {
          ...one,
          conditions: ["new"],
          attributes: stated
            ? [
                ...one.attributes,
                {
                  type: "choice",
                  key: "resolution",
                  label: "Résolution",
                  value: "full_hd",
                  display: "Full HD",
                  on_card: true,
                },
              ]
            : one.attributes,
        }
      : one,
  );
}

test("Changer de produit: B05 inside the edit, then one edit with the new product and the requirements whole", async () => {
  signIn();
  const intent = published({ offers_received: 2, condition: "used" });
  intent.requirements = [...intent.requirements, resolution4k];
  world.editOffers = { reconfirm: ["off_1"], withdrawn: ["off_2"] };
  hisenseNewOnly();
  // Trouve-moi ça's own draft, on the phone: the edit leaves it as it is (T66).
  // Kept now: a draft kept more than KEPT_DAYS ago is deleted when read, whatever the day the test runs.
  await saveDraft("tag-ben", { words: "polo", chosen: null, keptAt: new Date().toISOString() });
  const draftBefore = await AsyncStorage.getItem(FIND_DRAFT);
  await startEdit();
  await openPrecisions();
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Pour la chambre.");
  await fireEvent.press(screen.getByTestId("compose-change"));

  // B05 for the edit alone: the request's zones, no count, nothing kept as Trouve-moi ça's draft.
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(screen.getByTestId("edit-product-intro")).toBeTruthy();
  expect(within(screen.getByTestId("find")).getByText(tb("edit.productTitle"))).toBeTruthy();
  await searchFor("hisense");
  expect(within(screen.getByTestId("find-zones")).getByText("Gounghin · Pissy")).toBeTruthy();
  expect(screen.queryByTestId(`find-count-${HISENSE.id}`)).toBeNull();
  expect(sent("POST", "/v1/catalog/counts")).toHaveLength(0);
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();

  // The form on the model: the description changed before kept, the 4K preference too (it asks it).
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(within(screen.getByTestId("compose-product")).getByText(HISENSE.title)).toBeTruthy();
  await openPrecisions();
  expect(screen.getByTestId("compose-description").props.value).toBe("Pour la chambre.");
  expect(checked("compose-open-resolution-uhd_4k")).toBe(true);
  // "Occasion" isn't the model's: its one condition.
  expect(checked("compose-condition-new")).toBe(true);
  await toReview();
  expect(within(screen.getByTestId("edit-change-product")).getByText(HISENSE.title)).toBeTruthy();
  expect(within(screen.getByTestId("edit-change-product-before")).getByText(TV_FAMILY.title)).toBeTruthy();
  expect(screen.getByText(tb("edit.materialTitle"))).toBeTruthy();
  // The family's own screen size goes with it, unsaid.
  expect(screen.queryByTestId("edit-change-dropped-ecran_pouces")).toBeNull();

  await save();
  expect(edits()).toHaveLength(1);
  const body = lastEdit() ?? {};
  expect(Object.keys(body).sort()).toEqual(["condition", "description", "product", "requirements"]);
  expect(body.product).toEqual({ entry_id: HISENSE.id, version: 1 });
  expect(body.condition).toBe("new");
  expect(body.requirements).toEqual([
    { type: "choice", key: "resolution", value: "uhd_4k", importance: "preferred", source: "explicit" },
  ]);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  // What the offers become (F26).
  expect(screen.getByTestId("edit-done-line-0").props.children).toBe(tb("edit.doneReconfirmOne"));
  expect(screen.getByTestId("edit-done-line-1").props.children).toBe(tb("edit.doneWithdrawnOne"));
  expect(world.intents[0]?.revision).toBe(2);
  expect(world.intents[0]?.product).toMatchObject({ kind: "variant", entry_id: HISENSE.id, title: HISENSE.title });
  // Trouve-moi ça's draft, on the phone, as it was (T66); nothing of the edit's search persisted.
  expect(await AsyncStorage.getItem(FIND_DRAFT)).toBe(draftBefore);
  expect(persisted()).not.toContain("hisense");
});

test("a family's Garder toutes les marques from inside the edit; back from B05 keeps the edit as it was", async () => {
  signIn();
  published({
    product: { kind: "variant", entry_id: HISENSE.id, version: 1, title: HISENSE.title, archived: false },
    requirements: [],
  });
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");

  // Back, by the header and by Android's Back, keeps the edit.
  await fireEvent.press(screen.getByTestId("compose-change"));
  await screen.findByTestId("find");
  await fireEvent.press(screen.getByLabelText(tb("edit.reviewBack")));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("2");
  await fireEvent.press(screen.getByTestId("compose-change"));
  await searchFor("smart");
  await fireEvent.press(screen.getByTestId(`find-choose-${TV_FAMILY.id}`));
  await settle();
  // The family at once; its models are opened from the form, and Back or « Garder toutes les marques »
  // keeps it.
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("compose-choose-model"));
  await settle();
  expect(await screen.findByTestId(`find-choose-${HISENSE.id}`)).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("compose-choose-model"));
  await settle();
  await fireEvent.press(await screen.findByTestId("find-keep-all"));
  await settle();

  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(within(screen.getByTestId("compose-product")).getByText(TV_FAMILY.title)).toBeTruthy();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("2");
  await toReview();
  await save();
  const body = lastEdit() ?? {};
  expect(body.product).toEqual({ entry_id: TV_FAMILY.id, version: 1 });
  expect(body.quantity).toBe(2);
  // Every attribute the family requires, as it fixes them.
  expect((body.requirements as { key: string; source: string }[]).map((one) => [one.key, one.source])).toEqual([
    ["ecran_pouces", "default"],
    ["smart_tv", "default"],
    ["wifi", "default"],
  ]);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
});

test("an archived product's request: Modifier ma recherche shows, and its edit chooses another product", async () => {
  signIn();
  const intent = published({
    product: { kind: "family", entry_id: TV_FAMILY.id, version: 1, title: TV_FAMILY.title, archived: true },
    condition: "used",
  });
  intent.requirements = [...intent.requirements, resolution4k];
  // The model is new only, and fixes its resolution: the buyer's 4K preference doesn't apply.
  hisenseNewOnly(true);
  world.families = world.families.map((one) => (one.id === TV_FAMILY.id ? { ...one, status: "archived" } : one));
  await open("/recherches/int_1");
  expect(await screen.findByTestId("request-archived")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("manage-edit"));
  expect(await screen.findByTestId("compose-gone")).toBeTruthy();
  expect(screen.getByText(tb("edit.goneTitle"))).toBeTruthy();
  expect(screen.getByTestId("edit-see")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-choose-product"));
  await searchFor("hisense");
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  // The request's own terms carried: its budget; its condition one the model allows.
  expect(screen.getByTestId("compose-budget").props.value).toBe("185 000");
  expect(checked("compose-condition-new")).toBe(true);
  await toReview();
  expect(within(screen.getByTestId("edit-change-product-before")).getByText(TV_FAMILY.title)).toBeTruthy();
  expect(
    within(screen.getByTestId("edit-change-dropped-resolution")).getByText(tb("edit.droppedProduct")),
  ).toBeTruthy();
  await save();
  expect(Object.keys(lastEdit() ?? {}).sort()).toEqual(["condition", "product", "requirements"]);
  expect(lastEdit()?.product).toEqual({ entry_id: HISENSE.id, version: 1 });
  expect(lastEdit()?.condition).toBe("new");
  expect(lastEdit()?.requirements).toEqual([]);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
});

test("the new product archived meanwhile: nothing saved, said, and back to choosing", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.press(screen.getByTestId("compose-change"));
  await searchFor("hisense");
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  await screen.findByTestId("edit-form");
  await toReview();
  world.entries = world.entries.map((one) => (one.id === HISENSE.id ? { ...one, status: "archived" } : one));
  await save();
  expect(await screen.findByText(tb("edit.productGoneTitle"))).toBeTruthy();
  expect(screen.getByTestId("edit-save").props.accessibilityState).toMatchObject({ disabled: true });
  expect(world.intents[0]?.product.entry_id).toBe(TV_FAMILY.id);
  // Back from the review: the form's place says the product is gone; nothing to save there.
  await fireEvent.press(screen.getByLabelText(tb("edit.reviewBack")));
  expect(await screen.findByText(tb("edit.productGoneBody"))).toBeTruthy();
  expect(screen.queryByTestId("edit-next")).toBeNull();
  await fireEvent.press(screen.getByTestId("edit-choose-product"));
  expect(await screen.findByTestId("find")).toBeTruthy();
  // Back: the request's own product again, nothing to save.
  await fireEvent.press(screen.getByLabelText(tb("edit.reviewBack")));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(within(screen.getByTestId("compose-product")).getByText(TV_FAMILY.title)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-nothing")).toBeTruthy();
  expect(edits()).toHaveLength(1);
});

test("a product chosen that can't be read: said, and choosing again returns to the request's own product", async () => {
  signIn();
  published();
  await startEdit();
  await fireEvent.press(screen.getByTestId("compose-change"));
  await searchFor("hisense");
  // Archived between the search and the choice.
  world.entries = world.entries.map((one) => (one.id === HISENSE.id ? { ...one, status: "archived" } : one));
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  expect(await screen.findByText(tb("edit.productGoneTitle"))).toBeTruthy();
  expect(screen.getByTestId("edit-see")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("edit-choose-product"));
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(within(screen.getByTestId("compose-product")).getByText(TV_FAMILY.title)).toBeTruthy();
  expect(edits()).toHaveLength(0);
});

test("a request no longer active opens no edit, even by its route", async () => {
  signIn();
  published({ state: "reserved" });
  await open("/recherches/int_1/modifier");
  expect(await screen.findByTestId("edit-blocked")).toBeTruthy();
  expect(screen.getByText(tb("edit.blockedTitle"))).toBeTruthy();
});

test("back on the request's own product after another, the request's answers come back", async () => {
  signIn();
  const intent = published();
  intent.requirements = [...intent.requirements, resolution4k];
  hisenseNewOnly(true);
  await startEdit();
  await openPrecisions();
  expect(checked("compose-open-resolution-uhd_4k")).toBe(true);
  await fireEvent.press(screen.getByTestId("compose-change"));
  await searchFor("hisense");
  await fireEvent.press(screen.getByTestId(`find-choose-${HISENSE.id}`));
  await settle();
  // The model fixes its resolution: no question on it.
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  await openPrecisions();
  expect(screen.queryByTestId("compose-open-resolution-uhd_4k")).toBeNull();
  await fireEvent.press(screen.getByTestId("compose-change"));
  await searchFor("smart");
  await fireEvent.press(screen.getByTestId(`find-choose-${TV_FAMILY.id}`));
  await settle();
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
  expect(within(screen.getByTestId("compose-product")).getByText(TV_FAMILY.title)).toBeTruthy();
  await openPrecisions();
  expect(checked("compose-open-resolution-uhd_4k")).toBe(true);
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-nothing")).toBeTruthy();
});
