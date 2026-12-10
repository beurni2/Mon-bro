// M02 / Informations demandées as the owner answers it (handoff 1's F25; spec §18;
// docs/plans/stage-1-app-pro-documents.md): what Studio asked for that the app can send again, then
// "Renvoyer les éléments demandés". The pickup address (when asked) and the façade's new photo go onto
// the active branch in one `PATCH /v1/branches/{id}` (If-Match: a change made elsewhere meanwhile is
// shown, never written over); the documents asked for go with the submission, which the server
// accepts again from `needs_information` (`POST /v1/merchants/{id}/verification-submissions`, its key
// kept for every retry: T54). Once it's sent, Boutique shows M02 / En examen. Offline, nothing is sent
// (T52); the photo and documents are kept in memory only and deleted with the screen (T14).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { branchQuery, sendSubmission, updateBranch } from "../api/pro.ts";
import { FailureError } from "../api/query.ts";
import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import type { DocumentKind } from "../screens/Attachments.tsx";
import type { ProStale } from "../screens/Pro.tsx";
import { Verification, type ResendProps } from "../screens/Verification.tsx";
import { useAttachment, type Attachment } from "./attach.ts";
import { pickDocument, pickPhoto } from "./picked.ts";
import { documentsAsked, useSending } from "./sending.ts";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };

export type ResendFlowProps = {
  header: ReactNode;
  merchant: MerchantBody & { verification: { status: "needs_information" } };
  /** The active branch, the owner's: the branch Studio's request is about. */
  branchId: string;
  zone: string;
  now: string;
  stale?: ProStale | null | undefined;
  onFile: () => void;
  onSupport: () => void;
};

