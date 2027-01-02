// Studio's Plans d'achat (S05; spec §19; T7, T9, T12, T13, T54; FQ186). Declared in Stage 7's contract
// (`docs/plans/stage-7-api.md` sections 4 and 5). Support and administration read them; administration alone decides, and
// only about a plan somebody reported.
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as b from "../schemas/studio-buying-plans.ts";
import { StudioReportState } from "../schemas/support.ts";

export const STUDIO_BUYING_PLAN_OPERATIONS: readonly Operation[] = [
  {
    id: "listStudioBuyingPlans",
    method: "get",
    path: "/v1/studio/buying-plans",
    summary: "List the Plans d'achat",
    description: "S05: those that are open, or those that ended, removed ones included.",
    studioRoles: ["support", "admin"],
    query: Type.Object({
      view: opt(
        Type.Enum(["open", "ended"], { description: "open, « En cours »; ended, « Terminés ». Without, open." }),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: b.StudioBuyingPlanPage },
  },
  {
    id: "listStudioBuyingPlanReports",
    method: "get",
    path: "/v1/studio/buying-plan-reports",
    summary: "Review reported Plans d'achat",
    description:
      "S05 (spec §19): the plans somebody reported, one line each, to decide or decided. Without `state`, all.",
    studioRoles: ["support", "admin"],
    query: Type.Object({ state: opt(StudioReportState), ...pageQuery }),
    ok: { status: 200, json: b.StudioBuyingPlanReportPage },
  },
  {
    id: "getStudioBuyingPlan",
    method: "get",
    path: "/v1/studio/buying-plans/{buying_plan_id}",
    summary: "Read a Plan d'achat",
    description:
      "S05: what anyone reads of it, its creator by a masked reference, the offers that answer it, its reports and the decisions. Reported or not, open, ended or removed.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: b.StudioBuyingPlan },
  },
  {
    id: "decideStudioBuyingPlan",
    method: "post",
    path: "/v1/studio/buying-plans/{buying_plan_id}/decisions",
    summary: "Keep or remove a reported Plan d'achat",
    description:
      "S05 (spec §19; FQ186; T54): keep the plan, or remove it for good, with the reason, audited. Removed, nobody finds it any more, its link included; those who are in it read that it was removed, and the offers the shops made go on, for whoever paid and for everyone else. A plan with no report that waits, one already removed, and a report named that isn't waiting or isn't this plan's, STATE_CONFLICT: a plan nobody reported is reported from the app first. `If-Match` is the page's `version`, which a report that came since has moved: VERSION_CONFLICT, and read it again. A retry with the same key answers the decision it made.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: b.StudioBuyingPlanDecisionCreate,
    ok: { status: 201, json: b.StudioBuyingPlan },
    errors: ["STATE_CONFLICT"],
  },
];
