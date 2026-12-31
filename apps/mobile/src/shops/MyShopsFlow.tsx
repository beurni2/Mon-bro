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
import { shopNewsQuery } from "../api/shops.ts";
import { staleOf, stoppedOf, useReadAgain } from "../daily/read.ts";
import { shopProduct } from "../nav/destination.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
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
  // A shop followed meanwhile, on the pages over this one, brings its own.
  useReadAgain(client, queryKey, 0, focused);
  const pages = news.data?.pages;
  const latest = pages?.at(0);
  const read = pages?.flatMap(({ data }) => data.items) ?? [];
  const readAt = latest?.data.serverTime ?? "";
  const now = useServerNow(
    latest?.data.serverTime,
    news.dataUpdatedAt,
    read.flatMap((one) => endsOfNews(one, readAt)),
  );
  if (session.status === "guest") return <Redirect href="/boutiques" />;
  const seen = new Set<string>();
  const items = pages
    ? read.flatMap((one): NewsView[] => {
        // One that moved between two pages shows once; and one of a shop left here goes with it.
        if (seen.has(one.id) || !shops?.some(({ id }) => id === one.shop.id)) return [];
        seen.add(one.id);
        const shown = newsViewOf(one, now, readAt);
        return shown ? [shown] : [];
      })
    : null;
  const again = () => {
    void news.refetch();
  };
  const readNews = { data: latest, error: news.error, fetchStatus: news.fetchStatus };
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
      newsStopped={stoppedOf(readNews, online, again)}
      newsStale={latest ? staleOf(readNews, readAt, online, again) : null}
      more={
        news.hasNextPage
          ? {
              busy: news.isFetchingNextPage,
              onPress: () => {
                void news.fetchNextPage();
              },
            }
          : null
      }
      onNews={({ opens }) => {
        if (opens.kind === "plan") router.push({ pathname: "/plans-d-offre/[id]", params: { id: opens.id } });
        else if (opens.kind === "ask") router.push({ pathname: "/prix-du-jour/[id]", params: { id: opens.variantId } });
        else router.push(shopProduct(opens.publicId, opens.variantId, opens.zoneId));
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

/** Accueil's own (B04): the shops followed, once they're read; before that, and following none, the way to them all. */
export function useHomeShops(): HomeShopsProps {
  const router = useRouter();
  const { shops, followed } = useFollowing();
  return {
    followed: shops?.map((one) => rowOf(one, followed(one.id))) ?? [],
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
