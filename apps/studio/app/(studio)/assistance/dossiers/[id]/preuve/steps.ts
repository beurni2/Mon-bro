// S07 / Joindre une preuve, on Studio's server (spec §17; T6, T7, T14, T54): what the page (./attach.tsx) asks of the
// API for one file and its note. The file's own upload is ../../../../upload-steps.ts's, through PROOF_DOOR.
// - Whether the file can be attached yet: the worker checks it once it has arrived (getStudioProofUpload).
// - Then the proof itself (addStudioCaseProofs), at the version the page read (`If-Match`), under one Idempotency-Key
//   while the case, its version, the file and the note are the same (src/command.ts keyFor): a double press, or a
//   retry after a lost answer, attaches it once. With no answer the page says that it may be attached, and stays in
//   doubt until that key is answered (`unanswered`).
import { call, type SupportCaseBody, type UploadTicketBody } from "../../../../../../src/api.ts";
import { pickCase, textOf } from "../../../../../../src/cases.ts";
import {
  answerOf,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  pressOf,
  unansweredAfter,
  unansweredOf,
} from "../../../../../../src/command.ts";
import { pickProofUpload, type Rejection } from "../../../../../../src/proof.ts";
import type { StudioOperation, StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import type { UploadDoor } from "../../../../upload-steps.ts";

export const PROOF_DOOR: UploadDoor<UploadTicketBody> = {
  operation: "createStudioProofUpload",
  path: "/v1/studio/proof-uploads",
  made: (answer) => ({ id: answer.upload_id, upload: answer }),
};

interface Auth {
  readonly token: string;
  readonly mock: string | undefined;
}

interface Forbidden {
  readonly kind: "forbidden";
  readonly operation: StudioOperation;
  readonly roles: readonly StudioRole[] | null;
  readonly reference: string;
}

/** Whether a file sent can be attached. */
export type FileOutcome =
  | { readonly kind: "ready" }
  /** Not arrived yet, or being checked. */
  | { readonly kind: "waiting" }
  | { readonly kind: "rejected"; readonly rejection: Rejection }
  /** No upload of the operator's by that id any more: it's sent again. */
  | { readonly kind: "lost" }
  | { readonly kind: "unknown" }
  | { readonly kind: "refused"; readonly reference: string }
  | Forbidden
  | { readonly kind: "ended" };

/** Reads whether the file can be attached. */
export async function readFile(uploadId: string, { token, mock }: Auth): Promise<FileOutcome> {
  const operation = "getStudioProofUpload";
  const result = await call<unknown>(operation, {
    method: "get",
    path: `/v1/studio/proof-uploads/${encodeURIComponent(uploadId)}`,
    token,
    mock,
  });
  if (result.ok) {
    const upload = pickProofUpload(result.data, uploadId);
    if (upload === null) return { kind: "unknown" };
    if (upload.status === "rejected") return { kind: "rejected", rejection: upload.rejection ?? "unreadable" };
    return { kind: upload.status === "ready" ? "ready" : "waiting" };
  }
  if (result.kind === "unreachable") return { kind: "unknown" };
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "NOT_FOUND":
      return { kind: "lost" };
    case "FORBIDDEN":
      return { kind: "forbidden", operation, roles: await viewerRoles(), reference };
    default:
      return { kind: "refused", reference };
  }
}

/** The proof's command: its key and what it was sent with, and a send in doubt. */
export interface AttachState {
  readonly command?: CommandKey;
  readonly unanswered?: string;
}

/** The state the browser sent back, checked. */
export function attachStateOf(value: unknown): AttachState {
  if (typeof value !== "object" || value === null) return {};
  const from = value as Readonly<Record<string, unknown>>;
  const doubt = unansweredOf(from["unanswered"]);
  const command = commandOf(from["command"]);
  return command === null ? doubt : { command, ...doubt };
}

/** How attaching ended. Each but the session's end carries the state to keep. */
export type AttachOutcome =
  | ({ readonly state: AttachState } & (
      | { readonly kind: "done" }
      /** The note is missing or too long. */
      | { readonly kind: "note" }
      /** No answer, or not in words Studio reads: it may be attached. */
      | { readonly kind: "maybe" }
      /** The file's check isn't over (MEDIA_NOT_READY). */
      | { readonly kind: "waiting" }
      /** The file isn't there any more: it's sent again. */
      | { readonly kind: "lost" }
      /** The case changed since the page read it (VERSION_CONFLICT). */
      | { readonly kind: "changed" }
      | { readonly kind: "gone" }
      | { readonly kind: "refused"; readonly reference: string }
      | Forbidden
    ))
  | { readonly kind: "ended" };

export interface Proof {
  readonly caseId: string;
  readonly version: number;
  readonly uploadId: string;
  readonly note: string;
}

/** Attaches the file to the case with its note, once. */
export async function attachProof(
  from: AttachState,
  { caseId, version, uploadId, note }: Proof,
  { token, mock }: Auth,
): Promise<AttachOutcome> {
  const text = textOf(note);
  if (text === null) return { kind: "note", state: from };
  const operation = "addStudioCaseProofs";
  const body = { proof_upload_ids: [uploadId], note: text };
  const command = await keyFor(from.command, await digestOf({ caseId, version, body }), pressOf(null));
  const result = await call<SupportCaseBody>(operation, {
    method: "post",
    path: `/v1/studio/support-cases/${encodeURIComponent(caseId)}/proofs`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  // A receipt that isn't this case settles nothing.
  const received = result.ok && pickCase(result.data)?.id === caseId;
  const doubt = unansweredOf(
    unansweredAfter(from.unanswered, command.key, result.ok ? received : answerOf(result), pressOf(null)),
  );
  const state: AttachState = { command, ...doubt };
  if (result.ok) return { kind: received ? "done" : "maybe", state };
  if (result.kind === "unreachable") return { kind: "maybe", state };
  const { code, param, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "FORBIDDEN":
      return { kind: "forbidden", state, operation, roles: await viewerRoles(), reference };
    case "NOT_FOUND":
      return { kind: param?.startsWith("proof_upload_ids") === true ? "lost" : "gone", state };
    case "MEDIA_NOT_READY":
      return { kind: "waiting", state };
    case "VERSION_CONFLICT":
      return { kind: "changed", state };
    case "INVALID_REQUEST":
      return param === "note" ? { kind: "note", state } : { kind: "refused", state, reference };
    default:
      // A key conflict too (not expected: keyFor changes the key with what's sent): the page keeps its key, since the
      // proof may be joined under it.
      return { kind: "refused", state, reference };
  }
}
