// M09 · A shop answers « Demander le prix » as a person uses it (Stage 3, slice 6;
// docs/plans/stage-3-answer-price.md), over Expo Router's testing library and the fake API in
// tests/fake-api.ts:
// - A07 on the shop's side: two buyers ask for the same rice, the shop reads one line, answers the first
//   alone, and nothing it reads names anyone (T8, T10);
// - an answer publishes nothing: a price for everyone is a second command on a page of its own, which never
//   starts from the private amount (T11; ux §16);
// - a typed price goes to the buyer it was typed for or to nobody, once (T54), and who still waits is judged
//   by the server's time (T1, T2);
// - only someone who may confirm this branch's prices reads any of it (T20), and none of it is kept (T14).
import { onlineManager } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { NoticeLine, type AskedNotice } from "../src/screens/AskedPrices.tsx";
import { BringToTop } from "../src/ui/a11y.ts";
import { LAID_OUT_MS } from "../src/ui/News.tsx";
import {
  addLead,
  addMerchant,
  app,
  askedOf,
  ben,
  gounghin,
  held,
  installFakeApi,
  LEAD_SENTINELS,
  pissy,
  priceAt,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  type Entry,
  world,
} from "./fake-api.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";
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

const BRANCH = "brn_mer_1_1";
const BASE = `/v1/branches/${BRANCH}`;
const LIST = `${BASE}/price-inquiries`;
const pack = (id: string, title: string): Entry => ({ ...TCL, id, title, brand: "Marque", attributes: [] });
const RIZ = pack("var_riz", "Riz parfumé · sac de 25 kg");
const HUILE = pack("var_huile", "Huile végétale · bidon de 5 L");
const PAGE = `/pro/accueil/prix?id=${RIZ.id}`;
const FIRST = `inq_${RIZ.id}_1`;
const SECOND = `inq_${RIZ.id}_2`;
const answersTo = (id: string) => sent("POST", `${LIST}/${id}/answers`);
const published = () => sent("POST", `${BASE}/prices`);
const backOf = (id: string) => sent("POST", `${BASE}/price-answers/ans_${id}/withdrawal`);

