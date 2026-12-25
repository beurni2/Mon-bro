// One photo of evidence, as B30's form and « Ajouter une précision » hold it, and a shop's answer on M19 (T14): picked, sent at once
// (src/requests/photo.ts, purpose `case_evidence`), and its upload's id once the server has it. The id
// is what a case is given; the photo itself is never drawn or kept.
import { useEffect, useRef, useState } from "react";

import type { PhotoState } from "../screens/Compose.tsx";
import { useReferencePhoto } from "./photo.ts";

export type Evidence = {
  photo: PhotoState;
  /** The upload the server has, ready to go with a case. */
  uploadId: string | null;
  pick: (source: "gallery" | "camera") => void;
  retry: () => void;
  remove: () => void;
  /** The server no longer has the upload (FQ40): the photo is asked for again. */
  lapse: () => void;
};

/** `first`: the upload a draft kept. `onUpload`: told, as of its latest render, of each change. `merchantId`: the shop
 * whose own photo it is. */
export function useEvidence(
  first: string | null,
  onUpload: (uploadId: string | null) => void,
  merchantId?: string,
): Evidence {
  const mine = useReferencePhoto("case_evidence", merchantId);
  const [uploadId, setUploadId] = useState(first);
  const [lapsed, setLapsed] = useState(false);
  const told = useRef(onUpload);
  useEffect(() => {
    told.current = onUpload;
  });
  const set = (id: string | null) => {
    setUploadId(id);
    told.current(id);
  };
  return {
    photo: mine.photo ?? (uploadId !== null ? { kind: "sent" } : lapsed ? { kind: "gone" } : { kind: "none" }),
    uploadId,
    pick: (source) => {
      mine.pick(source, set);
    },
    retry: () => {
      mine.retry(set);
    },
    remove: () => {
      mine.remove();
      set(null);
    },
    lapse: () => {
      mine.reset();
      set(null);
      setLapsed(true);
    },
  };
}
