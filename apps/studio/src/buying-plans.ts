// S05's Plans d'achat on Studio's server and in its pages (spec §7, §19; ux §19; studio §8.4, §8.5; ADR-116, FQ186; T1,
// T7, T9, T12, T13, T54): what its two lists and one plan's page show, picked field by field from the contract's answers
// (listStudioBuyingPlans, listStudioBuyingPlanReports, getStudioBuyingPlan), and what a decision names
// (decideStudioBuyingPlan). Counts alone: nobody who joined is named, nor where anyone collects, nor who reported. Its
// creator is the first name they chose to show, and a masked reference. An answer that contradicts itself is refused
// whole, never shown in part. src/buying-plans.test.ts tests it.
import { brandBeside, packBeside } from "./catalog.ts";
import { CONDITIONS, conditionWords, pickPack, type Condition } from "./intents.ts";
import { pickLine, planListValue, type PlanLine, type PlanList } from "./plans.ts";
import {
  agree,
  count,
  each,
  flag,
  idOf,
  instant,
  LIST_MAX,
  may,
  mayText,
  must,
  oneOf,
  operatorOf,
  ours,
  pickPage,
  pieces,
  record,
  text,
  versionIn,
  whole,
} from "./reading.ts";
import { REPORT_REASONS, REPORT_STATES, type ReportReason, type ReportState } from "./review-reports.ts";
import { t } from "./page-strings.ts";

const STATES = ["open", "closed", "removed"] as const;
/** Where a plan stands: people may join; it ended; or Mon Bro removed it. */
export type State = (typeof STATES)[number];
/** What was decided about a reported plan (StudioBuyingPlanOutcome). */
const DECIDED = ["kept", "removed"] as const;
export type PlanOutcome = (typeof DECIDED)[number];

/** The most reports a decision names: past them, the oldest (the contract's StudioBuyingPlanDecisionCreate). */
export const DECIDE_MAX = 50;
/** The most zones a plan has (the contract's MOST_ZONES), and more attributes than a schema has. */
const MANY = 500;

/** A plan on its line in « Activité du marché » (StudioBuyingPlanSummary). */
export interface BuyingPlanLine {
  readonly id: string;
  readonly state: State;
  readonly title: string;
  /** Its brand and its pack, unless the title says them. */
  readonly brand: string | null;
  readonly pack: string | null;
  readonly condition: Condition;
  readonly desiredXof: number;
  /** The first name its creator chose to show; null once it isn't shown any more. */
  readonly creator: string | null;
  readonly interested: number;
  readonly proposals: number;
  readonly takesMembers: boolean;
  readonly startedAt: string;
  readonly endsAt: string;
  readonly endedAt: string | null;
  /** The reports that wait for a decision. */
  readonly openReports: number;
}

function pickSummary(value: unknown): BuyingPlanLine {
  const plan = record(value);
  const product = record(plan["product"]);
  const title = must(product["title"], text);
  const brand = mayText(product["brand"]);
  const pack = may(product["pack"], pickPack);
  const line = {
    id: must(plan["id"], idOf),
    state: must(plan["state"], oneOf(STATES)),
    title,
    brand: brand === null ? null : brandBeside(title, brand),
    pack: pack === null || pack === t("catalog.pack.single") ? null : packBeside(title, pack),
    condition: must(plan["condition"], oneOf(CONDITIONS)),
    desiredXof: must(plan["desired_xof"], pieces),
    creator: mayText(plan["creator_name"]),
    interested: must(plan["interested"], count),
    proposals: must(plan["proposals"], count),
    takesMembers: must(plan["takes_members"], flag),
    startedAt: must(plan["started_at"], instant),
    endsAt: must(plan["ends_at"], instant),
    endedAt: may(plan["ended_at"], instant),
    openReports: must(plan["open_reports"], count),
  };
  const { state } = line;
  agree((line.endedAt === null) === (state === "open"));
  agree(state === "open" || !line.takesMembers);
  // Once removed, its creator's name isn't shown, and no report waits (the contract's words for a removal).
  agree(state !== "removed" || (line.creator === null && line.openReports === 0));
  return line;
}

/** The plans' page (StudioBuyingPlanPage), or null when something in it isn't what Studio reads. A plan of the other
 * list never stands in this one. */
