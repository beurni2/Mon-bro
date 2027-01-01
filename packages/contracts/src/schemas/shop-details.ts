// A shop's own details on a product it sells (ADR-092, ADR-104; FQ157, FQ168; M07, B09, B11; T6 to T9, T14, T68,
// T72): a note it writes, a few seconds it records, up to three photos of its own. Buyers find them beside that shop's
// price of the day, and the note and the recording on its offer too. Each save makes new details with an id of their
// own, so an offer keeps the ones it was sent with, a report names exactly what was read, heard or seen, and Studio
// takes exactly that off.
import Type from "typebox";

import { id, input, instant, noteText, serverTime } from "../common.ts";
import { named, opt } from "../registry.ts";
import { UploadStatus } from "./uploads.ts";

const seconds = () =>
  Type.Integer({
    minimum: 1,
    maximum: 30,
    description: "How long it lasts, in whole seconds, as the server measured it.",
  });

const note = () =>
  Type.String({ minLength: 1, maxLength: 300, description: "What the shop wrote, in its own words, as it wrote it." });

export const ShopRecording = named(
  "ShopRecording",
  "What the shop recorded: how long it lasts. Its sound is asked for when someone presses it, never before (`getShopRecording`; T52).",
  Type.Object({ seconds: seconds() }),
);

export const ShopDetails = named(
  "ShopDetails",
  "What a shop says of a product it sells, on its offer (beside its price, `ShopProductDetails`), or of itself on its page (its presentation: `PublicStorefront.presentation`), in its own words (ADR-092, ADR-099): a note, a recording, or both. It's the shop's own, never Mon Bro's nor the catalog's, and stands for no price, stock or warranty. Absent where the shop said nothing, where Studio took it off, and, on its page, while the shop is closed on Mon Bro: suspended, or its zone or its city closed.",
  Type.Object({
    id: id("These details' id: each change of the shop's makes new ones."),
    note: opt(note()),
    voice: opt(ShopRecording),
  }),
);

// Sending a recording (T14, T15): one file at the address the API signed, checked before anyone hears it.

export const ShopRecordingCreate = named(
  "ShopRecordingCreate",
  "Ask where to put a recording for a product the branch sells, or for its page: 30 seconds at most.",
  input({
    content_type: Type.Literal("audio/mp4", { description: "AAC in MPEG-4, as Expo's recorder writes it." }),
    byte_size: Type.Integer({ minimum: 1, maximum: 1_000_000, description: "The file's exact size: at most 1 MB." }),
  }),
);

export const ShopRecordingTicket = named(
  "ShopRecordingTicket",
  "Where to put the recording, as for a photo (`UploadTicket`): one `PUT` of the exact bytes to `upload_url`, with exactly the `headers` listed, before `expires_at`. Never logged or shared (T15).",
  Type.Object({
    recording_id: id(
      "Read with `getShopRecordingUpload` until it's ready, then saved in `details.recording_id`, or `presentation.recording_id`.",
    ),
    upload_url: Type.String({
      format: "uri",
      pattern: "^https://",
      description: "A signed URL for this one pending object.",
    }),
    headers: Type.Array(Type.Object({ name: Type.String(), value: Type.String() }), {
      description:
        "The headers the `PUT` sends, each exactly: the declared `Content-Type`, and `Cache-Control: no-store`.",
    }),
    expires_at: instant("When the URL stops working."),
    server_time: serverTime(),
  }),
);

export const ShopRecordingUpload = named(
  "ShopRecordingUpload",
  "A recording on its way, for whoever sends it: `ready` once the server has checked it and taken everything but the sound out of the file.",
  Type.Object({
    id: id(),
    status: UploadStatus,
    rejection: opt(
      Type.Enum(["type", "size", "length"], {
        description:
          "With rejected, why: `type`, it isn't one track of AAC in MPEG-4, or can't be read; `size`, not the size said; `length`, it lasts less than a second, or more than 30.",
      }),
    ),
    seconds: opt(seconds()),
    created_at: instant("When the URL was issued."),
    ready_at: opt(instant("When it became ready.")),
    server_time: serverTime(),
  }),
);

export const ShopRecordingLink = named(
  "ShopRecordingLink",
  "Where to hear a shop's recording (T14): an address signed for this reader now, for ten minutes at most, kept in memory only. It's an MPEG-4 file, its sound in AAC.",
  Type.Object({
    url: Type.String({ format: "uri", pattern: "^https://", description: "Works until `url_expires_at`." }),
    url_expires_at: instant("When the address stops working. Ask again for another."),
    seconds: seconds(),
    server_time: serverTime(),
  }),
);