/** The server reads at 08:00 on 9 December. */
const EARLY = "2026-12-09T07:00:00.000Z";
const LATER = "2026-12-09T07:10:00.000Z";
const PAST = "2026-12-08T07:00:00.000Z";

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
/** Time passing on an open page, as its clock ticks. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 10_000) await settle(Math.min(left, 10_000));
}
async function open(url = PAGE) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  const router = await renderRouter(app, { initialUrl: url });
  await settle();
  return router;
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
async function answerWith(text: string) {
  await type("asked-amount", text);
  await press("asked-answer");
}
const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const textIn = (node: unknown): string =>
  typeof node === "string" ? node : ((node as { children?: unknown[] }).children ?? []).map(textIn).join(" ");
/** What a block of the page says, its spaces plain. */
const says = (testID: string) => plain(textIn(screen.getByTestId(testID)));
const disabled = (testID: string) =>
  Boolean((screen.getByTestId(testID).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled);
const noAnswer = () => Promise.reject<Response>(new TypeError("Network request failed"));
const lostAfterDone = (next: () => Response) => {
  next();
  return noAnswer();
};
/** Three tries of a read, each without an answer. */
const unread = (route: string) => {
  for (let index = 0; index < 3; index += 1) reply(route, noAnswer);
};
const lossOf = (role: string, capabilities: string[]) => {
  Object.assign(world.pro.branches[0] ?? {}, { roles: [role], capabilities });
};

/** Maison Awa · Gounghin: two buyers ask for its rice, whose price for everyone is past its 24 hours. */
function morning() {
  addMerchant("Maison Awa", [gounghin], "approved");
  priceAt(BRANCH, RIZ, { amount: 14_500, confirmedAt: PAST });
  return askedOf(BRANCH, RIZ, [EARLY, LATER]);
}

test("Accueil: one card for the rice however many ask, among the buyers' requests, the first to answer first, and nothing about who (A07, FQ114, T8)", async () => {
  morning();
  addLead(BRANCH);
  await open("/pro/accueil");
  expect(screen.getAllByTestId(/^request-asked-var_[^-]+$/u)).toHaveLength(1);
  const row = screen.getByTestId(`request-asked-${RIZ.id}`);
  expect(plain(String(row.props.accessibilityLabel))).toBe(
    "Riz parfumé · sac de 25 kg. 2 clients demandent votre prix. Répondre avant le jeudi 10 décembre 2026 à 7 h",
  );
  expect(screen.getByText("Répondre avant le 10 décembre à 7 h")).toBeTruthy();
  // Its first buyer's day ends before the request does: it's to answer first.
  const order = JSON.stringify(screen.toJSON());
  expect(order.indexOf('"request-asked-')).toBeLessThan(order.indexOf('"request-lead-'));
  for (const planted of Object.values(LEAD_SENTINELS)) expect(order).not.toContain(String(planted));
  await fireEvent.press(row);
  await settle();
  expect(screen.getByTestId("asked-waiting")).toBeTruthy();
  expect(says("asked-client")).toBe("Client 1 sur 2 · demandé aujourd’hui à 7 h");
});

test("the first buyer alone is answered: the amount for them, nothing published, and the other still waits (A07, T11)", async () => {
  const asked = morning();
  await open();
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  say.mockClear();
  await answerWith("13 800");
  expect(answersTo(FIRST)).toHaveLength(1);
  expect(answersTo(FIRST)[0]?.body).toEqual({ amount_xof: 13_800, expected_version: 0 });
  expect(answersTo(FIRST)[0]?.key).toBeTruthy();
  expect(answersTo(SECOND)).toHaveLength(0);
  expect(published()).toHaveLength(0);
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 13 800 F CFA");
  expect(say.mock.calls.map(([text]) => plain(text))).toContain("Réponse envoyée à ce client · 13800 francs CFA");
  say.mockRestore();
  expect(asked.askers.map((one) => one.answer?.amount)).toEqual([13_800, undefined]);
  expect(world.prices.get(BRANCH)?.[0]).toMatchObject({ version: 1, amount_xof: 14_500 });
  // The next buyer, and a field that starts empty, where a screen reader goes on (T51).
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  focus.mockClear();
  await press("asked-next");
  expect(focus.mock.calls.map(([, event]) => event)).toEqual(["focus"]);
  focus.mockRestore();
  expect(says("asked-client")).toBe("Client 2 sur 2 · demandé aujourd’hui à 07:10");
  expect(screen.getByTestId("asked-amount").props.value).toBe("");
  // The first one's answer stays in reach.
  expect(says(`asked-mine-${FIRST}`)).toContain("13 800 F CFA · visible jusqu’à demain à 8 h");
  await answerWith("14000");
  expect(answersTo(SECOND)[0]?.body).toEqual({ amount_xof: 14_000, expected_version: 0 });
  expect(screen.queryByTestId("asked-next")).toBeNull();
});

test("« Publier aussi… » is a second command on its own page, from the shop's last price and never the private one (T11)", async () => {
  morning();
  await open();
  await answerWith("13800");
  await press("asked-publish");
  expect(published()).toHaveLength(0);
  expect(screen.getByRole("header", { name: tp("asked.publishTitle") })).toBeTruthy();
  expect(plain(String(screen.getByTestId("publish-amount").props.value))).toBe("14 500");
  expect(screen.getByText(tp("asked.publishNote"))).toBeTruthy();
  // Leaving publishes nothing.
  await press("publish-cancel");
  expect(published()).toHaveLength(0);
  expect(screen.getByTestId("asked-sent-line")).toBeTruthy();
  await press("asked-publish");
  await type("publish-amount", "14300");
  await press("publish-send");
  expect(published().map((one) => one.body)).toEqual([
    { prices: [{ availability: "in_stock", variant_id: RIZ.id, expected_version: 1, amount_xof: 14_300 }] },
  ]);
  // Back on the product, whose price for everyone stands in place of the way to publish one.
  expect(says("asked-retail")).toBe("Prix en boutique : 14 300 F CFA, visible jusqu’à demain à 8 h.");
  expect(screen.queryByTestId("asked-publish")).toBeNull();
  expect(answersTo(FIRST)).toHaveLength(1);
});

test("a shop that never priced the product starts with an empty field; out of stock, it's told buyers don't see its price (M08)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  askedOf(BRANCH, RIZ, [EARLY]);
  await open();
  expect(says("asked-client")).toBe("Demandé aujourd’hui à 7 h");
  await answerWith("13800");
  await press("asked-publish");
  expect(screen.getByTestId("publish-amount").props.value).toBe("");
  await press("publish-send");
  expect(published()).toHaveLength(0);
  expect(screen.getByText("Saisissez un prix entier en F CFA.")).toBeTruthy();
  await press("publish-cancel");
  priceAt(BRANCH, RIZ, { amount: 14_500, confirmedAt: EARLY }, { outOfStock: true });
  await act(() => queryClient.invalidateQueries());
  await settle();
  expect(screen.queryByTestId("asked-publish")).toBeNull();
  expect(says("asked-retail")).toContain("Les acheteurs ne le voient pas");
});

