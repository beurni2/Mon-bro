// « Proposer ce produit » from Le Prix du Jour (B10; Stage 3; FQ68; T66; docs/plans/stage-3-app-compare.md), over
// Expo Router's testing library and the fake API:
// - offered only when what's typed isn't followed, to a signed-in buyer; a guest reads that it needs an account;
// - sent once, saying where it's from, with Trouve-moi ça's draft neither shown nor touched; one whose answer
//   wasn't seen is the same one when it's proposed again (T54);
// - read back in Recherches apart from that draft's suggestions, in words that speak of no search; once
//   added, it opens the pack's page, which says whether Le Prix du Jour follows it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { saveGuestChoices } from "../src/prefs/guest.ts";
import { saveDraft } from "../src/requests/draft.ts";
import { FIND_DRAFT } from "../src/session/storage.ts";
import {
  app,
  ben,
  follow,
  gounghin,
  held,
  installFakeApi,
  ouaga,
  pissy,
  removeFakeApi,
  reply,
  sent,
  session,
  suggested,
  TCL,
  TV_FAMILY,
  world,
  type Entry,
} from "./fake-api.ts";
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

const TAG = "tag-ben";
const LIST = "/prix-du-jour";
const SENT = "/v1/catalog/suggestions";
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque du Marché", attributes: [] });
const RIZ = pack("var_riz_25", "Riz parfumé · Marque du Marché · sac de 25 kg");
const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
async function type(testID: string, text: string) {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle();
}
async function open(url: string) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = { ...ben(), zones: [gounghin, pissy] };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
/** Trouve-moi ça's draft on the phone: a fan, its terms not begun. */
const draft = { words: "ventilateur sur pied", chosen: null, keptAt: new Date(Date.now() - 60_000).toISOString() };
const kept = () => AsyncStorage.getItem(FIND_DRAFT);
async function back() {
  await act(() => {
    void testRouter.back();
  });
  await settle();
}
const ASKED = { kind: "request" as const, message: "Quel est le poids du sac ?", at: "2026-12-08T10:20:00.000Z" };
const posts = () => sent("POST", SENT);
const all = () => plain(JSON.stringify(screen.toJSON()));

test("only what isn't followed can be proposed: nothing found, or no such format; and Trouve-moi ça's draft stays as it was (FQ68, T66)", async () => {
  follow(RIZ);
  await saveDraft(TAG, draft);
  const before = await kept();
  await open(LIST);
  expect(screen.queryByTestId("day-propose")).toBeNull();
  await type("day-search", "riz");
  expect(screen.queryByTestId("day-propose")).toBeNull();
  await type("day-search", "riz 5 kg");
  expect(screen.getByTestId("day-other-formats")).toBeTruthy();
  expect(screen.getByTestId("day-propose")).toBeTruthy();
  await type("day-search", " riz étuvé Tilemsi ");
  expect(screen.getByTestId("day-no-match")).toBeTruthy();
  await press("day-propose");
  expect(screen).toHavePathname("/proposer-un-produit");
  expect(screen.getByTestId("suggest-name").props.value).toBe("riz étuvé Tilemsi");
  expect(screen.getAllByText(tb("daily.title")).length).toBeGreaterThan(0);
  expect(screen.queryByTestId("suggest-draft")).toBeNull();
  expect(posts()).toEqual([]);

  await type("suggest-details", "Sac de 5 kg.");
  await press("suggest-send");
  expect(posts()).toHaveLength(1);
  expect(posts()[0]?.body).toEqual({
    product_name: "riz étuvé Tilemsi",
    details: "Sac de 5 kg.",
    feature: "daily_prices",
  });
  expect(posts()[0]?.key).toBeTruthy();
  expect(screen.getByTestId("suggest-sent")).toBeTruthy();
  // Nothing of a search to publish afterwards, of a shop asked, nor of its draft.
  expect(screen.queryByText(tb("suggest.sent.after"))).toBeNull();
  expect(screen.queryByText(tb("suggest.sent.nothing"))).toBeNull();
  expect(screen.queryByTestId("suggest-draft")).toBeNull();
  expect(await kept()).toBe(before);

  // In Recherches, apart: the draft waits on nothing, so it isn't there.
  await press("suggest-sent-see");
  expect(screen).toHavePathname("/recherches");
  expect(screen.getByTestId("searches-proposed")).toHaveTextContent(tb("searches.proposed"));
  expect(screen.queryByTestId("searches-drafts")).toBeNull();
  // The page's own next step stays: a proposal is no search.
  expect(screen.getByTestId("searches-empty")).toBeTruthy();
  expect(screen.getByTestId("searches-create")).toBeTruthy();
  expect(within(screen.getByTestId("suggestion-sug_1")).getByText(tb("suggest.prices.submitted"))).toBeTruthy();
  // Kept on the phone by its card's fields alone, with where it's from.
  const stored = persisted();
  expect(stored).toContain('"prices":true');
  expect(stored).not.toContain("Sac de 5 kg");
});

