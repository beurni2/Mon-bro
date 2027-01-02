// « Bons plans », second side, a Plan d'achat's page, and Accueil's line for a shop's answer (Stage 7, slices 2 and 3; B15, B33, B34; ux §09, §10; spec §7,
// §29; T1, T7, T12, T19, T52, T66; docs/plans/stage-7-app.md; src/screens/Plans.tsx and BuyingPlan.tsx draw them).
// - Those the buyer started or joined come first, whatever their zones are now; then the others of Mes zones, or of a
//   guest's kept on this phone (T19), in the server's order (T73).
// - Others join, answer and pay meanwhile: each is read again every 30 seconds while it's in front and open, when it comes
//   back, and at every instant that changes what it says.
// - Both are kept on the phone for reading offline, with the time of their last refresh (T52).
// - Nothing of a request or of Le Prix du Jour is read or shown here (T66).
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";

import { useApi } from "../api/ApiContext.tsx";
import {
  buyingPlanQuery,
  buyingPlansQuery,
  forgetBuyingPlan,
  hasNone,
  myBuyingPlansQuery,
  type TheirWanted,
  type WantedCard,
} from "../api/buyingPlans.ts";
import { MOST_ZONES, zonesKey } from "../api/daily.ts";
import { useInFront } from "../api/focus.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { tb } from "../copy/index.ts";
import { cut, noneIsKnown, staleOf, stoppedOf, unread, useReadAgain } from "../daily/read.ts";
import { useMyZones } from "../daily/zones.tsx";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { useBuyingPlanReport } from "../requests/detailsReport.ts";
import { BuyingPlanPage } from "../screens/BuyingPlan.tsx";
import type { HomeAnswerProps } from "../screens/HomeAnswer.tsx";
import type { BuyingSide } from "../screens/Plans.tsx";
import { SITE_URL } from "../session/site.ts";
import { useSession } from "../session/SessionProvider.tsx";
import {
  answeredOf,
  myWantedLineOf,
  partNews,
  wantedLineOf,
  wantedNews,
  wantedStage,
  wantedViewOf,
} from "./buyingWords.ts";
import { agedOf, FOLLOW_MS, useNews } from "./follow.ts";
import { endsOfPlan, pastOfPlan } from "./planWords.ts";
import { shareBuyingPlan } from "./share.ts";
import { fromWanted } from "./useAddZone.ts";
import { useQuit } from "./useQuit.ts";

/** When an open one ends. */
const endsOf = (plan: WantedCard) => (plan.state === "open" ? [plan.endsAt] : []);
/** How many of them have since they were read: the page then reads again. */
const pastOf = (plans: readonly WantedCard[], now: number) =>
  plans.flatMap(endsOf).filter((end) => Date.parse(end) <= now).length;

/** Those the buyer started or joined; none to a guest. */
export function useMine(shown: boolean) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const signedIn = useSession().session.status === "signedIn";
  const enabled = useIsFocused() && shown && signedIn;
  const queryKey = keys.myBuyingPlans();
  const queryFn = myBuyingPlansQuery(send);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled,
    // With none to follow, it's read as the page comes to the front, and no more (T53).
    refetchInterval: ({ state }) => (state.data?.data.items.length === 0 ? false : FOLLOW_MS),
  });
  const read = signedIn ? query.data?.data : undefined;
  const readAt = read?.serverTime ?? "";
  const plans = read?.items.map(({ plan }) => plan) ?? [];
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, plans.flatMap(endsOf));
  useReadAgain(client, queryKey, pastOf(plans, now), enabled);
  const again = () => {
    readAgain(client, queryKey, queryFn);
  };
  return {
    items: read?.items ?? [],
    lines: read?.items.flatMap((one) => myWantedLineOf(one, now) ?? []) ?? [],
    stale: plans.length > 0 ? agedOf(query, readAt, now, online, again) : null,
    stopped: signedIn ? stoppedOf(query, online, again) : null,
    again,
  };
}

/** Accueil's « Une boutique a répondu » (spec §29): the last answer to one of theirs, in a zone they accepted for it, until
 * they open that plan. */
export function useHomeAnswer(): HomeAnswerProps | null {
  const router = useRouter();
  const { items } = useMine(true);
  const seen = useQuery<AnswersSeen>({ queryKey: keys.buyingSeen(), queryFn: skipToken }).data;
  const last = answeredOf(items, seen ?? {});
  return (
    last && {
      line: last.line,
      onOpen: () => {
        router.push({ pathname: "/plans-d-achat/[id]", params: { id: last.id } });
      },
    }
  );
}

