// « Mes alertes » as a buyer uses it (Stage 3, slice 8; B25; spec §20; T1, T2, T8, T14, T19, T54; A12;
// docs/plans/stage-3-app-alerts.md; src/screens/Alerts.tsx draws it):
// - `useAlertsLine`: the line that leads to them from Recherches, and `usePackAlert`, a pack's own on its page;
// - `AlertsScreen`: the list, read again each time it shows, and when an alert or a price that reached one ends;
// - `CreateAlertScreen`: one pack watched in the comparison's zones. Once the buyer has an alert for it, made
//   here or on another phone, the list takes its place;
// - `AlertScreen`: another target, Mes zones in place of its own, a pause, 30 days more, and its deletion,
//   asked first. Every change ends on the list, which shows it.
// A command refused, or whose answer never came, is judged by reading the list again before a word is said: as
// asked, it's done; otherwise the page says what stands. An alert holds no unit, asks no shop and reserves
// nothing (A12), and nothing of it is kept on the phone (T8).
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import {
  alertsQuery,
  createAlert,
  deleteAlert,
  updateAlert,
  type AlertAnswer,
  type AlertChange,
  type PriceAlert,
  type PriceAlerts,
} from "../api/alerts.ts";
import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { dayPricesQuery, MOST_ZONES, zonesKey } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { changeKept, retryable, type Fetched } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import { tb } from "../copy/index.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import type { Place } from "../prefs/guest.ts";
import { failureOf } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { entryLine } from "../requests/termWords.ts";
import { AlertPage, AlertsPage, type AlertPageProps } from "../screens/Alerts.tsx";
import type { AskNotice } from "../screens/Ask.tsx";
import type { DayStopped } from "../screens/Daily.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { alertsLine, alertViewOf, endedOf, endsOf, isAsAsked, lowestLine, targetOf } from "./alertWords.ts";
import { counts, zonesText } from "./dayWords.ts";
import { cut, staleOf, unread, useReadAgain, type Read } from "./read.ts";
import { carryZones, useCarriedZones, useDayZones, useMyZones } from "./zones.tsx";

const LIST = "/prix-du-jour/alertes";

/** All the buyer's alerts, read while the page is in front and signed in; and the server's time now. */
function useAlerts() {
  const send = useApi();
  const client = useQueryClient();
  const focused = useIsFocused();
  const signedIn = useSession().session.status === "signedIn";
  const query = useQuery({ queryKey: keys.alerts(), queryFn: alertsQuery(send), enabled: focused && signedIn });
  const read = signedIn ? query.data?.data : undefined;
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, endsOf(read?.items ?? []));
  useReadAgain(client, keys.alerts(), endedOf(read?.items ?? [], now), focused && signedIn);
  return { query, read, now, signedIn, focused };
}

/** Every change ends on the list, which shows it, and is said once aloud; under another page, neither. Says
 * whether it went. */
function useToList() {
  const router = useRouter();
  const navigation = useNavigation();
  return (words?: string): boolean => {
    if (!navigation.isFocused()) return false;
    if (words !== undefined) AccessibilityInfo.announceForAccessibility(words);
    router.dismissTo(LIST);
    return true;
  };
}

/** « Mes alertes · 2 alertes », in Recherches (B08); null before any. */
export function useAlertsLine(): { line: string; onOpen: () => void } | null {
  const router = useRouter();
  const { read, now } = useAlerts();
  if (!read || read.items.length === 0) return null;
  return {
    line: alertsLine(read, now),
    onOpen: () => {
      router.push(LIST);
    },
  };
}

/** A pack's own alert, for its page (B11): undefined until it's known, null without one or when it can't be. */
export function usePackAlert(variantId: string): string | null | undefined {
  const online = useOnline();
  const { query, read, signedIn } = useAlerts();
  if (!signedIn) return null;
  if (read) return read.items.find((one) => one.entry.id === variantId)?.id ?? null;
  return query.failureCount > 0 || cut(query, online) ? null : undefined;
}

