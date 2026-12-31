// What a shop tells the buyers in its own words, 300 characters and its voice, 30 seconds at most: about its product
// (ADR-092; docs/plans/stage-6-app-product-details.md), beside its price in Le Prix du Jour and on its offer, and about
// itself (docs/plans/stage-6-app-shop-presentation.md), on its page.
// - The answers say how long the voice is, never where it's heard: that's asked at the press (`getShopRecording`), and what
//   comes back, good for ten minutes, is played and kept nowhere (T14, T52).
// - Reported once under its key (`reportShopDetails`); the shop never learns who did.
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isPublicPhoto,
  isReportReceipt,
  isShopRecording,
  type OwnDetailsBody,
  type ReportReceiptBody,
  type ShopDetailsBody,
  type ShopRecordingBody,
} from "./shapes.ts";
import type { Report } from "./threads.ts";

/** A shop's own photo of its product, as buyers see it: the copy a page draws, the one that opens, and how wide it is for
 * its height. */
export type ShopPhoto = { small: string; large: string; shape: number };
export type ShopDetails = { id: string; note?: string; voice?: { seconds: number }; photos?: ShopPhoto[] };

/** The same photo for the shop's staff: by its upload, which a save sends back to keep it. */
export type OwnPhoto = { id: string; uri: string };

/** The shop's own, as its staff read them: `voice` by its recording, which a save sends back to keep it. Once Mon Bro took
 * them off (`takenOffAt`), none of it is shown. */
export type OwnDetails = {
  id: string;
  note?: string;
  voice?: { recordingId: string; seconds: number };
  photos?: OwnPhoto[];
  takenOffAt?: string;
};

/** Without its photos, whatever the answer holds: a branch's own goes in the phone's cache, where no signed address may
 * (T14). */
export const ownDetails = (said: OwnDetailsBody): OwnDetails => ({
  id: said.id,
  ...(said.note === undefined ? {} : { note: said.note }),
  ...(said.voice === undefined ? {} : { voice: { recordingId: said.voice.recording_id, seconds: said.voice.seconds } }),
  ...(said.taken_off_at === undefined ? {} : { takenOffAt: said.taken_off_at }),
});

/** A product's, with the shop's own photos of it: read in memory alone. */
export const ownProductDetails = (said: OwnDetailsBody): OwnDetails => ({
  ...ownDetails(said),
  ...(said.photos === undefined
    ? {}
    : { photos: said.photos.map((photo) => ({ id: photo.upload_id, uri: photo.small_url ?? photo.url })) }),
});

/** What buyers read and hear of them now: once taken off by Mon Bro, nothing. */
export const shownDetails = (own: OwnDetails | undefined) => (own?.takenOffAt === undefined ? own : undefined);

/** The most lines a note is drawn on as its shop broke them: past that, one line. */
const MOST_LINES = 6;

/** A shop's note as buyers read it: its words and its lines, never taller than the prices after it, and without what
 * can disguise a text (direction and other control characters, piled-up accents). */
export function plainNote(note: string): string {
  const lines = note
    .split(/[\n\u2028\u2029]/u)
    .map((line) =>
      line
        .replace(/\p{Cc}/gu, " ")
        .replace(/\p{Cf}/gu, "")
        .replace(/(\p{M}{2})\p{M}+/gu, "$1"),
    )
    .map((line) => line.trim())
    .filter(Boolean);
  return [...lines.slice(0, MOST_LINES - 1), lines.slice(MOST_LINES - 1).join(" ")].filter(Boolean).join("\n");
}

/** An answer's `details`, as the app keeps them: nothing for a shop that says nothing. Never a photo: an offer has its own,
 * and so has a shop's page (ADR-104). */
export const shopDetails = (body: ShopDetailsBody | undefined): { details?: ShopDetails } =>
  body === undefined ? {} : shopProductDetails({ ...body, photos: [] });

/** The same beside a shop's price of a product, with its own photos of it. */
export function shopProductDetails(body: ShopDetailsBody | undefined): { details?: ShopDetails } {
  if (body === undefined) return {};
  const { id, voice } = body;
  const note = body.note === undefined ? "" : plainNote(body.note);
  const photos = (body.photos ?? []).filter(isPublicPhoto).map((photo) => ({
    small: photo.small_url ?? photo.url,
    large: photo.url,
    shape: photo.width / photo.height || 1,
  }));
  if (note === "" && voice === undefined && photos.length === 0) return {};
  return {
    details: {
      id,
      ...(note === "" ? {} : { note }),
      ...(voice === undefined ? {} : { voice: { seconds: voice.seconds } }),
      ...(photos.length === 0 ? {} : { photos }),
    },
  };
}

/** `GET /v1/product-details/{id}/recording`: where the voice is heard, for ten minutes. A guest may ask. `onGone`: the
 * shop changed it, or Mon Bro took it off, so what's on the page is read again. */
export async function hearDetails(send: Send, detailsId: string, onGone?: () => void): Promise<string> {
  let answer: Fetched<ShopRecordingBody>;
  try {
    answer = await fetched(
      send,
      { method: "GET", path: "/v1/product-details/{details_id}/recording", params: { details_id: detailsId } },
      isShopRecording,
    );
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") onGone?.();
    throw error;
  }
  return answer.data.url;
}

/** `POST /v1/product-details/{id}/reports`, idempotent. */
export async function reportShopDetails(send: Send, key: string, detailsId: string, report: Report) {
  const note = report.note.trim();
  const answer: Fetched<ReportReceiptBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/product-details/{details_id}/reports",
      params: { details_id: detailsId },
      headers: commandHeaders(key),
      body: { reason: report.reason, ...(note ? { note } : {}) },
    },
    isReportReceipt,
  );
  return { data: { receivedAt: answer.data.received_at }, at: answer.at };
}