test("an amount that can't be one is refused on the phone, in M08's words, and nothing is sent", async () => {
  morning();
  await open();
  await answerWith("");
  expect(screen.getByText("Saisissez un prix entier en F CFA.")).toBeTruthy();
  await answerWith("0");
  expect(screen.getByText("Saisissez un prix entier en F CFA.")).toBeTruthy();
  await answerWith("1000000001");
  expect(screen.getByText(/Saisissez un prix de 1\s000\s000\s000\sF\sCFA au plus\./u)).toBeTruthy();
  expect(answersTo(FIRST)).toHaveLength(0);
});

test("a second press while the first is under way sends nothing more", async () => {
  morning();
  await open();
  await type("asked-amount", "13800");
  const wait = held();
  reply(`POST ${LIST}/${FIRST}/answers`, wait.reply);
  await fireEvent.press(screen.getByTestId("asked-answer"));
  await fireEvent.press(screen.getByTestId("asked-answer"));
  expect(disabled("asked-answer")).toBe(true);
  await wait.release();
  await settle();
  expect(answersTo(FIRST)).toHaveLength(1);
  expect(screen.getByTestId("asked-sent-line")).toBeTruthy();
});

test("no answer: sent again under the same key, and the same amount goes once (T54)", async () => {
  morning();
  await open();
  await type("asked-amount", "13800");
  reply(`POST ${LIST}/${FIRST}/answers`, noAnswer);
  await press("asked-answer");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.unsure")));
  expect(screen.getByTestId("asked-amount").props.value).toBe("13800");
  await press("asked-answer");
  const [lost, again] = answersTo(FIRST);
  expect(again?.key).toBe(lost?.key);
  expect(screen.getByTestId("asked-sent-line")).toBeTruthy();
  expect(screen.queryByTestId("asked-notice")).toBeNull();
});

test("no answer though the server did it: the row read again says so, and nothing is sent twice", async () => {
  morning();
  await open();
  await type("asked-amount", "13800");
  reply(`POST ${LIST}/${FIRST}/answers`, lostAfterDone);
  await press("asked-answer");
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 13 800 F CFA");
  expect(screen.queryByTestId("asked-notice")).toBeNull();
  expect(answersTo(FIRST)).toHaveLength(1);
});

test("a colleague answered meanwhile: their answer shows, and says it changed; nothing is written over it (T54)", async () => {
  const asked = morning();
  await open();
  const [first] = asked.askers;
  if (first) first.answer = { version: 1, amount: 13_500, answeredAt: "2026-12-09T07:59:00.000Z" };
  await answerWith("13800");
  expect(first?.answer?.amount).toBe(13_500);
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 13 500 F CFA");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.changed")));
  // Nobody knows whether ours went, and a colleague's is what the row says: never passed off as ours.
  await press("asked-next");
  await type("asked-amount", "14100");
  const [, second] = asked.askers;
  reply(`POST ${LIST}/${SECOND}/answers`, () => {
    if (second) second.answer = { version: 1, amount: 14_000, answeredAt: "2026-12-09T07:59:30.000Z" };
    return noAnswer();
  });
  await press("asked-answer");
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 14 000 F CFA");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.changed")));
});

test("a typed price never goes to another buyer: the page holds on to its own, whatever a new read says", async () => {
  const asked = morning();
  await open();
  await type("asked-amount", "13800");
  // The first gives up on Mon Bro: the server no longer names them.
  asked.askers.shift();
  await act(() => queryClient.invalidateQueries());
  await settle();
  expect(says("asked-over-line")).toBe(plain(tp("asked.over")));
  expect(screen.queryByTestId("asked-answer")).toBeNull();
  await press("asked-next");
  expect(says("asked-client")).toBe("Demandé aujourd’hui à 07:10");
  expect(screen.getByTestId("asked-amount").props.value).toBe("");
});

test("a buyer's 24 hours end with the page open: they no longer wait, by the server's time (T1, T2)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  // The first asked at 08:00:30 the day before: 30 seconds are left.
  askedOf(BRANCH, RIZ, ["2026-12-08T08:00:30.000Z", LATER]);
  await open();
  expect(says("asked-client")).toBe("Client 1 sur 2 · demandé le 8 décembre à 8 h");
  await pass(29_000);
  expect(screen.getByTestId("asked-answer")).toBeTruthy();
  await pass(1_000);
  expect(says("asked-over-line")).toBe(plain(tp("asked.over")));
  expect(screen.getByTestId("asked-next")).toBeTruthy();
});

