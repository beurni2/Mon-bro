// S02 / Photo retirée on Studio's server and in its page (cat §4.3; ADR-046; T9, T54, T72): what the
// revocation's form sent, the body it makes (the contract's CatalogImageRevoke), and the revocation
// made as the page shows it (CatalogImageRevocation), each field checked, so a field the contract adds
// later never reaches the page unread (T9). src/revocation.test.ts tests it.
import { cleanReason, clip, REASON_MAX } from "./command.ts";
import { photoIdOf, pickEntry, pickPhoto, type PhotoEntry, type PhotoKind } from "./photos.ts";

/** What the revocation's form held: the reason, the replacement chosen ("" for none: the labelled
 * placeholder; null when the form asked and nothing was chosen, as after a replacement refused), and
 * the tick that confirms it. */
export interface RevokeTyped {
  readonly reason: string;
  readonly replacement: string | null;
  readonly confirmed: boolean;
}

export type RevokeField = "reason" | "replacement" | "confirm";

export interface RevokeBody {
  readonly reason: string;
  readonly replacement_image_id?: string;
}

/** What the form sent: the reason kept to a little more than the contract takes, so a reason too
 * long is refused as such rather than cut; a replacement only as an image's id, anything else kept
 * as sent so it's refused; none sent by a form that offered the choice (`asked`) is no choice, never
 * the labelled placeholder. */
export function revokeTypedOf(fields: Readonly<Record<string, unknown>>): RevokeTyped {
  const reason = fields["reason"];
  const replacement = fields["replacement"];
  return {
    reason: typeof reason === "string" ? clip(reason, REASON_MAX + 100) : "",
    replacement: typeof replacement === "string" ? clip(replacement, 100) : fields["asked"] === "yes" ? null : "",
    confirmed: fields["confirm"] === "yes",
  };
}

/** The body the form makes, or what it lacks: a reason, a replacement Studio would send, and the
 * tick. Without a replacement, the entries show the labelled placeholder. */
export function revokeBody(typed: RevokeTyped): { readonly body: RevokeBody } | { readonly missing: RevokeField[] } {
  const missing: RevokeField[] = [];
  const reason = cleanReason(typed.reason);
  if (reason === null) missing.push("reason");
  const replacement = typed.replacement === "" ? null : photoIdOf(typed.replacement);
  if (typed.replacement !== "" && replacement === null) missing.push("replacement");
  if (!typed.confirmed) missing.push("confirm");
  if (missing.length > 0 || reason === null) return { missing };
  return { body: { reason, ...(replacement === null ? {} : { replacement_image_id: replacement }) } };
}

/** What one entry that showed the image shows now: the replacement named, once its derivatives are
 * made, or the labelled placeholder. */
export interface Replacement {
  readonly entry: PhotoEntry;
  readonly nowShows: "image" | "placeholder";
  /** With "image": the one it shows. */
  readonly imageId: string | null;
}

/** A revocation made, as F27 shows it. */
export interface Revocation {
  readonly id: string;
  readonly version: number;
  readonly kind: PhotoKind | null;
  readonly entries: readonly Replacement[];
  readonly reason: string;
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

function pickReplacement(value: unknown): Replacement | null {
  if (!isRecord(value)) return null;
  const entry = pickEntry(value["entry"]);
  const nowShows = value["now_shows"] === "image" || value["now_shows"] === "placeholder" ? value["now_shows"] : null;
  if (entry === null || nowShows === null) return null;
  const imageId = value["image_id"] === undefined ? null : photoIdOf(value["image_id"]);
  if (value["image_id"] !== undefined && imageId === null) return null;
  // The image it shows comes with "image", and only then.
  if ((nowShows === "image") !== (imageId !== null)) return null;
  return { entry, nowShows, imageId };
}

/** The revocation as the contract answers it, or null for anything Studio can't read: the image,
 * revoked, with its reason and who revoked it; each entry that showed it and what it shows now; and
 * when it took effect. */
export function pickRevocation(value: unknown): Revocation | null {
  if (!isRecord(value) || !Array.isArray(value["entries"])) return null;
  const image = pickPhoto(value["image"], null);
  if (image?.state !== "revoked" || image.reason === null) return null;
  const { revoked_at: revokedAt, server_time: serverTime } = value;
  if (!isInstant(revokedAt) || !isInstant(serverTime)) return null;
  const entries: Replacement[] = [];
  for (const item of value["entries"] as readonly unknown[]) {
    const replacement = pickReplacement(item);
    if (replacement === null) return null;
    entries.push(replacement);
  }
  return {
    id: image.id,
    version: image.version,
    kind: image.kind,
    entries,
    reason: image.reason,
    by: image.decidedBy,
    revokedAt,
    serverTime,
  };
}
