// A private file's upload on Studio's server (T14, T15, T54): ask where the browser may put one file. The page then
// puts it there itself (./send-file.ts): Studio's server never holds the bytes. An image of the catalogue (S02;
// ADR-046) and a proof (S07) each have their own door: the operation asked, and the types it takes.
// - One command, with an Idempotency-Key kept while the file is the same (its type, its size and its SHA-256, worked
//   out in the browser; src/command.ts keyFor): a double press, a retry after a lost answer, or a retry after the
//   file's `PUT` failed returns the same upload with a freshly signed URL, never a second one. Once the file has
//   arrived, the same key answers STATE_CONFLICT, and the page goes on. Another file takes a new key. The page makes
//   its first key itself, so a send whose answer was lost, even Studio's own, goes again under the same key.
// - A send that got no answer stays in doubt until an answer to its own key settles it (`unanswered`,
//   src/command.ts unansweredAfter), so a refusal for another file never says nothing changed while the first may
//   have made one.
// - The ticket is kept only under the storage origin's upload path (src/upload.ts pickTicket), and only when it
//   declares the file's own type, else nothing is sent (T15). It goes back only to the page that asked, never into
//   its address, a cookie, a log or the page's HTML.
// - Without a storage origin (SUPABASE_URL, src/config.ts storageOrigin), nothing is asked.
// The state the browser sends back is checked before it's used (uploadStateOf).
import { randomUUID } from "node:crypto";

import { call } from "../../src/api.ts";
import {
  answerOf,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  pressOf,
  unansweredAfter,
  unansweredOf,
} from "../../src/command.ts";
import { idOf } from "../../src/reading.ts";
import type { StudioRole } from "../../src/roles.ts";
import { pickTicket, type FileFacts, type Ticket } from "../../src/upload.ts";
import { viewerRoles } from "../../src/viewer.ts";

/** What a file is sent for: the operation that signs its URL, and where its answer holds what it made. */
export interface UploadDoor<Body> {
  readonly operation: "createStudioCatalogUpload" | "createStudioProofUpload";
  readonly path: string;
  readonly made: (answer: Body) => { readonly id: unknown; readonly upload: unknown };
}

/** The page's command: the key and the file it was sent for, and what it made once known. */
export interface UploadState {
  readonly command?: CommandKey;
  readonly made?: string;
  /** The key of a send that got no answer and may have made something ("*" for several). */
  readonly unanswered?: string;
}

/** How asking ended, as the page says it. Each but the session's end carries the state to keep. */
export type TicketOutcome =
  | { readonly kind: "ticket"; readonly state: UploadState; readonly ticket: Ticket }
  /** STATE_CONFLICT on this file's key: its file arrived, from an attempt whose answer was lost. */
  | { readonly kind: "arrived"; readonly state: UploadState; readonly made: string | null }
  /** The API refused the file's type or size (Studio's own check said nothing). */
  | { readonly kind: "file"; readonly state: UploadState; readonly problem: "type" | "size" | "empty" }
  /** No answer: it may have been made; the same file sends the same key. */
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
   * declaring another type): it's made, nothing is sent. */
  | { readonly kind: "mismatch"; readonly state: UploadState; readonly made: string | null }
  | { readonly kind: "ended" };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The state the browser sent back, checked: the key and its file, what it made, and a send in doubt;
 * anything malformed is the state before any send. */
export function uploadStateOf(value: unknown): UploadState {
  if (!isRecord(value)) return {};
  const doubt = unansweredOf(value["unanswered"]);
  const command = commandOf(value["command"]);
  if (command === null) return doubt;
  const made = idOf(value["made"]);
  return made === null ? { command, ...doubt } : { command, made, ...doubt };
}

/** Asks where to put the file. */
export async function askTicket<Body>(
  door: UploadDoor<Body>,
  previous: UploadState,
  facts: FileFacts,
  token: string,
  mock: string | undefined,
  storage: string | null,
): Promise<TicketOutcome> {
  if (storage === null) return { kind: "unconfigured", state: previous };
  const command = await keyFor(
    previous.command,
    await digestOf({ type: facts.type, size: facts.size, sha256: facts.sha256 }),
    pressOf(null),
  );
  const result = await call<Body>(door.operation, {
    method: "post",
    path: door.path,
    body: { content_type: facts.type, byte_size: facts.size },
    token,
    idempotencyKey: command.key,
    mock,
  });
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was.
  const doubt = unansweredOf(unansweredAfter(previous.unanswered, command.key, answerOf(result)));
  // Another file, another key: what the last one made isn't this one's.
  const same = previous.command?.key === command.key;
  const kept: UploadState =
    same && previous.made !== undefined ? { command, made: previous.made, ...doubt } : { command, ...doubt };
  if (result.ok) {
    const answer = isRecord(result.data) ? door.made(result.data) : { id: null, upload: null };
    const made = idOf(answer.id);
    const state: UploadState = made === null ? kept : { command, made, ...doubt };
    const ticket = pickTicket(answer.id, answer.upload, storage);
    // Storage is told the type the API was asked for, the file's own, or nothing is sent.
    const declared = ticket?.headers.find((header) => header.name.toLowerCase() === "content-type");
    if (ticket === null || declared?.value.toLowerCase() !== facts.type) {
      return { kind: "mismatch", state, made: state.made ?? null };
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
      return { kind: "arrived", state: kept, made: kept.made ?? null };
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
