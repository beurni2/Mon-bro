// « Demander le prix », from a pack's page (B11), a request's (B12) or the list (B08) (Stage 3, slice 5;
// spec §6; T54, T65; docs/plans/stage-3-ask-price.md): the same command from each.
// - One key for every try until the server has answered, so a lost answer never asks twice; asked again
//   while it's open, the server answers the same request (A07).
// - Its answer is the request now: the pages that show it have it at once, then read the server again.
// - Refused because something moved (a price confirmed since, the pack no longer followed, no shop left,
//   a zone closed), it says so and reads again what the page showed.
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { askPrice, summaryOf, type AskedDetail, type AskedList, type AskedOfPack } from "../api/inquiries.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable, type Fetched } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import type { AskAction } from "../screens/Ask.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useHere } from "../session/here.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";

/** Why a press didn't go through. `wait`: the seconds the server holds every request for; `zones`: other
 * zones have to be chosen. */
type Stop = { text: string; wait?: number; zones?: boolean };

function stopOf(error: unknown, failure: Failure): Stop {
  const say = (text: string): Stop => ({ text });
  if (failure.kind === "rateLimited") {
    const text = tooManyTitle(failure.waitSeconds);
    return failure.waitSeconds === null ? say(text) : { text, wait: failure.waitSeconds };
  }
  if (retryable(error)) return say(tb("ask.unconfirmed"));
  if (failure.kind === "stateConflict") return say(tb("ask.priceNow"));
  if (failure.kind === "rule") {
    if (failure.code === "NO_ELIGIBLE_BRANCH") return say(tb("ask.nobody"));
    if (failure.code === "NOT_FOLLOWED") return say(tb("daily.notFollowed"));
    if (failure.code === "ZONE_NOT_ACTIVE") return { text: tb("ask.zoneClosed"), zones: true };
  }
  return say(tb("ask.failed"));
}

/** The request as the server just answered it, on every page that shows it, then read again. */
async function keepAsked(client: QueryClient, answer: Fetched<AskedDetail>) {
  const { data, at } = answer;
  const asked = summaryOf(data);
  // A read still out would draw them as they were over the answer.
  await client.cancelQueries({ queryKey: keys.asked() });
  client.setQueryData<Fetched<AskedDetail | null>>(keys.askedOne(data.id), answer);
  client.setQueryData<Fetched<AskedOfPack>>(keys.askedPack(data.entry.id), {
    data: { asked, serverTime: data.serverTime },
    at,
  });
  client.setQueryData<Fetched<AskedList>>(keys.askedList(), (old) =>
    old
      ? {
          data: {
            items: [asked, ...old.data.items.filter((one) => one.entry.id !== asked.entry.id)],
            serverTime: data.serverTime,
          },
          at,
        }
      : undefined,
  );
  void client.invalidateQueries({ queryKey: keys.asked() });
}

export type Asking = {
  /** Asks the shops of those zones (`zonesKey`) for a pack's price: the request, or null when nothing went
   * through. `on`: the line or the page pressed, which the notice stays under. */
  ask: (on: string, variantId: string, zones: string) => Promise<AskedDetail | null>;
  /** `onZones`: the way to other zones, from a page that has none of its own. */
  actionFor: (on: string, onAsk: () => void, onZones?: () => void) => AskAction;
};

/** `countsShops`: the page says how many shops a press would reach, and so, itself, that none would. */
export function useAsk({ countsShops = false }: { countsShops?: boolean } = {}): Asking {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const here = useHere();
  const flying = useRef(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ on: string; stop: Stop | null; text: string; turn: number } | null>(null);
  useAnnounce(said ? String(said.turn) : null, said?.text);
  const say = (on: string, stop: Stop | null, text: string) => {
    setSaid((was) => ({ on, stop, text, turn: (was?.turn ?? 0) + 1 }));
  };
  const left = useWaitDown(said?.stop ?? null, (ended) => {
    setSaid((now) => (now?.stop === ended ? { ...now, stop: null } : now));
  });

  async function ask(on: string, variantId: string, zones: string): Promise<AskedDetail | null> {
    if (flying.current || !online || zones === "") return null;
    flying.current = true;
    setBusy(true);
    setSaid((was) => was && { ...was, stop: null });
    const still = here();
    // Read again whether this page is still there or not: a request sent as the buyer left is there when
    // they come back, and one whose answer was lost shows if it went through.
    const readAsked = () => void client.invalidateQueries({ queryKey: keys.asked() });
    try {
      const answer = await askPrice(send, command.key(`${variantId} ${zones}`), variantId, zones);
      command.settle();
      if (!still()) {
        readAsked();
        return null;
      }
      await keepAsked(client, answer);
      say(on, null, tb("ask.sent"));
      return answer.data;
    } catch (error) {
      command.settle(error);
      readAsked();
      if (!still()) return null;
      const failure = failureOf(error);
      const stop = stopOf(error, failure);
      const nobody = failure.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH";
      say(on, nobody && countsShops ? null : stop, stop.text);
      if (!keepsKey(error)) {
        if (nobody) client.setQueryData(keys.askedShops(variantId, zones), { data: { shops: 0 }, at: null });
        void client.invalidateQueries({ queryKey: keys.dailyPrices(variantId, "").slice(0, 2) });
        if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE")
          void client.invalidateQueries({ queryKey: keys.me() });
      }
      return null;
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }
  return {
    ask,
    actionFor: (on, onAsk, onZones) => {
      const stop = said?.on === on ? said.stop : null;
      return {
        busy,
        offline: !online,
        held: left !== null,
        notice: stop && {
          text: left === null ? stop.text : tooManyTitle(left),
          wait: stop.wait !== undefined,
          onZones: stop.zones ? (onZones ?? null) : null,
        },
        onAsk,
      };
    },
  };
}
