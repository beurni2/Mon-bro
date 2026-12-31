// S04's reports of what a shop says of a product or of itself, written, photographed or recorded, on Studio's server
// and in its pages (ADR-092, ADR-104; spec §19; ux §19; T9, T13, T14): the fields the queue and a report show, picked from the contract's
// answers (listStudioDetailsReports, getStudioDetailsReport, decideStudioDetailsReport), each checked, so a field the
// contract adds later never reaches a page unread (T9); where these details stand now; and the words. A report is
// what the shop said as it was when reported, never who reported it. The recording is only its length here: its
// address is asked for at the press (./recording.ts). Its photos are only their number, but on the report's own page,
// which shows them from the addresses signed for the operator (T14). The decision's body, the branch and the decision are a reported
// review's (src/review-reports.ts). src/details-reports.test.ts tests it.
import { queueHref, reportHref, type StateFilter } from "./report-queue.ts";
import {
  excerpt,
  pickBranch,
  pickDecision,
  REPORT_REASONS,
  REPORT_STATES,
  type ReportBranch,
  type ReportDecision,
  type ReportReason,
  type ReportState,
} from "./review-reports.ts";
import { SIGNED_PATH, underStorage } from "./storage.ts";
import { t } from "./page-strings.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;
/** The contract's recording: 1 to 30 seconds. */
const VOICE_MAX = 30;
/** The contract's photos of a shop's own: 3 at most. */
const PHOTOS_MAX = 3;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= LONG_TEXT;
const text = (value: unknown): string | null => (isText(value) ? value : null);
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}

/** A recording's length, in whole seconds. */
function pickVoice(value: unknown): number | null {
  const seconds = isRecord(value) ? value["seconds"] : null;
  return typeof seconds === "number" && Number.isInteger(seconds) && seconds >= 1 && seconds <= VOICE_MAX
    ? seconds
    : null;
}

/** How many photos the shop added. */
const pickCount = (value: unknown): number | null =>
  Array.isArray(value) && value.length <= PHOTOS_MAX && value.every(isRecord) ? value.length : null;

/** One of the shop's own photos, as addresses signed for this operator (T14): the small copy a page shows, and the
 * whole photo. */
export interface ReportPhoto {
  readonly small: string;
  readonly whole: string;
  readonly expiresAt: string;
}

/** The report's photos, in the shop's order, for its own page alone (T14): none, or null when one of them isn't at an
 * address the project's storage signed (T15), the only ones Studio opens. An
 * address names its upload; the answer's own `id` stays on Studio's server. */
export function pickReportPhotos(report: unknown, storage: string | null): readonly ReportPhoto[] | null {
  const listed = isRecord(report) ? (report["photos"] ?? []) : null;
  if (pickCount(listed) === null || !Array.isArray(listed)) return null;
  const photos = listed.map((photo: Readonly<Record<string, unknown>>): ReportPhoto | null => {
    const whole = underStorage(photo["url"], storage, SIGNED_PATH);
    // A photo without a small copy shows whole.
    const small = underStorage(photo["small_url"] ?? photo["url"], storage, SIGNED_PATH);
    const expiresAt = photo["url_expires_at"];
    return whole === null || small === null || !isInstant(expiresAt) ? null : { small, whole, expiresAt };
  });
  return photos.every((photo) => photo !== null) ? photos : null;
}

/** Where reported details stand now: on the product, or on the shop's page, still; no longer (an offer sent may show a
 * product's); or hidden. */
export type Standing = "shown" | "replaced" | "hidden";

/** Reported details (StudioDetailsReport), as the queue and their page show them. */
export interface DetailsReport {
  /** The report's id: its page's address. */
  readonly id: string;
  readonly state: ReportState;
  readonly branch: ReportBranch;
  /** The product's name, as shown; null when the shop speaks of itself, on its page. */
  readonly product: string | null;
  /** What the shop wrote, how many photos it added, and how long what it recorded lasts, in seconds: one of them at least. */
  readonly written: string | null;
  readonly photos: number;
  readonly voice: number | null;
  readonly savedAt: string;
  readonly standing: Standing;
  readonly reason: ReportReason;
  /** What the reporter added. */
  readonly note: string | null;
  readonly receivedAt: string;
  readonly decision: ReportDecision | null;
}

