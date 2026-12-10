// A file's way to the server (src/api/uploads.ts, src/pro/picked.ts; ADR-010; T14, T15, T54):
// - `POST /v1/uploads` with the purpose, the type, the exact size and the merchant, under the pick's
//   own key; one `PUT` to the ticket's URL with exactly its headers and the file's bytes, without the
//   session's token; then `GET /v1/uploads/{id}` until ready, or refused with its reason;
// - a try after a failure asks where the upload stands first: a file the server has is never put
//   twice, and one it hasn't goes again under the same key;
// - the ticket's URL is never kept: not in the phone's storage, the cache or an error;
// - a picked file of another type, empty or over 10 MB is refused before anything is sent, and the
//   pickers' copies are deleted, one by one and all at sign-out, never a file outside their folders.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";

import type { Answer, ApiRequest } from "../src/api/http.ts";
import { FailureError } from "../src/api/query.ts";
import { isTicket, isUpload } from "../src/api/shapes.ts";
import {
  MAX_BYTES,
  newProgress,
  POLLS,
  putToStorage,
  sendUpload,
  type Deps,
  type LocalFile,
} from "../src/api/uploads.ts";
import { forgetPicked, isPickerCopy, pickDocument, pickPhoto, purgePicked, sniffed } from "../src/pro/picked.ts";
import {
  CACHE,
  filesLeft,
  HEADS,
  loseFile,
  nextDocument,
  nextPhoto,
  putFile,
  refuseCamera,
  resetFiles,
} from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const URL_SENTINEL = "https://storage.example.invalid/upload/sign/pending/upl_1?token=ticket-sentinel-91";
const ticket = {
  upload_id: "upl_1",
  upload_url: URL_SENTINEL,
  headers: [
    { name: "Content-Type", value: "image/jpeg" },
    { name: "Cache-Control", value: "no-store" },
  ],
  expires_at: "2026-12-09T08:15:00.000Z",
  server_time: "2026-12-09T08:00:00.000Z",
};
const state = (status: string, more: object = {}) => ({
  id: "upl_1",
  purpose: "branch_photo",
  content_type: "image/jpeg",
  status,
  created_at: "2026-12-09T08:00:00.000Z",
  ...more,
});
const ok = (status: number, body: unknown): Answer => ({ kind: "ok", status, body, serverTime: null });
const refused = (status: number, code: string): Answer => ({
  kind: "refused",
  status,
  error: { code, message: "x", request_id: "r" } as never,
  retryAfter: null,
});

/** A fake server for one upload: answers in turn per route, records every request. */
function server(answers: Record<string, Answer[]>) {
  const requests: ApiRequest[] = [];
  const send = (request: ApiRequest): Promise<Answer> => {
    requests.push(request);
    const route = `${request.method} ${request.path}`;
    const next = answers[route]?.shift();
    if (!next) throw new Error(`no answer for ${route}`);
    return Promise.resolve(next);
  };
  return { send, requests };
}

const photo: LocalFile = { uri: `${CACHE}ImagePicker/facade.jpg`, type: "image/jpeg", size: 240_000, key: "key-photo" };

