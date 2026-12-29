// S02 / Photo retirée on Studio's server and in its page (cat §4.3; ADR-046, ADR-082; T9, T54, T72): what the
// withdrawal's form sent, the body it makes (the contract's CatalogImageRevoke), and the withdrawal made as the page
// shows it (CatalogImageRevocation), each field checked, so a field the contract adds later never reaches the page
// unread (T9). src/revocation.test.ts tests it.
import { cleanReason, clip, REASON_MAX } from "./command.ts";
import { pickEntry, pickPhoto, type PhotoEntry } from "./photos.ts";

/** What the withdrawal's form held: the reason, and the tick that confirms it. */
export interface RevokeTyped {
  readonly reason: string;
  readonly confirmed: boolean;
}

export type RevokeField = "reason" | "confirm";

/** The contract's body: no replacement, so each product shows none until it's given another photo (T72). */
export interface RevokeBody {
  readonly reason: string;
}

/** What the form sent: the reason kept to a little more than the contract takes, so a reason too long is refused as
 * such rather than cut. */
export function revokeTypedOf(fields: Readonly<Record<string, unknown>>): RevokeTyped {
  const reason = fields["reason"];
  return {
    reason: typeof reason === "string" ? clip(reason, REASON_MAX + 100) : "",
    confirmed: fields["confirm"] === "yes",
  };
}

/** The body the form makes, or what it lacks: a reason and the tick. */
export function revokeBody(typed: RevokeTyped): { readonly body: RevokeBody } | { readonly missing: RevokeField[] } {
  const reason = cleanReason(typed.reason);
  const missing: RevokeField[] = [
    ...(reason === null ? ["reason" as const] : []),
    ...(typed.confirmed ? [] : ["confirm" as const]),
  ];
  return missing.length > 0 || reason === null ? { missing } : { body: { reason } };
}

/** A withdrawal made, as F27 shows it. */
export interface Revocation {
  readonly id: string;
  /** The products that showed the photo, which show none now. */
  readonly entries: readonly PhotoEntry[];
  /** The operator's name, when the API gives one. */
  readonly by: string | null;
  readonly revokedAt: string;
  readonly serverTime: string;
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));

/** The withdrawal as the contract answers it, or null for anything Studio can't read: the photo, withdrawn, and who
 * withdrew it; each product that showed it; and when it took effect. */
export function pickRevocation(value: unknown): Revocation | null {
  if (!isRecord(value) || !Array.isArray(value["entries"])) return null;
  const image = pickPhoto(value["image"], null);
  if (image?.state !== "revoked") return null;
  const { revoked_at: revokedAt, server_time: serverTime } = value;
  if (!isInstant(revokedAt) || !isInstant(serverTime)) return null;
  const entries: PhotoEntry[] = [];
  for (const item of value["entries"] as readonly unknown[]) {
    const entry = isRecord(item) ? pickEntry(item["entry"]) : null;
    if (entry === null) return null;
    entries.push(entry);
  }
  return { id: image.id, entries, by: image.decidedBy, revokedAt, serverTime };
}
