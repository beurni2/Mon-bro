// The conversations' reading and words, apart from the screens (docs/plans/stage-2-app-offers.md,
// part 6c): what a thread and a message keep of an answer (T9; FQ48), a hidden message's words
// dropped by the app itself (spec §19), the pages folded oldest first, each message once, a message
// just sent shown once, the request's quantity on the shop's card (T26), the conversation
// following its newest message (src/ui/Screen.tsx `endKey`), part 6d's words for reporting a
// message, in tu and in vous, and part 2's: what a request's thread keeps for B08's list, and its row.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ScrollView, Text } from "react-native";

import {
  foldPages,
  ownThread,
  threadLine,
  threadSummary,
  type ThreadLine,
  type ThreadPage,
} from "../src/api/threads.ts";
import type { ThreadBody, ThreadMessageBody } from "../src/api/shapes.ts";
import { tb, tp } from "../src/copy/index.ts";
import { REPORT_REASONS } from "../src/api/threads.ts";
import { leadThreadCard, proCard, proMessages, proReportWords } from "../src/pro/threadWords.ts";
import { reportReady } from "../src/requests/reportFlow.ts";
import { openedPages, withSent } from "../src/requests/ThreadFlow.tsx";
import {
  buyerMessages,
  buyerReportWords,
  byLastMessage,
  conversationRow,
  requestCard,
  waitingOf,
} from "../src/requests/threadWords.ts";
import { spokenReference } from "../src/ui/reference.ts";
import { Screen } from "../src/ui/Screen.tsx";
import { THREAD_SENTINELS } from "./fake-api.ts";

const planted = {
  buyer: { display_name: THREAD_SENTINELS.name, phone: THREAD_SENTINELS.phone },
  sent_by: { display_name: THREAD_SENTINELS.staff },
  phone: THREAD_SENTINELS.phone,
};

const threadBody = {
  id: "thr_1",
  intent_id: "int_1",
  branch: { id: "brn_1", merchant_id: "mer_1", name: "Maison Awa", zone: { id: "zon_1", name: "Gounghin" } },
  state: "open",
  created_at: "2026-12-02T09:12:00Z",
  last_message_at: "2026-12-02T09:25:00Z",
  ...planted,
} as unknown as ThreadBody;

const message = (id: string, more: Partial<ThreadMessageBody> = {}) =>
  ({
    id,
    author: "buyer",
    body: `Mots ${id}`,
    hidden: false,
    sent_at: "2026-12-02T09:25:00Z",
    ...planted,
    ...more,
  }) as unknown as ThreadMessageBody;

const line = (id: string): ThreadLine => threadLine(message(id));
const page = (ids: string[], nextCursor: string | null): ThreadPage => ({
  thread: ownThread(threadBody),
  items: ids.map(line),
  nextCursor,
  serverTime: "2026-12-02T09:30:00Z",
});

test("a thread keeps its id, request, branch and state, and nothing of a person (T9, FQ48)", () => {
  const kept = ownThread(threadBody);
  expect(Object.keys(kept).sort()).toEqual(["branch", "id", "intentId", "state"]);
  expect(kept.branch).toEqual({ id: "brn_1", name: "Maison Awa", zone: "Gounghin" });
  for (const one of Object.values(THREAD_SENTINELS)) expect(JSON.stringify(kept)).not.toContain(one);
});

test("a message keeps its side, words and time, and nothing of a person; a hidden one keeps no words, whatever the answer says (T9, spec §19)", () => {
  const kept = threadLine(message("msg_1"));
  expect(Object.keys(kept).sort()).toEqual(["author", "body", "hidden", "id", "sentAt"]);
  for (const one of Object.values(THREAD_SENTINELS)) expect(JSON.stringify(kept)).not.toContain(one);
  const hidden = threadLine(message("msg_2", { hidden: true, body: "Appelle-moi au 70 11 22 33" }));
  expect(hidden.body).toBe("");
  expect(JSON.stringify(hidden)).not.toContain("70 11 22 33");
});

test("B08's list keeps of a thread what ownThread keeps and when its last message came; nothing of a person (T9, FQ48)", () => {
  const kept = threadSummary(threadBody);
  expect(Object.keys(kept).sort()).toEqual(["branch", "id", "intentId", "lastMessageAt", "state"]);
  expect(kept.lastMessageAt).toBe("2026-12-02T09:25:00Z");
  for (const one of Object.values(THREAD_SENTINELS)) expect(JSON.stringify(kept)).not.toContain(one);
  // None yet: null, never the opening's time.
  const none = threadSummary({ ...threadBody, last_message_at: undefined } as unknown as ThreadBody);
  expect(none.lastMessageAt).toBeNull();
});

