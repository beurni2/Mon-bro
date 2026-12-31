// B09 / Conversation and M06 / Conversation (docs/plans/stage-2-app-offers.md, part 6c), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - B09's « Poser une question privée » opens the conversation; the first message opens the thread
//   (`openOfferThread`), then goes under its delivery id, the buyer naming no branch (T10, T54);
// - a send whose answer was lost is retried with the same delivery id, and lands once (T10); its
//   words and « Envoyer » wait for « Réessayer » meanwhile, held offline (handoff 4's part 3, F34);
// - words not sent, and a send left in doubt, are there on return, in memory alone (T14, T52);
// - too many messages says the server's wait, keeps the words and the key;
// - F36's wait for a reply after the buyer's last message; the branch's reply by its name, never a
//   person's (FQ48);
// - a closed thread is read, never written; a hidden message shows Mon Bro's note, never its words;
// - an offer above the budget reads as not there (T7, T8);
// - M06's conversation: the branch opens its lead's thread naming itself and sends with its id (T20),
//   the buyer by the request's reference alone (FQ48);
// - nothing of a thread reaches the phone's storage (T14), and nothing planted is shown.
import { formatAmount } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, StyleSheet } from "react-native";

import { purgeLostAccess } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, tp } from "../src/copy/index.ts";
import { THREAD_REFRESH_MS } from "../src/requests/ThreadFlow.tsx";
import { tooManyTitle } from "../src/screens/failures.ts";
import { shownReference } from "../src/ui/reference.ts";
import { color } from "../src/ui/theme.ts";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  AWA_GOUNGHIN,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  LEAD_SENTINELS,
  pissy,
  pressBack,
  published,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  theirOffer,
  thread,
  THREAD_SENTINELS,
  world,
  WEND_PISSY,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";
import { proBranch } from "./header.ts";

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

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

async function write(words: string) {
  await fireEvent.changeText(screen.getByTestId("thread-field"), words);
  await settle();
}

const shown = () => JSON.stringify(screen.toJSON());
const planted = [THREAD_SENTINELS.name, THREAD_SENTINELS.phone, THREAD_SENTINELS.staff];
const expectNonePlanted = (text: string) => {
  for (const one of planted) expect(text).not.toContain(one);
};

const QUESTION = "La garantie de 12 mois figure-t-elle sur le reçu ?";
const ANSWER = "Oui, la garantie de 12 mois sera indiquée sur votre reçu.";

/** A request of Ben's with an offer from Wend Électronique · Pissy, within the budget. */
function asked(more: Parameters<typeof theirOffer>[1] = {}) {
  signIn();
  const intent = published({ offers_received: 2 });
  const offer = theirOffer(intent, more);
  return { intent, offer };
}

test("« Poser une question privée » opens the conversation; the first message opens the thread, then goes under its delivery id (T10)", async () => {
  const { intent, offer } = asked();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-ask");
  expect(screen).toHavePathname(`/recherches/${intent.id}/conversation`);
  expect(screen.getByTestId("thread-branch").props.children).toBe(WEND_PISSY.name);
  expect(screen.getByTestId("thread-request")).toHaveTextContent(new RegExp(intent.product.title, "u"));
  expect(screen.getByText(formatAmount(offer.total_xof))).toBeTruthy();
  expect(screen.getByText(tb("thread.compareCount", { count: "2" }))).toBeTruthy();
  // Nothing to send yet: the button waits for words.
  expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
  expect(sent("POST", `/v1/offers/${offer.id}/threads`)).toHaveLength(0);

  await write(QUESTION);
  await press("thread-send");
  const opened = sent("POST", `/v1/offers/${offer.id}/threads`);
  expect(opened).toHaveLength(1);
  const thr = world.threads[0];
  expect(thr?.branch.id).toBe(WEND_PISSY.id);
  const sends = sent("POST", `/v1/threads/${thr?.id ?? ""}/messages`);
  expect(sends).toHaveLength(1);
  // The buyer names no branch; the delivery id is the send's own key, not the opening's.
  expect(sends[0]?.body).toEqual({ body: QUESTION });
  expect(sends[0]?.key).toBeTruthy();
  expect(sends[0]?.key).not.toBe(opened[0]?.key);
  expect(thr?.messages.map((one) => one.body)).toEqual([QUESTION]);
  // Sent: in the list as « Toi », the field empty, F36's wait for a reply.
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.getByText(tb("thread.you"))).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.value).toBe("");
  expect(screen.getByTestId("thread-waiting-reply")).toBeTruthy();
  expect(screen.getByText(tb("thread.waitingBody"))).toBeTruthy();
  expectNonePlanted(shown());
  // Nothing of the thread on the phone (T14).
  expect(persisted()).not.toContain(QUESTION);
  expect(persisted()).not.toContain(thr?.id ?? "?");
});