function storage(...statuses: (number | Error)[]) {
  const puts: Parameters<Deps["put"]>[0][] = [];
  const waits: number[] = [];
  const deps: Deps = {
    put: (request) => {
      puts.push(request);
      const next = statuses.shift() ?? 200;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
    read: (uri) => new File(uri).bytes(),
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  };
  return { deps, puts, waits };
}

beforeEach(() => {
  resetFiles();
  SecureStore.__items.clear();
  // The photo's copy, as the gallery left it.
  putFile(photo.uri, photo.size);
});

test("one ticket, one PUT of the file with exactly the ticket's headers and no token, then ready", async () => {
  const { send, requests } = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [
      ok(200, state("processing")),
      ok(200, state("ready", { ready_at: "2026-12-09T08:00:04Z" })),
    ],
  });
  const { deps, puts, waits } = storage(200);
  const progress = newProgress();

  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });

  const [create] = requests;
  expect(create?.body).toEqual({
    purpose: "branch_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    merchant_id: "mer_1",
  });
  expect(create?.headers).toEqual({ "Idempotency-Key": "key-photo" });
  expect(puts).toHaveLength(1);
  expect(puts[0]?.url).toBe(URL_SENTINEL);
  // The copy's exact bytes, as read before anything was asked.
  expect(puts[0]?.body).toHaveLength(240_000);
  expect([...(puts[0]?.body.slice(0, 4) ?? [])]).toEqual(HEADS.jpg);
  expect(puts[0]?.headers).toEqual({ "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
  expect(requests.slice(1).map((one) => one.params)).toEqual([{ upload_id: "upl_1" }, { upload_id: "upl_1" }]);
  expect(waits).toEqual([2000]);
  expect(progress).toEqual({ uploadId: "upl_1", ready: true });
  // Once ready, a later step's retry asks nothing more.
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });
  expect(requests).toHaveLength(3);
});

test("a file the worker refuses comes back with its reason", async () => {
  const { send } = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [ok(200, state("rejected", { rejection: "unreadable" }))],
  });
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", newProgress(), storage(200).deps)).resolves.toEqual({
    kind: "rejected",
    reason: "unreadable",
  });
});

test("still being checked after about a minute is slow; the next try only asks, and puts nothing again", async () => {
  const processing = Array.from({ length: POLLS }, () => ok(200, state("processing")));
  const { send, requests } = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [...processing, ok(200, state("ready"))],
  });
  const { deps, puts, waits } = storage(200);
  const progress = newProgress();
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({ kind: "slow" });
  expect(waits).toHaveLength(POLLS - 1);
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });
  expect(puts).toHaveLength(1);
  expect(requests.filter((one) => one.method === "POST")).toHaveLength(1);
});

test("a PUT that never answered: offline; the retry finds the upload pending and puts again under the same key", async () => {
  const { send, requests } = server({
    "POST /v1/uploads": [ok(201, ticket), ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [ok(200, state("pending")), ok(200, state("ready"))],
  });
  const { deps, puts } = storage(new TypeError("Network request failed"), 200);
  const progress = newProgress();
  const first = sendUpload(send, photo, "branch_photo", "mer_1", progress, deps);
  await expect(first).rejects.toEqual(new FailureError({ kind: "offline" }));
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });
  const keys = requests.filter((one) => one.method === "POST").map((one) => one.headers?.["Idempotency-Key"]);
  expect(keys).toEqual(["key-photo", "key-photo"]);
  expect(puts).toHaveLength(2);
});

test("a PUT whose answer was lost: the retry finds the file already being checked, and puts nothing twice", async () => {
  const { send, requests } = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [ok(200, state("processing")), ok(200, state("ready"))],
  });
  const { deps, puts } = storage(new TypeError("Network request failed"));
  const progress = newProgress();
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).rejects.toBeInstanceOf(FailureError);
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });
  expect(puts).toHaveLength(1);
  expect(requests.filter((one) => one.method === "POST")).toHaveLength(1);
});

test("storage refusing the PUT: already there goes on to the check; still pending is unavailable", async () => {
  const there = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [ok(200, state("processing")), ok(200, state("ready"))],
  });
  await expect(
    sendUpload(there.send, photo, "branch_photo", "mer_1", newProgress(), storage(409).deps),
  ).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });
  const expired = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [ok(200, state("pending"))],
  });
  await expect(
    sendUpload(expired.send, photo, "branch_photo", "mer_1", newProgress(), storage(400).deps),
  ).rejects.toEqual(new FailureError({ kind: "unavailable" }));
});

