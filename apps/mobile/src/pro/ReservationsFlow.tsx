// M12 · Réservations as a person uses it, in Espace Pro's Ventes (spec §9, §14, §18; ux §16; T1, T7,
// T9, T13, T20, T23, T52; docs/plans/stage-2-app-reservations.md, part 7c), under M16 since slice 8b
// (src/pro/CounterFlow.tsx; F28's back hint « revenir à Ventes »):
// - `ReservationsHome`: the active branch's reservations for a role holding `confirm_pickups` (anyone
//   else gets M03 / Accès refusé and reads nothing; the server refuses them anyway, T20), every page,
//   kept for reading offline by their cards' fields and replaced by each answer
//   (src/api/reservations.ts `shopReservation`), read again when Ventes shows anew and the copy is
//   older than the cache's half minute; M16 / Aucune vente when there are none. A reserved one opens the
//   counter's handover (M17) for its purchase; one released, F29. Each reads its state
//   by the server's time, moved on by the phone's clock between reads (`useServerNow`, T1): a
//   reservation reserved past its deadline moves to Expirées at that instant, unless a case holds it.
// - `ReleasedPage`: M12 / Libérée, one expired or cancelled, from the same list: its units back in
//   free stock once (T23), and M11's line for a role that may manage stock. One the list no longer
//   holds (another branch chosen, or gone) says so.
// A shop never ends a buyer's reservation (FQ45): nothing here sends a command.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { branchReservationsQuery } from "../api/reservations.ts";
import { failureOf } from "../prefs/save.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { stateAt } from "../requests/reservationWords.ts";
import { AccessDenied } from "../screens/Branches.tsx";
import { ProEmpty, ProWaiting } from "../screens/Pro.tsx";
import { ReleasedReservation, ShopReservations } from "../screens/ShopReservations.tsx";
import { useProContext, type ProContextState } from "./context.tsx";
import { scopeOf, useProHeader } from "./header.tsx";
import { placeOf, stopOf, useGate, useLost } from "./ProductsFlow.tsx";
import { releasedOf, shopListOf, type ShopFilter } from "./reservationWords.ts";
import { hasCapability, rolesLine } from "./words.ts";

/** Ventes' pages (src/pro/CounterFlow.tsx): M16, M17, the counter's search, then M12's. */
export const SALES = "/pro/ventes";
export const HANDOVER = "/pro/ventes/remise";
export const COUNTER = "/pro/ventes/comptoir";
export const RESERVATIONS = "/pro/ventes/reservations";
export const RELEASED = "/pro/ventes/reservation";
/** M11's history of the released line, inside Ventes (to read). */
export const RELEASED_MOVEMENT = "/pro/ventes/mouvement";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The active branch's reservations as kept, for a role holding `confirm_pickups`, read again when
 * the screen shows anew and the copy is old. */
function useShopReservations(context: ProContextState) {
  const send = useApi();
  const client = useQueryClient();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "confirm_pickups");
  const key = keys.branch(branchId, "reservations");
  const list = useQuery({
    queryKey: key,
    queryFn: branchReservationsQuery(send, branchId),
    enabled: allowed && branchId !== "",
  });
  useLost(list.error);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !allowed || branchId === "") return;
    void client.refetchQueries(
      { queryKey: keys.branch(branchId, "reservations"), exact: true, stale: true, type: "active" },
      { cancelRefetch: false },
    );
  }, [focused, allowed, branchId, client]);
  const kept = allowed ? list.data : undefined;
  const now = useServerNow(
    kept?.data.serverTime,
    list.dataUpdatedAt,
    (kept?.data.items ?? []).filter((one) => one.state === "reserved").map((one) => one.deadline),
  );
  // « Réessayer »: now, whatever the phone says of its connection; a failure keeps the copy shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.branch(branchId, "reservations"), exact: true });
      await client
        .query({
          queryKey: keys.branch(branchId, "reservations"),
          queryFn: branchReservationsQuery(send, branchId),
          networkMode: "always",
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    })();
  };
  return { active, allowed, list, kept, now, retry };
}

/** F28 · Liste, M16 / Aucune vente, or M03 / Accès refusé (ventes). */
export function ReservationsHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { active, allowed, list, kept, now, retry } = useShopReservations(context);
  const [filter, setFilter] = useState<ShopFilter>("all");
  const gate = useGate(context, "reservations-waiting");
  if (gate || !active) return gate;
  if (!allowed)
    return (
      <AccessDenied
        header={header}
        what="sales"
        role={rolesLine(active.roles)}
        onBack={() => {
          router.navigate("/pro/boutique");
        }}
      />
    );
  const stopped = !online || offline(list);
  if (kept && kept.data.items.length === 0 && !stopped && !list.isError)
    return (
      <ProEmpty
        tab="sales"
        header={header}
        scope={scopeOf(context)}
        onBack={() => {
          router.dismissTo("/moi");
        }}
      />
    );
  const shown = shopListOf(kept?.data.items ?? [], now, filter);
  return (
    <ShopReservations
      header={header}
      role={rolesLine(active.roles)}
      filters={shown.filters}
      filter={filter}
      onFilter={setFilter}
      sections={kept ? shown.sections : null}
      none={shown.none}
      stale={kept && (stopped || list.isError) ? { refreshedAt: kept.at, onRetry: retry } : null}
      failed={
        kept
          ? null
          : stopped
            ? { offline: true, onRetry: retry }
            : list.error && list.fetchStatus !== "fetching"
              ? { offline: false, onRetry: retry }
              : null
      }
      onOpen={(id) => {
        const one = kept?.data.items.find((each) => each.id === id);
        if (one && stateAt(one, now) === "reserved")
          router.push({ pathname: HANDOVER, params: { id: one.purchaseId } });
        else router.push({ pathname: RELEASED, params: { id } });
      }}
    />
  );
}

/** F29 · Libérée, from the list as kept. */
export function ReleasedPage() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { active, allowed, list, kept, now, retry } = useShopReservations(context);
  const gate = useGate(context, "reservation-waiting");
  if (gate || !active) return gate;
  // « Revenir aux réservations »: M12's list, beneath it or put in its place (a link opened straight
  // here has M16 beneath, Ventes' root).
  const back = () => {
    router.dismissTo(RESERVATIONS);
  };
  if (!allowed)
    return (
      <AccessDenied
        header={header}
        what="sales"
        role={rolesLine(active.roles)}
        onBack={() => {
          router.navigate("/pro/boutique");
        }}
      />
    );
  if (!kept) return <ProWaiting header={header} testID="reservation-waiting" stopped={stopOf(list, retry)} />;
  const one = kept.data.items.find((each) => each.id === id) ?? null;
  const released = one ? releasedOf(one, now) : null;
  // One the list holds but not released (still reserved, handed over or closed by a case) has no page
  // here: the list, where its card says where it stands (a reserved one opens the counter's M17).
  if (one && !released) return <Redirect href={RESERVATIONS} />;
  const mayMoveStock = hasCapability(active.capabilities, "adjust_stock");
  return (
    <ReleasedReservation
      header={header}
      role={rolesLine(active.roles)}
      released={released}
      place={placeOf(context, active)}
      onMovement={
        released && one && mayMoveStock
          ? () => {
              router.push({
                pathname: RELEASED_MOVEMENT,
                params: { variant: one.variantId, condition: one.condition },
              });
            }
          : undefined
      }
      onBack={back}
    />
  );
}
