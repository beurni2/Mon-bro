// The buyer's own photo: the reference photo picked on B06 and in "Modifier ma recherche"
// (docs/plans/stage-2-app-requests.md, parts 4b and 4f), and a support case's evidence on B30
// (docs/plans/stage-2-app-support.md), or a shop's own on M19 (`merchantId`; docs/plans/stage-4-app-shop-disputes.md):
// picked (src/pro/picked.ts), sent at once to the URL the server signs
// (`createMyUpload`, T14, T15), and handed over by its upload's id once the server has it; the picked
// copy deleted then, after a refusal, a removal or leaving the screen (never left in the cache, T14).
// A photo that arrives once the screen has gone, or once the session changed, is dropped: its
// upload, unattached, lapses (FQ40).
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { sendMyUpload, sendUpload, useProgress, type BuyerPurpose, type LocalFile } from "../api/uploads.ts";
import { forgetPicked, pickPhoto } from "../pro/picked.ts";
import type { PhotoState } from "../screens/Compose.tsx";
import { useSession } from "../session/SessionProvider.tsx";

/** Called with the upload's id once the server has the photo. */
export type PhotoReady = (uploadId: string) => void;

/** The photo's state on the screen (null: as the screen's fields say), and its actions. `merchantId`: the shop whose
 * case it goes with; without one it's the buyer's own. */
export function useReferencePhoto(purpose: BuyerPurpose = "request_photo", merchantId?: string) {
  const send = useApi();
  const { cacheTag } = useSession();
  const progressOf = useProgress();
  const [photo, setPhoto] = useState<PhotoState | null>(null);
  const [file, setFile] = useState<LocalFile | null>(null);
  const latest = useRef({ tag: cacheTag, file, mounted: true });
  useEffect(() => {
    latest.current.tag = cacheTag;
    latest.current.file = file;
  });
  useEffect(() => {
    const at = latest.current;
    at.mounted = true;
    return () => {
      at.mounted = false;
      // The picked copy goes with the screen: never left in the cache (T14).
      forgetPicked(at.file);
    };
  }, []);

  const sendPhoto = async (picked: LocalFile, onReady: PhotoReady) => {
    setPhoto({ kind: "sending" });
    const tag = latest.current.tag;
    try {
      const progress = progressOf(picked.key);
      const sent =
        merchantId === undefined
          ? await sendMyUpload(send, picked, progress, undefined, purpose)
          : await sendUpload(send, picked, "case_evidence", merchantId, progress);
      // Left, or another session: nothing of this screen is kept any more.
      if (!latest.current.mounted || latest.current.tag !== tag) {
        forgetPicked(picked);
        return;
      }
      if (sent.kind === "ready") {
        forgetPicked(picked);
        setFile(null);
        setPhoto({ kind: "sent" });
        onReady(sent.uploadId);
      } else if (sent.kind === "rejected") {
        forgetPicked(picked);
        setFile(null);
        setPhoto({ kind: "none", refusal: sent.reason ?? "unreadable" });
      } else if (sent.kind === "gone") {
        forgetPicked(picked);
        setFile(null);
        setPhoto({ kind: "gone" });
      } else {
        // Still being checked: the server has it; "Réessayer" only asks again, under the same key.
        setPhoto({ kind: "checking" });
      }
    } catch {
      // Any failure, the contract's or not: the copy is kept for "Renvoyer cette photo" (F10).
      if (latest.current.mounted) setPhoto({ kind: "failed" });
    }
  };

  return {
    photo,
    pick: (source: "gallery" | "camera", onReady: PhotoReady) => {
      void pickPhoto(source).then((picked) => {
        if (picked.kind === "cancelled") return;
        if (picked.kind === "refused") {
          setPhoto({ kind: "none", refusal: picked.reason });
          return;
        }
        forgetPicked(file);
        setFile(picked.file);
        void sendPhoto(picked.file, onReady);
      });
    },
    retry: (onReady: PhotoReady) => {
      if (file) void sendPhoto(file, onReady);
    },
    /** The photo taken off: the screen's fields drop it too. */
    remove: () => {
      forgetPicked(file);
      setFile(null);
      setPhoto({ kind: "none" });
    },
    /** Back to what the screen's fields say (a new photo the server no longer had, B08). */
    reset: () => {
      forgetPicked(file);
      setFile(null);
      setPhoto(null);
    },
  };
}
