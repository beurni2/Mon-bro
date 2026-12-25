// B10 and B11's flows, and the zones added to the comparison (Stage 3, slice 4a; ux §08; spec §6; cat §9;
// docs/plans/stage-3-app-compare.md; src/screens/Daily.tsx draws them).
// - Public reads, the same for a guest and a buyer (T19), each only while its page is in front, and again
//   when it comes back;
//   kept on the phone for reading offline, with when and « Ces prix ont pu expirer. » (T52).
// - What's typed shortens the list on the phone and goes nowhere, unless the buyer proposes that product
//   to the catalog team (src/requests/SuggestFlow.tsx).
// - A price leaves at its last instant by the server's clock, and the count and the range with it (T1,
//   T2); the page then reads the server again, which may have the price confirmed since.
// - « Créer une alerte de prix » under the prices, or « Voir mon alerte » once the buyer has one for the pack
//   (slice 8; src/daily/AlertFlow.tsx).
// - Without a price, « Demander le prix » (slice 5; src/daily/useAsk.ts): a signed-in buyer reads how many
//   shops it would reach and what was already sent; a guest signs in first and comes back to the same pack
//   and zones (T19). The private answers are on their own page (src/daily/AskFlow.tsx), one line away.
// - A pack merged into another opens that one (T64); one Le Prix du Jour doesn't follow shows no price
//   (CAT-07).
// - Nothing here reads or writes Trouve-moi ça's draft, its search or its session (T66).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { dayPacksQuery, dayPricesQuery, zonesKey } from "../api/daily.ts";
import { askedPackQuery, askedShopsQuery } from "../api/inquiries.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { zonesQuery } from "../api/profile.ts";
import { tb } from "../copy/index.ts";
import { newAlert, priceReview } from "../nav/destination.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { toShop } from "../requests/open.ts";
import { useHeart } from "../saved/SavedFlow.tsx";
import { DayList, DayPrices, type DayStopped } from "../screens/Daily.tsx";
import { ZonesForm } from "../screens/Publish.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { usePackAlert } from "./AlertFlow.tsx";
import { answersNow, answersWords, askWordsOf, endsOf, isOpen, zonesToAsk } from "./askWords.ts";
import { countHolds, endsOfPacks, findPacks, packViewOf, pastOf, pricesViewOf } from "./dayWords.ts";
import { cut, noneIsKnown, staleOf, unread, useReadAgain, type Read } from "./read.ts";
import { sawPrice } from "./seen.ts";
import { useAsk } from "./useAsk.ts";
import { carryZones, useCarriedZones, useDayZones, type DayZones } from "./zones.tsx";

const LIST = "/prix-du-jour";

/** The most packs drawn at once; typing finds the others. */
const MOST_SHOWN = 50;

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
  const now = useServerNow(list?.serverTime, packs.dataUpdatedAt, endsOfPacks(list?.items ?? []));
  useReadAgain(client, queryKey, pastOf(list?.items ?? [], now), focused);
  const retry = () => {
    readAgain(client, queryKey, dayPacksQuery(send, zoneIds));
  };
  const toZones = () => {
    router.push("/prix-du-jour/zones");
  };
  const noneKnown = noneIsKnown(packs, online, now - Date.parse(list?.serverTime ?? ""));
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
      packs={found?.packs.slice(0, MOST_SHOWN).map((one) => packViewOf(one, now, noneKnown)) ?? null}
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

/** « Demander le prix » on a pack's page: what was asked for it already, how many shops a press would reach
 * (`priceless`: the page has no price to show), and the way to its private answers. */
