// « Mes boutiques » (ADR-100; docs/plans/stage-6-app-mes-boutiques.md; src/screens/MyShops.tsx draws it), for the signed-in buyer
// alone, in memory only (src/api/keys.ts): the shops followed, and what changed there these last days, as the server lists it
// (`listMyShopNews`), a page at a time. Accueil's own section reads the same shops.
// - What changed is read again each time the page comes back in front, never by a message: nobody is written to (T62).
// - A price leaves the list at its last instant by the server's clock (T1, T2).
// - A shop that is no longer followed leaves both views at once.
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { recordVisit, shopNewsQuery } from "../api/shops.ts";
import { counts } from "../daily/dayWords.ts";
import { cut, staleOf, stoppedOf, unread, useReadAgain } from "../daily/read.ts";
import { sawPrice } from "../daily/seen.ts";
import { shopProduct } from "../nav/destination.ts";
import { failureOf } from "../prefs/save.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { atShop, toPrices } from "../requests/open.ts";
import type { HomeShopsProps } from "../screens/HomeShops.tsx";
import { MyShopsPage, type MyShopsView } from "../screens/MyShops.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useFollowing, type FollowedShop } from "./following.ts";
import { endsOfNews, newsViewOf, type NewsView } from "./newsWords.ts";
import { shopLine, type ShopRowView } from "./shopsWords.ts";

const rowOf = (shop: FollowedShop, followed: boolean | null): ShopRowView => ({
  id: shop.id,
  name: shop.name,
  line: shopLine(shop),
  photo: shop.photo,
  followed,
  closed: shop.closed,
});

export function MyShopsScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const following = useFollowing();
  const [view, setView] = useState<MyShopsView>("news");
  const { shops, query } = following;
  const some = (shops?.length ?? 0) > 0;
  const queryKey = keys.shopNews();
  const news = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => shopNewsQuery(send, pageParam)(),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.data.next,
    enabled: focused && session.status === "signedIn" && some,
  });
  const pages = news.data?.pages;
  const latest = pages?.at(0);
  const read = pages?.flatMap(({ data }) => data.items.map((one) => ({ one, readAt: data.serverTime }))) ?? [];
  // « Voir plus » came last: the time goes on from its answer, never back to the first page's (T1).
  const now = useServerNow(
    pages?.at(-1)?.data.serverTime,
    news.dataUpdatedAt,
    read.flatMap(({ one, readAt }) => endsOfNews(one, readAt)),
  );
  const over = read.filter(({ one }) => one.kind !== "new_plan" && one.price && !counts(one.price, now)).length;
  // A shop followed meanwhile, on the pages over this one, brings its own; and one whose price ended may have confirmed another.
  useReadAgain(client, queryKey, over, focused);
  /** How many pages there were at the last « Voir plus »: as many still, and it has brought nothing. */
  const [asked, setAsked] = useState(0);
  if (session.status === "guest") return <Redirect href="/boutiques" />;
  // A server that doesn't tell them yet has nothing new.
  const untold = news.error !== null && !pages && failureOf(news.error).kind === "missing";
  const seen = new Set<string>();
  const items = pages
    ? read.flatMap(({ one, readAt }): NewsView[] => {
        // One that moved between two pages shows once; and one of a shop left here goes with it.
        if (seen.has(one.id) || !shops?.some(({ id }) => id === one.shop.id)) return [];
        seen.add(one.id);
        const shown = newsViewOf(one, now, readAt, shops.find(({ id }) => id === one.shop.id)?.photo ?? null);
        return shown ? [shown] : [];
      })
    : untold
      ? []
      : null;
  const again = () => {
    void news.refetch();
  };
  const readNews = { data: latest, error: news.error, fetchStatus: news.fetchStatus };
  const further = () => {
    setAsked(pages?.length ?? 0);
    void news.fetchNextPage();
  };
  // « Voir plus » that brought nothing says so in its own place, until the next try is on its way.
  const waits = asked > 0 && asked === pages?.length && cut(readNews, online);
  const nextStopped =
    !news.isFetchingNextPage && (waits || news.isFetchNextPageError)
      ? { kind: waits ? ("offline" as const) : ("failed" as const), onRetry: further }
      : null;
  const readShops = () => {
    void query.refetch();
  };
  return (
    <MyShopsPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/accueil");
      }}
      view={view}
      onView={setView}
      shops={shops?.map((one) => rowOf(one, following.followed(one.id))) ?? null}
      shopsStopped={stoppedOf(query, online, readShops)}
      shopsStale={query.data ? staleOf(query, query.data.data.serverTime, online, readShops) : null}
      news={items}
      newsStopped={untold ? null : stoppedOf(readNews, online, again)}
      // What's shown isn't older because the next ones failed; without a connection it is, and says when it was read (T52).
      newsStale={
        latest && nextStopped?.kind !== "failed" ? staleOf(readNews, latest.data.serverTime, online, again) : null
      }
      more={
        news.hasNextPage
          ? {
              busy: news.isFetchingNextPage,
              stopped: nextStopped,
              onPress: further,
            }
          : null
      }
      onNews={({ opens }) => {
        if (opens.kind === "plan") router.push({ pathname: "/plans-d-offre/[id]", params: { id: opens.id } });
        else if (opens.kind === "prices") {
          recordVisit(send, opens.publicId, "product");
          toPrices(router, opens.variantId, opens.zone);
        } else if (opens.kind === "shop") router.push({ pathname: "/boutique/[id]", params: { id: opens.publicId } });
        else {
          sawPrice(atShop(opens.publicId, opens.variantId), opens.amount);
          router.push(shopProduct(opens.publicId, opens.variantId, opens.zoneId));
        }
      }}
      notice={following.notice}
      onOpen={({ id }) => {
        router.push({ pathname: "/boutique/[id]", params: { id } });
      }}
      onFollow={following.press}
      onDiscover={() => {
        router.push("/boutiques");
      }}
      stop={following.stop}
    />
  );
}

/** Accueil's own (B04): the shops followed; following none, or a guest, the way to « Les boutiques ». Null until it's known
 * which; when it can't be, the way to « Mes boutiques », which says why. */
export function useHomeShops(): HomeShopsProps | null {
  const router = useRouter();
  const online = useOnline();
  const { session } = useSession();
  const { query, shops, followed } = useFollowing();
  const guest = session.status === "guest";
  if (!guest && !shops && (session.status !== "signedIn" || !(cut(query, online) || unread(query)))) return null;
  return {
    followed: guest ? [] : (shops?.map((one) => rowOf(one, followed(one.id))) ?? null),
    onDiscover: () => {
      router.push("/boutiques");
    },
    onAll: () => {
      router.push("/mes-boutiques");
    },
    onOpen: ({ id }) => {
      router.push({ pathname: "/boutique/[id]", params: { id } });
    },
  };
}
