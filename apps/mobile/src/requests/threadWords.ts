// B09 / Conversation's words (F35, F36; docs/plans/stage-2-app-offers.md, part 6c): the branch and
// the offer above the messages, each message by its side (« Toi », or the branch: never a person,
// FQ48), its time in branch time (« 2 décembre à 12:40 », T4), and F36's wait for a reply. The Lab
// uses them too. Part 6d, part 2: B08's list of the request's conversations, and a conversation
// opened from it, by its thread, with no offer.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { TheirOffer } from "../api/matches.ts";
import type { OwnThread, ReportReason, ThreadLine, ThreadSummary } from "../api/threads.ts";
import { tb } from "../copy/index.ts";
import type { MessageView, Said, ThreadCardView } from "../screens/Thread.tsx";
import type { ReportWords } from "./reportFlow.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { countText } from "./terms.ts";

/** The request as B09's conversation names it. */
export type ThreadRequest = { reference: string; title: string; quantity: number };

const dated = (words: (date: string) => string, at: string, now: string): Said => ({
  text: words(formatDateTime(at, { now })),
  spoken: words(formatFullDateTime(at)),
});

/** F35's line under the branch's name: « Gounghin · Offre TCL 43″ Smart TV Wi-Fi ». */
export const buyerLine = (offer: Pick<TheirOffer, "branch" | "variant">) =>
  tb("thread.line", { zone: offer.branch.zone, product: offer.variant.title });

/** The request alone above a conversation opened by its thread (part 6d, part 2): no offer's row. */
export const requestCard = (request: ThreadRequest): ThreadCardView => ({
  reference: {
    text: tb("thread.reference", { reference: shownReference(request.reference) }),
    spoken: tb("thread.reference", { reference: spokenReference(request.reference) }),
  },
  request: tb("thread.request", { title: request.title, count: countText(request.quantity) }),
  rows: [],
});

/** F35's card: the request, the offer's total, the way back to the offer. */
export function buyerCard(
  offer: Pick<TheirOffer, "variant" | "total">,
  request: ThreadRequest,
  onOffer: () => void,
): ThreadCardView {
  const brand = offer.variant.brand;
  return {
    ...requestCard(request),
    rows: [{ label: tb("thread.offer"), value: formatAmount(offer.total), testID: "thread-total" }],
    link: {
      label: brand ? tb("thread.seeOffer", { brand }) : tb("thread.seeOfferPlain"),
      onPress: onOffer,
    },
  };
}

/** Each message as the buyer reads it: theirs « Toi », the branch's by its name and zone. */
export function buyerMessages(lines: readonly ThreadLine[], between: Pick<OwnThread, "branch">, now: string) {
  const branch = tb("thread.branch", { branch: between.branch.name, zone: between.branch.zone });
  return lines.map((line): MessageView => {
    const author = line.author === "buyer" ? tb("thread.you") : branch;
    const body = line.hidden ? tb("thread.hidden") : line.body;
    const when = dated((date) => date, line.sentAt, now);
    return {
      id: line.id,
      mine: line.author === "buyer",
      author,
      body,
      hidden: line.hidden,
      when,
      spoken: tb("thread.spoken", { author, date: when.spoken, body }),
    };
  });
}

/** F36: the buyer's last message, still unanswered, with its time. */
export function waitingOf(lines: readonly ThreadLine[], now: string) {
  const last = lines.at(-1);
  if (!last || last.author !== "buyer") return null;
  return {
    title: tb("thread.waitingTitle"),
    body: tb("thread.waitingBody"),
    when: dated((date) => tb("thread.sentOn", { date }), last.sentAt, now),
  };
}

/** Part 6d: reporting the branch's message, in tu; the reasons in Studio's own words (FQ34). */
export const buyerReportWords = (): ReportWords => ({
  label: tb("thread.report.action"),
  spoken: (view) => tb("thread.report.actionSpoken", { author: view.author, date: view.when.spoken }),
  done: tb("thread.report.done"),
  thanks: { title: tb("thread.report.done"), body: tb("thread.report.thanks") },
  title: tb("thread.report.title"),
  question: tb("thread.report.question"),
  reason: (reason: ReportReason) => tb(`thread.report.reasons.${reason}`),
  noteLabel: tb("thread.report.note"),
  noteHint: tb("thread.report.noteHint"),
  privacy: tb("thread.report.private"),
  send: tb("thread.report.send"),
  sending: tb("thread.report.sending"),
  cancel: tb("thread.report.cancel"),
});

/** F35's « Comparer les 2 offres », by the offers the buyer can see now (`offers_received`). */
export const compareLabel = (count: number) =>
  count > 1 ? tb("thread.compareCount", { count: countText(count) }) : tb("thread.compare");

/** Part 6d, part 2: one of the request's conversations as B08 lists it: « Maison Awa · Gounghin », then
 * « Dernier message le 2 décembre à 12:45 » (none yet: « Aucun message pour le moment »); once
 * read-only, « Conversation fermée » on its tag between the two (handoff 4's part 4 F08). A screen
 * reader hears whom it's with, the tag, and the date in full (T4). */
export function conversationRow(summary: ThreadSummary, now: string) {
  const { name, zone } = summary.branch;
  const last = summary.lastMessageAt
    ? dated((date) => tb("thread.lastMessage", { date }), summary.lastMessageAt, now)
    : { text: tb("thread.noMessage"), spoken: tb("thread.noMessage") };
  return {
    title: tb("thread.branch", { branch: name, zone }),
    spoken: tb("thread.rowSpoken", { branch: name, zone }),
    tag: summary.state === "read_only" ? tb("thread.readOnlyTitle") : undefined,
    line: last,
  };
}

/** B08's conversations in part 4's order (F08): the newest last message first, then those with no
 * message yet, each group as the list gave it. */
export function byLastMessage<T extends Pick<ThreadSummary, "lastMessageAt">>(threads: readonly T[]): T[] {
  const newer = (a: T, b: T): number => {
    if (a.lastMessageAt === null || b.lastMessageAt === null)
      return a.lastMessageAt === b.lastMessageAt ? 0 : a.lastMessageAt === null ? 1 : -1;
    return Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);
  };
  return threads
    .map((one, index) => ({ one, index }))
    .sort((a, b) => newer(a.one, b.one) || a.index - b.index)
    .map(({ one }) => one);
}
