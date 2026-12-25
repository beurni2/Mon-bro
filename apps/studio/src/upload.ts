// A file an operator sends to private storage (T14, T15; cat §4.2), an image of the catalogue or a proof: what may be
// sent, a hint before anything is, since the worker decides; the file's facts as Studio's server checks them; and
// where the browser puts it, the API's ticket, kept only under the project's storage origin (./storage.ts).
// src/photos.test.ts and src/photo-steps.test.ts test it.
import { idOf, instant } from "./reading.ts";
import { underStorage, UPLOAD_PATH } from "./storage.ts";

/** The contract's limit on a file: 10 MB. */
export const MAX_BYTES = 10_000_000;

export type FileProblem = "none" | "type" | "size" | "empty";

const typeIn = <T extends string>(types: readonly T[], value: unknown): T | null =>
  types.find((type) => type === value) ?? null;

/** What's wrong with a file before it's sent, by its declared type and size. */
export function fileProblem(
  file: { readonly type: string; readonly size: number } | null,
  types: readonly string[],
): FileProblem | null {
  if (file === null) return "none";
  if (typeIn(types, file.type) === null) return "type";
  if (file.size < 1) return "empty";
  if (file.size > MAX_BYTES) return "size";
  return null;
}

/** What the browser says of the file: its declared type, its exact size and its SHA-256. */
export interface FileFacts<T extends string = string> {
  readonly type: T;
  readonly size: number;
  readonly sha256: string;
}

const SHA256 = /^[0-9a-f]{64}$/u;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The file's facts as the browser sent them, or null for anything Studio's page wouldn't send. */
export function factsOf<T extends string>(value: unknown, types: readonly T[]): FileFacts<T> | null {
  if (!isRecord(value)) return null;
  const type = typeIn(types, value["type"]);
  const size = value["size"];
  const sha256 = value["sha256"];
  if (type === null || typeof sha256 !== "string" || !SHA256.test(sha256)) return null;
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) return null;
  return { type, size, sha256 };
}

/** Where the browser puts the file (UploadTicket): the URL, its headers exactly, and until when. */
export interface Ticket {
  /** What the file is for: the image, or the proof's upload. */
  readonly id: string;
  readonly url: string;
  readonly headers: readonly { readonly name: string; readonly value: string }[];
  readonly expiresAt: string;
  readonly serverTime: string;
}

const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/u;

/** The API's ticket for `id`, kept only with a URL under the storage origin's upload path and plain headers;
 * null otherwise, and nothing is sent (T15). */
export function pickTicket(id: unknown, upload: unknown, storage: string | null): Ticket | null {
  const made = idOf(id);
  if (made === null || !isRecord(upload)) return null;
  const url = underStorage(upload["upload_url"], storage, UPLOAD_PATH);
  const expiresAt = instant(upload["expires_at"]);
  const serverTime = instant(upload["server_time"]);
  if (url === null || expiresAt === null || serverTime === null || !Array.isArray(upload["headers"])) return null;
  const headers: { name: string; value: string }[] = [];
  for (const header of upload["headers"] as readonly unknown[]) {
    if (!isRecord(header) || typeof header["name"] !== "string" || typeof header["value"] !== "string") return null;
    if (!HEADER_NAME.test(header["name"]) || /[\r\n]/u.test(header["value"])) return null;
    headers.push({ name: header["name"], value: header["value"] });
  }
  return { id: made, url, headers, expiresAt, serverTime };
}
