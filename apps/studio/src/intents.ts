// S05's reported requests on Studio's server and in its pages (spec §19; ux §19; T8, T9, T13, T14):
// the fields the queue (S05 / Demandes), a request (S05 / Demande), a removal's preview and a decision
// (S05 / Décision enregistrée) show, picked from the contract's answers (listStudioIntentReports,
// getStudioIntent, previewStudioIntentRemoval, dismissStudioIntentReports, removeStudioIntent), each
// checked, so a field the contract adds later never reaches a page unread (T9); the filters an
// address carries; the words; and the dismissal's body.
// - A request carries no phone, and Studio never reads its budget (T8): no type here has a field for
//   one, and nothing is copied whole from an answer, so a budget the API sent by mistake would stop
//   on Studio's server (src/intents.test.ts plants one). The buyer is named only by the account's
//   reference, which the API masks (T13).
// - The buyer's reference photos are links signed for this operator (T14), kept as the API gave
//   them, https only, opened apart and never loaded into a page.
// src/intents.test.ts tests it.
import { packText } from "./catalog.ts";
import { cleanReason, REASON_MAX } from "./command.ts";
import { REPORT_REASONS, REPORT_STATES, type ReportReason, type ReportState } from "./review-reports.ts";
import { t } from "./strings.ts";

/** A request's state (the contract's IntentState). */
export type IntentState = "active" | "reserved" | "closed" | "expired" | "fulfilled" | "removed";
/** The condition the buyer accepts (IntentCondition). */
export type Condition = "new" | "used" | "either";
/** Whether the buyer needs a warranty (IntentWarranty). */
export type Warranty = "required" | "preferred" | "not_needed";
/** A decision on a reported request (StudioIntentDecisionOutcome). */
export type Outcome = "dismissed" | "removed";
/** An offer's state for its branch (BranchOfferState). */
export type OfferState = "sent" | "to_reconfirm" | "reserved" | "withdrawn" | "expired" | "declined" | "ended";

export const INTENT_STATES: readonly IntentState[] = [
  "active",
  "reserved",
  "closed",
  "expired",
  "fulfilled",
  "removed",
];
export const CONDITIONS: readonly Condition[] = ["new", "used", "either"];
export const WARRANTIES: readonly Warranty[] = ["required", "preferred", "not_needed"];
export const OUTCOMES: readonly Outcome[] = ["dismissed", "removed"];
export const OFFER_STATES: readonly OfferState[] = [
  "sent",
  "to_reconfirm",
  "reserved",
  "withdrawn",
  "expired",
  "declined",
  "ended",
];
/** The states a removal can't come from: the API answers STATE_CONFLICT to its preview. */
const FINAL: readonly IntentState[] = ["removed", "closed", "fulfilled"];

/** The most reports a dismissal names: past 50 open, the 50 oldest (the contract's StudioIntentDismissal). */
export const DISMISS_MAX = 50;

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const REFERENCE = /^[A-Za-z0-9-]{1,32}$/u;
/** The contract's instant: whole seconds, or milliseconds at most, as `formatDateTime` reads them. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;
const NAME_SHOWN = 100;
const LIST_MAX = 500;
const LETTERS = new Intl.Segmenter("fr", { granularity: "grapheme" });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isText = (value: unknown, max = LONG_TEXT): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isAmount = isCount;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}
/** Every item of a list through `pick`, or null when one fails or it's longer than Studio reads. */
function listOf<T>(value: unknown, pick: (value: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > LIST_MAX) return null;
  const items = value.map(pick);
  return items.every((item) => item !== null) ? items : null;
}

/** A name as the pages show it: whole up to 100 characters, then cut with "…". */
function shortened(name: string): string {
  const letters = Array.from(LETTERS.segment(name.trim()), (part) => part.segment);
  return letters.length <= NAME_SHOWN ? name.trim() : `${letters.slice(0, NAME_SHOWN - 1).join("")}…`;
}