test("the server says the time is over, or no longer names the buyer: same words, and the next one (T7)", async () => {
  const asked = morning();
  await open();
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  say.mockClear();
  reply(`POST ${LIST}/${FIRST}/answers`, () => Promise.resolve(refusal(409, "STATE_CONFLICT")));
  await answerWith("13800");
  expect(says("asked-over-line")).toBe(plain(tp("asked.over")));
  expect(say).toHaveBeenCalledWith(tp("asked.over"));
  say.mockRestore();
  expect(screen.queryByTestId("asked-notice")).toBeNull();
  await press("asked-next");
  // They count no more: the other is alone.
  expect(says("asked-client")).toBe("Demandé aujourd’hui à 07:10");
  reply(`POST ${LIST}/${SECOND}/answers`, () => Promise.resolve(refusal(404, "NOT_FOUND")));
  asked.askers.length = 0;
  await answerWith("13800");
  expect(says("asked-nobody-line")).toBe(plain(tp("asked.nobody")));
  await press("asked-back-list");
  expect(screen.getByTestId("pro-home")).toBeTruthy();
});

test("taken back: the buyer no longer reads it, waits again, and the next answer goes at the version read", async () => {
  const asked = morning();
  await open();
  await answerWith("1380");
  await press("asked-take-back");
  expect(backOf(FIRST)).toHaveLength(1);
  expect(backOf(FIRST)[0]?.ifMatch).toBe('"1"');
  expect(backOf(FIRST)[0]?.key).toBeTruthy();
  expect(asked.askers[0]?.answer?.withdrawn).toBe(true);
  expect(says("asked-notice")).toBe("Réponse retirée.");
  expect(says("asked-client")).toBe("Client 1 sur 2 · demandé aujourd’hui à 7 h");
  await answerWith("13800");
  expect(answersTo(FIRST).at(-1)?.body).toEqual({ amount_xof: 13_800, expected_version: 2 });
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 13 800 F CFA");
});

test("a buyer whose answer is taken back keeps nobody else waiting: the next one is a press away, and first from then on", async () => {
  morning();
  await open();
  await answerWith("1380");
  await press("asked-take-back");
  await press("asked-skip");
  expect(says("asked-client")).toBe("Client 2 sur 2 · demandé aujourd’hui à 07:10");
  // Never answered, this one is answered or left for later like any other.
  expect(screen.queryByTestId("asked-skip")).toBeNull();
  await act(() => {
    void testRouter.back();
  });
  await settle();
  await press(`request-asked-${RIZ.id}`);
  expect(says("asked-client")).toBe("Client 2 sur 2 · demandé aujourd’hui à 07:10");
});

test("an answer taken back from « Vos réponses » leaves the price typed for another buyer where it is", async () => {
  morning();
  await open();
  await answerWith("1380");
  await press("asked-next");
  await type("asked-amount", "14100");
  await press(`asked-take-back-${FIRST}`);
  expect(backOf(FIRST)).toHaveLength(1);
  expect(says("asked-client")).toBe("Client 2 sur 2 · demandé aujourd’hui à 07:10");
  expect(screen.getByTestId("asked-amount").props.value).toBe("14100");
  expect(says("asked-notice")).toBe("Réponse retirée.");
  expect(screen.queryByTestId("asked-mine")).toBeNull();
});

test("no answer to a take-back: it speaks of the answer, never of a send, and the row read again settles it (T54)", async () => {
  const asked = morning();
  await open();
  await answerWith("1380");
  await press("asked-next");
  await type("asked-amount", "14100");
  const route = `POST ${BASE}/price-answers/ans_${FIRST}/withdrawal`;
  reply(route, noAnswer);
  await press(`asked-take-back-${FIRST}`);
  expect(says("asked-notice")).toBe("Votre réponse n’est peut-être pas retirée. Réessayez.");
  expect(asked.askers[0]?.answer?.withdrawn).toBeUndefined();
  // Pressed again, under the same key: done, though its answer is lost too.
  reply(route, lostAfterDone);
  await press(`asked-take-back-${FIRST}`);
  const [lost, again] = backOf(FIRST);
  expect(again?.key).toBe(lost?.key);
  expect(says("asked-notice")).toBe("Réponse retirée.");
  expect(screen.queryByTestId("asked-mine")).toBeNull();
  expect(screen.getByTestId("asked-amount").props.value).toBe("14100");
});

