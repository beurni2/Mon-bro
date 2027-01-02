// B08's flow (docs/plans/stage-2-app-requests.md, part 4c; src/screens/Searches.tsx and
// src/screens/Request.tsx draw it): the buyer's requests (`listMyIntents`), kept on the phone by the
// summary's own fields (src/api/intents.ts `ownIntent`) so the list reads offline with the time of
// its last refresh (T52), read again when Recherches is shown and the copy is older than the cache's
// half minute; and one request (`getIntent`), read afresh each time it opens and kept in memory only:
// its budget never reaches the phone's storage (T8); while it's open, a read again that stops shows
// the request from memory under "Hors connexion" and the time of its answer (T52), or the failure. A request that isn't there, or isn't the buyer's,
// reads as gone (T7). A guest has no requests: B08 / Aucune recherche, with "Créer une recherche".
// The detail's commands (part 4e) are src/requests/ManageFlow.tsx's: closing, and reopening a
// fulfilled request, ask first, on the detail itself; Android's Back closes the question. Part 4d
// adds the buyer's suggestions of missing products (`listMyCatalogSuggestions`), kept on the phone by
// their cards' fields alone (src/api/suggestions.ts `ownSuggestion`) and read with the requests, and
// the draft that waits on one: "Brouillons privés" (src/requests/SuggestFlow.tsx opens each). Part 6d,
// part 2 lists the request's conversations under it (`listIntentThreads`), in memory only like the
// threads themselves (T14): read with the request, again when it shows anew and after a message is
// sent from one; each opens B09 / Conversation by its thread. Nothing of them shows while they're
// read or if they can't be: the request stands on its own.
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useAlertsLine } from "../daily/AlertFlow.tsx";
import { useAskedLine } from "../daily/AskFlow.tsx";
import { intentQuery, myIntentsQuery, stateNow } from "../api/intents.ts";
import type { NewsKept } from "../api/news.ts";
import { buyerImage } from "../api/requests.ts";
import { mySuggestionsQuery } from "../api/suggestions.ts";
import { intentThreads } from "../api/threads.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { tb } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { FOLLOW_MS, useNews } from "../plans/follow.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { ManageAsk, type RequestManage } from "../screens/Manage.tsx";
import {
  offersTitle,
  Request,
  RequestWaiting,
  type ConversationRow,
  type RequestStale,
  type RequestStopped,
} from "../screens/Request.tsx";
import { Searches, type SearchesProps, type SearchesTab } from "../screens/Searches.tsx";
import { useFocusOnClose } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { useFindDraft, waitsOn } from "./draft.ts";
import { useManage } from "./ManageFlow.tsx";
import { useOpenFind } from "./open.ts";
import { draftShown, suggestionCardOf } from "./SuggestFlow.tsx";
import { byLastMessage, conversationRow } from "./threadWords.ts";

