// Plans d'achat for buyers, guests and shops (spec §7, §8, §29; ux §09, §10; B15, B32 to B34, M23, W04; T7, T9, T12, T16,
// T18, T19, T29, T54, T65, T66; ADR-110 to ADR-112). Declared in Stage 7's contract (`docs/plans/stage-7-api.md` sections 4
// and 5). A read anyone may make says nothing of who asks (T9): what's someone's own is under `/v1/me/`. A shop answers
// through its branch, by the one predicate (T65).
import Type from "typebox";

import { id, MOST_ZONES, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as b from "../schemas/buying-plans.ts";
import { ReportCreate, ReportReceipt } from "../schemas/intents.ts";

const TURN =
  "An account joins, changes zones and leaves 60 times in ten minutes in all, counted before anything is looked up, then RATE_LIMITED with `retry_after_seconds`.";
/** The first thing every command checks: what the caller may read (T7). */
const UNREAD =
  "A plan that doesn't exist, and one Mon Bro removed for whoever isn't in it, answer NOT_FOUND alike, before any other refusal about the plan (T7).";

export const BUYING_PLAN_OPERATIONS: readonly Operation[] = [
  {
    id: "listBuyingPlans",
    method: "get",
    path: "/v1/buying-plans",
    summary: "List the Plans d'achat",
    description:
      "« Bons plans », second side (B15): the open plans with one of the zones asked, the newest first. With `entry_id`, those for the same product: that entry, its family or a variant of it. That's how the app says « Un plan existe déjà » once the product is chosen (B32; ai §9.2): it shows them, and nobody joins one without asking to. One that takes nobody for now is among them, and says so (`takes_members`). It doesn't say which ones the reader is in: `listMyBuyingPlans` does (T9). Plans d'achat alone (T66). Public (T19).",
    public: true,
    query: Type.Object({
      zone_id: Type.Array(id(), {
        minItems: 1,
        maxItems: MOST_ZONES,
        uniqueItems: true,
        description:
          "The zones to look in, once each: `zone_id=…&zone_id=…`. Nothing is saved (T17). One that isn't open, or doesn't exist, has no plan.",
      }),
      entry_id: opt(
        id("Only the plans for this catalog entry, its family or a variant of it. One that doesn't exist has none."),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: b.BuyingPlanPage },
  },
  {
    id: "getBuyingPlan",
    method: "get",
    path: "/v1/buying-plans/{buying_plan_id}",
    summary: "Read a Plan d'achat",
    description:
      "A plan's page as anyone reads it (B33 for a guest, W04). One that ended stays, and still says what became of it (T16). One that Mon Bro removed and an id that names nothing answer NOT_FOUND alike (T7). Public.",
    public: true,
    ok: { status: 200, json: b.BuyingPlan },
  },
  {
    id: "listBuyingPlanProposals",
    method: "get",
    path: "/v1/buying-plans/{buying_plan_id}/proposals",
    summary: "List the offers that answer a Plan d'achat",
    description:
      "« Propositions de boutiques » (B33, B34, W04; spec §7): the Plans d'offre that answer it, in the order the shops answered (T73). Once the plan has ended they go on, and are still here (P06). NOT_FOUND as for the plan. Public.",
    public: true,
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: b.BuyingPlanProposalPage },
  },
  {
    id: "createBuyingPlan",
    method: "post",
    path: "/v1/buying-plans",
    summary: "Start a Plan d'achat",
    description:
      "« Publier le Plan d'achat » (B32; spec §7; P01; T54), for someone signed in: everyone reads it at once, and its creator is the first who wants it, in its zones. Nothing is paid, held or sent. An entry that isn't published answers NOT_FOUND naming `entry_id`; one whose photograph Mon Bro hasn't approved yet, STATE_CONFLICT naming `product` (FQ67). Three plans started in twenty-four hours, five open, one open for the same product (FQ179): past one of them, BUYING_PLAN_LIMIT, which says which, the same product first, then the five, then the three. Plans d'achat closed for everyone there, STATE_CONFLICT. A retry with the same key answers the plan it published.",
    idempotent: true,
    body: b.BuyingPlanCreate,
    ok: { status: 201, json: b.MyBuyingPlan },
    errors: ["STATE_CONFLICT", "BUYING_PLAN_LIMIT", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "setBuyingPlanMembership",
    method: "put",
    path: "/v1/buying-plans/{buying_plan_id}/membership",
    summary: "Join a Plan d'achat, or change my zones in it",
    description: `« Rejoindre le plan » and « Modifier » (B33; spec §8; T18, T29): in the plan with these zones, for this plan alone. Free: nothing is paid, reserved or promised to a shop. \`If-Match\` is \`MyBuyingPlan.version\`; the same zones as now answer the same, whatever the version, so a second try never fails. Joining one that takes nobody (\`takes_members\`) answers STATE_CONFLICT; whoever is in it changes their zones even once it ended, since its offers go on, until Mon Bro removes it (STATE_CONFLICT then). Its creator's zones are the plan's, for good: STATE_CONFLICT for them (ADR-112). ${UNREAD} ${TURN}`,
    versioned: true,
    body: b.BuyingPlanMembership,
    ok: { status: 200, json: b.MyBuyingPlan },
    errors: ["STATE_CONFLICT", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "leaveBuyingPlan",
    method: "delete",
    path: "/v1/buying-plans/{buying_plan_id}/membership",
    summary: "Leave a Plan d'achat",
    description: `« Quitter le plan » (B33; P04): one person less in every count, at any time. A place in a shop's Plan d'offre stays as it is, and so does what was paid for it. For someone who isn't in it, nothing changes, whatever the version. Its creator closes it instead: STATE_CONFLICT. ${UNREAD} ${TURN}`,
    versioned: true,
    ok: { status: 204 },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "closeBuyingPlan",
    method: "post",
    path: "/v1/buying-plans/{buying_plan_id}/closure",
    summary: "Close my Plan d'achat",
    description:
      "« Fermer mon plan » (B33; P06), for its creator, for good: nobody new joins it or answers it, and the offers the shops already made go on. Someone else's answers FORBIDDEN, and one that ended, STATE_CONFLICT. " +
      UNREAD,
    idempotent: true,
    ok: { status: 201, json: b.MyBuyingPlan },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "reportBuyingPlan",
    method: "post",
    path: "/v1/buying-plans/{buying_plan_id}/reports",
    summary: "Report a Plan d'achat",
    description:
      "« Signaler » (spec §19; FQ186), for anyone signed in but its creator (FORBIDDEN): the plan stays as it is until Mon Bro decides in Studio. Nobody is told who reported it, nor that somebody did. While Mon Bro hasn't decided, someone's second report of the same plan counts once and answers the first's receipt. One already removed, for whoever still reads it, STATE_CONFLICT. An account makes 20 such reports in ten minutes, counted before anything is looked up, then RATE_LIMITED with `retry_after_seconds`. " +
      UNREAD,
    idempotent: true,
    body: ReportCreate,
    ok: { status: 201, json: ReportReceipt },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "listMyBuyingPlans",
    method: "get",
    path: "/v1/me/buying-plans",
    summary: "List the Plans d'achat I started or joined",
    description:
      "The plans someone signed in is in (« Bons plans », Accueil), whatever Mes zones are now, one Mon Bro removed among them (`removed`).",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: b.MyBuyingPlanPage },
  },
  {
    id: "getMyBuyingPlan",
    method: "get",
    path: "/v1/me/buying-plans/{buying_plan_id}",
    summary: "Read a Plan d'achat and my part in it",
    description:
      "The same plan for someone signed in, in it or not, with their own zones for it (B33, B34). One that Mon Bro removed answers NOT_FOUND to everyone but those who are in it (T7).",
    ok: { status: 200, json: b.MyBuyingPlan },
  },
  {
    id: "listMyBuyingPlanProposals",
    method: "get",
    path: "/v1/me/buying-plans/{buying_plan_id}/proposals",
    summary: "List the offers that answer a Plan d'achat, for me",
    description:
      "The same offers for someone signed in, in the same order, each with whether its shop is in their zones for this plan and where their own place in it stands (B34; spec §29). NOT_FOUND as for the plan.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: b.MyBuyingPlanProposalPage },
  },
  {
    id: "listBranchBuyingPlans",
    method: "get",
    path: "/v1/branches/{branch_id}/buying-plans",
    summary: "List the Plans d'achat a branch could answer",
    description:
      "For the branch's staff holding `answer_requests` or `publish_offers` (Espace Pro's Accueil; M23): the open plans the eligibility predicate admits the branch to, checked at this read (T65): a compatible product registered there, in a zone the plan accepts, by a shop allowed to offer plans. Apart from its requests (T66). Other staff of the branch get FORBIDDEN.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: b.BranchBuyingPlanPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getBranchBuyingPlan",
    method: "get",
    path: "/v1/branches/{branch_id}/buying-plans/{buying_plan_id}",
    summary: "Read a Plan d'achat a branch could answer",
    description:
      "« Répondre à un Plan d'achat » (M23; spec §8), for the same staff. A plan that ended, one this branch couldn't answer and one that doesn't exist answer NOT_FOUND alike (T7, T65); what anyone reads of a plan stays at `getBuyingPlan`. Other staff of the branch get FORBIDDEN.",
    ok: { status: 200, json: b.BranchBuyingPlan },
    errors: ["FORBIDDEN"],
  },
  {
    id: "proposeBranchCampaign",
    method: "post",
    path: "/v1/branches/{branch_id}/buying-plans/{buying_plan_id}/proposals",
    summary: "Answer a Plan d'achat with a plan already running",
    description:
      "« Proposer mon plan en cours » (M23; FQ185; ADR-111; T54), for staff holding `publish_offers` there: the branch's Plan d'offre is listed among the plan's proposals from now. Nothing of it changes (T31). In this order: a Plan d'achat this branch couldn't answer, whatever the reason, and one that doesn't exist, NOT_FOUND (T7, T65); a Plan d'offre that isn't the branch's, NOT_FOUND naming `campaign_id`; one that sells something else than what they want, has closed, or is stopped by Mon Bro or by the shop's new address, STATE_CONFLICT naming `campaign_id`; an offer of this branch's that answers the plan already, STATE_CONFLICT. To answer with a new one: `publishBranchCampaign`. Other staff there get FORBIDDEN.",
    idempotent: true,
    body: b.BuyingPlanProposalCreate,
    ok: { status: 201, json: b.BranchBuyingPlan },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
];
