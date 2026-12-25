"use server";
// Joindre une preuve (S07, S12), its server actions (./steps.ts): where the browser may put the file, whether it can be
// attached yet, and the proof itself. The page calls them directly, outside a form, so the session's end comes back
// as an answer the page acts on, not as Next's redirect thrown into its handler. A session the API no longer takes
// is forgotten, and the sign-in says so; with a proof's send in doubt, that it may have been recorded too.
import { refresh } from "next/cache";

import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { PROOF_TYPES } from "../../../../../../src/proof.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { endSession } from "../../../../../../src/sign-out.ts";
import { factsOf } from "../../../../../../src/upload.ts";
import { askTicket, uploadStateOf, type TicketOutcome } from "../../../../upload-steps.ts";
import {
  attachProof,
  attachStateOf,
  PROOF_DOOR,
  readFile,
  recordKindOf,
  type AttachOutcome,
  type FileOutcome,
} from "./steps.ts";

interface SignIn {
  readonly kind: "ended";
  readonly to: "/connexion?motif=session" | "/connexion?motif=envoi";
}
type Shown<T extends { readonly kind: string }> = Exclude<T, { readonly kind: "ended" }> | SignIn;

/** Runs a step for the signed-in operator; the session's end says where to go. */
async function signedIn<T extends { readonly kind: string }>(
  step: (auth: { readonly token: string; readonly mock: string | undefined }) => Promise<T>,
  doubt = false,
): Promise<Shown<T>> {
  const signIn: SignIn = { kind: "ended", to: doubt ? "/connexion?motif=envoi" : "/connexion?motif=session" };
  const session = await sessionState();
  if (session === null) return signIn;
  const outcome = await step({ token: session.access_token, mock: await mockCookie() });
  if (outcome.kind !== "ended") return outcome as Exclude<T, { readonly kind: "ended" }>;
  await endSession();
  return signIn;
}

export async function ticketStep(previous: unknown, file: unknown): Promise<Shown<TicketOutcome>> {
  const from = uploadStateOf(previous);
  const facts = factsOf(file, PROOF_TYPES);
  // A file Studio's page wouldn't send: the page's own check says why before it asks.
  if (facts === null) return { kind: "file", state: from, problem: "type" };
  return signedIn<TicketOutcome>(({ token, mock }) => askTicket(PROOF_DOOR, from, facts, token, mock, storageOrigin()));
}

export async function fileStep(upload: unknown): Promise<Shown<FileOutcome>> {
  const id = idOf(upload);
  if (id === null) return { kind: "lost" };
  return signedIn<FileOutcome>((auth) => readFile(id, auth));
}

export async function attachStep(previous: unknown, sent: unknown): Promise<Shown<AttachOutcome>> {
  const from = attachStateOf(previous);
  const { to, recordId, version, uploadId, note } = (sent ?? {}) as Readonly<Record<string, unknown>>;
  const record = { to: recordKindOf(to), id: idOf(recordId) };
  if (
    record.to === null ||
    record.id === null ||
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    return { kind: "gone", state: from };
  }
  const upload = idOf(uploadId);
  if (upload === null) return { kind: "lost", state: from };
  const what = {
    to: record.to,
    recordId: record.id,
    uploadId: upload,
    version,
    note: typeof note === "string" ? note : "",
  };
  const doubt = from.unanswered !== undefined;
  const outcome = await signedIn<AttachOutcome>((auth) => attachProof(from, what, auth), doubt);
  if (outcome.kind === "changed" || outcome.kind === "done") refresh();
  return outcome;
}
