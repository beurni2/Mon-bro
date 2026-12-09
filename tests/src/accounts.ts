// Accounts the tests make through the API, which commits: synthetic numbers to make them with, and
// their removal afterwards, with everything the sign-in wrote for them (db/migrations/0004_sign_in.sql),
// so a test file leaves nothing behind for the next.
import { randomInt, randomUUID } from "node:crypto";
import type { Sql } from "postgres";

/**
 * A number in the synthetic range the project's test data uses (+226 00 …, which no Burkina Faso
 * operator assigns; T60).
 */
export function syntheticNumber(): string {
  return `+22600${String(randomInt(0, 1_000_000)).padStart(6, "0")}`;
}

export function installationId(): string {
  return randomUUID();
}

/**
 * Removes the accounts holding `phones`, their sessions, roles, second factors, zones, interests and
 * receipts, and the numbers' and installations' codes and limits. Studio's history and audit trail
 * are append-only and name no account by key (db/migrations/0005), so they stay.
 */
export async function removeAccounts(
  sql: Sql,
  phones: readonly string[],
  installations: readonly string[],
): Promise<void> {
  if (phones.length === 0 && installations.length === 0) return;
  const keys = [...phones.map((phone) => `phone:${phone}`), ...installations.map((id) => `installation:${id}`)];
  await sql.begin(async (tx) => {
    const users = (
      await tx<{ user_id: string }[]>`
      SELECT user_id FROM app.user_phone WHERE phone_e164 = ANY(${phones as string[]})
    `
    ).map((row) => row.user_id);
    await tx`DELETE FROM app.session_token WHERE session_id IN (SELECT id FROM app.session WHERE user_id = ANY(${users}))`;
    await tx`DELETE FROM app.session WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.second_factor_token WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.studio_second_factor WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.studio_role WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.buyer_zone WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.buyer_interest WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.idempotency_record WHERE caller_id = ANY(${users})`;
    await tx`DELETE FROM app.user_phone WHERE user_id = ANY(${users})`;
    await tx`DELETE FROM app.app_user WHERE id = ANY(${users})`;
    await tx`DELETE FROM app.sign_in_code WHERE phone_e164 = ANY(${phones as string[]})`;
    await tx`DELETE FROM app.sign_in_limit WHERE limit_key = ANY(${keys})`;
  });
}
