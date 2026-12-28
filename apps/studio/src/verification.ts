// S03's verification (spec §18, §19; studio §7; T13, T54), the parts that are rules rather than
// layout: a dossier's states, whether it waits for Studio's decision, the decision bodies the contract
// takes and what a form still lacks, when a dossier was received, the masked business phone, and how a
// branch's opening hours and a document's size read. The list of shops is src/shops.ts's. The pages
// and the server steps use these; src/verification.test.ts tests them.
import type { VerificationBody } from "./api.ts";
import { cleanReason } from "./command.ts";

export type VerificationStatus = VerificationBody["status"];
export type Activity = VerificationBody["permitted_activities"][number];
export type VerificationItem = VerificationBody["requested_items"][number];
export type OpeningHours = VerificationBody["branches"][number]["hours"][number];
export type HistoryEvent = VerificationBody["history"][number];

/** A dossier's states, in the order a reviewer works: waiting for Studio first, then waiting for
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

/** What Studio judges: a shop, with the addresses it had when it first sent its file; or an address added
 * since, by its own check (FQ146). */
export type Judged = "shop" | "branch";

/** What Studio asks for, of each: of the contract's VerificationItem, what Espace Pro has a field to send
 * again (docs/plans/app-send-again.md), so that Studio asks for nothing the shop can't answer (T53): all of
 * it for a shop; for an address, nothing of the shop itself a second time (FQ146). */
export const ITEMS_OF: Readonly<Record<Judged, readonly VerificationItem[]>> = {
  shop: [
    "business_name",
    "business_phone",
    "categories",
    "branch_address",
    "branch_zone",
    "branch_hours",
    "branch_photo",
    "identity_document",
    "branch_document",
  ],
  branch: ["branch_address", "branch_zone", "branch_hours", "branch_photo", "branch_document"],
};

/** The status a link names (`?statut=submitted`), or null for none or anything else. */
export function statusOf(value: unknown): VerificationStatus | null {
  return STATUSES.find((status) => status === value) ?? null;
}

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

/** True when a shop's online sales are never paid out while it stands so (T42): it's restricted, and keeps Plans d'offre,
 * the one activity paid online. */
export const holdsMoney = (restricted: boolean, activities: readonly Activity[]): boolean =>
  restricted && activities.includes("offer_plans");

/** What a shop lacks before it can publish a Plan d'offre: Mon Bro's permission is its approval, then an address approved. */
export type PlansLack = "account" | "approval" | "address" | "opening";

export type PlansFacts = Pick<VerificationBody, "campaign_eligibility" | "status" | "permitted_activities">;

/** What's missing, as the API names it, for the shop as it stands. */
export function plansLack(shop: PlansFacts): readonly PlansLack[] {
  return shop.campaign_eligibility.missing.map((one) =>
    one === "settlement_identity"
      ? "account"
      : one === "paid_feature"
        ? "opening"
        : shop.status === "approved"
          ? "address"
          : "approval",
  );
}

/** What an approval that permits Plans d'offre leaves missing: it gives the permission itself. */
export const plansLackAfter = (shop: PlansFacts): readonly PlansLack[] =>
  plansLack(shop).filter((one) => one === "account" || one === "opening");

/** Whether a shop may publish one, or why not. Closed to it, it reads what closes them, not what it lacks: a restriction,
 * a suspension, or an approval without that activity, which nothing adds to it afterwards (decideVerification takes a
 * submitted file alone). */
export function plansStanding(shop: PlansFacts): "eligible" | "pending" | "restricted" | "suspended" | "not_permitted" {
  const { status } = shop.campaign_eligibility;
  if (status === "eligible") return "eligible";
  if (shop.status === "restricted") return "restricted";
  if (shop.status === "approved" && !shop.permitted_activities.includes("offer_plans")) return "not_permitted";
  return status === "suspended" ? "suspended" : "pending";
}

/** The history's last step that moved the dossier, which carries Studio's last reason when Studio
 * decided. The owner's name written down since decided nothing. */
export function lastEvent(history: readonly HistoryEvent[]): HistoryEvent | null {
  return history.findLast((event) => event.recorded === undefined) ?? null;
}

/** The decision a form makes: approve, restrict (approve with a restriction), request
 * information, or reject (the contract's VerificationDecision). */
export type Decision = "approve" | "restrict" | "request_information" | "reject";

/** What the page's forms send: a decision, or the owner's verified name, written down once Studio has
 * let the shop in (recordVerifiedOwnerName), which decides nothing. */
export type Step = Decision | "owner_name";

/** What a form holds, as the operator filled it in. */
export interface Draft {
  /** The form's own: a decision, or the owner's name. */
  readonly decision: Step;
  readonly activities: readonly Activity[];
  readonly items: readonly VerificationItem[];
  /** The owner's name as typed. */
  readonly owner: string;
  /** The reason as typed. */
  readonly reason: string;
}

