// Part 6d, « Signaler ce message » (docs/plans/stage-2-app-offers.md), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - the buyer reports the branch's message with a reason and a note: one report under its key, no
//   branch named; the thanks under it, and « Message signalé » in its place for the session;
// - the branch reports the buyer's message naming itself (T20), and its reports go with its access;
// - neither side's own messages, nor a hidden one, offer it; a closed thread does;
// - the send held until a reason, and a note for « Autre motif »; « Annuler » clears it; offline held;
// - a report whose answer was lost is sent again under the same key, and lands once (T54), its panel
//   held as it was meanwhile, nothing sent offline; another message is another report; a refusal is
//   said and the thread read again; a report under way is sent once;
// - Android's back closes the panel; a read that hides its message closes it;
// - handoff 4's part 3 (slice 8.3c): the button stays above its open panel (F36); thanked, « Message
//   signalé » in its place and the thanks under it (F37); in doubt, the buyer's send waits with the
//   rest of the panel and only « Réessayer » sends it again, still after too many tries (F38);
// - nothing of a report reaches the phone's storage (T14), and nothing planted in its receipt shows.
import { formatFullDateTime } from "@monbro/domain/format";
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { purgeLostAccess } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tb, tp } from "../src/copy/index.ts";
import { tooManyPro } from "../src/pro/ProductsFlow.tsx";
import { tooManyTitle } from "../src/screens/failures.ts";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  held as holdAnswer,
  installFakeApi,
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

async function note(words: string) {
  await fireEvent.changeText(screen.getByTestId("thread-report-note"), words);
  await settle();
}

const held = (testID: string) =>
  (screen.getByTestId(testID).props as { accessibilityState?: { disabled?: boolean } }).accessibilityState?.disabled ===
  true;
const shown = () => JSON.stringify(screen.toJSON());
const expectNonePlanted = (text: string) => {
  for (const one of Object.values(THREAD_SENTINELS)) expect(text).not.toContain(one);
};

const QUESTION = "La garantie de 12 mois figure-t-elle sur le reçu ?";
const ANSWER = "Appelez-moi au 70 11 22 33, on s’arrange en dehors de Mon Bro.";
const NOTE = "Il me demande de payer en dehors de l’application.";

/** Ben's request, Wend Électronique · Pissy's offer, and their thread: Ben's question, then the
 * branch's answer. */
function talking() {
  signIn();
  const intent = published({ offers_received: 2 });
  const offer = theirOffer(intent);
  const thr = thread(intent.id, WEND_PISSY, [
    { author: "buyer", body: QUESTION },
    { author: "branch", body: ANSWER },
  ]);
  const [mine, theirs] = thr.messages;
  if (!mine || !theirs) throw new Error("two messages");
  return { intent, offer, thr, mine, theirs, route: `POST /v1/threads/${thr.id}/messages/${theirs.id}/reports` };
}

