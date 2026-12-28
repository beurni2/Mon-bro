// M05 / Détail's « Conversation avec l’acheteur » and M06 / Conversation by the lead
// (docs/plans/stage-2-app-offers.md, part 6d, part 3), over Expo Router's testing library and the fake
// API in tests/fake-api.ts:
// - M05 offers the conversation when the branch may write first (an open lead, nothing sent yet) or
//   when the thread exists; an answered lead with a thread opens its offer's conversation;
// - by the lead: the request without an offer's rows; the first message opens the thread naming the
//   branch (`openLeadThread`, T20), under the same key on every retry (T10, T54), then sends with the
//   branch named; M05 names the thread afterwards;
// - an expired or paused lead's conversation is read, never written; a refusal closes it; a lead the
//   branch can't read reads « Cette conversation n’est pas disponible » (T7);
// - what the branch wrote and hasn't sent is there on return, with a send left in doubt, for that request
//   and branch alone, in memory only (T14, T20, T52, T54);
// - another branch chosen closes it (T20); nothing of it on the phone (T14), nothing planted shown.
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Dimensions, ScrollView } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import type { Fetched } from "../src/api/query.ts";
import { tp } from "../src/copy/index.ts";
import { THREAD_REFRESH_MS } from "../src/requests/ThreadFlow.tsx";
import { shownReference } from "../src/ui/reference.ts";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  LEAD_SENTINELS,
  pissy,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  thread,
  THREAD_SENTINELS,
  world,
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

const BRANCH = "brn_mer_1_1";
const FIRST = "Bonjour, nous avons ce téléviseur en stock à Gounghin. Souhaitez-vous une offre ?";
const ANSWER = "Oui, avec une garantie si possible.";

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Maison Awa · Gounghin with the TCL registered and a lead for it (open, nothing sent yet). */
function awaWithLead(more: Parameters<typeof addLead>[1] = {}, zones = [gounghin]) {
  signIn();
  addMerchant("Maison Awa", zones, "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  return addLead(BRANCH, more);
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

const leadReads = (id: string) => sent("GET", `/v1/branches/${BRANCH}/leads/${id}`).length;
const expectNonePlanted = () => {
  const text = JSON.stringify(screen.toJSON());
  for (const one of [
    THREAD_SENTINELS.name,
    THREAD_SENTINELS.phone,
    THREAD_SENTINELS.staff,
    String(LEAD_SENTINELS.budget),
    LEAD_SENTINELS.name,
    LEAD_SENTINELS.phone,
  ])
    expect(text).not.toContain(one);
};

test("an open lead offers the conversation; the first message opens its thread, then goes with the branch the header names (T20)", async () => {
  const lead = awaWithLead();
  await open(`/pro/demandes/demande?id=${lead.id}`);
  expect(screen.getByTestId("offer-preview")).toBeTruthy();
  const before = leadReads(lead.id);
  await press("lead-thread");
  expect(screen).toHavePathname("/pro/demandes/conversation");
  // The lead is read again as the conversation opens (a colleague may have opened its thread).
  expect(leadReads(lead.id)).toBe(before + 1);
  expect(screen.getByTestId("thread-request")).toHaveTextContent(/Téléviseur 43 pouces/u);
  // No offer yet: the request alone above the messages, and the field asks about the request.
  expect(screen.queryByTestId("thread-rows")).toBeNull();
  expect(screen.getByTestId("thread-field").props.placeholder).toBe(tp("thread.placeholderLead"));
  expect(proBranch()).toBe("Gounghin");
  expect(screen.queryByTestId("thread-closed")).toBeNull();
  await write(FIRST);
  await press("thread-send");
  const opened = sent("POST", `/v1/intents/${lead.id}/threads`);
  expect(opened).toHaveLength(1);
  expect(opened[0]?.body).toEqual({ branch_id: BRANCH });
  const thr = world.threads[0];
  expect(sent("POST", `/v1/threads/${thr?.id ?? ""}/messages`)[0]?.body).toEqual({ body: FIRST, branch_id: BRANCH });
  expect(thr?.messages.map((one) => [one.author, one.body])).toEqual([["branch", FIRST]]);
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(screen.getByText(tp("thread.you", { zone: "Gounghin" }))).toBeTruthy();
  expect(persisted()).not.toContain(FIRST);
  expectNonePlanted();
  // Back on M05, the link stays; opened again, the conversation reads the lead, which now names its
  // thread, and shows its message without opening another.
  await act(() => {
    navigation.back();
  });
  await settle();
  expect(screen).toHavePathname("/pro/demandes/demande");
  await press("lead-thread");
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(sent("POST", `/v1/intents/${lead.id}/threads`)).toHaveLength(1);
});

test("the first message sent makes neither the lead nor the offer younger: what's reckoned from them keeps the server's time (T1)", async () => {
  // The server's time as the phone reckons it from an answer in memory: the one it holds, moved on since.
  const reckoned = (key: readonly unknown[]) => {
    const state = queryClient.getQueryState<Fetched<unknown>>(key);
    return Date.parse(state?.data?.at ?? "") + Date.now() - (state?.dataUpdatedAt ?? 0);
  };
  const lead = awaWithLead();
  const offer = addOffer(lead);
  await open(`/pro/offres/offre?id=${offer.id}`);
  await press("offer-thread");
  const leadKey = keys.branch(BRANCH, "lead", lead.id);
  const offerKey = keys.branch(BRANCH, "offer", offer.id);
  await write(FIRST);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(25_000);
  });
  const before = [reckoned(leadKey), reckoned(offerKey)];
  // Read again, nothing answers: what's there is what the message changed.
  reply(`GET /v1/branches/${BRANCH}/leads/${lead.id}`, () => new Promise<Response>(() => undefined));
  reply(`GET /v1/branches/${BRANCH}/offers/${offer.id}`, () => new Promise<Response>(() => undefined));
  await press("thread-send");
  expect(world.threads).toHaveLength(1);
  expect(reckoned(leadKey)).toBeGreaterThanOrEqual(before[0] ?? Infinity);
  expect(reckoned(offerKey)).toBeGreaterThanOrEqual(before[1] ?? Infinity);
});

