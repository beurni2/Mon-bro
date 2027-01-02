// A Plan d'offre read from the Plan d'achat it answers (Stage 7, slice 5; B34; ux §09; spec §8; T18, T52, T54;
// docs/plans/stage-7-app-take-part.md; src/screens/Plan.tsx draws it). Its page's address names the Plan d'achat (`achat`).
// - The zones that count there are the reader's own for that Plan d'achat, not Mes zones. A shop in another of its zones:
//   « Je participe » first asks « Ajouter Ouaga 2000 à ce plan ? », with the shop's address. « Garder mes zones » changes
//   nothing.
// - Adding it changes that plan alone, and brings back to the same page: paying is its own review.
// - It's one zone more to theirs as they are now: changed elsewhere meanwhile, they're read again and it's added to those.
//   The same zones twice answer the same, so a lost answer is safe to send again.
// - To whoever isn't in that plan, and when it says nothing of this offer, the page is as anywhere else. The server judges it
//   again as it quotes and at « Payer » (ZONE_NOT_ACCEPTED, QUOTE_STALE).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { buyingPlanQuery, joinBuyingPlan, partMoved, type TheirWanted } from "../api/buyingPlans.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { TheirPlan } from "../api/plans.ts";
import { retryable } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { tooManyTitle } from "../screens/failures.ts";
import type { LeaveProps } from "../screens/Leave.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { zoneAsked } from "./buyingWords.ts";
import { readPart } from "./part.ts";

/** The Plan d'achat a Plan d'offre was opened from, by its address; null from anywhere else. */
export function useFromWanted(): string | null {
  const { achat } = useLocalSearchParams<{ achat?: string }>();
  return typeof achat === "string" && /^[A-Za-z0-9_-]{1,80}$/u.test(achat) ? achat : null;
}
/** What the next page's address says of it. */
export const fromWanted = (wantedId: string | null) => (wantedId === null ? {} : { achat: wantedId });

/** Where the shop's zone stands for someone in that plan which this offer answers: one of theirs there, or one they'd have to
 * add; null when that plan says nothing of it. */
function standingOf(wanted: TheirWanted | null, plan: TheirPlan | null): "theirs" | "toAdd" | null {
  if (!wanted || !plan || wanted.role === null || wanted.state === "removed") return null;
  const zoneId = plan.shop.zoneId;
  if (!wanted.offers.some((one) => one.plan.id === plan.id) || !wanted.zones.some(({ id }) => id === zoneId))
    return null;
  return wanted.myZones.some(({ id }) => id === zoneId) ? "theirs" : "toAdd";
}

/** `out`: they had left that plan from another phone. */
type Came = { kind: "lost" | "refused" | "out"; wait?: undefined } | { kind: "tooMany"; wait: number | null };

/** `joins`: they may take part in the plan now. */
export function useAddZone(wantedId: string | null, plan: TheirPlan | null, joins: boolean, focused: boolean) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const signedIn = useSession().session.status === "signedIn";
  const id = wantedId ?? "";
  const queryKey = keys.buyingPlan(id);
  const queryFn = buyingPlanQuery(send, id, true);
  const query = useQuery({ queryKey, queryFn, enabled: focused && signedIn && wantedId !== null });
  const wanted = query.data?.data ?? null;
  const standing = signedIn && wantedId !== null ? standingOf(wanted, plan) : null;
  const may = joins && standing === "toAdd";
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [came, setCame] = useState<Came | null>(null);
  /** Added from this page, for as long as it's theirs. */
  const [added, setAdded] = useState(false);
  const [sent, setSent] = useState(0);
  const waiting = useWaitDown(came, (ended) => {
    setCame((was) => (was === ended ? null : was));
  });
  // Nothing left to add, whichever way.
  if (!may && !busy && (asking || (came && came.kind !== "out"))) {
    setAsking(false);
    setCame((was) => (was?.kind === "out" ? was : null));
  }
  const isOut = came?.kind === "out";
  const question = may && asking;
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(question, opener);
  const zone = plan?.shop.zone ?? "";
  const words = plan && zoneAsked(plan);
  useAnnounce(question ? "ask" : null, words ? `${words.title} ${words.body.spoken}` : undefined, focused);
  const notice =
    !came || (!may && !isOut)
      ? null
      : came.kind === "tooMany"
        ? tooManyTitle(waiting ?? came.wait)
        : tb(`buying.add.${came.kind}`, { zone });
  const said = notice && `${String(sent)} ${came?.kind ?? ""}`;
  useAnnounce(said, notice ?? undefined, focused);
  const done = joins && added && standing === "theirs" ? tb("buying.add.added", { zone }) : null;
  useAnnounce(done && String(sent), done ?? undefined, focused);
  useAndroidBack(
    question && !busy
      ? () => {
          setAsking(false);
        }
      : null,
  );

  async function add() {
    if (busy || !may || !wanted || !plan || wanted.version === null || !online) return;
    const still = here();
    const zoneId = plan.shop.zoneId;
    const change = async (theirs: TheirWanted) => {
      // A zone of theirs closed since would have the whole change refused.
      const open = theirs.myZones.map((one) => one.id).filter((one) => theirs.zones.some((other) => other.id === one));
      const part = await joinBuyingPlan(send, id, [...new Set([...open, zoneId])], theirs.version ?? 1);
      if (still()) await partMoved(client, id, part);
      else void client.invalidateQueries({ queryKey });
    };
    setBusy(true);
    setCame(null);
    setSent((count) => count + 1);
    try {
      try {
        await change(wanted);
      } catch (error) {
        if (failureOf(error).kind !== "versionConflict" || !still()) throw error;
        const fresh = await readPart(client, queryKey, queryFn);
        if (!still()) return;
        if (standingOf(fresh, plan) !== "toAdd") {
          // Added from elsewhere, or they're out of the plan.
          if (fresh?.role === null) setCame({ kind: "out" });
          else if (standingOf(fresh, plan) === "theirs") setAdded(true);
          else throw error;
          return;
        }
        if (fresh) await change(fresh);
      }
      if (still()) setAdded(true);
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind !== "rateLimited" && still()) {
        const fresh = await readPart(client, queryKey, queryFn);
        // Its answer was lost, and it was done.
        if (still() && standingOf(fresh, plan) === "theirs") setAdded(true);
      }
      if (!still()) return;
      if (failure.kind === "rateLimited") setCame({ kind: "tooMany", wait: failure.waitSeconds });
      else setCame({ kind: retryable(error) ? "lost" : "refused" });
    } finally {
      if (still()) {
        setAsking(false);
        setBusy(false);
      }
    }
  }

  const asked = question && words ? words.body : null;
  const adding: LeaveProps = {
    asked,
    asking: question,
    busy,
    notice: notice && said ? { text: notice, said } : null,
    waiting: waiting !== null,
    offline: !online,
    left: null,
    payment: null,
    onAsk: () => {
      // The wait the server asked for still holds.
      setCame((was) => (was?.kind === "tooMany" ? was : null));
      setAsking(true);
    },
    onConfirm: () => {
      void add();
    },
    onKeep: () => {
      setAsking(false);
    },
  };
  return {
    standing,
    /** Whose zones count isn't known yet: that plan is being read for the first time. */
    reading: signedIn && wantedId !== null && query.data === undefined && query.fetchStatus === "fetching",
    /** What the page draws of it; null from anywhere but a Plan d'achat they're in. */
    zone: (standing || isOut) && words ? { title: words.title, adding, done } : null,
    /** « Je participe » asks for the zone first. */
    asks: may,
    opener,
  };
}
