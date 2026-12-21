// Part 6d, part 2: B08 lists the request's conversations, and one opens by its thread
// (docs/plans/stage-2-app-offers.md), over Expo Router's testing library and the fake API in
// tests/fake-api.ts:
// - B08 lists the request's conversations, the newest message first, each with its branch, its last
//   message's time and « Conversation fermée » tagged once read-only; nothing of them on the phone (T14);
// - a list answering for another request, or that can't be read, shows none, and the request stands;
// - a conversation opened from the list reads its thread between the request and its branch, shows
//   the branch and the request without an offer, and writes into it under its key, opening nothing
//   (T10); B08's list is read again after the send;
// - with an offer, it offers the comparison, and reporting the branch's message works as from it;
// - read-only, it reads « Conversation fermée » with no field; a thread the list doesn't name, or
//   NOT_FOUND, « Cette conversation n'est pas disponible » (T7); offline, from memory with its time.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { shownReference } from "../src/ui/reference.ts";
import {
  app,
  AWA_GOUNGHIN,
  ben,
  installFakeApi,
  json,
  pissy,
  published,
  refusal,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  session,
  theirOffer,
  thread,
  THREAD_SENTINELS,
  world,
  WEND_PISSY,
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
const expectNonePlanted = (text: string) => {
  for (const one of Object.values(THREAD_SENTINELS)) expect(text).not.toContain(one);
};

/** Maison Awa's other branch, at Pissy. */
const AWA_PISSY = { id: "bra_awa_pissy", merchant_id: "mer_awa", name: "Boutique Awa", zone: pissy };

const QUESTION = "La garantie de 12 mois figure-t-elle sur le reçu ?";
const HELLO = "Bonjour, nous avons ce téléviseur en stock. Souhaitez-vous une offre ?";
const ANSWER = "Oui, la garantie de 12 mois sera indiquée sur votre reçu.";

/** Ben's request and three conversations: Wend Électronique's, Ben's question at 10:05; Maison Awa's,
 * opened from its lead, its message at 11:20, the newest; Boutique Awa's, read-only, opened at 11:30
 * with none yet, so the server lists it first and B08 draws it last (part 4's F08). */
function three() {
  signIn();
  const intent = published();
  const wend = thread(intent.id, WEND_PISSY, [
    { author: "buyer", body: QUESTION, sent_at: "2026-12-08T10:05:00.000Z" },
  ]);
  const awa = thread(intent.id, AWA_GOUNGHIN, [{ author: "branch", body: HELLO, sent_at: "2026-12-08T11:20:00.000Z" }]);
  const closed = thread(intent.id, AWA_PISSY, [], { state: "read_only", created_at: "2026-12-08T11:30:00.000Z" });
  return { intent, wend, awa, closed };
}

test("B08 lists the request's conversations, the newest message first, with their words; nothing of them on the phone (T14)", async () => {
  const { intent, wend, awa, closed } = three();
  await open(`/recherches/${intent.id}`);
  expect(screen.getByTestId("request-conversations")).toBeTruthy();
  expect(screen.getByText(tb("mine.conversationsTitle"))).toBeTruthy();
  expect(screen.getAllByTestId(/^request-conversation-[^-]+$/).map((row) => row.props.testID as string)).toEqual([
    `request-conversation-${awa.id}`,
    `request-conversation-${wend.id}`,
    `request-conversation-${closed.id}`,
  ]);
  const at = "2026-12-08T11:20:00.000Z";
  expect(screen.getByText("Maison Awa · Gounghin")).toBeTruthy();
  expect(screen.getByText(`Dernier message le ${formatDateTime(at, { now: SERVER_TIME })}`)).toBeTruthy();
  // A screen reader hears whom it's with, and the date in full (T4).
  expect(screen.getByTestId(`request-conversation-${awa.id}`).props.accessibilityLabel).toBe(
    `Conversation avec Maison Awa, Gounghin. Dernier message le ${formatFullDateTime(at)}`,
  );
  // A closed conversation's tag under its branch (handoff 4's part 4 F08), its line as any other's.
  expect(screen.getByTestId(`request-conversation-${closed.id}-tag`)).toHaveTextContent("Conversation fermée");
  expect(screen.getByText("Aucun message pour le moment")).toBeTruthy();
  expect(screen.queryByTestId(`request-conversation-${awa.id}-tag`)).toBeNull();
  expect(screen.getByTestId(`request-conversation-${closed.id}`).props.accessibilityLabel).toBe(
    "Conversation avec Boutique Awa, Pissy. Conversation fermée. Aucun message pour le moment",
  );
  // The list read for this request alone; nothing of a person shows (FQ48), and nothing of the
  // conversations is kept on the phone (T14).
  expect(sent("GET", `/v1/intents/${intent.id}/threads`).length).toBeGreaterThan(0);
  expectNonePlanted(shown());
  const kept = persisted();
  for (const one of [awa.id, wend.id, closed.id, "Maison Awa", "Boutique Awa"]) expect(kept).not.toContain(one);
  expect(queryClient.getQueryData(keys.intentThreads(intent.id))).toBeTruthy();
});

test("no conversation: no card, the request as before", async () => {
  signIn();
  const intent = published();
  await open(`/recherches/${intent.id}`);
  expect(screen.getByTestId("request-version")).toBeTruthy();
  expect(screen.queryByTestId("request-conversations")).toBeNull();
});

test("a list answering for another request is no answer: no card, the request as before (T7)", async () => {
  signIn();
  const mine = published();
  const other = published();
  thread(other.id, AWA_GOUNGHIN, [{ author: "branch", body: HELLO }]);
  // Answered for another request: no answer, whatever it holds (T7).
  const foreign = () => json(200, { items: [{ ...threadFor(other.id), intent_id: other.id }] });
  reply(`GET /v1/intents/${mine.id}/threads`, foreign(), foreign(), foreign(), foreign());
  await open(`/recherches/${mine.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(screen.getByTestId("request-version")).toBeTruthy();
  expect(screen.queryByTestId("request-conversations")).toBeNull();
  expect(shown()).not.toContain(HELLO);
  expect(screen.queryByTestId("request-failed")).toBeNull();
});

test("a list that can't be read: no card, the request as before, with no failure of its own", async () => {
  signIn();
  const broken = published();
  thread(broken.id, AWA_GOUNGHIN, [{ author: "branch", body: HELLO }]);
  reply(`GET /v1/intents/${broken.id}/threads`, ...[1, 2, 3, 4].map(() => refusal(500, "INTERNAL")));
  await open(`/recherches/${broken.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(screen.getByTestId("request-version")).toBeTruthy();
  expect(screen.queryByTestId("request-conversations")).toBeNull();
  expect(screen.queryByTestId("request-failed")).toBeNull();
});

/** The thread as the fake answers it, for a reply to change. */
function threadFor(intentId: string) {
  const one = world.threads.find((each) => each.intent_id === intentId);
  if (!one) throw new Error("a thread");
  return { id: one.id, intent_id: one.intent_id, branch: one.branch, state: one.state, created_at: one.created_at };
}

test("a conversation opened from B08 reads its thread, shows the branch and the request without an offer, and writes into it under its key, opening nothing (T10)", async () => {
  const { intent, awa } = three();
  await open(`/recherches/${intent.id}`);
  const before = sent("GET", `/v1/intents/${intent.id}/threads`).length;
  await press(`request-conversation-${awa.id}`);
  expect(screen).toHavePathname(`/recherches/${intent.id}/conversation`);
  expect(screen.getByTestId("thread-branch").props.children).toBe("Maison Awa");
  expect(screen.getByTestId("thread-line").props.children).toBe("Gounghin");
  expect(screen.getByText(tb("thread.reference", { reference: shownReference(intent.reference) }))).toBeTruthy();
  expect(screen.getByText(HELLO)).toBeTruthy();
  // No offer: no row, no way to one, nothing to compare yet.
  expect(screen.queryByTestId("thread-rows")).toBeNull();
  expect(screen.queryByTestId("thread-offer")).toBeNull();
  expect(screen.queryByTestId("thread-compare")).toBeNull();
  expect(sent("GET", `/v1/threads/${awa.id}/messages`).length).toBeGreaterThan(0);

  await write(QUESTION);
  await press("thread-send");
  const sends = sent("POST", `/v1/threads/${awa.id}/messages`);
  expect(sends).toHaveLength(1);
  expect(sends[0]?.body).toEqual({ body: QUESTION });
  expect(sends[0]?.key).toBeTruthy();
  // The thread was there: nothing opened.
  expect(world.calls.filter((call) => call.method === "POST" && call.path.endsWith("/threads"))).toHaveLength(0);
  expect(awa.messages.map((one) => one.body)).toEqual([HELLO, QUESTION]);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  // B08's list read again for the message just sent.
  expect(sent("GET", `/v1/intents/${intent.id}/threads`).length).toBeGreaterThan(before);

  // The top bar's back leads to the request.
  const topBack = () => {
    const [one, ...others] = screen
      .getAllByLabelText(tb("thread.backRequest"))
      .filter((each) => each.props.testID !== "thread-back-request");
    if (!one || others.length > 0) throw new Error("one back in the top bar");
    return one;
  };
  await fireEvent.press(topBack());
  await settle();
  expect(screen).toHavePathname(`/recherches/${intent.id}`);
  expect(screen.getByTestId("request-conversations")).toBeTruthy();
  // Handoff 4's part 3, F39: « Revenir à ma recherche » under « Envoyer » too, to the same place.
  await press(`request-conversation-${awa.id}`);
  expect(screen.getByTestId("thread-back-request").props.accessibilityLabel).toBe(tb("thread.backRequest"));
  await press("thread-back-request");
  expect(screen).toHavePathname(`/recherches/${intent.id}`);
  expect(screen.getByTestId("request-conversations")).toBeTruthy();
  expectNonePlanted(shown());
  expect(persisted()).not.toContain(QUESTION);
  expect(persisted()).not.toContain(HELLO);
});

test("with an offer, the conversation opened from B08 offers the comparison, and the branch's message can be reported", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  theirOffer(intent);
  const thr = thread(intent.id, WEND_PISSY, [
    { author: "buyer", body: QUESTION },
    { author: "branch", body: ANSWER },
  ]);
  const theirs = thr.messages[1];
  if (!theirs) throw new Error("the branch's message");
  await open(`/recherches/${intent.id}`);
  await press(`request-conversation-${thr.id}`);
  expect(screen.getByTestId("thread-compare")).toBeTruthy();
  expect(screen.getByText(tb("thread.compareCount", { count: "2" }))).toBeTruthy();
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  await press("thread-report-send");
  const reports = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(reports).toHaveLength(1);
  expect(reports[0]?.body).toEqual({ reason: "spam" });
  expect(screen.getByTestId(`thread-report-thanks-${theirs.id}`)).toBeTruthy();
});

test("a read-only conversation opened from B08 reads « Conversation fermée », with no field", async () => {
  const { intent, closed } = three();
  await open(`/recherches/${intent.id}`);
  await press(`request-conversation-${closed.id}`);
  expect(screen.getByTestId("thread-branch").props.children).toBe("Boutique Awa");
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(screen.queryByTestId("thread-waiting-reply")).toBeNull();
});

test("a thread the request's list doesn't name reads as not there, and is never read (T7)", async () => {
  const { intent } = three();
  await open(`/recherches/${intent.id}/conversation?fil=thr_somebody_else`);
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(screen.getByText(tb("thread.goneThreadBody"))).toBeTruthy();
  // Never read: the list doesn't name it.
  expect(sent("GET", "/v1/threads/thr_somebody_else/messages")).toHaveLength(0);
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("a thread answering NOT_FOUND reads as not there (T7)", async () => {
  const again = three();
  const missing = () => refusal(404, "NOT_FOUND");
  reply(`GET /v1/threads/${again.awa.id}/messages`, missing(), missing(), missing());
  await open(`/recherches/${again.intent.id}/conversation?fil=${again.awa.id}`);
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(screen.queryByText(HELLO)).toBeNull();
});

test("another buyer's request: its list answers NOT_FOUND, and its conversation reads as not there, never read (T7)", async () => {
  const theirs = three();
  const missing = () => refusal(404, "NOT_FOUND");
  reply(`GET /v1/intents/${theirs.intent.id}/threads`, missing(), missing(), missing());
  await open(`/recherches/${theirs.intent.id}/conversation?fil=${theirs.awa.id}`);
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(sent("GET", `/v1/threads/${theirs.awa.id}/messages`)).toHaveLength(0);
});

test("a thread answered for another branch than the list names is no answer: none of its messages show (T7)", async () => {
  const { intent, awa } = three();
  const other = async (next: () => Response) => {
    const page = (await next().json()) as { thread: Record<string, unknown> };
    return json(200, { ...page, thread: { ...page.thread, branch: WEND_PISSY } });
  };
  reply(`GET /v1/threads/${awa.id}/messages`, other, other, other);
  await open(`/recherches/${intent.id}/conversation?fil=${awa.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(screen.queryByText(HELLO)).toBeNull();
  expect(screen.getByTestId("thread-failed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("offline, a conversation opened by its thread shows from memory with the time of its read, and sends nothing (T52)", async () => {
  const { intent, awa } = three();
  await open(`/recherches/${intent.id}`);
  await press(`request-conversation-${awa.id}`);
  await write(QUESTION);
  await act(() => {
    onlineManager.setOnline(false);
  });
  try {
    expect(screen.getByText(HELLO)).toBeTruthy();
    expect(screen.getByTestId("thread-read-stale")).toBeTruthy();
    expect(screen.getByTestId("thread-send").props.accessibilityState).toMatchObject({ disabled: true });
    await press("thread-send");
    expect(sent("POST", `/v1/threads/${awa.id}/messages`)).toHaveLength(0);
  } finally {
    await act(() => {
      onlineManager.setOnline(true);
    });
  }
});

test("the list unreadable, then « Réessayer »: the thread is never read before the list names its branch, then its messages show (T7)", async () => {
  const { intent, awa } = three();
  reply(`GET /v1/intents/${intent.id}/threads`, ...[1, 2, 3].map(() => refusal(500, "INTERNAL")));
  await open(`/recherches/${intent.id}/conversation?fil=${awa.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(screen.getByTestId("thread-failed")).toBeTruthy();
  expect(sent("GET", `/v1/threads/${awa.id}/messages`)).toHaveLength(0);
  await press("thread-stopped-retry");
  await settle();
  expect(screen.getByText(HELLO)).toBeTruthy();
  expect(screen.queryByTestId("thread-failed")).toBeNull();
  // Read once its branch was known, between this request and Maison Awa · Gounghin.
  expect(sent("GET", `/v1/threads/${awa.id}/messages`).length).toBeGreaterThan(0);
});

test("a send refused because the request ended for the branch closes the conversation, and B08's list is read again (STATE_CONFLICT)", async () => {
  const { intent, awa } = three();
  await open(`/recherches/${intent.id}`);
  await press(`request-conversation-${awa.id}`);
  const before = sent("GET", `/v1/intents/${intent.id}/threads`).length;
  await write(QUESTION);
  awa.state = "read_only";
  await press("thread-send");
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(awa.messages.map((one) => one.body)).toEqual([HELLO]);
  expect(sent("GET", `/v1/intents/${intent.id}/threads`).length).toBeGreaterThan(before);
});

test("a send answered NOT_FOUND: the conversation reads as not there (T7)", async () => {
  const { intent, awa } = three();
  await open(`/recherches/${intent.id}`);
  await press(`request-conversation-${awa.id}`);
  await write(QUESTION);
  reply(`POST /v1/threads/${awa.id}/messages`, refusal(404, "NOT_FOUND"));
  await press("thread-send");
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(screen.getByText(tb("thread.goneThreadBody"))).toBeTruthy();
});

test("a request that isn't there: its conversation reads as not there, and nothing of it is read (T7)", async () => {
  signIn();
  await open("/recherches/int_somebody_else/conversation?fil=thr_1");
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(sent("GET", "/v1/threads/thr_1/messages")).toHaveLength(0);
});

test("« Comparer les 2 offres » in a conversation opened from B08 opens the comparison", async () => {
  signIn();
  const intent = published({ offers_received: 2 });
  theirOffer(intent);
  const thr = thread(intent.id, AWA_PISSY, [{ author: "branch", body: HELLO }]);
  await open(`/recherches/${intent.id}`);
  await press(`request-conversation-${thr.id}`);
  await press("thread-compare");
  expect(screen).toHavePathname(`/recherches/${intent.id}/offres`);
});

test("the request closed on B08: its conversations are read again, and read « Conversation fermée »", async () => {
  const { intent, awa } = three();
  await open(`/recherches/${intent.id}`);
  const before = sent("GET", `/v1/intents/${intent.id}/threads`).length;
  await fireEvent.press(screen.getByTestId("manage-close"));
  await settle();
  // The server reads every thread of an ended request read-only.
  for (const one of world.threads) one.state = "read_only";
  await fireEvent.press(screen.getByTestId("manage-confirm"));
  await settle();
  expect(sent("GET", `/v1/intents/${intent.id}/threads`).length).toBeGreaterThan(before);
  expect(screen.getByTestId(`request-conversation-${awa.id}`).props.accessibilityLabel).toContain(
    "Conversation fermée",
  );
});
