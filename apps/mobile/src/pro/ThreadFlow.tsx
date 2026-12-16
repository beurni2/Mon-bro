// M06 / Conversation's flow (docs/plans/stage-2-app-offers.md, part 6c; src/screens/Thread.tsx draws
// it): the active branch writes to the buyer about its offer. The offer and its lead are read as M06
// reads them (memory only); the thread's messages are read when it opens, on focus and every half
// minute while it shows (memory only, T14). The branch's first message opens the thread
// (`openLeadThread`, naming the branch, T20; the same thread on every retry, spec §5), then each
// message goes under its own delivery id, the same for every retry of the same words (T10, T54), with
// the branch named. Another branch chosen meanwhile closes the screen (T20). Part 6d: the branch
// reports one of the buyer's messages, naming itself (src/requests/reportFlow.ts).
import { useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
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
import { proCard, proMessages, proReportWords } from "./threadWords.ts";
import { rolesLine } from "./words.ts";

/** M06 / Conversation (F27). */
export function ProThreadFlow() {
  const { context, active, branchId, allowed } = useAnswering();
  const header = useProHeader(context);
  const routes = useRoutes();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const opened = useOpenedFor(branchId);
  const here = allowed && opened === branchId && id !== "";
  const offer = useOffer(branchId, id, here);
  const found = offer.data?.data ?? null;
  const lead = useLead(branchId, found?.intentId ?? "", here && found !== null);
  const known = lead.data?.data ?? null;
  const [openedId, setOpenedId] = useState<string | null>(null);
  const threadId = found?.threadId ?? openedId;
  // The branch's side of the thread, under the branch: it goes with the branch's access (T20).
  const threadKey = (one: string) => keys.branch(branchId, "thread", one);
  const thread = useThread(
    threadKey(threadId ?? ""),
    here ? threadId : null,
    found ? { intentId: found.intentId, branchId } : null,
  );
  useLost(thread.error);
  const page = thread.data ? foldPages(thread.data.pages.map((each) => each.data)) : null;
  const now = page?.serverTime ?? found?.serverTime ?? new Date(0).toISOString();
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

  async function sendMessage() {
    const body = text.trim();
    if (flying.current || !found || !online || body === "") return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    let step: "open" | "send" = "open";
    let into = threadId;
    try {
      if (into === null) {
        const made = await openLeadThread(send, opening.key(found.intentId), found.intentId, branchId);
        opening.settle();
        const opened = made.data;
        into = opened.id;
        // The thread shows at once, empty, its field kept while its first read runs.
        client.setQueryData<Pages>(threadKey(opened.id), (pages) => pages ?? openedPages(opened, now));
        setOpenedId(opened.id);
        // The offer and the lead name their thread from now on: read again when they next show.
        for (const key of [keys.branch(branchId, "offer", found.id), keys.branch(branchId, "lead", found.intentId)])
          void client.invalidateQueries({ queryKey: key, exact: true, refetchType: "none" });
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
        void offer.refetch();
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
      return;
    }
    if (failure.kind === "forbidden" || failure.kind === "missing") {
      // The access, or the thread, changed: read again, and the screen follows (useLost).
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      void offer.refetch();
    }
    setReportRefusal(tp("thread.report.refused"));
    if (threadId !== null) void client.invalidateQueries({ queryKey: threadKey(threadId), exact: true });
  }
  const clearReport = () => {
    setReportStopped(null);
    setReportRefusal(undefined);
  };

  const retryReads = () => {
    void offer.refetch();
    void lead.refetch();
    if (threadId !== null) void thread.refetch();
  };
  const gone =
    (offer.data !== undefined && found === null) ||
    (lead.data !== undefined && known === null) ||
    (threadId !== null && !page && thread.error !== null && failureOf(thread.error).kind === "missing");
  const readStop = !found ? stopOf(offer, retryReads) : !known ? stopOf(lead, retryReads) : null;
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
      : !found || !known || (threadId !== null && !page)
        ? { kind: "loading", words: tp("loading") }
        : null;
  const ready = !gone && found && known ? { offer: found, lead: known } : null;
  const closed = closedNow || page?.thread.state === "read_only" || known?.state === "ended";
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
      card={ready ? proCard(ready.offer, ready.lead) : null}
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
              placeholder: tp("thread.placeholder"),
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
