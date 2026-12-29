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
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { intentQuery, stateNow } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { declineOffer, matchesQuery, theirOfferQuery, type MatchSort, type OneOffer } from "../api/matches.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import type { IntentBody } from "../api/shapes.ts";
import { hearDetails } from "../api/shopDetails.ts";
import { tb } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import {
  CompareOffers,
  TheirOfferPage,
  type CompareStale,
  type CompareStopped,
  type DeclineProps,
} from "../screens/Compare.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useDetailsReport } from "./detailsReport.ts";
import { compareOf, isHistory, mayDecline, place, stateAt, type RequestFacts } from "./matchWords.ts";
import { toShop } from "./open.ts";
import { useSeen } from "./seen.ts";
import { shopSays } from "./shopSays.ts";
import { useSound } from "./sound.ts";

/** How often, at the longest, the server's time is moved on by the phone's clock between reads. */
const TICK_MS = 30_000;

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The server's time now (milliseconds): its answer's, moved on by the time passed on the phone since the
 * answer came (T1; `serverNowOf` in src/pro/offerWords.ts). An answer kept in memory and shown again is as
 * old as it is. The time is read again at the next validity's end among `ends`, at the latest every half
 * minute, so an offer reads expired at that instant. The phone's clock may be set back meanwhile, by the
 * network or by hand: the time passed is never less than what its steady clock counted since the answer
 * showed (which stops while the phone sleeps, so the longer of the two is kept). */
export function useServerNow(serverTime: string | undefined, receivedAt: number, ends: readonly string[]): number {
  const answer = `${serverTime ?? ""}@${String(receivedAt)}`;
  const [read, setRead] = useState(() => ({ answer: "", passed: 0, wall: Date.now() }));
  // An answer that came after the last reading of the phone's clock came just now.
  const passed = read.answer === answer ? read.passed : Math.max(0, read.wall - receivedAt);
  const start = serverTime ? Date.parse(serverTime) : 0;
  const now = serverTime ? start + passed : 0;
  const next = ends
    .map((end) => Date.parse(end))
    .reduce((soonest, end) => (end > now && end < soonest ? end : soonest), Infinity);
  const shown = useRef<{ answer: string; steady: number; passed: number } | null>(null);
  useEffect(() => {
    if (start === 0) return;
    if (shown.current?.answer !== answer)
      shown.current = {
        answer,
        steady: performance.now(),
        passed: Math.max(passed, Date.now() - receivedAt),
      };
    const from = shown.current;
    const passedNow = () => Math.max(Date.now() - receivedAt, from.passed + performance.now() - from.steady);
    const timer = setTimeout(
      () => {
        setRead({ answer, passed: passedNow(), wall: Date.now() });
      },
      // Counted from the last reading: a page hidden longer than that reads the time as soon as it's back.
      Math.max(0, Math.min(TICK_MS - (passedNow() - passed), next - (start + passedNow()))),
    );
    return () => {
      clearTimeout(timer);
    };
    // `read` too: each reading sets the next one, whatever it found.
  }, [answer, start, receivedAt, passed, next, read]);
  return now;
}

