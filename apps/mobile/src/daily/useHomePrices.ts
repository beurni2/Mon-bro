// Accueil's « Le Prix du Jour » (B04 / Prix du Jour; Stage 3, slice 4b; T53; docs/plans/stage-3-elsewhere.md;
// src/screens/HomePrices.tsx draws it): the first two packs with a price in Mes zones, or in a guest's zones
// kept on the phone (T19), and the way to them all.
// - Two packs and no more are read, only while Accueil is in front, and again when a price it shows ends
//   (T1, T2). They're kept on the phone for reading offline (T52).
// - Accueil never waits for them, and a read that fails says so in their place alone, with « Réessayer ».
// - « Aucun prix récent » is said from an answer, never from an old copy (src/daily/read.ts).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { homePacksQuery, MOST_ZONES, zonesKey } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import type { HomePricesProps } from "../screens/HomePrices.tsx";
import { counts, homePackViewOf } from "./dayWords.ts";
import { cut, noneIsKnown, unread, useReadAtEnd } from "./read.ts";
import { useMyZones } from "./zones.tsx";

export function useHomePrices(): HomePricesProps & { onRetry: () => void } {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const zones = useMyZones();
  const zoneIds = zones.kind === "ready" ? zonesKey(zones.defaults.slice(0, MOST_ZONES).map((zone) => zone.id)) : "";
  const queryKey = keys.dailyHome(zoneIds);
  const queryFn = homePacksQuery(send, zoneIds);
  const packs = useQuery({ queryKey, queryFn, enabled: focused && zoneIds !== "" });
  const read = zoneIds === "" ? undefined : packs.data?.data;
  const priced = (read?.items ?? []).filter((one) => one.lowest !== null);
  const now = useServerNow(
    read?.serverTime,
    packs.dataUpdatedAt,
    priced.flatMap((one) => (one.lowest ? [one.lowest.expiresAt] : [])),
  );
  useReadAtEnd(client, queryKey, priced.filter((one) => one.lowest && !counts(one.lowest, now)).length, focused);
  const older = cut(packs, online) || unread(packs);
  const said = (): HomePricesProps["said"] => {
    if (zones.kind === "none") return { kind: "noZones" };
    if (zones.kind === "offline" || zones.kind === "failed") return { kind: "failed" };
    if (zones.kind === "loading") return { kind: "loading" };
    if (read && priced.length > 0)
      return { kind: "packs", packs: priced.map((one) => homePackViewOf(one, now)), older };
    if (read && noneIsKnown(packs, online, now - Date.parse(read.serverTime))) return { kind: "none" };
    return { kind: older ? "failed" : "loading" };
  };
  return {
    said: said(),
    onRetry: () => {
      if (zones.kind === "offline" || zones.kind === "failed") zones.retry();
      else if (zones.kind === "ready") readAgain(client, queryKey, queryFn);
    },
    onCompare: () => {
      router.push("/prix-du-jour");
    },
    onOpen: (id) => {
      router.push({ pathname: "/prix-du-jour/[id]", params: { id } });
    },
    onZones: () => {
      router.push("/mes-zones");
    },
  };
}