test("a question asked doesn't make the offer younger: past its validity, its page reads expired (T1)", async () => {
  const { intent, offer } = asked({ valid_until: "2026-12-09T08:00:50.000Z" });
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-ask");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(25_000);
  });
  await write(QUESTION);
  await press("thread-send");
  await act(async () => {
    await jest.advanceTimersByTimeAsync(25_000);
  });
  // Read again, nothing answers: what shows is the answer the page opened with.
  reply(`GET /v1/offers/${offer.id}`, () => new Promise<Response>(() => undefined));
  await act(() => {
    void testRouter.back();
  });
  await settle();
  expect(screen.getByText(tb("compare.expiredBody"))).toBeTruthy();
});

test("the branch's reply shows by its name, never a person's (FQ48), and F36's wait ends", async () => {
  const { intent, offer } = asked({ branch: AWA_GOUNGHIN });
  thread(intent.id, AWA_GOUNGHIN, [
    { author: "buyer", body: QUESTION },
    { author: "branch", body: ANSWER },
  ]);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.getByText(ANSWER)).toBeTruthy();
  expect(
    screen.getByText(tb("thread.branch", { branch: AWA_GOUNGHIN.name, zone: AWA_GOUNGHIN.zone.name })),
  ).toBeTruthy();
  expect(screen.queryByTestId("thread-waiting-reply")).toBeNull();
  // F35: the buyer's own message on the screen's cream, the shop's on the card's surface.
  const fills = screen
    .getAllByTestId(/^thread-bubble-msg_\d+$/)
    .map((one) => (StyleSheet.flatten(one.props.style) as { backgroundColor?: string }).backgroundColor);
  expect(fills).toEqual([color.cream, color.surface]);
  expect(screen.getByText(tb("thread.private"))).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.placeholder).toBe(
    tb("thread.placeholder", { branch: AWA_GOUNGHIN.name }),
  );
  // No second thread: the offer names the one there is.
  expect(sent("POST", `/v1/offers/${offer.id}/threads`)).toHaveLength(0);
  expectNonePlanted(shown());
  expect(persisted()).not.toContain(ANSWER);
  // What's kept of the thread in memory names no person either (T9, FQ48).
  const thr = world.threads[0];
  const kept = JSON.stringify(queryClient.getQueryData(keys.thread(thr?.id ?? "")));
  expect(kept).toContain(ANSWER);
  expectNonePlanted(kept);
});

test("a send whose answer was lost is tried again with the same delivery id, and lands once (T10)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-send");
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.value).toBe(QUESTION);
  // F34: the words held as they were, and « Envoyer » with them; « Réessayer » alone sends them again.
  expect(screen.getByTestId("thread-field").props.editable).toBe(false);
  expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
  await press("thread-send");
  expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(1);
  // Offline, « Réessayer » waits too (T52).
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(10);
  });
  expect(screen.getByTestId("thread-retry").props.accessibilityState).toMatchObject({ disabled: true });
  await press("thread-retry");
  expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(1);
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(10);
  });
  await press("thread-retry");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).toBe(sends[0]?.key);
  expect(thr.messages).toHaveLength(1);
  expect(screen.getAllByText(QUESTION)).toHaveLength(1);
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  // Sent: the field free again.
  expect(screen.getByTestId("thread-field").props.editable).toBe(true);
});

