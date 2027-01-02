// Joining a Plan d'achat, and changing one's zones for it (Stage 7, slice 3; B33; ux §09; spec §8, §29; T1, T14, T18, T19,
// T29, T52, T54; docs/plans/stage-7-app-join.md; src/screens/PlanZones.tsx draws it).
// - The plan's zones, ticked where they're also Mes zones, or a guest's kept on this phone; someone in it finds theirs for
//   this plan. What's ticked counts for this plan alone, and never changes Mes zones.
// - Nothing is paid or promised, and nothing is sent before the button. A guest signs in there and comes back to the zones as
//   they ticked them: nothing is joined until they press again.
// - The change names the version it read. Theirs changed elsewhere meanwhile: the new ones are ticked, it's said, and they
//   choose again. The same zones twice answer the same, so a lost answer is safe to send again; the plan is read, then and every
//   half-minute, and once it says they're in with those zones, that's the end of it.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { joinBuyingPlan, partMoved } from "../api/buyingPlans.ts";
import { retryable } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { useMyZones } from "../daily/zones.tsx";
import { failureOf } from "../prefs/save.ts";
import { tooManyTitle } from "../screens/failures.ts";
import { PlanZones } from "../screens/PlanZones.tsx";
import { useHere } from "../session/here.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useBuyingPlan } from "./BuyingFlow.tsx";
import { wantedViewOf, zonesViewOf } from "./buyingWords.ts";
import { readPart } from "./part.ts";

/** What a guest ticked when the button asked them to sign in (T19): in memory, for that plan, once. */
let carried: { planId: string; zones: readonly string[] } | null = null;

/** `at`: their part in the plan when they chose. */
type Choice = { at: string; zones: readonly string[] };
const NOT_IN = "none";

type Came = { kind: "lost" | "refused"; wait?: undefined } | { kind: "tooMany"; wait: number | null };

const sameZones = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((one) => b.includes(one));

