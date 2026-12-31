// The zones Le Prix du Jour compares in (B10, B11; spec §2, §6; T17, T19): the buyer's Mes zones, or a
// guest's kept on this phone, and those added with « Élargir mes zones », for this visit alone. They live
// in the pages' own stack (app/prix-du-jour/_layout.tsx): leaving Le Prix du Jour forgets them, and Mes
// zones never change here.
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { MOST_ZONES, zonesKey } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { meQuery } from "../api/profile.ts";
import type { Place } from "../prefs/guest.ts";
import { failureOf } from "../prefs/save.ts";
import { guestQuery } from "../prefs/scope.ts";
import { useSession } from "../session/SessionProvider.tsx";

type Added = { extra: readonly Place[]; toggle: (zone: Place) => void; add: (zones: readonly Place[]) => void };

const AddedCtx = createContext<Added | null>(null);

/** The zones a guest was comparing when « Demander le prix » asked them to sign in (T19), or the zone of the shop a pack's
 * page is opened from (ADR-100): in memory, for that page, whatever Mes zones their account has. */
let carried: readonly Place[] = [];
export function carryZones(zones: readonly Place[]) {
  carried = zones;
}
/** Back in front: signed in, the page takes them, whether it opened again or was still there; either way
 * they're forgotten. */
export function useCarriedZones(focused: boolean, signedIn: boolean) {
  const add = useContext(AddedCtx)?.add;
  useEffect(() => {
    if (!focused) return;
    if (signedIn && carried.length > 0) add?.(carried);
    carried = [];
  }, [focused, signedIn, add]);
}

export function DayZonesProvider({ children }: { children: ReactNode }) {
  const [extra, setExtra] = useState<readonly Place[]>(() => carried);
  const toggle = (zone: Place) => {
    setExtra((was) =>
      was.some((one) => one.id === zone.id)
        ? was.filter((one) => one.id !== zone.id)
        : [...was, { id: zone.id, name: zone.name }],
    );
  };
  /** Those not there yet: Mes zones among them stay out (`useDayZones`). */
  const add = (zones: readonly Place[]) => {
    setExtra((was) => [...was, ...zones.filter((zone) => !was.some((one) => one.id === zone.id))]);
  };
  return <AddedCtx.Provider value={{ extra, toggle, add }}>{children}</AddedCtx.Provider>;
}

type NoZones =
  | { kind: "loading" }
  | { kind: "offline" | "failed"; retry: () => void }
  /** No zone chosen yet: there's nowhere to compare. */
  | { kind: "none" };

export type MyZones = NoZones | { kind: "ready"; city: Place | null; defaults: readonly Place[] };

export type DayZones =
  | NoZones
  | {
      kind: "ready";
      city: Place | null;
      defaults: readonly Place[];
      extra: readonly Place[];
      all: readonly Place[];
      /** The zones as the reads' keys name them. */
      key: string;
      toggle: (zone: Place) => void;
      add: (zones: readonly Place[]) => void;
    };

/** Mes zones, or a guest's kept on this phone, with nothing added: Accueil's prices (B04). */
export function useMyZones(): MyZones {
  const send = useApi();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: signedIn });
  const guest = useQuery({ queryKey: keys.guest(), queryFn: guestQuery, enabled: session.status === "guest" });
  let city: Place | null;
  let defaults: readonly Place[];
  if (signedIn) {
    const profile = me.data?.data;
    if (!profile) {
      const retry = () => void me.refetch();
      if (me.fetchStatus === "paused") return { kind: "offline", retry };
      if (me.error === null || me.fetchStatus === "fetching") return { kind: "loading" };
      return { kind: failureOf(me.error).kind === "offline" ? "offline" : "failed", retry };
    }
    city = profile.locality ?? null;
    defaults = profile.zones;
  } else {
    if (session.status === "loading" || guest.isPending) return { kind: "loading" };
    city = guest.data?.locality ?? null;
    defaults = guest.data?.zones ?? [];
  }
  return defaults.length === 0 ? { kind: "none" } : { kind: "ready", city, defaults };
}

export function useDayZones(): DayZones {
  const added = useContext(AddedCtx);
  if (!added) throw new Error("Le Prix du Jour's zones outside their stack");
  const mine = useMyZones();
  if (mine.kind !== "ready") return mine;
  const { city, defaults } = mine;
  const extra = added.extra
    .filter((zone) => !defaults.some((own) => own.id === zone.id))
    .slice(0, Math.max(0, MOST_ZONES - defaults.length));
  const all = [...defaults, ...extra].slice(0, MOST_ZONES);
  return {
    kind: "ready",
    city,
    defaults,
    extra,
    all,
    key: zonesKey(all.map((zone) => zone.id)),
    toggle: added.toggle,
    add: added.add,
  };
}
