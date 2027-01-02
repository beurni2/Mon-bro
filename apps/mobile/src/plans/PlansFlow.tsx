// « Bons plans » and a plan's page, to read (Stage 6, slice 2; B15, B16; ux §10, §11; spec §10, §11; T1, T7,
// T18, T19, T30, T37, T52, T66; docs/plans/stage-6-app-offers.md; src/screens/Plans.tsx and Plan.tsx draw
// them).
// - The plans of Mes zones, or of a guest's kept on this phone (T19), in the server's order (FQ134).
// - Others pay meanwhile: the list and a page are read again every 30 seconds while they're in front, when they
//   come back, and at every instant that changes what they say. Opening a plan holds nothing.
// - Both are kept on the phone for reading offline, with the time of their last refresh (T52). A plan whose end
//   has passed takes nobody, whatever the copy says (T1).
// - Nothing of Le Prix du Jour or of a request is read or shown here, and nothing is asked of a model (T66).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { MOST_ZONES, zonesKey } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { forgetPlan, myPlansQuery, planQuery, plansQuery, type TheirPlan } from "../api/plans.ts";
import { FailureError } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { cut, noneIsKnown, staleOf, stoppedOf, unread, useReadAgain } from "../daily/read.ts";
import { useMyZones } from "../daily/zones.tsx";
import { planPage } from "../nav/destination.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import type { HomePlansProps } from "../screens/MyPlans.tsx";
import { PlanPage, PlanTerms } from "../screens/Plan.tsx";
import type { PlansProps } from "../screens/Plans.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { SITE_URL } from "../session/site.ts";
import { agedOf, FOLLOW_MS, isAged, useNews } from "./follow.ts";
import { sharePlan } from "./share.ts";
import { fromWanted, useAddZone, useFromWanted } from "./useAddZone.ts";
import { useLeave } from "./useLeave.ts";
import {
  endsOfPlan,
  homePlanOf,
  isLive,
  myPlanOf,
  participates,
  pastOfPlan,
  planLineOf,
  planNews,
  planTermsOf,
  planViewOf,
  stageAt,
} from "./planWords.ts";

/** The running plans the buyer takes part in, whatever their zones: none until they're read (`stopped` says why), or to
 * a guest. `others`: others' plans are shown beside them, which one of theirs mustn't join. */
function useMyPlans(shown: boolean, others = false) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const signedIn = useSession().session.status === "signedIn";
  const enabled = useIsFocused() && shown && signedIn;
  const queryKey = keys.myPlans();
  const queryFn = myPlansQuery(send);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled,
    // Someone who takes part in none has nothing to follow: read as the page opens, never every 30 seconds (T53).
    refetchInterval: ({ state }) => (state.data?.data.items.length === 0 && !others ? false : FOLLOW_MS),
  });
  const read = signedIn ? query.data?.data : undefined;
  const readAt = read?.serverTime ?? "";
  const items = read?.items ?? [];
  const now = useServerNow(
    read?.serverTime,
    query.dataUpdatedAt,
    items.flatMap(({ plan }) => endsOfPlan(plan, readAt)),
  );
  const past = items.reduce((sum, { plan }) => sum + pastOfPlan(plan, readAt, now), 0);
  useReadAgain(client, queryKey, past, enabled);
  const again = () => {
    readAgain(client, queryKey, queryFn);
  };
  const aged = read ? agedOf(query, readAt, now, online, again) : null;
  return {
    items,
    now,
    mine: items.map((one) => myPlanOf(one, now, readAt)),
    /** They're as last read (T52). */
    readAt,
    /** They were read, none included. */
    read: read !== undefined,
    /** An older read, and no answer since: which are theirs isn't known as of now. */
    lost: aged !== null && aged.reason !== "reading",
    stale: items.length > 0 ? aged : null,
    stopped: signedIn ? stoppedOf(query, online, again) : null,
    again,
  };
}

/** The plans of the buyer's zones, or of a guest's (T19), as the server last gave them; `lines`: those anyone may still
 * read as running. With `openOnly` they're followed only while one takes people (T53). */