/** Until when they've seen the answers to each of theirs, by the server's clock (T1): kept on the phone, for this account. */
type AnswersSeen = Readonly<Record<string, string>>;
function useAnswersSeen(plan: TheirWanted | null, focused: boolean) {
  const client = useQueryClient();
  const shown = useInFront() && focused && plan !== null && plan.role !== null;
  const id = plan?.id ?? "";
  const to = plan?.answersTo ?? "";
  useEffect(() => {
    if (!shown) return;
    const seen = client.getQueryData<AnswersSeen>(keys.buyingSeen()) ?? {};
    const until = seen[id];
    if (until === undefined || Date.parse(until) < Date.parse(to))
      client.setQueryData<AnswersSeen>(keys.buyingSeen(), { ...seen, [id]: to });
  }, [client, shown, id, to]);
}

/** B15's Plans d'achat, for the tab; `shown`: its segment is the one chosen. */
export function useBuyingPlans(shown: boolean): BuyingSide {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused() && shown;
  const theirs = useMine(shown);
  const zones = useMyZones();
  const zoneIds = zones.kind === "ready" ? zonesKey(zones.defaults.slice(0, MOST_ZONES).map((zone) => zone.id)) : "";
  const queryKey = keys.buyingPlans(zoneIds);
  const queryFn = buyingPlansQuery(send, zoneIds);
  const enabled = focused && zoneIds !== "";
  const query = useQuery({
    queryKey,
    queryFn,
    enabled,
    refetchInterval: ({ state }) => (state.data && hasNone(state.data.data) ? false : FOLLOW_MS),
  });
  const read = zoneIds === "" ? undefined : query.data?.data;
  const readAt = read?.serverTime ?? "";
  const items = read?.items ?? [];
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, items.flatMap(endsOf));
  useReadAgain(client, queryKey, pastOf(items, now), enabled);
  const lines = items.flatMap((one) => wantedLineOf(one, now) ?? []);
  const { lines: mine, stale: mineStale, stopped: mineUnread } = theirs;
  const retry = () => {
    readAgain(client, queryKey, queryFn);
    if (mineStale || mineUnread) theirs.again();
  };
  const onOpen = (id: string) => {
    router.push({ pathname: "/plans-d-achat/[id]", params: { id } });
  };
  // Until theirs are read, nobody is told that there's none, nor that they're in none.
  const mineStopped = mineUnread && "onRetry" in mineUnread ? { ...mineUnread, onRetry: retry } : null;
  const onCreate = () => {
    router.push("/plans-d-achat/creer");
  };
  const base = { mine, mineStopped, plans: null, stale: mineStale, onOpen, onCreate };
  // Where the page already says why it can't be read, theirs say their age alone.
  const cutOff = { ...base, mineStopped: null, stale: mineStale && { ...mineStale, reason: "reading" as const } };
  if (zones.kind === "none")
    return {
      ...base,
      stopped: {
        kind: "noZones",
        onZones: () => {
          router.push("/mes-zones");
        },
      },
    };
  if (zones.kind === "loading") return { ...base, stopped: { kind: "loading" } };
  if (zones.kind !== "ready") return { ...cutOff, stopped: { kind: zones.kind, onRetry: zones.retry } };
  if (read && hasNone(read) && !cut(query, online) && !unread(query)) return { ...base, plans: [], stopped: null };
  if (!read) return { ...cutOff, stopped: stoppedOf(query, online, retry) };
  // « Aucun Plan d'achat » is said from an answer, never from an old copy (src/daily/read.ts).
  if (lines.length === 0 && !noneIsKnown(query, online, now - Date.parse(readAt))) {
    const offline = cut(query, online);
    return {
      ...cutOff,
      stopped:
        offline || unread(query) ? { kind: offline ? "offline" : "failed", onRetry: retry } : { kind: "loading" },
    };
  }
  if (lines.length === 0 && mineUnread?.kind === "loading") return { ...base, stopped: mineUnread };
  return {
    ...base,
    // Theirs are above them.
    plans: lines.filter(({ id }) => !mine.some((one) => one.id === id)),
    stopped: null,
    // One for the page: the list's age, or theirs.
    stale: agedOf(query, readAt, now, online, retry) ?? mineStale,
  };
}

