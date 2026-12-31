// What a buyer keeps and what they saved (Stage 3, slice 9; B26, B27; ux §15; spec §20; T2, T7, T14, T19, T45,
// T54; A12; docs/plans/stage-3-favourites-savings.md; src/screens/Saved.tsx draws it):
// - `useKeeping`: keeping a pack, and following a shop (ADR-100; src/shops/following.ts), which is the same favourite in
//   the shopper's own words.
// - `useHeart`: the heart on a pack's page (B11). It fills at once and goes back if the
//   server says otherwise. A guest signs in first and lands on the same page; nothing is kept in their place.
// - `FavouritesScreen`: all the packs as they are now; the shops are in « Mes boutiques ». One removed keeps its place, its heart empty, until the
//   list is read again, so one press undoes it.
// - `SavingsScreen`: the total proved, then each purchase with the price it's measured against.
// - `useSavedLines`: Moi's two lines, each once it holds something.
// A favourite holds nothing and asks no shop anything (A12), and none of this is kept on the phone (T14).
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useNavigation, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { changeKept, retryable, type Fetched } from "../api/query.ts";
import {
  anyFavouriteQuery,
  favouritesQuery,
  keptQuery,
  nameOf,
  removeFavourite,
  savedTotalQuery,
  saveFavourite,
  savingsQuery,
  type Favourite,
  type Favourites,
  type Keepable,
  type Kept,
} from "../api/saved.ts";
import type { Send } from "../api/session.ts";
import { tb } from "../copy/index.ts";
import { endsOfPacks, pastOf } from "../daily/dayWords.ts";
import { cut, noneIsKnown, staleOf, stoppedOf, unread, useReadAgain, type Read } from "../daily/read.ts";
import type { Destination } from "../nav/destination.ts";
import { failureOf } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import type { HeartProps } from "../screens/Heart.tsx";
import { FavouritesPage, SavingsPage } from "../screens/Saved.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { favouriteViewOf, savingViewOf, totalOf } from "./savedWords.ts";

/** The list in memory, changed where it is. */
function changeList(client: QueryClient, to: (items: Favourite[]) => Favourite[]) {
  changeKept<Favourites>(client, keys.favouriteList(), (kept) => ({
    ...kept,
    data: { ...kept.data, items: to(kept.data.items) },
  }));
}

/** What the server just said of one, on every page that shows it; each reads the server again the next time it
 * opens. */
async function putKept(client: QueryClient, what: Keepable, as: Kept | null) {
  // A read of these still out would draw it as it was over the answer; another heart's own check goes on.
  const list = client.getQueryState(keys.favouriteList());
  const behind = list !== undefined && (list.fetchStatus !== "idle" || list.error !== null);
  await Promise.all(
    [keys.favouriteList(), keys.anyFavourite(), keys.favouriteOf(what.type, what.id)].map((queryKey) =>
      client.cancelQueries({ queryKey }),
    ),
  );
  const isIt = (one: Keepable) => one.type === what.type && one.id === what.id;
  changeList(client, (items) =>
    items.some(isIt) || as === null
      ? items.map((one) => (isIt(one) ? { ...one, keptAs: as?.keptAs ?? null } : one))
      : // Kept from its own page or from « Les boutiques »: the last kept is first.
        [as, ...items],
  );
  client.setQueryData<Fetched<Kept | null>>(keys.favouriteOf(what.type, what.id), { data: as, at: null });
  // Moi's line is there from the first one, whether or not its own read goes through.
  if (as?.type === "pack") client.setQueryData<Fetched<boolean>>(keys.anyFavourite(), { data: true, at: null });
  void client.invalidateQueries({ queryKey: keys.favourites(), refetchType: "none" });
  // The list was being read again, or couldn't be: it still has to be, or an older copy would pass for the last
  // one (T2, T49).
  if (behind) void client.refetchQueries({ queryKey: keys.favouriteList(), type: "active" });
}

/** Whether it's kept, as the server says it now; undefined when it can't be read. */
async function keptNow(client: QueryClient, send: Send, what: Keepable): Promise<Kept | null | undefined> {
  const queryKey = keys.favouriteOf(what.type, what.id);
  try {
    // One sent before the press would answer for before it.
    await client.cancelQueries({ queryKey });
    const { data } = await client.query({
      queryKey,
      queryFn: keptQuery(send, what),
      networkMode: "always",
      retry: false,
      staleTime: 0,
    });
    return data;
  } catch {
    return undefined;
  }
}