test("an answer a colleague took back already: the buyer waits, and still can be answered", async () => {
  const asked = morning();
  await open();
  await answerWith("13800");
  reply(`POST ${BASE}/price-answers/ans_${FIRST}/withdrawal`, () => {
    const [first] = asked.askers;
    if (first?.answer) Object.assign(first.answer, { withdrawn: true, version: 2 });
    return Promise.resolve(refusal(409, "STATE_CONFLICT"));
  });
  await press("asked-take-back");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.changed")));
  await answerWith("14000");
  expect(answersTo(FIRST).at(-1)?.body).toEqual({ amount_xof: 14_000, expected_version: 2 });
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 14 000 F CFA");
});

test("a price lost on the way that arrives after another was typed: the page says the answer changed (T54)", async () => {
  const asked = morning();
  await open();
  reply(`POST ${LIST}/${FIRST}/answers`, noAnswer);
  await answerWith("13800");
  reply(`POST ${LIST}/${FIRST}/answers`, () => {
    const [first] = asked.askers;
    if (first) first.answer = { version: 1, amount: 13_800, answeredAt: "2026-12-09T07:59:00.000Z" };
    return Promise.resolve(refusal(409, "VERSION_CONFLICT", { current_version: 1 }));
  });
  await answerWith("14000");
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 13 800 F CFA");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.changed")));
});

test("an answer older than the row read meanwhile never covers it (T54)", async () => {
  const asked = morning();
  await open();
  const wait = held();
  reply(`POST ${LIST}/${FIRST}/answers`, wait.reply);
  await type("asked-amount", "13800");
  await press("asked-answer");
  // The field waits with its button.
  expect(screen.getByTestId("asked-amount").props.editable).toBe(false);
  const [first] = asked.askers;
  if (first) first.answer = { version: 3, amount: 13_600, answeredAt: "2026-12-09T07:59:00.000Z" };
  await act(() => queryClient.invalidateQueries());
  await settle();
  const again = held();
  for (let index = 0; index < 2; index += 1) reply(`GET ${LIST}`, again.reply);
  delete first?.answer;
  await wait.release();
  await settle();
  expect(says("asked-sent-line")).toBe("Réponse envoyée à ce client · 13 600 F CFA");
  await again.release();
  await settle();
});

test("everybody answered: the row says so in Accueil, and its page keeps the answers until they end", async () => {
  const asked = morning();
  for (const [index, one] of asked.askers.entries())
    one.answer = { version: 1, amount: 13_800 + index * 100, answeredAt: "2026-12-09T07:30:00.000Z" };
  await open("/pro/accueil");
  expect(screen.getByText("2 réponses envoyées")).toBeTruthy();
  await press(`request-asked-${RIZ.id}`);
  expect(screen.queryByTestId("asked-answer")).toBeNull();
  expect(screen.getAllByTestId(/^asked-mine-inq/u)).toHaveLength(2);
  expect(screen.getByTestId("asked-publish")).toBeTruthy();
});

test("publishing: a colleague's new price refuses it; the next press goes over the price now read (T54)", async () => {
  morning();
  await open(`/pro/accueil/publier?id=${RIZ.id}`);
  const line = world.prices.get(BRANCH)?.[0];
  Object.assign(line ?? {}, { version: 2, amount_xof: 14_250, confirmed_at: EARLY });
  await press("publish-send");
  expect(line?.amount_xof).toBe(14_250);
  // The price it would replace is said.
  expect(says("asked-notice")).toBe(
    "Un autre prix a été publié entre-temps : 14 250 F CFA. Vérifiez le vôtre, puis publiez de nouveau.",
  );
  await press("publish-send");
  expect(published().at(-1)?.body).toMatchObject({ prices: [{ expected_version: 2, amount_xof: 14_500 }] });
  expect(line?.amount_xof).toBe(14_500);
});

test("publishing twice without an answer: what became of it is brought into view each time", async () => {
  morning();
  await open(`/pro/accueil/publier?id=${RIZ.id}`);
  const scrolls = laidOut("publish");
  for (const nth of [1, 2]) {
    reply(`POST ${BASE}/prices`, noAnswer);
    await press("publish-send");
    expect(says("asked-notice")).toBe(plain(tp("asked.errors.publishUnsure")));
    expect(scrolls()).toHaveLength(nth);
  }
  forgetLayout();
});

