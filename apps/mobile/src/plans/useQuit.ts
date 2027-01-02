// « Quitter le plan » (Stage 7, slice 3; B33; spec §8; P04; T14, T18, T52; docs/plans/stage-7-app-join.md;
// src/screens/BuyingPlan.tsx draws it): asked once, in the page, with that what was paid to a shop doesn't change; then sent.
// The plan is read again after an answer that was lost or refused: it says whether they're still in it. Leaving twice changes
// nothing, so pressing again is safe.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ComponentRef } from "react";
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { buyingPlanQuery, leaveBuyingPlan, partMoved, type TheirWanted } from "../api/buyingPlans.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { tooManyTitle } from "../screens/failures.ts";
import type { LeaveProps } from "../screens/Leave.tsx";
import { useHere } from "../session/here.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { readPart } from "./part.ts";

type Came = { kind: "lost" | "refused"; wait?: undefined } | { kind: "tooMany"; wait: number | null };

export function useQuit(planId: string, plan: TheirWanted | null, focused: boolean) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [came, setCame] = useState<Came | null>(null);
  const [sent, setSent] = useState(0);
  const waiting = useWaitDown(came, (ended) => {
    setCame((was) => (was === ended ? null : was));
  });
  const member = plan?.role === "member";
  // Out of it, whichever way: nothing of this is left for the next time they join.
  if (plan && !member && !busy && (asking || came)) {
    setAsking(false);
    setCame(null);
  }
  const question = member && asking;
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(question, opener);
  const body = tb("buying.leave.body");
  useAnnounce(question ? "ask" : null, `${tb("buying.leave.title")} ${body}`, focused);
  const notice =
    !member || !came
      ? null
      : came.kind === "tooMany"
        ? tooManyTitle(waiting ?? came.wait)
        : tb(`buying.leave.${came.kind}`);
  const said = notice && `${String(sent)} ${came?.kind ?? ""}`;
  useAnnounce(said, notice ?? undefined, focused);
  useAndroidBack(
    question && !busy
      ? () => {
          setAsking(false);
        }
      : null,
  );

  async function quit() {
    if (busy || !member || plan.version === null || !online) return;
    const still = here();
    const queryKey = keys.buyingPlan(planId);
    setBusy(true);
    setCame(null);
    setSent((count) => count + 1);
    try {
      await leaveBuyingPlan(send, planId, plan.version);
      if (still()) await partMoved(client, planId, { role: null, myZones: [], version: plan.version });
      else void client.invalidateQueries({ queryKey });
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind !== "rateLimited" && still())
        await readPart(client, queryKey, buyingPlanQuery(send, planId, true));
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

  const leaving: LeaveProps = {
    asked: { text: body, spoken: body },
    asking: question,
    busy,
    notice: notice && said ? { text: notice, said } : null,
    waiting: waiting !== null,
    offline: !online,
    left: null,
    payment: null,
    onAsk: () => {
      setCame(null);
      setAsking(true);
    },
    onConfirm: () => {
      void quit();
    },
    onKeep: () => {
      setAsking(false);
    },
  };
  return { leaving, leaveRef: opener };
}