/** The buyer's account reference ("A8HV-2NZE"), as the API masks it (T13), or null. */
const referenceOf = (value: unknown): string | null =>
  typeof value === "string" && REFERENCE.test(value) ? value : null;

/** A request's id as the contract writes them ("int_tv43_r"), or null. */
export function intentIdOf(value: unknown): string | null {
  return isId(value) ? value : null;
}

/** A report's id as the contract writes them ("rpt_int_tv43_r"), or null. */
export function reportIdOf(value: unknown): string | null {
  return isId(value) ? value : null;
}

/** A branch as the page names it, "Maison Awa · Gounghin": its id and its zone's stay on Studio's
 * server (T9), since nothing the page does needs them. */
function pickBranch(value: unknown): string | null {
  if (!isRecord(value) || !isId(value["id"]) || !isText(value["name"]) || !isRecord(value["zone"])) return null;
  const zone = value["zone"];
  if (!isId(zone["id"]) || !isText(zone["name"])) return null;
  return `${shortened(value["name"])} · ${shortened(zone["name"])}`;
}

// ---- The queue (S05 / Demandes) ----

/** A reported request in the queue (StudioIntentReportSummary). */
export interface QueueItem {
  readonly intentId: string;
  readonly title: string;
  readonly condition: Condition;
  readonly quantity: number;
  /** The buyer's account reference, masked by the API (T13). */
  readonly buyer: string;
  readonly reasons: readonly ReportReason[];
  readonly reports: number;
  readonly state: ReportState;
  /** The last decision's outcome, once decided. */
  readonly outcome: Outcome | null;
  readonly firstReportedAt: string;
}

export function pickQueueItem(value: unknown): QueueItem | null {
  if (!isRecord(value) || !isId(value["intent_id"]) || !isText(value["title"], 512)) return null;
  const condition = oneOf(CONDITIONS, value["condition"]);
  const buyer = referenceOf(value["buyer"]);
  const reasons = listOf(value["reasons"], (v) => oneOf(REPORT_REASONS, v));
  const state = oneOf(REPORT_STATES, value["state"]);
  const outcome = optional(value["outcome"], (v) => oneOf(OUTCOMES, v));
  const { quantity, reports } = value;
  if (
    condition === null ||
    buyer === null ||
    reasons === null ||
    reasons.length === 0 ||
    new Set(reasons).size !== reasons.length ||
    state === null ||
    outcome === undefined ||
    !isCount(quantity) ||
    quantity < 1 ||
    !isCount(reports) ||
    !isInstant(value["first_reported_at"])
  ) {
    return null;
  }
  return {
    intentId: value["intent_id"],
    title: shortened(value["title"]),
    condition,
    quantity,
    buyer,
    reasons,
    reports,
    state,
    outcome,
    firstReportedAt: value["first_reported_at"],
  };
}

export interface QueuePage {
  readonly items: readonly QueueItem[];
  readonly next: string | null;
  readonly serverTime: string;
}

/** The queue's page (StudioIntentReportPage), or null when an item in it isn't one Studio reads. */
export function pickQueuePage(value: unknown): QueuePage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > 100) return null;
  const items = value["items"].map(pickQueueItem);
  const next = optional(value["next_cursor"], (v) =>
    typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
  );
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || next === undefined || !isInstant(serverTime)) return null;
  return { items, next, serverTime };
}

/** The queue's filters (ux §19: preserve queue filters on Back): the state, "À examiner" unless the
 * address says otherwise (F09 opens on it), and one zone's requests. */
export interface QueueFilter {
  readonly state: ReportState | "all";
  readonly zone: string | null;
}

export const DEFAULT_FILTER: QueueFilter = { state: "open", zone: null };

/** The filters an address carries (`?etat=decided`, `?etat=tous`, `?zone=<id>`); anything else is
 * the default. */