test("the file reached storage since the last try: the same key answers STATE_CONFLICT, and the check is only waited for", async () => {
  const { send, requests } = server({
    "POST /v1/uploads": [ok(201, ticket), refused(409, "STATE_CONFLICT")],
    "GET /v1/uploads/{upload_id}": [ok(200, state("pending")), ok(200, state("ready"))],
  });
  const { deps, puts } = storage(new TypeError("Network request failed"));
  const progress = newProgress();
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).rejects.toBeInstanceOf(FailureError);
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({
    kind: "ready",
    uploadId: "upl_1",
  });
  expect(puts).toHaveLength(1);
  expect(requests.filter((one) => one.method === "POST").map((one) => one.headers?.["Idempotency-Key"])).toEqual([
    "key-photo",
    "key-photo",
  ]);
});

test("the server refusing the ticket throws its failure, and nothing is put", async () => {
  const { send } = server({ "POST /v1/uploads": [refused(403, "FORBIDDEN")] });
  const { deps, puts } = storage();
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", newProgress(), deps)).rejects.toEqual(
    new FailureError({ kind: "forbidden" }),
  );
  expect(puts).toHaveLength(0);
});

test("the ticket's URL is never kept: not on the phone, not in the failure", async () => {
  const { send } = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [ok(200, state("pending"))],
  });
  let error: unknown;
  try {
    await sendUpload(send, photo, "branch_photo", "mer_1", newProgress(), storage(new TypeError("timeout")).deps);
  } catch (caught) {
    error = caught;
  }
  expect(JSON.stringify(error)).not.toContain("ticket-sentinel");
  expect(String(error)).not.toContain("ticket-sentinel");
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  expect(JSON.stringify(stored)).not.toContain("ticket-sentinel");
  expect(JSON.stringify([...SecureStore.__items])).not.toContain("ticket-sentinel");
});

test("a ticket that isn't https, carries a name and password, or whose header could carry another or a credential, is refused", () => {
  expect(isTicket(ticket)).toBe(true);
  expect(isTicket({ ...ticket, upload_url: "http://storage.example.invalid/x" })).toBe(false);
  expect(isTicket({ ...ticket, upload_url: "https://" })).toBe(false);
  expect(isTicket({ ...ticket, upload_url: "https://user:pass@storage.example.invalid/x" })).toBe(false);
  expect(isTicket({ ...ticket, headers: [{ name: "X-A", value: "1\r\nAuthorization: x" }] })).toBe(false);
  expect(isTicket({ ...ticket, headers: [{ name: "Bad Name", value: "1" }] })).toBe(false);
  for (const name of ["Authorization", "cookie", "Host", "Proxy-Authorization"])
    expect(isTicket({ ...ticket, headers: [{ name, value: "x" }] })).toBe(false);
  expect(isUpload(state("ready"))).toBe(true);
  expect(isUpload(state("done"))).toBe(false);
  expect(isUpload(state("rejected", { rejection: "virus" }))).toBe(false);
});

test("a photo from the gallery: the picker's copy, its type and exact size, and its own key", async () => {
  const uri = nextPhoto({ size: 240_000 });
  const result = await pickPhoto("gallery");
  expect(result).toMatchObject({ kind: "picked", file: { uri, type: "image/jpeg", size: 240_000 } });
  const key = result.kind === "picked" ? result.file.key : "";
  expect(key).toMatch(/^[0-9a-f-]{36}$/);
  nextPhoto({ name: "another.jpg" });
  const other = await pickPhoto("gallery");
  expect(other.kind === "picked" && other.file.key).not.toBe(key);
  const again = await pickPhoto("gallery");
  expect(again).toEqual({ kind: "cancelled" });
});

test("the camera, once allowed; refused, the card says so and nothing is opened", async () => {
  nextPhoto({ name: "camera.jpg" });
  expect((await pickPhoto("camera")).kind).toBe("picked");
  refuseCamera();
  nextPhoto({ name: "never.jpg" });
  expect(await pickPhoto("camera")).toEqual({ kind: "refused", reason: "camera" });
});