test("an opening whose answer was lost opens again under the same key: one thread, one message (T10)", async () => {
  const lead = awaWithLead();
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  await write(FIRST);
  const route = `POST /v1/intents/${lead.id}/threads`;
  reply(route, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-send");
  expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.value).toBe(FIRST);
  expect(world.threads).toHaveLength(1);
  expect(world.threads[0]?.messages).toEqual([]);
  await press("thread-command-retry");
  const opened = sent("POST", `/v1/intents/${lead.id}/threads`);
  expect(opened).toHaveLength(2);
  expect(new Set(opened.map((one) => one.key)).size).toBe(1);
  expect(world.threads).toHaveLength(1);
  expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([FIRST]);
  expect(screen.getAllByText(FIRST)).toHaveLength(1);
});

test("a lead whose thread exists: its messages, the buyer by the request's reference alone (FQ48); a send opens nothing", async () => {
  const lead = awaWithLead();
  const thr = thread(lead.id, lead.branch, [
    { author: "branch", body: FIRST },
    { author: "buyer", body: ANSWER },
  ]);
  await open(`/pro/demandes/demande?id=${lead.id}`);
  await press("lead-thread");
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(screen.getByText(ANSWER)).toBeTruthy();
  expect(screen.getByText(tp("thread.buyer", { reference: shownReference(lead.reference) }))).toBeTruthy();
  // The buyer's message may be reported (part 6d), the branch's own may not.
  const [mine, theirs] = thr.messages;
  expect(screen.getByTestId(`thread-report-${theirs?.id ?? ""}`)).toBeTruthy();
  expect(screen.queryByTestId(`thread-report-${mine?.id ?? ""}`)).toBeNull();
  await write("Elle est de 12 mois.");
  await press("thread-send");
  expect(sent("POST", `/v1/intents/${lead.id}/threads`)).toEqual([]);
  expect(thr.messages.map((one) => one.body)).toEqual([FIRST, ANSWER, "Elle est de 12 mois."]);
  expectNonePlanted();
});

// An answered lead without a thread opens it from its offer's page; an expired or a paused one can't
// open it (the server would refuse).
test.each([
  ["answered, no thread", "answered"],
  ["expired", "expired"],
  ["paused", "paused"],
] as const)("M05 offers no conversation to a lead %s", async (_name, kind) => {
  const lead = awaWithLead(
    kind === "expired" ? { expires_at: "2026-12-09T07:00:00.000Z" } : kind === "paused" ? { state: "paused" } : {},
  );
  if (kind === "answered") addOffer(lead);
  await open(`/pro/demandes/demande?id=${lead.id}`);
  expect(screen.getByTestId(`lead-${kind}`)).toBeTruthy();
  expect(screen.queryByTestId("lead-thread")).toBeNull();
});

