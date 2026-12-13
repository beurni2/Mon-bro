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
//   reason; another buyer's (NOT_FOUND) reads as gone (T7).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatFullDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveDraft, type FindDraft } from "../src/requests/draft.ts";
import type { Terms } from "../src/requests/terms.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  installFakeApi,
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

test("a lost answer keeps its key with the draft: a try after a restart sends the same key, a changed suggestion a new one", async () => {
  signIn();
  await open("/trouve-moi-ca/suggerer", {});
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-send");
  expect(await screen.findByTestId("suggest-lost")).toBeTruthy();
  const first = posts()[0]?.key;
  expect((await kept())?.suggesting?.key).toBe(first);

  // A restart: the cache and the screens go, the draft stays on the phone.
  queryClient.clear();
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggerer" });
  await settle();
  reply("POST /v1/catalog/suggestions", lost);
  await press("suggest-send");
  expect(posts()[1]?.key).toBe(first);

  // Another suggestion is another command.
  await type("suggest-brand", "Binatone");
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
  expect(screen.getByTestId("suggestion-said").props.children).toBe(tb("suggest.view.changed"));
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
  expect(screen.getByTestId("suggestion-said").props.children).toBe(tb("suggest.view.changed"));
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

test("another buyer's suggestion, or one not there, reads as gone", async () => {
  signIn();
  await open("/trouve-moi-ca/suggestion/sug_9");
  expect(await screen.findByTestId("suggestion-gone")).toBeTruthy();
  expect(screen.getByText(tb("suggest.view.goneTitle"))).toBeTruthy();
});