test("B08's row: the branch and zone, the last message's time in branch time (in full when spoken, T4), « Conversation fermée » once read-only", () => {
  const now = "2026-12-02T12:50:00Z";
  const open = conversationRow(threadSummary(threadBody), now);
  expect(open.title).toBe("Maison Awa · Gounghin");
  expect(open.spoken).toBe("Conversation avec Maison Awa, Gounghin");
  expect(open.line.text).toBe(`Dernier message le ${formatDateTime("2026-12-02T09:25:00Z", { now })}`);
  expect(open.line.spoken).toBe(`Dernier message le ${formatFullDateTime("2026-12-02T09:25:00Z")}`);
  const none = conversationRow(
    threadSummary({ ...threadBody, last_message_at: undefined } as unknown as ThreadBody),
    now,
  );
  expect(none.line).toEqual({ text: "Aucun message pour le moment", spoken: "Aucun message pour le moment" });
  // Read-only: its tag (handoff 4's part 4 F08), the line as an open one's.
  expect(open.tag).toBeUndefined();
  const closed = conversationRow(threadSummary({ ...threadBody, state: "read_only" }), now);
  expect(closed.tag).toBe("Conversation fermée");
  expect(closed.line).toEqual(open.line);
});

test("B08's rows: the newest last message first, those with none after, in the order read", () => {
  const at = (id: string, lastMessageAt: string | null) => ({ id, lastMessageAt });
  const rows = [
    at("none-1", null),
    at("old", "2026-12-02T08:00:00Z"),
    at("new", "2026-12-02T12:45:00Z"),
    at("none-2", null),
    at("mid", "2026-12-02T11:05:00Z"),
  ];
  expect(byLastMessage(rows).map((one) => one.id)).toEqual(["new", "mid", "old", "none-1", "none-2"]);
  // The list read stays as read.
  expect(rows.map((one) => one.id)).toEqual(["none-1", "old", "new", "none-2", "mid"]);
});

test("a conversation opened by its thread shows the request alone, no offer's row and no link", () => {
  const card = requestCard({ reference: "RCH7-K4TX", title: "Téléviseur 43 pouces", quantity: 1 });
  expect(card.rows).toEqual([]);
  expect(card.link).toBeUndefined();
  expect(card.request).toBe(tb("thread.request", { title: "Téléviseur 43 pouces", count: "1" }));
});