test("a guest reads that it needs an account, and the form's address sends them back to the list", async () => {
  follow(RIZ);
  await saveGuestChoices({ locality: ouaga, zones: [gounghin] });
  await renderRouter(app, { initialUrl: LIST });
  await settle();
  await type("day-search", "ventilateur");
  expect(screen.queryByTestId("day-propose")).toBeNull();
  expect(screen.getByTestId("day-propose-guest")).toHaveTextContent(tb("daily.proposeGuest"));
  await renderRouter(app, { initialUrl: "/proposer-un-produit?nom=riz" });
  await settle();
  expect(screen.queryByTestId("suggest")).toBeNull();
  expect(screen).toHavePathname(LIST);
});

test("nothing followed at all: nothing to compare it with, so nothing to propose", async () => {
  await open(LIST);
  expect(screen.getByTestId("day-empty")).toBeTruthy();
  expect(screen.queryByTestId("day-propose")).toBeNull();
});

test("no answer: said as not confirmed, and « Réessayer » sends the same suggestion under the same key (T54)", async () => {
  follow(RIZ);
  await open("/proposer-un-produit?nom=riz%20long");
  reply(`POST ${SENT}`, () => Promise.reject<Response>(new TypeError("Network request failed")));
  await press("suggest-send");
  expect(screen.getByTestId("suggest-lost")).toBeTruthy();
  await press("suggest-retry");
  expect(posts()).toHaveLength(2);
  expect(posts()[1]?.key).toBe(posts()[0]?.key);
  expect(posts()[1]?.body).toEqual(posts()[0]?.body);
  expect(screen.getByTestId("suggest-sent")).toBeTruthy();
});

test("left with no answer, then proposed again: the same words open on it, sent once more under its key; other words are another product (T54, T66)", async () => {
  follow(RIZ);
  await open(LIST);
  await type("day-search", "mil");
  await press("day-propose");
  await type("suggest-details", "Sac de 5 kg.");
  reply(`POST ${SENT}`, () => Promise.reject<Response>(new TypeError("Network request failed")));
  await press("suggest-send");
  expect(screen.getByTestId("suggest-lost")).toBeTruthy();
  await back();
  await type("day-search", "fonio");
  await press("day-propose");
  expect(screen.queryByTestId("suggest-lost")).toBeNull();
  expect(screen.getByTestId("suggest-name").props.value).toBe("fonio");
  await back();
  await type("day-search", "mil");
  await press("day-propose");
  expect(screen.getByTestId("suggest-lost")).toBeTruthy();
  expect(screen.getByTestId("suggest-details").props.value).toBe("Sac de 5 kg.");
  expect(persisted()).not.toContain("Sac de 5 kg.");
  await press("suggest-retry");
  expect(posts()).toHaveLength(2);
  expect(posts()[1]?.key).toBe(posts()[0]?.key);
  expect(posts()[1]?.body).toEqual(posts()[0]?.body);
  // Said as sent: proposed after that, it's a new one.
  expect(screen.getByTestId("suggest-sent")).toBeTruthy();
  expect(queryClient.getQueryData(["proposing", "daily_prices"])).toBeUndefined();
});

test("left while it was going: proposed again, it's the same one, and the server keeps one (T54)", async () => {
  follow(RIZ);
  await open(LIST);
  await type("day-search", "mil");
  await press("day-propose");
  const going = held();
  reply(`POST ${SENT}`, going.reply);
  await press("suggest-send");
  await back();
  expect(screen).toHavePathname(LIST);
  await going.release();
  await settle();
  expect(screen).toHavePathname(LIST);
  await press("day-propose");
  await press("suggest-retry");
  expect(posts()).toHaveLength(2);
  expect(posts()[1]?.key).toBe(posts()[0]?.key);
  expect(world.suggestions).toHaveLength(1);
  expect(screen.getByTestId("suggest-sent")).toBeTruthy();
});