function useZonePlans(shown: boolean, openOnly = false) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused() && shown;
  const zones = useMyZones();
  const zoneIds = zones.kind === "ready" ? zonesKey(zones.defaults.slice(0, MOST_ZONES).map((zone) => zone.id)) : "";
  const queryKey = keys.plans(zoneIds);
  const queryFn = plansQuery(send, zoneIds);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled: focused && zoneIds !== "",
    refetchInterval: ({ state }) =>
      openOnly && !state.data?.data.items.some((one) => one.state === "open" && !one.full && !one.suspended)
        ? false
        : FOLLOW_MS,
  });
  const read = zoneIds === "" ? undefined : query.data?.data;
  const readAt = read?.serverTime ?? "";
  const items = read?.items ?? [];
  const now = useServerNow(
    read?.serverTime,
    query.dataUpdatedAt,
    items.flatMap((one) => endsOfPlan(one, readAt)),
  );
  const past = items.reduce((sum, one) => sum + pastOfPlan(one, readAt, now), 0);
  useReadAgain(client, queryKey, past, focused && zoneIds !== "");
  return {
    zones,
    query,
    online,
    read,
    readAt,
    items,
    now,
    lines: items.flatMap((one) => planLineOf(one, now, readAt) ?? []),
    again: () => {
      readAgain(client, queryKey, queryFn);
    },
  };
}

/** How many plans Accueil shows: « Voir tout » has the rest. */
const HOME_PLANS = 2;

/** Accueil's « Les bons plans » (B04 / Plan en cours): those they take part in, then others of their zones that take
 * people, the soonest to close first; null with neither. One whose payment is still being checked is said by Accueil's
 * payment (B04 / Paiement en attente), and by « Bons plans ». */
export function useHomePlans(): HomePlansProps | null {
  const router = useRouter();
  const guest = useSession().session.status === "guest";
  const [offering, setOffering] = useState(false);
  const theirs = useMyPlans(true, offering);
  const mine = theirs.items.filter(({ place }) => participates(place)).slice(0, HOME_PLANS);
  // Which are theirs is known first: one they take part in is never offered to them as another.
  const known = guest || theirs.read;
  const zone = useZonePlans(known && mine.length < HOME_PLANS, true);
  const candidates = known
    ? zone.items
        .filter((one) => stageAt(one, zone.now, zone.readAt) === "running")
        .filter(({ id }) => !theirs.items.some(({ plan }) => plan.id === id))
        .filter((one) => one.price !== null)
        .slice(0, HOME_PLANS - mine.length)
    : [];
  if (offering !== candidates.length > 0) setOffering(candidates.length > 0);
  // It stays known: theirs can't be read any more while the zones' plans can, and one of these may have become theirs.
  const others = theirs.lost && isAged(theirs.readAt, Date.parse(zone.readAt)) ? [] : candidates;
  if (mine.length + others.length === 0) return null;
  const shown = [...mine.map(({ plan }) => plan), ...others].map(({ id }) => id);
  const aged = others.length > 0 ? agedOf(zone.query, zone.readAt, zone.now, zone.online, zone.again) : null;
  // One age for both: the older's, of what's shown.
  const theirsAged = mine.length > 0 ? theirs.stale : null;
  const stale = theirsAged && (!aged || theirs.readAt < zone.readAt) ? theirsAged : aged;
  return {
    plans: [
      ...mine.map(({ plan }) => homePlanOf(plan, theirs.now, theirs.readAt, true)),
      ...others.map((plan) => homePlanOf(plan, zone.now, zone.readAt)),
    ],
    simulated: [...theirs.items.map(({ plan }) => plan), ...zone.items].some(
      (plan) => plan.simulated && shown.includes(plan.id),
    ),
    readAt: stale?.refreshedAt ?? null,
    onAll: () => {
      router.navigate("/bons-plans");
    },
    onOpen: (id) => {
      router.push({ pathname: "/plans-d-offre/[id]", params: { id } });
    },
  };
}