/** Why a press changed nothing, or may not have. `wait`: the seconds the server holds every request for;
 * `offline`: said only while there's no connection; `gone`: it has left Mon Bro. */
type Stop = { text: string; wait?: number; offline?: true; gone?: true };

function stopOf(error: unknown, { type }: Keepable): Stop {
  const failure = failureOf(error);
  if (failure.kind === "rateLimited") {
    const text = tooManyTitle(failure.waitSeconds);
    return failure.waitSeconds === null ? { text } : { text, wait: failure.waitSeconds };
  }
  if (retryable(error)) return { text: tb("favourites.unsure") };
  if (failure.kind === "rule" && failure.code === "NOT_FOLLOWED") return { text: tb("ask.notFollowed") };
  // Its page has left Mon Bro since: trying again would change nothing (T7, T16).
  if (type === "shop" && failure.kind === "missing") return { text: tb("follow.gone"), gone: true };
  return { text: tb("favourites.failed") };
}

/** What a press came to, in the words of what it's about. */
const WORDS = {
  pack: { added: "favourites.added", removed: "favourites.removed", offline: "favourites.offline" },
  shop: { added: "follow.added", removed: "follow.removed", offline: "follow.offline" },
} as const;

/** How long « Ajouté à tes favoris, dans Moi. » stays (ux §03: transient). It's also said aloud. */
const ADDED_MS = 6000;

