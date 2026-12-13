// B08's flow (docs/plans/stage-2-app-requests.md, part 4c; src/screens/Searches.tsx and
// src/screens/Request.tsx draw it): the buyer's requests (`listMyIntents`), kept on the phone by the
// summary's own fields (src/api/intents.ts `ownIntent`) so the list reads offline with the time of
// its last refresh (T52), read again when Recherches is shown and the copy is older than the cache's
// half minute; and one request (`getIntent`), read afresh each time it opens and kept in memory only:
// its budget never reaches the phone's storage (T8); while it's open, a read again that stops shows
// the request from memory under "Hors connexion" and the time of its answer (T52), or the failure. A request that isn't there, or isn't the buyer's,
// reads as gone (T7). A guest has no requests: B08 / Aucune recherche, with "Créer une recherche".
// The detail's commands (part 4e) are src/requests/ManageFlow.tsx's: closing, and reopening a
// fulfilled request, ask first, on the detail itself; Android's Back closes the question.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { BackHandler, type Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { intentQuery, myIntentsQuery, stateNow } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { ManageAsk, type RequestManage } from "../screens/Manage.tsx";
import { Request, RequestWaiting, type RequestStale, type RequestStopped } from "../screens/Request.tsx";
import { Searches, type SearchesProps, type SearchesTab } from "../screens/Searches.tsx";
import { openSite } from "../session/site.ts";
import { useFocusOnClose } from "../ui/a11y.ts";
import { useManage } from "./ManageFlow.tsx";
import { useOpenFind } from "./open.ts";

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
  // Shown again (its tab pressed, or back from a request): read again if the copy is old.
  const focused = useIsFocused();
  useEffect(() => {
    if (focused && scope.signedIn)
      void client.refetchQueries({ queryKey: keys.myIntents(), stale: true, type: "active" }, { cancelRefetch: false });
  }, [focused, scope.signedIn, client]);
  // "Réessayer": now, whatever the phone says of its connection; a failure keeps the copy shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.myIntents() });
      await client
        .query({
          queryKey: keys.myIntents(),
          queryFn: myIntentsQuery(send),
          networkMode: "always",
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    })();
  };

  const kept = scope.signedIn ? mine.data : undefined;
  let stopped: SearchesProps["stopped"] = null;
  if (scope.signedIn && (!online || offline(mine)))
    stopped = { kind: "offline", stale: { refreshedAt: kept?.at ?? null, onRetry: retry } };
  else if (scope.signedIn && !kept && mine.error && mine.fetchStatus !== "fetching")
    stopped = { kind: "failed", onRetry: retry };
  const loading = scope.signedIn && !kept && !stopped;
  return (
    <Searches
      zones={scope.zones}
      // A guest has none; signed in, none until the first answer.
      mine={scope.signedIn ? (kept?.data ?? null) : { items: [], serverTime: new Date().toISOString() }}
      tab={tab}
      onTab={setTab}
      loading={loading}
      stopped={stopped}
      onOpen={(intentId) => {
        router.push({ pathname: "/recherches/[id]", params: { id: intentId } });
      }}
      onCreate={openFind}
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
  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
    refetchOnMount: "always",
  });
  const found = intent.data?.data;
  const manage = useManage(found);
  const asking = manage.ask !== null;
  const { dismiss } = manage;
  // Android's Back closes the question (nothing while its command is out), never the request.
  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      dismiss();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [asking, dismiss]);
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
          title={found.product.title}
          onBack={dismiss}
          onConfirm={manage.confirm}
          busy={manage.busy !== null}
          notice={manage.askNotice}
          onRetry={manage.askRetry}
        />
      </>
    );
  }
  const state = stateNow({ state: found.state, expiresAt: found.expires_at }, found.server_time);
  const commands: RequestManage = {
    busy: manage.busy,
    notice: manage.notice,
    onRetry: manage.retry,
    reopenedAt: manage.reopenedAt,
    ...(state === "active"
      ? {
          // Part 4f: the edit reads the product again; an archived one can't be (4g changes it).
          ...(found.product.archived
            ? {}
            : {
                onEdit: () => {
                  router.push({ pathname: "/recherches/[id]/modifier", params: { id: found.id } });
                },
              }),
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
        stopped={stopped}
        onBack={back}
        onHelp={() => {
          openSite("aide");
        }}
        manage={commands}
        openerRef={opener}
      />
    </>
  );
}
