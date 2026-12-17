// B09's flow (docs/plans/stage-2-app-offers.md, part 6b; src/screens/Compare.tsx draws it): a request's
// offers (`listIntentMatches`) in the order the buyer chose, receipt by default (FQ61), and one offer
// (`getOffer`), each read afresh when it opens and kept in memory only: prices and the signed URLs of
// the shop's photos never reach the phone's storage (T14). The request is read alongside for its
// reference, title, revision, quantity and the buyer's own budget (T8: theirs alone). The server's time
// moves on with the phone's clock between reads, so an offer past its validity reads expired at once
// (T1; ux §07). An offer above the budget, or not the buyer's, reads as not there (T7, T8). Which
// revised version the buyer checked ("Vérifier la nouvelle offre", F33; T27) is kept in the query
// cache's memory, gone at sign-out. Declining (`declineOffer`) is asked first, then sent under one key
// for every retry with the version read (T54).
import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, type Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { intentQuery, stateNow } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { declineOffer, matchesQuery, theirOfferQuery, type MatchSort, type OneOffer } from "../api/matches.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import type { IntentBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import {
  CompareOffers,
  TheirOfferPage,
  type CompareStale,
  type CompareStopped,
  type DeclineProps,
} from "../screens/Compare.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { compareOf, isHistory, mayDecline, referenceOf, stateAt, type RequestFacts } from "./matchWords.ts";

/** How often, at the longest, the server's time is moved on by the phone's clock between reads. */
const TICK_MS = 30_000;

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The server's time now (milliseconds): its answer's, moved on by the phone's clock since the answer
 * came (T1; `serverNowOf` in src/pro/offerWords.ts). The phone's clock is read when the screen opens,
 * so an answer kept in memory and shown again is as old as it is, and again at the next validity's end
 * among `ends` (at the latest every half minute), so an offer reads expired at that instant. */
export function useServerNow(serverTime: string | undefined, receivedAt: number, ends: readonly string[]): number {
  const [phoneAt, setPhoneAt] = useState(() => Date.now());
  // An answer that came after the last reading of the phone's clock came just now.
  const now = serverTime ? Date.parse(serverTime) + (Math.max(phoneAt, receivedAt) - receivedAt) : 0;
  const next = ends
    .map((end) => Date.parse(end))
    .reduce((soonest, end) => (end > now && end < soonest ? end : soonest), Infinity);
  useEffect(() => {
    if (!serverTime) return;
    const timer = setTimeout(
      () => {
        setPhoneAt(Date.now());
      },
      Math.min(TICK_MS, next - now),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [serverTime, now, next]);
  return now;
}

const factsOf = (intent: IntentBody): RequestFacts => ({
  reference: intent.reference,
  title: intent.product.title,
  revision: intent.revision,
  quantity: intent.quantity,
  acceptsAlternatives: intent.accepts_alternatives,
});

/** The request, read afresh when its offers open, as B08's detail reads it (memory only). */
function useRequest(intentId: string) {
  const send = useApi();
  return useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
    refetchOnMount: "always",
  });
}

/** What a read shows when it stopped with nothing to show: the request or the offer not there, the
 * same for one that never was and one that isn't the buyer's (T7). */
function stoppedOf(
  query: { data?: unknown; error: unknown; fetchStatus: string },
  gone: "request" | "offer" | null,
): CompareStopped {
  if (gone === "request") return { kind: "requestGone" };
  if (gone === "offer") return { kind: "gone" };
  if (offline(query)) return { kind: "offline" };
  if (query.error && query.fetchStatus !== "fetching") return { kind: "failed" };
  return { kind: "loading" };
}

/** A read again that stopped while the last answer shows. */
function staleOf(
  online: boolean,
  query: { error: unknown; fetchStatus: string },
  at: string | null,
  retry: () => void,
): CompareStale | null {
  if (!online || offline(query)) return { kind: "offline", stale: { refreshedAt: at, onRetry: retry } };
  if (query.error && query.fetchStatus !== "fetching") return { kind: "failed", onRetry: retry };
  return null;
}

/** "Réessayer": now, whatever the phone says of its connection; a failure keeps what's shown. */
function readAgain(client: QueryClient, queryKey: readonly unknown[], queryFn: () => Promise<unknown>) {
  void (async () => {
    await client.cancelQueries({ queryKey });
    await client.query({ queryKey, queryFn, networkMode: "always", retry: false, staleTime: 0 }).catch(() => undefined);
  })();
}

