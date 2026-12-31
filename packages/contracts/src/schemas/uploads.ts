// Uploads (ADR-010; T14, T15). The app and the web apps put a file only at the signed upload URL the
// API issued for their own pending upload; the worker checks its type and size and strips its
// metadata before anyone else can read it. No answer here carries a read URL.
import Type from "typebox";

import { id, input, instant, serverTime } from "../common.ts";
import { named, opt } from "../registry.ts";

export const UploadPurpose = named(
  "UploadPurpose",
  "What an upload is for, which decides where it ends up (ADR-010): a verification document stays private and is read only through Studio's short-lived URLs; a branch or catalog photo becomes a public derivative, shown on no public page until its merchant is approved, and its address too when that has its own check (FQ146); an offer's photo of the actual item stays private, read by the request's buyer and Studio alone through short-lived URLs (T14, T71), never made public; a `product_photo`, one a shop adds to a product it sells (3 at most; ADR-104), becomes a public derivative beside that shop's price once saved (`saveBranchProduct`), for as long as the shop keeps it there and Studio doesn't take it off; a `case_evidence` photo, for one of the shop's cases, stays private too, read by the shop and Studio alone, never by the customer (T9).",
  Type.Enum([
    "verification_document",
    "branch_photo",
    "catalog_photo",
    "offer_photo",
    "case_evidence",
    "product_photo",
  ]),
);

export const UploadContentType = named(
  "UploadContentType",
  "The file types accepted: JPEG and PNG photos, and PDF for documents only.",
  Type.Enum(["image/jpeg", "image/png", "application/pdf"]),
);

export const UploadCreate = named(
  "UploadCreate",
  "Ask for a signed upload URL, for a merchant whose owner or manager the caller is, or, for an `offer_photo`, whose staff answering requests at one of its branches the caller is (spec §18), or, for a `product_photo`, whose staff listing products at one of its branches the caller is (owner, manager, sales clerk), or, for `case_evidence`, whose cases the caller may write in (`listBranchCases`). The upload belongs to the caller and that merchant: no one else can attach it.",
  input({
    purpose: UploadPurpose,
    content_type: UploadContentType,
    byte_size: Type.Integer({ minimum: 1, maximum: 10_000_000, description: "The file's exact size: at most 10 MB." }),
    merchant_id: id(),
  }),
);

export const UploadTicket = named(
  "UploadTicket",
  "Where to put the file: one `PUT` of the exact bytes to `upload_url`, with exactly the `headers` listed, before `expires_at`. The URL takes one upload and never overwrites one. Anyone holding it could use it, so it's never logged or shared (T15). The file that becomes ready is the worker's checked, stripped copy, never the pending object (T14).",
  Type.Object({
    upload_id: id(),
    upload_url: Type.String({
      format: "uri",
      pattern: "^https://",
      description: "A signed URL for this one pending object.",
    }),
    headers: Type.Array(Type.Object({ name: Type.String(), value: Type.String() }), {
      description:
        "The headers the `PUT` sends, each exactly: the declared `Content-Type`, and `Cache-Control: no-store` so no cache keeps a private file (ADR-010).",
    }),
    expires_at: instant("When the URL stops working."),
    server_time: serverTime(),
  }),
);

export const UploadStatus = named(
  "UploadStatus",
  "pending until the file arrives; processing while the worker checks it; ready to use, for at least a day: one that nothing attached by then is removed within the hour after, and answers NOT_FOUND (FQ40); rejected when its type, size or content was refused.",
  Type.Enum(["pending", "processing", "ready", "rejected"]),
);

export const Upload = named(
  "Upload",
  "An upload's state, for its uploader.",
  Type.Object({
    id: id(),
    purpose: UploadPurpose,
    content_type: UploadContentType,
    status: UploadStatus,
    rejection: opt(Type.Enum(["type", "size", "unreadable"], { description: "With rejected: why." })),
    created_at: instant("When the URL was issued."),
    ready_at: opt(instant("When it became ready.")),
  }),
);