test("what a press came to is brought into view each time it's said, and nothing moves for a page drawn with it", async () => {
  const bring = jest.fn((block: unknown) => block);
  const line = (notice: AskedNotice | null) => (
    <BringToTop.Provider value={bring}>
      <NoticeLine notice={notice} />
    </BringToTop.Provider>
  );
  const unsure = { words: tp("asked.errors.publishUnsure"), critical: true };
  const { rerender, unmount } = await render(line(null));
  const says = async (notice: AskedNotice | null) => {
    await rerender(line(notice));
    await settle(LAID_OUT_MS);
  };
  await says(unsure);
  expect(bring).toHaveBeenCalledTimes(1);
  // The page read again behind it moves nothing.
  await says({ ...unsure });
  expect(bring).toHaveBeenCalledTimes(1);
  // Pressed again, the same words again, however fast they come back.
  await says(null);
  await says(unsure);
  expect(bring).toHaveBeenCalledTimes(2);
  await rerender(line(null));
  await says(unsure);
  expect(bring).toHaveBeenCalledTimes(3);
  // Other words in their place.
  await says({ words: tp("asked.over"), critical: false });
  expect(bring).toHaveBeenCalledTimes(4);
  await unmount();
  await render(line(unsure));
  await settle(LAID_OUT_MS);
  expect(bring).toHaveBeenCalledTimes(4);
});

test("publishing without an answer: the same key again, or the page closes once the line says it's done (T54)", async () => {
  morning();
  await open(`/pro/accueil/publier?id=${RIZ.id}`);
  reply(`POST ${BASE}/prices`, noAnswer);
  await press("publish-send");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.publishUnsure")));
  // Above the field, not under it, where a small phone's bar hides it.
  const drawn = JSON.stringify(screen.toJSON());
  expect(drawn.indexOf('"asked-notice"')).toBeGreaterThan(-1);
  expect(drawn.indexOf('"asked-notice"')).toBeLessThan(drawn.indexOf('"publish-amount"'));
  reply(`POST ${BASE}/prices`, lostAfterDone);
  await press("publish-send");
  const [lost, again] = published();
  expect(again?.key).toBe(lost?.key);
  expect(screen.queryByTestId("publish")).toBeNull();
  expect(published()).toHaveLength(2);
});

test("a colleague published the same price meanwhile: it's done", async () => {
  morning();
  await open(`/pro/accueil/publier?id=${RIZ.id}`);
  Object.assign(world.prices.get(BRANCH)?.[0] ?? {}, { version: 2, confirmed_at: EARLY });
  await press("publish-send");
  expect(screen.queryByTestId("publish")).toBeNull();
});

test("published once the person has left the page: nothing moves under them, and the page closes when they're back", async () => {
  morning();
  const router = await open();
  await answerWith("13800");
  await press("asked-publish");
  // Android's Back while it's on its way: the product's page stays.
  const wait = held();
  reply(`POST ${BASE}/prices`, wait.reply);
  await fireEvent.press(screen.getByTestId("publish-send"));
  await act(() => {
    void testRouter.back();
  });
  await wait.release();
  await settle();
  expect(screen.getByTestId("asked-sent")).toBeTruthy();
  expect(says("asked-retail")).toContain("14 500 F CFA");
  // On another tab: still there, and Accueil's tab shows the product's page next time.
  Object.assign(world.prices.get(BRANCH)?.[0] ?? {}, { confirmed_at: PAST });
  await act(() => queryClient.invalidateQueries());
  await settle();
  await press("asked-publish");
  const other = held();
  reply(`POST ${BASE}/prices`, other.reply);
  await fireEvent.press(screen.getByTestId("publish-send"));
  await act(() => {
    navigation.navigate("/pro/ventes");
  });
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  say.mockClear();
  await other.release();
  await settle();
  expect(router.getPathname()).toBe("/pro/ventes");
  // Nor is it said over another page.
  const told = () => say.mock.calls.filter(([text]) => text.startsWith("Prix en boutique"));
  expect(told()).toHaveLength(0);
  await press("tab-accueil");
  expect(told()).toHaveLength(1);
  say.mockRestore();
  expect(screen.getByTestId("asked-sent")).toBeTruthy();
  expect(screen.queryByTestId("publish")).toBeNull();
});

test("published, but the product went out of stock meanwhile: the page says buyers don't see it", async () => {
  morning();
  await open();
  await answerWith("13800");
  await press("asked-publish");
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  say.mockClear();
  Object.assign(world.prices.get(BRANCH)?.[0] ?? {}, { outOfStock: true });
  await press("publish-send");
  const words = "Les acheteurs ne le voient pas : stock épuisé.";
  expect(says("asked-retail")).toBe(`Prix en boutique : 14 500 F CFA. ${words}`);
  // Heard as the page closes, too.
  expect(say.mock.calls.map(([text]) => plain(text))).toContain(`Prix en boutique : 14500 francs CFA. ${words}`);
  say.mockRestore();
});

