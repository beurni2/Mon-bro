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

/** Seconds the preview had left when the API answered, on the API's clock (T1): the page counts
 * down from there with the browser's monotonic clock, never comparing its own date to
 * `expires_at`. */
export function secondsLeft(preview: Pick<GeographyPreviewBody, "expires_at" | "server_time">): number {
  return Math.max(0, (Date.parse(preview.expires_at) - Date.parse(preview.server_time)) / 1000);
}

/** The contract's reason: 1 to 500 characters, starting and ending with a non-space. */
export const REASON_MAX = 500;

/** The reason as Studio sends it, trimmed, or null when there's none or it's too long. Studio asks
 * a reason for every change (ux §19's review lists the operator's reason). */
export function cleanReason(typed: string): string | null {
  const reason = typed.trim();
  return reason.length === 0 || reason.length > REASON_MAX ? null : reason;
}

/** A command's key and the body it was last sent with (its digest). */
export interface CommandKey {
  readonly key: string;
  /** The digest of the body the key was last sent with; null before the first send. */
  readonly sentFor: string | null;
}

/**
 * The key to send a body with (T54): the same key while the body is the same, so a double press
 * or a retry after a lost answer returns the first receipt; a new key once the body changed (an
 * edited reason), since the same key with another body is IDEMPOTENCY_MISMATCH. If the first
 * attempt had gone through, the new key meets the applied preview's refusal, never a second change.
 */
export function keyFor(current: CommandKey, digest: string, makeKey: () => string): CommandKey {
  if (current.sentFor === null || current.sentFor === digest) return { key: current.key, sentFor: digest };
  return { key: makeKey(), sentFor: digest };
}

/** A body's digest, to tell whether a retry sends the same body. */
export async function digestOf(body: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Buffer.from(hash).toString("base64url");
}
