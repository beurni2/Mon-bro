// Plans d'achat as Mon Bro's operators read them, and what an administrator decides about one that was reported (S05; spec
// §19; T9, T12, T13; FQ186). Declared in Stage 7's contract (`docs/plans/stage-7-api.md` sections 3 to 5). No member is
// here, no zone of a member, and never who reported a plan.
import Type from "typebox";

import { count, id, input, instant, noteText, serverTime, timedPage, version, ZoneRef } from "../common.ts";
import { named, opt } from "../registry.ts";
import { BuyingPlanState, planTerms } from "./buying-plans.ts";
import { productImages } from "./catalog.ts";
import { ReportReason } from "./intents.ts";
import { StudioCampaignSummary } from "./studio-campaigns.ts";
import { Operator } from "./studio.ts";
import { StudioReportState } from "./support.ts";

const creator = () =>
  Type.String({
    pattern: "^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$",
    description: "Its creator's account reference, masked to this in every Studio list (T13).",
  });

const zones = Type.Array(ZoneRef, { description: "The plan's own, closed ones included, in its creator's order." });

const lineFields = {
  state: BuyingPlanState,
  ...planTerms,
  zones,
  interested: count("How many people are in it now, its creator among them."),
  proposals: count("The offers that answer it, open or about to open."),
  takes_members: Type.Boolean({ description: "Whether someone may join now, as anyone reads it." }),
  started_at: instant("When it was published."),
  ends_at: instant("Its last moment: thirty days later (FQ178)."),
  ended_at: opt(instant("Once it ended: when.")),
  open_reports: count("How many reports of it wait for a decision."),
};

export const StudioBuyingPlanSummary = named(
  "StudioBuyingPlanSummary",
  "One Plan d'achat, on its line in Studio.",
  Type.Object(lineFields),
);

export const StudioBuyingPlanPage = timedPage(
  "StudioBuyingPlanPage",
  "The plans asked for: open ones, the newest first; or those that ended, the last to end first; then id.",
  StudioBuyingPlanSummary,
);

export const StudioBuyingPlanOutcome = named(
  "StudioBuyingPlanOutcome",
  "kept: the plan stays as it is; removed: nobody finds it any more but those who are in it, who read that it was removed, for good, and the offers the shops made go on (FQ186).",
  Type.Enum(["kept", "removed"]),
);

export const StudioBuyingPlanReportSummary = named(
  "StudioBuyingPlanReportSummary",
  "A reported Plan d'achat in S05's queue, one line for each plan: why it's reported and since when, and the last decision's outcome once none of its reports waits.",
  Type.Object({
    buying_plan_id: id(),
    title: Type.String({ description: "The product's title." }),
    condition: planTerms.condition,
    creator_name: planTerms.creator_name,
    creator: creator(),
    plan_state: BuyingPlanState,
    reasons: Type.Array(ReportReason, { minItems: 1, uniqueItems: true, description: "The reports' reasons." }),
    reports: count("Reports received."),
    state: StudioReportState,
    outcome: opt(StudioBuyingPlanOutcome),
    first_reported_at: instant("When the first report came; with `open`, the first of those that wait."),
  }),
);

export const StudioBuyingPlanReportPage = timedPage(
  "StudioBuyingPlanReportPage",
  "S05's reported Plans d'achat: the oldest open first, then id.",
  StudioBuyingPlanReportSummary,
);

export const StudioBuyingPlanReport = named(
  "StudioBuyingPlanReport",
  "One report of a Plan d'achat. Never who sent it.",
  Type.Object({
    id: id(),
    state: StudioReportState,
    reason: ReportReason,
    note: opt(Type.String({ description: "What the reporter added." })),
    received_at: instant("When it came."),
  }),
);

export const StudioBuyingPlanDecision = named(
  "StudioBuyingPlanDecision",
  "A decision on a reported Plan d'achat: its outcome, its reason, who and when, and how many reports it settled.",
  Type.Object({
    id: id(),
    outcome: StudioBuyingPlanOutcome,
    reason: Type.String({ description: "As it was given." }),
    by: Operator,
    decided_at: instant("When it took effect."),
    reports_decided: count("The reports it settled."),
  }),
);

export const StudioBuyingPlan = named(
  "StudioBuyingPlan",
  "A Plan d'achat's page in Studio (S05): what anyone reads of it, its creator by a masked reference, the offers that answer it, its reports and what was decided. Nobody who joined it is named, nor where anyone can collect (T12, T13).",
  Type.Object({
    ...lineFields,
    images: productImages("Its product's:", "product.image"),
    creator: creator(),
    offers: Type.Array(StudioCampaignSummary, {
      maxItems: 100,
      description: "The Plans d'offre that answer it, ended ones included, the last answered first: the last hundred.",
    }),
    reports: Type.Array(StudioBuyingPlanReport, {
      description: "Those that wait first, the oldest first; then those decided, the newest first.",
    }),
    decisions: Type.Array(StudioBuyingPlanDecision, { description: "The last first." }),
    version: version(
      "Moves with a report, a decision or a removal, and with nothing else: a decision sends it back in `If-Match`.",
    ),
    server_time: serverTime(),
  }),
);

export const StudioBuyingPlanDecisionCreate = named(
  "StudioBuyingPlanDecisionCreate",
  "Keep a reported Plan d'achat, or remove it for good, with the reason (S05; FQ186).",
  input({
    outcome: StudioBuyingPlanOutcome,
    report_ids: Type.Array(id(), {
      minItems: 1,
      maxItems: 50,
      uniqueItems: true,
      description:
        "The reports the operator read, each one waiting; past 50, the 50 oldest. Keeping settles these; removing settles every one.",
    }),
    reason: noteText(500, "The operator's reason, kept in the audit trail (spec §19)."),
  }),
);