test("the last buyer gone while a price for everyone is typed: it stays, and can be published", async () => {
  const asked = morning();
  await open(`/pro/accueil/publier?id=${RIZ.id}`);
  await type("publish-amount", "14300");
  asked.askers.length = 0;
  await act(() => queryClient.invalidateQueries());
  await settle();
  expect(screen.getByTestId("publish-amount").props.value).toBe("14300");
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(disabled("publish-send")).toBe(true);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  await press("publish-send");
  expect(published().at(-1)?.body).toMatchObject({ prices: [{ amount_xof: 14_300 }] });
  expect(screen.queryByTestId("publish")).toBeNull();
});

test("prices that reach no buyer, or a product no longer followed: nothing is published, and it says why", async () => {
  morning();
  world.hiddenPrices.set(BRANCH, "prices_off");
  await open(`/pro/accueil/publier?id=${RIZ.id}`);
  await press("publish-send");
  expect(says("asked-notice")).toBe(plain(tp("asked.errors.publishRefused")));
  world.hiddenPrices.clear();
  // Nobody can ask this branch for it any more either.
  world.prices.set(BRANCH, []);
  world.askers.set(BRANCH, []);
  await press("publish-send");
  expect(plain(says("asked-notice"))).toBe("Riz parfumé · sac de 25 kg n’est plus dans votre liste de prix.");
  expect(screen.queryByTestId("publish-send")).toBeNull();
  await press("publish-back");
  expect(screen.queryByTestId("publish")).toBeNull();
});

test("an answer keeps the time the row was read at, so the page's clock doesn't fall behind (T1)", async () => {
  morning();
  await open();
  const key = ["branch", BRANCH, "asked", RIZ.id];
  const readAt = queryClient.getQueryState(key)?.dataUpdatedAt;
  await pass(20_000);
  const slow = held();
  for (let index = 0; index < 2; index += 1) reply(`GET ${LIST}`, slow.reply);
  await answerWith("13800");
  expect(screen.getByTestId("asked-sent-line")).toBeTruthy();
  expect(queryClient.getQueryState(key)?.dataUpdatedAt).toBe(readAt);
  await slow.release();
  await settle();
});

test("another branch's list is never shown as this one's (T20)", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  askedOf(BRANCH, RIZ, [EARLY]);
  const other = world.pro.branches[1]?.branch;
  expect(other?.id).toBe("brn_mer_1_2");
  for (let index = 0; index < 3; index += 1)
    reply(`GET ${LIST}`, (next) =>
      next()
        .json()
        .then((body) => Response.json({ ...(body as object), branch: other })),
    );
  await open("/pro/accueil");
  await settle(8_000);
  expect(screen.queryByTestId(`request-asked-${RIZ.id}`)).toBeNull();
  expect(screen.getByTestId("requests-failed")).toBeTruthy();
});

test("more buyers than the row names: the line counts each who waits, as the server does", async () => {
  morning();
  reply(`GET ${LIST}`, (next) =>
    next()
      .json()
      .then((body) => {
        const page = body as { items: { waiting: number; asker_count: number }[] };
        return Response.json({ ...page, items: page.items.map((row) => ({ ...row, waiting: 57, asker_count: 60 })) });
      }),
  );
  await open("/pro/accueil");
  expect(screen.getByText("57 clients demandent votre prix")).toBeTruthy();
});

test("a cashier reads none of it, by a link either, and the server is never asked (T20)", async () => {
  morning();
  lossOf("cashier", ["confirm_pickups"]);
  await open();
  expect(screen.queryByTestId("asked-waiting")).toBeNull();
  expect(screen.getByTestId("pro-home-counter")).toBeTruthy();
  expect(sent("GET", LIST)).toHaveLength(0);
});

test("a role with one of the two rights reads its own half of the requests (T20)", async () => {
  morning();
  addLead(BRANCH);
  lossOf("sales_clerk", ["confirm_prices"]);
  await open("/pro/accueil");
  expect(screen.getByTestId(`request-asked-${RIZ.id}`)).toBeTruthy();
  expect(screen.queryAllByTestId(/^request-lead-[^-]+$/u)).toHaveLength(0);
  expect(sent("GET", `${BASE}/leads`)).toHaveLength(0);
});

test("a role that may only answer requests reads no price asked for (T20)", async () => {
  morning();
  addLead(BRANCH);
  lossOf("sales_clerk", ["answer_requests"]);
  await open("/pro/accueil");
  expect(screen.getAllByTestId(/^request-lead-[^-]+$/u)).toHaveLength(1);
  expect(screen.queryAllByTestId(/^request-asked-/u)).toHaveLength(0);
  expect(sent("GET", LIST)).toHaveLength(0);
});