test("an answered lead with its thread opens the offer's conversation, the offer's rows above it", async () => {
  const lead = awaWithLead();
  const offer = addOffer(lead);
  thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  await open(`/pro/demandes/demande?id=${lead.id}`);
  expect(screen.getByTestId("lead-offer-open")).toBeTruthy();
  await press("lead-thread");
  expect(screen).toHavePathname("/pro/demandes/conversation");
  expect(screen.getByTestId("thread-rows")).toBeTruthy();
  expect(screen.getByText(tp("thread.yourOffer", { product: TCL.title }))).toBeTruthy();
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(screen.getByTestId("thread-field").props.placeholder).toBe(tp("thread.placeholder"));
  expect(sent("GET", `/v1/branches/${BRANCH}/offers/${offer.id}`).length).toBeGreaterThan(0);
});

test("the request no longer open to the branch, which never offered: the opening is NOT_FOUND, and so is the lead (T7)", async () => {
  const lead = awaWithLead();
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  await write(FIRST);
  // Closed, expired or reserved meanwhile: the server no longer finds it for this branch.
  world.leads.set(BRANCH, []);
  const reads = leadReads(lead.id);
  await press("thread-send");
  expect(sent("POST", `/v1/intents/${lead.id}/threads`)).toHaveLength(1);
  expect(leadReads(lead.id)).toBe(reads + 1);
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  // The lead is what's read again, never an offer (there's none).
  expect(world.calls.filter((call) => call.path.includes("/offers/"))).toEqual([]);
  expect(world.threads).toEqual([]);
});

test("a colleague's offer meanwhile, then the request ended: the opening is STATE_CONFLICT and the conversation closes", async () => {
  const lead = awaWithLead();
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  await write(FIRST);
  addOffer(lead);
  lead.state = "ended";
  await press("thread-send");
  expect(screen.getByText(tp("thread.readOnlyRefused"))).toBeTruthy();
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(world.threads).toEqual([]);
});

test("its thread gone while it shows (NOT_FOUND on its half-minute read): the screen says it isn't there, and keeps nothing of it (T7)", async () => {
  const lead = awaWithLead();
  thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  expect(screen.getByText(FIRST)).toBeTruthy();
  world.leads.set(BRANCH, []);
  world.threads.splice(0);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 400);
  });
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  // The request the conversation was about is forgotten too, then read again: it isn't there either.
  expect(queryClient.getQueryData<{ data: unknown }>(keys.branch(BRANCH, "lead", lead.id))?.data).toBeNull();
  expect(screen.queryByText(FIRST)).toBeNull();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

