// A file's way to the server (ADR-010; T14, T15; spec §26; docs/plans/stage-1-app-pro-documents.md):
// `POST /v1/uploads` for a signed URL, issued for the caller and one merchant; one `PUT` of the file's
// exact bytes to that URL with exactly the headers the ticket lists; then `GET /v1/uploads/{id}` until
// the worker has checked it. The ticket and its URL live only inside `sendUpload`: never in the query
// cache, a note on the phone, a log or an error, since anyone holding the URL could use it (T15). The
// `PUT` goes to storage without the session's token or a cookie, and follows no redirect, so the file
// reaches only the URL issued for it. The file's bytes are read from its copy before anything is
// asked: a copy gone from the cache, or one whose size changed since it was picked, is refused as
// unreadable (its card asks for another), never sent with a size the server didn't sign for.
//
// A screen holds one `Progress` per picked file, in memory only: the upload's id once the server has
// issued it. A try that failed after that asks where the upload stands before anything else, so a
// file the server already has is never put twice, and one it hasn't gets a fresh URL under the same
// idempotency key (T54: the server signs a new URL for the same pending upload). Once the file has
// reached storage, the same key answers STATE_CONFLICT (services/api, PR #63): the upload is then
// only waited for.
// The buyer's own photo (B06's reference photo, part 4b; B30's evidence, slice 10) goes the same way
// through the buyer's routes, `POST /v1/me/uploads` and `GET /v1/me/uploads/{id}`, under no merchant
// (`sendMyUpload`). A shop's recording about its product (ADR-092) goes through its branch's (`sendRecording`).
import { fetch as expoFetch } from "expo/fetch";
import { File } from "expo-file-system";
import { useMemo, useRef } from "react";

import { commandHeaders } from "./commands.ts";
import { FailureError, fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isBuyerUpload, isShopRecordingUpload, isTicket, isUpload, isVoiceTicket } from "./shapes.ts";

/** `audio/mp4`: what a shop says about its product (ADR-092), as the recorder writes it. */
export type UploadType = "image/jpeg" | "image/png" | "application/pdf" | "audio/mp4";
/** The shop's photos of the actual item an offer proposes (T71), its own of a product it sells (ADR-104), and those it
 * adds to its own case (M19), among them. */
export type UploadPurpose =
  "branch_photo" | "verification_document" | "catalog_photo" | "offer_photo" | "product_photo" | "case_evidence";
export type Rejection = "type" | "size" | "unreadable";

/** The contract's limit on a file (UploadCreate.byte_size). */
export const MAX_BYTES = 10_000_000;

/** A file picked on the phone (src/pro/picked.ts), kept in memory only: where its copy is, its type,
 * its exact size, and the idempotency key of its upload, made once when it was picked. */
export type LocalFile = {
  readonly uri: string;
  readonly type: UploadType;
  readonly size: number;
  readonly key: string;
};

/** How far one file's upload got, across tries; `ready` once the worker has accepted it. */
export type Progress = { uploadId: string | null; ready: boolean };
export const newProgress = (): Progress => ({ uploadId: null, ready: false });

/** A screen's uploads in progress, by their file's key, for as long as the screen is open. */
export function useProgress(): (key: string) => Progress {
  const held = useRef(new Map<string, Progress>());
  return useMemo(
    () => (key: string) => {
      const known = held.current.get(key);
      if (known) return known;
      const started = newProgress();
      held.current.set(key, started);
      return started;
    },
    [],
  );
}

export type Sent =
  | { kind: "ready"; uploadId: string }
  | { kind: "rejected"; reason: Rejection | null }
  /** Still being checked after POLLS tries: the file is on the server, and a later try only asks. */
  | { kind: "slow" }
  /** The server no longer has this file's upload (its URL ran out long ago): only another pick, with
   * a key of its own, can start one. */
  | { kind: "gone" };

/** One `PUT` to storage; resolves with the HTTP status, rejects when nothing came back. */
export type Put = (request: {
  url: string;
  headers: Record<string, string>;
  body: Uint8Array;
  signal: AbortSignal;
}) => Promise<number>;

export type Deps = { put: Put; read: (uri: string) => Promise<Uint8Array>; wait: (ms: number) => Promise<void> };

/** How long one `PUT` may take: 10 MB on a weak 3G connection (about 500 kbit/s) takes close to three
 * minutes. */
export const PUT_TIMEOUT_MS = 240_000;
export const POLL_MS = 2_000;
/** The worker's check usually takes seconds, and the worker looks again at most a minute after the
 * signing (services/api's upload worker, PR #63): 30 tries, about a minute. */
