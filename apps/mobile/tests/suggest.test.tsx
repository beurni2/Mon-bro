// A buyer's suggestion of a missing product, as a buyer makes and follows it
// (docs/plans/stage-2-app-requests.md, part 4d), over Expo Router's testing library and the fake API
// in tests/fake-api.ts:
// - B05 with nothing found: "Proposer ce produit" for a signed-in buyer keeps the words and opens
//   Suggérer un produit on them; a guest sees no button and reads it needs an account;
// - "Envoyer ma suggestion" sends the product's fields alone (no budget, zone or phone), once, under
//   one key across its tries, kept with the draft before it goes (T54), so a restart sends it again;
//   nothing goes without a name; an email address or a link is refused on its field before anything
//   goes, a number is said first and "Envoyer tel quel" sends the same body and key (T14, FQ80); the
//   server's INVALID_REQUEST is said on the field it names; once sent, Suggestion envoyée opens over
//   Recherches and the draft names the suggestion;
// - Recherches shows "Brouillons privés": the draft that waits on a suggestion and each suggestion's
//   card, kept on the phone by its cards' fields alone (T9, T52); none without suggestions;
// - Ma suggestion: the answer to Studio's question with `If-Match` and one key across its tries; a
//   suggestion that moved meanwhile read again and said; an address refused, a number said first;
//   a resolved one's "Vérifier le produit et reprendre" keeps the entry with the draft's terms and
//   opens the composer (T64), "Ce n'est pas mon produit" opens B05 on the name; a refusal with its
//   reason; another buyer's (NOT_FOUND) reads as gone (T7);
// - since `app/st2a-frames-suggestions` (handoff 4's part 4, F40 and F41): an answer with no answer
//   back holds its words and its send until « Réessayer », and stays held when the screen opens again
//   while the suggestion waits at the version it went with, never on the phone; too many tries hold
//   the send while the server's wait runs down.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatFullDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import { tooManyTitle } from "../src/screens/failures.ts";
import type { Terms } from "../src/requests/terms.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  HISENSE,
  installFakeApi,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  suggested,
  TCL,
  TV_FAMILY,
  world,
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

const SERVER_AT = "2026-12-09T08:00:00.000Z";
const recently = () => new Date(Date.now() - 60_000).toISOString();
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

async function open(url: string, draft?: Partial<FindDraft>) {
  if (draft) await saveDraft(TAG, { words: "ventilateur sur pied", chosen: null, keptAt: recently(), ...draft });
  await renderRouter(app, { initialUrl: url });
  await settle();
}

async function search(words: string) {
  await fireEvent.changeText(await screen.findByTestId("find-words"), words);
  await fireEvent(screen.getByTestId("find-words"), "submitEditing");
  await settle();
}

const kept = async () => {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  return raw === null ? null : (JSON.parse(raw) as { tag: string; draft: FindDraft }).draft;
};

const lost = () => Promise.reject(new TypeError("Network request failed"));
const posts = () => sent("POST", "/v1/catalog/suggestions");
const value = (testID: string) => screen.getByTestId(testID).props.value as string;

async function type(testID: string, text: string) {
  await fireEvent.changeText(await screen.findByTestId(testID), text);
}

async function press(testID: string) {
  await fireEvent.press(await screen.findByTestId(testID));
  await settle();
}

test("nothing found: a signed-in buyer's Proposer ce produit keeps the words and opens Suggérer un produit on them", async () => {
  signIn();
  await open("/trouve-moi-ca");
  await search("ventilateur sur pied");
  expect(await screen.findByTestId("find-none")).toBeTruthy();
  expect(within(screen.getByTestId("find-private")).getByText(tb("find.privateBody"))).toBeTruthy();
  await press("find-suggest");
  expect(await screen.findByTestId("suggest")).toBeTruthy();
  expect(value("suggest-name")).toBe("ventilateur sur pied");
  expect((await kept())?.words).toBe("ventilateur sur pied");
  expect(posts()).toHaveLength(0);
});

test("nothing found: a guest sees no Proposer ce produit, reads it needs an account, and Suggérer un produit sends them back", async () => {
  await open("/trouve-moi-ca");
  await search("ventilateur sur pied");
  expect(await screen.findByTestId("find-none")).toBeTruthy();
  expect(screen.queryByTestId("find-suggest")).toBeNull();
  expect(within(screen.getByTestId("find-private")).getByText(tb("find.suggestGuest"))).toBeTruthy();
  expect(screen.getByTestId("find-keep-draft")).toBeTruthy();

  await act(() => {
    navigation.push("/trouve-moi-ca/suggerer");
  });
  await settle();
  expect(screen.queryByTestId("suggest")).toBeNull();
  expect(screen.getByTestId("find")).toBeTruthy();
});