// A guard: the server never serves a branch that never offered a lead past its expiry or paused (it
// answers NOT_FOUND), but a lead that reads so is never written.
test.each([
  ["past its expiry by the server's time (T1)", { expires_at: "2026-12-09T07:00:00.000Z" }],
  ["paused", { state: "paused" as const }],
])("by the lead, a lead %s is read, never written", async (_name, more) => {
  const lead = awaWithLead(more);
  thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("opened again from M05, the conversation shows its thread at once, before the lead is read again", async () => {
  const lead = awaWithLead();
  await open(`/pro/demandes/demande?id=${lead.id}`);
  await press("lead-thread");
  await write(FIRST);
  await press("thread-send");
  await act(() => {
    navigation.back();
  });
  await settle();
  const gate = held();
  reply(`GET /v1/branches/${BRANCH}/leads/${lead.id}`, gate.reply);
  await press("lead-thread");
  // The thread is named in what M05 keeps: its message shows while the lead's read waits.
  expect(screen.getByText(FIRST)).toBeTruthy();
  await gate.release();
  await settle();
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(sent("POST", `/v1/intents/${lead.id}/threads`)).toHaveLength(1);
});

test("a thread a colleague opened since M05 read the lead: nothing shows until the lead is read again, then its messages", async () => {
  const lead = awaWithLead();
  await open(`/pro/demandes/demande?id=${lead.id}`);
  thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  const gate = held();
  reply(`GET /v1/branches/${BRANCH}/leads/${lead.id}`, gate.reply);
  await press("lead-thread");
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(screen.getByTestId("thread-loading")).toBeTruthy();
  await gate.release();
  await settle();
  expect(screen.getByText(FIRST)).toBeTruthy();
  expect(screen.getByTestId("thread-field")).toBeTruthy();
  expect(sent("POST", `/v1/intents/${lead.id}/threads`)).toEqual([]);
});

test("the reply in the dock: what's said of it, at the messages' foot, comes into view as it appears", async () => {
  const window = Dimensions.get("window");
  Dimensions.set({ window: { ...window, width: 390, height: 844, fontScale: 1 } });
  try {
    const lead = awaWithLead();
    thread(lead.id, lead.branch, [
      { author: "branch", body: FIRST },
      { author: "buyer", body: ANSWER },
    ]);
    await open(`/pro/demandes/conversation?demande=${lead.id}`);
    const scrollToEnd = (ScrollView.prototype as unknown as { scrollToEnd: jest.Mock }).scrollToEnd;
    const grown = (height: number) => fireEvent(screen.getByTestId("thread-card"), "contentSizeChange", 390, height);
    await grown(1200);
    scrollToEnd.mockClear();
    await write("Elle est de 12 mois.");
    await grown(1210);
    expect(scrollToEnd).not.toHaveBeenCalled();
    await write("Appelez le 70 11 22 33.");
    expect(screen.getByTestId("thread-contact")).toBeTruthy();
    await grown(1300);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    // More words with the notice already there: the reader stays where they are.
    await write("Appelez le 70 11 22 33 demain.");
    await grown(1310);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    reply(`POST /v1/threads/${world.threads[0]?.id ?? ""}/messages`, new TypeError("Network request failed"));
    await press("thread-send");
    expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
    await grown(1400);
    expect(scrollToEnd).toHaveBeenCalledTimes(2);
  } finally {
    await act(() => {
      Dimensions.set({ window });
    });
  }
});

test("a send refused because the thread is read-only closes it (STATE_CONFLICT)", async () => {
  const lead = awaWithLead();
  const thr = thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  await write(ANSWER);
  thr.state = "read_only";
  await press("thread-send");
  expect(screen.getByText(tp("thread.readOnlyRefused"))).toBeTruthy();
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(thr.messages).toHaveLength(1);
});

test("a lead the branch can't read: « Cette conversation n’est pas disponible », nothing else read (T7)", async () => {
  awaWithLead();
  await open("/pro/demandes/conversation?demande=int_elsewhere");
  expect(screen.getByTestId("thread-gone")).toBeTruthy();
  expect(screen.getByText(tp("thread.gone"))).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(world.calls.filter((call) => call.path.includes("/threads"))).toEqual([]);
});

test("a lead's thread answered for another request or branch is no answer: none of its messages show (T7, T20)", async () => {
  const lead = awaWithLead();
  const thr = thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  const other = async (next: () => Response) => {
    const page = (await next().json()) as { thread: Record<string, unknown> };
    return json(200, { ...page, thread: { ...page.thread, intent_id: "int_other" } });
  };
  reply(`GET /v1/threads/${thr.id}/messages`, other, other, other);
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
  });
  expect(screen.queryByText(FIRST)).toBeNull();
  expect(screen.getByTestId("thread-failed")).toBeTruthy();
  expect(screen.queryByTestId("thread-field")).toBeNull();
});

test("another branch chosen closes the conversation; nothing of it is read for that branch (T20)", async () => {
  const lead = awaWithLead({}, [gounghin, pissy]);
  thread(lead.id, lead.branch, [{ author: "branch", body: FIRST }]);
  await open(`/pro/demandes/conversation?demande=${lead.id}`);
  expect(screen.getByText(FIRST)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  await settle();
  expect(screen.queryByText(FIRST)).toBeNull();
  expect(screen.queryByTestId("thread")).toBeNull();
  // Nothing of the lead or its thread is read once the branch changed, and nothing is read for the
  // branch chosen but its own list of leads.
  const threadReads = () => world.calls.filter((call) => call.path.includes("/threads/")).length;
  const before = threadReads();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 400);
  });
  expect(threadReads()).toBe(before);
  expect(world.calls.filter((call) => call.path.startsWith("/v1/branches/brn_mer_1_2/leads/"))).toEqual([]);
});