test("pages read further back fold the oldest first, each message once", () => {
  // The newest page first, as read; a message sent between two reads comes on both.
  const folded = foldPages([page(["m3", "m4", "m5"], "c1"), page(["m1", "m2", "m3"], null)]);
  expect(folded?.items.map((one) => one.id)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  expect(folded?.nextCursor).toBeNull();
  expect(foldPages([page(["m3"], "c1")])?.nextCursor).toBe("c1");
  expect(foldPages([])).toBeNull();
});

test("a message just sent shows once, at the end, until the thread is read again", () => {
  const pages = openedPages(ownThread(threadBody), "2026-12-02T09:30:00Z");
  const once = withSent(pages, line("m1"));
  expect(once?.pages[0]?.data.items.map((one) => one.id)).toEqual(["m1"]);
  expect(withSent(once, line("m1"))).toBe(once);
  expect(withSent(undefined, line("m1"))).toBeUndefined();
});

test("F36's wait follows only the buyer's own last message", () => {
  const now = "2026-12-02T09:30:00Z";
  expect(waitingOf([line("m1")], now)).not.toBeNull();
  expect(waitingOf([line("m1"), threadLine(message("m2", { author: "branch" }))], now)).toBeNull();
  expect(waitingOf([], now)).toBeNull();
});

test("reporting a message: the buyer's words in tu, the shop's in vous, the five reasons in Studio's words (FQ34)", () => {
  const buyer = buyerReportWords();
  const pro = proReportWords({ reference: "RCH7-K4TX" });
  expect(buyer.question).toBe(tb("thread.report.question"));
  expect(buyer.question).toContain("signales-tu");
  expect(buyer.privacy).toContain("La boutique ne saura pas");
  expect(pro.question).toContain("signalez-vous");
  expect(pro.privacy).toContain("L’acheteur ne saura pas");
  const studio = ["Contenu interdit", "Coordonnées personnelles", "Propos abusifs", "Publicité ou spam", "Autre motif"];
  expect(REPORT_REASONS.map(buyer.reason)).toEqual(studio);
  expect(REPORT_REASONS.map(pro.reason)).toEqual(studio);
  // Each button says whose message, and when, in full (T4); the shop hears the reference spelled
  // out, as the message itself says it.
  const [branchSaid] = buyerMessages(
    [threadLine(message("m1", { author: "branch" }))],
    { branch: { id: "brn_1", name: "Maison Awa", zone: "Gounghin" } },
    "2026-12-02T09:30:00Z",
  );
  if (!branchSaid) throw new Error("one message");
  expect(buyer.spoken(branchSaid)).toBe(
    tb("thread.report.actionSpoken", { author: "Maison Awa · Gounghin", date: branchSaid.when.spoken }),
  );
  const [buyerSaid] = proMessages([line("m2")], { reference: "RCH7-K4TX" }, "Gounghin", "2026-12-02T09:30:00Z");
  if (!buyerSaid) throw new Error("one message");
  expect(pro.spoken(buyerSaid)).toBe(
    tp("thread.report.actionSpoken", {
      author: tp("thread.buyer", { reference: spokenReference("RCH7-K4TX") }),
      date: buyerSaid.when.spoken,
    }),
  );
});

test("a report goes with a reason, and a note too for « Autre motif »", () => {
  expect(reportReady(null, "")).toBe(false);
  expect(reportReady("spam", "")).toBe(true);
  expect(reportReady("other", "  ")).toBe(false);
  expect(reportReady("other", "Il insiste pour être payé ailleurs.")).toBe(true);
});

test("the shop's card says the request's quantity now, not the offer's (T26)", () => {
  const card = proCard(
    { variant: { title: "TCL 43″" } as never, total: 135_000, warrantyMonths: 12 },
    { reference: "RCH7-K4TX", product: { kind: "family", title: "Téléviseur 43 pouces" } as never, quantity: 2 },
  );
  expect(card.request).toBe(tp("thread.request", { title: "Téléviseur 43 pouces", count: "2" }));
});

test("part 6d, part 3: a conversation by the lead shows the request as the offer's card does, without its rows", () => {
  const lead = {
    reference: "RCH7-K4TX",
    product: { kind: "family", title: "Téléviseur 43 pouces" } as never,
    quantity: 2,
  };
  const card = leadThreadCard(lead);
  const withOffer = proCard({ variant: { title: "TCL 43″" } as never, total: 135_000, warrantyMonths: 12 }, lead);
  expect(card).toEqual({ reference: withOffer.reference, request: withOffer.request, rows: [] });
  expect(card.reference.spoken).toBe(tp("thread.reference", { reference: spokenReference("RCH7-K4TX") }));
  expect(withOffer.rows).toHaveLength(2);
});

test("with the reply in the dock, what was at the foot of the messages stays there as their room changes", async () => {
  const scrollTo = (ScrollView.prototype as unknown as { scrollTo: jest.Mock }).scrollTo;
  scrollTo.mockClear();
  const view = (keepsFoot: boolean) => (
    <Screen keepsFoot={keepsFoot}>
      <Text>{tb("thread.title")}</Text>
    </Screen>
  );
  const words = () => screen.getByText(tb("thread.title"));
  const room = (height: number) => fireEvent(words(), "layout", { nativeEvent: { layout: { height } } });
  const shown = await render(view(true));
  await room(600);
  expect(scrollTo).not.toHaveBeenCalled();
  await fireEvent(words(), "scroll", { nativeEvent: { contentOffset: { x: 0, y: 200 } } });
  // The keyboard takes 300 points, then the field two lines more, then both are given back.
  await room(300);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 500, animated: false });
  await room(252);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 548, animated: false });
  await room(600);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 200, animated: false });
  expect(scrollTo).toHaveBeenCalledTimes(3);
  // The field in the body: the phone itself keeps it in view.
  await shown.rerender(view(false));
  await room(300);
  expect(scrollTo).toHaveBeenCalledTimes(3);
  // Back in the dock (a report closed): kept from where the reader is now, not from where they were.
  await fireEvent(words(), "scroll", { nativeEvent: { contentOffset: { x: 0, y: 40 } } });
  await shown.rerender(view(true));
  await room(200);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 140, animated: false });
});

test("a conversation scrolls to its end for each newest message, and stays where it is otherwise", async () => {
  const scrollToEnd = (ScrollView.prototype as unknown as { scrollToEnd: jest.Mock }).scrollToEnd;
  scrollToEnd.mockClear();
  const view = (newest: string | null) => (
    <Screen endKey={newest}>
      <Text>{tb("thread.title")}</Text>
    </Screen>
  );
  const shown = await render(view(null));
  await fireEvent(screen.getByText(tb("thread.title")), "contentSizeChange", 390, 1000);
  expect(scrollToEnd).not.toHaveBeenCalled();
  await shown.rerender(view("m1"));
  await fireEvent(screen.getByText(tb("thread.title")), "contentSizeChange", 390, 2000);
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  // Older messages added above, or the field growing: the reader stays where they are.
  await fireEvent(screen.getByText(tb("thread.title")), "contentSizeChange", 390, 2600);
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  await shown.rerender(view("m2"));
  await fireEvent(screen.getByText(tb("thread.title")), "contentSizeChange", 390, 2700);
  expect(scrollToEnd).toHaveBeenCalledTimes(2);
});
