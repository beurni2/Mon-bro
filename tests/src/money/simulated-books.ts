// The simulated partner's own tables (db/dev/simulated_partner.sql, simulated_pages.sql), as the script `money` makes them on `dev`, for the
// tests that need them: no migration makes them, so a file that does drops them at its end (ADR-076).
import { readFileSync } from "node:fs";
import type { Sql, TransactionSql } from "postgres";
import { SIMULATED_PAGES_SQL, SIMULATED_PARTNER_SQL } from "../database.ts";

export async function dropBooks(tx: Sql | TransactionSql): Promise<void> {
  await tx`DROP TABLE IF EXISTS app.simulated_page, app.simulated_misstatement, app.simulated_message, app.simulated_movement, app.simulated_play`;
  await tx`DROP FUNCTION IF EXISTS app.simulated_movement_kept(), app.simulated_page_kept()`;
}

/** New books: what an earlier run left would be in every statement. */
export async function newBooks(tx: Sql | TransactionSql): Promise<void> {
  await dropBooks(tx);
  await tx.unsafe(readFileSync(SIMULATED_PARTNER_SQL, "utf8"));
  await tx.unsafe(readFileSync(SIMULATED_PAGES_SQL, "utf8"));
}
