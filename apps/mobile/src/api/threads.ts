// The private threads (B09 / Conversation, M06 / Conversation; spec §5; T10, T14, T54, FQ48, FQ84;
// docs/plans/stage-2-app-offers.md, part 6c), on the api lane's threads (PR #158):
// - one thread per request and branch, opened by the buyer from an offer (`openOfferThread`) or by the
//   branch from its lead (`openLeadThread`, the branch named, T20); opening it again answers the same
//   thread, so a retry never makes a second one (spec §5);
// - its messages (`listThreadMessages`), the newest first, page by page further back;
// - a message (`sendThreadMessage`) under its delivery id, the command's idempotency key: a retry
//   after a lost answer returns the same message, once (T10, T54). Staff name the thread's branch;
// - a message of the other side reported to Studio with a reason (`reportThreadMessage`, part 6d,
//   spec §19) under its key, once; its author isn't told who reported it;
// - a request's threads, for its buyer (`listIntentThreads`, part 6d, part 2): B08 lists them, so a
//   conversation a branch opened from its lead, with no offer, reaches the buyer too.
// A thread, its messages and its branch stay in memory, never on the phone (src/api/keys.ts; T14): a
// message is the person's own words. Each is whitelisted to what the screens show (`ownThread`,
// `threadLine`): a message names its side, never a person (FQ48); a hidden one shows no words.
// An answer about another thread, request or branch is no answer.
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isReportReceipt,
  isThread,
  isThreadList,
  isThreadMessage,
  isThreadMessagePage,
  type ReportReceiptBody,
  type ThreadBody,
  type ThreadListBody,
  type ThreadMessageBody,
  type ThreadMessagePageBody,
} from "./shapes.ts";

/** A thread as the screens show it. */
export type OwnThread = {
  id: string;
  intentId: string;
  branch: { id: string; name: string; zone: string };
  /** open; read_only once the request ended for the branch: still read, no longer written. */
  state: "open" | "read_only";
};

/** One message as the screens show it: its side, its words, when the server received it. */
export type ThreadLine = {
  id: string;
  author: "buyer" | "branch";
  /** Empty once Studio hid it (spec §19): its words are never shown, nor kept. */
  body: string;
  hidden: boolean;
  sentAt: string;
};

/** The thread now, its messages read so far (the oldest first), and the server's time of the newest
 * read. */
export type ThreadPage = { thread: OwnThread; items: ThreadLine[]; nextCursor: string | null; serverTime: string };

export const ownThread = (thread: ThreadBody): OwnThread => ({
  id: thread.id,
  intentId: thread.intent_id,
  branch: { id: thread.branch.id, name: thread.branch.name, zone: thread.branch.zone.name },
  state: thread.state,
});

/** A thread as B08 lists it: the thread, and when its last message came (none yet: null). */
export type ThreadSummary = OwnThread & { lastMessageAt: string | null };

export const threadSummary = (thread: ThreadBody): ThreadSummary => ({
  ...ownThread(thread),
  lastMessageAt: thread.last_message_at ?? null,
});

export const threadLine = (message: ThreadMessageBody): ThreadLine => ({
  id: message.id,
  author: message.author,
  body: message.hidden ? "" : message.body,
  hidden: message.hidden,
  sentAt: message.sent_at,
});

/** How many messages a page reads. */
export const THREAD_PAGE = 30;

/** The request and the branch a thread must be between, or its answer is no answer. */
export type ThreadBetween = { intentId: string; branchId: string };

const between = (thread: ThreadBody, expected: ThreadBetween) =>
  thread.intent_id === expected.intentId && thread.branch.id === expected.branchId;

/** `GET /v1/threads/{id}/messages`: one page, the newest first from `cursor`; an answer about another
 * thread, request or branch is no answer. NOT_FOUND (a thread this person may no longer read, T7)
 * comes as `missing`. */
export async function threadPage(
  send: Send,
  threadId: string,
  expected: ThreadBetween,
  cursor?: string,
): Promise<Fetched<ThreadPage>> {
  const answer: Fetched<ThreadMessagePageBody> = await fetched(
    send,
    {
      method: "GET",
      path: "/v1/threads/{thread_id}/messages",
      params: { thread_id: threadId },
      query: { limit: THREAD_PAGE, ...(cursor ? { cursor } : {}) },
    },
    isThreadMessagePage,
  );
  if (answer.data.thread.id !== threadId || !between(answer.data.thread, expected))
    throw new FailureError({ kind: "unavailable" });
  return {
    data: {
      thread: ownThread(answer.data.thread),
      items: answer.data.items.map(threadLine).reverse(),
      nextCursor: answer.data.next_cursor ?? null,
      serverTime: answer.data.server_time,
    },
    at: answer.at,
  };
}