function useAskHere(variantId: string, zones: DayZones, priceless: boolean) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const asking = useAsk({ countsShops: true });
  const mine = useQuery({
    queryKey: keys.askedPack(variantId),
    queryFn: askedPackQuery(send, variantId),
    enabled: focused && signedIn && variantId !== "",
  });
  const asked = signedIn ? (mine.data?.data.asked ?? null) : null;
  const now = useServerNow(mine.data?.data.serverTime, mine.dataUpdatedAt, asked ? endsOf(asked) : []);
  const all = zones.kind === "ready" ? zones.all : [];
  const left = zonesKey(zonesToAsk(all, asked, now).map((zone) => zone.id));
  // Its time over since it was read: whether a shop answered meanwhile needs a new read (T2).
  const ended = asked?.state === "open" && !isOpen(asked, now);
  const answers = asked ? answersNow(asked, now) : 0;
  useReadAgain(client, keys.askedPack(variantId), ended || answers === null ? 1 : 0, focused && signedIn);
  // The zones left to ask in depend on what was asked, and the words on how many shops are there: both are
  // waited for, but a first try that fails holds nobody back.
  const tried = (query: { failureCount: number } & Read<unknown>) => query.failureCount > 0 || cut(query, online);
  const known = !signedIn || (mine.data !== undefined && !ended) || tried(mine);
  const count = useQuery({
    queryKey: keys.askedShops(variantId, left),
    queryFn: askedShopsQuery(send, variantId, left),
    enabled: priceless && signedIn && known && left !== "",
  });
  const shops = count.data?.data.shops ?? (!signedIn || (known && tried(count)) ? null : undefined);
  useCarriedZones(focused, signedIn);
  const press = () => {
    if (signedIn) void asking.ask(variantId, variantId, left);
    else {
      // Those of this comparison, whatever Mes zones the account has.
      carryZones(all);
      router.push({ pathname: "/connexion", params: { next: `/prix-du-jour/${variantId}` } });
    }
  };
  return {
    answers:
      asked && answers
        ? {
            line: answersWords(answers),
            onOpen: () => {
              router.push({ pathname: "/prix-du-jour/demandes/[id]", params: { id: asked.id } });
            },
          }
        : null,
    ask: { words: askWordsOf(all, known ? asked : null, shops, now), action: asking.actionFor(variantId, press) },
  };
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
  const now = useServerNow(read?.serverTime, prices.dataUpdatedAt, [
    ...(read?.prices ?? []).map((one) => one.expiresAt),
    ...(read?.shopsUntil ? [read.shopsUntil] : []),
  ]);
  const view = read?.followed ? pricesViewOf(read, now) : null;
  const asking = useAskHere(variantId, zones, focused && view?.prices.length === 0);
  useReadAgain(client, queryKey, (view?.over ?? 0) + Number(read ? !countHolds(read, now) : false), focused);
  const retry = () => {
    readAgain(client, queryKey, dayPricesQuery(send, variantId, zoneIds));
  };
  const toList = () => {
    router.dismissTo(LIST);
  };
  const { session } = useSession();
  // The review reads the price again (src/daily/ReservePriceFlow.tsx); a guest signs in first and lands on
  // it, with the zones of this comparison (T19).
  const reserve = (priceId: string) => {
    const price = read?.prices.find((one) => one.id === priceId);
    if (!price) return;
    sawPrice(price.id, price.amount);
    const review = priceReview(variantId, price.id);
    if (session.status === "signedIn") router.push(review);
    else {
      if (zones.kind === "ready") carryZones(zones.all);
      router.push({ pathname: "/connexion", params: { next: review } });
    }
  };
  // One alert a pack: the buyer's own once there is one. A guest signs in first and lands on the form (T19).
  const ownAlert = usePackAlert(variantId);
  const toAlert = () => {
    if (ownAlert) router.push({ pathname: "/prix-du-jour/alertes/[id]", params: { id: ownAlert } });
    else if (session.status === "signedIn") router.push(newAlert(variantId));
    else {
      if (zones.kind === "ready") carryZones(zones.all);
      router.push({ pathname: "/connexion", params: { next: newAlert(variantId) } });
    }
  };
  const heart = useHeart({ type: "pack", id: variantId }, `/prix-du-jour/${variantId}`, () => {
    if (zones.kind === "ready") carryZones(zones.all);
  });
  const notFollowed = variantId === "" || read === null || read?.followed === false;
  const stale = read && view ? staleOf(prices, read.serverTime, online, retry) : null;
  // No price left in what was read, and too old a copy to say there's none.
  const unknown = view?.prices.length === 0 && !noneIsKnown(prices, online, now - Date.parse(read?.serverTime ?? ""));
  // A price that left is said, with what's left (T51); not from under another page.
  useAnnounce(
    view && view.over > 0 ? `over-${String(view.over)}` : null,
    view?.summary?.spoken ?? tb(unknown ? "daily.outdated" : "daily.noneHere"),
    focused,
  );
  if (read?.mergedInto && read.mergedInto !== variantId)
    return <Redirect href={{ pathname: "/prix-du-jour/[id]", params: { id: read.mergedInto } }} />;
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
          : unknown && !stale
            ? { kind: "loading" }
            : stoppedOf(zones, prices, {
                online,
                retry,
                onZones: () => {
                  router.push("/mes-zones");
                },
              })
      }
      stale={stale}
      unknown={unknown}
      answers={view ? asking.answers : null}
      ask={view && view.prices.length === 0 && !unknown ? asking.ask : null}
      onShop={(publicId) => {
        toShop(router, publicId)?.();
      }}
      onReserve={online ? reserve : null}
      heart={heart}
      alert={
        view && (ownAlert || (ownAlert === null && view.prices.length > 0))
          ? { own: Boolean(ownAlert), onOpen: toAlert }
          : null
      }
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