test("words written and not sent are there on return, from the offer or from the request, for that shop alone, and never on the phone (T14, T52)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY, [{ author: "branch", body: ANSWER }]);
  const other = thread(intent.id, AWA_GOUNGHIN, [{ author: "branch", body: ANSWER }]);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  await screen.unmount();
  await open(`/recherches/${intent.id}/conversation?fil=${thr.id}`);
  expect(screen.getByTestId("thread-field").props.value).toBe(QUESTION);
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  await screen.unmount();
  await open(`/recherches/${intent.id}/conversation?fil=${other.id}`);
  expect(screen.getByTestId("thread-field").props.value).toBe("");
  await screen.unmount();
  expect(persisted()).not.toContain(QUESTION);

  // Sent, they're gone from there too.
  await open(`/recherches/${intent.id}/conversation?fil=${thr.id}`);
  await press("thread-send");
  expect(screen.getByTestId("thread-field").props.value).toBe("");
  await screen.unmount();
  await open(`/recherches/${intent.id}/conversation?fil=${thr.id}`);
  expect(screen.getByTestId("thread-field").props.value).toBe("");
  expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(1);
});

test("a send whose answer was lost, then the page left: still said on return, and « Réessayer » sends it again under its delivery id, once (T10)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-send");
  await screen.unmount();
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  expect(say.mock.calls.filter(([words]) => words.startsWith(tb("thread.lostTitle")))).toHaveLength(1);
  expect(screen.getByTestId("thread-field").props.value).toBe(QUESTION);
  expect(screen.getByTestId("thread-field").props.editable).toBe(false);
  expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
  await press("thread-retry");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).toBe(sends[0]?.key);
  expect(thr.messages).toHaveLength(1);
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "", editable: true });
});

test("a send left in doubt in a conversation read-only since: once read again, nothing more to send there", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
  await press("thread-send");
  await screen.unmount();
  thr.state = "read_only";
  await act(async () => {
    await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 1000);
  });
  await open(`/recherches/${intent.id}/conversation?fil=${thr.id}`);
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("the page left while a message goes: on return it may have arrived, until its answer comes (T10)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  const slow = held("answer");
  reply(`POST /v1/threads/${thr.id}/messages`, slow.reply);
  await press("thread-send");
  // Under way on its own page: no doubt said.
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  await screen.unmount();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  await act(slow.release);
  await settle();
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "", editable: true });
  expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(1);
});

test("the page left while its conversation opens: on return the message is on its way, and it's sent once (T10)", async () => {
  const { intent, offer } = asked();
  const url = `/recherches/${intent.id}/conversation?offre=${offer.id}`;
  await open(url);
  await write(QUESTION);
  const slow = held("answer");
  reply(`POST /v1/offers/${offer.id}/threads`, slow.reply);
  await press("thread-send");
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  await screen.unmount();
  await open(url);
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: QUESTION, editable: false });
  await press("thread-retry");
  await act(slow.release);
  await settle();
  expect(world.threads).toHaveLength(1);
  expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([QUESTION]);
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "", editable: true });
});

/** A first send of `QUESTION` still on its way, its page left, and the conversation opened again. */
async function leftOnItsWay() {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  const url = `/recherches/${intent.id}/conversation?offre=${offer.id}`;
  await open(url);
  await write(QUESTION);
  // The server has it at once; its answer is on the way until `end` says it came, or got lost.
  let settleIt: (how: "answered" | "lost") => void = () => undefined;
  reply(`POST /v1/threads/${thr.id}/messages`, (next) => {
    const answer = next();
    return new Promise<Response>((resolve, reject) => {
      settleIt = (how) => {
        if (how === "lost") reject(new TypeError("Network request failed"));
        else resolve(answer);
      };
    });
  });
  await press("thread-send");
  await screen.unmount();
  await open(url);
  const sends = () => sent("POST", `/v1/threads/${thr.id}/messages`);
  const end = (how: "answered" | "lost") =>
    act(async () => {
      settleIt(how);
      await jest.advanceTimersByTimeAsync(400);
    });
  return { url, thr, sends, end };
}