test("the right lost while answering: the page says so, and what was read of the buyers goes (T20)", async () => {
  morning();
  await open();
  lossOf("cashier", ["confirm_pickups"]);
  await answerWith("13800");
  await settle();
  expect(screen.queryByTestId("asked-waiting")).toBeNull();
  expect(screen.getByTestId("pro-home-counter")).toBeTruthy();
  const kept = queryClient.getQueryCache().findAll({ queryKey: ["branch", BRANCH, "asked"] });
  expect(kept.every((one) => one.state.data === undefined)).toBe(true);
});

test("another branch chosen closes the page; nothing typed goes to it (T20)", async () => {
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  askedOf(BRANCH, RIZ, [EARLY]);
  askedOf("brn_mer_1_2", RIZ, [LATER]);
  await open();
  await type("asked-amount", "13800");
  await press("pro-switch");
  await press("switch-branch-brn_mer_1_2");
  await press("switch-open");
  await act(() => {
    navigation.navigate("/pro/accueil");
  });
  await settle();
  expect(screen.queryByTestId("asked-amount")).toBeNull();
  expect(world.calls.filter((one) => one.method === "POST" && one.path.includes("/answers"))).toHaveLength(0);
});

test("offline: what was read stays, nothing can be sent, and none of it is kept on the phone (T11, T14, T52)", async () => {
  morning();
  await open();
  await answerWith("13800");
  await press("asked-next");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await settle();
  expect(screen.getByTestId("asked-stale")).toBeTruthy();
  expect(disabled("asked-answer")).toBe(true);
  expect(disabled(`asked-take-back-${FIRST}`)).toBe(true);
  const kept = persisted();
  expect(kept).not.toContain("13800");
  expect(kept).not.toContain(FIRST);
  // The branch's list of prices asked for: Accueil's own count of them may be there.
  expect(kept).not.toContain(`"${BRANCH}","asked"`);
  expect(kept).not.toContain('"askers"');
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
});

test("a slow list never holds the other, nor hides what's on screen (T52)", async () => {
  morning();
  addLead(BRANCH);
  const slow = held();
  reply(`GET ${LIST}`, slow.reply);
  await open("/pro/accueil");
  expect(screen.getAllByTestId(/^request-lead-[^-]+$/u)).toHaveLength(1);
  expect(screen.queryByText(tp("loading"))).toBeNull();
  expect(screen.queryAllByTestId(/^request-asked-/u)).toHaveLength(0);
  await slow.release();
  await settle();
  expect(screen.getByTestId(`request-asked-${RIZ.id}`)).toBeTruthy();
  expect(screen.getAllByTestId(/^request-lead-[^-]+$/u)).toHaveLength(1);
});

test("no request, and the prices asked for still being read or tried again: the page says it's loading", async () => {
  morning();
  reply(`GET ${LIST}`, noAnswer);
  const slow = held();
  reply(`GET ${LIST}`, slow.reply);
  await open("/pro/accueil");
  await settle(3_000);
  expect(screen.getByText(tp("loading"))).toBeTruthy();
  await slow.release();
  await settle();
  expect(screen.queryByText(tp("loading"))).toBeNull();
  expect(screen.getByTestId(`request-asked-${RIZ.id}`)).toBeTruthy();
});

test("the prices asked for can't be read: the requests still show, their part says so and reads again", async () => {
  morning();
  addLead(BRANCH);
  unread(`GET ${LIST}`);
  await open("/pro/accueil");
  await settle(8_000);
  expect(screen.getAllByTestId(/^request-lead-[^-]+$/u)).toHaveLength(1);
  expect(screen.getByTestId("requests-failed")).toBeTruthy();
  await press("requests-retry");
  expect(screen.getByTestId(`request-asked-${RIZ.id}`)).toBeTruthy();
});

test("nothing asked and no request: that nothing waits, never said while the prices asked for are unread", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  unread(`GET ${LIST}`);
  await open("/pro/accueil");
  await settle(8_000);
  expect(screen.queryByTestId("requests-none")).toBeNull();
  expect(screen.queryByTestId("pro-home-none")).toBeNull();
  await press("requests-retry");
  expect(screen.getByTestId("pro-home-none")).toBeTruthy();
});

test("Accueil shows each product a buyer waits for once, and one answered says so", async () => {
  const asked = morning();
  askedOf(BRANCH, HUILE, [EARLY]);
  await open("/pro/accueil");
  expect(screen.getAllByTestId(/^request-asked-var_[^-]+$/u)).toHaveLength(2);
  await press(`request-asked-${HUILE.id}`);
  await answerWith("5500");
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen.getByText("Réponse envoyée")).toBeTruthy();
  expect(asked.askers.every((one) => one.answer === undefined)).toBe(true);
});
