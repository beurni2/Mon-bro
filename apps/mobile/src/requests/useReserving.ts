// « Réserver » itself (B22; T54), the same at an offer (src/requests/ReserveFlow.tsx), at a price of the day and
// at a private answer (src/daily/ReservePriceFlow.tsx): `createReservation` with the terms reviewed under one key
// until the server has answered, whatever happens to the page meanwhile. A lost answer is retried with the same
// key, and the server answers the reservation it made, never a second one. The answer opens the reservation
// (src/requests/ReservationFlow.tsx) in place of the review, and the buyer's list is read again
// (src/requests/MyReservationsFlow.tsx).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import { createReservation, type ReserveTerms, type TheirReservation } from "../api/reservations.ts";
import type { ReviewView } from "../screens/Reservation.tsx";
import { refusalOf, type Refusal } from "./reservationWords.ts";

/** A "Réserver" on its way, or whose answer never came, by what was reserved (`slot`): the terms and key sent
 * and the review shown, in the cache's memory only (T14; gone with the session). Another press, « Réessayer »
 * or the page opened again send nothing but that same body under that same key until the server answers. */
type Try = {
  terms: ReserveTerms;
  key: string;
  review: ReviewView;
  sending: boolean;
  /** An answer to it was lost: the server may have made the reservation. */
  lost: boolean;
  /** The reservation it made, until its page opens. */
  made?: string;
};
const tryKey = (slot: string) => ["reserve-unanswered", slot] as const;

type Reserving = {
  /** The try the review shows in place of what's read now: one that went unanswered, or that an earlier visit
   * of the page sent and is still on its way. */
  held: Try | null;
  /** Its answer was lost: « Ta réservation n’est pas confirmée ». */
  unconfirmed: boolean;
  /** What's on its way: nothing read meanwhile outranks it. */
  sending: Try | null;
  /** Sends the terms reviewed under a new key, or the unanswered try again as it was. */
  reserve: (reviewed: { terms: ReserveTerms; review: ReviewView } | null) => Promise<void>;
};

export function useReserving(
  slot: string,
  on: {
    /** Refused, on its merits or for too many tries: nothing was made. */
    refused: (terms: ReserveTerms, refusal: Refusal) => void;
    /** Reserved, before its own page opens. */
    made?: () => void;
  },
): Reserving {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const read = () => client.getQueryData<Try | null>(tryKey(slot)) ?? null;
  const { data: kept } = useQuery<Try | null>({
    queryKey: tryKey(slot),
    queryFn: read,
    initialData: null,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  /** The key this page sent first: its own review stays as it is while that's on its way. */
  const [own, setOwn] = useState<string | null>(null);
  /** The try that made it, shown until the reservation's page takes this one's place. */
  const [done, setDone] = useState<Try | null>(null);
  if (kept?.made !== undefined && done?.made !== kept.made) setDone(kept);
  const tried = done ?? kept;
  const made = tried?.made;
  useEffect(() => {
    if (!focused || made === undefined || client.getQueryData<Try | null>(tryKey(slot))?.made !== made) return;
    client.setQueryData<Try | null>(tryKey(slot), null);
    router.replace({ pathname: "/reservations/[id]", params: { id: made } });
  }, [client, focused, made, router, slot]);

  async function reserve(reviewed: { terms: ReserveTerms; review: ReviewView } | null) {
    const before = read();
    if (!online || before?.sending) return;
    const attempt = before ?? (reviewed && { ...reviewed, key: newCommand().key, lost: false });
    if (!attempt) return;
    if (!before) setOwn(attempt.key);
    /** Answered: what's left of this try, and only while it's still there to settle. A session that ended
     * emptied the memory, and nothing of its buyer is written back (T14). */
    const settle = (next: Try | null) => {
      if (read()?.key !== attempt.key) return false;
      client.setQueryData<Try | null>(tryKey(slot), next);
      return true;
    };
    client.setQueryData<Try | null>(tryKey(slot), { ...attempt, sending: true });
    try {
      const answer = await createReservation(send, attempt.key, attempt.terms);
      // Its page opens from the review, if the buyer is still there or comes back while it's on its way.
      const watched =
        client
          .getQueryCache()
          .find({ queryKey: tryKey(slot), exact: true })
          ?.isActive() ?? false;
      if (!settle(watched ? { ...attempt, sending: true, made: answer.data.id } : null)) return;
      client.setQueryData<Fetched<TheirReservation | null>>(keys.reservation(answer.data.id), answer);
      on.made?.();
      void client.invalidateQueries({ queryKey: keys.myReservations() });
    } catch (error) {
      const refused = refusalOf(error);
      // Too many tries judged nothing and made nothing: said with their wait, and sent again when the buyer
      // chooses. No answer: nobody knows whether the server made it, so the same body under the same key.
      const limited = refused.kind === "rateLimited";
      const left = limited ? before : keepsKey(error) ? { ...attempt, lost: true, sending: false } : null;
      if (settle(left) && (limited || !keepsKey(error))) on.refused(attempt.terms, refused);
    }
  }
  return {
    held: tried && (tried.lost || tried.key !== own) ? tried : null,
    unconfirmed: tried?.lost ?? false,
    sending: tried?.sending ? tried : null,
    reserve,
  };
}