/** Keeping and removing, from a page's heart or the list's. */
export function useKeeping() {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const navigation = useNavigation();
  const focused = useIsFocused();
  /** The key of each save the server hasn't answered yet (T54). */
  const commands = useRef(new Map<string, string>());
  /** What each heart with a press on its way was last asked to be. */
  const wishes = useRef(new Map<string, boolean>());
  /** The same, drawn: a heart shows what's asked at once. */
  const [wanted, setWanted] = useState<Readonly<Record<string, boolean>>>({});
  const [stop, setStop] = useState<(Stop & { of: string }) | null>(null);
  /** The last one kept from here, a moment ago. */
  const [added, setAdded] = useState<string | null>(null);
  /** How many presses changed nothing: each has its words brought into view and said. */
  const [attempt, setAttempt] = useState(0);
  // Not over another page opened meanwhile: once this one is back in front.
  useAnnounce(stop ? String(attempt) : null, stop?.text, focused);
  const left = useWaitDown(stop, (ended) => {
    setStop((now) => (now === ended ? null : now));
  });
  useEffect(() => {
    if (added === null) return;
    const gone = setTimeout(() => {
      setAdded(null);
    }, ADDED_MS);
    return () => {
      clearTimeout(gone);
    };
  }, [added]);

  function say(of: string, told: Stop) {
    setStop({ of, ...told });
    setAttempt((count) => count + 1);
  }
  function wish(name: string, kept: boolean) {
    wishes.current.set(name, kept);
    setWanted((was) => ({ ...was, [name]: kept }));
  }

  /** What it's kept as once the server has answered; undefined when nobody knows. */
  async function change(what: Keepable, keptAs: string | null): Promise<Kept | null | undefined> {
    const name = nameOf(what);
    if (keptAs !== null) {
      // Kept again after this, it's another command: the last one's key would answer what it did then.
      commands.current.delete(name);
      return (await removeFavourite(send, keptAs)) ? null : keptNow(client, send, what);
    }
    const key = commands.current.get(name) ?? newCommand().key;
    commands.current.set(name, key);
    try {
      const as = await saveFavourite(send, key, what);
      commands.current.delete(name);
      return as;
    } catch (thrown) {
      if (!keepsKey(thrown)) commands.current.delete(name);
      throw thrown;
    }
  }

  /** One command, judged: what it's kept as after it; undefined when it stops there, the page saying why. */
  async function once(what: Keepable, keptAs: string | null, still: () => boolean): Promise<Kept | null | undefined> {
    const name = nameOf(what);
    const readLater = () => {
      void client.invalidateQueries({ queryKey: keys.favourites() });
    };
    try {
      // Taken off on another phone, and nobody could say whether it was kept again: it's off.
      const as = (await change(what, keptAs)) ?? null;
      if (still()) {
        await putKept(client, what, as);
        return as;
      }
      readLater();
      return undefined;
    } catch (thrown) {
      if (!still()) {
        readLater();
        return undefined;
      }
      // Refused for too many tries, nothing was done. Otherwise it may have been: what the server says stands.
      const now = failureOf(thrown).kind === "rateLimited" ? undefined : await keptNow(client, send, what);
      if (!still()) return undefined;
      if (now !== undefined) {
        await putKept(client, what, now);
        if (now !== null) commands.current.delete(name);
        if ((now !== null) === wishes.current.get(name)) return now;
      }
      say(name, stopOf(thrown, what));
      // The lists that still show it, and its own page, are read again.
      if (what.type === "shop" && failureOf(thrown).kind === "missing")
        for (const queryKey of [keys.anyShops(), keys.shop(what.id)]) void client.invalidateQueries({ queryKey });
      return undefined;
    }
  }

  /** `keptAs`: what it's kept as now, or null. */
  async function toggle(what: Keepable, keptAs: string | null) {
    const name = nameOf(what);
    const asked = wishes.current.get(name);
    // Pressed again while the first press is on its way: it turns back at once, and goes once that one ends.
    if (asked !== undefined) {
      wish(name, !asked);
      return;
    }
    if (left !== null) {
      say(name, { text: tooManyTitle(left), wait: left });
      return;
    }
    if (!online) {
      say(name, { text: tb(WORDS[what.type].offline), offline: true });
      return;
    }
    setStop(null);
    setAdded(null);
    wish(name, keptAs === null);
    const still = here();
    try {
      let as = keptAs;
      while (wishes.current.get(name) !== (as !== null)) {
        const after = await once(what, as, still);
        if (after === undefined) return;
        // Said to be gone and still in the list: nothing more is sent on its own.
        const now = after?.keptAs ?? null;
        if (now === as && wishes.current.get(name) !== (now !== null)) {
          say(name, { text: tb("favourites.failed") });
          return;
        }
        as = now;
      }
      // Not over another page opened meanwhile.
      if (navigation.isFocused())
        AccessibilityInfo.announceForAccessibility(tb(WORDS[what.type][as === null ? "removed" : "added"]));
      if (as !== null) setAdded(name);
    } finally {
      wishes.current.delete(name);
      setWanted((was) => Object.fromEntries(Object.entries(was).filter(([one]) => one !== name)));
    }
  }

  /** On its way: a press on it hasn't been answered yet. */
  const waiting = (what: Keepable) => wishes.current.has(nameOf(what));

  return {
    toggle,
    waiting,
    /** Kept or not, as asked, and never the other way round: nothing when it's so already, nor for the second tap of a
     * press on its way. */
    put: async (what: Keepable, keptAs: string | null, kept: boolean) => {
      if (!waiting(what) && (keptAs !== null) !== kept) await toggle(what, keptAs);
    },
    /** What its heart shows: what was just asked, else what the server said. */
    shows: (what: Keepable, keptAs: string | null) => wanted[nameOf(what)] ?? keptAs !== null,
    added: (what: Keepable) => added === nameOf(what),
    notice:
      stop && !(stop.offline && online)
        ? {
            of: stop.of,
            text: left === null ? stop.text : tooManyTitle(left),
            gone: stop.gone === true,
            wait: stop.wait !== undefined,
            turn: attempt,
          }
        : null,
  };
}

/** Whether a shop's « Suivre » shows although what the buyer follows couldn't be read: it's a page's one thing to do, and
 * following a shop twice is following it once. */
export const followAnyway = (query: Read<unknown>, online: boolean) => unread(query) && !cut(query, online);

/** What a press on it does, by what it asks: kept, or no longer. */
export type HeartOf = HeartProps & { put: (kept: boolean) => void; waiting: () => boolean };

/** The heart of a pack's page, or a shop's « Suivre »: null while nobody knows whether it's kept. `next`: where a guest
 * lands once signed in; `before`: what that page needs carried there. */
