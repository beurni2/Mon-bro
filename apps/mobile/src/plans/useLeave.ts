// « Annuler ma participation » (Stage 6, slice 5; B20, F06; ux §11; spec §11; T1, T34, T43, T54;
// docs/plans/stage-6-app-participation.md; src/screens/Plan.tsx draws it): asked first, in the page, with what comes
// back; then sent, once. The server judges whether it still can be, by its own clock.
// - A lost answer: the plan is read again, which says whether they left; a press after it, on the same page, sends the
//   same, under the same key. Until it's read, their payment stays one press away.
// - Whatever was refused, the plan's next read says what holds: whether they're still in it, and may still leave. Until
//   then nothing more than « pas confirmée » is said.
// - What a press came to is said of the place it was about, never of another they took since.
// - Once they've left, it's said, and where the page says it comes into view: the press was at its foot.
// - Nothing here says that money came back: the payment does, on the partner's word.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ComponentRef } from "react";
import type { Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { leavePlan, type TheirPlan } from "../api/plans.ts";
import { changeKept, retryable } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { useAndroidBack } from "../nav/back.ts";
import type { Said } from "../requests/matchWords.ts";
import { tooManyTitle } from "../screens/failures.ts";
import type { LeaveProps } from "../screens/Leave.tsx";
import { useHere } from "../session/here.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { forgetLists, placeMoved } from "./moved.ts";
import type { PlaceView } from "./planWords.ts";

/** What a press came to, when it wasn't their leaving: its answer never came, the server refused it, or it judged
 * nothing after too many tries (`wait`: the seconds it asks for, when it says). */
type Came = { kind: "lost" | "refused"; wait?: undefined } | { kind: "tooMany"; wait: number | null };

/** `view`: their place in it, as the page says it (src/plans/planWords.ts). */
export function useLeave(planId: string, plan: TheirPlan | null, view: PlaceView | null, focused: boolean) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const command = useCommand();
  const [asking, setAsking] = useState(false);
  /** What it was asked with, while it's sent: the last instant to leave may pass meanwhile. */
  const [out, setOut] = useState<Said | null>(null);
  /** The place of the last press, with its payment, until the plan is read without it. */
  const [pressed, setPressed] = useState<{ place: string; payment: string | null } | null>(null);
  const [came, setCame] = useState<Came | null>(null);
  /** How many times it was sent. */
  const [sent, setSent] = useState(0);
  const place = plan?.place ?? null;
  const placeId = place?.id ?? null;
  const asked = view?.leave ?? null;
  const busy = out !== null;
  if (pressed && !busy && place && (place.state === "ended" || placeId !== pressed.place)) {
    setPressed(null);
    setCame(null);
  }
  const waiting = useWaitDown(came, (ended) => {
    setCame((was) => (was === ended ? null : was));
  });
  const notice = noticeOf(came, waiting, place !== null, asked !== null);
  /** The press after which the plan says they left. */
  const left = sent > 0 && place?.ended === "buyer_cancelled" ? sent : null;
  // The question closes by itself once they can't leave any more (T1), unless their answer is on its way.
  const question = out ?? (asking ? asked : null);
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(question !== null, opener);
  // Said again if what leaving does changes while it's open: the partner has just confirmed.
  useAnnounce(
    question ? `ask ${question.spoken}` : null,
    `${tb("plan.leave.title")} ${question?.spoken ?? ""}`,
    focused,
  );
  useAnnounce(left === null ? null : `left ${String(left)}`, view?.spoken, focused);
  // Each press has its words said, and what the next read makes of them; a wait counting down isn't said again.
  const saying = notice && `${String(sent)} ${came?.kind === "tooMany" ? came.kind : notice}`;
  useAnnounce(saying, notice ?? undefined, focused);
  useAndroidBack(
    question && !busy
      ? () => {
          setAsking(false);
        }
      : null,
  );

  async function leave() {
    if (busy || placeId === null || !asked || !online) return;
    const still = here();
    setOut(asked);
    setCame(null);
    setSent((count) => count + 1);
    setPressed({ place: placeId, payment: place?.paymentId ?? null });
    forgetLists(client);
    try {
      const gone = await leavePlan(send, placeId, command.key(placeId));
      command.settle();
      await placeMoved(client, planId);
      if (!still()) return;
      changeKept<TheirPlan | null>(client, keys.plan(planId), (kept) =>
        kept.data ? { ...kept, data: { ...kept.data, place: gone } } : kept,
      );
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      // Too many tries judged nothing: what the plan's last read said still holds.
      if (failure.kind !== "rateLimited") await placeMoved(client, planId);
      if (!still()) return;
      if (failure.kind === "rateLimited") setCame({ kind: "tooMany", wait: failure.waitSeconds });
      else setCame({ kind: retryable(error) ? "lost" : "refused" });
    } finally {
      if (still()) {
        setAsking(false);
        setOut(null);
      }
    }
  }

  const leaving: LeaveProps = {
    asked: question ?? asked,
    asking: question !== null,
    busy,
    notice: notice && saying ? { text: notice, said: saying } : null,
    waiting: waiting !== null,
    offline: !online,
    left,
    payment: place === null ? (pressed?.payment ?? null) : null,
    onAsk: () => {
      setCame(null);
      setAsking(true);
    },
    onConfirm: () => {
      void leave();
    },
    onKeep: () => {
      setAsking(false);
    },
  };
  return { leaving, leaveRef: opener };
}

/** What a press came to, by what the plan says since: `read`, it has been read again with their place in it; `can`,
 * they may still leave. Nobody is told to try again with nothing to press. */
function noticeOf(came: Came | null, waiting: number | null, read: boolean, can: boolean): string | null {
  if (!came) return null;
  if (!read) return tb("plan.leave.unknown");
  if (!can) return tb("plan.leave.conflict");
  switch (came.kind) {
    case "tooMany":
      return tooManyTitle(waiting ?? came.wait);
    case "lost":
      return tb("reserve.cancelUnconfirmed");
    case "refused":
      return tb("plan.leave.refused");
  }
}