export const pickBuyingPlanPage = (value: unknown, list: PlanList) => {
  const page = pickPage(value, pickSummary);
  return page?.items.every(({ state }) => (state === "open") === (list === "running")) === true ? page : null;
};

/** A reported plan on its line in « Signalements » (StudioBuyingPlanReportSummary). */
export interface ReportedPlan {
  readonly id: string;
  readonly title: string;
  readonly condition: Condition;
  readonly creator: string | null;
  readonly planState: State;
  readonly reasons: readonly ReportReason[];
  readonly reports: number;
  readonly state: ReportState;
  /** The last decision's, once none of its reports waits. */
  readonly outcome: PlanOutcome | null;
  /** When the first report came, of those that wait if one does. */
  readonly since: string;
}

function pickReported(value: unknown): ReportedPlan {
  const line = record(value);
  const read = {
    id: must(line["buying_plan_id"], idOf),
    title: must(line["title"], text),
    condition: must(line["condition"], oneOf(CONDITIONS)),
    creator: mayText(line["creator_name"]),
    planState: must(line["plan_state"], oneOf(STATES)),
    reasons: each(line["reasons"], (reason) => must(reason, oneOf(REPORT_REASONS)), REPORT_REASONS.length),
    reports: must(line["reports"], pieces),
    state: must(line["state"], oneOf(REPORT_STATES)),
    outcome: may(line["outcome"], oneOf(DECIDED)),
    since: must(line["first_reported_at"], instant),
  };
  agree(read.reasons.length > 0 && new Set(read.reasons).size === read.reasons.length);
  agree((read.state === "decided") === (read.outcome !== null));
  agree((read.planState === "removed") === (read.outcome === "removed"));
  return read;
}

/** The queue's page (StudioBuyingPlanReportPage), or null when something in it isn't what Studio reads. */
export const pickReportedPlanPage = (value: unknown) => pickPage(value, pickReported);

/** What the product must be, in words: "Écran", "au moins 43 pouces". */
export interface Detail {
  readonly label: string;
  readonly words: string;
}

function pickDetail(value: unknown): Detail {
  const detail = record(value);
  const label = must(detail["label"], text);
  const words = must(detail["display"], text);
  switch (must(detail["type"], oneOf(["choice", "number", "boolean"] as const))) {
    case "number": {
      const how = must(detail["comparison"], oneOf(["equal", "at_least", "at_most"] as const));
      return {
        label,
        words:
          how === "equal"
            ? words
            : t(how === "at_least" ? "moderation.request.atLeast" : "moderation.request.atMost", { value: words }),
      };
    }
    case "choice":
    case "boolean":
      return { label, words };
  }
}

/** One report (StudioBuyingPlanReport): never who sent it. */
export interface PlanReport {
  readonly id: string;
  readonly state: ReportState;
  readonly reason: ReportReason;
  readonly note: string | null;
  readonly receivedAt: string;
}

function pickReport(value: unknown): PlanReport {
  const report = record(value);
  return {
    id: must(report["id"], idOf),
    state: must(report["state"], oneOf(REPORT_STATES)),
    reason: must(report["reason"], oneOf(REPORT_REASONS)),
    note: mayText(report["note"]),
    receivedAt: must(report["received_at"], instant),
  };
}

export interface PlanDecision {
  readonly outcome: PlanOutcome;
  readonly reason: string;
  /** The operator's name; "" when their account has none (src/operators.ts). */
  readonly by: string;
  readonly decidedAt: string;
}

function pickDecision(value: unknown): PlanDecision {
  const decision = record(value);
  return {
    outcome: must(decision["outcome"], oneOf(DECIDED)),
    reason: must(decision["reason"], text),
    by: must(decision["by"], operatorOf),
    decidedAt: must(decision["decided_at"], instant),
  };
}

/** One plan, as its page shows it. */
export interface BuyingPlan extends BuyingPlanLine {
  readonly details: readonly Detail[];
  readonly zones: readonly string[];
  /** Its creator's account, by the reference the API masks it with (T13). */
  readonly account: string;
  /** The Plans d'offre that answer it, ended ones included, the last answered first. */
  readonly offers: readonly PlanLine[];
  /** Those that wait first, the oldest first; then those decided. */
  readonly reports: readonly PlanReport[];
  /** The last first. */
  readonly decisions: readonly PlanDecision[];
  /** What a decision is checked against (T54). */
  readonly version: number;
  readonly serverTime: string;
}