test("another type, an empty file or one over 10 MB is refused before anything is sent, its copy deleted", async () => {
  loseFile(photo.uri);
  nextPhoto({ name: "photo.heic", mimeType: "image/heic" });
  expect(await pickPhoto("gallery")).toEqual({ kind: "refused", reason: "type" });
  nextDocument({ name: "big.pdf", size: MAX_BYTES + 1 });
  expect(await pickDocument()).toEqual({ kind: "refused", reason: "size" });
  nextDocument({ name: "empty.pdf", size: 0 });
  expect(await pickDocument()).toEqual({ kind: "refused", reason: "unreadable" });
  nextDocument({
    name: "notes.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  expect(await pickDocument()).toEqual({ kind: "refused", reason: "type" });
  expect(filesLeft()).toEqual([]);
  // Exactly 10 MB is the contract's limit, and accepted; a document may be a PDF or a photo of it.
  nextDocument({ name: "limit.pdf", size: MAX_BYTES });
  expect((await pickDocument()).kind).toBe("picked");
  nextDocument({ name: "scan.png", mimeType: "image/png" });
  expect((await pickDocument()).kind).toBe("picked");
});

test("the type is the one the copy's first bytes say, whatever the picker reports", async () => {
  expect(sniffed(new Uint8Array(HEADS.jpg))).toBe("image/jpeg");
  expect(sniffed(new Uint8Array(HEADS.png))).toBe("image/png");
  expect(sniffed(new Uint8Array(HEADS.pdf))).toBe("application/pdf");
  expect(sniffed(new Uint8Array(HEADS.heic))).toBeNull();
  expect(sniffed(new Uint8Array(HEADS.gif))).toBeNull();
  expect(sniffed(new Uint8Array(0))).toBeNull();
  // Android's picker re-encodes a HEIC or WebP photo as JPEG but reports the original's type.
  nextPhoto({ name: "converted.heic", mimeType: "image/heic", head: HEADS.jpg });
  expect(await pickPhoto("gallery")).toMatchObject({ kind: "picked", file: { type: "image/jpeg" } });
  // A PDF named and reported as a JPEG is a PDF: not a photo.
  nextPhoto({ name: "scan.jpg", mimeType: "image/jpeg", head: HEADS.pdf });
  expect(await pickPhoto("gallery")).toEqual({ kind: "refused", reason: "type" });
  // A document whose bytes are a PNG is sent as one, whatever its name.
  nextDocument({ name: "registre", mimeType: "application/octet-stream", head: HEADS.png });
  expect(await pickDocument()).toMatchObject({ kind: "picked", file: { type: "image/png" } });
});

test("a copy gone from the cache, or changed since it was picked, is refused as unreadable before anything is asked", async () => {
  const { send, requests } = server({});
  const { deps, puts } = storage();
  loseFile(photo.uri);
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", newProgress(), deps)).resolves.toEqual({
    kind: "rejected",
    reason: "unreadable",
  });
  putFile(photo.uri, photo.size + 1);
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", newProgress(), deps)).resolves.toEqual({
    kind: "rejected",
    reason: "unreadable",
  });
  expect(requests).toHaveLength(0);
  expect(puts).toHaveLength(0);
});

test("a ticket naming another type than the file's: nothing is put", async () => {
  const { send } = server({
    "POST /v1/uploads": [ok(201, { ...ticket, headers: [{ name: "Content-Type", value: "application/pdf" }] })],
  });
  const { deps, puts } = storage();
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", newProgress(), deps)).rejects.toEqual(
    new FailureError({ kind: "unavailable" }),
  );
  expect(puts).toHaveLength(0);
});