export function filterOf(params: Readonly<Record<string, string | string[] | undefined>>): QueueFilter {
  const etat = params["etat"];
  const zone = params["zone"];
  return {
    state: etat === "decided" ? "decided" : etat === "tous" ? "all" : "open",
    zone: isId(zone) ? zone : null,
  };
}

/** Whether the queue shows something other than its default: an empty page then says "Aucun
 * résultat pour ces filtres" rather than "Aucun dossier à traiter" (ux §19). */
export const isFiltered = (filter: QueueFilter): boolean => filter.state !== "open" || filter.zone !== null;

/** The filters as an address's query. */
export function fileQuery(filter: QueueFilter): URLSearchParams {
  const query = new URLSearchParams();
  if (filter.state === "decided") query.set("etat", "decided");
  if (filter.state === "all") query.set("etat", "tous");
  if (filter.zone !== null) query.set("zone", filter.zone);
  return query;
}

/** The filters and the page as the contract's query (`state`, `zone_id`, `cursor`). */
export function apiQuery(filter: QueueFilter, cursor: string | null): URLSearchParams {
  const query = new URLSearchParams();
  if (filter.state !== "all") query.set("state", filter.state);
  if (filter.zone !== null) query.set("zone_id", filter.zone);
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}

/** The queue's address for its filter and a page. */
export function queueHref(filter: QueueFilter, cursor: string | null = null): string {
  const query = fileQuery(filter);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/assistance/signalements/demandes" : `/assistance/signalements/demandes?${text}`;
}

/** A request's address, carrying the queue's filter, which "Revenir à la file" keeps (ux §19). */
export function intentHref(id: string, filter: QueueFilter): string {
  const text = fileQuery(filter).toString();
  return `/assistance/signalements/demandes/${encodeURIComponent(id)}${text === "" ? "" : `?${text}`}`;
}

// ---- One request (S05 / Demande) ----

/** A requirement as the request card says it: what the buyer requires goes on one line ("43 pouces ·
 * Wi-Fi"), each preference on its own ("Couleur · préférence : Noir"). */
export interface Requirement {
  readonly label: string;
  /** As the line shows it: "43 pouces", "au moins 43 pouces", "Wi-Fi", "Wi-Fi : Non". */
  readonly words: string;
  readonly required: boolean;
}

function pickRequirement(value: unknown): Requirement | null {
  if (!isRecord(value) || !isText(value["label"], 200) || !isText(value["display"], 200)) return null;
  const importance = oneOf(["required", "preferred"] as const, value["importance"]);
  if (importance === null) return null;
  const label = shortened(value["label"]);
  const display = shortened(value["display"]);
  let words: string;
  switch (value["type"]) {
    case "choice":
      if (typeof value["value"] !== "string") return null;
      words = display;
      break;
    case "number": {
      const comparison = oneOf(["equal", "at_least", "at_most"] as const, value["comparison"]);
      if (comparison === null || typeof value["value"] !== "number") return null;
      words =
        comparison === "equal"
          ? display
          : t(comparison === "at_least" ? "moderation.request.atLeast" : "moderation.request.atMost", {
              value: display,
            });
      break;
    }
    case "boolean":
      if (typeof value["value"] !== "boolean") return null;
      words = value["value"] ? label : t("moderation.request.attribute", { label, value: display });
      break;
    default:
      return null;
  }
  return { label, words, required: importance === "required" };
}

/** A link signed for this operator to one of the buyer's reference photos (T14); the upload's id
 * stays on Studio's server. */
export interface Photo {
  readonly url: string;
  readonly expiresAt: string;
}

