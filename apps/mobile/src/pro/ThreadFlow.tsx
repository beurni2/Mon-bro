// M06 / Conversation's flow (docs/plans/stage-2-app-offers.md, part 6c; src/screens/Thread.tsx draws
// it): the active branch writes to the buyer about its offer. The offer and its lead are read as M06
// reads them (memory only); the thread's messages are read when it opens, on focus and every half
// minute while it shows (memory only, T14). The branch's first message opens the thread
// (`openLeadThread`, naming the branch, T20; the same thread on every retry, spec §5), then each
// message goes under its own delivery id, the same for every retry of the same words (T10, T54), with
// the branch named. Another branch chosen meanwhile closes the screen (T20). Part 6d: the branch
// reports one of the buyer's messages, naming itself (src/requests/reportFlow.ts). Part 6d, part 3:
// opened by the lead (`?demande=`) before any offer, from M05: the lead alone is read (again as the
// screen opens), its card has no offer's rows, and the thread is the lead's (the same one an offer
// later shows: one a request and branch, spec §5).
import { useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { LeadDetail, OwnOffer } from "../api/leads.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import { foldPages, openLeadThread, reportThreadMessage, sendThreadMessage } from "../api/threads.ts";
import { tp } from "../copy/index.ts";
import { seemsToHoldContact } from "../requests/contact.ts";
import { reportView, useReport } from "../requests/reportFlow.ts";
import { openedPages, useThread, withSent, type Pages } from "../requests/ThreadFlow.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { ThreadScreen, type ThreadStopped } from "../screens/Thread.tsx";
import { useProHeader } from "./header.tsx";
import { useAnswering, useLead, useOffer, useRoutes } from "./OffersFlow.tsx";
import { failureOf, placeOf, stopOf, tooManyPro, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import { kindOf } from "./leadWords.ts";
import { leadThreadCard, proCard, proMessages, proReportWords } from "./threadWords.ts";
import { rolesLine } from "./words.ts";

/** M06 / Conversation (F27). */
export function ProThreadFlow() {
  const { context, active, branchId, allowed } = useAnswering();
  const header = useProHeader(context);
  const routes = useRoutes();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id = "", demande = "" } = useLocalSearchParams<{ id?: string; demande?: string }>();
  // By the lead before any offer (part 6d, part 3), or by the branch's offer.
  const byLead = id === "" && demande !== "";
  const opened = useOpenedFor(branchId);
  const here = allowed && opened === branchId && (id !== "" || byLead);
  const offer = useOffer(branchId, byLead ? "" : id, here);
  const found = offer.data?.data ?? null;
  const intentId = byLead ? demande : (found?.intentId ?? "");
  const lead = useLead(branchId, intentId, here && (byLead || found !== null), byLead);
  const known = lead.data?.data ?? null;
  const [openedId, setOpenedId] = useState<string | null>(null);
  const threadId = (byLead ? known?.threadId : found?.threadId) ?? openedId;
  // The branch's side of the thread, under the branch: it goes with the branch's access (T20).
  const threadKey = (one: string) => keys.branch(branchId, "thread", one);
  const thread = useThread(
    threadKey(threadId ?? ""),
    here ? threadId : null,
    intentId !== "" ? { intentId, branchId } : null,
  );
  useLost(thread.error);
  const threadMissing = thread.error !== null && failureOf(thread.error).kind === "missing";
  const page = thread.data ? foldPages(thread.data.pages.map((each) => each.data)) : null;
  const now = page?.serverTime ?? found?.serverTime ?? known?.serverTime ?? new Date(0).toISOString();
  const sending = useCommand();
  const opening = useCommand();
  const flying = useRef(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [closedNow, setClosedNow] = useState(false);
  // The buyer's messages that aren't hidden offer a report (the branch's own never do).
  const reportable = (page?.items ?? []).filter((one) => one.author === "buyer" && !one.hidden).map((one) => one.id);
  const report = useReport(threadKey(threadId ?? ""), here && threadId !== null, reportable, (messageId, words, key) =>
    reportThreadMessage(send, key, threadId ?? "", messageId, words, branchId),
  );
  const [reportStopped, setReportStopped] = useState<Stopped["kind"] | null>(null);
  const [reportRefusal, setReportRefusal] = useState<string | undefined>(undefined);
  const gate = useGate(context, "thread-waiting");
  if (gate || !active) return gate;
  if (!here) return <Redirect href={routes.home} />;
  const place = placeOf(context, active);
  // What the screen is about, read again: the lead by the lead, else the offer.
  const readSubject = () => void (byLead ? lead : offer).refetch();

  async function sendMessage() {
    const body = text.trim();
    if (flying.current || intentId === "" || !online || body === "") return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    let step: "open" | "send" = "open";
    let into = threadId;
    try {
      if (into === null) {
        const made = await openLeadThread(send, opening.key(intentId), intentId, branchId);
        opening.settle();
        const opened = made.data;
        into = opened.id;
        // The thread shows at once, empty, its field kept while its first read runs.
        client.setQueryData<Pages>(threadKey(opened.id), (pages) => pages ?? openedPages(opened, now));
        setOpenedId(opened.id);
        // The lead and the offer name their thread from now on: at once in what's kept (M05, and this
        // screen opened again, read it there before any new read), then read again when they next show.
        const leadKey = keys.branch(branchId, "lead", intentId);
        client.setQueryData<Fetched<LeadDetail | null>>(leadKey, (kept) =>
          kept?.data ? { ...kept, data: { ...kept.data, threadId: opened.id } } : kept,
        );
        void client.invalidateQueries({ queryKey: leadKey, exact: true, refetchType: "none" });
        if (found) {
          const offerKey = keys.branch(branchId, "offer", found.id);
          client.setQueryData<Fetched<OwnOffer | null>>(offerKey, (kept) =>
            kept?.data ? { ...kept, data: { ...kept.data, threadId: opened.id } } : kept,
          );
          void client.invalidateQueries({ queryKey: offerKey, exact: true, refetchType: "none" });
        }
      }
      step = "send";
      const sent = await sendThreadMessage(send, sending.key(body), into, body, branchId);
      sending.settle();
      setText("");
      client.setQueryData<Pages>(threadKey(into), (pages) => withSent(pages, sent.data));
      void client.invalidateQueries({ queryKey: threadKey(into) });
    } catch (error) {
      (step === "open" ? opening : sending).settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        // Nobody knows whether it arrived: « Réessayer » sends the same delivery id (T10, T54).
        setStopped(failure.kind);
        return;
      }
      if (failure.kind === "rateLimited") {
        setRefusal(tooManyPro(failure.waitSeconds));
        return;
      }
      if (failure.kind === "stateConflict") {
        setClosedNow(true);
        setRefusal(tp("thread.readOnlyRefused"));
        if (into !== null) void client.invalidateQueries({ queryKey: threadKey(into) });
        void lead.refetch();
        return;
      }
      if (failure.kind === "forbidden" || failure.kind === "missing") {
        // The access, or the lead, changed: read again, and the screen follows (useLost).
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        readSubject();
      }
      setRefusal(tp("thread.refused"));
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  async function sendReport() {
    // Never queued offline (T52): « Réessayer » waits for the connection as the send does.
    if (!online) return;
    const doubt = reportStopped;
    setReportStopped(null);
    setReportRefusal(undefined);
    const error = await report.submit();
    if (error === null) return;
    const failure = failureOf(error);
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      // Nobody knows whether it arrived: « Réessayer » sends the same key (T54).
      setReportStopped(failure.kind);
      return;
    }
    if (failure.kind === "rateLimited") {
      setReportRefusal(tooManyPro(failure.waitSeconds));
      // Too many tries judged nothing: a report nobody knows the end of stays so, with its « Réessayer »,
      // the panel's only way on (part 6's F21).
      setReportStopped(doubt);
      return;
    }
    if (failure.kind === "forbidden" || failure.kind === "missing") {
      // The access, or the thread, changed: read again, and the screen follows (useLost).
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      readSubject();
    }
    setReportRefusal(tp("thread.report.refused"));
    if (threadId !== null) void client.invalidateQueries({ queryKey: threadKey(threadId), exact: true });
  }
  const clearReport = () => {
    setReportStopped(null);
    setReportRefusal(undefined);
  };

  // A refetch reads even a query that waits (TanStack Query v5): nothing is read before it's named.
  const retryReads = () => {
    if (!byLead) void offer.refetch();
    if (intentId !== "") void lead.refetch();
    if (threadId !== null) void thread.refetch();
  };
  // By the lead, before a thread is known, nothing shows until the lead's read as the screen opened has
  // answered (a lead kept from M05 may not name a thread a colleague opened since); offline, the kept one.
  const settled = !byLead || threadId !== null || lead.isFetchedAfterMount || !online;
  // By the lead, a thread or a lead answered NOT_FOUND while it shows (the request ended, expired or
  // was reserved, for a branch that never offered) is no longer there (T7): what was kept of the branch
  // goes with it (src/api/cache.ts `forget`), and the screen says so.
  const leadMissing = lead.error !== null && failureOf(lead.error).kind === "missing";
  const gone =
    (offer.data !== undefined && found === null) ||
    (lead.data !== undefined && known === null) ||
    (threadId !== null && !page && threadMissing) ||
    (byLead && (threadMissing || (known === null && leadMissing)));
  const readStop = !byLead && !found ? stopOf(offer, retryReads) : !known ? stopOf(lead, retryReads) : null;
  const threadStop = threadId !== null && !page ? stopOf(thread, retryReads) : null;
  const stopNow = readStop ?? threadStop;
  const shown: ThreadStopped | null = gone
    ? { kind: "gone", title: tp("thread.gone") }
    : stopNow
      ? {
          kind: stopNow.kind === "offline" ? "offline" : "failed",
          title: tp(stopNow.kind === "offline" ? "stopped.offlineTitle" : "stopped.unavailableTitle"),
          body: tp(stopNow.kind === "offline" ? "stopped.offlineBody" : "stopped.unavailableBody"),
          retryLabel: tp("stopped.retry"),
          onRetry: retryReads,
        }
      : (!byLead && !found) || !known || (threadId !== null && !page) || !settled
        ? { kind: "loading", words: tp("loading") }
        : null;
  const ready = !gone && known && (byLead || found) && settled ? { offer: byLead ? null : found, lead: known } : null;
  // By the lead, a lead that doesn't read open is never written, whatever the thread says. A guard: the
  // server answers a branch that never offered NOT_FOUND once the request isn't open to it (it reads
  // `ended` only once the branch offered, and never `paused`); expiry by the server's time (T1).
  const leadShut = byLead && ["closed", "expired", "paused"].includes(kindOf(known));
  const closed = closedNow || page?.thread.state === "read_only" || known?.state === "ended" || leadShut;
  const messages =
    ready && (threadId === null || page)
      ? proMessages(page?.items ?? [], ready.lead, active.branch.zone.name, now)
      : null;
  return (
    <ThreadScreen
      audience="pro"
      title={tp("thread.title")}
      header={header}
      role={rolesLine(active.roles)}
      card={ready ? (ready.offer ? proCard(ready.offer, ready.lead) : leadThreadCard(ready.lead)) : null}
      messages={messages}
      older={
        page?.nextCursor
          ? {
              label: tp("thread.older"),
              onPress: () => void thread.fetchNextPage(),
              busy: thread.isFetchingNextPage,
              busyLabel: tp("thread.olderLoading"),
            }
          : null
      }
      closed={ready && closed ? { title: tp("thread.readOnlyTitle"), body: tp("thread.readOnlyBody") } : null}
      composer={
        ready && !closed && messages
          ? {
              label: tp("thread.label"),
              placeholder: tp(ready.offer ? "thread.placeholder" : "thread.placeholderLead"),
              value: text,
              onChange: (typed) => {
                setText(typed);
                setRefusal(undefined);
              },
              sendLabel: tp("thread.send"),
              sendingLabel: tp("thread.sending"),
              onSend: () => void sendMessage(),
              busy,
              held: !online || text.trim() === "",
              contact: seemsToHoldContact(text)
                ? { title: tp("thread.contactTitle"), body: tp("thread.contactBody") }
                : null,
            }
          : null
      }
      dockPlace={place}
      followEnd={page?.items.at(-1)?.id ?? null}
      stopped={shown}
      stale={page && !online ? { refreshedAt: thread.data?.pages[0]?.at ?? null, onRetry: retryReads } : null}
      proStopped={stopped ? { kind: stopped, retry: () => void sendMessage() } : null}
      refusal={refusal}
      offline={!online ? tp("stopped.offlineReason") : null}
      report={
        ready && messages && threadId !== null
          ? reportView(
              report,
              proReportWords(ready.lead),
              online,
              {
                proStopped: reportStopped ? { kind: reportStopped, retry: () => void sendReport() } : null,
                refusal: reportRefusal,
              },
              () => void sendReport(),
              clearReport,
            )
          : null
      }
    />
  );
}