function stoppedOf(query: Read<unknown>, online: boolean, retry: () => void): DayStopped | null {
  if (query.data) return null;
  if (cut(query, online)) return { kind: "offline", onRetry: retry };
  return unread(query) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
}

/** B25 · Mes alertes. */
export function AlertsScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { session } = useSession();
  const { query, read, now, focused } = useAlerts();
  const alerts = read?.items.map((one) => alertViewOf(one, now)) ?? null;
  // A price that reaches a target while the page is open is said (T51), once per shop and amount: the same
  // price confirmed again isn't news (T46).
  const hits =
    alerts
      ?.flatMap((one) => (one.reached ? [`${one.id} ${one.reached.publicId} ${one.reached.amount}`] : []))
      .join("|") ?? null;
  const known = useRef<Set<string> | null>(null);
  const tell = useEffectEvent((shown: string) => {
    const before = known.current;
    const reached = shown === "" ? [] : shown.split("|");
    known.current = new Set([...(before ?? []), ...reached]);
    if (read && before && reached.some((hit) => !before.has(hit)))
      AccessibilityInfo.announceForAccessibility(alertsLine(read, now));
  });
  useEffect(() => {
    if (hits !== null && focused) tell(hits);
  }, [hits, focused]);
  if (session.status === "guest") return <Redirect href="/recherches" />;
  const retry = () => {
    readAgain(client, keys.alerts(), alertsQuery(send));
  };
  const one = (id: string) => read?.items.find((item) => item.id === id);
  return (
    <AlertsPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/recherches");
      }}
      alerts={alerts}
      stopped={stoppedOf(query, online, retry)}
      stale={read ? staleOf(query, read.serverTime, online, retry) : null}
      onOpen={(id) => {
        router.push({ pathname: "/prix-du-jour/alertes/[id]", params: { id } });
      }}
      onPrice={(id) => {
        const alert = one(id);
        if (!alert) return;
        // The prices there are those of the alert's zones: the ones that aren't in Mes zones are added for
        // this visit alone (T17).
        carryZones(alert.zones);
        router.push({ pathname: "/prix-du-jour/[id]", params: { id: alert.entry.id } });
      }}
    />
  );
}

/** The alert as a command left it, in the list kept, which is then read again: its order may have changed. */
async function keepAlert(client: QueryClient, { alert, serverTime }: AlertAnswer) {
  // A read still out would draw the list as it was over the answer.
  await client.cancelQueries({ queryKey: keys.alerts() });
  client.setQueryData<Fetched<PriceAlerts>>(
    keys.alerts(),
    (old) =>
      old && {
        ...old,
        data: {
          ...old.data,
          items: old.data.items.some((one) => one.id === alert.id)
            ? old.data.items.map((one) => (one.id === alert.id ? alert : one))
            : [alert, ...old.data.items],
          serverTime,
        },
      },
  );
  void client.invalidateQueries({ queryKey: keys.alerts() });
}

/** The list as the server says it now, after a command that wasn't answered as hoped; null when it can't be
 * read, or when nobody waits for it: it's then read again the next time it shows. */
async function alertsAfter(client: QueryClient, send: Send, still: () => boolean): Promise<PriceAlerts | null> {
  if (!still()) {
    void client.invalidateQueries({ queryKey: keys.alerts() });
    return null;
  }
  await client.cancelQueries({ queryKey: keys.alerts() });
  try {
    const { data } = await client.query({
      queryKey: keys.alerts(),
      queryFn: alertsQuery(send),
      networkMode: "always",
      retry: false,
      staleTime: 0,
    });
    return still() ? data : null;
  } catch {
    return null;
  }
}

type What = NonNullable<AlertPageProps["busy"]>;
/** Why a press did nothing, or may not have. `wait`: the seconds the server holds every request for. */
type Stop = { text: string; wait?: number; zones?: boolean };