/** B09 / Comparer (F03, F31). */
export function CompareScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const [sort, setSort] = useState<MatchSort>("received");
  const [sorting, setSorting] = useState(false);
  // The order the cards on screen are in: a new order's cards show once the server has answered it;
  // meanwhile, or offline, the cards and the choice stay as they were.
  const [shownSort, setShownSort] = useState<MatchSort>("received");
  const intent = useRequest(intentId);
  const matches = useQuery({
    queryKey: keys.matches(intentId, sort),
    queryFn: matchesQuery(send, intentId, sort),
    enabled: intentId !== "",
    refetchOnMount: "always",
    placeholderData: keepPreviousData,
  });
  if (matches.data && !matches.isPlaceholderData && shownSort !== sort) setShownSort(sort);
  // Back from an offer, or its tab pressed again: the request and its offers are read again, as an
  // offer's page may have read a newer version, another state, or none (T27).
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || intentId === "") return;
    for (const queryKey of [keys.intent(intentId), keys.matchesOf(intentId)])
      void client.refetchQueries({ queryKey, type: "active" }, { cancelRefetch: false });
  }, [focused, intentId, client]);
  const found = intent.data?.data;
  const list = matches.data?.data;
  // When the cards shown came: those of the order shown while a new one is read.
  const shownAt = matches.isPlaceholderData
    ? (client.getQueryState(keys.matches(intentId, shownSort))?.dataUpdatedAt ?? 0)
    : matches.dataUpdatedAt;
  const now = useServerNow(
    list?.serverTime,
    shownAt,
    (list?.items ?? []).map((one) => one.validUntil),
  );
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
  };
  const retry = () => {
    readAgain(client, keys.intent(intentId), intentQuery(send, intentId));
    readAgain(client, keys.matches(intentId, sort), matchesQuery(send, intentId, sort));
  };
  const gone = intentId === "" || found === null ? "request" : null;
  const ready = found && list;
  const view = ready ? compareOf(list.items, factsOf(found), now) : null;
  const state = found ? stateNow({ state: found.state, expiresAt: found.expires_at }, found.server_time) : null;
  return (
    <CompareOffers
      onBack={back}
      view={view}
      budget={found && state === "active" ? { amount: found.max_total_xof, quantity: found.quantity } : null}
      stopped={view ? null : stoppedOf(found ? matches : intent, gone)}
      stale={view ? staleOf(online, matches, matches.data?.at ?? null, retry) : null}
      onRetry={retry}
      sort={{
        value: matches.isPlaceholderData ? shownSort : sort,
        open: sorting,
        onOpen: () => {
          setSorting((open) => !open);
        },
        onChoose: (value) => {
          setSorting(false);
          setSort(value);
        },
      }}
      onOpen={(offerId) => {
        router.push({ pathname: "/recherches/[id]/offre", params: { id: intentId, offre: offerId } });
      }}
    />
  );
}

/** The versions the buyer checked, by offer: memory only, in the query cache, gone at sign-out. */
const CHECKED = ["checked-offers"] as const;

/** What a decline's failure says, and whether trying again can do something (T54: same key). It is
 * only sent online (its buttons wait for the connection), so a try with no answer may have arrived:
 * "Action non confirmée", whose "Réessayer" sends the same key. */
function declineNotice(error: unknown, retry: () => void): NonNullable<DeclineProps["notice"]> {
  const failure = failureOf(error);
  switch (failure.kind) {
    case "offline":
    case "unavailable":
      return { title: tb("manage.lostTitle"), body: tb("manage.lostBody"), retry };
    case "rateLimited":
      return { title: tooManyTitle(failure.waitSeconds), body: tb("manage.rateLimitedBody") };
    case "versionConflict":
      return { title: tb("manage.failedTitle"), body: tb("compare.declineChanged") };
    case "stateConflict":
    case "missing":
      return { title: tb("manage.failedTitle"), body: tb("compare.declineEnded") };
    default:
      return { title: tb("manage.failedTitle"), body: tb("manage.failedBody") };
  }
}