export const POLLS = 30;

/** The `PUT` itself: the bytes only (a Blob would add a Content-Type of its own), without the
 * session's cookies, and refused if storage answers with a redirect. */
export const putToStorage: Put = async ({ url, headers, body, signal }) => {
  const response = await expoFetch(url, {
    method: "PUT",
    headers,
    body,
    credentials: "omit",
    redirect: "error",
    signal,
  });
  return response.status;
};

const defaults: Deps = {
  put: putToStorage,
  read: (uri) => new File(uri).bytes(),
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/** Raised inside `sendUpload` when the upload asked about is no more (NOT_FOUND). */
class Gone extends Error {}

/** What the engine reads of an upload's state, a merchant's or the buyer's own. */
type State = { id: string; status: string; rejection?: Rejection | undefined };

/** The signed address one `PUT` goes to, with exactly its headers (T15). */
type Ticket = { id: string; url: string; headers: readonly { name: string; value: string }[] };

/** Where one kind of upload is asked for and read: a merchant's, the buyer's own, or a branch's recording. */
type Way = {
  ticket: (send: Send, file: LocalFile) => Promise<Ticket>;
  state: (send: Send, uploadId: string) => Promise<State>;
};

/** Merchants' uploads and the buyer's own: two addresses, the same two answers. */
const uploadWay = (
  path: string,
  body: (file: LocalFile) => object,
  guard: (value: unknown) => value is State,
): Way => ({
  ticket: async (send, file) => {
    const { data } = await fetched(
      send,
      { method: "POST", path, body: body(file), headers: commandHeaders(file.key) },
      isTicket,
    );
    return { id: data.upload_id, url: data.upload_url, headers: data.headers };
  },
  state: async (send, uploadId) =>
    (await fetched(send, { method: "GET", path: `${path}/{upload_id}`, params: { upload_id: uploadId } }, guard)).data,
});

const merchantWay = (purpose: UploadPurpose, merchantId: string): Way =>
  uploadWay(
    "/v1/uploads",
    (file) => ({ purpose, content_type: file.type, byte_size: file.size, merchant_id: merchantId }),
    isUpload,
  );

/** What the buyer's own photo is for: a request's reference photo, which eligible shops read, or a
 * support case's evidence (B30), which only Mon Bro's support reads. */
export type BuyerPurpose = "request_photo" | "case_evidence";

/** The buyer's own photo (`createMyUpload`, `getMyUpload`): private, the worker re-encodes it and
 * strips its location before anyone reads it (T14). */
const buyerWay = (purpose: BuyerPurpose): Way =>
  uploadWay(
    "/v1/me/uploads",
    (file) => ({ purpose, content_type: file.type, byte_size: file.size }),
    (value): value is State => isBuyerUpload(value) && value.purpose === purpose,
  );

/** What a branch says of a product, recorded (ADR-092; `createShopRecording`, `getShopRecordingUpload`). */
const recordingWay = (branchId: string): Way => ({
  ticket: async (send, file) => {
    const { data } = await fetched(
      send,
      {
        method: "POST",
        path: "/v1/branches/{branch_id}/recordings",
        params: { branch_id: branchId },
        body: { content_type: file.type, byte_size: file.size },
        headers: commandHeaders(file.key),
      },
      isVoiceTicket,
    );
    return { id: data.recording_id, url: data.upload_url, headers: data.headers };
  },
  state: async (send, recordingId) => {
    const { data } = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/recordings/{recording_id}",
        params: { branch_id: branchId, recording_id: recordingId },
      },
      isShopRecordingUpload,
    );
    // Why it was refused changes nothing for the shop: only another recording can go.
    return { id: data.id, status: data.status };
  },
});

async function readUpload(send: Send, way: Way, uploadId: string): Promise<State> {
  try {
    return await way.state(send, uploadId);
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") throw new Gone();
    throw error;
  }
}

/** Where the buyer's upload stands, for a draft that keeps it by its id: "ready", still being
 * checked, or "gone" when the server no longer has it (unattached for a day, FQ40) or refused it.
 * Throws a FailureError when the server couldn't be reached. */
export async function myUploadState(
  send: Send,
  uploadId: string,
  purpose: BuyerPurpose = "request_photo",
): Promise<"ready" | "checking" | "gone"> {
  try {
    const upload = await readUpload(send, buyerWay(purpose), uploadId);
    return upload.status === "ready" ? "ready" : upload.status === "rejected" ? "gone" : "checking";
  } catch (error) {
    if (error instanceof Gone) return "gone";
    throw error;
  }
}

