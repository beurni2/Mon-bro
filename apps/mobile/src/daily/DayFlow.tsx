// B10 and B11's flows, and the zones added to the comparison (Stage 3, slice 4a; ux §08; spec §6; cat §9;
// docs/plans/stage-3-app-compare.md; src/screens/Daily.tsx draws them).
// - Public reads, the same for a guest and a buyer (T19), each only while its page is in front, and again
//   when it comes back;
//   kept on the phone for reading offline, with when and « Ces prix ont pu expirer. » (T52).
// - What's typed shortens the list on the phone and goes nowhere, unless the buyer proposes that product
//   to the catalog team (src/requests/SuggestFlow.tsx).
// - A price leaves at its last instant by the server's clock, and the count and the range with it (T1,
//   T2); the page then reads the server again, which may have the price confirmed since.
// - A pack merged into another opens that one (T64); one Le Prix du Jour doesn't follow shows no price
//   (CAT-07).
// - Nothing here reads or writes Trouve-moi ça's draft, its search or its session (T66).
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { dayPacksQuery, dayPricesQuery } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { zonesQuery } from "../api/profile.ts";
import type { Fetched } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { failureOf } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { toShop } from "../requests/open.ts";
import { refreshedOf } from "../requests/pickupWords.ts";
import { DayList, DayPrices, type DayStale, type DayStopped } from "../screens/Daily.tsx";
import { ZonesForm } from "../screens/Publish.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { counts, findPacks, packViewOf, pricesViewOf } from "./dayWords.ts";
import { useDayZones, type DayZones } from "./zones.tsx";

const LIST = "/prix-du-jour";

/** The most packs drawn at once; typing finds the others. */
const MOST_SHOWN = 50;

type Read<T> = {
  data: Fetched<T> | undefined;
  error: unknown;
  fetchStatus: string;
};

const cut = (query: Read<unknown>, online: boolean) =>
  !online || query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");
const unread = (query: Read<unknown>) => query.error !== null && query.fetchStatus !== "fetching";

/** Why there's nothing to show yet; null once there is. */
function stoppedOf(
  zones: DayZones,
  query: Read<unknown>,
  { online, retry, onZones }: { online: boolean; retry: () => void; onZones: () => void },
): DayStopped | null {
  if (zones.kind === "loading") return { kind: "loading" };
  if (zones.kind === "none") return { kind: "noZones", onZones };
  if (zones.kind !== "ready") return { kind: zones.kind, onRetry: zones.retry };
  if (query.data) return null;
  if (cut(query, online)) return { kind: "offline", onRetry: retry };
  return unread(query) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
}

/** The page shown is an older read: the phone is offline, or the read again failed. */
function staleOf(query: Read<unknown>, serverTime: string, online: boolean, retry: () => void): DayStale | null {
  const offline = cut(query, online);
  if (!offline && !unread(query)) return null;
  return {
    reason: offline ? "offline" : "failed",
    refreshedAt: refreshedOf(query.data?.at ?? serverTime),
    onRetry: retry,
  };
}

const readNow = (client: QueryClient, key: string) =>
  client.refetchQueries(
    { queryKey: JSON.parse(key) as unknown[], exact: true, type: "active" },
    { cancelRefetch: false },
  );

/** Reads the page again when it comes back into view, and when a price it shows ends (`over`: how many
 * have since the read), once for each; never while another page is over it. */
function useReadAgain(client: QueryClient, queryKey: readonly unknown[], over: number, focused: boolean) {
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (focused) void readNow(client, key);
  }, [client, focused, key]);
  useEffect(() => {
    if (focused && over > 0) void readNow(client, key);
  }, [client, focused, key, over]);
}

