// Sending an application's photo and documents for a merchant (docs/plans/stage-1-app-pro-documents.md;
// src/api/uploads.ts), shared by M01's step 2 (src/pro/RegisterFlow.tsx) and M02 / Informations
// demandées (src/pro/ResendFlow.tsx): the photo onto the branch (`PATCH /v1/branches/{id}` with
// `photo_upload_ids`, If-Match from a fresh read), the documents for the submission. A file refused
// or still being checked is said on its card; a failure to reach the server is thrown for the screen
// to say. A retry sends nothing the server already has: each file's upload is resumed by its key, and
// a photo already on the branch isn't put again.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { branchQuery, updateBranch, type BranchChange, type SubmittedDocument } from "../api/pro.ts";
import { FailureError } from "../api/query.ts";
import { sendUpload, useProgress } from "../api/uploads.ts";
import { DOCUMENT_KINDS, type DocumentKind } from "../screens/Attachments.tsx";
import type { Attachment } from "./attach.ts";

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

  /** Puts the photo picked on the branch, with `change` in the same write, at `version` (else the
   * branch's version read just before); false when it couldn't (said on the card, or thrown). */
  async function attachPhoto(
    photo: Attachment,
    saved: Saved,
    { change = {}, version }: { change?: BranchChange; version?: number | undefined } = {},
  ): Promise<boolean> {
    const file = photo.file;
    if (!file || photoOn === file.key) return true;
    const sent = await sendUpload(send, file, "branch_photo", saved.merchantId, progressOf(file.key));
    if (sent.kind !== "ready") {
      photo.fail(sent.kind === "slow" ? "slow" : (sent.reason ?? "unreadable"));
      return false;
    }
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
      const answer = await updateBranch(send, saved.branchId, at, { ...change, photo_upload_ids: [sent.uploadId] });
      client.setQueryData(keys.branch(answer.data.id), answer);
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
        photo.fail("slow");
        return false;
      }
      if (failure.kind === "missing" && failure.param === "photo_upload_ids") {
        photo.fail("unreadable");
        return false;
      }
      throw error;
    }
    setPhotoOn(file.key);
    return true;
  }

  /** Sends each document picked, for the merchant; null when one couldn't go (said on its card). */
  async function sendDocuments(
    documents: readonly { kind: DocumentKind; attachment: Attachment }[],
    saved: Saved,
  ): Promise<SubmittedDocument[] | null> {
    const list: SubmittedDocument[] = [];
    for (const { kind, attachment } of documents) {
      const file = attachment.file;
      if (!file) continue;
      const sent = await sendUpload(send, file, "verification_document", saved.merchantId, progressOf(file.key));
      if (sent.kind !== "ready") {
        attachment.fail(sent.kind === "slow" ? "slow" : (sent.reason ?? "unreadable"));
        return null;
      }
      list.push({
        upload_id: sent.uploadId,
        kind,
        ...(kind === "branch_document" ? { branch_id: saved.branchId } : {}),
      });
    }
    return list;
  }

  return { attachPhoto, photoPending, sendDocuments };
}

/** The documents the last submission said are missing, in the contract's order. */
export const documentsAsked = (missing: readonly string[]): DocumentKind[] =>
  DOCUMENT_KINDS.filter((kind) => missing.includes(kind));
