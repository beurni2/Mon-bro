// A proof an operator attaches (S07; spec §17; T14): the files it may be, and its upload as getStudioProofUpload
// answers it (StudioProofUpload). src/proof-steps.test.ts tests it.
import { may, must, oneOf, record, whole } from "./reading.ts";

/** A photo, or a PDF such as the partner's written answer (StudioProofUploadCreate). */
export const PROOF_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;

const STATUSES = ["pending", "processing", "ready", "rejected"] as const;
export const REJECTIONS = ["type", "size", "unreadable"] as const;
export type Rejection = (typeof REJECTIONS)[number];

export interface ProofUpload {
  readonly status: (typeof STATUSES)[number];
  readonly rejection: Rejection | null;
}

/** The upload `id`; null for another one's, or one Studio can't read whole. */
export const pickProofUpload = (value: unknown, id: string): ProofUpload | null =>
  whole(() => {
    const upload = record(value);
    must(upload["id"], oneOf([id]));
    return {
      status: must(upload["status"], oneOf(STATUSES)),
      rejection: may(upload["rejection"], oneOf(REJECTIONS)),
    };
  });
