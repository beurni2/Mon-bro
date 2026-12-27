// One file a screen holds for an application (docs/plans/stage-1-app-pro-documents.md): the file
// picked, in memory only, and what went wrong with it. Its copy in the app's cache is deleted once
// the server has accepted it (src/pro/sending.ts), when it's replaced or removed, when the server
// refuses it, and when the screen closes, sent or not, even with the picker still open (`forgetPicked`;
// T14); sign-out deletes
// whatever is left (`purgePicked`).
import { useEffect, useMemo, useRef, useState } from "react";

import type { LocalFile, Rejection } from "../api/uploads.ts";
import type { AttachError } from "../screens/Attachments.tsx";
import { forgetPicked, type PickResult } from "./picked.ts";

export type Attachment = {
  file: LocalFile | null;
  error: AttachError | null;
  /** Opens a picker and keeps what it gives, or says why it was refused; true once a file is kept. */
  pick: (how: () => Promise<PickResult>) => Promise<boolean>;
  remove: () => void;
  /** The server refused the file, or no longer has its upload (its copy goes: another must be
   * picked), or it's still being checked, or it's needed for the submission (the file, if any,
   * stays). */
  fail: (error: Rejection | "again" | "slow" | "needed") => void;
};

export function useAttachment(): Attachment {
  const [file, setFile] = useState<LocalFile | null>(null);
  const [error, setError] = useState<AttachError | null>(null);
  /** The screen has closed, maybe with the picker still open. */
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  useEffect(
    () => () => {
      forgetPicked(file);
    },
    [file],
  );
  return useMemo(
    () => ({
      file,
      error,
      pick: async (how) => {
        const result = await how().catch((): PickResult => ({ kind: "refused", reason: "unreadable" }));
        if (result.kind === "picked") {
          // Nobody is left to send it: its copy goes at once.
          if (closed.current) {
            forgetPicked(result.file);
            return false;
          }
          setFile(result.file);
          setError(null);
          return true;
        }
        if (result.kind === "refused") setError(result.reason);
        return false;
      },
      remove: () => {
        setFile(null);
        setError(null);
      },
      fail: (reason) => {
        if (reason !== "slow" && reason !== "needed") setFile(null);
        setError(reason);
      },
    }),
    [file, error],
  );
}