function stopOf(error: unknown, unsure: string): Stop {
  const failure = failureOf(error);
  if (failure.kind === "rateLimited") {
    const text = tooManyTitle(failure.waitSeconds);
    return failure.waitSeconds === null ? { text } : { text, wait: failure.waitSeconds };
  }
  if (retryable(error)) return { text: unsure };
  if (failure.kind === "versionConflict") return { text: tb("alerts.changed") };
  if (failure.kind === "missing") return { text: tb("alerts.gone") };
  if (failure.kind === "rule") {
    if (failure.code === "NOT_FOLLOWED") return { text: tb("ask.notFollowed") };
    if (failure.code === "ZONE_NOT_ACTIVE") return { text: tb("ask.zoneClosed"), zones: true };
  }
  return { text: tb("alerts.failed") };
}

/** One command on its way at a time: a second press before the page redraws sends nothing. */
function useSending() {
  const online = useOnline();
  const here = useHere();
  const flying = useRef(false);
  const [busy, setBusy] = useState<What | null>(null);
  const [stop, setStop] = useState<(Stop & { what: What }) | null>(null);
  // Not over another page opened meanwhile: once this one is back in front.
  useAnnounce(stop?.text ?? null, stop?.text, useIsFocused());
  const left = useWaitDown(stop, (ended) => {
    setStop((now) => (now === ended ? null : now));
  });
  /** `act` says why nothing was done, or null once it is; `still`: whether the page is there to hear it. */
  async function run(what: What, act: (still: () => boolean) => Promise<Stop | null>) {
    if (flying.current || !online) return;
    flying.current = true;
    setBusy(what);
    setStop(null);
    const still = here();
    try {
      const why = await act(still);
      if (still()) setStop(why && { ...why, what });
    } finally {
      flying.current = false;
      setBusy(null);
    }
  }
  const said = (onZones: (() => void) | null): AskNotice | null =>
    stop && {
      text: left === null ? stop.text : tooManyTitle(left),
      wait: stop.wait !== undefined,
      onZones: stop.zones ? onZones : null,
    };
  const removing = stop?.what === "remove";
  const waits = stop?.wait !== undefined;
  return {
    busy,
    held: left !== null,
    online,
    /** Beside the button it answers: a deletion's in its question, any other's on the page. A wait, which
     * holds every button, is said in both. */
    notice: (onZones: (() => void) | null) => (removing && !waits ? null : said(onZones)),
    removeNotice: removing || waits ? said(null) : null,
    /** An amount refused before anything was sent: what an earlier press came to says nothing of this one. */
    forget: () => {
      setStop((now) => (now?.wait === undefined ? null : now));
    },
    run,
  };
}

type Sending = ReturnType<typeof useSending>;

/** The lowest price confirmed in some zones, under the target: undefined until it's known. */
function useLowest(variantId: string, zones: string, reads: boolean) {
  const send = useApi();
  const query = useQuery({
    queryKey: keys.dailyPrices(variantId, zones),
    queryFn: dayPricesQuery(send, variantId, zones),
    enabled: reads && variantId !== "" && zones !== "",
  });
  const read = query.data?.data;
  const now = useServerNow(
    read?.serverTime,
    query.dataUpdatedAt,
    (read?.prices ?? []).map((one) => one.expiresAt),
  );
  // Cheapest first. Its prices all over since it was read, only a new read says which is the lowest.
  const lowest = read?.prices.find((one) => counts(one, now));
  const known = read?.followed && (lowest !== undefined || read.prices.length === 0);
  return { query, read, line: known ? lowestLine(lowest ?? null, now) : null };
}