const LIST = "/recherches";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** B08 · Recherches. */
export function MineScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const scope = useBuyerScope();
  const online = useOnline();
  const openFind = useOpenFind();
  const [tab, setTab] = useState<SearchesTab>("current");
  const mine = useQuery({ queryKey: keys.myIntents(), queryFn: myIntentsQuery(send), enabled: scope.signedIn });
  // What's new on each, beside the list: from its answer, or a mark's since (src/requests/seen.ts).
  const news = useQuery<NewsKept>({ queryKey: keys.requestNews(), queryFn: skipToken }).data;
  const suggestions = useQuery({
    queryKey: keys.mySuggestions(),
    queryFn: mySuggestionsQuery(send),
    enabled: scope.signedIn,
  });
  const { draft } = useFindDraft();
  const asked = useAskedLine();
  const alerts = useAlertsLine();
  // Shown again (its tab pressed, or back from a request): read again if the copy is old.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !scope.signedIn) return;
    for (const queryKey of [keys.myIntents(), keys.mySuggestions()])
      void client.refetchQueries({ queryKey, stale: true, type: "active" }, { cancelRefetch: false });
  }, [focused, scope.signedIn, client]);
  // "Réessayer": now, whatever the phone says of its connection; a failure keeps the copy shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.myIntents() });
      await client.cancelQueries({ queryKey: keys.mySuggestions() });
      await Promise.all([
        client
          .query({
            queryKey: keys.myIntents(),
            queryFn: myIntentsQuery(send),
            networkMode: "always",
            retry: false,
            staleTime: 0,
          })
          .catch(() => undefined),
        client
          .query({
            queryKey: keys.mySuggestions(),
            queryFn: mySuggestionsQuery(send),
            networkMode: "always",
            retry: false,
            staleTime: 0,
          })
          .catch(() => undefined),
      ]);
    })();
  };

  const kept = scope.signedIn ? mine.data : undefined;
  // The list stays open past a request's last instant, which then reads as expired (T1).
  const now = useServerNow(
    kept?.data.serverTime,
    mine.dataUpdatedAt,
    (kept?.data.items ?? []).map((one) => one.expiresAt),
  );
  let stopped: SearchesProps["stopped"] = null;
  if (scope.signedIn && (!online || offline(mine)))
    stopped = { kind: "offline", stale: { refreshedAt: kept?.at ?? null, onRetry: retry } };
  else if (kept && (mine.error || suggestions.error)) {
    // The page's two lists: the older of their times.
    const [refreshedAt = null] = [kept.at, suggestions.data?.at ?? kept.at].sort();
    stopped = { kind: "kept", stale: { refreshedAt, onRetry: retry, failed: true } };
  } else if (scope.signedIn && !kept && mine.error && mine.fetchStatus !== "fetching")
    stopped = { kind: "failed", onRetry: retry };
  const loading = scope.signedIn && !kept && !stopped;
  const cards = (suggestions.data?.data ?? []).map((one) =>
    suggestionCardOf(one, suggestions.data?.at ?? kept?.data.serverTime ?? new Date().toISOString()),
  );
  return (
    <Searches
      zones={scope.zones}
      // A guest has none; signed in, none until the first answer.
      mine={
        !scope.signedIn
          ? { items: [], serverTime: new Date().toISOString() }
          : kept
            ? { ...kept.data, serverTime: new Date(now).toISOString() }
            : null
      }
      // Of the moment: never beside a list that couldn't be read again.
      news={stopped ? undefined : news}
      tab={tab}
      onTab={setTab}
      loading={loading}
      stopped={stopped}
      onOpen={(intentId) => {
        router.push({ pathname: "/recherches/[id]", params: { id: intentId } });
      }}
      onCreate={openFind}
      asked={asked}
      alerts={alerts}
      drafts={
        scope.signedIn
          ? {
              draft: draft && waitsOn(draft) ? draftShown(draft) : null,
              suggestions: cards.filter((one) => !one.from),
              proposed: cards.filter((one) => one.from === "prices"),
              planned: cards.filter((one) => one.from === "plans"),
              failed:
                !suggestions.data &&
                suggestions.error !== null &&
                suggestions.fetchStatus !== "fetching" &&
                !offline(suggestions),
              onOpen: (suggestionId) => {
                router.push({ pathname: "/trouve-moi-ca/suggestion/[id]", params: { id: suggestionId } });
              },
            }
          : null
      }
    />
  );
}