test("part 6c: the offer's conversation, its offer unreadable, « Réessayer » reads no lead before the offer names it", async () => {
  const lead = awaWithLead();
  const offer = addOffer(lead);
  const route = `GET /v1/branches/${BRANCH}/offers/${offer.id}`;
  // Each read is tried three times (src/api/cache.ts): two reads that fail, then one that doesn't.
  const failed = () => refusal(503, "SERVICE_UNAVAILABLE");
  reply(route, failed(), failed(), failed(), failed(), failed(), failed());
  const waitOut = () =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
  await open(`/pro/offres/conversation?id=${offer.id}`);
  await waitOut();
  expect(screen.getByTestId("thread-failed")).toBeTruthy();
  await press("thread-stopped-retry");
  await waitOut();
  expect(screen.getByTestId("thread-failed")).toBeTruthy();
  // No lead is asked for, not even one the app's own address check would refuse (src/api/http.ts).
  expect(world.calls.filter((call) => call.path.includes("/leads"))).toEqual([]);
  const unnamed = queryClient.getQueryState(keys.branch(BRANCH, "lead", ""));
  expect([unnamed?.status, unnamed?.errorUpdateCount ?? 0]).not.toContain("error");
  expect(unnamed?.errorUpdateCount ?? 0).toBe(0);
  await press("thread-stopped-retry");
  await waitOut();
  expect(screen.getByText(tp("thread.yourOffer", { product: TCL.title }))).toBeTruthy();
  expect(leadReads(lead.id)).toBeGreaterThan(0);
});

