// Sending an application's photo and documents for a merchant (docs/plans/stage-1-app-pro-documents.md;
// src/api/uploads.ts), shared by M01's step 2 (src/pro/RegisterFlow.tsx) and M02 / Informations
// demandées (src/pro/ResendFlow.tsx): the photo onto the branch (`PATCH /v1/branches/{id}` with
// `photo_upload_ids`, If-Match from a fresh read), the documents for the submission. A file refused
// or still being checked is said on its card; a failure to reach the server is thrown for the screen
// to say. A retry sends nothing the server already has: each file's upload is resumed by its key, and
// a photo already on the branch isn't put again. A file's copy is deleted once the server has
// accepted it (its upload's id is all a retry needs), and a refusal about the file itself (its type
// or size, or an upload the server no longer has) is said on its card, never as the business's.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { branchQuery, updateBranch, type BranchChange, type SubmittedDocument } from "../api/pro.ts";
import { FailureError } from "../api/query.ts";
import { sendUpload, useProgress, type UploadPurpose } from "../api/uploads.ts";
import { DOCUMENT_KINDS, type DocumentKind } from "../screens/Attachments.tsx";
import type { Attachment } from "./attach.ts";
import { forgetPicked } from "./picked.ts";

/** Where the application went: its merchant and its branch. */
export type Saved = { merchantId: string; branchId: string };

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };

export function useSending() {
  const send = useApi();
  const client = useQueryClient();
  const progressOf = useProgress();
  /** The photo put on the branch: its pick's key, so a retry doesn't put it twice. */
  const [photoOn, setPhotoOn] = useState<string | null>(null);

  /** Whether a photo is picked that isn't on the branch yet. */
  const photoPending = (photo: Attachment) => photo.file !== null && photoOn !== photo.file.key;
  /** The upload of the photo picked, once it has one: its id on the branch when it's there. */
  const photoSentAs = (photo: Attachment) => (photo.file ? progressOf(photo.file.key).uploadId : null);

  /** Sends one attachment's file, or finds it already sent: its upload's id once the server has
   * accepted it, else null, said on its card. Throws what isn't about the file. */
  async function upload(attachment: Attachment, purpose: UploadPurpose, merchantId: string): Promise<string | null> {
    const file = attachment.file;
    if (!file) return null;
    let sent;
    try {
      sent = await sendUpload(send, file, purpose, merchantId, progressOf(file.key));
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "invalid" && (failure.param === "content_type" || failure.param === "byte_size")) {
        attachment.fail(failure.param === "content_type" ? "type" : "size");
        return null;
      }
      throw error;
    }
    if (sent.kind === "gone") {
      attachment.fail("again");
      return null;
    }
    if (sent.kind !== "ready") {
      attachment.fail(sent.kind === "slow" ? "slow" : (sent.reason ?? "unreadable"));
      return null;
    }
    forgetPicked(file);
    return sent.uploadId;
  }

  /** Puts the photo picked on the branch, with `change` in the same write, at `version` (else the
   * branch's version read just before), if it's still `wanted` once the file has gone up; false when it
   * couldn't (said on the card, or thrown). */
  async function attachPhoto(
    photo: Attachment,
    saved: Saved,
    {
      change = {},
      version,
      wanted = () => true,
    }: { change?: BranchChange; version?: number | undefined; wanted?: () => boolean } = {},
  ): Promise<boolean> {
    const file = photo.file;
    if (!file || photoOn === file.key) return true;
    const uploadId = await upload(photo, "branch_photo", saved.merchantId);
    if (uploadId === null || !wanted()) return false;
    try {
      const at =
        version ??
        (
          await client.query({
            queryKey: keys.branch(saved.branchId),
            queryFn: branchQuery(send, saved.branchId),
            staleTime: 0,
            retry: false,
          })
        ).data.version;
      const answer = await updateBranch(send, saved.branchId, at, { ...change, photo_upload_ids: [uploadId] });
      client.setQueryData(keys.branch(answer.data.id), answer);
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
        photo.fail("slow");
        return false;
      }
      // The server doesn't know this upload for the branch: another pick starts anew.
      if (failure.kind === "missing" && failure.param === "photo_upload_ids") {
        photo.fail("again");
        return false;
      }
      throw error;
    }
    setPhotoOn(file.key);
    return true;
  }

  /** Sends each document picked, for the merchant, a branch's for the one it was picked at (`branchId`, else the
   * application's); null when one couldn't go (said on its card). */
  async function sendDocuments(
    documents: readonly { kind: DocumentKind; attachment: Attachment; branchId?: string | undefined }[],
    saved: Saved,
  ): Promise<SubmittedDocument[] | null> {
    const list: SubmittedDocument[] = [];
    for (const { kind, attachment, branchId = saved.branchId } of documents) {
      if (!attachment.file) continue;
      const uploadId = await upload(attachment, "verification_document", saved.merchantId);
      if (uploadId === null) return null;
      list.push({
        upload_id: uploadId,
        kind,
        ...(kind === "branch_document" ? { branch_id: branchId } : {}),
      });
    }
    return list;
  }

  /** A submission refused for its documents, said on the document's card, never as the business's:
   * NOT_FOUND naming `documents` (an upload not this merchant's, or already submitted: its card asks
   * for another pick, and the merchant is read again, since a submission may have gone through) or
   * MEDIA_NOT_READY naming it (still being checked: the file stays). `documents.<n>` names the n-th
   * document sent (those with a file, in order, as `sendDocuments` sent them); `documents` alone, each. An
   * address's own check names them `document_upload_ids`.
   * True only when a card says it; else the screen says the refusal itself. */
  function documentsRefused(
    failure: Failure,
    documents: readonly { attachment: Attachment }[],
    merchantId: string,
  ): boolean {
    const param = failure.kind === "missing" || failure.kind === "rule" ? failure.param : null;
    const named = /^(?:documents|document_upload_ids)(?:\.(\d+)(?:\.|$)|$)/.exec(param ?? "");
    if (!named) return false;
    const reason =
      failure.kind === "missing"
        ? "again"
        : failure.kind === "rule" && failure.code === "MEDIA_NOT_READY"
          ? "slow"
          : null;
    if (reason === null) return false;
    const sentCards = documents.filter(({ attachment }) => attachment.file !== null);
    const at = named[1] === undefined ? null : Number(named[1]);
    const refused = at === null ? sentCards : sentCards.slice(at, at + 1);
    if (refused.length === 0) return false;
    for (const { attachment } of refused) attachment.fail(reason);
    if (reason === "again") void client.invalidateQueries({ queryKey: keys.merchant(merchantId), exact: true });
    return true;
  }

  return { attachPhoto, documentsRefused, photoPending, photoSentAs, sendDocuments, upload };
}

/** The documents the last submission said are missing, in the contract's order. */
export const documentsAsked = (missing: readonly string[]): DocumentKind[] =>
  DOCUMENT_KINDS.filter((kind) => missing.includes(kind));