export function Resend(props: ResendFlowProps) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const submit = useCommand();
  const sending = useSending();
  const { merchant, branchId } = props;
  const asked = merchant.verification.requested_items;
  const askedAddress = asked.includes("branch_address");
  const askedPhoto = asked.includes("branch_photo");
  const askedDocuments = documentsAsked(asked);
  const branch = useQuery({
    queryKey: keys.branch(branchId),
    queryFn: branchQuery(send, branchId),
    enabled: askedAddress || askedPhoto,
  });
  const read = branch.data?.data;
  /** The address as typed; null until the branch is read, then its address as the starting value. */
  const [address, setAddress] = useState<string | null>(null);
  if (read && address === null) setAddress(read.address);
  const photo = useAttachment();
  const identity = useAttachment();
  const branchDocument = useAttachment();
  const attachments: Record<DocumentKind, Attachment> = {
    identity_document: identity,
    branch_document: branchDocument,
  };
  const [busy, setBusy] = useState(false);
  const [addressError, setAddressError] = useState<string | undefined>(undefined);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [stopped, setStopped] = useState<"offline" | "unavailable" | null>(null);

  /** The branch as it is now, its address in the field (after a change made elsewhere). */
  async function reread() {
    const fresh = await branch.refetch();
    if (fresh.data) setAddress(fresh.data.data.address);
  }

  /** Says a refusal: on the address when it's at fault, else in words or as B02's panel. */
  function refused(failure: Failure) {
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      setStopped(failure.kind);
      return;
    }
    if ((failure.kind === "invalid" || failure.kind === "rule") && failure.param?.endsWith("address")) {
      setAddressError(tp("register.errors.noNumber"));
      return;
    }
    if (failure.kind === "versionConflict") {
      // Changed elsewhere meanwhile: shown as it is now, for the person to check before sending again.
      void reread();
      setRefusal(tp("resend.errors.conflict"));
      return;
    }
    if (failure.kind === "forbidden") {
      setRefusal(tp("register.errors.forbidden"));
      return;
    }
    // Already sent (an earlier try reached the server) or decided meanwhile: the merchant, read
    // again by sendSubmission, shows where it stands.
    if (failure.kind === "stateConflict") {
      setRefusal(tp("register.errors.submitted"));
      return;
    }
    if (failure.kind === "idempotencyMismatch") {
      setRefusal(tp("register.errors.alreadySaved"));
      return;
    }
    if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
      setRefusal(tp("attach.errors.slow"));
      return;
    }
    if (failure.kind === "missing") {
      void client.invalidateQueries({ queryKey: keys.merchant(merchant.id), exact: true });
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setRefusal(tp("register.errors.gone"));
      return;
    }
    setRefusal(tp("register.errors.invalid"));
  }

  function ready(): boolean {
    let ok = true;
    if (askedAddress && (address ?? "").trim() === "") {
      setAddressError(tp("resend.errors.address"));
      ok = false;
    }
    if (askedPhoto && !photo.file) {
      photo.fail("needed");
      ok = false;
    }
    for (const kind of askedDocuments)
      if (!attachments[kind].file) {
        attachments[kind].fail("needed");
        ok = false;
      }
    return ok;
  }

  async function resend() {
    if (busy) return;
    setStopped(null);
    setRefusal(undefined);
    setAddressError(undefined);
    if (!ready()) return;
    // The branch is read before anything is sent: its version for If-Match.
    if ((askedAddress || askedPhoto) && !read) {
      setStopped(
        branch.error ? (failureOf(branch.error).kind === "offline" ? "offline" : "unavailable") : "unavailable",
      );
      void branch.refetch();
      return;
    }
    setBusy(true);
    try {
      const saved = { merchantId: merchant.id, branchId };
      const typed = (address ?? "").trim();
      const change = askedAddress && read && typed !== read.address ? { address: typed } : {};
      if (sending.photoPending(photo)) {
        if (!(await sending.attachPhoto(photo, saved, { change, version: read?.version }))) return;
      } else if (read && Object.keys(change).length > 0) {
        const answer = await updateBranch(send, branchId, read.version, change);
        client.setQueryData(keys.branch(answer.data.id), answer);
      }
      const picked = askedDocuments.map((kind) => ({ kind, attachment: attachments[kind] }));
      const documents = await sending.sendDocuments(picked, saved);
      if (documents === null) return;
      const said = await sendSubmission(send, client, submit, merchant.id, documents);
      if (said.kind === "unsent") setStopped(said.stopped);
      else if (said.kind === "incomplete") setRefusal(tp("resend.errors.incomplete"));
      else if (said.kind === "refused" && !sending.documentsRefused(said.failure, picked, merchant.id))
        refused(said.failure);
    } catch (error) {
      refused(failureOf(error));
    } finally {
      setBusy(false);
    }
  }

  const fields: ResendProps = {
    ...(askedAddress
      ? {
          address: {
            value: address ?? "",
            onChange: (text: string) => {
              setAddress(text);
              setAddressError(undefined);
            },
            error: addressError,
          },
        }
      : {}),
    ...(askedPhoto
      ? {
          photo: {
            state: photo.file ? ("chosen" as const) : ("none" as const),
            replace: (read?.photos.length ?? 0) > 0,
            error: photo.error,
            onGallery: () => void photo.pick(() => pickPhoto("gallery")),
            onCamera: () => void photo.pick(() => pickPhoto("camera")),
            onRemove: photo.remove,
          },
        }
      : {}),
    documents: askedDocuments.map((kind) => ({
      kind,
      chosen: Boolean(attachments[kind].file),
      error: attachments[kind].error,
      onPick: () => void attachments[kind].pick(pickDocument),
      onRemove: attachments[kind].remove,
    })),
    busy,
    offline: !online,
    onSend: () => void resend(),
    refusal,
    stopped: stopped
      ? {
          kind: stopped,
          retry: () => void resend(),
        }
      : null,
  };
  const resendable = askedAddress || askedPhoto || askedDocuments.length > 0;
  return (
    <Verification
      header={props.header}
      merchant={merchant}
      zone={props.zone}
      now={props.now}
      stale={props.stale}
      onFile={props.onFile}
      onSupport={props.onSupport}
      onOpenPro={() => undefined}
      resend={resendable ? fields : undefined}
    />
  );
}
