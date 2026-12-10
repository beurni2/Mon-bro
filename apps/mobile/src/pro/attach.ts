// One file a screen holds for an application (docs/plans/stage-1-app-pro-documents.md): the file
// picked, in memory only, and what went wrong with it. Its copy in the app's cache is deleted once
// the server has accepted it (src/pro/sending.ts), when it's replaced or removed, when the server
// refuses it, and when the screen closes, sent or not (`forgetPicked`; T14); sign-out deletes
// whatever is left (`purgePicked`).
import { useEffect, useMemo, useState } from "react";

import type { LocalFile, Rejection } from "../api/uploads.ts";
import type { AttachError } from "../screens/Attachments.tsx";
import { forgetPicked, type PickResult } from "./picked.ts";

export type Attachment = {
  file: LocalFile | null;
  error: AttachError | null;
  /** Opens a picker and keeps what it gives, or says why it was refused. */
  pick: (how: () => Promise<PickResult>) => Promise<void>;
  remove: () => void;
  /** The server refused the file, or no longer has its upload (its copy goes: another must be
   * picked), or it's still being checked, or it's needed for the submission (the file, if any,
   * stays). */
  fail: (error: Rejection | "again" | "slow" | "needed") => void;
};

export function useAttachment(): Attachment {
  const [file, setFile] = useState<LocalFile | null>(null);
  const [error, setError] = useState<AttachError | null>(null);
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
          setFile(result.file);
          setError(null);
        } else if (result.kind === "refused") setError(result.reason);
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
