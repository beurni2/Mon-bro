// B31's flow (slice 9; docs/plans/stage-2-app-storefront.md; src/screens/Shop.tsx draws it).
// A branch's public page, by its public id, for anyone: a guest reads it too, and it asks for no
// session. The page and its reviews are two reads (`getPublicStorefront`, `listStorefrontReviews`),
// each again when the page opens, in memory only (src/api/keys.ts `shop`): the reviews failing leave
// the page, and say so in their place. NOT_FOUND reads as gone, an unknown id and a branch not
// published alike (T7, T16). Read, then offline or a failed read again: the page as last read, with
// when (T49, T52). Closed today is the server's clock against the shop's hours (T1, T4), moved on
// while the page is open.
// Its prices of the day (Stage 3, slice 4b) come with the page: each leaves at its last instant by the
// server's clock (T1, T2), and its card, « Comparer », opens that pack in Le Prix du Jour, in the buyer's own zones.
// Its Plans d'offre (Stage 6, slice 11) come with it too, a section apart (T66): each opens its own page, and leaves at
// its end. Others pay meanwhile, so while there's one the page is read again as a plan's is.
// Its heart keeps the branch in Favoris (Stage 3, slice 9; src/saved/SavedFlow.tsx).
// « Changer de succursale » opens another branch over this one, naming the branch it came from (`de`),
// so Android's Back leads there (F57's note), and choosing the branch under this one goes back to it.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { categoriesQuery } from "../api/profile.ts";
import { shopQuery, shopReviewsQuery } from "../api/storefront.ts";
import { useReadAtEnd } from "../daily/read.ts";
import { agedOf, FOLLOW_MS } from "../plans/follow.ts";
import { endsOfPlan, pastOfPlan } from "../plans/planWords.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { ShopPage, type ShopReviewsProps } from "../screens/Shop.tsx";
import { useHeart } from "../saved/SavedFlow.tsx";
import { useServerNow } from "./CompareFlow.tsx";
import { refreshedOf } from "./pickupWords.ts";
import { categoryLine, newestLine, reviewViewOf, shopViewOf } from "./shopWords.ts";

export function ShopPageScreen() {
  // A new account signed in from the heart is asked its preferences, as from a pack's page.
  usePreferencesGate();
  const router = useRouter();
  const navigation = useNavigation();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ id?: string; de?: string }>();
  const publicId = typeof params.id === "string" ? params.id : "";
  const changed = typeof params.de === "string";
  const page = useQuery({
    queryKey: keys.shop(publicId),
    queryFn: shopQuery(send, publicId),
    // Only while the page is in front, and again when it comes back older than half a minute: its prices
    // may have changed (« Comparer » reads them too).
    enabled: focused && publicId !== "",
    refetchOnMount: "always",
    refetchInterval: ({ state }) => (state.data?.data?.plans.length ? FOLLOW_MS : false),
  });
  const reviews = useQuery({
    queryKey: keys.shopReviews(publicId),
    queryFn: shopReviewsQuery(send, publicId),
    enabled: publicId !== "",
    refetchOnMount: "always",
  });
  const [listed, setListed] = useState(false);
  const [allPrices, setAllPrices] = useState(false);
  const [allPlans, setAllPlans] = useState(false);
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });

  const heart = useHeart({ type: "shop", id: publicId }, `/boutique/${publicId}`);

  const shop = page.data?.data ?? null;
  const gone = publicId === "" || page.data?.data === null;
  const readAt = shop?.serverTime ?? "";
  const plans = shop?.plans ?? [];
  const now = useServerNow(shop?.serverTime, page.dataUpdatedAt, [
    ...(shop?.prices ?? []).map((one) => one.expiresAt),
    ...plans.flatMap((one) => endsOfPlan(one, readAt)),
  ]);
  const view = shop && !gone ? shopViewOf(shop, now) : null;
  // A price of the day past its last instant, or a plan past its end, leaves the page, which then reads the server
  // again (T1, T2).
  const over =
    view && shop
      ? shop.prices.length - view.prices.length + plans.reduce((sum, one) => sum + pastOfPlan(one, readAt, now), 0)
      : 0;
  useReadAtEnd(client, keys.shop(publicId), over, focused);
  const offline = !online || page.fetchStatus === "paused";
  const unread = page.error !== null && page.fetchStatus !== "fetching";
  /** The page under this one. */
  const under = () => {
    const stack = navigation.getState();
    return stack?.routes[stack.index - 1];
  };
  const retry = () => {
    void page.refetch();
    void reviews.refetch();
  };

  // Its plans' prices move as others pay: with one, the page says its age as a plan's own page does (T52).
  const aged = shop && plans.length > 0 ? agedOf(page, readAt, now, online, retry) : null;
  const old =
    shop && (offline || unread)
      ? {
          reason: offline ? ("offline" as const) : ("failed" as const),
          refreshedAt: refreshedOf(page.data?.at ?? shop.serverTime),
          onRetry: retry,
        }
      : null;

  const read = reviews.data?.data;
  const reviewsProps: ShopReviewsProps = read
    ? { kind: "read", items: read.items.map(reviewViewOf), newest: newestLine(read) }
    : // Paused without a connection, failed, or answered as not there while the page is.
      offline || read === null || (reviews.error !== null && reviews.fetchStatus !== "fetching")
      ? {
          kind: "failed",
          onRetry: () => {
            void reviews.refetch();
          },
        }
      : { kind: "loading" };

  return (
    <ShopPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/accueil");
      }}
      view={view}
      prices={{
        all: allPrices,
        onAll: () => {
          setAllPrices(true);
        },
        onCompare: (id) => {
          // Back to that pack's comparison when this page was opened from it, with the zones added there.
          const day = under();
          const pack = day?.name === "prix-du-jour" ? day.state?.routes.at(-1) : undefined;
          if (pack?.name === "[id]" && (pack.params as { id?: unknown } | undefined)?.id === id) router.back();
          else router.push({ pathname: "/prix-du-jour/[id]", params: { id } });
        },
      }}
      plans={{
        all: allPlans,
        onAll: () => {
          setAllPlans(true);
        },
        onOpen: (id) => {
          router.push({ pathname: "/plans-d-offre/[id]", params: { id } });
        },
      }}
      stopped={
        gone
          ? { kind: "gone" }
          : shop
            ? null
            : offline
              ? { kind: "offline", onRetry: retry }
              : unread
                ? { kind: "failed", onRetry: retry }
                : { kind: "loading" }
      }
      stale={old ?? aged}
      heart={heart}
      changed={changed}
      categories={categoryLine(
        shop?.front.category_ids ?? [],
        new Map((categories.data?.data.items ?? []).map((one) => [one.id, one.name])),
      )}
      reviews={reviewsProps}
      branches={{
        open: listed,
        onToggle: () => {
          setListed((was) => !was);
        },
        onChoose: (chosen) => {
          setListed(false);
          // By the screen that is really under this one: `de` came with the address.
          const from = under();
          if (from?.name === "boutique/[id]" && (from.params as { id?: unknown } | undefined)?.id === chosen)
            router.back();
          else router.push({ pathname: "/boutique/[id]", params: { id: chosen, de: publicId } });
        },
      }}
    />
  );
}