/** B25 · Créer une alerte. */
export function CreateAlertScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const params = useLocalSearchParams<{ id?: string }>();
  const variantId = typeof params.id === "string" ? params.id : "";
  const { session } = useSession();
  const { query: mine, read: list, signedIn, focused } = useAlerts();
  useCarriedZones(focused, signedIn);
  const zones = useDayZones();
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const prices = useLowest(variantId, zoneIds, focused && signedIn);
  const sending = useSending();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const toList = useToList();
  const own = list?.items.some((one) => one.entry.id === variantId) ?? false;
  // The pack has its alert already. While this page sends one, its outcome is said first (`create`).
  const elsewhere = own && focused && sending.busy === null;
  /** On its way to the list, which was said: a press's own end is said once, not as an alert found there. */
  const gone = useRef(false);
  const openList = useEffectEvent(() => {
    if (gone.current) return;
    gone.current = true;
    AccessibilityInfo.announceForAccessibility(tb("alerts.already"));
    router.dismissTo(LIST);
  });
  useEffect(() => {
    if (elsewhere) openList();
  }, [elsewhere]);
  const pack = { pathname: "/prix-du-jour/[id]", params: { id: variantId } } as const;
  if (session.status === "guest") return <Redirect href={pack} />;
  // The pack this one became: its own page opens that one (T64).
  if (prices.read?.mergedInto) return <Redirect href={pack} />;
  const retry = () => {
    if (zones.kind === "offline" || zones.kind === "failed") zones.retry();
    else readAgain(client, keys.dailyPrices(variantId, zoneIds), dayPricesQuery(send, variantId, zoneIds));
  };
  const stopped = (): AlertPageProps["stopped"] => {
    if (variantId === "" || prices.read === null || prices.read?.followed === false)
      return {
        kind: "notFollowed",
        onOthers: () => {
          router.dismissTo("/prix-du-jour");
        },
      };
    if (zones.kind === "none")
      return {
        kind: "noZones",
        onZones: () => {
          router.push("/mes-zones");
        },
      };
    if (zones.kind === "offline" || zones.kind === "failed") return { kind: zones.kind, onRetry: retry };
    if (own || zones.kind === "loading") return { kind: "loading" };
    // Whether there's an alert already, and room for one, is waited for; a first try that fails holds nobody
    // back: the server says so too. Read again for a press, it leaves the form where it is.
    if (!list && mine.failureCount === 0 && !cut(mine, online) && sending.busy === null) return { kind: "loading" };
    if (list && list.items.length >= list.limit) return { kind: "full", limit: list.limit };
    return stoppedOf(prices.query, online, retry);
  };
  const create = () => {
    const target = targetOf(typed);
    setAttempt((was) => was + 1);
    setError("error" in target ? target.error : undefined);
    if ("error" in target) {
      sending.forget();
      return;
    }
    const asked = { variantId, target: target.amount, zones: zoneIds };
    void sending.run("main", async (still) => {
      try {
        const answer = await createAlert(send, command.key(JSON.stringify(asked)), asked);
        command.settle();
        if (still()) {
          await keepAlert(client, answer);
          gone.current = toList(tb("alerts.created"));
        } else void client.invalidateQueries({ queryKey: keys.alerts() });
        return null;
      } catch (thrown) {
        command.settle(thrown);
        const failure = failureOf(thrown);
        if (failure.kind === "rateLimited") return stopOf(thrown, "");
        // It may have gone through, the pack may have one from another phone, or the list may be full.
        const read = await alertsAfter(client, send, still);
        const there = read?.items.find((one) => one.entry.id === variantId);
        if (there) {
          const asAsked = there.target === asked.target && zonesKey(there.zones.map((zone) => zone.id)) === asked.zones;
          gone.current = toList(tb(asAsked ? "alerts.created" : "alerts.already"));
          return null;
        }
        if (read && read.items.length >= read.limit) return { text: tb("alerts.full", { count: read.limit }) };
        if (failure.kind === "rule")
          void client.invalidateQueries({ queryKey: keys.dailyPrices(variantId, "").slice(0, 2) });
        if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE")
          void client.invalidateQueries({ queryKey: keys.me() });
        return stopOf(thrown, tb("alerts.unsureNew"));
      }
    });
  };
  const names = zones.kind === "ready" ? zonesText(zones.all.map((zone) => zone.name)) : "";
  const facts = tb("alerts.days", { zones: names });
  const entry = prices.read?.entry;
  return (
    <AlertPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(pack);
      }}
      kind="new"
      pack={entry ? { entry, detail: entryLine(entry) } : null}
      stopped={stopped()}
      stands={null}
      field={{
        typed,
        onType: (text) => {
          setTyped(text);
          setError(undefined);
        },
        error,
        attempt,
      }}
      lowest={prices.line}
      facts={{ text: facts, spoken: facts }}
      myZones={null}
      notice={sending.notice(() => {
        router.push("/prix-du-jour/zones");
      })}
      main={{ label: tb("alerts.create"), onPress: create }}
      onPause={null}
      remove={null}
      busy={sending.busy}
      offline={!online}
      held={sending.held}
      onAlerts={() => {
        router.push(LIST);
      }}
    />
  );
}