function settled(upload: State, progress: Progress): Sent | null {
  if (upload.status === "ready") {
    progress.ready = true;
    return { kind: "ready", uploadId: upload.id };
  }
  if (upload.status === "rejected") return { kind: "rejected", reason: upload.rejection ?? null };
  return null;
}

/** Sends one picked file for a merchant, or finds where its earlier try stands, and waits for the
 * worker's check. Throws a FailureError when the server or storage couldn't be reached or refused
 * the request itself; the screen keeps `progress` and the file for its next try. */
export async function sendUpload(
  send: Send,
  file: LocalFile,
  purpose: UploadPurpose,
  merchantId: string,
  progress: Progress,
  deps: Deps = defaults,
): Promise<Sent> {
  return await sendBy(send, merchantWay(purpose, merchantId), file, progress, deps);
}

/** Sends the buyer's own photo the same way, under no merchant. */
export async function sendMyUpload(
  send: Send,
  file: LocalFile,
  progress: Progress,
  deps: Deps = defaults,
  purpose: BuyerPurpose = "request_photo",
): Promise<Sent> {
  return await sendBy(send, buyerWay(purpose), file, progress, deps);
}

/** Sends a shop's recording about its product the same way, for its branch (ADR-092). */
export async function sendRecording(
  send: Send,
  file: LocalFile,
  branchId: string,
  progress: Progress,
  deps: Deps = defaults,
): Promise<Sent> {
  return await sendBy(send, recordingWay(branchId), file, progress, deps);
}

async function sendBy(send: Send, way: Way, file: LocalFile, progress: Progress, deps: Deps): Promise<Sent> {
  try {
    return await attempt(send, way, file, progress, deps);
  } catch (error) {
    if (error instanceof Gone) return { kind: "gone" };
    throw error;
  }
}

async function attempt(send: Send, way: Way, file: LocalFile, progress: Progress, deps: Deps): Promise<Sent> {
  if (progress.ready && progress.uploadId !== null) return { kind: "ready", uploadId: progress.uploadId };
  let upload: State | null = null;
  if (progress.uploadId !== null) {
    upload = await readUpload(send, way, progress.uploadId);
    const done = settled(upload, progress);
    if (done) return done;
  }
  if (upload === null || upload.status === "pending") {
    let bytes: Uint8Array;
    try {
      bytes = await deps.read(file.uri);
    } catch {
      return { kind: "rejected", reason: "unreadable" };
    }
    if (bytes.length !== file.size) return { kind: "rejected", reason: "unreadable" };
    let ticket;
    try {
      ticket = await way.ticket(send, file);
    } catch (error) {
      // The file reached storage since: nothing to put again, only the check to wait for (and with
      // no upload known to wait for, none this key can still make).
      const arrived = error instanceof FailureError && error.failure.kind === "stateConflict";
      if (!arrived) throw error;
      if (progress.uploadId === null) throw new Gone();
      return await waitFor(send, way, progress.uploadId, progress, deps);
    }
    progress.uploadId = ticket.id;
    const headers = Object.fromEntries(ticket.headers.map((header) => [header.name, header.value]));
    // The type storage will be told is the one the server was asked for, and the bytes' own
    // (src/pro/picked.ts reads it from them).
    const declared = ticket.headers.find((header) => header.name.toLowerCase() === "content-type");
    if (declared && declared.value.toLowerCase() !== file.type) throw new FailureError({ kind: "unavailable" });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, PUT_TIMEOUT_MS);
    let status: number;
    try {
      status = await deps.put({ url: ticket.url, headers, body: bytes, signal: controller.signal });
    } catch {
      throw new FailureError({ kind: "offline" });
    } finally {
      clearTimeout(timer);
    }
    // Refused by storage: the URL ran out, or this file is already there from a try whose answer was
    // lost. The upload's state says which.
    if (status < 200 || status > 299) {
      upload = await readUpload(send, way, ticket.id);
      const done = settled(upload, progress);
      if (done) return done;
      if (upload.status === "pending") throw new FailureError({ kind: "unavailable" });
    }
  }
  if (progress.uploadId === null) throw new FailureError({ kind: "unavailable" });
  return await waitFor(send, way, progress.uploadId, progress, deps);
}

/** Asks where the upload stands until the worker has decided, for at most POLLS tries. */
async function waitFor(send: Send, way: Way, uploadId: string, progress: Progress, deps: Deps): Promise<Sent> {
  for (let poll = 0; poll < POLLS; poll += 1) {
    if (poll > 0) await deps.wait(POLL_MS);
    const done = settled(await readUpload(send, way, uploadId), progress);
    if (done) return done;
  }
  return { kind: "slow" };
}