test("Envoyer ma suggestion sends the product's fields alone, once, and opens Suggestion envoyée over Recherches with the draft linked", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", { terms: terms() });
  // The draft's card: the product as typed, its condition and quantity, seen by no shop.
  const card = await screen.findByTestId("suggest-draft");
  expect(within(card).getByText("ventilateur sur pied")).toBeTruthy();
  expect(
    within(card).getByText(`${tb("compose.conditions.new")} · ${tb("mine.quantityLine", { count: "1" })}`),
  ).toBeTruthy();
  await type("suggest-brand", " Binatone ");
  expect(within(screen.getByTestId("suggest-draft")).getByText("ventilateur sur pied · Binatone")).toBeTruthy();
  await type("suggest-details", "Trois vitesses, 40 cm.");
  await press("suggest-send");

  expect(posts()).toHaveLength(1);
  // The product's fields, trimmed, and nothing else: no budget, zone, phone or description (T8).
  expect(posts()[0]?.body).toEqual({
    product_name: "ventilateur sur pied",
    brand: "Binatone",
    details: "Trois vitesses, 40 cm.",
  });
  expect(posts()[0]?.key).toMatch(/^00000000-/);
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
  const at = screen.getByTestId("suggest-sent-at");
  expect(at.props.accessibilityLabel).toBe(
    tb("suggest.sent.at", { when: formatFullDateTime(new Date(world.intentTime)) }),
  );
  expect(within(screen.getByTestId("suggest-draft")).getByText("ventilateur sur pied · Binatone")).toBeTruthy();
  const draft = await kept();
  expect(draft?.suggestion).toEqual({ id: "sug_1", name: "ventilateur sur pied", brand: "Binatone" });
  expect(draft?.suggesting).toBeUndefined();
  expect(draft?.terms?.budget).toBe("150000");

  // Voir dans Recherches: the list under it, with the draft and the suggestion.
  await press("suggest-sent-see");
  expect(await screen.findByTestId("searches")).toBeTruthy();
  expect(screen.getByTestId("searches-none-published")).toBeTruthy();
  expect(screen.getByTestId("searches-draft")).toBeTruthy();
  expect(
    within(screen.getByTestId("suggestion-sug_1-status")).getByText(
      tb("suggest.card.badge", { status: tb("suggest.status.submitted") }),
    ),
  ).toBeTruthy();
});

test("nothing goes without a name; an email address or a messaging link is refused on its field", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-name", "  ");
  await press("suggest-send");
  expect(screen.getByText(tb("suggest.errors.name"))).toBeTruthy();
  expect(posts()).toHaveLength(0);

  await type("suggest-name", "Ventilateur sur pied");
  await type("suggest-brand", "t.me/binatone_bf");
  await type("suggest-details", "Écris à awa@exemple.com");
  await press("suggest-send");
  expect(screen.getAllByText(tb("suggest.errors.address"))).toHaveLength(2);
  expect(posts()).toHaveLength(0);
});

test("a number is said first; Modifier goes back to the form, and Envoyer tel quel sends the same body under one key", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-details", "Référence au dos : 70 12 34 56.");
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-contact")).toBeTruthy();
  expect(screen.getByText("Référence au dos : 70 12 34 56.")).toBeTruthy();
  expect(posts()).toHaveLength(0);
  await press("suggest-contact-edit");
  expect(value("suggest-details")).toBe("Référence au dos : 70 12 34 56.");

  await press("suggest-send");
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-contact-send");
  // The answer was lost: back on the form, which says so; its retry isn't warned again.
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  await press("suggest-retry");
  expect(posts()).toHaveLength(2);
  expect(posts()[1]?.key).toBe(posts()[0]?.key);
  expect(posts()[1]?.body).toEqual(posts()[0]?.body);
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
  expect(world.suggestions).toHaveLength(1);
});

test("a lost answer keeps its key with the draft: a try after a restart opens on what went and sends the same key, a changed suggestion a new one", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-name", "Ventilateur Binatone");
  await type("suggest-brand", "Binatone");
  await type("suggest-details", "Trois vitesses, 40 cm.");
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  expect(screen.getByText(tb("suggest.lostBody"))).toBeTruthy();
  const first = posts()[0]?.key;
  const pending = (await kept())?.suggesting;
  expect(pending?.key).toBe(first);
  expect(pending?.sent).toEqual({ name: "Ventilateur Binatone", brand: "Binatone", details: "Trois vitesses, 40 cm." });

  // A restart: the cache and the screens go, the draft stays on the phone, and the form opens on
  // the fields that went, not the search's words.
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggerer" });
  await settle();
  expect(value("suggest-name")).toBe("Ventilateur Binatone");
  expect(value("suggest-brand")).toBe("Binatone");
  expect(value("suggest-details")).toBe("Trois vitesses, 40 cm.");
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-send");
  expect(posts()[1]?.key).toBe(first);
  expect(posts()[1]?.body).toEqual(posts()[0]?.body);

  // Until an answer comes, the form holds what went (handoff 4's part 3 F15): « Réessayer » sends it
  // again, and the send button waits.
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  expect(screen.getByTestId("suggest-retry")).toBeTruthy();
  expect(screen.getByTestId("suggest-brand").props.editable).toBe(false);
  expect(screen.getByTestId("suggest-send").props.accessibilityState).toMatchObject({ disabled: true });

  // Another suggestion, once the form is opened again, is another command.
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggerer" });
  await settle();
  await type("suggest-brand", "Tefal");
  await press("suggest-send");
  expect(posts()).toHaveLength(3);
  expect(posts()[2]?.key).not.toBe(first);
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
});

