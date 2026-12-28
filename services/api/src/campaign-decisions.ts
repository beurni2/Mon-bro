// What Mon Bro decides of a Plan d'offre (spec §12, §19, §30; S06; T1, T3, T13, T22, T36, T55, T72; FQ143;
// docs/plans/stage-6-studio.md): an administrator stops its new places, lets them start again, or cancels it, each with a
// reason, kept in order beside the plan (db/migrations/0097). Stopped, it takes nobody new: whoever has paid keeps their
// place, whoever is paying has their five minutes, and its close goes on (./authz/campaigns.ts `campaignStops`). Cancelled,
// it ends as its shop's own cancellation ends it (./campaign-end.ts), and what goes back says Mon Bro did it. Its shop
// reads why it was stopped or cancelled, never who decided; its buyers neither (T9, A14).

import type postgres from "postgres";

type Tx = postgres.TransactionSql;

/** The contract's StudioCampaignAct. */
export type Act = "stop" | "resume" | "cancel";

/** One of them, with who decided it. */
export interface DecisionRow {
  readonly number: number;
  readonly act: Act;
  readonly reason: string;
  readonly decided_by: string;
  readonly name: string | null;
  readonly decided_us: string;
}

/** What Mon Bro decided of the plan, the last first. */
export const decisionsOf = (tx: Tx, campaignId: string) => tx<DecisionRow[]>`
  SELECT d.number, d.act, d.reason, d.decided_by, u.display_name AS name,
         (EXTRACT(EPOCH FROM d.decided_at) * 1000000)::int8::text AS decided_us
  FROM app.campaign_decision d LEFT JOIN app.app_user u ON u.id = d.decided_by
  WHERE d.campaign_id = ${campaignId} ORDER BY d.number DESC`;

/** The stop Mon Bro hasn't lifted, whatever became of the plan since. */
export const stopIn = (decisions: readonly DecisionRow[]): DecisionRow | undefined => {
  const last = decisions.find(({ act }) => act !== "cancel");
  return last?.act === "stop" ? last : undefined;
};
/** What stopped it last, never what let it start again: that reason is Studio's (T9), even read a moment later. */
export const lastStopIn = (decisions: readonly DecisionRow[]): DecisionRow | undefined =>
  decisions.find(({ act }) => act === "stop");
/** Its cancellation, if Mon Bro cancelled it. */
export const cancellationIn = (decisions: readonly DecisionRow[]): DecisionRow | undefined =>
  decisions.find(({ act }) => act === "cancel");