test("the buyer reports the branch's message: one report under its key, naming no branch; thanked, then « Message signalé » for the session", async () => {
  const { intent, offer, thr, mine, theirs } = talking();
  await open(`/recherches/${intent.id}/offre?offre=${offer.id}`);
  await press("offer-ask");
  // The buyer's own message offers nothing.
  expect(screen.queryByTestId(`thread-report-${mine.id}`)).toBeNull();
  const button = screen.getByTestId(`thread-report-${theirs.id}`);
  expect(button.props.accessibilityLabel).toBe(
    tb("thread.report.actionSpoken", { author: "Wend Électronique · Pissy", date: formatFullDateTime(theirs.sent_at) }),
  );
  await press(`thread-report-${theirs.id}`);
  expect(screen.getByText(tb("thread.report.question"))).toBeTruthy();
  expect(screen.getByText(tb("thread.report.private"))).toBeTruthy();
  for (const reason of ["prohibited", "contact_details", "abusive", "spam", "other"] as const) {
    expect(screen.getByText(tb(`thread.report.reasons.${reason}`))).toBeTruthy();
    // F36: no reason chosen as it opens.
    expect(screen.getByTestId(`thread-report-reason-${reason}`).props.accessibilityState).toMatchObject({
      checked: false,
    });
  }
  expect(held("thread-report-send")).toBe(true);
  // F36: the button stays above its panel while it's open.
  expect(held(`thread-report-${theirs.id}`)).toBe(false);

  await press("thread-report-reason-contact_details");
  expect(screen.getByTestId("thread-report-reason-contact_details").props.accessibilityState).toMatchObject({
    checked: true,
  });
  await note(`  ${NOTE}  `);
  await press("thread-report-send");
  const reports = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(reports).toHaveLength(1);
  expect(reports[0]?.body).toEqual({ reason: "contact_details", note: NOTE });
  expect(reports[0]?.key).toBeTruthy();
  expect(world.reports).toMatchObject([{ message_id: theirs.id, side: "buyer", reason: "contact_details" }]);
  // Thanked under it, « Message signalé » in the button's place (F37); the panel gone.
  expect(screen.getByTestId(`thread-report-thanks-${theirs.id}`)).toBeTruthy();
  expect(screen.getByText(tb("thread.report.thanks"))).toBeTruthy();
  expect(screen.getByTestId(`thread-reported-${theirs.id}`).props.children).toBe(tb("thread.report.done"));
  expect(screen.queryByTestId("thread-report-panel")).toBeNull();
  expect(screen.queryByTestId(`thread-report-${theirs.id}`)).toBeNull();
  expectNonePlanted(shown());

  // Back to the offer and into the conversation again: still reported, no longer thanked.
  await fireEvent.press(screen.getByLabelText(tb("thread.back")));
  await settle();
  await press("offer-ask");
  expect(screen.getByTestId(`thread-reported-${theirs.id}`).props.children).toBe(tb("thread.report.done"));
  expect(screen.queryByTestId(`thread-report-thanks-${theirs.id}`)).toBeNull();
  expect(screen.queryByTestId(`thread-report-${theirs.id}`)).toBeNull();
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`)).toHaveLength(1);

  // In memory only: the ids, never the reason, the note or the receipt (T14).
  expect(queryClient.getQueryData(keys.reported(keys.thread(thr.id)))).toEqual([theirs.id]);
  const saved = persisted();
  for (const one of [NOTE, "contact_details", "rpt_1", theirs.id]) expect(saved).not.toContain(one);
});

test("the send waits for a reason, and for a note with « Autre motif »; « Annuler » clears it; offline it's held (T52)", async () => {
  const { intent, offer, thr, theirs } = talking();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-other");
  expect(held("thread-report-send")).toBe(true);
  await note("   ");
  expect(held("thread-report-send")).toBe(true);
  await note(NOTE);
  expect(held("thread-report-send")).toBe(false);
  await press("thread-report-reason-spam");
  await note("");
  expect(held("thread-report-send")).toBe(false);

  await press("thread-report-cancel");
  expect(screen.queryByTestId("thread-report-panel")).toBeNull();
  await press(`thread-report-${theirs.id}`);
  expect(screen.getByTestId("thread-report-reason-spam").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByTestId("thread-report-note").props.value).toBe("");

  await press("thread-report-reason-spam");
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(10);
  });
  expect(held("thread-report-send")).toBe(true);
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(10);
  });
  await press("thread-report-send");
  const reports = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(reports).toHaveLength(1);
  // No note, none sent.
  expect(reports[0]?.body).toEqual({ reason: "spam" });
});

test("a hidden message offers nothing; a closed thread can still be reported", async () => {
  signIn();
  const intent = published();
  const offer = theirOffer(intent);
  const thr = thread(
    intent.id,
    WEND_PISSY,
    [
      { author: "buyer", body: QUESTION },
      { author: "branch", body: ANSWER, hidden: true },
      { author: "branch", body: "Oui, elle y figure." },
    ],
    { state: "read_only" },
  );
  const [, hidden, kept] = thr.messages;
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  expect(screen.getByTestId("thread-closed")).toBeTruthy();
  expect(screen.queryByTestId(`thread-report-${hidden?.id ?? ""}`)).toBeNull();
  await press(`thread-report-${kept?.id ?? ""}`);
  await press("thread-report-reason-abusive");
  await press("thread-report-send");
  expect(world.reports).toMatchObject([{ message_id: kept?.id, side: "buyer", reason: "abusive" }]);
  expect(screen.getByTestId(`thread-report-thanks-${kept?.id ?? ""}`)).toBeTruthy();
});

test("a report whose answer was lost is sent again under the same key, and lands once (T54); another message is another report", async () => {
  signIn();
  const intent = published();
  const offer = theirOffer(intent);
  const thr = thread(intent.id, WEND_PISSY, [
    { author: "branch", body: ANSWER },
    { author: "branch", body: "Ou passez à la boutique." },
  ]);
  const [first, second] = thr.messages;
  const route = `POST /v1/threads/${thr.id}/messages/${first?.id ?? ""}/reports`;
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${first?.id ?? ""}`);
  await press("thread-report-reason-contact_details");
  reply(route, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-report-send");
  expect(screen.getByText(tb("thread.report.lostTitle"))).toBeTruthy();
  expect(screen.getByText(tb("thread.report.lostBody"))).toBeTruthy();
  // The panel stays as it was, for « Réessayer ».
  expect(screen.getByTestId("thread-report-reason-contact_details").props.accessibilityState).toMatchObject({
    checked: true,
  });
  await press("thread-report-retry");
  const tries = sent("POST", `/v1/threads/${thr.id}/messages/${first?.id ?? ""}/reports`);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.reports).toHaveLength(1);
  expect(screen.queryByText(tb("thread.report.lostTitle"))).toBeNull();
  expect(screen.getByTestId(`thread-report-thanks-${first?.id ?? ""}`)).toBeTruthy();

  await press(`thread-report-${second?.id ?? ""}`);
  await press("thread-report-reason-contact_details");
  await press("thread-report-send");
  const other = sent("POST", `/v1/threads/${thr.id}/messages/${second?.id ?? ""}/reports`);
  expect(other).toHaveLength(1);
  expect(other[0]?.key).not.toBe(tries[0]?.key);
  expect(world.reports.map((one) => one.message_id)).toEqual([first?.id, second?.id]);
  expect(screen.getByTestId(`thread-reported-${first?.id ?? ""}`)).toBeTruthy();
});

