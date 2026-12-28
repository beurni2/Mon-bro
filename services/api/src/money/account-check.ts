// Asking the partner whether a payout account is in the name Mon Bro verified (spec §18, §32; FQ129; T13, T24, T41, T42,
// T56; docs/plans/stage-4-payout-account.md section 4). Only the worker asks, with no transaction open, and asks the same
// question again until it's answered. Its answer settles the account, and the number is erased with it. So does an
// administrator's correction of the name it was given under: the partner's word would be about the former one.

import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { finishJob, waitJob, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import { gapMs } from "./partner-talk.ts";
import { PartnerUnreachable, PartnerUnreadable, type AccountAnswer } from "./partner.ts";
import { inVerifiedName } from "./payout-accounts.ts";
import { openNumber } from "./payout-number.ts";
import { us } from "./reads.ts";

/** How long an account waits for its own partner's adapter, where the worker has another one or none. */
const NO_PARTNER_MS = 600_000;

/** Settles an account, under its lock: its number is erased, and what was said of it is told by its state alone. */
async function settle(
  tx: postgres.TransactionSql,
  account: { readonly id: string; readonly merchantId: string; readonly version: number },
  state: "verified" | "refused",
  now: ServerNow,
): Promise<void> {
  await tx`
    UPDATE app.payout_account
    SET state = ${state}, settled_at = ${pgInstant(now.epochMicroseconds)}, number_sealed = NULL, version = version + 1
    WHERE id = ${account.id}
  `;
  await outbox(tx, {
    type: "payout_account.checked",
    aggregateType: "payout_account",
    aggregateId: account.id,
    aggregateVersion: account.version + 1,
    requestId: newId("req"),
    now,
    payload: { merchant_id: account.merchantId, state },
  });
}

/** The worker's `payout_account.check`: done once it's settled, or replaced by another. */
export async function checkAccount(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const { partner, payoutKeys } = deps;
  const accountId = job.subjectId;
  const asked = await deps.sql.begin(async (tx) => {
    const [account] = await tx<
      {
        merchant_id: string;
        provider: string;
        environment: string;
        network_id: string;
        number_sealed: Buffer | null;
        version: number;
        name: string;
        name_stands: boolean;
      }[]
    >`
      SELECT a.merchant_id, a.provider, a.environment, a.network_id, a.number_sealed, a.version, n.name,
             ${inVerifiedName(tx)} AS name_stands
      FROM app.payout_account a JOIN app.verified_name n ON n.id = a.verified_name_id
      WHERE a.id = ${accountId} FOR UPDATE OF a
    `;
    const now = await deps.clock.sample(tx);
    // Settled, or another took its place: its number is gone, and there's nothing to ask.
    const sealed = account?.number_sealed ?? null;
    if (account === undefined || sealed === null)
      return (await finishJob(tx, job, now)) ? "nothing_to_ask" : "superseded";
    if (!account.name_stands) {
      if (!(await finishJob(tx, job, now))) return "superseded";
      const { merchant_id: merchantId, version } = account;
      await settle(tx, { id: accountId, merchantId, version }, "refused", now);
      return "name_corrected";
    }
    if (
      partner === undefined ||
      payoutKeys === undefined ||
      partner.provider !== account.provider ||
      partner.environment !== account.environment
    )
      return (await waitJob(tx, job, now, NO_PARTNER_MS, "silence")) ? "no_partner" : "superseded";
    await tx`
      UPDATE app.payout_account SET asked_at = ${pgInstant(now.epochMicroseconds)}, version = version + 1
      WHERE id = ${accountId}
    `;
    return {
      ask: () =>
        partner.checkAccount({
          reference: accountId,
          merchant: account.merchant_id,
          network: account.network_id,
          phone: openNumber(payoutKeys, accountId, sealed),
          holderName: account.name,
        }),
    };
  });
  if (typeof asked === "string") return asked;

  const answer = await asked.ask().catch((error: unknown): AccountAnswer | "no_answer" | "unreadable" => {
    if (error instanceof PartnerUnreachable) return "no_answer";
    if (error instanceof PartnerUnreadable) return "unreadable";
    throw error;
  });
  return deps.sql.begin(async (tx) => {
    const [account] = await tx<
      { merchant_id: string; version: number; stands: boolean; name_stands: boolean; since_us: string }[]
    >`
      SELECT a.merchant_id, a.version, a.number_sealed IS NOT NULL AS stands, ${inVerifiedName(tx)} AS name_stands,
             ${us(tx, tx`a.given_at`)} AS since_us
      FROM app.payout_account a WHERE a.id = ${accountId} FOR UPDATE OF a
    `;
    if (account === undefined) throw new Error("account-check: an account went missing");
    const now = await deps.clock.sample(tx);
    if (!account.stands) return (await finishJob(tx, job, now)) ? "nothing_to_ask" : "superseded";
    const waits = Number(now.epochMicroseconds - (fromMicros(account.since_us) ?? 0n)) / 1000;
    if (typeof answer === "string")
      return (await waitJob(tx, job, now, gapMs(waits), "silence")) ? answer : "superseded";
    const said = answer.status === "verified" || answer.status === "refused" ? answer.status : null;
    if (!(said === null ? await waitJob(tx, job, now, gapMs(waits)) : await finishJob(tx, job, now)))
      return "superseded";
    await tx`
      UPDATE app.payout_account
      SET provider_reference = ${answer.providerReference}, provider_code = ${answer.code}, version = version + 1
      WHERE id = ${accountId}
    `;
    if (said !== null) {
      const settled = { id: accountId, merchantId: account.merchant_id, version: account.version + 1 };
      await settle(tx, settled, account.name_stands ? said : "refused", now);
      if (!account.name_stands) return "name_corrected";
    }
    return answer.status;
  });
}