function pickPhoto(value: unknown): Photo | null {
  if (!isRecord(value) || !isId(value["id"]) || !isInstant(value["url_expires_at"])) return null;
  const url = value["url"];
  if (typeof url !== "string" || url.length > 4096) return null;
  try {
    if (new URL(url).protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { url, expiresAt: value["url_expires_at"] };
}

/** One report on the request (StudioIntentReport): the branch that sent it, why, and when. */
export interface Report {
  readonly id: string;
  readonly state: ReportState;
  readonly branch: string;
  readonly reason: ReportReason;
  readonly note: string | null;
  readonly receivedAt: string;
}

function pickReport(value: unknown): Report | null {
  if (!isRecord(value) || !isId(value["id"]) || !isInstant(value["received_at"])) return null;
  const state = oneOf(REPORT_STATES, value["state"]);
  const branch = pickBranch(value["branch"]);
  const reason = oneOf(REPORT_REASONS, value["reason"]);
  const note = optional(value["note"], (v) => (isText(v) ? v : null));
  if (state === null || branch === null || reason === null || note === undefined) return null;
  return { id: value["id"], state, branch, reason, note, receivedAt: value["received_at"] };
}

/** An offer on the request (StudioIntentOffer): its branch, its state for that branch and its total;
 * its id stays on Studio's server. */
export interface Offer {
  readonly branch: string;
  readonly state: OfferState;
  readonly totalXof: number;
}

function pickOffer(value: unknown): Offer | null {
  if (!isRecord(value) || !isId(value["id"]) || !isAmount(value["total_xof"])) return null;
  const branch = pickBranch(value["branch"]);
  const state = oneOf(OFFER_STATES, value["state"]);
  if (branch === null || state === null) return null;
  return { branch, state, totalXof: value["total_xof"] };
}

/** What a removal touches, counted (StudioIntentEffect): counts only (T8). */
export interface Effect {
  readonly offersSuspended: number;
  readonly threadsReadOnly: number;
  readonly reservationsKept: number;
}

function pickEffect(value: unknown): Effect | null {
  if (!isRecord(value)) return null;
  const { offers_suspended: offers, threads_read_only: threads, reservations_kept: reservations } = value;
  if (!isCount(offers) || !isCount(threads) || !isCount(reservations)) return null;
  return { offersSuspended: offers, threadsReadOnly: threads, reservationsKept: reservations };
}

/** A decision recorded (StudioIntentDecision): the outcome, its reason, who and when, how many
 * reports it decided, and for a removal the effect applied and the offers it suspended. Its id stays
 * on Studio's server. */
export interface Decision {
  readonly intentId: string;
  readonly outcome: Outcome;
  readonly reason: string;
  /** The operator's name; null when the API names no one (src/operators.ts keeps the name alone). */
  readonly by: string | null;
  readonly decidedAt: string;
  readonly reportsDecided: number;
  readonly applied: Effect | null;
  readonly suspendedOffers: readonly Offer[];
}

export function pickDecision(value: unknown): Decision | null {
  if (!isRecord(value) || !isId(value["id"]) || !isId(value["intent_id"])) return null;
  const outcome = oneOf(OUTCOMES, value["outcome"]);
  const applied = optional(value["applied"], pickEffect);
  const suspended = optional(value["suspended_offers"], (v) => listOf(v, pickOffer));
  const by = value["by"];
  if (
    outcome === null ||
    applied === undefined ||
    suspended === undefined ||
    !isText(value["reason"]) ||
    !isInstant(value["decided_at"]) ||
    !isCount(value["reports_decided"]) ||
    !isRecord(by)
  ) {
    return null;
  }
  const name = by["display_name"];
  if (name !== undefined && typeof name !== "string") return null;
  return {
    intentId: value["intent_id"],
    outcome,
    reason: value["reason"],
    by: name === undefined || name.trim() === "" ? null : shortened(name),
    decidedAt: value["decided_at"],
    reportsDecided: value["reports_decided"],
    applied,
    suspendedOffers: suspended ?? [],
  };
}

/** The request's product as the card shows it: its title, its line ("Toutes marques" for a family
 * that names no brand), and its catalog photograph's label, never loaded (FQ56). */
export interface Product {
  readonly title: string;
  readonly line: string;
  readonly photo: "exact" | "representative" | null;
  /** The catalog entry was archived since: the request keeps its snapshot (T72). */
  readonly archived: boolean;
}

/** An exact variant's pack (the contract's Pack) as the catalog words it: "sac de 25 kg", "À l’unité"
 * (src/catalog.ts `packText`), or null when it isn't one. */
function pickPack(value: unknown): string | null {
  if (!isRecord(value) || !isCount(value["count"]) || value["count"] < 1) return null;
  const container = optional(value["container"], (v) => (isText(v, 40) ? v : null));
  const size = optional(value["size"], (v) => {
    if (!isRecord(v) || typeof v["value"] !== "number" || !Number.isFinite(v["value"]) || v["value"] <= 0) return null;
    const unit = oneOf(["g", "kg", "ml", "l"] as const, v["unit"]);
    return unit === null ? null : { value: v["value"], unit };
  });
  if (container === undefined || size === undefined) return null;
  return packText({
    count: value["count"],
    ...(container === null ? {} : { container }),
    ...(size === null ? {} : { size }),
  });
}

function pickProduct(value: unknown): Product | null {
  if (!isRecord(value) || !isText(value["title"], 512) || typeof value["archived"] !== "boolean") return null;
  const kind = oneOf(["family", "variant"] as const, value["kind"]);
  const names = ["brand", "model", "grade"].map((field) => optional(value[field], (v) => (isText(v, 200) ? v : null)));
  const pack = optional(value["pack"], pickPack);
  const image = optional(value["image"], (v) =>
    isRecord(v) ? oneOf(["exact", "representative"] as const, v["kind"]) : null,
  );
  if (kind === null || names.includes(undefined) || pack === undefined || image === undefined) return null;
  // An exact variant names its pack (T64); a family that names no brand takes any.
  const named = [...names.filter((name): name is string => typeof name === "string").map(shortened)];
  if (pack !== null) named.push(pack);
  return {
    title: shortened(value["title"]),
    line: named.length > 0 ? named.join(" · ") : kind === "family" ? t("moderation.request.allBrands") : "",
    photo: image,
    archived: value["archived"],
  };
}

/** A reported request as its page shows it (StudioIntent), with no budget and no phone (T8). */
export interface IntentRecord {
  readonly id: string;
  readonly state: IntentState;
  /** The buyer's account reference, masked by the API (T13). */
  readonly buyer: string;
  readonly product: Product;
  readonly requirements: readonly Requirement[];
  readonly condition: Condition;
  readonly quantity: number;
  readonly zones: readonly string[];
  readonly description: string | null;
  readonly acceptsAlternatives: boolean;
  readonly warranty: Warranty;
  readonly photos: readonly Photo[];
  readonly reports: readonly Report[];
  readonly offers: readonly Offer[];
  readonly threads: number;
  readonly reservations: number;
  /** Newest first. */
  readonly decisions: readonly Decision[];
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly serverTime: string;
}

/** The request of the contract's answer, or null when a field isn't one Studio reads. */
export function pickIntent(value: unknown): IntentRecord | null {
  if (!isRecord(value) || !isId(value["id"])) return null;
  const state = oneOf(INTENT_STATES, value["state"]);
  const buyer = referenceOf(value["buyer"]);
  const product = pickProduct(value["product"]);
  const requirements = listOf(value["requirements"], pickRequirement);
  const condition = oneOf(CONDITIONS, value["condition"]);
  const warranty = oneOf(WARRANTIES, value["warranty"]);
  const zones = listOf(value["zones"], (v) =>
    isRecord(v) && isId(v["id"]) && isText(v["name"]) ? shortened(v["name"]) : null,
  );
  const photos = listOf(value["photos"], pickPhoto);
  const reports = listOf(value["reports"], pickReport);
  const offers = listOf(value["offers"], pickOffer);
  const decisions = listOf(value["decisions"], pickDecision);
  const description = value["description"];
  const { quantity, threads, reservations } = value;
  if (
    state === null ||
    buyer === null ||
    product === null ||
    requirements === null ||
    condition === null ||
    warranty === null ||
    zones === null ||
    photos === null ||
    reports === null ||
    offers === null ||
    decisions === null ||
    typeof description !== "string" ||
    description.length > LONG_TEXT ||
    typeof value["accepts_alternatives"] !== "boolean" ||
    !isCount(quantity) ||
    quantity < 1 ||
    !isCount(threads) ||
    !isCount(reservations) ||
    !isInstant(value["expires_at"]) ||
    !isInstant(value["created_at"]) ||
    !isInstant(value["server_time"])
  ) {
    return null;
  }
  // A decision on another request isn't this one's.
  if (decisions.some((decision) => decision.intentId !== value["id"])) return null;
  return {
    id: value["id"],
    state,
    buyer,
    product,
    requirements,
    condition,
    quantity,
    zones,
    description: description.trim() === "" ? null : description,
    acceptsAlternatives: value["accepts_alternatives"],
    warranty,
    photos,
    reports,
    offers,
    threads,
    reservations,
    decisions,
    expiresAt: value["expires_at"],
    createdAt: value["created_at"],
    serverTime: value["server_time"],
  };
}

/** What the buyer requires, on one line ("43 pouces · Wi-Fi"); null when nothing is. */
export function requiredLine(requirements: readonly Requirement[]): string | null {
  const required = requirements.filter((one) => one.required).map((one) => one.words);
  return required.length > 0 ? required.join(" · ") : null;
}

/** The open reports a dismissal names, as the operator read them: every one, or past 50 the 50
 * oldest, by when they came, then id (the contract's StudioIntentDismissal). */
export function openReportIds(reports: readonly Report[]): string[] {
  return reports
    .filter((report) => report.state === "open")
    .toSorted((a, b) =>
      a.receivedAt === b.receivedAt ? (a.id < b.id ? -1 : 1) : Date.parse(a.receivedAt) - Date.parse(b.receivedAt),
    )
    .slice(0, DISMISS_MAX)
    .map((report) => report.id);
}

/** Whether an admin may decide here: dismiss the open reports, or remove the request. */
export interface Decidable {
  readonly dismiss: boolean;
  readonly remove: boolean;
}

/** What the request allows: dismissing while a report is open on a request not removed; removing
 * while the request is neither removed, closed by its buyer nor fulfilled (the contract's
 * previewStudioIntentRemoval). The API still decides (T6). */
export function decidable(intent: IntentRecord): Decidable {
  return {
    dismiss: intent.state !== "removed" && intent.reports.some((report) => report.state === "open"),
    remove: !FINAL.includes(intent.state),
  };
}

// ---- A removal's preview ----

/** An offer as a preview keeps it: StudioIntentOffer's state and total, its branch as Studio names it
 * (its id and the branch's stay on Studio's server, T9). */
export interface PreviewOffer {
  readonly branch: string;
  readonly state: OfferState;
  readonly total_xof: number;
}

/** A removal's preview (StudioIntentRemovalPreview), kept in the contract's own shape, its branches
 * named as Studio names them, so the page can send it back to Studio's server, which checks it again
 * (`pickPreview`) before using it. */
export interface PreviewBody {
  readonly preview_id: string;
  readonly intent_id: string;
  readonly buyer: string;
  readonly offers: readonly PreviewOffer[];
  readonly effect: {
    readonly offers_suspended: number;
    readonly threads_read_only: number;
    readonly reservations_kept: number;
  };
  readonly expires_at: string;
  readonly server_time: string;
}

/** A branch from the API, with its zone ("Maison Awa · Gounghin"); or sent back by the browser, as
 * Studio named it. */
function branchOf(value: unknown): string | null {
  if (typeof value === "string") return isText(value, 2 * NAME_SHOWN + 3) ? value : null;
  return pickBranch(value);
}

/** An offer of the API's preview (its id checked, then left), or one the browser sent back. */
function pickPreviewOffer(value: unknown): PreviewOffer | null {
  if (!isRecord(value) || !isAmount(value["total_xof"])) return null;
  if ("id" in value && !isId(value["id"])) return null;
  const branch = branchOf(value["branch"]);
  const state = oneOf(OFFER_STATES, value["state"]);
  if (branch === null || state === null) return null;
  return { branch, state, total_xof: value["total_xof"] };
}

/** The preview of the API's answer, or of what the browser sent back: rebuilt from its checked fields
 * alone (T9), or null. */
export function pickPreview(value: unknown): PreviewBody | null {
  if (!isRecord(value) || !isId(value["preview_id"]) || !isId(value["intent_id"])) return null;
  const buyer = referenceOf(value["buyer"]);
  const offers = listOf(value["offers"], pickPreviewOffer);
  const effect = pickEffect(value["effect"]);
  if (buyer === null || offers === null || effect === null) return null;
  if (!isInstant(value["expires_at"]) || !isInstant(value["server_time"])) return null;
  return {
    preview_id: value["preview_id"],
    intent_id: value["intent_id"],
    buyer,
    offers,
    effect: {
      offers_suspended: effect.offersSuspended,
      threads_read_only: effect.threadsReadOnly,
      reservations_kept: effect.reservationsKept,
    },
    expires_at: value["expires_at"],
    server_time: value["server_time"],
  };
}

/** A preview's offers as the page shows them, each by its branch's name ("Maison Awa · Gounghin"). */
export function previewOffers(preview: PreviewBody): Offer[] {
  return preview.offers.map(({ branch, state, total_xof: totalXof }) => ({ branch, state, totalXof }));
}

// ---- The dismissal ----

/** The dismissal's body (StudioIntentDismissal), or the reason missing: refused before anything is
 * sent. A reason longer than the contract takes is refused as such, never cut. */
export function dismissalBody(
  reports: readonly string[],
  typed: string,
): { readonly body: { readonly report_ids: readonly string[]; readonly reason: string } } | { readonly missing: true } {
  const reason = cleanReason(typed);
  if (reason === null || reports.length === 0 || reports.length > DISMISS_MAX) return { missing: true };
  return { body: { report_ids: reports, reason } };
}

/** The reason as kept between steps: what was typed, up to a little more than the contract takes,
 * so a reason too long is refused as such rather than cut. */
export const KEPT_REASON = REASON_MAX + 100;

// ---- Words ----

export const conditionWords = (condition: Condition): string => t(`moderation.conditions.${condition}`);
export const intentStateWords = (state: IntentState): string => t(`moderation.states.${state}`);
export const offerStateWords = (state: OfferState): string => t(`moderation.offerStates.${state}`);
export const outcomeWords = (outcome: Outcome): string => t(`moderation.outcomes.${outcome}`);
export const warrantyWords = (warranty: Warranty): string => t(`moderation.warranties.${warranty}`);

// ---- The zone filter ----

/** A locality's zones as the queue's zone filter lists them (StudioLocalityList): every zone, open
 * or closed, since a request keeps the zones it reached. */
export interface ZoneGroup {
  readonly locality: string;
  readonly zones: readonly { readonly id: string; readonly name: string }[];
}

/** The zone filter's choices from the geography (listStudioLocalities), by locality, or null when it
 * isn't one Studio reads: the queue then offers no zone filter, and keeps one its address carries. */
export function zoneGroupsOf(value: unknown): ZoneGroup[] | null {
  if (!isRecord(value)) return null;
  const groups = listOf(value["items"], (locality) => {
    if (!isRecord(locality) || !isText(locality["name"])) return null;
    const zones = listOf(locality["zones"], (zone) =>
      isRecord(zone) && isId(zone["id"]) && isText(zone["name"])
        ? { id: zone["id"], name: shortened(zone["name"]) }
        : null,
    );
    return zones === null ? null : { locality: shortened(locality["name"]), zones };
  });
  // A locality without zones (closed before it had any) offers nothing to choose.
  return groups === null ? null : groups.filter((group) => group.zones.length > 0);
}