test("too many reports says the server's wait and keeps the key; a refusal is said and the thread read again", async () => {
  const { intent, offer, thr, theirs, route } = talking();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  reply(route, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-report-send");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(screen.getByText(tb("thread.report.rateLimitedBody"))).toBeTruthy();
  expect(screen.queryByTestId("thread-report-retry")).toBeNull();
  // Its own button, above the open panel, changes nothing, the wait still said (F36).
  await press(`thread-report-${theirs.id}`);
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  expect(screen.getByTestId("thread-report-reason-spam").props.accessibilityState).toMatchObject({ checked: true });

  const reads = sent("GET", `/v1/threads/${thr.id}/messages`).length;
  reply(route, refusal(404, "NOT_FOUND"));
  await press("thread-report-send");
  expect(screen.getByText(tb("thread.report.refusedTitle"))).toBeTruthy();
  expect(screen.getByText(tb("thread.report.refusedBody"))).toBeTruthy();
  expect(sent("GET", `/v1/threads/${thr.id}/messages`).length).toBeGreaterThan(reads);
  const tries = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  // A refusal that judged nothing keeps the key; one on its merits starts a new report next time.
  expect(tries[1]?.key).toBe(tries[0]?.key);
  await press("thread-report-send");
  const after = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(after).toHaveLength(3);
  expect(after[2]?.key).not.toBe(tries[1]?.key);
  expect(world.reports).toHaveLength(1);
});

test("while a report's answer is lost its panel holds as it was, every other button waits, and nothing goes offline (T52, T54)", async () => {
  signIn();
  const intent = published();
  const offer = theirOffer(intent);
  const thr = thread(intent.id, WEND_PISSY, [
    { author: "branch", body: ANSWER },
    { author: "branch", body: "Ou passez à la boutique." },
  ]);
  const [first, second] = thr.messages;
  const firstId = first?.id ?? "";
  const route = `POST /v1/threads/${thr.id}/messages/${firstId}/reports`;
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${firstId}`);
  await press("thread-report-reason-spam");
  reply(route, new TypeError("Network request failed"));
  await press("thread-report-send");
  expect(screen.getByText(tb("thread.report.lostTitle"))).toBeTruthy();
  // Other words would be another report: the reasons, the note, « Annuler » and the other button wait.
  expect(held("thread-report-reason-abusive")).toBe(true);
  expect(screen.getByTestId("thread-report-note").props.editable).toBe(false);
  expect(held("thread-report-cancel")).toBe(true);
  expect(held(`thread-report-${second?.id ?? ""}`)).toBe(true);
  // F38: its own button above, and its send, wait too; « Réessayer » alone sends it again.
  expect(held(`thread-report-${firstId}`)).toBe(true);
  expect(held("thread-report-send")).toBe(true);
  await press("thread-report-send");
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${firstId}/reports`)).toHaveLength(1);
  await press("thread-report-reason-abusive");
  expect(screen.getByTestId("thread-report-reason-spam").props.accessibilityState).toMatchObject({ checked: true });
  // Offline, « Réessayer » sends nothing (T52).
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(10);
  });
  expect(held("thread-report-retry")).toBe(true);
  await press("thread-report-retry");
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${firstId}/reports`)).toHaveLength(1);
  await act(async () => {
    onlineManager.setOnline(true);
    await jest.advanceTimersByTimeAsync(10);
  });
  await press("thread-report-retry");
  const tries = sent("POST", `/v1/threads/${thr.id}/messages/${firstId}/reports`);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(tries[1]?.body).toEqual({ reason: "spam" });
  expect(world.reports).toHaveLength(1);
  expect(held(`thread-report-${second?.id ?? ""}`)).toBe(false);
});

test("too many tries while a report is in doubt says the wait and keeps « Réessayer », the same key (T54)", async () => {
  const { intent, offer, thr, theirs, route } = talking();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  reply(route, new TypeError("Network request failed"));
  await press("thread-report-send");
  reply(route, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-report-retry");
  expect(screen.getByText(tooManyTitle(42))).toBeTruthy();
  // It may still have arrived: said so, the panel held, « Réessayer » the way once the wait is over.
  expect(screen.getByText(tb("thread.report.lostBody"))).toBeTruthy();
  expect(held("thread-report-send")).toBe(true);
  expect(held("thread-report-cancel")).toBe(true);
  expect(held("thread-report-retry")).toBe(true);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(42_000);
  });
  expect(screen.getByText(tb("thread.report.lostTitle"))).toBeTruthy();
  expect(held("thread-report-retry")).toBe(false);
  await press("thread-report-retry");
  const tries = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(tries).toHaveLength(3);
  expect(new Set(tries.map((one) => one.key)).size).toBe(1);
  expect(world.reports).toHaveLength(1);
  expect(screen.getByTestId(`thread-report-thanks-${theirs.id}`)).toBeTruthy();
});

test("a report under way goes once: the send and the other buttons wait for its answer", async () => {
  signIn();
  const intent = published();
  const offer = theirOffer(intent);
  const thr = thread(intent.id, WEND_PISSY, [
    { author: "branch", body: ANSWER },
    { author: "branch", body: "Ou passez à la boutique." },
  ]);
  const [first, second] = thr.messages;
  const firstId = first?.id ?? "";
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${firstId}`);
  await press("thread-report-reason-abusive");
  const hold = holdAnswer();
  reply(`POST /v1/threads/${thr.id}/messages/${firstId}/reports`, hold.reply);
  await fireEvent.press(screen.getByTestId("thread-report-send"));
  await fireEvent.press(screen.getByTestId("thread-report-send"));
  await fireEvent.press(screen.getByTestId(`thread-report-${second?.id ?? ""}`));
  await settle();
  expect(screen.getByTestId("thread-report-reason-abusive").props.accessibilityState).toMatchObject({ checked: true });
  await hold.release();
  await settle();
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${firstId}/reports`)).toHaveLength(1);
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${second?.id ?? ""}/reports`)).toHaveLength(0);
  expect(screen.getByTestId(`thread-report-thanks-${firstId}`)).toBeTruthy();
  expect(world.reports).toHaveLength(1);
});