/** B10 · Le Prix du Jour. */
export function DayListScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const zones = useDayZones();
  const { session } = useSession();
  const [words, setWords] = useState("");
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const queryKey = keys.dailyPacks(zoneIds);
  const focused = useIsFocused();
  const packs = useQuery({ queryKey, queryFn: dayPacksQuery(send, zoneIds), enabled: focused && zoneIds !== "" });
  const list = zoneIds === "" ? undefined : packs.data?.data;
  const now = useServerNow(
    list?.serverTime,
    packs.dataUpdatedAt,
    (list?.items ?? []).flatMap((one) => (one.lowest ? [one.lowest.expiresAt] : [])),
  );
  useReadAgain(
    client,
    queryKey,
    (list?.items ?? []).filter((one) => one.lowest && !counts(one.lowest, now)).length,
    focused,
  );
  const retry = () => {
    readAgain(client, queryKey, dayPacksQuery(send, zoneIds));
  };
  const toZones = () => {
    router.push("/prix-du-jour/zones");
  };
  const found = list ? findPacks(list.items, words) : null;
  const said =
    !found || list?.items.length === 0 ? null : found.otherFormats ? "other" : found.packs.length ? null : "none";
  useAnnounce(said, said === "other" ? tb("daily.otherFormats") : `${tb("daily.noMatch")}. ${tb("daily.noMatchBody")}`);
  return (
    <DayList
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/accueil");
      }}
      zones={zones.kind === "ready" ? zones.all.map((zone) => zone.name) : []}
      words={words}
      onWords={setWords}
      packs={found?.packs.slice(0, MOST_SHOWN).map((one) => packViewOf(one, now)) ?? null}
      otherFormats={found?.otherFormats ?? false}
      capped={found && found.packs.length > MOST_SHOWN ? tb("daily.capped", { count: MOST_SHOWN }) : null}
      followed={(list?.items.length ?? 0) > 0}
      stopped={stoppedOf(zones, packs, {
        online,
        retry,
        onZones: () => {
          router.push("/mes-zones");
        },
      })}
      stale={list ? staleOf(packs, list.serverTime, online, retry) : null}
      onOpen={(id) => {
        router.push({ pathname: "/prix-du-jour/[id]", params: { id } });
      }}
      onWiden={zones.kind === "ready" && zones.extra.length > 0 ? toZones : null}
      onPropose={
        session.status === "signedIn"
          ? () => {
              // A second quick press finds it open.
              router.navigate({ pathname: "/proposer-un-produit", params: { nom: words.trim() } });
            }
          : null
      }
    />
  );
}

/** B11 · One pack's prices in the zones. */
export function DayPricesScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const params = useLocalSearchParams<{ id?: string }>();
  const variantId = typeof params.id === "string" ? params.id : "";
  const zones = useDayZones();
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const queryKey = keys.dailyPrices(variantId, zoneIds);
  const focused = useIsFocused();
  const prices = useQuery({
    queryKey,
    queryFn: dayPricesQuery(send, variantId, zoneIds),
    enabled: focused && zoneIds !== "" && variantId !== "",
  });
  const read = zoneIds === "" ? undefined : prices.data?.data;
  const now = useServerNow(
    read?.serverTime,
    prices.dataUpdatedAt,
    (read?.prices ?? []).map((one) => one.expiresAt),
  );
  const view = read?.followed ? pricesViewOf(read, now) : null;
  useReadAgain(client, queryKey, view?.over ?? 0, focused);
  // A price that left is said, with what's left (T51).
  useAnnounce(
    view && view.over > 0 ? `over-${String(view.over)}` : null,
    view?.summary?.spoken ?? tb("daily.noneHere"),
  );
  const retry = () => {
    readAgain(client, queryKey, dayPricesQuery(send, variantId, zoneIds));
  };
  const toList = () => {
    router.dismissTo(LIST);
  };
  if (read?.mergedInto && read.mergedInto !== variantId)
    return <Redirect href={{ pathname: "/prix-du-jour/[id]", params: { id: read.mergedInto } }} />;
  const notFollowed = variantId === "" || read === null || read?.followed === false;
  return (
    <DayPrices
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(LIST);
      }}
      zones={zones.kind === "ready" ? zones.all.map((zone) => zone.name) : []}
      view={view}
      stopped={
        notFollowed
          ? { kind: "notFollowed", onOthers: toList }
          : stoppedOf(zones, prices, {
              online,
              retry,
              onZones: () => {
                router.push("/mes-zones");
              },
            })
      }
      stale={read && view ? staleOf(prices, read.serverTime, online, retry) : null}
      onShop={(publicId) => {
        toShop(router, publicId)?.();
      }}
      onWiden={
        zones.kind === "ready" && !notFollowed && (view?.prices.length === 0 || zones.extra.length > 0)
          ? () => {
              router.push("/prix-du-jour/zones");
            }
          : null
      }
    />
  );
}

/** « Élargir mes zones »: Mes zones ticked and fixed, and the city's others to add for this visit (T17). */
export function DayZonesScreen() {
  const router = useRouter();
  const send = useApi();
  const zones = useDayZones();
  const [search, setSearch] = useState("");
  const city = zones.kind === "ready" ? zones.city : null;
  const others = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(LIST);
  };
  if (zones.kind === "loading") return null;
  // Nothing to add to: B10 says what's missing.
  if (zones.kind !== "ready") return <Redirect href={LIST} />;
  return (
    <ZonesForm
      header={{ title: tb("daily.title"), back: tb("daily.back") }}
      onBack={back}
      defaults={zones.defaults}
      extra={zones.extra}
      added={{
        title: tb("daily.added"),
        note: tb(zones.extra.length === 1 ? "daily.addedNote" : "daily.addedNoteMany"),
      }}
      others={
        others.data
          ? others.data.data.items
              .filter((zone) => !zones.defaults.some((own) => own.id === zone.id))
              .map((zone) => ({ id: zone.id, name: zone.name }))
          : null
      }
      othersStopped={others.error !== null && others.fetchStatus !== "fetching"}
      onToggle={zones.toggle}
      search={search}
      onSearch={setSearch}
    />
  );
}