test("the server's refusal is said on the field it names, and the next try is a new command", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-brand", "Binatone");
  reply("POST /v1/catalog/suggestions", refusal(422, "INVALID_REQUEST", { param: "brand" }));
  await press("suggest-send");
  expect(screen.getByText(tb("suggest.errors.text"))).toBeTruthy();
  expect(screen.getByTestId("suggest")).toBeTruthy();
  expect((await kept())?.suggesting).toBeUndefined();
  await press("suggest-send");
  expect(posts()).toHaveLength(2);
  expect(posts()[1]?.key).not.toBe(posts()[0]?.key);
});

test("an answer lost after the server kept the suggestion: the try sends the same key and gets that suggestion back, never a second", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  reply("POST /v1/catalog/suggestions", (next) => {
    next();
    return lost();
  });
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  expect(world.suggestions).toHaveLength(1);
  await press("suggest-retry");
  expect(posts()[1]?.key).toBe(posts()[0]?.key);
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
  expect(world.suggestions).toHaveLength(1);
  expect((await kept())?.suggestion?.id).toBe("sug_1");
});

test("too many tries judge nothing: the server's wait said; after a try with no answer the key stays, a first try's goes", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  const offline = async (to: boolean) => {
    await act(() => {
      onlineManager.setOnline(!to);
    });
  };
  // A first try refused for too many tries: the wait said, nothing went, so nothing is held, and
  // offline afterwards nothing says a try may have gone.
  reply("POST /v1/catalog/suggestions", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:30" }))).toBeTruthy();
  expect(screen.getByText(tb("suggest.rateLimitedBody"))).toBeTruthy();
  expect(screen.queryByTestId("suggest-retry")).toBeNull();
  expect((await kept())?.suggesting).toBeUndefined();
  // The send button waits for the wait's end (handoff 4's part 3 F17).
  expect(screen.getByTestId("suggest-send").props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  await offline(true);
  await press("suggest-send");
  expect(screen.getByTestId("suggest-offline")).toBeTruthy();
  await offline(false);

  // After a try with no answer, a refusal that judged nothing can't say nothing went: the key stays.
  reply("POST /v1/catalog/suggestions", lost, refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("suggest-retry");
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  await press("suggest-retry");
  expect(await screen.findByTestId("suggest-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("suggest.lostBody"))).toBeTruthy();
  expect((await kept())?.suggesting?.key).toBe(posts()[1]?.key);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  await offline(true);
  await press("suggest-send");
  expect(screen.getByTestId("suggest-lost")).toBeTruthy();
  await offline(false);
  await press("suggest-retry");
  expect(posts()).toHaveLength(4);
  expect(posts()[0]?.key).not.toBe(posts()[1]?.key);
  expect(
    new Set(
      posts()
        .slice(1)
        .map((one) => one.key),
    ).size,
  ).toBe(1);
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
});

test("a try of other words refused for too many tries gives back the try with no answer before it", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  const first = (await kept())?.suggesting;
  expect(first?.key).toBe(posts()[0]?.key);
  // Other words, once the form is opened again (it holds what went until then): another command,
  // refused without being judged; the lost try stays held.
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggerer" });
  await settle();
  await type("suggest-brand", "Hisense");
  reply("POST /v1/catalog/suggestions", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("suggest.rateLimitedBody"))).toBeTruthy();
  expect(posts()[1]?.key).not.toBe(first?.key);
  expect((await kept())?.suggesting).toEqual(first);
});

test("a number in the details: every text shown as it will go, the one with the number marked, and the draft (handoff 4's part 3 F13)", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-name", "Téléviseur 43 pouces");
  await type("suggest-brand", "TCL");
  await type("suggest-details", "Vue chez un vendeur au 70 12 34 56.");
  await press("suggest-send");
  const contact = within(await screen.findByTestId("suggest-contact"));
  expect(contact.getByText(tb("suggest.to"))).toBeTruthy();
  expect(contact.getByText(tb("suggest.contactTitle"))).toBeTruthy();
  expect(within(contact.getByTestId("suggest-contact-field-0")).getByText("Téléviseur 43 pouces")).toBeTruthy();
  expect(within(contact.getByTestId("suggest-contact-field-1")).getByText("TCL")).toBeTruthy();
  expect(contact.queryByTestId("suggest-contact-flagged-0")).toBeNull();
  expect(contact.queryByTestId("suggest-contact-flagged-1")).toBeNull();
  expect(
    within(contact.getByTestId("suggest-contact-flagged-2")).getByText("Vue chez un vendeur au 70 12 34 56."),
  ).toBeTruthy();
  expect(contact.getByTestId("suggest-draft")).toBeTruthy();
  // Not by its red edge alone: a screen reader hears the warning with the text (T49).
  expect(
    contact.getByLabelText(
      `${tb("suggest.details")}, Vue chez un vendeur au 70 12 34 56., ${tb("suggest.contactTitle")}`,
    ),
  ).toBeTruthy();
  expect(posts()).toHaveLength(0);
});

test("too many tries hold the send button while the server's wait runs down, then it sends (handoff 4's part 3 F17)", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-name", "Ventilateur Binatone");
  reply("POST /v1/catalog/suggestions", refusal(429, "RATE_LIMITED", { retry_after_seconds: 3 }));
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-rateLimited")).toBeTruthy();
  expect(screen.getByText(tooManyTitle(3))).toBeTruthy();
  expect(screen.getByTestId("suggest-send").props.accessibilityState).toMatchObject({ disabled: true });
  // Nothing went: the words may still change.
  expect(screen.getByTestId("suggest-name").props.editable).not.toBe(false);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(screen.getByText(tooManyTitle(2))).toBeTruthy();
  await press("suggest-send");
  expect(posts()).toHaveLength(1);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  expect(screen.getByTestId("suggest-send").props.accessibilityState).toMatchObject({ disabled: false });
  // Nothing went, so once the wait is over the panel goes.
  expect(screen.queryByTestId("suggest-rateLimited")).toBeNull();
  await press("suggest-send");
  expect(posts()).toHaveLength(2);
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
});