test("Android's back closes the panel and stays on the conversation; a read that hides its message closes it", async () => {
  const { intent, offer, thr, theirs } = talking();
  await open(`/recherches/${intent.id}/conversation?offre=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.queryByTestId("thread-report-panel")).toBeNull();
  expect(screen.getByTestId(`thread-report-${theirs.id}`)).toBeTruthy();
  expect(screen).toHavePathname(`/recherches/${intent.id}/conversation`);

  await press(`thread-report-${theirs.id}`);
  theirs.hidden = true;
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.thread(thr.id), exact: true });
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByText(tb("thread.hidden"))).toBeTruthy();
  expect(screen.queryByTestId("thread-report-panel")).toBeNull();
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`)).toHaveLength(0);
});

// Espace Pro (M06 / Conversation).

const BRANCH = "brn_mer_1_1";

function awaTalking() {
  signIn();
  addMerchant("Maison Awa", [gounghin], "approved");
  registered(BRANCH, TCL, { condition: "new", availability: "available" });
  const lead = addLead(BRANCH);
  const offer = addOffer(lead);
  const thr = thread(lead.id, lead.branch, [
    { author: "buyer", body: QUESTION },
    { author: "branch", body: "Oui, elle figure sur le reçu." },
  ]);
  offer.thread_id = thr.id;
  const [theirs, mine] = thr.messages;
  if (!mine || !theirs) throw new Error("two messages");
  return { lead, offer, thr, mine, theirs, route: `POST /v1/threads/${thr.id}/messages/${theirs.id}/reports` };
}