/** B25 · One alert. */
export function AlertScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const { session } = useSession();
  const { query, read, now } = useAlerts();
  // Held here, which outlives the alert: its deletion takes it from the list this page reads.
  const sending = useSending();
  if (session.status === "guest") return <Redirect href="/recherches" />;
  const alert = read?.items.find((one) => one.id === id);
  const toList = () => {
    router.dismissTo(LIST);
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(LIST);
  };
  if (alert) return <OwnAlert key={alert.id} alert={alert} now={now} sending={sending} onBack={back} />;
  return (
    <AlertPage
      onBack={back}
      kind="own"
      pack={null}
      stopped={
        (read && sending.busy === null) || id === ""
          ? { kind: "gone" }
          : (stoppedOf(query, online, () => {
              readAgain(client, keys.alerts(), alertsQuery(send));
            }) ?? { kind: "loading" })
      }
      stands={null}
      field={null}
      lowest={null}
      facts={null}
      myZones={null}
      notice={null}
      main={null}
      onPause={null}
      remove={null}
      busy={null}
      offline={false}
      held={false}
      onAlerts={toList}
    />
  );
}

/** The page's one button, by where the alert stands. */
const MAIN = {
  active: "alerts.save",
  paused: "alerts.resume",
  expired: "alerts.renew",
} as const;