test("after a try with no answer, too many tries hold the fields with the send button; at the wait's end « Réessayer » sends that try's key (F15, F17)", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-name", "Ventilateur Binatone");
  reply("POST /v1/catalog/suggestions", lost, refusal(429, "RATE_LIMITED", { retry_after_seconds: 2 }));
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  await press("suggest-retry");
  expect(await screen.findByTestId("suggest-rateLimited")).toBeTruthy();
  expect(screen.getByTestId("suggest-name").props.editable).toBe(false);
  expect(screen.getByTestId("suggest-send").props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  // The try may have gone: Suggestion non confirmée again, the fields still held.
  expect(screen.getByTestId("suggest-lost")).toBeTruthy();
  expect(screen.getByTestId("suggest-name").props.editable).toBe(false);
  await press("suggest-retry");
  expect(await screen.findByTestId("suggest-sent")).toBeTruthy();
  expect(posts()).toHaveLength(3);
  expect(new Set(posts().map((one) => one.key)).size).toBe(1);
});

test("Android's Back closes the number's warning, not the form", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await type("suggest-details", "Référence au dos : 70 12 34 56.");
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-contact")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.getByTestId("suggest")).toBeTruthy();
  expect(value("suggest-details")).toBe("Référence au dos : 70 12 34 56.");
  expect(posts()).toHaveLength(0);
});

test("a draft waits on its suggestion only while it names no entry and keeps its words", async () => {
  signIn();
  const linked = { id: "sug_1", name: "Téléviseur 43 pouces", brand: "TCL" };
  // Other words searched: the draft no longer waits on it.
  await open("/trouve-moi-ca", { words: "ventilateur sur pied", suggestion: linked });
  await search("smart tv");
  expect((await kept())?.suggestion).toBeUndefined();

  // An entry chosen: the composer's draft names the entry, not the suggestion.
  await saveDraft(TAG, { words: "smart tv", chosen: null, keptAt: recently(), suggestion: linked });
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca" });
  await settle();
  await search("smart tv");
  expect((await kept())?.suggestion).toEqual(linked);
  await press(`find-choose-${HISENSE.id}`);
  expect(await screen.findByTestId("compose")).toBeTruthy();
  const draft = await kept();
  expect(draft?.chosen?.id).toBe(HISENSE.id);
  expect(draft?.suggestion).toBeUndefined();
});

test("offline, nothing goes and the form says so", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("suggest-send");
  expect(screen.getByTestId("suggest-offline")).toBeTruthy();
  expect(posts()).toHaveLength(0);
});