test.each(["answered", "lost"] as const)(
  "« Réessayer » went through, then another message is in doubt: the first send, %s only now, changes nothing of it (T10)",
  async (how) => {
    const { thr, sends, end } = await leftOnItsWay();
    await press("thread-retry");
    expect(sends()[1]?.key).toBe(sends()[0]?.key);
    expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "", editable: true });
    await write("Et la livraison ?");
    reply(`POST /v1/threads/${thr.id}/messages`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await press("thread-send");
    expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
    await end(how);
    expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "Et la livraison ?", editable: false });
    await press("thread-retry");
    expect(sends()).toHaveLength(4);
    expect(sends()[3]?.key).toBe(sends()[2]?.key);
    expect(thr.messages.map((one) => one.body)).toEqual([QUESTION, "Et la livraison ?"]);
    expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  },
);

test.each(["answered", "lost"] as const)(
  "words written since are kept as they are when an earlier send is %s only now (T52)",
  async (how) => {
    const { url, sends, end } = await leftOnItsWay();
    await press("thread-retry");
    await write("Et la livraison ?");
    await end(how);
    expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
    await screen.unmount();
    await open(url);
    expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
    expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "Et la livraison ?", editable: true });
    expect(sends()).toHaveLength(2);
  },
);

test("the first send answered while « Réessayer » is on its way, then that one lost: the message was sent, and the field is free (T10)", async () => {
  const { thr, sends, end } = await leftOnItsWay();
  let lose: () => void = () => undefined;
  reply(
    `POST /v1/threads/${thr.id}/messages`,
    () =>
      new Promise<Response>((_resolve, reject) => {
        lose = () => {
          reject(new TypeError("Network request failed"));
        };
      }),
  );
  await press("thread-retry");
  await end("answered");
  await act(() => {
    lose();
  });
  await settle();
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "", editable: true });
  expect(sends()).toHaveLength(2);
  expect(thr.messages).toHaveLength(1);
});

test("one send lost while another of the same message is on its way: still in doubt until that one ends", async () => {
  const { thr, end } = await leftOnItsWay();
  reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
  await press("thread-retry");
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  await end("answered");
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: "", editable: true });
});