/** B08 · Ma recherche. */
export function MineDetailScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const focused = useIsFocused();
  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
    refetchOnMount: "always",
    // A shop answers, or writes, meanwhile: the page in front finds out by itself, as a conversation does.
    refetchInterval: ({ state }) => (focused && state.data?.data?.state === "active" ? FOLLOW_MS : false),
  });
  const found = intent.data?.data;
  const threads = useQuery({
    queryKey: keys.intentThreads(intentId),
    queryFn: () => intentThreads(send, intentId),
    enabled: intentId !== "",
    refetchOnMount: "always",
    refetchInterval: focused && found?.state === "active" ? FOLLOW_MS : false,
  });
  // Shown again (back from a conversation or the offers): both read again if the copy is old.
  useEffect(() => {
    if (!focused || intentId === "") return;
    for (const queryKey of [keys.intent(intentId), keys.intentThreads(intentId)])
      void client.refetchQueries({ queryKey, exact: true, stale: true, type: "active" }, { cancelRefetch: false });
  }, [focused, intentId, client]);
  // It stays open past the request's last instant, which then reads as expired (T1).
  const passed = useServerNow(found?.server_time, intent.dataUpdatedAt, found ? [found.expires_at] : []);
  const now = new Date(passed).toISOString();
  const state = found ? stateNow({ state: found.state, expiresAt: found.expires_at }, now) : null;
  // What happens to it by itself while the page is open, said once: offers come, or its time is up. What the buyer does
  // to it here says so already.
  const received = found?.offers_received ?? 0;
  useNews(
    state === null ? null : `${state}:${String(received)}`,
    state === "expired"
      ? tb("mine.expiredTitle")
      : state === "active" && received > 0
        ? offersTitle(received)
        : undefined,
    focused,
    // Fewer: a shop's offer went over the budget, which nobody says (T8).
    (was) => !was.startsWith("active:") || (state === "active" && received < Number(was.slice("active:".length))),
  );
  // The request changed here (closed, reopened, edited): its threads' states may have too, read on
  // the server (a thread is read-only once the request ended for its branch).
  const changed = found ? `${String(found.version)}:${found.state}` : null;
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (changed === null) return;
    const before = seen.current;
    seen.current = changed;
    if (before !== null && before !== changed)
      void client.invalidateQueries({ queryKey: keys.intentThreads(intentId), exact: true });
  }, [changed, intentId, client]);
  const manage = useManage(found);
  const asking = manage.ask !== null;
  const { dismiss } = manage;
  // Android's Back closes the question (nothing while its command is out), never the request.
  useAndroidBack(asking ? dismiss : null);
  // The button that opened the question has the reader's focus again once it closes.
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(asking, opener);
  // iOS's swipe back would leave the request: off while a question shows.
  const options = <Stack.Screen options={{ gestureEnabled: !asking }} />;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate(LIST);
  };
  // "Réessayer": now, whatever the phone says of its connection; a failure keeps what's shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.intent(intentId) });
      await client
        .query({
          queryKey: keys.intent(intentId),
          queryFn: intentQuery(send, intentId),
          networkMode: "always",
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    })();
    void threads.refetch();
  };
  if (intentId === "" || found === null || !found) {
    const stopped: RequestStopped =
      intentId === "" || found === null
        ? { kind: "gone" }
        : offline(intent)
          ? { kind: "offline" }
          : intent.error && intent.fetchStatus !== "fetching"
            ? { kind: "failed" }
            : { kind: "loading" };
    return (
      <>
        {options}
        <RequestWaiting onBack={back} stopped={stopped} onRetry={retry} />
      </>
    );
  }
  const stopped: RequestStale | null =
    !online || offline(intent)
      ? { kind: "offline", stale: { refreshedAt: intent.data?.at ?? null, onRetry: retry } }
      : intent.error && intent.fetchStatus !== "fetching"
        ? { kind: "failed", onRetry: retry }
        : null;
  if (manage.ask) {
    return (
      <>
        {options}
        <ManageAsk
          ask={manage.ask.which}
          product={{
            kind: found.product.kind,
            id: found.product.entry_id,
            title: found.product.title,
            brand: found.product.brand,
            image: found.product.image ? buyerImage(found.product.image) : undefined,
          }}
          category={found.category?.name ?? null}
          onBack={dismiss}
          onConfirm={manage.confirm}
          busy={manage.busy !== null}
          notice={manage.askNotice}
          onRetry={manage.askRetry}
        />
      </>
    );
  }
  const conversations = byLastMessage(threads.data?.data ?? []).map((thread): ConversationRow => ({
    id: thread.id,
    ...conversationRow(thread, now),
    onPress: () => {
      router.push({ pathname: "/recherches/[id]/conversation", params: { id: found.id, fil: thread.id } });
    },
  }));
  const commands: RequestManage = {
    busy: manage.busy,
    notice: manage.notice,
    onRetry: manage.retry,
    heldAction: manage.heldAction,
    reopenedAt: manage.reopenedAt,
    ...(state === "active"
      ? {
          // An archived product's request too (part 4g): its edit opens on "Choisir un autre
          // produit" (cat §2.3).
          onEdit: () => {
            router.push({ pathname: "/recherches/[id]/modifier", params: { id: found.id } });
          },
          onZones: () => {
            router.push({ pathname: "/recherches/[id]/zones", params: { id: found.id } });
          },
          onExtend: () => {
            manage.run("extend");
          },
          onClose: () => {
            manage.open("close");
          },
        }
      : state === "expired"
        ? {
            onReopen: () => {
              manage.run("reopen");
            },
          }
        : state === "fulfilled"
          ? {
              onReopen: () => {
                manage.open("reopen");
              },
            }
          : {}),
  };
  return (
    <>
      {options}
      <Request
        intent={found}
        now={now}
        stopped={stopped}
        onBack={back}
        onHelp={() => {
          router.push({ pathname: "/assistance/nouveau", params: { recherche: found.id } });
        }}
        manage={commands}
        openerRef={opener}
        onCompare={() => {
          router.push({ pathname: "/recherches/[id]/offres", params: { id: found.id } });
        }}
        conversations={conversations}
      />
    </>
  );
}