test("Recherches: Brouillons privés with the draft and each suggestion, kept on the phone by their cards' fields alone", async () => {
  signIn();
  suggested({
    status: "needs_information",
    exchanges: [{ kind: "request", message: "Message-sentinel de Studio", at: "2026-12-08T11:00:00.000Z" }],
    suggested: { product_name: "Téléviseur 43 pouces", brand: "TCL", details: "Détails-sentinel du buyer" },
  });
  suggested({ suggested: { product_name: "Ventilateur sur pied" } });
  await open("/recherches", {
    words: "TCL 43",
    terms: terms(),
    suggestion: { id: "sug_1", name: "Téléviseur 43 pouces", brand: "TCL" },
  });
  expect(await screen.findByTestId("searches-published")).toBeTruthy();
  expect(screen.getByTestId("searches-none-published")).toBeTruthy();
  expect(screen.getByTestId("searches-drafts")).toBeTruthy();
  const draft = screen.getByTestId("searches-draft");
  expect(within(draft).getByText("Téléviseur 43 pouces · TCL")).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-sug_1")).getByText(tb("suggest.card.needs_information"))).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-sug_2")).getByText("Ventilateur sur pied")).toBeTruthy();
  expect(sent("GET", "/v1/me/catalog-suggestions")[0]?.query).toBe("?limit=100");

  // Kept for reading offline, by the cards' fields: never Studio's message or the buyer's details.
  const text = persisted();
  expect(text).toContain("Ventilateur sur pied");
  expect(text).not.toContain("sentinel");

  await press("suggestion-sug_1-open");
  expect(await screen.findByTestId("suggestion-asked")).toBeTruthy();
});

test("Recherches without suggestions shows no drafts' section", async () => {
  signIn();
  await open("/recherches", { words: "TCL 43", terms: terms() });
  expect(await screen.findByTestId("searches-empty")).toBeTruthy();
  expect(screen.queryByTestId("searches-drafts")).toBeNull();
  expect(screen.queryByTestId("searches-published")).toBeNull();
});

const asked = () =>
  suggested({
    status: "needs_information",
    version: 2,
    exchanges: [
      { kind: "request", message: "Ce téléviseur propose-t-il une connexion Wi-Fi ?", at: "2026-12-08T11:00:00.000Z" },
    ],
  });
const answers = () => sent("POST", "/v1/catalog/suggestions/sug_1/answers");

test("Informations demandées: the answer goes with If-Match and one key across a lost answer, then reads in review", async () => {
  signIn();
  asked();
  await open("/trouve-moi-ca/suggestion/sug_1", {
    suggestion: { id: "sug_1", name: "Téléviseur 43 pouces", brand: "TCL" },
  });
  expect(await screen.findByTestId("suggestion-asked")).toBeTruthy();
  expect(screen.getByText("Ce téléviseur propose-t-il une connexion Wi-Fi ?")).toBeTruthy();
  expect(screen.getByTestId("suggestion-request-at").props.accessibilityLabel).toBe(
    formatFullDateTime(new Date("2026-12-08T11:00:00.000Z")),
  );
  expect(screen.getByTestId("suggest-draft")).toBeTruthy();

  await press("suggestion-answer-send");
  expect(screen.getByText(tb("suggest.view.answerNeeded"))).toBeTruthy();
  expect(answers()).toHaveLength(0);

  await type("suggestion-answer", " Oui, le Wi-Fi est indiqué. ");
  reply("POST /v1/catalog/suggestions/sug_1/answers", lost);
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  await press("suggestion-answer-retry");
  expect(answers()).toHaveLength(2);
  expect(answers()[1]?.key).toBe(answers()[0]?.key);
  expect(answers()[1]?.ifMatch).toBe('"2"');
  expect(answers()[1]?.body).toEqual({ message: "Oui, le Wi-Fi est indiqué." });
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-said")).getByText(tb("suggest.view.answered"))).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-exchanges")).getByText("Oui, le Wi-Fi est indiqué.")).toBeTruthy();
});

test("Informations demandées: a suggestion that moved meanwhile is read again and says so, the answer kept", async () => {
  signIn();
  const suggestion = asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Oui.");
  // Another phone answered meanwhile: the version moved.
  suggestion.version = 3;
  await press("suggestion-answer-send");
  const said = within(screen.getByTestId("suggestion-said"));
  expect(said.getByText(tb("suggest.view.changed"))).toBeTruthy();
  expect(said.getByText(tb("suggest.view.changedBody"))).toBeTruthy();
  expect(value("suggestion-answer")).toBe("Oui.");
  await settle();
  // Read again: the next try goes with the version read, under a new key.
  await press("suggestion-answer-send");
  expect(answers()).toHaveLength(2);
  expect(answers()[1]?.ifMatch).toBe('"3"');
  expect(answers()[1]?.key).not.toBe(answers()[0]?.key);
});