export function useHeart(what: Keepable, next: Destination, before?: () => void): HeartOf | null {
  const router = useRouter();
  const send = useApi();
  const focused = useIsFocused();
  const { session } = useSession();
  const online = useOnline();
  const keeping = useKeeping();
  const query = useQuery({
    queryKey: keys.favouriteOf(what.type, what.id),
    queryFn: keptQuery(send, what),
    enabled: focused && session.status === "signedIn" && what.id !== "",
  });
  if (session.status === "guest") {
    const signIn = () => {
      before?.();
      router.push({ pathname: "/connexion", params: { next } });
    };
    return { kept: false, added: false, notice: null, onPress: signIn, put: signIn, waiting: () => false };
  }
  const held = query.data ? query.data.data : what.type === "shop" && followAnyway(query, online) ? null : undefined;
  const known = session.status === "signedIn" ? held : undefined;
  if (known === undefined) return null;
  const keptAs = known?.keptAs ?? null;
  return {
    kept: keeping.shows(what, keptAs),
    added: keeping.added(what),
    notice: keeping.notice,
    onPress: () => void keeping.toggle(what, keptAs),
    put: (kept) => void keeping.put(what, keptAs, kept),
    waiting: () => keeping.waiting(what),
  };
}

function useBackToMoi() {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace("/moi");
  };
}

/** B26 · Favoris. */
export function FavouritesScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const onBack = useBackToMoi();
  const keeping = useKeeping();
  const queryKey = keys.favouriteList();
  const query = useQuery({
    queryKey,
    queryFn: favouritesQuery(send),
    enabled: focused && session.status === "signedIn",
  });
  const read = query.data?.data;
  // The shops followed are in « Mes boutiques » (ADR-100).
  const packsOnly = read?.items.flatMap((one) => (one.type === "pack" ? [one] : []));
  const packs = packsOnly?.map((one) => one.pack) ?? [];
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, endsOfPacks(packs));
  useReadAgain(client, queryKey, pastOf(packs, now), focused);
  // Those removed here leave with the page.
  useEffect(
    () => () => {
      changeList(client, (items) => items.filter((one) => one.keptAs !== null));
    },
    [client],
  );
  if (session.status === "guest") return <Redirect href="/moi" />;
  const retry = () => {
    readAgain(client, queryKey, favouritesQuery(send));
  };
  const known = read ? noneIsKnown(query, online, now - Date.parse(read.serverTime)) : false;
  return (
    <FavouritesPage
      onBack={onBack}
      items={
        packsOnly?.map((one) => ({ ...favouriteViewOf(one, now, known), kept: keeping.shows(one, one.keptAs) })) ?? null
      }
      stopped={stoppedOf(query, online, retry)}
      stale={read ? staleOf(query, read.serverTime, online, retry) : null}
      notice={keeping.notice}
      onOpen={({ id }) => {
        router.push({ pathname: "/prix-du-jour/[id]", params: { id } });
      }}
      onHeart={({ id }) => {
        const one = packsOnly?.find((item) => item.id === id);
        if (one) void keeping.toggle({ type: "pack", id }, one.keptAs);
      }}
    />
  );
}

/** B27 · Mes économies. */
export function SavingsScreen() {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const onBack = useBackToMoi();
  const queryKey = keys.savings();
  const query = useQuery({
    queryKey,
    queryFn: savingsQuery(send),
    enabled: focused && session.status === "signedIn",
  });
  const read = query.data?.data;
  // « Confirmé aujourd'hui » moves on with the server's day, the page open.
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, []);
  if (session.status === "guest") return <Redirect href="/moi" />;
  const retry = () => {
    readAgain(client, queryKey, savingsQuery(send));
  };
  return (
    <SavingsPage
      onBack={onBack}
      total={read && read.total > 0 ? totalOf(read.total) : null}
      items={read?.items.map((one) => savingViewOf(one, new Date(now).toISOString())) ?? null}
      stopped={stoppedOf(query, online, retry)}
      stale={read ? staleOf(query, read.serverTime, online, retry) : null}
    />
  );
}

/** Moi's lines: whether anything is kept, and whether anything was bought, with the total once some is proved. */
export function useSavedLines() {
  const send = useApi();
  const focused = useIsFocused();
  const enabled = useSession().session.status === "signedIn" && focused;
  const any = useQuery({ queryKey: keys.anyFavourite(), queryFn: anyFavouriteQuery(send), enabled });
  const total = useQuery({ queryKey: keys.savedTotal(), queryFn: savedTotalQuery(send), enabled });
  const proved = total.data?.data;
  return {
    favourites: any.data?.data ?? false,
    savings: typeof proved === "number" ? { total: proved > 0 ? totalOf(proved) : null } : null,
  };
}
