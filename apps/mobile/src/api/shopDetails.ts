// What a shop tells the buyers about its product (ADR-092; docs/plans/stage-6-app-product-details.md): a few written words
// and its voice, 30 seconds at most, beside its price in Le Prix du Jour and on its offer.
// - The answers say how long the voice is, never where it's heard: that's asked at the press (`getShopRecording`), and what
//   comes back, good for ten minutes, is played and kept nowhere (T14, T52).
// - Reported once under its key (`reportShopDetails`); the shop never learns who did.
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isReportReceipt, isShopRecording, type ReportReceiptBody, type ShopRecordingBody } from "./shapes.ts";
import type { Report } from "./threads.ts";

export type ShopDetails = { id: string; note?: string; voice?: { seconds: number } };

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

/** An answer's `details`, as the app keeps them: nothing for a shop that says nothing. */
export function shopDetails(body: ShopDetails | undefined): { details?: ShopDetails } {
  if (body === undefined) return {};
  const { id, voice } = body;
  const note = body.note === undefined ? "" : plainNote(body.note);
  if (note === "" && voice === undefined) return {};
  return {
    details: {
      id,
      ...(note === "" ? {} : { note }),
      ...(voice === undefined ? {} : { voice: { seconds: voice.seconds } }),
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
