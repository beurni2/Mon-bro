// S03's verification (spec §18, §19; studio §7; T13, T54), the parts that are rules rather than
// layout: the list's choices and its address, whether a dossier waits for Studio's decision, the
// decision bodies the contract takes and what a form still lacks, when a dossier was received, the
// masked business phone, and how a branch's opening hours and a document's size read. The pages and
// the server steps use these; src/verification.test.ts tests them.
import type { VerificationBody } from "./api.ts";
import { cleanReason } from "./command.ts";
import { cursorOf, EVERY_STATE, joined } from "./submissions.ts";

export type VerificationStatus = VerificationBody["status"];
export type Activity = VerificationBody["permitted_activities"][number];
export type VerificationItem = VerificationBody["requested_items"][number];
export type Eligibility = VerificationBody["campaign_eligibility"];
export type OpeningHours = VerificationBody["branches"][number]["hours"][number];
export type HistoryEvent = VerificationBody["history"][number];

/** The queue's filters, in the order a reviewer works: waiting for Studio first, then waiting for
 * the shop, then decided, then not yet sent. */
export const STATUSES: readonly VerificationStatus[] = [
  "submitted",
  "needs_information",
  "approved",
  "restricted",
  "rejected",
  "draft",
];

/** The activities a verification permits (the contract's Activity), in the spec's order (§18). */
export const ACTIVITIES: readonly Activity[] = ["answer_requests", "confirm_daily_prices", "offer_plans"];

/** What Studio can ask a shop for (the contract's VerificationItem): the business, its branches,
 * then its documents. */
export const ITEMS: readonly VerificationItem[] = [
  "business_name",
  "business_phone",
  "categories",
  "branch_address",
  "branch_zone",
  "branch_hours",
  "branch_photo",
  "identity_document",
  "branch_document",
];

/** The status a link names (`?statut=submitted`), or null for none or anything else. */
export function statusOf(value: unknown): VerificationStatus | null {
  return STATUSES.find((status) => status === value) ?? null;
}

/** The list's one choice and its page. */
export interface FilePlace {
  /** One status, the dossiers that wait for Studio unless said; null for every one. */
  readonly status: VerificationStatus | null;
  readonly cursor: string | null;
}

/** The list as it opens: what waits for Studio's decision. */
export const TO_EXAMINE: FilePlace = { status: "submitted", cursor: null };

/** The list's choice and page from an address (`?statut=&curseur=`): its own, or a dossier's, which
 * carries them for the way back (src/areas.ts `keeps`). */
export function placeInFiles(params: Readonly<Record<string, string | string[] | undefined>>): FilePlace {
  return {
    status: params["statut"] === EVERY_STATE ? null : (statusOf(params["statut"]) ?? TO_EXAMINE.status),
    cursor: cursorOf(params["curseur"]),
  };
}

const address = (path: string, { status, cursor }: FilePlace) =>
  joined(path, [
    ["statut", status === TO_EXAMINE.status ? null : (status ?? EVERY_STATE)],
    ["curseur", cursor],
  ]);

/** The list's address for its choice and a page. */
export const filesHref = (at: FilePlace): string => address("/boutiques", at);

/** The API's path for a page of the list: listStudioVerifications. */
export const filesPath = ({ status, cursor }: FilePlace): string =>
  joined("/v1/studio/verifications", [
    ["status", status],
    ["cursor", cursor],
  ]);

/** A dossier's address, with where the list was. */
export const fileHref = (id: string, at: FilePlace): string => address(`/boutiques/${encodeURIComponent(id)}`, at);

/** True when the dossier waits for Studio's decision. Only a submitted one does: the shop is still
 * writing a draft, owes the information asked for, or the dossier is decided, and the contract's
 * decideVerification answers STATE_CONFLICT to those (restricting an approved shop comes in Stage 8). */
export function decidable(status: VerificationStatus): boolean {
  return status === "submitted";
}

/** When the dossier was last sent for review: its history's last `submitted` step, or null. */
export function submittedAt(history: readonly HistoryEvent[]): string | null {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const event = history[i];
    if (event?.status === "submitted") return event.at;
  }
  return null;
}

/** The history's last step, which carries Studio's last reason when Studio decided. */
export function lastEvent(history: readonly HistoryEvent[]): HistoryEvent | null {
  return history.at(-1) ?? null;
}

/** The decision a form makes: approve, restrict (approve with a restriction), request
 * information, or reject (the contract's VerificationDecision). */
export type Decision = "approve" | "restrict" | "request_information" | "reject";

/** What a decision form holds, as the operator filled it in. */
export interface Draft {
  readonly decision: Decision;
  readonly activities: readonly Activity[];
  readonly items: readonly VerificationItem[];
  /** The reason as typed. */
  readonly reason: string;
}

/** A field a decision still needs: an activity to approve (or, to restrict, one left out), an
 * item to ask for, or the reason. */
export type Missing = "activities" | "items" | "reason";

