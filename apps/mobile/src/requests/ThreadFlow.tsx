// B09 / Conversation's flow (docs/plans/stage-2-app-offers.md, part 6c; src/screens/Thread.tsx draws
// it): the buyer asks an offer's branch privately. The offer and the request are read as B09 reads
// them (memory only); the thread's messages are read when the screen opens and every half minute
// while it shows and the phone is online, kept in memory only (T14). The first message opens the thread
// (`openOfferThread`; the same thread on every retry, spec §5), then each message goes under its own
// delivery id, the same for every retry of the same words (T10, T54). An offer above the budget, or
// not the buyer's, reads as not there, like a thread no longer theirs (T7, T8). Part 6d: the buyer
// reports one of the branch's messages (src/requests/reportFlow.ts), a closed thread's too. Part 6d,
// part 2: opened from B08's conversations by the thread alone (`?fil=`), with or without an offer: its
// branch is the one the request's list names (the thread must be between the two, T7), the request
// above the messages without an offer's row, back to the request; nothing to open, the field writes
// into it. A thread the list doesn't name reads as not there.
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { intentQuery } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { theirOfferQuery, type OneOffer } from "../api/matches.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import {
  foldPages,
  intentThreads,
  openOfferThread,
  reportThreadMessage,
  sendThreadMessage,
  threadPage,
  type OwnThread,
  type ThreadBetween,
  type ThreadLine,
  type ThreadPage,
} from "../api/threads.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { tooManyTitle } from "../screens/failures.ts";
import { ThreadScreen, type ThreadStopped } from "../screens/Thread.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { seemsToHoldContact } from "./contact.ts";
import { isHistory, stateAt } from "./matchWords.ts";
import { reportView, useReport } from "./reportFlow.ts";
import {
  buyerCard,
  buyerLine,
  buyerMessages,
  buyerReportWords,
  compareLabel,
  requestCard,
  waitingOf,
} from "./threadWords.ts";

/** How often an open conversation is read again while it shows, for the branch's reply. */
export const THREAD_REFRESH_MS = 30_000;

export type Pages = InfiniteData<Fetched<ThreadPage>, string | undefined>;

/** A thread just opened, with no message yet: the screen keeps its field while its first read runs. */
export const openedPages = (thread: OwnThread, serverTime: string): Pages => ({
  pages: [{ data: { thread, items: [], nextCursor: null, serverTime }, at: null }],
  pageParams: [undefined],
});

/** A message just sent, folded into the newest page until the thread is read again. */
export function withSent(pages: Pages | undefined, line: ThreadLine): Pages | undefined {
  const [newest, ...rest] = pages?.pages ?? [];
  if (!pages || !newest || newest.data.items.some((one) => one.id === line.id)) return pages;
  return { ...pages, pages: [{ ...newest, data: { ...newest.data, items: [...newest.data.items, line] } }, ...rest] };
}

/** A conversation's messages, page by page further back, under `queryKey` (the buyer's, or the
 * branch's under its branch); read while `threadId` and the request and branch it must be between
 * are known. */
export function useThread(queryKey: QueryKey, threadId: string | null, expected: ThreadBetween | null) {
  const send = useApi();
  const online = useOnline();
  const focused = useIsFocused();
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => threadPage(send, threadId ?? "", expected ?? { intentId: "", branchId: "" }, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
    enabled: threadId !== null && expected !== null,
    refetchOnMount: "always",
    refetchInterval: focused && online ? THREAD_REFRESH_MS : false,
  });
}

/** What a send's failure says on B09, and whether « Réessayer » is offered: a send nobody knows the
 * end of may have arrived, and its retry goes under the same delivery id (T10); a thread that
 * couldn't be opened sent nothing yet, and its retry opens it under the same key; too many messages
 * says the server's wait. The words stay in the field. */
type Notice = { title: string; body: string; retry: boolean; turn: number };
function sendNotice(error: unknown, step: "open" | "send"): Omit<Notice, "turn"> {
  const failure = failureOf(error);
  switch (failure.kind) {
    case "offline":
    case "unavailable":
      return step === "open"
        ? { title: tb("thread.refusedTitle"), body: tb("thread.openLostBody"), retry: true }
        : { title: tb("thread.lostTitle"), body: tb("thread.lostBody"), retry: true };
    case "rateLimited":
      return { title: tooManyTitle(failure.waitSeconds), body: tb("thread.rateLimitedBody"), retry: false };
    default:
      return { title: tb("thread.refusedTitle"), body: tb("thread.refusedBody"), retry: false };
  }
}

