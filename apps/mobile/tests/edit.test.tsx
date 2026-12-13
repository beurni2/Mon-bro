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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import {
  app,
  ben,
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
const persisted = () => JSON.stringify(dehydrate(queryClient, persistOptions.dehydrateOptions));
const edits = () => sent("PATCH", "/v1/intents/int_1");
const lastEdit = () => edits().at(-1)?.body as Record<string, unknown> | undefined;

/** From the detail, "Modifier ma recherche", then the form. */
async function startEdit() {
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-edit"));
  expect(await screen.findByTestId("edit-form")).toBeTruthy();
}

async function toReview() {
  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-review")).toBeTruthy();
}

async function save() {
  await fireEvent.press(screen.getByTestId("edit-save"));
  await settle();
}

test("the form opens on the request's terms, budget included; nothing changed sends nothing", async () => {
  signIn();
  published();
  await startEdit();
  expect(screen.getByText(tb("edit.heading"))).toBeTruthy();
  // No "Changer de produit" in an edit (part 4g's).
  expect(screen.queryByTestId("compose-change")).toBeNull();
  expect(screen.getByTestId("compose-quantity").props.value).toBe("1");
  expect(screen.getByTestId("compose-budget").props.value).toBe("185 000");
  expect(screen.getByTestId("compose-description").props.value).toBe("Pour le salon, avec la télécommande.");
  expect(screen.getByTestId("compose-alternatives-no").props.accessibilityState).toMatchObject({ checked: true });

  await fireEvent.press(screen.getByTestId("edit-next"));
  expect(await screen.findByTestId("edit-nothing")).toBeTruthy();
  expect(screen.queryByTestId("edit-review")).toBeNull();
  expect(edits()).toHaveLength(0);
});

test("a material edit: only what changed goes, at the version opened, and the counts follow", async () => {
  signIn();
  published({ offers_received: 3 });
  world.editOffers = { reconfirm: ["off_1", "off_2"], withdrawn: ["off_3"] };
  await startEdit();
  await fireEvent.changeText(screen.getByTestId("compose-quantity"), "2");
  await fireEvent.press(screen.getByTestId("compose-open-resolution-uhd_4k"));
  await toReview();
  expect(screen.getByTestId("edit-material")).toBeTruthy();
  expect(screen.getByText(tb("edit.materialTitle"))).toBeTruthy();
  expect(screen.getByTestId("edit-change-quantity")).toBeTruthy();
  expect(screen.getByTestId("edit-change-requirements")).toBeTruthy();
  expect(screen.getByTestId("edit-change-preference-resolution")).toBeTruthy();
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
  expect(screen.getByText(tb("edit.doneVersion", { version: "2" }))).toBeTruthy();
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
  // "Version N" is the request's revision, as its detail says: unchanged by a minor edit.
  expect(screen.getByText(tb("edit.doneVersion", { version: "1" }))).toBeTruthy();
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
  // The form stays shut while the try is held: only it may go again.
  expect(screen.queryByTestId("edit-keep-editing")).toBeNull();

  await fireEvent.press(screen.getByTestId("edit-retry"));
  await settle();
  expect(edits()).toHaveLength(2);
  expect(edits()[1]?.ifMatch).toBe('"1"');
  expect(edits()[1]?.body).toEqual(edits()[0]?.body);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  // Without the answer, the counts aren't known: none claimed.
  expect(screen.getByText(tb("edit.doneMaterial"))).toBeTruthy();
  expect(screen.getByText(tb("edit.doneVersion", { version: "2" }))).toBeTruthy();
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
  expect(screen.queryByTestId("edit-keep-editing")).toBeNull();

  await save();
  expect(edits()).toHaveLength(3);
  expect(edits()[2]?.body).toEqual(edits()[0]?.body);
  expect(await screen.findByTestId("edit-done")).toBeTruthy();
  expect(world.intents[0]?.version).toBe(2);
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
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();

  reply("PATCH /v1/intents/int_1", refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }));
  await save();
  expect(await screen.findByTestId("edit-stop-photo")).toBeTruthy();
  expect(screen.getByTestId("edit-retry")).toBeTruthy();

  reply("PATCH /v1/intents/int_1", refusal(422, "INVALID_REQUEST", { param: "version" }));
  await save();
  expect(await screen.findByTestId("edit-stop-productMoved")).toBeTruthy();
  // Its own button goes back to the form; no second link for it.
  expect(screen.getByTestId("edit-stop-form")).toBeTruthy();
  expect(screen.queryByTestId("edit-keep-editing")).toBeNull();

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
  // Nothing changed: Back goes straight back to the request.
  expect(await pressBack()).toBe(false);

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
  await fireEvent.changeText(screen.getByTestId("compose-description"), "Appelle-moi au 70 12 34 56.");
  await toReview();
  expect(screen.getByTestId("edit-contact")).toBeTruthy();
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
  expect(screen.getByTestId("compose-photo-sent")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("compose-photo-remove"));
  await toReview();
  expect(within(screen.getByTestId("edit-change-photo")).getByText(tb("edit.photoRemoved"))).toBeTruthy();
  await save();
  expect(lastEdit()).toEqual({ photo_upload_ids: [] });
});

test("Modifier ma recherche only on an active request whose product can still be read", async () => {
  signIn();
  published({
    product: { kind: "family", entry_id: TV_FAMILY.id, version: 1, title: TV_FAMILY.title, archived: true },
  });
  await open("/recherches/int_1");
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  expect(screen.queryByTestId("manage-edit")).toBeNull();
  expect(screen.getByTestId("manage-zones")).toBeTruthy();
});

test("a request no longer active opens no edit, even by its route", async () => {
  signIn();
  published({ state: "reserved" });
  await open("/recherches/int_1/modifier");
  expect(await screen.findByTestId("edit-blocked")).toBeTruthy();
  expect(screen.getByText(tb("edit.blockedTitle"))).toBeTruthy();
});