function OwnAlert({
  alert,
  now,
  sending,
  onBack,
}: {
  alert: PriceAlert;
  now: number;
  sending: Sending;
  onBack: () => void;
}) {
  const toList = useToList();
  const send = useApi();
  const client = useQueryClient();
  const mine = useMyZones();
  /** Null until the buyer changes them: what the alert says then stands. */
  const [typed, setTyped] = useState<string | null>(null);
  const [chosen, setChosen] = useState<readonly Place[] | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false);
  const zones = chosen ?? alert.zones;
  const watched = zonesKey(alert.zones.map((zone) => zone.id));
  const wanted = zonesKey(zones.map((zone) => zone.id));
  const view = alertViewOf({ ...alert, zones: [...zones] }, now);
  const { state } = view;
  const followed = state !== "not_followed";
  const own = mine.kind === "ready" ? mine.defaults.slice(0, MOST_ZONES) : [];
  const otherZones = own.length > 0 && zonesKey(own.map((zone) => zone.id)) !== wanted;
  useAnnounce(chosen ? wanted : null, view.facts.spoken);

  /** What the page shows and the alert doesn't say yet, with `more`; null while the amount can't be one. */
  const changeWith = (more: Pick<AlertChange, "paused" | "renew">): AlertChange | null => {
    const target = typed === null ? { amount: alert.target } : targetOf(typed);
    setAttempt((was) => was + 1);
    setError("error" in target ? target.error : undefined);
    if ("error" in target) {
      sending.forget();
      return null;
    }
    return {
      ...(target.amount === alert.target ? {} : { target: target.amount }),
      ...(wanted === watched ? {} : { zones: wanted }),
      ...more,
    };
  };
  const sendChange = (what: What, change: AlertChange, words: string) => {
    // Nothing to change: the list, as it is.
    if (Object.keys(change).length === 0) {
      toList();
      return;
    }
    void sending.run(what, async (still) => {
      try {
        const answer = await updateAlert(send, alert, change);
        if (!still()) {
          void client.invalidateQueries({ queryKey: keys.alerts() });
          return null;
        }
        await keepAlert(client, answer);
        toList(words);
        return null;
      } catch (thrown) {
        const failure = failureOf(thrown);
        if (failure.kind === "rateLimited") return stopOf(thrown, "");
        if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") {
          // Mes zones are offered again as they are now, and the alert's own stand meanwhile.
          setChosen(null);
          void client.invalidateQueries({ queryKey: keys.me() });
        }
        const read = await alertsAfter(client, send, still);
        const after = read?.items.find((one) => one.id === alert.id);
        if (read && after && isAsAsked(alert, change, after, Date.parse(read.serverTime))) {
          toList(words);
          return null;
        }
        return stopOf(thrown, tb("alerts.unsure"));
      }
    });
  };
  const remove = () => {
    void sending.run("remove", async (still) => {
      const gone = async () => {
        await client.cancelQueries({ queryKey: keys.alerts() });
        changeKept<PriceAlerts>(client, keys.alerts(), (kept) => ({
          ...kept,
          data: { ...kept.data, items: kept.data.items.filter((one) => one.id !== alert.id) },
        }));
        void client.invalidateQueries({ queryKey: keys.alerts() });
        toList(tb("alerts.removed"));
      };
      try {
        await deleteAlert(send, alert.id);
        if (still()) await gone();
        else void client.invalidateQueries({ queryKey: keys.alerts() });
        return null;
      } catch (thrown) {
        if (failureOf(thrown).kind === "rateLimited") return stopOf(thrown, "");
        const read = await alertsAfter(client, send, still);
        if (read && !read.items.some((one) => one.id === alert.id)) {
          await gone();
          return null;
        }
        return stopOf(thrown, tb("alerts.unsure"));
      }
    });
  };
  const main = state === "not_followed" ? null : MAIN[state];
  return (
    <AlertPage
      onBack={onBack}
      kind="own"
      pack={{ entry: alert.entry, detail: view.detail }}
      stopped={null}
      stands={view.stands}
      field={
        followed
          ? {
              typed: typed ?? String(alert.target),
              onType: (text) => {
                setTyped(text);
                setError(undefined);
              },
              error,
              attempt,
            }
          : null
      }
      lowest={null}
      facts={view.facts}
      myZones={
        followed && otherZones
          ? {
              label: tb("alerts.myZones", { zones: zonesText(own.map((zone) => zone.name)) }),
              onUse: () => {
                setChosen(own);
              },
            }
          : null
      }
      notice={sending.notice(null)}
      main={
        main && {
          label: tb(main),
          onPress: () => {
            const change = changeWith(
              state === "paused" ? { paused: false } : state === "expired" ? { renew: true } : {},
            );
            if (change) sendChange("main", change, tb("alerts.saved"));
          },
        }
      }
      onPause={
        state === "active"
          ? () => {
              sendChange("pause", { paused: true }, tb("alerts.nowPaused"));
            }
          : null
      }
      remove={{
        asking,
        onAsk: () => {
          setAsking(true);
        },
        onKeep: () => {
          setAsking(false);
        },
        onConfirm: remove,
        notice: sending.removeNotice,
      }}
      busy={sending.busy}
      offline={!sending.online}
      held={sending.held}
      onAlerts={() => {
        toList();
      }}
    />
  );
}