test("a number in it is said first, under Le Prix du Jour's name; back closes that, then the form", async () => {
  follow(RIZ);
  await open("/proposer-un-produit?nom=riz%20long");
  await type("suggest-details", "Appelle-moi au 70 12 34 56.");
  await press("suggest-send");
  expect(screen.getByTestId("suggest-contact")).toBeTruthy();
  expect(all()).toContain(plain(tb("daily.title")));
  expect(all()).not.toContain(plain(tb("find.title")));
  expect(posts()).toEqual([]);
  await press("suggest-contact-edit");
  // Opened by its address, with nothing under it: its way back is the list.
  await fireEvent.press(screen.getByLabelText(tb("daily.back")));
  await settle();
  expect(screen).toHavePathname(LIST);
});

test("two quick presses open one form", async () => {
  follow(RIZ);
  await open(LIST);
  await type("day-search", "mil");
  const button = screen.getByTestId("day-propose");
  await fireEvent.press(button);
  await fireEvent.press(button);
  await settle();
  expect(screen).toHavePathname("/proposer-un-produit");
  await back();
  expect(screen).toHavePathname(LIST);
});

test("Studio's question answered with a number: said first under Le Prix du Jour's name too (T66)", async () => {
  follow(RIZ);
  suggested({ feature: "daily_prices", status: "needs_information", exchanges: [ASKED] });
  await open("/trouve-moi-ca/suggestion/sug_1");
  await type("suggestion-answer", "Appelle-moi au 70 12 34 56.");
  await press("suggestion-answer-send");
  expect(screen.getByTestId("suggestion-contact")).toBeTruthy();
  expect(all()).toContain(plain(tb("daily.title")));
  expect(all()).not.toContain(plain(tb("find.title")));
});

test("once added: « Voir Le Prix du Jour » opens that pack's prices, « Ce n'est pas mon produit » the list, and no draft is written (T64, T66)", async () => {
  follow(RIZ);
  await saveDraft(TAG, draft);
  const before = await kept();
  suggested({ feature: "daily_prices", status: "resolved", entry: { ...RIZ }, decided_at: world.intentTime });
  await open("/trouve-moi-ca/suggestion/sug_1");
  expect(screen.getByTestId("suggestion-added")).toBeTruthy();
  expect(screen.getByText(tb("suggest.prices.addedAsk"))).toBeTruthy();
  expect(screen.queryByText(tb("suggest.view.addedBody"))).toBeNull();
  expect(all()).not.toContain("recherche");
  await press("suggestion-resume");
  expect(screen).toHavePathname(`${LIST}/${RIZ.id}`);
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggestion/sug_1" });
  await settle();
  await press("suggestion-not-mine");
  expect(screen).toHavePathname(LIST);
  expect(await kept()).toBe(before);
});

test("added and not followed: no price is promised, and the pack's page says so", async () => {
  follow(RIZ);
  suggested({ feature: "daily_prices", status: "resolved", entry: { ...TCL }, decided_at: world.intentTime });
  await open("/recherches");
  const card = within(screen.getByTestId("suggestion-sug_1"));
  expect(card.getByText(tb("suggest.prices.resolved"))).toBeTruthy();
  expect(all()).not.toContain("ses prix");
  await open("/trouve-moi-ca/suggestion/sug_1");
  expect(all()).not.toContain("ses prix");
  await press("suggestion-resume");
  expect(screen).toHavePathname(`${LIST}/${TCL.id}`);
  expect(all()).toContain(plain(tb("daily.notFollowed")));
});

test("added as a family, which has no price of its own: « Voir Le Prix du Jour » opens the list", async () => {
  follow(RIZ);
  suggested({
    feature: "daily_prices",
    status: "resolved",
    entry: { ...TV_FAMILY },
    decided_at: world.intentTime,
  });
  await open("/trouve-moi-ca/suggestion/sug_1");
  await press("suggestion-resume");
  expect(screen).toHavePathname(LIST);
});

test("in review and refused, it speaks of the product alone; refused, the way back is the list", async () => {
  follow(RIZ);
  suggested({ feature: "daily_prices" });
  suggested({
    feature: "daily_prices",
    status: "rejected",
    reason: "Ce produit n’est pas vendu ici.",
    decided_at: world.intentTime,
  });
  await open("/trouve-moi-ca/suggestion/sug_1");
  expect(screen.getByText(tb("suggest.prices.submitted"))).toBeTruthy();
  expect(all()).not.toContain("brouillon");
  await renderRouter(app, { initialUrl: "/trouve-moi-ca/suggestion/sug_2" });
  await settle();
  expect(screen.getByTestId("suggestion-refused")).toBeTruthy();
  expect(screen.queryByText(tb("suggest.view.rejectedBody"))).toBeNull();
  await press("suggestion-search");
  expect(screen).toHavePathname(LIST);
});