/** One plan (StudioBuyingPlan), or null when the answer isn't one Studio can read whole. */
export const pickBuyingPlan = (value: unknown): BuyingPlan | null =>
  whole(() => {
    const body = record(value);
    const plan = {
      ...pickSummary(value),
      details: each(body["details"], pickDetail, MANY),
      zones: each(body["zones"], (zone) => must(record(zone)["name"], text), MANY),
      account: must(body["creator"], ours),
      offers: each(body["offers"], pickLine, LIST_MAX),
      reports: each(body["reports"], pickReport),
      decisions: each(body["decisions"], pickDecision),
      version: must(body["version"], versionIn),
      serverTime: must(body["server_time"], instant),
    };
    agree(plan.zones.length > 0);
    agree(plan.reports.filter(({ state }) => state === "open").length === plan.openReports);
    agree((plan.state === "removed") === (plan.decisions[0]?.outcome === "removed"));
    // A decision alone settles a report.
    agree(plan.reports.length === plan.openReports || plan.decisions.length > 0);
    return plan;
  });

/** The reports a decision names (the contract's `report_ids`): every one that waits, or the fifty oldest. */
export const readReports = ({ reports }: Pick<BuyingPlan, "reports">): readonly string[] =>
  reports
    .filter(({ state }) => state === "open")
    .slice(0, DECIDE_MAX)
    .map(({ id }) => id);

// ---- Words ----

export const stateWords = (state: State): string => t(`buyingPlans.state.${state}`);
export const planOutcomeWords = (outcome: PlanOutcome): string => t(`buyingPlans.outcome.${outcome}`);
/** « Plan lancé par Ben », as everyone reads it. */
export const createdWords = ({ creator }: Pick<BuyingPlanLine, "creator">): string =>
  creator === null ? t("buyingPlans.byABuyer") : t("buyingPlans.by", { name: creator });
/** A plan's link, apart from the same product's others: « le plan Smart TV 43 pouces, lancé par Ben ». */
export const namedPlan = ({ title, creator }: Pick<BuyingPlanLine, "title" | "creator">): string =>
  creator === null
    ? t("buyingPlans.list.openFor", { product: title })
    : t("buyingPlans.list.openForBy", { product: title, name: creator });
/** Under the product, on a line: « Neuf · Plan lancé par Ben ». */
export const conditionLine = (plan: Pick<BuyingPlanLine, "condition" | "creator">): string =>
  `${conditionWords(plan.condition)} · ${createdWords(plan)}`;

// ---- Addresses ----

/** « Activité du marché », « Plans d'achat ». */
export const BUYING_PLANS = "/assistance/marche/plans-achat";
/** « Signalements », « Plans d'achat ». */
export const REPORTED_PLANS = "/assistance/signalements/plans-achat";

function withQuery(path: string, list: PlanList, cursor: string | null): string {
  const query = new URLSearchParams();
  if (list === "ended") query.set("etat", planListValue(list));
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}

/** The list's address (its choice is read as the Plans d'offre's is, src/plans.ts planListOf), and one of its pages. */
export const buyingPlansHref = (list: PlanList = "running", cursor: string | null = null): string =>
  withQuery(BUYING_PLANS, list, cursor);

/** A plan's address, carrying the list it was opened from, so its way back finds it as it was. */
export const buyingPlanHref = (id: string, list: PlanList = "running", cursor: string | null = null): string =>
  withQuery(`${BUYING_PLANS}/${encodeURIComponent(id)}`, list, cursor);

/** The contract's query for a list and a page. */
export function buyingPlansQuery(list: PlanList, cursor: string | null): string {
  const query = new URLSearchParams({ view: list === "running" ? "open" : "ended" });
  if (cursor !== null) query.set("cursor", cursor);
  return query.toString();
}

/** Its page for everyone, on the public site (W04); null once removed, or when Studio doesn't know the site. */
export const publicPlan = (site: string | null, { id, state }: Pick<BuyingPlanLine, "id" | "state">): string | null =>
  site === null || state === "removed" ? null : `${site}/plan-achat/${encodeURIComponent(id)}`;