export type DecisionBody =
  | { decision: "approve"; permitted_activities: Activity[]; reason?: string }
  | { decision: "restrict"; permitted_activities: Activity[]; reason: string }
  | { decision: "request_information"; requested_items: VerificationItem[]; reason: string }
  | { decision: "reject"; reason: string };

/** A form as it opens: nothing chosen, nothing typed. */
export const blankDraft = (decision: Decision): Draft => ({ decision, activities: [], items: [], reason: "" });

/** The decisions a dossier takes, in the order Studio offers them (studio §7.2). */
export const DECISIONS: readonly Decision[] = ["request_information", "approve", "restrict", "reject"];

/** The activities chosen, each once, in the contract's order. */
const chosenActivities = (draft: Draft) => ACTIVITIES.filter((activity) => draft.activities.includes(activity));
const chosenItems = (draft: Draft) => ITEMS.filter((item) => draft.items.includes(item));

/**
 * The body the contract takes for a draft, or what it still lacks (docs/plans/stage-1-web.md, slice
 * 2): approving names at least one activity, with a note for the dossier, which the contract makes
 * optional but Studio asks for every change ("The consequential-action panel": ux §19's review
 * lists the reason), kept in the audit trail and never shown to the shop; asking for information
 * names at least one item and says what's needed, as the shop will read it; restricting names the
 * activities still permitted, possibly none but never all three (that's an approval, and the API
 * refuses it as a restriction: 422 INVALID_REQUEST naming `permitted_activities`), and says why;
 * rejecting says why. A reason is trimmed, and one over 500 characters is lacking, as the
 * contract's.
 */
export function decisionBody(draft: Draft): { readonly body: DecisionBody } | { readonly missing: readonly Missing[] } {
  const reason = cleanReason(draft.reason);
  const missing: Missing[] = [];
  const activities = chosenActivities(draft);
  const items = chosenItems(draft);
  if (draft.decision === "approve" && activities.length === 0) missing.push("activities");
  if (draft.decision === "restrict" && activities.length === ACTIVITIES.length) missing.push("activities");
  if (draft.decision === "request_information" && items.length === 0) missing.push("items");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || reason === null) return { missing };
  switch (draft.decision) {
    case "approve":
      return { body: { decision: "approve", permitted_activities: activities, reason } };
    case "restrict":
      return { body: { decision: "restrict", permitted_activities: activities, reason } };
    case "request_information":
      return { body: { decision: "request_information", requested_items: items, reason } };
    case "reject":
      return { body: { decision: "reject", reason } };
  }
}

/** The business phone as Studio shows it: Burkina Faso's prefix, then only the last two digits the
 * contract gives (T13): "+226 •• •• •• 07". Anything but two digits shows as dots, so a field that
 * ever carried more never reaches the page. No-break spaces keep it on one line. */
export function maskedPhone(suffix: string): string {
  return `+226\u00A0••\u00A0••\u00A0••\u00A0${/^\d{2}$/u.test(suffix) ? suffix : "••"}`;
}

/** True for an https URL: the only kind of link from the API Studio opens (a document's short-lived
 * link, a branch's public photo). */
export function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/** An opening time as the brand writes it: a whole hour "8 h" or "18 h", any other "07:30". */
export function hourWords(time: string): string {
  const match = /^(\d{2}):(\d{2})$/u.exec(time);
  if (match === null) return time;
  const hour = Number(match[1]);
  return match[2] === "00" ? `${String(hour)}\u00A0h` : time;
}

export const DAYS: readonly OpeningHours["day"][] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

/** Days in a row that open and close at the same times. */
export interface SameDays {
  readonly days: readonly [OpeningHours["day"], ...OpeningHours["day"][]];
  /** Its opening times in order ("8 h", "12 h"), none when the branch is closed. */
  readonly periods: readonly (readonly [string, string])[];
}

/** A branch's week, Monday first, the days in a row with the same times said once. */
export function week(hours: readonly OpeningHours[]): readonly SameDays[] {
  const spans: SameDays[] = [];
  for (const day of DAYS) {
    const periods = hours
      .filter((period) => period.day === day)
      .sort((a, b) => a.opens.localeCompare(b.opens))
      .map((period): [string, string] => [hourWords(period.opens), hourWords(period.closes)]);
    const last = spans.at(-1);
    if (last !== undefined && JSON.stringify(last.periods) === JSON.stringify(periods)) {
      spans[spans.length - 1] = { ...last, days: [...last.days, day] };
    } else {
      spans.push({ days: [day], periods });
    }
  }
  return spans;
}

/** A document's size in French units, a no-break space before the unit: "482 ko", "1,5 Mo". Uploads
 * are at most 10 MB (the contract's UploadCreate), so no digit groups are needed. */
export function sizeWords(bytes: number): string {
  const kilobytes = Math.max(1, Math.round(bytes / 1000));
  if (kilobytes < 1000) return `${String(kilobytes)}\u00A0ko`;
  const megabytes = Math.round(bytes / 100_000) / 10;
  return `${String(megabytes).replace(".", ",")}\u00A0Mo`;
}
