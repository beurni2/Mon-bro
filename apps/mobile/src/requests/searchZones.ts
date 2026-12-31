// Where Trouve-moi ça looks (T17; ADR-097): the buyer's Mes zones, or a guest's kept on this phone, and those added for this
// search alone, which its draft keeps (src/requests/draft.ts). Mes zones never change here.
import { MOST_ZONES } from "../api/daily.ts";
import { useMyZones, type MyZones } from "../daily/zones.tsx";
import type { Place } from "../prefs/guest.ts";
import { useFindDraft } from "./draft.ts";

export type SearchZones =
  | Exclude<MyZones, { kind: "ready" }>
  | {
      kind: "ready";
      city: Place | null;
      defaults: readonly Place[];
      extra: readonly Place[];
      all: readonly Place[];
    };

export function useSearchZones(): SearchZones {
  const mine = useMyZones();
  const { draft } = useFindDraft();
  if (mine.kind !== "ready") return mine;
  const { city, defaults } = mine;
  const extra = (draft?.extraZones ?? [])
    .filter((zone) => !defaults.some((own) => own.id === zone.id))
    .slice(0, Math.max(0, MOST_ZONES - defaults.length));
  return { kind: "ready", city, defaults, extra, all: [...defaults, ...extra] };
}