/** Its own end, and those of its shops' offers. */
const endsOfWanted = (plan: TheirWanted) => [
  ...endsOf(plan),
  ...plan.offers.flatMap(({ plan: one }) => endsOfPlan(one, plan.serverTime)),
];
/** Whether anything of it may still move: it's open, or one of its shops' offers isn't decided. */
const isFollowed = (plan: TheirWanted | null | undefined) =>
  Boolean(
    plan && (plan.state === "open" || plan.offers.some(({ plan: one }) => endsOfPlan(one, plan.serverTime).length > 0)),
  );

/** The plan whose address is open, as the server says it to whoever reads it: for its page, and for its zones'
 * (src/plans/ZonesFlow.tsx). */
export function useBuyingPlan() {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const planId = typeof id === "string" ? id : "";
  const queryKey = keys.buyingPlan(planId);
  const queryFn = buyingPlanQuery(send, planId, session.status === "signedIn");
  const query = useQuery({
    queryKey,
    queryFn,
    enabled: focused && session.status !== "loading" && planId !== "",
    refetchInterval: ({ state }) => (isFollowed(state.data?.data) ? FOLLOW_MS : false),
  });
  const plan = query.data?.data ?? null;
  const readAt = plan?.serverTime ?? "";
  const now = useServerNow(plan?.serverTime, query.dataUpdatedAt, plan ? endsOfWanted(plan) : []);
  const past = plan
    ? pastOf([plan], now) + plan.offers.reduce((sum, { plan: one }) => sum + pastOfPlan(one, readAt, now), 0)
    : 0;
  useReadAgain(client, queryKey, past, focused && planId !== "");
  const gone = planId === "" || query.data?.data === null;
  useEffect(() => {
    if (gone) forgetBuyingPlan(client, planId);
  }, [client, gone, planId]);
  const retry = () => {
    readAgain(client, queryKey, queryFn);
  };
  return {
    planId,
    plan,
    now,
    gone,
    online,
    focused,
    guest: session.status === "guest",
    queryKey,
    queryFn,
    retry,
    stopped: gone ? null : stoppedOf(query, online, retry),
    stale: plan
      ? isFollowed(plan)
        ? agedOf(query, readAt, now, online, retry)
        : staleOf(query, readAt, online, retry)
      : null,
  };
}

/** B33 and B34 · Plan d'achat. */
export function BuyingPlanScreen() {
  const router = useRouter();
  const { planId, plan, now, gone, online, focused, stopped, stale, retry } = useBuyingPlan();
  const view = plan && wantedViewOf(plan, now);
  const { leaving, leaveRef } = useQuit(planId, plan, view?.closes ? "close" : view?.leaves ? "leave" : null, focused);
  useAnswersSeen(plan, focused);
  const reportOf = useBuyingPlanReport(planId, view?.reports === true, {
    next: `/plans-d-achat/${planId}`,
    onRefused: retry,
  });
  const onZones = () => {
    router.push({ pathname: "/plans-d-achat/[id]/zones", params: { id: planId } });
  };
  // That they're in, where, or that they left.
  useNews(
    plan && `${String(plan.role)} ${plan.myZones.map((zone) => zone.id).join(",")}`,
    view ? partNews(view) : undefined,
    focused,
  );
  // What it becomes while it's open is said by ear too.
  useNews(
    gone ? "gone" : plan && wantedStage(plan, now),
    gone ? tb("buying.gone") : (view?.status && wantedNews(view.status)) || undefined,
    focused,
  );
  const toList = () => {
    router.navigate({ pathname: "/bons-plans", params: { kind: "buying" } });
  };
  return (
    <BuyingPlanPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/bons-plans", params: { kind: "buying" } });
      }}
      view={view}
      gone={gone ? { onOthers: toList } : null}
      stopped={stopped}
      stale={stale}
      join={view?.joins ? { onPress: onZones, offline: !online } : null}
      onZones={view?.changes ? onZones : null}
      leave={view && (view.leaves || view.closes) ? leaving : null}
      leaveRef={leaveRef}
      onShare={
        view?.shares && SITE_URL !== null
          ? () => {
              shareBuyingPlan({ id: view.id, title: view.entry.title, terms: view.terms });
            }
          : null
      }
      report={plan && view?.reports ? reportOf(planId, "") : null}
      onOffer={(offerId) => {
        router.push({ pathname: "/plans-d-offre/[id]", params: { id: offerId, ...fromWanted(planId) } });
      }}
    />
  );
}