test("Informations demandées: one Studio decided meanwhile is read again and shows as it is now", async () => {
  signIn();
  const suggestion = asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Oui.");
  Object.assign(suggestion, { status: "rejected", reason: "Produit hors catalogue.", decided_at: SERVER_AT });
  await press("suggestion-answer-send");
  await settle();
  expect(await screen.findByTestId("suggestion-refused")).toBeTruthy();
  // No question waits any more: it says it changed, without asking to read before answering.
  const said = within(screen.getByTestId("suggestion-said"));
  expect(said.getByText(tb("suggest.view.changed"))).toBeTruthy();
  expect(said.queryByText(tb("suggest.view.changedBody"))).toBeNull();
  expect(screen.getByText("Produit hors catalogue.")).toBeTruthy();
});

test("Informations demandées: an address in the answer is refused, a number said first", async () => {
  signIn();
  asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Voir wa.me/22670123456");
  await press("suggestion-answer-send");
  expect(screen.getByText(tb("suggest.errors.address"))).toBeTruthy();
  await type("suggestion-answer", "Le vendeur au 70 12 34 56 connaît la référence.");
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-contact")).toBeTruthy();
  expect(answers()).toHaveLength(0);
  await press("suggestion-contact-send");
  expect(answers()).toHaveLength(1);
  expect(answers()[0]?.body).toEqual({ message: "Le vendeur au 70 12 34 56 connaît la référence." });
});

test("Informations demandées: an answer lost after the server kept it gets its receipt on the try, not a version conflict", async () => {
  signIn();
  asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Oui, le Wi-Fi est indiqué.");
  reply("POST /v1/catalog/suggestions/sug_1/answers", (next) => {
    next();
    return lost();
  });
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  expect(screen.getByText(tb("suggest.view.answerLostBody"))).toBeTruthy();
  await press("suggestion-answer-retry");
  expect(answers()[1]?.key).toBe(answers()[0]?.key);
  expect(answers()[1]?.ifMatch).toBe('"2"');
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-said")).getByText(tb("suggest.view.answered"))).toBeTruthy();
  expect(world.suggestions[0]?.exchanges).toHaveLength(2);
});

test("Informations demandées: too many tries judge nothing, as for the suggestion; Android's Back closes the number's warning", async () => {
  signIn();
  asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Le vendeur au 70 12 34 56 connaît la référence.");
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-contact")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.getByTestId("suggestion-asked")).toBeTruthy();
  expect(value("suggestion-answer")).toBe("Le vendeur au 70 12 34 56 connaît la référence.");

  await press("suggestion-answer-send");
  reply("POST /v1/catalog/suggestions/sug_1/answers", refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }));
  await press("suggestion-contact-send");
  // A first try refused for too many tries: the wait said, nothing to press but the send button,
  // which waits for the wait's end (F41); nothing went, so the answer may still change.
  expect(await screen.findByTestId("suggestion-answer-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("suggest.rateLimitedBody"))).toBeTruthy();
  expect(screen.queryByTestId("suggestion-answer-retry")).toBeNull();
  expect(screen.getByTestId("suggestion-answer").props.editable).not.toBe(false);
  expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  expect(screen.queryByTestId("suggestion-answer-rateLimited")).toBeNull();
  // The next is another command. That one's answer is lost after the server kept it, then too many
  // tries again: its key stays, said as a try that may have gone, and the last try gets its receipt
  // (T54).
  reply(
    "POST /v1/catalog/suggestions/sug_1/answers",
    (next) => {
      next();
      return lost();
    },
    refusal(429, "RATE_LIMITED", { retry_after_seconds: 30 }),
  );
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  await press("suggestion-answer-retry");
  expect(await screen.findByTestId("suggestion-answer-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("suggest.view.answerLostBody"))).toBeTruthy();
  // That try may have gone: the answer and its send held through the wait, then « Réessayer »
  // again (F40), the only way on.
  expect(screen.getByTestId("suggestion-answer").props.editable).toBe(false);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(30_000);
  });
  expect(screen.getByTestId("suggestion-answer-lost")).toBeTruthy();
  expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
  await press("suggestion-answer-retry");
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  const keysSent = answers().map((one) => one.key);
  expect(keysSent).toHaveLength(4);
  expect(keysSent[1]).not.toBe(keysSent[0]);
  expect(keysSent.slice(1)).toEqual([keysSent[1], keysSent[1], keysSent[1]]);
  expect(world.suggestions[0]?.exchanges).toHaveLength(2);
});