/** B09 / Offre by its state (F29, F30, F32, F33, F34). */
export function TheirOfferScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id, offre } = useLocalSearchParams<{ id?: string; offre?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const offerId = typeof offre === "string" ? offre : "";
  const intent = useRequest(intentId);
  const offer = useQuery({
    queryKey: keys.theirOffer(offerId),
    queryFn: theirOfferQuery(send, offerId),
    enabled: offerId !== "",
    refetchOnMount: "always",
  });
  const checkedVersions = useQuery({
    queryKey: CHECKED,
    queryFn: () => client.getQueryData<Record<string, number>>(CHECKED) ?? {},
    initialData: {},
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const command = useCommand();
  const flying = useRef(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<(DeclineProps["notice"] & { turn: number }) | null>(null);
  const [declined, setDeclined] = useState(false);
  const turns = useRef(0);
  const found = intent.data?.data;
  const one = offer.data?.data;
  // An offer that answers for another request than the one it was opened from is not there (T7).
  const mine = one && one.offer.intentId === intentId ? one.offer : null;
  const now = useServerNow(one?.serverTime, offer.dataUpdatedAt, mine ? [mine.validUntil] : []);
  const gone =
    intentId === "" || found === null
      ? "request"
      : offerId === "" || one === null || (one !== undefined && !mine)
        ? "offer"
        : null;
  // A try nobody knows the end of stops being offered once the offer, read again, is out of the
  // comparison (declined by that try, or closed meanwhile).
  const shownNotice = notice?.retry && mine && !mayDecline(stateAt(mine, now)) ? null : notice;
  // For a screen reader: the question as it opens, each try's outcome as it comes (ux §03), and the
  // focus back on « Décliner cette offre » when the question closes.
  useAnnounce(asking ? "ask" : null, `${tb("compare.declineTitle")} ${tb("compare.declineBody")}`);
  useAnnounce(
    shownNotice ? `notice:${String(shownNotice.turn)}` : null,
    shownNotice ? `${shownNotice.title}. ${shownNotice.body}` : "",
  );
  useAnnounce(declined ? "declined" : null, `${tb("compare.declinedTitle")}. ${tb("compare.declinedBody")}`);
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(asking, opener);
  // While the question shows, Android's back closes it, and iOS's swipe back is off.
  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setAsking(false);
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [asking]);
  const toCompare = () => {
    router.dismissTo({ pathname: "/recherches/[id]/offres", params: { id: intentId } });
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else toCompare();
  };
  const retry = () => {
    readAgain(client, keys.intent(intentId), intentQuery(send, intentId));
    readAgain(client, keys.theirOffer(offerId), theirOfferQuery(send, offerId));
  };

  async function decline() {
    if (flying.current || !mine) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const answer = await declineOffer(
        send,
        command.key(`decline ${mine.id} ${String(mine.version)}`),
        mine.id,
        mine.version,
      );
      command.settle();
      client.setQueryData<Fetched<OneOffer | null>>(keys.theirOffer(offerId), { data: answer.data, at: answer.at });
      setAsking(false);
      setDeclined(true);
      void client.invalidateQueries({ queryKey: keys.matchesOf(intentId) });
    } catch (error) {
      command.settle(error);
      turns.current += 1;
      setNotice({
        ...declineNotice(error, () => {
          void decline();
        }),
        turn: turns.current,
      });
      const kind = failureOf(error).kind;
      if (kind !== "offline" && kind !== "unavailable" && kind !== "rateLimited") {
        // What changed is read again: a newer version shows F33, a closed one its state.
        setAsking(false);
        void offer.refetch();
        void client.invalidateQueries({ queryKey: keys.matchesOf(intentId) });
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const checked = mine ? checkedVersions.data[mine.id] === mine.version : false;
  const ready = mine && found ? { offer: mine, request: factsOf(found) } : null;
  // Réserver (7a): an active offer, its newer version checked (T27), of a request open now (T1).
  const offerNow = mine ? stateAt(mine, now) : null;
  const requestNow = found
    ? stateNow({ state: found.state, expiresAt: found.expires_at }, new Date(now).toISOString())
    : null;
  const reservable =
    mine && offerNow === "active" && (!mine.previous || checked) && requestNow === "active" ? mine : null;
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !asking }} />
      <TheirOfferPage
        onBack={back}
        backLabel={tb("compare.backOffers")}
        offer={ready?.offer ?? null}
        request={ready?.request ?? null}
        reference={found ? referenceOf(found.reference, found.product.title) : null}
        now={now}
        checked={checked}
        onCheck={() => {
          if (!mine) return;
          client.setQueryData<Record<string, number>>(CHECKED, (kept) => ({ ...kept, [mine.id]: mine.version }));
        }}
        stopped={ready ? null : stoppedOf(found ? offer : intent, gone)}
        stale={ready ? staleOf(online, offer, offer.data?.at ?? null, retry) : null}
        onRetry={retry}
        decline={{
          asking,
          busy,
          notice: shownNotice,
          onAsk: () => {
            setNotice(null);
            setAsking(true);
          },
          onConfirm: () => {
            // Held while offline (its button waits for the connection): a press that gets through
            // anyway sends nothing.
            if (!online) return;
            void decline();
          },
          onCancel: () => {
            setAsking(false);
          },
        }}
        onOthers={toCompare}
        onRequest={() => {
          router.dismissTo({ pathname: "/recherches/[id]", params: { id: intentId } });
        }}
        onAsk={
          mine && (mine.threadId !== null || !isHistory(stateAt(mine, now)))
            ? () => {
                router.push({ pathname: "/recherches/[id]/conversation", params: { id: intentId, offre: offerId } });
              }
            : undefined
        }
        onReserve={
          reservable
            ? () => {
                // Held while offline (the button waits for the connection).
                if (!online) return;
                router.push({
                  pathname: "/reserver",
                  params: {
                    demande: intentId,
                    offre: offerId,
                    version: String(reservable.version),
                    total: String(reservable.total),
                  },
                });
              }
            : undefined
        }
        reservedElsewhere={offerNow === "active" && requestNow === "reserved"}
        openerRef={opener}
        offline={!online}
      />
    </>
  );
}