/** Pages read so far, the newest page first, folded into one page: the oldest message first, each
 * once (a message sent between two reads can come twice), the thread as the newest page says it. */
export function foldPages(pages: readonly ThreadPage[]): ThreadPage | null {
  const newest = pages[0];
  if (!newest) return null;
  const seen = new Set<string>();
  const items: ThreadLine[] = [];
  for (const page of [...pages].reverse())
    for (const line of page.items) {
      if (seen.has(line.id)) continue;
      seen.add(line.id);
      items.push(line);
    }
  return { ...newest, items, nextCursor: pages[pages.length - 1]?.nextCursor ?? null };
}

/** `GET /v1/intents/{id}/threads`: the request's threads, for its buyer, the newest message first (a
 * thread with none by when it opened). A thread of another request makes the whole answer no answer;
 * NOT_FOUND (not the caller's request, T7) comes as `missing`. */
export async function intentThreads(send: Send, intentId: string): Promise<Fetched<ThreadSummary[]>> {
  const answer: Fetched<ThreadListBody> = await fetched(
    send,
    { method: "GET", path: "/v1/intents/{intent_id}/threads", params: { intent_id: intentId } },
    isThreadList,
  );
  if (answer.data.items.some((thread) => thread.intent_id !== intentId))
    throw new FailureError({ kind: "unavailable" });
  return { data: answer.data.items.map(threadSummary), at: answer.at };
}

/** `POST /v1/offers/{id}/threads`: the buyer opens the request's thread with the offer's branch, or
 * gets the one there is. An offer above the budget, or not theirs, answers NOT_FOUND (T7, T8). */
export async function openOfferThread(send: Send, key: string, offerId: string, expected: ThreadBetween) {
  const answer: Fetched<ThreadBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/offers/{offer_id}/threads",
      params: { offer_id: offerId },
      headers: commandHeaders(key),
    },
    isThread,
  );
  // A thread for another request, or with another branch than the offer's, is no answer.
  if (!between(answer.data, expected)) throw new FailureError({ kind: "unavailable" });
  return { data: ownThread(answer.data), at: answer.at };
}

/** `POST /v1/intents/{id}/threads`: the branch opens its thread with the lead's buyer, naming itself
 * (T20), or gets the one there is. */
export async function openLeadThread(send: Send, key: string, intentId: string, branchId: string) {
  const answer: Fetched<ThreadBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/intents/{intent_id}/threads",
      params: { intent_id: intentId },
      headers: commandHeaders(key),
      body: { branch_id: branchId },
    },
    isThread,
  );
  if (!between(answer.data, { intentId, branchId })) throw new FailureError({ kind: "unavailable" });
  return { data: ownThread(answer.data), at: answer.at };
}

/** `POST /v1/threads/{id}/messages`: one message under its delivery id (`key`, T10, T54); staff name
 * the thread's branch (T20), the buyer doesn't. */
export async function sendThreadMessage(send: Send, key: string, threadId: string, body: string, branchId?: string) {
  const answer: Fetched<ThreadMessageBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/threads/{thread_id}/messages",
      params: { thread_id: threadId },
      headers: commandHeaders(key),
      body: { body, ...(branchId ? { branch_id: branchId } : {}) },
    },
    isThreadMessage,
  );
  // A message answered as the other side's is no answer: staff write as the branch, the buyer as
  // the buyer.
  if (answer.data.author !== (branchId ? "branch" : "buyer")) throw new FailureError({ kind: "unavailable" });
  return { data: threadLine(answer.data), at: answer.at };
}

/** Why a message is reported (spec §19), the contract's `ReportReason`. */
export const REPORT_REASONS = ["prohibited", "contact_details", "abusive", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** A report as the app sends it: a reason, and the reporter's words if any. */
export type Report = { reason: ReportReason; note: string };

/** `POST /v1/threads/{id}/messages/{message_id}/reports`: a message of the other side reported to
 * Studio under `key` (T54: a retry after a lost answer reports once); staff name the thread's branch
 * (T20), the buyer doesn't. Answers when it was received, nothing else kept. */
export async function reportThreadMessage(
  send: Send,
  key: string,
  threadId: string,
  messageId: string,
  report: Report,
  branchId?: string,
) {
  const note = report.note.trim();
  const answer: Fetched<ReportReceiptBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/threads/{thread_id}/messages/{message_id}/reports",
      params: { thread_id: threadId, message_id: messageId },
      headers: commandHeaders(key),
      body: { reason: report.reason, ...(note ? { note } : {}), ...(branchId ? { branch_id: branchId } : {}) },
    },
    isReportReceipt,
  );
  return { data: { receivedAt: answer.data.received_at }, at: answer.at };
}
