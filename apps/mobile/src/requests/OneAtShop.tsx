// One product at one shop: its photo, this shop's price and when it was confirmed, the shop, what it says of the product, and
// « Réserver », which is Le Prix du Jour's reservation of that price (ADR-097). One page for the ways that lead to it: what Trouve-moi
// ça found (B05; src/requests/ListedFlow.tsx), and a shop's own products or news (ADR-100; src/shops/ShopProductFlow.tsx).
// The price is read again in its shop's own zone, and leaves at its last instant by the server's clock (T1, T2).
import { formatAmount, spokenAmount } from "@monbro/domain/format";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { dayPricesQuery, type DayPrice } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { MOST_AT_A_PRICE } from "../api/reservations.ts";
import { hearDetails } from "../api/shopDetails.ts";
import { tb } from "../copy/index.ts";
import { confirmedWhen, counts } from "../daily/dayWords.ts";
import { cut, unread, useReadAgain } from "../daily/read.ts";
import { sawPrice } from "../daily/seen.ts";
import type { Destination } from "../nav/destination.ts";
import { ListedOne, type ListedOneProps } from "../screens/Listed.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useVisit } from "../shops/visit.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { useDetailsReport } from "./detailsReport.ts";
import { movedOf, totalFor } from "./listedWords.ts";
import { toShop } from "./open.ts";
import { shopSays } from "./shopSays.ts";
import { useSound } from "./sound.ts";

export type OneAtShopProps = {
  variantId: string;
  /** The shop's zone; empty: an address that names no price at a shop. */
  zoneId: string;
  /** The one asked for, among the prices of this product in that zone. */
  pick: (price: DayPrice) => boolean;
  /** What the page it was opened from said of it, while it's read again. */
  item?: { price: DayPrice; entry: BuyerEntry; serverTime: string; at: number } | null;
  /** What it cost there, for a page that carries no more of it (src/daily/seen.ts). */
  was?: number | null;
  quantity: number;
  /** This page, where a guest who signs in to report comes back. */
  here: Destination;
  /** The review of its price. */
  reviewOf: (priceId: string) => Destination;
  header: ListedOneProps["header"];
  /** Where to go once its price is no longer there. */
  gone: { label: string; onPress: () => void };
  /** Its shop's page; opened over this one without it. */
  onShop?: (() => void) | undefined;
  /** The other shops' prices for it, this shop's zone among those compared, one line under; none without it. */
  onCompare?: ((zone: { id: string; name: string }) => void) | undefined;
  /** The shop's page it was opened from, whose « Mon audience » counts it. */
  visit?: string | undefined;
  /** What a guest carries through the sign-in: Trouve-moi ça's search. */
  onSignIn?: (() => Promise<void>) | undefined;
};

export function OneAtShop({
  variantId,
  zoneId,
  pick,
  item,
  was = null,
  quantity,
  here,
  reviewOf,
  header,
  gone,
  onShop,
  onCompare,
  visit,
  onSignIn,
}: OneAtShopProps) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const queryKey = keys.listedPrices(variantId, zoneId);
  const prices = useQuery({
    queryKey,
    queryFn: dayPricesQuery(send, variantId, zoneId),
    enabled: focused && variantId !== "" && zoneId !== "",
    refetchOnMount: "always",
  });
  const answer = prices.data?.data;
  // Answered as not there: no price of it is (T7).
  const missing = answer === null;
  const read = answer ?? undefined;
  const price = missing ? undefined : read ? read.prices.find(pick) : item?.price;
  const entry = read?.entry ?? item?.entry;
  const now = useServerNow(
    read?.serverTime ?? item?.serverTime,
    read ? prices.dataUpdatedAt : (item?.at ?? 0),
    price ? [price.expiresAt] : [],
  );
  const holds = price !== undefined && counts(price, now);
  useReadAgain(client, queryKey, read && price && !holds ? 1 : 0, focused);
  useVisit(visit ?? "", visit !== undefined && read !== undefined && holds && online, "product");
  const sound = useSound();
  /** What a shop said is gone, or changed: the page keeps saying so, and its next visit reads it again. */
  const detailsGone = () => void client.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
  const reportOf = useDetailsReport(price?.details ? [price.details.id] : [], {
    next: here,
    onSignIn: () => void onSignIn?.(),
    onRefused: () => void client.invalidateQueries({ queryKey, exact: true }),
  });
  const retry = () => void prices.refetch();
  const stopped = (): ListedOneProps["stopped"] => {
    if (variantId === "" || zoneId === "") return { kind: "gone" };
    if (price && entry && holds) return null;
    if ((missing || read) && prices.fetchStatus !== "fetching" && !unread(prices)) return { kind: "gone" };
    if (cut(prices, online)) return { kind: "offline", onRetry: retry };
    return unread(prices) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
  };
  const stopping = stopped();
  const before = item?.price.amount ?? was ?? undefined;
  return (
    <ListedOne
      header={header}
      gone={gone}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else gone.onPress();
      }}
      one={
        !stopping && price && entry
          ? {
              entry,
              amount: { text: formatAmount(price.amount), spoken: spokenAmount(price.amount) },
              total: totalFor(quantity, price.amount * quantity),
              moved: movedOf(before, price.amount),
              says: {
                text: tb("daily.confirmed", { when: confirmedWhen(price.confirmedAt, now).text }),
                spoken: tb("daily.confirmed", { when: confirmedWhen(price.confirmedAt, now).spoken }),
              },
              shop: { name: price.shop.name, zone: price.shop.zone },
              told: shopSays(price.details, {
                shop: tb("daily.place", { shop: price.shop.name, zone: price.shop.zone }),
                sound,
                hear: (id) => hearDetails(send, id, detailsGone),
                reportOf,
              }),
              reservable: price.reservable,
              // Said here, not once the next page has made it fewer (FQ115, FQ159).
              most: quantity > MOST_AT_A_PRICE ? tb("reserve.quantityMost", { most: MOST_AT_A_PRICE }) : null,
            }
          : null
      }
      stopped={stopping}
      onShop={onShop ?? (() => toShop(router, price?.shop.publicId)?.())}
      onReserve={
        online && price
          ? () => {
              // What it cost where the buyer found it: another price since is accepted before it's reserved (T27).
              sawPrice(price.id, before ?? price.amount);
              const review = reviewOf(price.id);
              if (session.status === "signedIn") {
                router.push(review);
                return;
              }
              void Promise.resolve(onSignIn?.()).then(() => {
                router.push({ pathname: "/connexion", params: { next: review } });
              });
            }
          : null
      }
      onCompare={
        onCompare && price
          ? () => {
              onCompare({ id: zoneId, name: price.shop.zone });
            }
          : undefined
      }
    />
  );
}