export function PlanZonesScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const here = useHere();
  const { planId, plan, now, gone, online, focused, guest, queryKey, queryFn, stopped } = useBuyingPlan();
  const mine = useMyZones();
  const [choice, setChoice] = useState<Choice | null>(() =>
    carried?.planId === planId ? { at: NOT_IN, zones: carried.zones } : null,
  );
  const [busy, setBusy] = useState(false);
  /** The zones last sent, until they choose others. */
  const [asked, setAsked] = useState<readonly string[] | null>(null);
  const [came, setCame] = useState<Came | null>(null);
  const [sent, setSent] = useState(0);
  const waiting = useWaitDown(came, (ended) => {
    setCame((was) => (was === ended ? null : was));
  });
  useEffect(() => {
    if (focused) carried = null;
  }, [focused]);

  const at = plan?.role ? String(plan.version) : NOT_IN;
  const open = plan?.zones.map(({ id }) => id) ?? [];
  const theirs = mine.kind === "ready" ? mine.defaults : null;
  const first = (plan?.role ? plan.myZones : (theirs ?? [])).map(({ id }) => id);
  const wished = choice?.at === at ? choice.zones : first;
  const selected = open.filter((id) => wished.includes(id));
  // The plan says they're in with what they sent, whether its answer came or a later read says it: that's the end of it.
  const through =
    asked !== null &&
    plan?.role === "member" &&
    sameZones(
      plan.myZones.map(({ id }) => id),
      asked,
    );
  const changed = choice !== null && choice.at !== at;
  const zoneGone = choice?.at === at && choice.zones.some((id) => !open.includes(id));
  // Mes zones couldn't be read: they start from none, and a later read ticks nothing by itself.
  const unread = mine.kind === "offline" || mine.kind === "failed";
  if (plan?.role === null && choice === null && unread) setChoice({ at: NOT_IN, zones: [] });
  // Nothing is shown unticked, then ticked by itself.
  const ready = plan !== null && (plan.role !== null || choice !== null || mine.kind !== "loading");
  const view = ready ? zonesViewOf(plan, now, selected.length, unread ? "unread" : theirs) : null;
  const whole = plan && wantedViewOf(plan, now);

  const toPlan = () => {
    router.dismissTo({ pathname: "/plans-d-achat/[id]", params: { id: planId } });
  };
  const choose = (zones: readonly string[]) => {
    setCame((was) => (was?.kind === "tooMany" ? was : null));
    setAsked(null);
    setChoice({ at, zones });
  };

  async function join() {
    if (busy || !plan || selected.length === 0 || !online) return;
    if (guest) {
      carried = { planId, zones: selected };
      router.push({ pathname: "/connexion", params: { next: `/plans-d-achat/${planId}/zones` } });
      return;
    }
    if (plan.version === null) return;
    const still = here();
    setBusy(true);
    setCame(null);
    setSent((count) => count + 1);
    setChoice({ at, zones: selected });
    setAsked(selected);
    const change = async (version: number) => {
      const part = await joinBuyingPlan(send, planId, selected, version);
      if (still()) await partMoved(client, planId, part);
      else void client.invalidateQueries({ queryKey });
    };
    try {
      try {
        await change(plan.version);
      } catch (error) {
        if (failureOf(error).kind !== "versionConflict" || at !== NOT_IN || !still()) throw error;
        // They left since that read, here or elsewhere: with no zones of theirs to compare, what they chose stands.
        const fresh = await readPart(client, queryKey, queryFn);
        if (!still() || fresh?.role !== null || fresh.version === null || fresh.version === plan.version) throw error;
        await change(fresh.version);
      }
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "rateLimited") {
        if (still()) setCame({ kind: "tooMany", wait: failure.waitSeconds });
        return;
      }
      if (still()) await readPart(client, queryKey, queryFn);
      if (still()) setCame({ kind: retryable(error) ? "lost" : "refused" });
    } finally {
      if (still()) setBusy(false);
    }
  }

  const ends = gone || (through && !busy);
  const text =
    busy || ends
      ? null
      : changed
        ? tb("buying.join.changed")
        : zoneGone
          ? tb("prefs.zoneGone")
          : came?.kind === "tooMany"
            ? tooManyTitle(waiting ?? came.wait)
            : came && tb(`buying.join.${came.kind}`);
  // A wait counting down isn't said again.
  const said = text && `${String(sent)} ${came?.kind === "tooMany" ? came.kind : text}`;
  useAnnounce(said, text ?? undefined, focused);
  useEffect(() => {
    // Never from under another page they opened meanwhile.
    if (ends && focused) toPlan();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it ends: the plan's page says what it came to (T7).
  }, [ends, focused]);

  const held =
    plan && whole && !whole.joins && !whole.changes
      ? plan.role === "creator"
        ? { title: tb("buying.join.own"), body: null, onPlan: toPlan }
        : plan.zones.length === 0
          ? { title: tb("buying.join.noneOpen"), body: null, onPlan: toPlan }
          : { title: whole.status?.title ?? tb("buying.takesNobody"), body: whole.status?.body ?? null, onPlan: toPlan }
      : null;
  return (
    <PlanZones
      onBack={() => {
        if (router.canGoBack()) router.back();
        else toPlan();
      }}
      view={view}
      selected={selected}
      onToggle={(id) => {
        choose(selected.includes(id) ? selected.filter((one) => one !== id) : [...selected, id]);
      }}
      onAll={() => {
        choose(selected.length === open.length ? [] : open);
      }}
      held={held}
      stopped={stopped ?? (plan && !ready ? { kind: "loading" } : null)}
      notice={text && said ? { text, said } : null}
      waits={
        !online
          ? tb(plan?.role ? "buying.join.changeOffline" : "buying.join.offline")
          : selected.length === 0
            ? tb("prefs.zonesNone")
            : waiting !== null
              ? text
              : null
      }
      busy={busy || ends}
      onSend={() => {
        void join();
      }}
    />
  );
}