test("Informations demandées: an answer with no answer back holds its words and its send; « Réessayer » alone sends it, under its key (part 4's F40)", async () => {
  signIn();
  asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Oui, le Wi-Fi est indiqué.");
  reply("POST /v1/catalog/suggestions/sug_1/answers", lost);
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  // Other words would be another answer while that one may have gone: the words stay as they went.
  expect(screen.getByTestId("suggestion-answer").props.editable).toBe(false);
  expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
  await press("suggestion-answer-send");
  expect(answers()).toHaveLength(1);
  await press("suggestion-answer-retry");
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  expect(answers()).toHaveLength(2);
  expect(answers()[1]?.key).toBe(answers()[0]?.key);
  expect(world.suggestions[0]?.exchanges).toHaveLength(2);
});

test("Informations demandées: leaving keeps an answer with no answer back, held when the suggestion opens again, and never on the phone (part 4's F40)", async () => {
  signIn();
  asked();
  await open("/recherches");
  await press("suggestion-sug_1-open");
  await type("suggestion-answer", "Oui, le Wi-Fi est indiqué.");
  reply("POST /v1/catalog/suggestions/sug_1/answers", lost);
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  // Back to Recherches: the screen closes.
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen.queryByTestId("suggestion-asked")).toBeNull();
  // Kept in memory only, never in what the phone keeps (T14).
  expect(queryClient.getQueryData(keys.suggestionAnswer("sug_1"))).toBeDefined();
  expect(persisted()).not.toContain("Oui, le Wi-Fi est indiqué.");
  // Opened again: the answer held under the same notice, « Réessayer » the way on.
  await press("suggestion-sug_1-open");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  expect(value("suggestion-answer")).toBe("Oui, le Wi-Fi est indiqué.");
  expect(screen.getByTestId("suggestion-answer").props.editable).toBe(false);
  expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
  await press("suggestion-answer-retry");
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  expect(answers()).toHaveLength(2);
  expect(answers()[1]?.key).toBe(answers()[0]?.key);
  // Settled: nothing held any more.
  expect(queryClient.getQueryData(keys.suggestionAnswer("sug_1"))).toBeUndefined();
});

test("Informations demandées: an answer with no answer back that the server kept reads as sent once the suggestion opens again, not as a change (part 4's F40)", async () => {
  signIn();
  asked();
  await open("/recherches");
  await press("suggestion-sug_1-open");
  await type("suggestion-answer", "Oui, le Wi-Fi est indiqué.");
  reply("POST /v1/catalog/suggestions/sug_1/answers", (next) => {
    next();
    return lost();
  });
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  await act(() => {
    navigation.back();
  });
  await settle();
  await press("suggestion-sug_1-open");
  // Read again: in review, the answer among the exchanges, said as sent.
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-said")).getByText(tb("suggest.view.answered"))).toBeTruthy();
  expect(screen.queryByText(tb("suggest.view.changed"))).toBeNull();
  expect(within(screen.getByTestId("suggestion-exchanges")).getByText("Oui, le Wi-Fi est indiqué.")).toBeTruthy();
  expect(answers()).toHaveLength(1);
  expect(queryClient.getQueryData(keys.suggestionAnswer("sug_1"))).toBeUndefined();
});

test("Informations demandées: a held answer no longer stands once a read shows the suggestion moved; the words kept, the next answer a new command (part 4's F42)", async () => {
  signIn();
  const suggestion = asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Oui, le Wi-Fi est indiqué.");
  reply("POST /v1/catalog/suggestions/sug_1/answers", lost);
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-lost")).toBeTruthy();
  // Studio asked again meanwhile: another version, read when the suggestion opens again.
  suggestion.version = 3;
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggestion/sug_1" });
  await settle();
  expect(await screen.findByTestId("suggestion-asked")).toBeTruthy();
  expect(screen.queryByTestId("suggestion-answer-lost")).toBeNull();
  expect(within(screen.getByTestId("suggestion-said")).getByText(tb("suggest.view.changed"))).toBeTruthy();
  expect(value("suggestion-answer")).toBe("Oui, le Wi-Fi est indiqué.");
  expect(screen.getByTestId("suggestion-answer").props.editable).not.toBe(false);
  expect(queryClient.getQueryData(keys.suggestionAnswer("sug_1"))).toBeUndefined();
  await press("suggestion-answer-send");
  expect(answers()).toHaveLength(2);
  expect(answers()[1]?.key).not.toBe(answers()[0]?.key);
  expect(answers()[1]?.ifMatch).toBe('"3"');
});