const factsOf = (intent: IntentBody): RequestFacts => ({
  title: intent.product.title,
  kind: intent.product.kind,
  entryId: intent.product.entry_id,
  revision: intent.revision,
  quantity: intent.quantity,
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
export function readAgain(client: QueryClient, queryKey: readonly unknown[], queryFn: () => Promise<unknown>) {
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
  const requestNow = useServerNow(found?.server_time, intent.dataUpdatedAt, found ? [found.expires_at] : []);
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
  // The cards on the page: told to the server, so they stop being new in « Recherches ».
  useSeen(
    intentId,
    ready ? { offers: list.items.map(({ id, version }) => ({ id, version })) } : null,
    matches.dataUpdatedAt,
  );
  const state = found
    ? stateNow({ state: found.state, expiresAt: found.expires_at }, new Date(requestNow).toISOString())
    : null;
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
          setSorting(true);
        },
        onClose: () => {
          setSorting(false);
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

/** The version of the offer a decline was sent for: what « Réessayer » sends again, whatever the page
 * shows by then (T27: never a version the buyer hasn't seen). */
type Declining = { id: string; version: number };
/** What became of the last decline, and what it was for; `doubt`: nobody knows whether it arrived. */
type DeclineNotice = NonNullable<DeclineProps["notice"]> & { doubt: boolean; turn: number; sent: Declining };

const declineLost = (retry: () => void) => ({
  title: tb("manage.lostTitle"),
  body: tb("manage.lostBody"),
  retry,
  doubt: true,
});

/** What a decline's failure says, and whether trying again can do something (T54: same key). It is
 * only sent online (its buttons wait for the connection), so a try with no answer may have arrived:
 * "Action non confirmée", whose "Réessayer" sends the same key. Too many tries judge nothing: a try in
 * `doubt` stays so, its « Réessayer » held for the server's wait. */
function declineNotice(error: unknown, doubt: boolean, retry: () => void): Omit<DeclineNotice, "turn" | "sent"> {
  const failure = failureOf(error);
  switch (failure.kind) {
    case "offline":
    case "unavailable":
      return declineLost(retry);
    case "rateLimited":
      return {
        ...(doubt ? declineLost(retry) : { body: tb("manage.rateLimitedBody"), doubt: false }),
        title: tooManyTitle(failure.waitSeconds),
        ...(failure.waitSeconds === null ? {} : { wait: failure.waitSeconds }),
      };
    case "versionConflict":
      return { title: tb("manage.failedTitle"), body: tb("compare.declineChanged"), doubt: false };
    case "stateConflict":
    case "missing":
      return { title: tb("manage.failedTitle"), body: tb("compare.declineEnded"), doubt: false };
    default:
      return { title: tb("manage.failedTitle"), body: tb("manage.failedBody"), doubt: false };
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
  const [notice, setNotice] = useState<DeclineNotice | null>(null);
  const [declined, setDeclined] = useState(false);
  const turns = useRef(0);
  // The server's wait counted down; then the notice goes, or says again that the try may have arrived.
  const waitLeft = useWaitDown(notice, (ended) => {
    turns.current += 1;
    const { sent } = ended;
    const lost = ended.doubt ? { ...declineLost(() => void decline(sent, true)), turn: turns.current, sent } : null;
    setNotice((now) => (now === ended ? lost : now));
  });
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
  // A try nobody knows the end of, or a wait, stops being said once the offer, read again, is out of the
  // comparison (declined by that try, or closed meanwhile); a try in doubt also once the shop revised it,
  // since an offer declined can't be.
  const spent =
    notice !== null &&
    mine !== null &&
    (((notice.doubt || waitLeft !== null) && !mayDecline(stateAt(mine, now))) ||
      (notice.doubt && notice.sent.version !== mine.version));
  const drawn = spent ? null : notice;
  const shownNotice = drawn && waitLeft !== null ? { ...drawn, title: tooManyTitle(waitLeft), wait: waitLeft } : drawn;
  // For a screen reader: the question as it opens, each try's outcome as it comes (ux §03), and the
  // focus back on « Décliner cette offre » when the question closes.
  useAnnounce(asking ? "ask" : null, `${tb("compare.declineTitle")} ${tb("compare.declineBody")}`);
  useAnnounce(
    shownNotice ? `notice:${String(shownNotice.turn)}` : null,
    shownNotice ? `${shownNotice.title}${shownNotice.title.endsWith(".") ? "" : "."} ${shownNotice.body}` : "",
  );
  useAnnounce(declined ? "declined" : null, `${tb("compare.declinedTitle")}. ${tb("compare.declinedBody")}`);
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  // While the question shows in its sheet (src/ui/Sheet.tsx), Android's back closes the sheet and the
  // focus goes back to « Décliner cette offre » as it closes; iOS's swipe back is off.
  const toCompare = () => {
    router.dismissTo({ pathname: "/recherches/[id]/offres", params: { id: intentId } });
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else toCompare();
  };
  const toRequest = () => {
    if (intentId === "") router.dismissTo("/recherches");
    else router.dismissTo({ pathname: "/recherches/[id]", params: { id: intentId } });
  };
  // F29: from an offer not there, the top bar's back and Android's lead to the request, as its dock.
  const missing = !(mine && found) && gone !== null;
  useAndroidBack(missing ? toRequest : null);
  const retry = () => {
    readAgain(client, keys.intent(intentId), intentQuery(send, intentId));
    readAgain(client, keys.theirOffer(offerId), theirOfferQuery(send, offerId));
  };

  /** Declines `sent`; `doubt` when the same decline went before and nobody knows its end. */
  async function decline(sent: Declining, doubt: boolean) {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const answer = await declineOffer(
        send,
        command.key(`decline ${sent.id} ${String(sent.version)}`),
        sent.id,
        sent.version,
      );
      command.settle();
      client.setQueryData<Fetched<OneOffer | null>>(keys.theirOffer(offerId), { data: answer.data, at: answer.at });
      setAsking(false);
      setDeclined(true);
      void client.invalidateQueries({ queryKey: keys.matchesOf(intentId) });
    } catch (error) {
      command.settle(error);
      turns.current += 1;
      setNotice({ ...declineNotice(error, doubt, () => void decline(sent, true)), turn: turns.current, sent });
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

  const sound = useSound();
  const reportOf = useDetailsReport(mine?.details ? [mine.details.id] : [], {
    next: "/recherches",
    onRefused: () => void offer.refetch(),
  });
  const says = shopSays(mine?.details, {
    shop: mine ? place(mine) : "",
    sound,
    hear: (id) => hearDetails(send, id),
    reportOf,
  });
  const checked = mine ? checkedVersions.data[mine.id] === mine.version : false;
  const ready = mine && found ? { offer: mine, request: factsOf(found) } : null;
  // The offer on the page, at its version: no longer new in « Recherches ».
  useSeen(
    intentId,
    ready ? { offers: [{ id: ready.offer.id, version: ready.offer.version }] } : null,
    offer.dataUpdatedAt,
  );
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
        onBack={missing ? toRequest : back}
        backLabel={missing ? tb("compare.back") : tb("compare.backOffers")}
        offer={ready?.offer ?? null}
        request={ready?.request ?? null}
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
            // A wait still running, or a try nobody knows the end of, stays said with the question.
            if (!shownNotice?.doubt && shownNotice?.wait === undefined) setNotice(null);
            setAsking(true);
          },
          onConfirm: () => {
            // Held while offline and while the server's wait runs (its button waits too): a press that
            // gets through anyway sends nothing.
            if (!online || !mine || shownNotice?.wait) return;
            void decline({ id: mine.id, version: mine.version }, Boolean(shownNotice?.doubt));
          },
          onCancel: () => {
            setAsking(false);
          },
        }}
        onOthers={toCompare}
        onRequest={toRequest}
        onAsk={
          mine && (mine.threadId !== null || !isHistory(stateAt(mine, now)))
            ? () => {
                router.push({ pathname: "/recherches/[id]/conversation", params: { id: intentId, offre: offerId } });
              }
            : undefined
        }
        onShop={toShop(router, mine?.storefrontId)}
        says={says}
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