test("the conversation open twice, from the offer over the request's: sent from one, nothing is left to send in the other", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?fil=${thr.id}`);
  await write(QUESTION);
  await act(() => {
    navigation.push(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  });
  await settle();
  const [under, over] = screen.getAllByTestId("thread-field", { includeHiddenElements: true });
  expect(over?.props.value).toBe(QUESTION);
  await fireEvent.press(screen.getByTestId("thread-send"));
  await settle();
  expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(1);
  expect(under?.props.value).toBe("");
});

test("the page turned to another shop's conversation shows none of the words written to the first (T10)", async () => {
  const { intent } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  const other = thread(intent.id, AWA_GOUNGHIN);
  await open(`/recherches/${intent.id}/conversation?fil=${thr.id}`);
  await write(QUESTION);
  await act(() => {
    navigation.setParams({ fil: other.id });
  });
  await settle();
  expect(screen.getByTestId("thread-branch").props.children).toBe(AWA_GOUNGHIN.name);
  expect(screen.getByTestId("thread-field").props.value).toBe("");
});

test("a message refused on its merits keeps its words on return, with no doubt, and goes again under a new delivery id (T54)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, refusal(422, "INVALID_REQUEST"));
  await press("thread-send");
  await screen.unmount();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.queryByText(tb("thread.lostTitle"))).toBeNull();
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: QUESTION, editable: true });
  await press("thread-send");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).not.toBe(sends[0]?.key);
});

test("too many tries while a send is in doubt says the wait and keeps « Réessayer », the same delivery id (T10)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
  await press("thread-send");
  reply(`POST /v1/threads/${thr.id}/messages`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-retry");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  // It may still have arrived: said so, the words held, « Réessayer » the way once the wait is over,
  // counted down as part 3's other waits are.
  expect(screen.getByText(tb("thread.lostBody"))).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.editable).toBe(false);
  expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("thread-retry").props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(2000);
  });
  expect(screen.getByText(tooManyTitle(40))).toBeTruthy();
  await press("thread-retry");
  expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(2);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(40_000);
  });
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  expect(screen.getByTestId("thread-retry").props.accessibilityState).toMatchObject({ disabled: false });
  expect(screen.getByTestId("thread-field").props.editable).toBe(false);
  await press("thread-retry");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(3);
  expect(new Set(sends.map((one) => one.key)).size).toBe(1);
  expect(thr.messages).toHaveLength(1);
  expect(screen.queryByTestId("thread-notice")).toBeNull();
});

test("too many messages: the server's wait said, the words kept, the same delivery id next time", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-send");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(screen.getByText(tb("thread.rateLimitedBody"))).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.value).toBe(QUESTION);
  expect(thr.messages).toHaveLength(0);
  await press("thread-send");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends[1]?.key).toBe(sends[0]?.key);
  expect(thr.messages).toHaveLength(1);
});

test("other words are another message, under a new delivery id, even where the same words would keep theirs", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  // Too many messages outside a doubt judged nothing: the key stays for these words, the field free.
  reply(`POST /v1/threads/${thr.id}/messages`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-send");
  expect(screen.getByTestId("thread-field").props.editable).toBe(true);
  await write("Et la livraison ?");
  await press("thread-send");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).not.toBe(sends[0]?.key);
  expect(thr.messages.map((one) => one.body)).toEqual(["Et la livraison ?"]);
});

test("a refusal that judged a send in doubt frees its words; other words are another message, under a new delivery id", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
  await press("thread-send");
  // In doubt, the words can't change (F34): other words would be a second message.
  expect(screen.getByTestId("thread-field").props.editable).toBe(false);
  reply(`POST /v1/threads/${thr.id}/messages`, refusal(422, "INVALID_REQUEST", { param: "body" }));
  await press("thread-retry");
  expect(screen.getByText(tb("thread.refusedTitle"))).toBeTruthy();
  expect(screen.queryByTestId("thread-retry")).toBeNull();
  expect(screen.getByTestId("thread-field").props.editable).toBe(true);
  await write("Et la livraison ?");
  await press("thread-send");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(3);
  expect(sends[1]?.key).toBe(sends[0]?.key);
  expect(sends[2]?.key).not.toBe(sends[0]?.key);
  expect(thr.messages.map((one) => one.body)).toEqual(["Et la livraison ?"]);
});

test("a closed thread is read, never written", async () => {
  const { intent, offer } = asked();
  thread(intent.id, WEND_PISSY, [{ author: "buyer", body: QUESTION }], { state: "read_only" });
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  // A closed thread waits for nothing.
  expect(screen.queryByTestId("thread-waiting-reply")).toBeNull();
});

test("a send refused because the request ended for the branch closes the thread (STATE_CONFLICT)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  thr.state = "read_only";
  await press("thread-send");
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(thr.messages).toHaveLength(0);
});

test("a message Mon Bro hid shows its note, never its words, even an answer that still carried them", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY, [{ author: "branch", body: ANSWER }]);
  // The server sends a hidden message without its words; were it ever to carry them, the app drops them.
  reply(`GET /v1/threads/${thr.id}/messages`, async (next) => {
    const page = (await next().json()) as { items: Record<string, unknown>[] };
    return json(200, {
      ...page,
      items: page.items.map((one) => ({ ...one, hidden: true, body: "Appelle-moi au 70 11 22 33" })),
    });
  });
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByText(tb("thread.hidden"))).toBeTruthy();
  expect(shown()).not.toContain("Appelle-moi");
  // Not even in memory.
  expect(JSON.stringify(queryClient.getQueryData(keys.thread(thr.id)))).not.toContain("Appelle-moi");
});

test("words that look like contact details are said, not refused", async () => {
  const { intent, offer } = asked();
  thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write("Appelle-moi au 70 11 22 33");
  expect(screen.getByTestId("thread-contact")).toBeTruthy();
  expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: false });
});

test("an offer above the budget: the conversation reads as not there (T7, T8)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, { total_xof: intent.max_total_xof + 1 });
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(shown()).not.toContain(WEND_PISSY.name);
  // Handoff 4's part 3, F35: back to the request from the dock, whatever the reason (T7), and by the
  // top bar and Android's Back too, never to an offer that isn't there.
  expect(screen.getByTestId("thread-gone-back").props.accessibilityLabel).toBe(tb("thread.backRequest"));
  expect(screen.queryByLabelText(tb("thread.back"))).toBeNull();
  await press("thread-gone-back");
  expect(screen).toHavePathname(`/recherches/${intent.id}`);
});

test("a conversation not there goes back to the request by Android's Back (F35)", async () => {
  signIn();
  const intent = published({ offers_received: 1 });
  const offer = theirOffer(intent, { total_xof: intent.max_total_xof + 1 });
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen).toHavePathname(`/recherches/${intent.id}`);
});

test("older messages are read page by page, the oldest at the top", async () => {
  const { intent, offer } = asked();
  const many = Array.from({ length: 35 }, (_, index) => ({
    author: "buyer" as const,
    body: `Message ${String(index + 1)}`,
  }));
  thread(intent.id, WEND_PISSY, many);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByText("Message 35")).toBeTruthy();
  expect(screen.queryByText("Message 5")).toBeNull();
  await press("thread-older");
  expect(screen.getByText("Message 1")).toBeTruthy();
  expect(screen.queryByTestId("thread-older")).toBeNull();
  // Every message once, the oldest at the top.
  const order = screen
    .getAllByTestId(/^thread-message-msg_\d+-body$/)
    .map((one) => String((one.props as { children?: unknown }).children));
  expect(order).toEqual(many.map((one) => one.body));
});

test("the first message keeps its field while the thread opened is first read", async () => {
  const { intent, offer } = asked();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-ask");
  await write(QUESTION);
  const hold = held();
  reply("GET /v1/threads/thr_1/messages", hold.reply);
  await press("thread-send");
  expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([QUESTION]);
  // The first read hasn't answered: the message shows, the field is there, nothing reads « Chargement ».
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.getByTestId("thread-field")).toBeTruthy();
  expect(screen.queryByTestId("thread-loading")).toBeNull();
  await hold.release();
  await settle();
  expect(screen.getAllByText(QUESTION)).toHaveLength(1);
});

test("a first message whose answer was lost, its thread opened, is tried again in that thread, never opening another (T10)", async () => {
  const { intent, offer } = asked();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-ask");
  await write(QUESTION);
  reply("POST /v1/threads/thr_1/messages", (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-send");
  expect(screen.getByText(tb("thread.lostTitle"))).toBeTruthy();
  await press("thread-retry");
  expect(sent("POST", `/v1/offers/${offer.id}/threads`)).toHaveLength(1);
  const sends = sent("POST", "/v1/threads/thr_1/messages");
  expect(sends).toHaveLength(2);
  expect(sends[1]?.key).toBe(sends[0]?.key);
  expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([QUESTION]);
  expect(screen.getAllByText(QUESTION)).toHaveLength(1);
});

test("a thread whose opening was lost opens again under the same key; nothing was sent meanwhile (T10)", async () => {
  const { intent, offer } = asked();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-ask");
  await write(QUESTION);
  reply(`POST /v1/offers/${offer.id}/threads`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-send");
  expect(screen.getByText(tb("thread.openLostBody"))).toBeTruthy();
  // The message never left: its words can still change.
  expect(screen.getByTestId("thread-field").props).toMatchObject({ value: QUESTION, editable: true });
  expect(world.threads[0]?.messages).toEqual([]);
  await press("thread-retry");
  const opened = sent("POST", `/v1/offers/${offer.id}/threads`);
  expect(opened).toHaveLength(2);
  expect(opened[1]?.key).toBe(opened[0]?.key);
  expect(world.threads).toHaveLength(1);
  expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([QUESTION]);
});

test("a thread answered for another branch or request is no answer: none of its messages show (T7, T20)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY, [{ author: "branch", body: ANSWER }]);
  const other = async (next: () => Response) => {
    const page = (await next().json()) as { thread: Record<string, unknown> };
    return json(200, { ...page, thread: { ...page.thread, branch: AWA_GOUNGHIN } });
  };
  const route = `GET /v1/threads/${thr.id}/messages`;
  reply(route, other, other, other);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(screen.queryByText(ANSWER)).toBeNull();
  expect(screen.getByTestId("thread-failed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("offline, Envoyer is held and nothing is sent (T52)", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await write(QUESTION);
  await act(() => {
    onlineManager.setOnline(false);
  });
  try {
    expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
    await press("thread-send");
    expect(sent("POST", `/v1/threads/${thr.id}/messages`)).toHaveLength(0);
  } finally {
    await act(() => {
      onlineManager.setOnline(true);
    });
  }
});

test("the branch's reply comes in while the conversation shows, read every half minute, not offline", async () => {
  const { intent, offer } = asked();
  const thr = thread(intent.id, WEND_PISSY, [{ author: "buyer", body: QUESTION }]);
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByTestId("thread-waiting-reply")).toBeTruthy();
  const reads = () => sent("GET", `/v1/threads/${thr.id}/messages`).length;
  thr.messages.push({
    id: "msg_reply",
    author: "branch",
    body: ANSWER,
    hidden: false,
    sent_at: "2026-12-08T11:00:00.000Z",
  });
  await act(() => {
    onlineManager.setOnline(false);
  });
  const before = reads();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 1000);
  });
  expect(reads()).toBe(before);
  expect(screen.queryByText(ANSWER)).toBeNull();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 1000);
  });
  expect(screen.getByText(ANSWER)).toBeTruthy();
  expect(screen.queryByTestId("thread-waiting-reply")).toBeNull();
});

// Espace Pro (M06 / Conversation).

const BRANCH = "brn_mer_1_1";

function awaWithOffer() {
  signIn();
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  return { lead, offer };
}

test("M06's conversation: the branch opens its lead's thread, and sends with the id of the one the header names (T20)", async () => {
  const { lead, offer } = awaWithOffer();
  await open(`/pro/accueil/mon-offre?id=${offer.id}`);
  await press("offer-thread");
  expect(screen).toHavePathname("/pro/accueil/conversation");
  expect(screen.getByTestId("thread-request")).toHaveTextContent(/Téléviseur 43 pouces/u);
  expect(screen.getByText(tp("thread.yourOffer", { product: TCL.title }))).toBeTruthy();
  expect(screen.getByText(tp("leads.months", { count: 12 }))).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
  await write(ANSWER);
  await press("thread-send");
  const opened = sent("POST", `/v1/intents/${lead.id}/threads`);
  expect(opened).toHaveLength(1);
  expect(opened[0]?.body).toEqual({ branch_id: BRANCH });
  const thr = world.threads[0];
  const sends = sent("POST", `/v1/threads/${thr?.id ?? ""}/messages`);
  expect(sends[0]?.body).toEqual({ body: ANSWER, branch_id: BRANCH });
  expect(thr?.messages.map((one) => [one.author, one.body])).toEqual([["branch", ANSWER]]);
  expect(screen.getByText(tp("thread.you", { zone: "Gounghin" }))).toBeTruthy();
  expect(persisted()).not.toContain(ANSWER);
});

test("M06's conversation names the buyer by the request's reference alone (FQ48)", async () => {
  const { lead, offer } = awaWithOffer();
  const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: QUESTION }]);
  offer.thread_id = thr.id;
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.getByText(tp("thread.buyer", { reference: shownReference(lead.reference) }))).toBeTruthy();
  // The branch's side is kept under the branch: it goes when the branch's access does (T20).
  expect(queryClient.getQueryData(keys.thread(thr.id))).toBeUndefined();
  expect(queryClient.getQueryData(keys.branch(BRANCH, "thread", thr.id))).toBeDefined();
  purgeLostAccess(queryClient, {
    merchants: [],
    branches: [{ branch: { id: BRANCH }, capabilities: ["confirm_pickups"] }],
  });
  expect(queryClient.getQueryData(keys.branch(BRANCH, "thread", thr.id))).toBeUndefined();
  const text = shown();
  expectNonePlanted(text);
  for (const one of [String(LEAD_SENTINELS.budget), LEAD_SENTINELS.name, LEAD_SENTINELS.phone])
    expect(text).not.toContain(one);
});

test("M06's conversation gone while it shows leaves the shop's own lists on the phone, offline too (T7, T52)", async () => {
  const { lead, offer } = awaWithOffer();
  const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: QUESTION }]);
  offer.thread_id = thr.id;
  await open("/pro/accueil");
  const lists = () =>
    queryClient
      .getQueryCache()
      .findAll({ queryKey: keys.branch(BRANCH) })
      .filter((query) => query.queryKey.length === 3 && query.state.data !== undefined)
      .map((query) => query.queryKey[2]);
  const kept = lists();
  expect(kept).toContain("leads");
  await act(() => {
    navigation.push(`/pro/accueil/conversation?id=${offer.id}`);
  });
  await settle();
  expect(screen.getByText(QUESTION)).toBeTruthy();
  const shops = sent("GET", "/v1/me/pro").length;
  // Read again half a minute later, it isn't there for this shop any more.
  world.threads.splice(0);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 1_000);
  });
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(lists()).toEqual(expect.arrayContaining(kept));
  // Whether the shop is still this person's is asked once, not at each look.
  const asked = sent("GET", "/v1/me/pro").length - shops;
  expect(asked).toBeGreaterThan(0);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5_000);
  });
  expect(sent("GET", "/v1/me/pro").length - shops).toBe(asked);
});

test("M06's conversation on an ended lead is read, never written", async () => {
  const { lead, offer } = awaWithOffer();
  thread(lead.id, lead.branch, [{ author: "buyer", body: QUESTION }], { state: "read_only" });
  lead.state = "ended";
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("M06: a send whose answer was lost is tried again under the same delivery id, once; too many says the wait (T10)", async () => {
  const { lead, offer } = awaWithOffer();
  const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: QUESTION }]);
  offer.thread_id = thr.id;
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  await write(ANSWER);
  const route = `POST /v1/threads/${thr.id}/messages`;
  reply(route, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-send");
  expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.value).toBe(ANSWER);
  reply(route, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-command-retry");
  expect(screen.getByTestId("thread-command-refusal")).toBeTruthy();
  // It judged nothing: still in doubt, its words held, and « Réessayer » the one way on.
  expect(screen.getByTestId("thread-field").props.editable).toBe(false);
  expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
  await press("thread-command-retry");
  const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
  expect(sends).toHaveLength(3);
  expect(new Set(sends.map((one) => one.key)).size).toBe(1);
  expect(thr.messages.map((one) => one.body)).toEqual([QUESTION, ANSWER]);
  expect(screen.getAllByText(ANSWER)).toHaveLength(1);
});

test("M06: a send refused because the request ended for the branch closes the conversation (STATE_CONFLICT)", async () => {
  const { lead, offer } = awaWithOffer();
  const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: QUESTION }]);
  offer.thread_id = thr.id;
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  await write(ANSWER);
  thr.state = "read_only";
  await press("thread-send");
  expect(screen.getByText(tp("thread.readOnlyRefused"))).toBeTruthy();
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(thr.messages).toHaveLength(1);
});

test("M06: another branch chosen closes the conversation; nothing of it is read for that branch (T20)", async () => {
  signIn();
  addMerchant("Maison Awa", [gounghin, pissy], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: QUESTION }]);
  offer.thread_id = thr.id;
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  await settle();
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(screen.queryByTestId("thread")).toBeNull();
  expect(world.calls.filter((call) => call.path.includes("brn_mer_1_2") && call.path.includes("thread"))).toEqual([]);
});