/** A field a form still needs: an activity to approve (or, to restrict, one left out), an item to
 * ask for, the owner's name (or one the contract takes), or the reason. */
export type Missing = "activities" | "items" | "owner" | "reason";

export type DecisionBody =
  | { decision: "approve"; reason: string }
  | { decision: "approve"; permitted_activities: Activity[]; owner_name?: string; reason?: string }
  | { decision: "restrict"; permitted_activities: Activity[]; reason: string }
  | { decision: "request_information"; requested_items: VerificationItem[]; reason: string }
  | { decision: "reject"; reason: string };

/** The owner's name with why it's written down (the contract's VerifiedOwnerName). */
export interface OwnerNameBody {
  owner_name: string;
  reason: string;
}

/** A form as it opens: nothing chosen, nothing typed. */
export const blankDraft = (decision: Step): Draft => ({
  decision,
  activities: [],
  items: [],
  owner: "",
  reason: "",
});

/** The decisions a dossier takes, in the order Studio offers them (studio §7.2). */
export const DECISIONS: readonly Decision[] = ["request_information", "approve", "restrict", "reject"];

/** The decisions each takes: an address keeps no restriction of its own, the shop's stands there too. */
export const DECISIONS_OF: Readonly<Record<Judged, readonly Decision[]>> = {
  shop: DECISIONS,
  branch: DECISIONS.filter((decision) => decision !== "restrict"),
};

/** The decisions to offer now: nothing is asked of a refused shop's address, since the shop can send nothing more. */
export const decisionsOn = (of: Judged, shop?: VerificationStatus): readonly Decision[] =>
  DECISIONS_OF[of].filter((decision) => decision !== "request_information" || shop !== "rejected");

/** Every form of the page. */
export const STEPS: readonly Step[] = [...DECISIONS, "owner_name"];

/** The owner's name is one line of 120 characters at most (the contract's VerificationApprove). */
export const OWNER_MAX = 120;

/** A name as the contract takes it, its spaces tidied; "" for none, null for one too long. */
export function cleanOwner(typed: string): string | null {
  const name = typed.trim().replace(/\s+/gu, " ");
  return name.length <= OWNER_MAX ? name : null;
}

/** The activities chosen, each once, in the contract's order. */
const chosenActivities = (draft: Draft) => ACTIVITIES.filter((activity) => draft.activities.includes(activity));
const chosenItems = (draft: Draft, of: Judged) => ITEMS_OF[of].filter((item) => draft.items.includes(item));

/**
 * The body the contract takes for a draft, or what it still lacks (docs/plans/stage-1-web.md, slice
 * 2): approving names at least one activity, with a note for the dossier, which the contract makes
 * optional but Studio asks for every change ("The consequential-action panel": ux §19's review
 * lists the reason), kept in the audit trail and never shown to the shop; asking for information
 * names at least one item and says what's needed, as the shop will read it; restricting names the
 * activities still permitted, possibly none but never all three (that's an approval, and the API
 * refuses it as a restriction: 422 INVALID_REQUEST naming `permitted_activities`), and says why;
 * rejecting says why. An approval may carry the owner's name as on the identity document: with it the
 * shop can be paid on an account in that name too (FQ129). Written down later or corrected, the name is
 * a step of its own, with a note, which the contract asks only of a correction. A reason is trimmed, and
 * one over 500 characters is lacking, as the contract's. An address's approval permits nothing by itself:
 * the shop's activities are its file's.
 */
export function stepBody(
  draft: Draft,
  of: Judged = "shop",
): { readonly body: DecisionBody | OwnerNameBody } | { readonly missing: readonly Missing[] } {
  const reason = cleanReason(draft.reason);
  const owner = cleanOwner(draft.owner);
  const missing: Missing[] = [];
  const activities = chosenActivities(draft);
  const items = chosenItems(draft, of);
  if (draft.decision === "approve" && of === "shop" && activities.length === 0) missing.push("activities");
  if (draft.decision === "restrict" && activities.length === ACTIVITIES.length) missing.push("activities");
  if (draft.decision === "request_information" && items.length === 0) missing.push("items");
  if (owner === null || (draft.decision === "owner_name" && owner === "")) missing.push("owner");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || owner === null || reason === null) return { missing };
  switch (draft.decision) {
    case "approve":
      if (of === "branch") return { body: { decision: "approve", reason } };
      return {
        body: {
          decision: "approve",
          permitted_activities: activities,
          ...(owner === "" ? {} : { owner_name: owner }),
          reason,
        },
      };
    case "restrict":
      return { body: { decision: "restrict", permitted_activities: activities, reason } };
    case "request_information":
      return { body: { decision: "request_information", requested_items: items, reason } };
    case "reject":
      return { body: { decision: "reject", reason } };
    case "owner_name":
      return { body: { owner_name: owner, reason } };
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
