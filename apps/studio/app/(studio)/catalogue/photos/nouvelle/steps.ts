// S02 / Photothèque's upload on Studio's server (cat §4.2; ADR-046; T14, T15, T54): ask where the
// browser may put one file. The server action (./actions.ts) runs it for the upload's page
// (./upload.tsx), which then puts the file there itself: Studio's server never holds the bytes.
// - One command, `createStudioCatalogUpload`, with an Idempotency-Key kept while the file is the same
//   (its type, its size and its SHA-256, worked out in the browser; src/command.ts keyFor): a double
//   press, a retry after a lost answer, or a retry after the file's `PUT` failed returns the same
//   image with a freshly signed URL, never a second image. Once the file has arrived, the same key
//   answers STATE_CONFLICT, and the page goes to the image. Another file takes a new key. The page
//   makes its first key itself (./upload.tsx), so a send whose answer was lost, even Studio's own,
//   goes again under the same key.
// - A send that got no answer stays in doubt until an answer to its own key settles it
//   (`unanswered`, src/command.ts unansweredAfter), so a refusal for another file never says nothing
//   changed while the first may have made an image.
// - The ticket is kept only under the storage origin's upload path (src/photos.ts pickTicket), and
//   only when it declares the file's own type, else nothing is sent (T15). It goes back only to the
//   page that asked, never into its address, a cookie, a log or the page's HTML.
// - Without a storage origin (SUPABASE_URL, src/config.ts storageOrigin), nothing is asked.
// The state the browser sends back is checked before it's used (uploadStateOf); the file's facts too
// (factsOf), since the API's answer about the file is only as good as what Studio asked.
import { randomUUID } from "node:crypto";

import { call, type CatalogImageUploadBody } from "../../../../../src/api.ts";
import {
  answerOf,
  commandOf,
  digestOf,
  keyFor,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../src/command.ts";
import {
  CONTENT_TYPES,
  MAX_BYTES,
  photoIdOf,
  pickTicket,
  type ContentType,
  type Ticket,
} from "../../../../../src/photos.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** What the browser says of the file: its declared type, its exact size and its SHA-256. */
export interface FileFacts {
  readonly type: ContentType;
  readonly size: number;
  readonly sha256: string;
}

/** The page's command: the key and the file it was sent for, and the image it made once known. */
export interface UploadState {
  readonly command?: CommandKey;
  readonly image?: string;
  /** The key of a send that got no answer and may have made an image ("*" for several). */
  readonly unanswered?: string;
}

/** How asking ended, as the page says it. Each but the session's end carries the state to keep. */
export type TicketOutcome =
  | { readonly kind: "ticket"; readonly state: UploadState; readonly ticket: Ticket }
  /** STATE_CONFLICT on this file's key: its file arrived, from an attempt whose answer was lost. */
  | { readonly kind: "arrived"; readonly state: UploadState; readonly image: string | null }
  /** The API refused the file's type or size (Studio's own check said nothing). */
  | { readonly kind: "file"; readonly state: UploadState; readonly problem: "type" | "size" | "empty" }
  /** No answer: the image may have been made; the same file sends the same key. */
  | { readonly kind: "unknown"; readonly state: UploadState }
  | { readonly kind: "refused"; readonly state: UploadState; readonly reference: string }
  | {
      readonly kind: "forbidden";
      readonly state: UploadState;
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
    }
  /** No storage origin: nothing is asked. */
  | { readonly kind: "unconfigured"; readonly state: UploadState }
  /** A ticket Studio won't send a file to (elsewhere than the storage origin's upload path, or
   * declaring another type): the image exists, nothing is sent. */
  | { readonly kind: "mismatch"; readonly state: UploadState; readonly image: string | null }
  | { readonly kind: "ended" };

const SHA256 = /^[0-9a-f]{64}$/u;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The file's facts as the browser sent them, or null for anything Studio's page wouldn't send. */
export function factsOf(value: unknown): FileFacts | null {
  if (!isRecord(value)) return null;
  const type = CONTENT_TYPES.find((choice) => choice === value["type"]);
  const size = value["size"];
  const sha256 = value["sha256"];
  if (type === undefined || typeof sha256 !== "string" || !SHA256.test(sha256)) return null;
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) return null;
  return { type, size, sha256 };
}

/** The state the browser sent back, checked: the key and its file, the image, and a send in doubt;
 * anything malformed is the state before any send. */
export function uploadStateOf(value: unknown): UploadState {
  if (!isRecord(value)) return {};
  const doubt = unansweredOf(value["unanswered"]);
  const command = commandOf(value["command"]);
  if (command === null) return doubt;
  const image = photoIdOf(value["image"]);
  return image === null ? { command, ...doubt } : { command, image, ...doubt };
}

/** Asks where to put the file. */
export async function askTicket(
  previous: UploadState,
  facts: FileFacts,
  token: string,
  mock: string | undefined,
  storage: string | null,
): Promise<TicketOutcome> {
  if (storage === null) return { kind: "unconfigured", state: previous };
  const command = keyFor(
    previous.command ?? { key: randomUUID(), sentFor: null },
    await digestOf({ type: facts.type, size: facts.size, sha256: facts.sha256 }),
    randomUUID,
  );
  const result = await call<CatalogImageUploadBody>("createStudioCatalogUpload", {
    method: "post",
    path: "/v1/studio/catalog-images",
    body: { content_type: facts.type, byte_size: facts.size },
    token,
    idempotencyKey: command.key,
    mock,
  });
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was.
  const doubt = unansweredOf(unansweredAfter(previous.unanswered, command.key, answerOf(result)));
  // Another file, another key: the image the last one made isn't this one's.
  const same = previous.command?.key === command.key;
  const kept: UploadState =
    same && previous.image !== undefined ? { command, image: previous.image, ...doubt } : { command, ...doubt };
  if (result.ok) {
    const image = isRecord(result.data) ? photoIdOf(result.data["image_id"]) : null;
    const state: UploadState = image === null ? kept : { command, image, ...doubt };
    const ticket = pickTicket(result.data, storage);
    // Storage is told the type the API was asked for, the file's own, or nothing is sent.
    const declared = ticket?.headers.find((header) => header.name.toLowerCase() === "content-type");
    if (ticket === null || declared?.value.toLowerCase() !== facts.type) {
      return { kind: "mismatch", state, image: state.image ?? null };
    }
    return { kind: "ticket", state, ticket };
  }
  if (result.kind === "unreachable") return { kind: "unknown", state: kept };
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "FORBIDDEN":
      return { kind: "forbidden", state: kept, roles: await viewerRoles(), reference };
    case "STATE_CONFLICT":
      return { kind: "arrived", state: kept, image: kept.image ?? null };
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the file), but a new key is the way out; the key
      // stays in doubt, since the API keeps a key only for a command it made.
      return { kind: "refused", state: { command: { key: randomUUID(), sentFor: null }, ...doubt }, reference };
    default:
      if (code === "INVALID_REQUEST" && result.error.param === "content_type") {
        return { kind: "file", state: kept, problem: "type" };
      }
      if (code === "INVALID_REQUEST" && result.error.param === "byte_size") {
        // Studio's own check let the size through (factsOf): the API's limit is the one that holds.
        return { kind: "file", state: kept, problem: "size" };
      }
      return { kind: "refused", state: kept, reference };
  }
}