/** B15's Plans d'offre, for the tab; `shown`: its segment is the one chosen. */
export function usePlans(
  shown: boolean,
): Pick<PlansProps, "mine" | "mineStopped" | "plans" | "simulated" | "stopped" | "stale" | "onOpen"> {
  const router = useRouter();
  const { items: theirs, mine, stale: mineStale, stopped: mineUnread, again } = useMyPlans(shown);
  const simulated = theirs.some(({ plan }) => plan.simulated);
  const { zones, query, online, read, readAt, items, now, lines, again: readZones } = useZonePlans(shown);
  const retry = () => {
    readZones();
    if (mineStale || mineUnread) again();
  };
  const onOpen = (id: string) => {
    router.push({ pathname: "/plans-d-offre/[id]", params: { id } });
  };
  // Until theirs are read, nobody is told that there's no plan, nor that they take part in none.
  const mineStopped = mineUnread && "onRetry" in mineUnread ? { ...mineUnread, onRetry: retry } : null;
  const base = { mine, mineStopped, simulated, plans: null, stale: mineStale, onOpen };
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
  // The list has no « introuvable » of its own (`listCampaigns`): a server that answers it has no Plan d'offre yet.
  if (!read && query.error instanceof FailureError && query.error.failure.kind === "missing")
    return { ...base, plans: [], stopped: null };
  if (!read) return { ...cutOff, stopped: stoppedOf(query, online, retry) };
  // « Aucun Plan d'offre » is said from an answer, never from an old copy (src/daily/read.ts).
  if (lines.length === 0 && !noneIsKnown(query, online, now - Date.parse(readAt)))
    return {
      ...cutOff,
      stopped:
        cut(query, online) || unread(query)
          ? { kind: cut(query, online) ? "offline" : "failed", onRetry: retry }
          : { kind: "loading" },
    };
  if (lines.length === 0 && mineUnread?.kind === "loading") return { ...base, stopped: mineUnread };
  return {
    ...base,
    // Those they take part in are above them.
    plans: lines.filter(({ id }) => !mine.some((one) => one.id === id)),
    simulated: simulated || items.some((one) => one.simulated),
    stopped: null,
    // One for the page: the list's age, or theirs.
    stale: agedOf(query, readAt, now, online, retry) ?? mineStale,
  };
}

/** One plan as the server last said it, for its page and its conditions. `held`: not read meanwhile. */
export function usePlan(held = false) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const planId = typeof id === "string" ? id : "";
  const queryKey = keys.plan(planId);
  const queryFn = planQuery(send, planId, session.status === "signedIn");
  const query = useQuery({
    queryKey,
    queryFn,
    enabled: focused && !held && session.status !== "loading" && planId !== "",
    refetchInterval: ({ state }) => (followed(state.data?.data) || unsettled(state.data?.data) ? FOLLOW_MS : false),
  });
  const plan = query.data?.data ?? null;
  const readAt = plan?.serverTime ?? "";
  // Leaving the plan has an end of its own, which its conditions say.
  const now = useServerNow(
    plan?.serverTime,
    query.dataUpdatedAt,
    plan ? [...endsOfPlan(plan, readAt), plan.cancelBefore] : [],
  );
  useReadAgain(client, queryKey, plan ? pastOfPlan(plan, readAt, now) : 0, focused && !held && planId !== "");
  const none = query.data?.data === null;
  useEffect(() => {
    if (none) forgetPlan(client, planId);
  }, [client, none, planId]);
  const retry = () => {
    readAgain(client, queryKey, queryFn);
  };
  return {
    planId,
    plan,
    now,
    focused,
    gone: planId === "" || none,
    stopped: stoppedOf(query, online, retry),
    // Once nothing of it moves any more, only a read that failed says its age.
    stale: plan
      ? followed(plan) || unsettled(plan)
        ? agedOf(query, readAt, now, online, retry)
        : staleOf(query, readAt, online, retry)
      : null,
  };
}

/** A decided plan of theirs whose money or pickup isn't there yet, or that's still as the phone kept it, with neither. */
const unsettled = (plan: TheirPlan | null | undefined) => {
  const place = plan?.place;
  if (!place) return false;
  return (
    place.paymentId === null ||
    place.settled === null ||
    (place.state === "counted" && place.pickupId === null) ||
    (place.refund !== null && place.refund.state !== "confirmed")
  );
};

/** Until it's decided or cancelled. */
const followed = (plan: TheirPlan | null | undefined) =>
  plan?.state === "scheduled" || plan?.state === "open" || plan?.state === "verifying";

/** Its shop is outside the buyer's zones: by the server's word or by the zones this phone holds, whichever says so, since
 * either may be the older; a guest's are the phone's alone (T18, T19). */
function useOutside(plan: TheirPlan | null, standing: "theirs" | "toAdd" | null): string | null {
  const zones = useMyZones();
  if (!plan || standing === "theirs") return null;
  if (standing === "toAdd") return tb("buying.add.outside", { zone: plan.shop.zone });
  const outside =
    plan.outside === true || (zones.kind === "ready" && !zones.defaults.some((zone) => zone.id === plan.shop.zoneId));
  return outside ? tb("reserve.outside", { zone: plan.shop.zone }) : null;
}

