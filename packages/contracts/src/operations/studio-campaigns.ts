// Studio's Plans d'offre (S06; spec §12, §19, §30, §33; ux §20; T7, T13, T36, T54; FQ142, FQ143). Declared in Stage 6's
// contract, part 3 (`docs/plans/stage-6-contract.md` section 3), built in `api/st6-studio`. Administration, support and
// finance read them, since a caller's question starts at support and the money's at finance; administration alone acts.
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as c from "../schemas/studio-campaigns.ts";

const READERS = ["admin", "support", "finance"] as const;

export const STUDIO_CAMPAIGN_OPERATIONS: Operation[] = [
  {
    id: "listStudioCampaigns",
    method: "get",
    path: "/v1/studio/campaigns",
    summary: "List the plans",
    description:
      "« Plans d’offre » (Assistance, Activité du marché; S06): those that run, or those that ended. With `merchant_id`, that shop's alone: one that doesn't exist answers an empty page.",
    studioRoles: READERS,
    query: Type.Object({
      view: opt(
        Type.Enum(["running", "ended"], {
          description:
            "running, « En cours »: not decided yet, one not open yet and one being checked included. ended, « Terminés »: decided or cancelled. Without, running.",
        }),
      ),
      merchant_id: opt(id("Only this shop's.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: c.StudioCampaignPage },
  },
  {
    id: "getStudioCampaign",
    method: "get",
    path: "/v1/studio/campaigns/{campaign_id}",
    summary: "Read a plan",
    description:
      "S06: its terms, its numbers, its stock, its close and its pickups, and what Mon Bro decided there. Nobody who takes part is named (T13).",
    studioRoles: READERS,
    ok: { status: 200, json: c.StudioCampaign },
  },
  {
    id: "decideStudioCampaign",
    method: "post",
    path: "/v1/studio/campaigns/{campaign_id}/decisions",
    summary: "Stop, resume or cancel a plan",
    description:
      "S06 (spec §19; FQ143), until the plan is decided, each with its reason, audited. The shop is told. Never a price, a date or a place (T36). Stopping a plan Mon Bro already stopped, resuming one it didn't, stopping or resuming one that has closed, or anything once it's decided or cancelled, STATE_CONFLICT. Cancelling one that would give back more than what was read (`seen`), PREVIEW_STALE: read the plan again. For whoever holds a role at its shop or has a place there, FORBIDDEN naming `campaign_id`: another person decides (FQ150; `your_part`). A shop's activity and the switches have their own pages (S03, S14).",
    studioRoles: ["admin"],
    idempotent: true,
    body: c.StudioCampaignDecision,
    ok: { status: 201, json: c.StudioCampaign },
    errors: ["STATE_CONFLICT", "PREVIEW_STALE"],
  },
];