test("Informations demandées: too many tries on a first answer hold its send while the server's wait runs down, then it sends (part 4's F41)", async () => {
  signIn();
  asked();
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Oui, le Wi-Fi est indiqué.");
  reply("POST /v1/catalog/suggestions/sug_1/answers", refusal(429, "RATE_LIMITED", { retry_after_seconds: 3 }));
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-answer-rateLimited")).toBeTruthy();
  expect(screen.getByText(tooManyTitle(3))).toBeTruthy();
  expect(screen.getByText(tb("suggest.rateLimitedBody"))).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
  expect(screen.getByText(tooManyTitle(2))).toBeTruthy();
  await press("suggestion-answer-send");
  expect(answers()).toHaveLength(1);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2_000);
  });
  // Nothing went, so at the wait's end the notice goes and the answer waits for a press: none is sent.
  expect(screen.queryByTestId("suggestion-answer-rateLimited")).toBeNull();
  expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: false });
  expect(answers()).toHaveLength(1);
  await press("suggestion-answer-send");
  expect(await screen.findByTestId("suggestion-review")).toBeTruthy();
  expect(answers()).toHaveLength(2);
  expect(answers()[1]?.key).not.toBe(answers()[0]?.key);
});

const tclBody = () => ({ ...TCL, attributes: TCL.attributes });

test("Produit ajouté: Vérifier le produit et reprendre keeps the entry with the draft's terms and opens the composer", async () => {
  signIn();
  suggested({ status: "resolved", entry: tclBody(), decided_at: SERVER_AT, version: 3 });
  await open("/trouve-moi-ca/suggestion/sug_1", {
    words: "TCL 43",
    terms: terms(),
    suggestion: { id: "sug_1", name: "Téléviseur 43 pouces", brand: "TCL" },
  });
  expect(await screen.findByTestId("suggestion-added")).toBeTruthy();
  const entry = screen.getByTestId("suggestion-entry");
  expect(within(entry).getByText(TCL.title)).toBeTruthy();
  expect(within(entry).getByText(tb("suggest.view.official"))).toBeTruthy();
  expect(screen.getByTestId(`find-photo-${TCL.id}`)).toBeTruthy();
  await press("suggestion-resume");
  const draft = await kept();
  expect(draft?.chosen).toEqual({ kind: "variant", id: TCL.id, title: TCL.title, version: 1 });
  expect(draft?.terms?.condition).toBe("new");
  expect(draft?.words).toBe("TCL 43");
  expect(draft?.suggestion).toBeUndefined();
  // The composer reads the entry again before anything is published (T64).
  expect(sent("GET", `/v1/catalog/entries/${TCL.id}`).length).toBeGreaterThan(0);
  expect(sent("POST", "/v1/intents")).toHaveLength(0);
});

test("Produit ajouté: Ce n'est pas mon produit opens B05 on the name; a refusal says why and searches again", async () => {
  signIn();
  suggested({ status: "resolved", entry: tclBody(), decided_at: SERVER_AT });
  suggested({
    status: "rejected",
    reason: "Ce produit n’est pas vendu au Burkina Faso.",
    decided_at: SERVER_AT,
    suggested: { product_name: "Ventilateur sur pied" },
  });
  await open("/trouve-moi-ca/suggestion/sug_1", {});
  expect(await screen.findByTestId("suggestion-added")).toBeTruthy();
  await press("suggestion-not-mine");
  expect(await screen.findByTestId("find")).toBeTruthy();
  expect(value("find-words")).toBe("Téléviseur 43 pouces");
  expect((await kept())?.words).toBe("Téléviseur 43 pouces");

  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggestion/sug_2" });
  await settle();
  expect(await screen.findByTestId("suggestion-refused")).toBeTruthy();
  expect(screen.getByText("Ce produit n’est pas vendu au Burkina Faso.")).toBeTruthy();
  await press("suggestion-search");
  expect(value("find-words")).toBe("Ventilateur sur pied");
});

test("Produit ajouté with a draft of another search: Vérifier le produit et reprendre starts a new draft, without that search's terms", async () => {
  signIn();
  suggested({ status: "resolved", entry: tclBody(), decided_at: SERVER_AT, version: 3 });
  await open("/trouve-moi-ca/suggestion/sug_1", {
    words: "frigo",
    terms: terms({ budget: "90000" }),
    extraZones: [{ id: "zone_x", name: "Zone X" }],
  });
  expect(await screen.findByTestId("suggestion-added")).toBeTruthy();
  // The draft waits on no suggestion here: it isn't shown as this one's.
  expect(screen.queryByTestId("suggest-draft")).toBeNull();
  await press("suggestion-resume");
  expect(await screen.findByTestId("compose")).toBeTruthy();
  const draft = await kept();
  expect(draft?.words).toBe("Téléviseur 43 pouces");
  expect(draft?.chosen?.id).toBe(TCL.id);
  expect(draft?.terms?.budget).not.toBe("90000");
  expect(draft?.extraZones).toBeUndefined();
});

test("another buyer's suggestion, or one not there, reads as gone", async () => {
  signIn();
  await open("/trouve-moi-ca/suggestion/sug_9");
  expect(await screen.findByTestId("suggestion-gone")).toBeTruthy();
  expect(screen.getByText(tb("suggest.view.goneTitle"))).toBeTruthy();
});