test("M06: the branch reports the buyer's message naming itself (T20); its reports go with its access", async () => {
  const { offer, thr, mine, theirs } = awaTalking();
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  expect(screen.queryByTestId(`thread-report-${mine.id}`)).toBeNull();
  await press(`thread-report-${theirs.id}`);
  expect(screen.getByText(tp("thread.report.question"))).toBeTruthy();
  expect(screen.getByText(tp("thread.report.private"))).toBeTruthy();
  await press("thread-report-reason-other");
  await note(NOTE);
  await press("thread-report-send");
  const reports = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(reports).toHaveLength(1);
  expect(reports[0]?.body).toEqual({ reason: "other", note: NOTE, branch_id: BRANCH });
  expect(world.reports).toMatchObject([{ message_id: theirs.id, side: "branch", reason: "other" }]);
  expect(screen.getByTestId(`thread-report-thanks-${theirs.id}`)).toBeTruthy();
  expect(screen.getByText(tp("thread.report.thanks"))).toBeTruthy();
  expectNonePlanted(shown());
  expect(persisted()).not.toContain(NOTE);
  // Under the branch, so it goes when the branch's access to its requests does (T20).
  const kept = keys.reported(keys.branch(BRANCH, "thread", thr.id));
  expect(queryClient.getQueryData(kept)).toEqual([theirs.id]);
  purgeLostAccess(queryClient, {
    merchants: [],
    branches: [{ branch: { id: BRANCH }, capabilities: ["confirm_pickups"] }],
  });
  expect(queryClient.getQueryData(kept)).toBeUndefined();
});

