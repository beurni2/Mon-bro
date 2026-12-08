// S01's geography (spec §2, §19; ux §19, §27), the parts that are rules rather than layout: which
// change each locality and zone offers, what a preview's time left is, the reason a change needs,
// and the Idempotency-Key a change carries (T54). The pages and the server action use these;
// src/geography.test.ts tests them.
import type { GeographyPreviewBody, LocalityListBody } from "./api.ts";

export type GeographyAction = GeographyPreviewBody["action"];

/** A locality or a zone, as S01 names it. */
export interface Target {
  readonly kind: "locality" | "zone";
  readonly id: string;
  readonly name: string;
  /** For a zone: its locality's name ("Ouagadougou"). */
  readonly locality: string | null;
  readonly active: boolean;
}

/** Every locality, then its zones, in the API's order. */
export function targets(list: LocalityListBody): Target[] {
  return list.items.flatMap((locality) => [
    { kind: "locality" as const, id: locality.id, name: locality.name, locality: null, active: locality.active },
    ...locality.zones.map((zone) => ({
      kind: "zone" as const,
      id: zone.id,
      name: zone.name,
      locality: locality.name,
      active: zone.active,
    })),
  ]);
}

export function findTarget(list: LocalityListBody, id: string): Target | null {
  return targets(list).find((target) => target.id === id) ?? null;
}

/** The one change a locality or zone offers: open what's closed, close what's open (spec §2). A
 * zone closes by archiving: it takes no new activity, and what exists keeps its snapshot (T17). */
export function actionFor(target: Pick<Target, "kind" | "active">): GeographyAction {
  if (target.kind === "locality") return target.active ? "deactivate_locality" : "activate_locality";
  return target.active ? "archive_zone" : "activate_zone";
}

/** True for a change that opens a locality or zone. */
export function opens(action: GeographyAction): boolean {
  return action === "activate_locality" || action === "activate_zone";
}

/** True for a change to a locality, rather than a zone. */
export function onLocality(action: GeographyAction): boolean {
  return action === "activate_locality" || action === "deactivate_locality";
}

// The rules every Studio command shares (the reason, the Idempotency-Key, the time left on the API's
// clock) moved to ./command.ts when S03 needed them; S01's pages keep importing them from here.
export { cleanReason, digestOf, keyFor, REASON_MAX, secondsLeft, type CommandKey } from "./command.ts";
