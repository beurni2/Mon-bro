// Espace Pro's reads and writes for its set-up (spec §18, §26; docs/plans/stage-1-app-pro-setup.md):
// `GET /v1/me/pro` (the merchants, the branches with what the person may do there), the owner's
// merchant and branch, and the commands that register the business (`POST /v1/merchants`), add its
// first branch when it has none (`POST /v1/merchants/{id}/branches`), change the branch's address,
// hours and photos (`PATCH /v1/branches/{id}`, versioned) and submit the application with the
// documents asked for (`POST /v1/merchants/{id}/verification-submissions`). Each command names its merchant or branch,
// and the server checks the caller's grant there again (T20): choosing a branch on the phone grants
// nothing. The idempotent ones take the screen's held key, the same for every retry of one action
// (T54). Screens build these from `useApi()`, never the module's client.
import type { QueryClient } from "@tanstack/react-query";

import { commandHeaders, type HeldCommand } from "./commands.ts";
import { keys } from "./keys.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isBranch,
  isMerchant,
  isProContext,
  isVerification,
  type BranchBody,
  type MerchantBody,
  type ProBody,
  type VerificationBody,
} from "./shapes.ts";

export const proQuery = (send: Send) => (): Promise<Fetched<ProBody>> =>
  fetched(send, { method: "GET", path: "/v1/me/pro" }, isProContext);

/** An answer about another record than the one asked for is no answer: refused as unavailable. */
function same<T extends { id: string }>(answer: Fetched<T>, id: string): Fetched<T> {
  if (answer.data.id !== id) throw new FailureError({ kind: "unavailable" });
  return answer;
}

export const merchantQuery = (send: Send, merchantId: string) => async (): Promise<Fetched<MerchantBody>> =>
  same(
    await fetched(
      send,
      { method: "GET", path: "/v1/merchants/{merchant_id}", params: { merchant_id: merchantId } },
      isMerchant,
    ),
    merchantId,
  );

export const branchQuery = (send: Send, branchId: string) => async (): Promise<Fetched<BranchBody>> =>
  same(
    await fetched(send, { method: "GET", path: "/v1/branches/{branch_id}", params: { branch_id: branchId } }, isBranch),
    branchId,
  );

export type Period = { day: Day; opens: string; closes: string };
export type Day = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

export type BranchFields = { name: string; address: string; hours: Period[] };
export type MerchantCreate = {
  business_name: string;
  business_phone: string;
  category_ids: string[];
  first_branch: BranchFields & { zone_id: string };
};

export const createMerchant = (send: Send, key: string, body: MerchantCreate) =>
  fetched(send, { method: "POST", path: "/v1/merchants", body, headers: commandHeaders(key) }, isMerchant);

export const createBranch = (send: Send, key: string, merchantId: string, body: BranchFields & { zone_id: string }) =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/merchants/{merchant_id}/branches",
      params: { merchant_id: merchantId },
      body,
      headers: commandHeaders(key),
    },
    isBranch,
  );

/** What a branch's owner changes: its address, its hours, and its photos (ready uploads, or its own
 * photos' ids to keep them), each only when it changed. */
export type BranchChange = Partial<Pick<BranchFields, "address" | "hours">> & { photo_upload_ids?: string[] };

export const updateBranch = (send: Send, branchId: string, version: number, change: BranchChange) =>
  fetched(
    send,
    {
      method: "PATCH",
      path: "/v1/branches/{branch_id}",
      params: { branch_id: branchId },
      body: change,
      headers: commandHeaders(null, version),
    },
    isBranch,
  );

/** A document sent with the application: a ready upload, its kind, and a branch document's branch. */
export type SubmittedDocument = {
  upload_id: string;
  kind: "identity_document" | "branch_document";
  branch_id?: string;
};

/** The application, with the documents the server asked for (spec §18: only as required). */
export const submitVerification = (
  send: Send,
  key: string,
  merchantId: string,
  documents: readonly SubmittedDocument[] = [],
) =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/merchants/{merchant_id}/verification-submissions",
      params: { merchant_id: merchantId },
      body: { documents },
      headers: commandHeaders(key),
    },
    isVerification,
  );

/** What the last submission said: what was missing (VERIFICATION_INCOMPLETE), or that it didn't
 * reach the server. Kept in memory only, beside its merchant (never on the phone: its key isn't one
 * of PERSISTED's shapes), for M01 / Dossier incomplet. */
export type Submission = { missing: string[]; unsent: boolean };
export const submissionKey = (merchantId: string) => keys.merchant(merchantId, "submission");

/** Puts a merchant as answered in the cache, and asks Espace Pro's access again, so a new merchant
 * or branch is listed at once. */
export async function keepMerchant(client: QueryClient, answer: Fetched<MerchantBody>): Promise<void> {
  client.setQueryData<Fetched<MerchantBody>>(keys.merchant(answer.data.id), answer);
  await client.invalidateQueries({ queryKey: keys.pro(), exact: true });
}

/** A submission's answer: the merchant's verification, in place of the one it replaces. */
export function keepVerification(client: QueryClient, merchantId: string, answer: Fetched<VerificationBody>): void {
  client.setQueryData<Fetched<MerchantBody>>(keys.merchant(merchantId), (now) =>
    now ? { data: { ...now.data, verification: answer.data }, at: answer.at ?? now.at } : now,
  );
  client.removeQueries({ queryKey: submissionKey(merchantId), exact: true });
}

/** Sends the application for review with the screen's held command (the same key for every retry
 * of this action, T54), and keeps what the answer says: the new verification, or what's missing
 * (VERIFICATION_INCOMPLETE), or that the try didn't reach the server. One already submitted or
 * decided (STATE_CONFLICT) reads the merchant again, which shows where it stands. Gives what was
 * kept: null once submitted. */
export async function sendSubmission(
  send: Send,
  client: QueryClient,
  command: HeldCommand,
  merchantId: string,
  documents: readonly SubmittedDocument[] = [],
): Promise<Submission | null> {
  try {
    const answer = await submitVerification(send, command.key(), merchantId, documents);
    command.settle();
    keepVerification(client, merchantId, answer);
    return null;
  } catch (error) {
    command.settle(error);
    const failure = error instanceof FailureError ? error.failure : null;
    const said: Submission =
      failure?.kind === "rule" && failure.code === "VERIFICATION_INCOMPLETE"
        ? { missing: failure.missing, unsent: false }
        : { missing: [], unsent: failure === null || failure.kind === "offline" || failure.kind === "unavailable" };
    client.setQueryData<Submission>(submissionKey(merchantId), said);
    if (failure?.kind === "stateConflict")
      await client.invalidateQueries({ queryKey: keys.merchant(merchantId), exact: true });
    return said;
  }
}
