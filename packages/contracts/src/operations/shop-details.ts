// A shop's own details on a product (ADR-092; FQ157; B09, B11, M07): sending a recording, hearing one when it's
// pressed, and reporting what a shop says. The shop saves them in `saveBranchProduct`; Studio decides the reports in
// `support.ts`.
import type { Operation } from "../operation.ts";
import * as i from "../schemas/intents.ts";
import * as d from "../schemas/shop-details.ts";

export const SHOP_DETAILS_OPERATIONS: readonly Operation[] = [
  {
    id: "createShopRecording",
    method: "post",
    path: "/v1/branches/{branch_id}/recordings",
    summary: "Get a signed URL for a shop's recording",
    description:
      "For staff there holding a catalog task (owner, manager, sales clerk): where to put a recording for a product the branch sells (M07; ADR-092; T15), or for the shop's page (`updateBranch` `presentation`; M20). The server then checks it: one track of AAC in MPEG-4, 30 seconds at most, and nothing kept in the file but its sound (T14). It's nobody's to hear until the product or the page is saved with it, and one nothing took within a day is removed. As with `createUpload`, the receipt keeps the recording's id, never the URL: a replay with the same key signs a fresh URL until the file arrives, for a day at most, then answers STATE_CONFLICT, and an account has its limit. It's never transcribed, and no model hears it (T68).",
    idempotent: true,
    body: d.ShopRecordingCreate,
    ok: { status: 201, json: d.ShopRecordingTicket },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "getShopRecordingUpload",
    method: "get",
    path: "/v1/branches/{branch_id}/recordings/{recording_id}",
    summary: "Read a recording's state",
    description:
      "For whoever sent it: whether it's ready to save, and how long it lasts. It never carries an address to hear it. One nothing took within a day is removed, and then answers NOT_FOUND: record again.",
    ok: { status: 200, json: d.ShopRecordingUpload },
  },
  {
    id: "getShopRecording",
    method: "get",
    path: "/v1/product-details/{details_id}/recording",
    summary: "Hear a shop's recording",
    description:
      "The address of the recording in a shop's own details, signed for this reader when they press it (ADR-092; T14, T52). For whoever an answer gives those details now: anyone, while they stand beside a price of the day (T19) or on the shop's page, published and open on Mon Bro (B31, W03; FQ166); a buyer, on an offer `getOffer` gives them, for its current version, also once it's expired, withdrawn or declined (T8, T27); the branch's staff, on the product's page, the branch's own or an offer they read. To anyone else, for details without a recording and for ones Studio took off, the staff included, NOT_FOUND (T7). Without a token, the reader is a guest; one that isn't live any more answers UNAUTHENTICATED, so the app renews its session and asks again. Nothing is transcribed, and no model hears it (T68).",
    public: true,
    ok: { status: 200, json: d.ShopRecordingLink },
    errors: ["UNAUTHENTICATED"],
  },
  {
    id: "reportShopDetails",
    method: "post",
    path: "/v1/product-details/{details_id}/reports",
    summary: "Report a shop's details",
    description:
      "For a signed-in account: reports these details to Studio, the note, the recording and the photos together, with a reason (ADR-092, ADR-104; spec §19). It takes the ones the product has now, the ones it had until a day ago, whether or not a price still stands beside them, a shop's presentation the same way once its page is published, suspended since or not, and the ones on an offer `getOffer` gives the caller: so what someone just read, heard or saw can still be reported. Any others, and ones Studio took off, answer NOT_FOUND (T7); staff of the shop, at any of its branches, get FORBIDDEN. The shop isn't told who reported them. While Studio hasn't decided, an account's second report of the same details counts once and answers the first's receipt; ones Studio kept may be reported again. Counted: an account makes 20 such reports in ten minutes from the first, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up (nothing kept, so the same key may be sent again); a retry under a key already answered is never limited, and answers the report it made.",
    idempotent: true,
    body: i.ReportCreate,
    ok: { status: 201, json: i.ReportReceipt },
    errors: ["FORBIDDEN"],
  },
];