export const BranchProductRecording = named(
  "BranchProductRecording",
  "The product's recording, or the branch's own, for the branch's staff.",
  Type.Object({
    recording_id: id("Sent back in `details.recording_id`, or `presentation.recording_id`, to keep it."),
    seconds: seconds(),
  }),
);

/** What a shop says, for its own staff: on a product, or on itself. */
const ownFields = {
  id: id(
    "These details' id, as buyers' `ShopDetails.id`: the staff hear the recording by it too (`getShopRecording`), until Studio takes it off.",
  ),
  note: opt(note()),
  voice: opt(BranchProductRecording),
  saved_at: instant("When the shop last changed them."),
  taken_off_at: opt(
    instant(
      "When Studio took them off: no buyer finds them since. Sent back as they are, nothing changes and they stay taken off. In a change, this recording can't be kept, nor a product's photos here: the shop may write, record or add others.",
    ),
  ),
};

/** What a shop saves of its own words: whole, each time. */
const savedFields = {
  note: opt(
    noteText(
      300,
      "What the shop adds for buyers, as written. A link or an e-mail address in it is refused, and so is a phone number in a shop's presentation (T13): INVALID_REQUEST naming `details.note`, or `presentation.note`.",
    ),
  ),
  recording_id: opt(
    id(
      "A ready recording of the caller's for this branch (`createShopRecording`), never saved before; or the one the product, or the presentation, has (`voice.recording_id`), to keep it, unless Studio took it off.",
    ),
  ),
};

export const BranchPresentation = named(
  "BranchPresentation",
  "What the branch says of itself on its page, for its staff (ADR-099): what buyers read and hear, or what they did until Studio took it off.",
  Type.Object(ownFields),
);

export const BranchPresentationSave = named(
  "BranchPresentationSave",
  "What the branch says of itself, as it is after the save, whole: a note left out is taken away, and so is a recording; with neither, it says nothing. The same as now, it changes nothing. The page's photos are the branch's own (`photo_upload_ids`).",
  input(savedFields),
);

export const BranchProductPhoto = named(
  "BranchProductPhoto",
  "A photo of the product the shop added itself (ADR-104), for the branch's staff: the checked photo, without the place or the date it was taken, through addresses signed for this reader after the authorization check (T14). Never cached, logged or shared; read the product again once they expire. Buyers read its public copy, which has no such id (`ShopProductDetails.photos`).",
  Type.Object({
    upload_id: id("Sent back in `details.photo_upload_ids` to keep it."),
    url: Type.String({
      format: "uri",
      pattern: "^https://",
      description: "The whole photo, at most 4 096 pixels a side. Works until `url_expires_at`.",
    }),
    small_url: opt(
      Type.String({
        format: "uri",
        pattern: "^https://",
        description: "The same photo, whole, at most 640 pixels a side: for a page that shows it small (T52).",
      }),
    ),
    url_expires_at: instant("When both addresses stop working."),
    width: Type.Integer({ minimum: 1, description: "Of `url`, in pixels." }),
    height: Type.Integer({ minimum: 1, description: "Of `url`, in pixels." }),
  }),
);

export const BranchProductDetails = named(
  "BranchProductDetails",
  "The shop's own details on the product, for its staff (M07; ADR-092, ADR-104): what buyers read, hear and see, or what they did until Studio took it off. A product taken out of the shop loses them.",
  Type.Object({
    ...ownFields,
    photos: opt(
      Type.Array(BranchProductPhoto, {
        description:
          "The shop's own photos of it, in the shop's order, 3 at most, beside the catalog's (`variant.images`), which stay. Absent when it added none.",
      }),
    ),
  }),
);

export const BranchProductDetailsSave = named(
  "BranchProductDetailsSave",
  "The shop's own details on a product, as they are after the save: a note left out is taken away, and so is a recording; photos left out are the same photos as now, and `[]` takes them away. With no note, no recording and no photo, there are none. The same as now, they change nothing.",
  input({
    ...savedFields,
    photo_upload_ids: opt(
      Type.Array(id(), {
        maxItems: 3,
        uniqueItems: true,
        description:
          "The shop's own photos of the product, in order, 3 at most (ADR-104): ready uploads of the caller's with purpose `product_photo`, issued for this merchant and never saved before, or ones the product has (`photos[].upload_id`), whoever added them, to keep them. Any other id answers NOT_FOUND naming its place, as `details.photo_upload_ids.0`, as does an upload removed after a day unsaved (FQ40). When Studio took these details off, a change starts without their photos: left out, they're left behind, and one sent back answers NOT_FOUND. On a used product, only `[]` or nothing: buyers find these photos beside a price of the day, which only a new one has.",
      }),
    ),
  }),
);
