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
import type { Failure } from "./failures.ts";
import { keys } from "./keys.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { ownDetails, type OwnDetails } from "./shopDetails.ts";
import {
  isBranch,
  isBranchCheck,
  isMerchant,
  isProContext,
  isVerification,
  type BranchBody,
  type BranchCheckBody,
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

/** A branch as the app keeps it: its photos by id alone. A photo's address in an answer is a signed
 * read address that lasts about an hour, a new one in every answer (the api lane's slice 5v), so it
 * is kept nowhere, in the cache or on the phone: a screen that shows the photo asks for the branch
 * again. */
export type OwnBranch = Omit<BranchBody, "photos" | "presentation"> & {
  photos: { id: string }[];
  /** What the shop tells of itself, in its own words. */
  presentation?: OwnDetails;
};

/** The answer's branch, field by field as the app reads it (a whitelist, as T9 asks of the server:
 * a field the server adds later stays out of the cache, and so off the phone), its photos by id. */
export function ownBranch(answer: Fetched<BranchBody>): Fetched<OwnBranch> {
  const branch = answer.data;
  return {
    data: {
      id: branch.id,
      merchant_id: branch.merchant_id,
      name: branch.name,
      locality: { id: branch.locality.id, name: branch.locality.name },
      zone: { id: branch.zone.id, name: branch.zone.name },
      address: branch.address,
      ...(branch.landmark === undefined ? {} : { landmark: branch.landmark }),
      hours: branch.hours.map((period) => ({ day: period.day, opens: period.opens, closes: period.closes })),
      photos: branch.photos.map((photo) => ({ id: photo.id })),
      ...(branch.check_state === undefined ? {} : { check_state: branch.check_state }),
      ...(branch.presentation === undefined ? {} : { presentation: ownDetails(branch.presentation) }),
      version: branch.version,
    },
    at: answer.at,
  };
}

export const branchQuery = (send: Send, branchId: string) => async (): Promise<Fetched<OwnBranch>> =>
  ownBranch(
    same(
      await fetched(
        send,
        { method: "GET", path: "/v1/branches/{branch_id}", params: { branch_id: branchId } },
        isBranch,
      ),
      branchId,
    ),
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

/** What the business's owner changes: its name, its number, the categories it sells (a list replaces
 * them), each only when it changed. */
export type MerchantChange = { business_name?: string; business_phone?: string; category_ids?: string[] };

export const updateMerchant = async (
  send: Send,
  merchantId: string,
  version: number,
  change: MerchantChange,
): Promise<Fetched<MerchantBody>> =>
  same(
    await fetched(
      send,
      {
        method: "PATCH",
        path: "/v1/merchants/{merchant_id}",
        params: { merchant_id: merchantId },
        body: change,
        headers: commandHeaders(null, version),
      },
      isMerchant,
    ),
    merchantId,
  );

export const createBranch = async (
  send: Send,
  key: string,
  merchantId: string,
  body: BranchFields & { zone_id: string },
): Promise<Fetched<OwnBranch>> =>
  ownBranch(
    await fetched(
      send,
      {
        method: "POST",
        path: "/v1/merchants/{merchant_id}/branches",
        params: { merchant_id: merchantId },
        body,
        headers: commandHeaders(key),
      },
      isBranch,
    ),
  );

/** What a branch's owner or a manager there changes: its name (M20 / Fiche), its address, its hours, what it tells of
 * itself (whole: what's left out of it is taken away), its photos (ready uploads, or its own photos' ids to keep them), and
 * its zone while nobody has judged
 * the address and it has answered no buyer (STATE_CONFLICT otherwise), each only when it changed. */
export type BranchChange = Partial<BranchFields> & {
  photo_upload_ids?: string[];
  zone_id?: string;
  presentation?: { note?: string; recording_id?: string };
};

export const updateBranch = async (
  send: Send,
  branchId: string,
  version: number,
  change: BranchChange,
): Promise<Fetched<OwnBranch>> =>
  ownBranch(
    await fetched(
      send,
      {
        method: "PATCH",
        path: "/v1/branches/{branch_id}",
        params: { branch_id: branchId },
        body: change,
        headers: commandHeaders(null, version),
      },
      isBranch,
    ),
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

/** The merchant is read again once something was sent for it. A read begun before, which knows less than the
 * answer just kept, is dropped for this one. */
const readAfter = (client: QueryClient, merchantId: string) =>
  void client.invalidateQueries({ queryKey: keys.merchant(merchantId), exact: true });

/** A submission's answer: the merchant's verification, in place of the one it replaces. */
export function keepVerification(client: QueryClient, merchantId: string, answer: Fetched<VerificationBody>): void {
  client.setQueryData<Fetched<MerchantBody>>(keys.merchant(merchantId), (now) =>
    now ? { data: { ...now.data, verification: answer.data }, at: answer.at ?? now.at } : now,
  );
  client.removeQueries({ queryKey: submissionKey(merchantId), exact: true });
}

/** What a submission's try came to: sent (the cache holds the new verification); refused as
 * incomplete (VERIFICATION_INCOMPLETE, with what's missing); not known to have reached the server;
 * or refused for another reason, which the screen says. */
export type Submitted =
  | { kind: "sent" }
  | { kind: "incomplete"; missing: string[] }
  | { kind: "unsent"; stopped: "offline" | "unavailable" }
  | { kind: "refused"; failure: Failure };

/** Sends the application for review with the screen's held command (the same key for every retry
 * of this action, T54; a new one once the documents sent change), and keeps what the answer says:
 * the new verification, or what's missing (VERIFICATION_INCOMPLETE), or that the try didn't reach
 * the server, for M01 / Dossier incomplet. `round`: the version of the request it answers, so an answer
 * to a later one is another command, even with the same documents. One already submitted or decided (STATE_CONFLICT), or a
 * key the server already knows with another body (IDEMPOTENCY_MISMATCH), reads the merchant again,
 * which shows where it stands; the screen says the refusal. */
export async function sendSubmission(
  send: Send,
  client: QueryClient,
  command: HeldCommand,
  merchantId: string,
  documents: readonly SubmittedDocument[] = [],
  round = 0,
): Promise<Submitted> {
  try {
    const key = command.key(JSON.stringify([round, documents]));
    const answer = await submitVerification(send, key, merchantId, documents);
    command.settle();
    keepVerification(client, merchantId, answer);
    readAfter(client, merchantId);
    return { kind: "sent" };
  } catch (error) {
    command.settle(error);
    const failure: Failure = error instanceof FailureError ? error.failure : { kind: "unavailable" };
    if (failure.kind === "rule" && failure.code === "VERIFICATION_INCOMPLETE") {
      client.setQueryData<Submission>(submissionKey(merchantId), { missing: failure.missing, unsent: false });
      return { kind: "incomplete", missing: failure.missing };
    }
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      client.setQueryData<Submission>(submissionKey(merchantId), { missing: [], unsent: true });
      return { kind: "unsent", stopped: failure.kind };
    }
    if (failure.kind === "stateConflict" || failure.kind === "idempotencyMismatch") {
      client.removeQueries({ queryKey: submissionKey(merchantId), exact: true });
      await client.invalidateQueries({ queryKey: keys.merchant(merchantId), exact: true });
    }
    return { kind: "refused", failure };
  }
}

/** An address added after the shop's file was sent, sent for its own check, with the documents Studio
 * asked for, if any (`submitBranchCheck`; FQ146), under the screen's held command (T54). `round`: the
 * version of the check it's for, so what answers a later request is another command, even with the same
 * documents. The answer goes in the business's copy in place of the one it replaces. */
export async function sendBranchCheck(
  send: Send,
  client: QueryClient,
  command: HeldCommand,
  merchantId: string,
  branchId: string,
  round: number,
  uploadIds: readonly string[],
): Promise<void> {
  const body = { document_upload_ids: uploadIds };
  try {
    const answer = await fetched(
      send,
      {
        method: "POST",
        path: "/v1/branches/{branch_id}/check-submissions",
        params: { branch_id: branchId },
        body,
        headers: commandHeaders(command.key(JSON.stringify([branchId, round, body]))),
      },
      (value): value is BranchCheckBody => isBranchCheck(value) && value.branch.id === branchId,
    );
    command.settle();
    client.setQueryData<Fetched<MerchantBody>>(keys.merchant(merchantId), (now) =>
      now
        ? {
            data: {
              ...now.data,
              branch_checks: [
                ...(now.data.branch_checks ?? []).filter((one) => one.branch.id !== branchId),
                answer.data,
              ],
            },
            at: answer.at ?? now.at,
          }
        : now,
    );
    readAfter(client, merchantId);
  } catch (error) {
    command.settle(error);
    throw error;
  }
}