describe("what the branch wrote and hasn't sent", () => {
  /** The conversation opened again, as someone who left it comes back. */
  const again = async (url: string) => {
    await screen.unmount();
    await open(url);
  };
  const field = () => screen.getByTestId("thread-field").props;

  test("is there on return, by the request or by its offer, for that request alone, never on the phone; once sent it's gone (T14, T52)", async () => {
    const lead = awaWithLead();
    const offer = addOffer(lead);
    const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: ANSWER }]);
    const other = addLead(BRANCH);
    const byLead = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(byLead);
    await write(FIRST);
    expect(persisted()).not.toContain(FIRST);
    await again(`/pro/offres/conversation?id=${offer.id}`);
    expect(field().value).toBe(FIRST);
    expect(screen.queryByTestId("thread-command-stopped")).toBeNull();
    await again(`/pro/demandes/conversation?demande=${other.id}`);
    expect(field().value).toBe("");
    await again(byLead);
    await press("thread-send");
    expect(field().value).toBe("");
    await again(byLead);
    expect(field().value).toBe("");
    expect(thr.messages.map((one) => one.body)).toEqual([ANSWER, FIRST]);
    expect(persisted()).not.toContain(FIRST);
  });

  test("a send whose answer was lost is still said on return, and « Réessayer » sends the same one, once (T10, T54)", async () => {
    const lead = awaWithLead();
    const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: ANSWER }]);
    const url = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(url);
    await write(FIRST);
    reply(`POST /v1/threads/${thr.id}/messages`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await press("thread-send");
    await again(url);
    expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
    expect(field()).toMatchObject({ value: FIRST, editable: false });
    await press("thread-command-retry");
    const sends = sent("POST", `/v1/threads/${thr.id}/messages`);
    expect(sends).toHaveLength(2);
    expect(sends[1]?.key).toBe(sends[0]?.key);
    expect(thr.messages.map((one) => one.body)).toEqual([ANSWER, FIRST]);
    expect(screen.queryByTestId("thread-command-stopped")).toBeNull();
    expect(field()).toMatchObject({ value: "", editable: true });
  });

  test("a send left in doubt in a conversation closed since: nothing more to send there (T7)", async () => {
    const lead = awaWithLead();
    addOffer(lead);
    const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: ANSWER }]);
    const url = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(url);
    await write(FIRST);
    reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
    await press("thread-send");
    thr.state = "read_only";
    lead.state = "ended";
    await screen.unmount();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 1000);
    });
    await open(url);
    expect(screen.getByTestId("thread-closed")).toBeTruthy();
    expect(screen.queryByTestId("thread-command-stopped")).toBeNull();
  });

  test("an opening whose answer was lost, the page left: the words are there, and one thread holds one message (T10)", async () => {
    const lead = awaWithLead();
    const url = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(url);
    await write(FIRST);
    reply(`POST /v1/intents/${lead.id}/threads`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await press("thread-send");
    await again(url);
    // Nothing of the message went: no doubt to say, the words as they were.
    expect(screen.queryByTestId("thread-command-stopped")).toBeNull();
    expect(field()).toMatchObject({ value: FIRST, editable: true });
    await press("thread-send");
    expect(world.threads).toHaveLength(1);
    expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([FIRST]);
  });

  test("left while its conversation opens: on return the message is on its way, and it's sent once, as it was (T10)", async () => {
    const lead = awaWithLead();
    const url = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(url);
    await write(FIRST);
    const slow = held("answer");
    reply(`POST /v1/intents/${lead.id}/threads`, slow.reply);
    await press("thread-send");
    // Under way on its own page: no doubt said.
    expect(screen.queryByTestId("thread-command-stopped")).toBeNull();
    await again(url);
    expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
    expect(field()).toMatchObject({ value: FIRST, editable: false });
    await press("thread-command-retry");
    await act(slow.release);
    await settle();
    expect(world.threads).toHaveLength(1);
    expect(world.threads[0]?.messages.map((one) => one.body)).toEqual([FIRST]);
    expect(
      new Set(
        world.calls.filter((one) => one.path.endsWith("/messages") && one.method === "POST").map((one) => one.key),
      ).size,
    ).toBe(1);
    expect(field()).toMatchObject({ value: "", editable: true });
    expect(screen.queryByTestId("thread-command-stopped")).toBeNull();
  });

  test("a conversation that isn't there any more takes its own words along, and leaves another's, its send in doubt too (T7)", async () => {
    const lead = awaWithLead();
    const other = addLead(BRANCH);
    const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: ANSWER }]);
    const url = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(url);
    await write(FIRST);
    reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
    await press("thread-send");
    const gone = thread(other.id, other.branch, [{ author: "buyer", body: ANSWER }]);
    await again(`/pro/demandes/conversation?demande=${other.id}`);
    await write("Bonsoir.");
    world.leads.set(
      BRANCH,
      (world.leads.get(BRANCH) ?? []).filter((one) => one.id !== other.id),
    );
    world.threads.splice(world.threads.indexOf(gone), 1);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(THREAD_REFRESH_MS + 400);
    });
    expect(screen.getByTestId("thread-gone")).toBeTruthy();
    expect(queryClient.getQueryData(keys.branch(BRANCH, "thread-draft", other.id))).toBeUndefined();
    await again(url);
    expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
    expect(field().value).toBe(FIRST);
  });

  test("a request that opened again after it read as gone: its words and its send in doubt are still there (T7, T10)", async () => {
    const lead = awaWithLead();
    const thr = thread(lead.id, lead.branch, [{ author: "buyer", body: ANSWER }]);
    const url = `/pro/demandes/conversation?demande=${lead.id}`;
    await open(url);
    await write(FIRST);
    reply(`POST /v1/threads/${thr.id}/messages`, new TypeError("Network request failed"));
    await press("thread-send");
    const leads = world.leads.get(BRANCH) ?? [];
    world.leads.set(
      BRANCH,
      leads.filter((one) => one.id !== lead.id),
    );
    await screen.unmount();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5 * 60_000);
    });
    await open(`/pro/demandes/demande?id=${lead.id}`);
    expect(queryClient.getQueryData(keys.branch(BRANCH, "lead", lead.id))).toMatchObject({ data: null });
    world.leads.set(BRANCH, leads);
    await again(url);
    await settle();
    expect(screen.getByTestId("thread-command-stopped")).toBeTruthy();
    expect(field()).toMatchObject({ value: FIRST, editable: false });
  });

  test("another branch of the shop has its own words for the same request (T20)", async () => {
    signIn();
    addMerchant("Maison Awa", [gounghin, pissy], "approved");
    registered(BRANCH, TCL, { condition: "new", availability: "available" });
    registered("brn_mer_1_2", TCL, { condition: "new", availability: "available" });
    const lead = addLead(BRANCH);
    await open(`/pro/demandes/conversation?demande=${lead.id}`);
    await write(FIRST);
    expect(queryClient.getQueryData(keys.branch(BRANCH, "thread-draft", lead.id))).toMatchObject({ text: FIRST });
    expect(queryClient.getQueryData(keys.branch("brn_mer_1_2", "thread-draft", lead.id))).toBeUndefined();
  });
});