test("M06: a report whose answer was lost shows Espace Pro's panel and goes again under the same key; FORBIDDEN is said and the access read again", async () => {
  const { offer, thr, theirs, route } = awaTalking();
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-abusive");
  reply(route, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("thread-report-send");
  expect(screen.getByTestId("thread-report-stopped")).toBeTruthy();
  // Its own send waits with the rest of the panel: only « Réessayer » goes on (F21).
  expect(held("thread-report-send")).toBe(true);
  expect(held("thread-report-cancel")).toBe(true);
  expect(held(`thread-report-${theirs.id}`)).toBe(true);
  await press("thread-report-retry");
  const tries = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(tries).toHaveLength(2);
  expect(tries[1]?.key).toBe(tries[0]?.key);
  expect(world.reports).toHaveLength(1);
  expect(screen.getByTestId(`thread-report-thanks-${theirs.id}`)).toBeTruthy();
  expect(screen.queryByTestId("thread-report-stopped")).toBeNull();
});

test("M06: too many tries while a report is in doubt says the wait and keeps « Réessayer », the same key (T54)", async () => {
  const { offer, thr, theirs, route } = awaTalking();
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  reply(route, new TypeError("Network request failed"));
  await press("thread-report-send");
  reply(route, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-report-retry");
  expect(screen.getByTestId("thread-report-refusal").props.children).toBe(tooManyPro(42));
  // It may still have arrived: said so, and « Réessayer » stays the way on.
  expect(screen.getByTestId("thread-report-stopped")).toBeTruthy();
  expect(held("thread-report-send")).toBe(true);
  expect(held("thread-report-cancel")).toBe(true);
  expect(held("thread-report-retry")).toBe(false);
  await press("thread-report-retry");
  const tries = sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`);
  expect(tries).toHaveLength(3);
  expect(new Set(tries.map((one) => one.key)).size).toBe(1);
  expect(world.reports).toHaveLength(1);
  expect(screen.getByTestId(`thread-report-thanks-${theirs.id}`)).toBeTruthy();
});

test("M06: a first report refused for too many tries holds nothing: its words, its send and « Annuler » stay free", async () => {
  const { offer, theirs, route } = awaTalking();
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  reply(route, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("thread-report-send");
  expect(screen.getByTestId("thread-report-refusal").props.children).toBe(tooManyPro(42));
  expect(screen.queryByTestId("thread-report-stopped")).toBeNull();
  expect(held("thread-report-send")).toBe(false);
  expect(held("thread-report-cancel")).toBe(false);
});

test("M06: the reply waits while a message is reported, and Android's Back keeps what was filled for that message (F20)", async () => {
  const { lead, offer, thr, theirs } = awaTalking();
  thr.messages.push({ ...theirs, id: `${theirs.id}9`, body: "Avez-vous un autre modèle ?" });
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  const REPLY = "Oui, la garantie est de 12 mois.";
  await fireEvent.changeText(screen.getByTestId("thread-field"), REPLY);
  await press(`thread-report-${theirs.id}`);
  expect(screen.queryByTestId("thread-field")).toBeNull();
  expect(screen.queryByTestId("thread-send")).toBeNull();
  await press("thread-report-reason-other");
  await note(NOTE);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen.queryByTestId("thread-report-panel")).toBeNull();
  expect(screen).toHavePathname("/pro/accueil/conversation");
  expect(screen.getByTestId("thread-field").props.value).toBe(REPLY);

  // The same message's panel again has them; « Annuler » lets them go.
  await press(`thread-report-${theirs.id}`);
  expect(screen.getByTestId("thread-report-note").props.value).toBe(NOTE);
  expect(screen.getByTestId("thread-report-reason-other").props.accessibilityState).toMatchObject({ checked: true });
  await press("thread-report-cancel");
  await press(`thread-report-${theirs.id}`);
  expect(screen.getByTestId("thread-report-note").props.value).toBe("");
  expect(screen.getByTestId("thread-report-reason-other").props.accessibilityState).toMatchObject({ checked: false });

  // Another message's panel never starts with this one's words.
  await note(NOTE);
  expect(await pressBack()).toBe(true);
  await settle();
  await press(`thread-report-${theirs.id}9`);
  expect(screen.getByTestId("thread-report-note").props.value).toBe("");
  expect(sent("POST", `/v1/threads/${thr.id}/messages/${theirs.id}/reports`)).toHaveLength(0);
  expect(persisted()).not.toContain(NOTE);
  expect(persisted()).not.toContain(lead.description);
});

test("M06: FORBIDDEN says the report wasn't sent and reads the access again", async () => {
  const { offer, theirs, route } = awaTalking();
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  await press(`thread-report-${theirs.id}`);
  await press("thread-report-reason-spam");
  const accessReads = sent("GET", "/v1/me/pro").length;
  reply(route, refusal(403, "FORBIDDEN"));
  await press("thread-report-send");
  expect(screen.getByTestId("thread-report-refusal").props.children).toBe(tp("thread.report.refused"));
  expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(accessReads);
  expect(world.reports).toHaveLength(0);
});

test("M06: a role without answer_requests never reaches the conversation, nor its reports (T20)", async () => {
  const { offer, thr } = awaTalking();
  const access = world.pro.branches[0];
  if (!access) throw new Error("no branch");
  world.pro.branches[0] = { ...access, roles: ["cashier"], capabilities: ["confirm_pickups"] };
  await open(`/pro/accueil/conversation?id=${offer.id}`);
  expect(screen.queryByTestId("thread")).toBeNull();
  expect(screen.queryByTestId("thread-report-panel")).toBeNull();
  expect(world.calls.filter((call) => call.path.includes(thr.id))).toEqual([]);
});