test("an upload the server no longer has is gone: only another pick can start one", async () => {
  const { send } = server({
    "POST /v1/uploads": [ok(201, ticket)],
    "GET /v1/uploads/{upload_id}": [refused(404, "NOT_FOUND")],
  });
  const { deps } = storage(new TypeError("Network request failed"));
  const progress = newProgress();
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).rejects.toBeInstanceOf(FailureError);
  await expect(sendUpload(send, photo, "branch_photo", "mer_1", progress, deps)).resolves.toEqual({ kind: "gone" });
  // STATE_CONFLICT with no upload known to this screen: none this key can make either.
  const conflict = server({ "POST /v1/uploads": [refused(409, "STATE_CONFLICT")] });
  await expect(
    sendUpload(conflict.send, photo, "branch_photo", "mer_1", newProgress(), storage().deps),
  ).resolves.toEqual({ kind: "gone" });
  // A merchant hidden from the caller isn't the file's fault: its failure is thrown.
  const hidden = server({ "POST /v1/uploads": [refused(404, "NOT_FOUND")] });
  await expect(sendUpload(hidden.send, photo, "branch_photo", "mer_1", newProgress(), storage().deps)).rejects.toEqual(
    new FailureError({ kind: "missing", param: null }),
  );
});

test("the PUT itself: the bytes, the ticket's headers, no cookie, no redirect followed", async () => {
  const fetch = jest.fn<Promise<Response>, [string, RequestInit]>(() =>
    Promise.resolve(new Response(null, { status: 200 })),
  );
  const before = globalThis.fetch;
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  try {
    const body = new Uint8Array([1, 2, 3]);
    const signal = new AbortController().signal;
    await expect(
      putToStorage({ url: URL_SENTINEL, headers: { "Content-Type": "image/jpeg" }, body, signal }),
    ).resolves.toBe(200);
    expect(fetch).toHaveBeenCalledWith(URL_SENTINEL, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body,
      credentials: "omit",
      redirect: "error",
      signal,
    });
  } finally {
    globalThis.fetch = before;
  }
});

test("forgetting deletes one picker copy; purging deletes both folders; a file elsewhere is never touched", () => {
  loseFile(photo.uri);
  const photoUri = nextPhoto();
  const documentUri = nextDocument();
  const elsewhere = "file:///storage/emulated/0/Download/piece.pdf";
  const sneaky = `${CACHE}ImagePicker/../session.json`;
  const encoded = `${CACHE}ImagePicker/..%2F..%2Ffiles%2Fsession.json`;
  putFile(elsewhere, 10);
  putFile(sneaky, 10);
  putFile(encoded, 10);
  forgetPicked({ uri: photoUri });
  forgetPicked({ uri: elsewhere });
  forgetPicked({ uri: sneaky });
  forgetPicked({ uri: encoded });
  expect(isPickerCopy(sneaky)).toBe(false);
  expect(isPickerCopy(encoded)).toBe(false);
  expect(isPickerCopy("content://media/external/images/1")).toBe(false);
  expect(filesLeft().sort()).toEqual([documentUri, elsewhere, sneaky, encoded].sort());
  forgetPicked({ uri: photoUri });
  // (The fake's folders are prefixes: on a phone, `ImagePicker/../` isn't in the folder at all.)
  forgetPicked({ uri: sneaky });
  forgetPicked({ uri: encoded });
  purgePicked();
  expect(filesLeft()).toContain(elsewhere);
  expect(filesLeft().filter((uri) => uri !== sneaky && uri !== encoded)).toEqual([elsewhere]);
});

test("a copy a picker gave outside its folder is still the picker's: forgotten, and purged", async () => {
  // expo-image-picker on iOS can write at the cache's root (its path joined without "ImagePicker").
  const root = nextPhoto({ name: "root.jpg", at: `${CACHE}F00D-1.jpg` });
  expect(isPickerCopy(root)).toBe(false);
  const picked = await pickPhoto("gallery");
  expect(picked.kind).toBe("picked");
  expect(isPickerCopy(root)).toBe(true);
  forgetPicked({ uri: root });
  expect(filesLeft()).not.toContain(root);
  const other = nextPhoto({ name: "other.jpg", at: `${CACHE}F00D-2.jpg` });
  await pickPhoto("gallery");
  purgePicked();
  expect(filesLeft()).not.toContain(other);
  expect(isPickerCopy(other)).toBe(false);
});
