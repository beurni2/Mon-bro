// Slice 7b (docs/plans/stage-2-app-reservations.md): the buyer's reservations (`listMyReservations`),
// kept on the phone by their cards' own fields (src/api/reservations.ts `ownReservation`) so they
// read offline with the time of their last refresh (T52), read again when the screen shows anew and
// the copy is older than the cache's half minute, and after a reservation is made or cancelled
// (src/requests/ReserveFlow.tsx). Each reads its state by the server's time, moved on by the phone's
// clock between reads (`useServerNow`, T1): a reservation reserved past its deadline leaves À retirer
// for the history at that instant, unless a case holds it.
// - B22 / Mes réservations (`MyReservationsScreen`, src/screens/MyReservations.tsx draws it), from
//   Moi: À retirer apart from the history (ux §15); each card opens B22 / Ma réservation.
// - B04 / Retrait du jour (`useHomePickups`): Accueil puts the pickups due today first (ux §05). It
//   shows only what it has: nothing while the list is read or if it can't be, so Home stands on its
//   own (and a guest has none).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useRouter } from "expo-router";
import { useEffect } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { myReservationsQuery } from "../api/reservations.ts";
import { failureOf } from "../prefs/save.ts";
import { MyReservations, type MyReservationsProps } from "../screens/MyReservations.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useServerNow } from "./CompareFlow.tsx";
import { dueToday, reservationCardOf, splitReservations } from "./reservationWords.ts";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The buyer's reservations as kept, read again when the screen shows anew and the copy is old. */
function useMine() {
  const send = useApi();
  const client = useQueryClient();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const mine = useQuery({ queryKey: keys.myReservations(), queryFn: myReservationsQuery(send), enabled: signedIn });
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !signedIn) return;
    void client.refetchQueries(
      { queryKey: keys.myReservations(), stale: true, type: "active" },
      { cancelRefetch: false },
    );
  }, [focused, signedIn, client]);
  const kept = signedIn ? mine.data : undefined;
  const now = useServerNow(
    kept?.data.serverTime,
    mine.dataUpdatedAt,
    (kept?.data.items ?? []).filter((one) => one.state === "reserved").map((one) => one.deadline),
  );
  // « Réessayer »: now, whatever the phone says of its connection; a failure keeps the copy shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.myReservations() });
      await client
        .query({
          queryKey: keys.myReservations(),
          queryFn: myReservationsQuery(send),
          networkMode: "always",
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    })();
  };
  return { session, signedIn, mine, kept, now, retry };
}

/** B22 / Mes réservations. */
export function MyReservationsScreen() {
  const router = useRouter();
  const online = useOnline();
  const { session, signedIn, mine, kept, now, retry } = useMine();
  if (session.status === "loading") return null;
  if (!signedIn) return <Redirect href="/moi" />;
  let stopped: MyReservationsProps["stopped"] = null;
  if (!online || offline(mine))
    stopped = kept
      ? { kind: "offline", stale: { refreshedAt: kept.at, onRetry: retry } }
      : { kind: "failed", offline: true, onRetry: retry };
  else if (!kept && mine.error && mine.fetchStatus !== "fetching")
    stopped = { kind: "failed", offline: false, onRetry: retry };
  const split = kept ? splitReservations(kept.data.items, now) : null;
  return (
    <MyReservations
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/moi");
      }}
      list={
        split
          ? {
              due: split.due.map((one) => reservationCardOf(one, now)),
              history: split.history.map((one) => reservationCardOf(one, now)),
            }
          : null
      }
      stopped={stopped}
      onOpen={(reservationId, pickup) => {
        if (pickup) router.push({ pathname: "/retrait/[id]", params: { id: reservationId } });
        else router.push({ pathname: "/reservations/[id]", params: { id: reservationId } });
      }}
    />
  );
}

/** Accueil's pickups due today (B04 / Retrait du jour), from the list as kept: none for a guest,
 * none until the list is read, none if it can't be. */
export function useHomePickups() {
  const router = useRouter();
  const { kept, now } = useMine();
  const cards = (kept?.data.items ?? []).filter((one) => dueToday(one, now)).map((one) => reservationCardOf(one, now));
  if (cards.length === 0) return null;
  return {
    cards,
    // Each one is to collect today: « Voir mon retrait » opens B23 (slice 8a).
    onOpen: (reservationId: string) => {
      router.push({ pathname: "/retrait/[id]", params: { id: reservationId } });
    },
  };
}