/** A report of the contract's answer, or null when a field isn't one Studio reads. */
export function pickDetailsReport(value: unknown): DetailsReport | null {
  if (!isRecord(value) || typeof value["id"] !== "string" || !ID.test(value["id"])) return null;
  const state = oneOf(REPORT_STATES, value["state"]);
  const reason = oneOf(REPORT_REASONS, value["reason"]);
  const branch = pickBranch(value["branch"]);
  const product = optional(value["variant"], (variant) => (isRecord(variant) ? text(variant["title"]) : null));
  const written = optional(value["shop_note"], text);
  const photos = optional(value["photos"], pickCount);
  const voice = optional(value["voice"], pickVoice);
  const note = optional(value["note"], text);
  const decision = optional(value["decision"], pickDecision);
  const { shown, hidden } = value;
  if (
    state === null ||
    reason === null ||
    branch === null ||
    product === undefined ||
    written === undefined ||
    photos === undefined ||
    voice === undefined ||
    note === undefined ||
    decision === undefined ||
    typeof shown !== "boolean" ||
    typeof hidden !== "boolean" ||
    !isInstant(value["saved_at"]) ||
    !isInstant(value["received_at"])
  ) {
    return null;
  }
  // Details say something, one way or the other; a decided report names its decision, and an open one has none.
  if (written === null && voice === null && (photos ?? 0) === 0) return null;
  if ((state === "decided") !== (decision !== null)) return null;
  return {
    id: value["id"],
    state,
    branch,
    product,
    written,
    photos: photos ?? 0,
    voice,
    savedAt: value["saved_at"],
    standing: hidden ? "hidden" : shown ? "shown" : "replaced",
    reason,
    note,
    receivedAt: value["received_at"],
    decision,
  };
}

export interface DetailsReportPage {
  readonly items: readonly DetailsReport[];
  readonly next: string | null;
  readonly serverTime: string;
}

/** The queue's page (StudioDetailsReportPage), or null when a report in it isn't one Studio reads. */
export function pickDetailsReportPage(value: unknown): DetailsReportPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 100) return null;
  const items = value["items"].map(pickDetailsReport);
  const next = optional(value["next_cursor"], (v) =>
    typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
  );
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || next === undefined || !isInstant(serverTime)) return null;
  return { items, next, serverTime };
}

export const DETAILS_QUEUE = "/assistance/signalements/details";

/** The queue's address for its filter and a page. */
export const detailsQueueHref = (filter: StateFilter, cursor: string | null = null): string =>
  queueHref(DETAILS_QUEUE, filter, cursor);

/** A report's address, carrying the queue's filter and page. */
export const detailsReportHref = (id: string, filter: StateFilter, cursor: string | null): string =>
  reportHref(DETAILS_QUEUE, id, filter, cursor);

/** A recording's length: "14 s". */
export const lengthWords = (seconds: number): string => t("duration.seconds", { s: seconds });
const voiceWords = (seconds: number): string => t("details.queue.voice", { length: lengthWords(seconds) });

const photosWords = (count: number): string =>
  count === 1 ? t("details.queue.photo") : t("details.queue.photos", { count });

/** What the shop said, in short: its words cut to one line, and beside them how many photos it added and that it
 * recorded something. */
export function saidInShort({ written, photos, voice }: Pick<DetailsReport, "written" | "photos" | "voice">): {
  readonly words: string | null;
  readonly beside: string | null;
} {
  const beside = [...(photos === 0 ? [] : [photosWords(photos)]), ...(voice === null ? [] : [voiceWords(voice)])];
  return {
    words: written === null ? null : excerpt(written),
    beside: beside.length === 0 ? null : beside.join(" · "),
  };
}

/** What these details are about: a product, by its name, or the shop itself. */
export const subjectWords = ({ product }: Pick<DetailsReport, "product">): string =>
  product ?? t("details.queue.ofItself");
/** Where these details stand now, as their page says it. */
export const standingWords = ({ product, standing }: Pick<DetailsReport, "product" | "standing">): string =>
  t(product === null ? `details.standingOfItself.${standing}` : `details.standing.${standing}`);
/** "Détails conservés" or "Détails masqués". */
export const detailsOutcomeWords = (outcome: "kept" | "hidden"): string => t(`details.outcomes.${outcome}`);
