// The prices a buyer asked for (Stage 3, slice 5; B12, B08 / Prix demandés; spec §6; T2, T7, T11;
// docs/plans/stage-3-ask-price.md; src/screens/Asked.tsx draws them), and the line that leads to them from
// Recherches and Accueil.
// - Signed in only, each read while its page is in front and again when it comes back; in memory only, with
//   the private answers (T11, T14).
// - An answer leaves at its last instant by the server's clock, and the page reads the server again (T2).
// - Another buyer's request, or none, reads the same (T7).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { askedCountQuery, askedListQuery, askedQuery } from "../api/inquiries.ts";
import { zonesKey } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { toShop } from "../requests/open.ts";
import { AskedListPage, AskedPage } from "../screens/Asked.tsx";
import type { DayStopped } from "../screens/Daily.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { answersNow, answersWords, askedNews, askedRowOf, askedViewOf, endedSince, endsOf } from "./askWords.ts";
import { cut, staleOf, unread, useReadAgain, type Read } from "./read.ts";
import { sawPrice } from "./seen.ts";
import { useDayZones } from "./zones.tsx";
import { useAsk } from "./useAsk.ts";

const LIST = "/prix-du-jour/demandes";

/** « Mes prix demandés · 1 réponse privée » (B08, B04): how many answers hold; null before any request. */
export function useAskedLine(): { line: string | null; onOpen: () => void } | null {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const focused = useIsFocused();
  const signedIn = useSession().session.status === "signedIn";
  const read = useQuery({ queryKey: keys.askedCount(), queryFn: askedCountQuery(send), enabled: focused && signedIn });
  const count = read.data?.data;
  const now = useServerNow(
    count?.serverTime,
    read.dataUpdatedAt,
    count && count.answersUntil !== null ? [count.answersUntil] : [],
  );
  const answers = count ? answersNow(count, now) : 0;
  useReadAgain(client, keys.askedCount(), answers === null ? 1 : 0, focused && signedIn);
  if (!signedIn || !count?.any) return null;
  return {
    line: answers ? answersWords(answers) : null,
    onOpen: () => {
      router.push(LIST);
    },
  };
}

function stoppedOf(query: Read<unknown>, online: boolean, retry: () => void): DayStopped | null {
  if (query.data) return null;
  if (cut(query, online)) return { kind: "offline", onRetry: retry };
  return unread(query) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
}

/** B08 · Mes prix demandés. */
export function AskedListScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const asking = useAsk();
  const queryKey = keys.askedList();
  const list = useQuery({ queryKey, queryFn: askedListQuery(send), enabled: focused && signedIn });
  const read = list.data?.data;
  const now = useServerNow(read?.serverTime, list.dataUpdatedAt, (read?.items ?? []).flatMap(endsOf));
  const over = (read?.items ?? []).filter((one) => endedSince(one, now)).length;
  useReadAgain(client, queryKey, over, focused);
  if (session.status === "guest") return <Redirect href="/recherches" />;
  const retry = () => {
    readAgain(client, queryKey, askedListQuery(send));
  };
  return (
    <AskedListPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/recherches");
      }}
      rows={read?.items.map((one) => askedRowOf(one, now)) ?? null}
      stopped={stoppedOf(list, online, retry)}
      stale={read ? staleOf(list, read.serverTime, online, retry) : null}
      onOpen={(id) => {
        router.push({ pathname: "/prix-du-jour/demandes/[id]", params: { id } });
      }}
      againOf={(id) => {
        const one = read?.items.find((item) => item.id === id);
        return asking.actionFor(
          id,
          () => {
            if (one) void asking.ask(id, one.entry.id, zonesKey(one.zones.map((zone) => zone.id)));
          },
          () => {
            if (one) router.push({ pathname: "/prix-du-jour/[id]", params: { id: one.entry.id } });
          },
        );
      }}
    />
  );
}

/** B12 · Prix demandé. */
export function AskedScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const zones = useDayZones();
  const asking = useAsk();
  const queryKey = keys.askedOne(id);
  const one = useQuery({ queryKey, queryFn: askedQuery(send, id), enabled: focused && signedIn && id !== "" });
  const read = one.data?.data;
  const now = useServerNow(
    read?.serverTime,
    one.dataUpdatedAt,
    read
      ? [
          read.expiresAt,
          ...read.answers.map((answer) => answer.expiresAt),
          ...(read.lowest ? [read.lowest.expiresAt] : []),
        ]
      : [],
  );
  const view = read ? askedViewOf(read, now) : null;
  useReadAgain(client, queryKey, view?.over ?? 0, focused);
  // What changes in front of the buyer is said: an answer that came or left, a request over without one (T51).
  const stands = view && view.stands !== "unknown" ? `${id} ${String(view.answers.length)} ${view.stands ?? ""}` : null;
  const [first, setFirst] = useState<string | null>(null);
  if (stands !== null && first?.split(" ")[0] !== id) setFirst(stands);
  useAnnounce(stands === first ? null : stands, view ? askedNews(view) : undefined, focused);
  if (session.status === "guest") return <Redirect href="/recherches" />;
  const retry = () => {
    readAgain(client, queryKey, askedQuery(send, id));
  };
  const stale = read ? staleOf(one, read.serverTime, online, retry) : null;
  return (
    <AskedPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/recherches");
      }}
      view={view}
      stopped={
        id === "" || read === null
          ? { kind: "gone" }
          : view?.stands === "unknown" && !stale
            ? { kind: "loading" }
            : stoppedOf(one, online, retry)
      }
      stale={stale}
      again={asking.actionFor(
        id,
        () => {
          if (!read) return;
          void asking.ask(id, read.entry.id, zonesKey(read.zones.map((zone) => zone.id))).then((made) => {
            // A new request, once the last one's time was over: its own page, in this one's place.
            if (made && made.id !== id) router.setParams({ id: made.id });
          });
        },
        () => {
          if (read) router.push({ pathname: "/prix-du-jour/[id]", params: { id: read.entry.id } });
        },
      )}
      onShop={(publicId) => {
        toShop(router, publicId)?.();
      }}
      onReserve={
        online
          ? (answerId) => {
              const answer = read?.answers.find((one) => one.id === answerId);
              if (!answer) return;
              sawPrice(answer.id, answer.amount);
              // The review reads the answer again (src/daily/ReservePriceFlow.tsx).
              router.push({
                pathname: "/prix-du-jour/demandes/[id]/reserver",
                params: { id, reponse: answerId },
              });
            }
          : null
      }
      onPrices={() => {
        if (!read) return;
        // The prices there are those of the zones asked in: the ones that aren't in Mes zones are added for
        // this visit alone (T17).
        if (zones.kind === "ready") zones.add(read.zones);
        router.push({ pathname: "/prix-du-jour/[id]", params: { id: read.entry.id } });
      }}
    />
  );
}