/** What a report's failure says: a report nobody knows the end of may have arrived, and « Réessayer »
 * sends it again under the same key (T54); any other failure says it wasn't sent. */
function reportNotice(error: unknown): Omit<Notice, "turn"> {
  const failure = failureOf(error);
  switch (failure.kind) {
    case "offline":
    case "unavailable":
      return { title: tb("thread.report.lostTitle"), body: tb("thread.report.lostBody"), retry: true };
    case "rateLimited":
      return { title: tooManyTitle(failure.waitSeconds), body: tb("thread.report.rateLimitedBody"), retry: false };
    default:
      return { title: tb("thread.report.refusedTitle"), body: tb("thread.report.refusedBody"), retry: false };
  }
}

const isMissing = (error: unknown) => error !== null && failureOf(error).kind === "missing";
const isOffline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** B09 / Conversation (F35) and Conversation sans réponse (F36). */
export function BuyerThreadScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id, offre, fil } = useLocalSearchParams<{ id?: string; offre?: string; fil?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const offerId = typeof offre === "string" ? offre : "";
  // Opened by its thread (part 6d, part 2): from B08's conversations, never with an offer.
  const byThread = offerId === "" && typeof fil === "string" && fil !== "" ? fil : null;
  // Read again as the screen opens: a copy read before may not name a thread opened since.
  const list = useQuery({
    queryKey: keys.intentThreads(intentId),
    queryFn: () => intentThreads(send, intentId),
    enabled: byThread !== null && intentId !== "",
    refetchOnMount: "always",
  });
  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
  });
  const offer = useQuery({
    queryKey: keys.theirOffer(offerId),
    queryFn: theirOfferQuery(send, offerId),
    enabled: offerId !== "",
  });
  const found = intent.data?.data;
  const one = offer.data?.data;
  // An offer answering for another request than the one it was opened from is not there (T7).
  const mine = one && one.offer.intentId === intentId ? one.offer : null;
  // The thread as the request's list names it: its branch, its state when listed.
  const listed = byThread !== null ? list.data?.data.find((each) => each.id === byThread) : undefined;
  const [openedId, setOpenedId] = useState<string | null>(null);
  const threadId = byThread ?? mine?.threadId ?? openedId;
  // The request and branch the thread must be between; until they're known, it isn't read.
  const expected = mine
    ? { intentId: mine.intentId, branchId: mine.branch.id }
    : listed
      ? { intentId, branchId: listed.branch.id }
      : null;
  const thread = useThread(keys.thread(threadId ?? ""), threadId, expected);
  const page = thread.data ? foldPages(thread.data.pages.map((each) => each.data)) : null;
  const sending = useCommand();
  const opening = useCommand();
  const flying = useRef(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [closedNow, setClosedNow] = useState(false);
  const [goneNow, setGoneNow] = useState(false);
  const turns = useRef(0);
  useAnnounce(notice ? `notice:${String(notice.turn)}` : null, notice ? `${notice.title}. ${notice.body}` : "");
  // The branch's messages that aren't hidden offer a report (the buyer's own never do).
  const reportable = (page?.items ?? []).filter((one) => one.author === "branch" && !one.hidden).map((one) => one.id);
  const report = useReport(keys.thread(threadId ?? ""), threadId !== null, reportable, (messageId, words, key) =>
    reportThreadMessage(send, key, threadId ?? "", messageId, words),
  );
  const [reported, setReported] = useState<Omit<Notice, "turn"> | null>(null);
  const [reportTurns, setReportTurns] = useState(0);
  useAnnounce(reported ? `report:${String(reportTurns)}` : null, reported ? `${reported.title}. ${reported.body}` : "");

  const now = page?.serverTime ?? one?.serverTime ?? new Date(0).toISOString();
  const state = mine ? stateAt(mine, Date.parse(one?.serverTime ?? now)) : null;
  // No thread yet, and an offer out of the comparison: nothing can open one. Opened by its thread,
  // its state as last read, or as listed until then.
  const closed =
    closedNow ||
    (page ? page.thread.state === "read_only" : listed?.state === "read_only") ||
    (threadId === null && state !== null && isHistory(state));
  const gone =
    goneNow ||
    intentId === "" ||
    found === null ||
    (byThread === null
      ? offerId === "" || one === null || (one !== undefined && !mine)
      : // Not named by the list as read now (a copy from before may miss a thread opened since).
        (list.isFetchedAfterMount && list.isSuccess && !listed) || (isMissing(list.error) && !list.data)) ||
    (threadId !== null && isMissing(thread.error) && !page);
  // Whom the conversation is with: the offer's branch, or the one the list names.
  const who = mine ?? listed ?? null;

  const toOffer = () => {
    router.dismissTo({ pathname: "/recherches/[id]/offre", params: { id: intentId, offre: offerId } });
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else if (byThread !== null) router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
    else toOffer();
  };
  const retryReads = () => {
    void intent.refetch();
    if (offerId !== "") void offer.refetch();
    if (byThread !== null) void list.refetch();
    // A refetch reads even a query that waits: never before the thread's branch is known.
    if (threadId !== null && expected !== null) void thread.refetch();
  };

  async function sendMessage() {
    const body = text.trim();
    if (flying.current || !who || !online || body === "") return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    let step: "open" | "send" = "open";
    let into = threadId;
    try {
      if (into === null) {
        // Only an offer opens a thread; one opened by its thread has it already.
        if (!mine) return;
        const opened = await openOfferThread(send, opening.key(mine.id), mine.id, {
          intentId: mine.intentId,
          branchId: mine.branch.id,
        });
        opening.settle();
        const made = opened.data;
        into = made.id;
        // The thread shows at once, empty, its field kept while its first read runs; the offer names
        // it from now on.
        client.setQueryData<Pages>(keys.thread(made.id), (pages) => pages ?? openedPages(made, now));
        client.setQueryData<Fetched<OneOffer | null>>(keys.theirOffer(offerId), (read) =>
          read?.data ? { ...read, data: { ...read.data, offer: { ...read.data.offer, threadId: made.id } } } : read,
        );
        setOpenedId(made.id);
      }
      step = "send";
      const sent = await sendThreadMessage(send, sending.key(body), into, body);
      sending.settle();
      setText("");
      client.setQueryData<Pages>(keys.thread(into), (pages) => withSent(pages, sent.data));
      void client.invalidateQueries({ queryKey: keys.thread(into) });
      // B08's conversations: this one's last message, or this one new.
      void client.invalidateQueries({ queryKey: keys.intentThreads(intentId), exact: true });
    } catch (error) {
      (step === "open" ? opening : sending).settle(error);
      const kind = failureOf(error).kind;
      if (kind === "stateConflict") {
        // The request ended for the branch meanwhile: the thread reads closed, still readable.
        setClosedNow(true);
        if (into !== null) void client.invalidateQueries({ queryKey: keys.thread(into) });
        void client.invalidateQueries({ queryKey: keys.intentThreads(intentId), exact: true });
        if (offerId !== "") void offer.refetch();
        return;
      }
      if (kind === "missing") {
        setGoneNow(true);
        return;
      }
      turns.current += 1;
      setNotice({ ...sendNotice(error, step), turn: turns.current });
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  async function sendReport() {
    // Never queued offline (T52): « Réessayer » waits for the connection as the send does.
    if (!online) return;
    setReported(null);
    const error = await report.submit();
    if (error === null) return;
    setReportTurns((turns) => turns + 1);
    setReported(reportNotice(error));
    const kind = failureOf(error).kind;
    // Refused on its merits: the message, or the thread, may have changed (hidden, gone): read again.
    if (kind !== "offline" && kind !== "unavailable" && kind !== "rateLimited" && threadId !== null)
      void client.invalidateQueries({ queryKey: keys.thread(threadId), exact: true });
  }

  const stopped: ThreadStopped | null = gone
    ? {
        kind: "gone",
        title: tb("thread.goneTitle"),
        body: byThread !== null ? tb("thread.goneThreadBody") : tb("thread.goneBody"),
      }
    : !who || !found
      ? readStopped(found ? (byThread !== null ? list : offer) : intent, retryReads)
      : threadId !== null && !page
        ? readStopped(thread, retryReads)
        : null;
  const ready = !gone && who && found ? who : null;
  const lines = ready ? (page?.items ?? []) : null;
  const messages = ready && lines && (threadId === null || page) ? buyerMessages(lines, ready, now) : null;
  const waiting = ready && lines && !closed ? waitingOf(lines, now) : null;
  const stale =
    page && (!online || isOffline(thread))
      ? { refreshedAt: thread.data?.pages[0]?.at ?? null, onRetry: retryReads }
      : null;
  return (
    <ThreadScreen
      audience="buyer"
      title={tb("thread.title")}
      onBack={back}
      backLabel={byThread !== null ? tb("thread.backRequest") : tb("thread.back")}
      heading={ready ? { name: ready.branch.name, line: mine ? buyerLine(mine) : ready.branch.zone } : null}
      card={
        ready && found
          ? mine
            ? buyerCard(
                mine,
                { reference: found.reference, title: found.product.title, quantity: found.quantity },
                toOffer,
              )
            : requestCard({ reference: found.reference, title: found.product.title, quantity: found.quantity })
          : null
      }
      messages={messages}
      older={
        page?.nextCursor
          ? {
              label: tb("thread.older"),
              onPress: () => void thread.fetchNextPage(),
              busy: thread.isFetchingNextPage,
              busyLabel: tb("thread.olderLoading"),
            }
          : null
      }
      waiting={waiting}
      privateNote={tb("thread.private")}
      compare={
        // Opened by its thread, once the request has offers to compare.
        ready && found && (mine || found.offers_received > 0)
          ? {
              label: compareLabel(found.offers_received),
              onPress: () => {
                router.dismissTo({ pathname: "/recherches/[id]/offres", params: { id: intentId } });
              },
            }
          : null
      }
      closed={ready && closed ? { title: tb("thread.readOnlyTitle"), body: tb("thread.readOnlyBody") } : null}
      composer={
        ready && !closed && messages
          ? {
              label: tb("thread.label"),
              placeholder: tb("thread.placeholder", { branch: ready.branch.name }),
              value: text,
              onChange: (typed) => {
                setText(typed);
                setNotice(null);
              },
              sendLabel: tb("thread.send"),
              sendingLabel: tb("thread.sending"),
              onSend: () => void sendMessage(),
              busy,
              held: !online || text.trim() === "",
              contact: seemsToHoldContact(text)
                ? { title: tb("thread.contactTitle"), body: tb("thread.contactBody") }
                : null,
              // « Réessayer » runs the send as it stands now, the thread opened meanwhile included.
              notice: notice && {
                title: notice.title,
                body: notice.body,
                retry: notice.retry ? { label: tb("thread.retry"), onPress: () => void sendMessage() } : undefined,
              },
            }
          : null
      }
      followEnd={page?.items.at(-1)?.id ?? null}
      stopped={stopped}
      stale={stale}
      report={
        messages && threadId !== null
          ? reportView(
              report,
              buyerReportWords(),
              online,
              {
                notice: reported && {
                  title: reported.title,
                  body: reported.body,
                  retry: reported.retry ? { label: tb("thread.retry"), onPress: () => void sendReport() } : undefined,
                },
              },
              () => void sendReport(),
              () => {
                setReported(null);
              },
            )
          : null
      }
    />
  );
}

/** A read with nothing to show yet: being read, offline or failed (with « Réessayer »). */
function readStopped(query: { error: unknown; fetchStatus: string }, retry: () => void): ThreadStopped {
  if (isOffline(query))
    return {
      kind: "offline",
      title: tb("manage.offlineTitle"),
      body: tb("thread.failedBody"),
      retryLabel: tb("thread.retry"),
      onRetry: retry,
    };
  if (query.error && query.fetchStatus !== "fetching")
    return {
      kind: "failed",
      title: tb("thread.failedTitle"),
      body: tb("thread.failedBody"),
      retryLabel: tb("thread.retry"),
      onRetry: retry,
    };
  return { kind: "loading", words: tb("thread.loading") };
}