/** B16 · Plan d'offre. */
export function PlanScreen() {
  const router = useRouter();
  const { vue } = useLocalSearchParams<{ vue?: string }>();
  const { planId, plan, now, focused, gone, stopped, stale } = usePlan();
  const guest = useSession().session.status === "guest";
  const online = useOnline();
  const view = plan && planViewOf(plan, now);
  const wantedId = useFromWanted();
  const fromTheirs = useAddZone(wantedId, plan, view?.join != null, focused);
  const outsideSaid = useOutside(plan, fromTheirs.standing);
  const outside = fromTheirs.reading ? null : outsideSaid;
  const { leaving, leaveRef } = useLeave(planId, plan, view?.place ?? null, focused);
  // What the plan becomes while it's open is said by ear too: no place left, places again, its end, its result, gone;
  // then the refund that moves, and the pickup once it's there.
  const stage = plan && stageAt(plan, now, plan.serverTime);
  // Opened from the page of a place that's gone: that one alone. The place taken since says what becomes of it.
  const asPlan = vue !== undefined && vue === plan?.place?.id;
  useNews(
    // On the page of a place that's gone, the plan isn't shown.
    gone ? "gone" : view?.over && !view.outcome && !asPlan ? null : stage,
    gone ? tb("plan.gone") : view ? planNews(view) : undefined,
    focused,
    // The place they've just given back is no news to them.
    (was) => leaving.left !== null && was === "full" && stage === "running",
  );
  // The phone's copy has neither: what replaces it is what was there, not news.
  const outcome = plan?.place?.paymentId ? view?.outcome : null;
  const refund = outcome?.rows.find(({ id }) => id === "refund");
  // Out of a plan that goes on, its page says the money's way back: not as they leave, which says it already.
  const over = asPlan || !view?.over?.refund ? null : view.over.line;
  const comesBack = refund ? `${refund.label}, ${refund.amount.spoken}` : over;
  useNews(comesBack, comesBack ?? undefined, focused);
  const pickup = outcome?.pickup ?? null;
  useNews(pickup && (pickup.id === null ? "soon" : "there"), tb("plan.participation.pickup"), focused);
  const toList = () => {
    router.navigate("/bons-plans");
  };
  return (
    <PlanPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/bons-plans");
      }}
      view={view}
      gone={gone ? { onOthers: toList } : null}
      outside={stage && isLive(stage) ? outside : null}
      stopped={gone ? null : stopped}
      stale={stale}
      asPlan={asPlan}
      onPlan={() => {
        const from = plan?.place?.id;
        router.push({
          pathname: "/plans-d-offre/[id]",
          params: { id: planId, ...(from ? { vue: from } : {}), ...fromWanted(wantedId) },
        });
      }}
      onTerms={() => {
        router.push({ pathname: "/plans-d-offre/[id]/conditions", params: { id: planId, ...fromWanted(wantedId) } });
      }}
      // To someone who signed in since it was read as a guest, once it's read for them: they may have a place.
      join={
        guest || (plan?.outside !== null && !fromTheirs.reading)
          ? {
              offline: !online,
              onPress: () => {
                if (guest) router.push({ pathname: "/connexion", params: { next: planPage(planId, wantedId) } });
                else if (fromTheirs.asks) fromTheirs.zone?.adding.onAsk();
                else
                  router.push({
                    pathname: "/plans-d-offre/[id]/payer",
                    params: { id: planId, ...fromWanted(wantedId) },
                  });
              },
            }
          : null
      }
      onPayment={(id) => {
        router.push({ pathname: "/paiements/[id]", params: { id } });
      }}
      onPickup={(id) => {
        router.push({ pathname: "/reservations/[id]", params: { id } });
      }}
      onShare={SITE_URL === null ? null : sharePlan}
      leave={guest ? null : leaving}
      leaveRef={leaveRef}
      zone={fromTheirs.zone}
      joinRef={fromTheirs.opener}
    />
  );
}

/** « Les conditions du plan ». Back to the plan's page once they no longer hold, or can't be read: it says why. */
export function PlanTermsScreen() {
  const router = useRouter();
  const { planId, plan, now, focused, gone, stopped, stale } = usePlan();
  const terms = plan && planTermsOf(plan, now);
  const wantedId = useFromWanted();
  const over = gone || (plan ? !terms : stopped !== null && stopped.kind !== "loading");
  useEffect(() => {
    if (over && focused)
      router.dismissTo({ pathname: "/plans-d-offre/[id]", params: { id: planId, ...fromWanted(wantedId) } });
  }, [focused, over, planId, router, wantedId]);
  return (
    <PlanTerms
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/plans-d-offre/[id]", params: { id: planId, ...fromWanted(wantedId) } });
      }}
      product={plan && { title: plan.entry.title, simulated: plan.simulated }}
      terms={terms}
      stale={stale}
    />
  );
}
