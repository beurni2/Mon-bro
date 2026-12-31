// Following a shop (ADR-100; docs/plans/stage-6-app-mes-boutiques.md): a favourite of the shop's own page, kept by the server
// for the signed-in buyer alone, with everything src/saved/SavedFlow.tsx does for a heart (one press, one command; T54). What
// differs is what a press does: « Suivre » follows at once, and « Suivie » asks first. A guest signs in, then finds the same shop's
// page, with its « Suivre la boutique »: nothing is followed in their place.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import { favouritesQuery, type Favourite } from "../api/saved.ts";
import { followAnyway, useHeart, useKeeping } from "../saved/SavedFlow.tsx";
import type { HeartProps } from "../screens/Heart.tsx";
import type { StopFollowingProps } from "../screens/ShopRows.tsx";
import { useSession } from "../session/SessionProvider.tsx";

export type FollowedShop = Extract<Favourite, { type: "shop" }>;

/** The sheet « Ne plus suivre … ? » over one shop. */
function useStop(onStop: (id: string) => void) {
  const [asked, setAsked] = useState<{ id: string; name: string } | null>(null);
  const close = () => {
    setAsked(null);
  };
  const props: StopFollowingProps = {
    name: asked?.name ?? null,
    onStop: () => {
      if (asked) onStop(asked.id);
      close();
    },
    onKeep: close,
  };
  return { ask: setAsked, props };
}

/** « Suivre la boutique » and « Boutique suivie » on a shop's own page (B31). */
export function useFollow(publicId: string, name: string): { follow: HeartProps | null; stop: StopFollowingProps } {
  const heart = useHeart({ type: "shop", id: publicId }, `/boutique/${publicId}`);
  const stop = useStop(() => {
    heart?.put(false);
  });
  return {
    follow: heart && {
      kept: heart.kept,
      added: heart.added,
      notice: heart.notice,
      onPress: () => {
        // The second tap of a press on its way asks nothing.
        if (heart.waiting()) return;
        if (heart.kept) stop.ask({ id: publicId, name });
        else heart.put(true);
      },
    },
    stop: stop.props,
  };
}

/** The shops followed, for the pages that list them; and « Suivre » or « Suivie » on any shop's line. */
export function useFollowing() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const focused = useIsFocused();
  const online = useOnline();
  const { session } = useSession();
  const keeping = useKeeping();
  const signedIn = session.status === "signedIn";
  const query = useQuery({
    queryKey: keys.favouriteList(),
    queryFn: favouritesQuery(send),
    enabled: focused && signedIn,
  });
  const read = query.data?.data;
  const shops: readonly FollowedShop[] | null =
    read?.items.flatMap((one) => (one.type === "shop" ? [one] : [])) ?? null;
  // Without the list, what the last press on that shop came to.
  const alone = (id: string) =>
    client.getQueryData<Fetched<Favourite | null>>(keys.favouriteOf("shop", id))?.data?.keptAs ?? null;
  const keptAs = (id: string) => (shops ? (shops.find((one) => one.id === id)?.keptAs ?? null) : alone(id));
  const change = (id: string, kept: boolean) => void keeping.put({ type: "shop", id }, keptAs(id), kept);
  const stop = useStop((id) => {
    change(id, false);
  });
  /** Whether it's followed; null while nobody knows. */
  const followed = (id: string): boolean | null => {
    if (session.status === "guest") return false;
    return signedIn && (shops || followAnyway(query, online)) ? keeping.shows({ type: "shop", id }, keptAs(id)) : null;
  };
  return {
    query,
    /** Null until they're read; those left since are out of it. */
    shops: shops?.filter((one) => one.keptAs !== null) ?? null,
    followed,
    notice: keeping.notice,
    stop: stop.props,
    press: ({ id, name }: { id: string; name: string }) => {
      if (session.status === "guest") router.push({ pathname: "/connexion", params: { next: `/boutique/${id}` } });
      // The second tap of a press on its way asks nothing.
      else if (keeping.waiting({ type: "shop", id })) return;
      else if (followed(id)) stop.ask({ id, name });
      else change(id, true);
    },
  };
}
