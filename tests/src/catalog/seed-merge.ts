// Studio's merge of two of dev's seeded packs, for the tests of the seeds (./shops-seed.test.ts,
// ./prices-seed.test.ts), which apply them in transactions rolled back.
import type { TransactionSql } from "postgres";

/** When Studio changed what the seeds had written. */
export const LATER = "2026-12-13T01:00:00Z";

/**
 * Merges a duplicate into a target as mergeVariants writes it (services/api/src/studio-merge.ts): the
 * preview and the merge's record; for each of the duplicate's lines holding units, a `merge_out`
 * emptying it and a `merge_in` adding them to the target's line in the same condition, made if it
 * isn't there; each of the duplicate's registrations moved to the target (none collides here); the
 * duplicate merged and its entry archived. The ledger's and the merge's checks run at the end.
 */
export async function mergeSeeded(tx: TransactionSql, duplicate: string, target: string): Promise<void> {
  await tx`SET CONSTRAINTS ALL DEFERRED`;
  const lines = await tx<{ branch_id: string; condition: string; on_hand: number; version: number }[]>`
    SELECT branch_id, condition, on_hand, version FROM app.branch_stock
    WHERE variant_id = ${duplicate} AND on_hand > 0 ORDER BY branch_id, condition`;
  const registrations = await tx<{ id: string }[]>`
    SELECT id FROM app.branch_product WHERE variant_id = ${duplicate} AND state <> 'removed' ORDER BY id`;
  const units = lines.reduce((sum, line) => sum + line.on_hand, 0);
  await tx`
    INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                           target_version, branches, stock_lines, units, lines, registrations,
                                           registration_key, created_at, expires_at)
    SELECT 'vmp_shops_seed', 'usr_admin', s.id, t.id, s.version, t.version, ${lines.length}, ${lines.length},
           ${units}, '[]'::jsonb, ${registrations.length}, '[]'::jsonb, ${LATER}, '2099-01-01T00:00:00Z'
    FROM app.variant s, app.variant t WHERE s.id = ${duplicate} AND t.id = ${target}`;
  await tx`
    INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                   movements, registrations, merged_at)
    VALUES ('vmg_shops_seed', 'vmp_shops_seed', ${duplicate}, ${target}, 'Doublon', 'usr_admin',
            ${lines.length * 2}, ${registrations.length}, ${LATER})`;
  let n = 0;
  const moved = async (variantId: string, line: { branch_id: string; condition: string }, delta: number) => {
    const [at] = await tx<{ on_hand: number; version: number }[]>`
      SELECT on_hand, version FROM app.branch_stock
      WHERE branch_id = ${line.branch_id} AND variant_id = ${variantId} AND condition = ${line.condition}`;
    if (at === undefined) {
      await tx`
        INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version,
                                      updated_at)
        VALUES (${line.branch_id}, ${variantId}, ${line.condition}, 0, 0, 0, 0, 0, NULL)`;
    }
    const before = at ?? { on_hand: 0, version: 0 };
    n += 1;
    await tx`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                  pooled_after, version_after, source, recorder_id, grant_id, merge_id,
                                  idempotency_key, request_id, recorded_at)
      VALUES (${`smv_shops_seed_${String(n)}`}, ${line.branch_id}, ${variantId}, ${line.condition},
              ${delta < 0 ? "merge_out" : "merge_in"}, ${delta}, ${delta}, 0, 0, ${before.on_hand + delta},
              ${before.on_hand + delta}, 0, 0, ${before.version + 1}, 'studio', 'usr_admin', NULL, 'vmg_shops_seed',
              '00000000-0000-4000-8000-0000000000aa', 'req_shops_seed_merge_00001', ${LATER})`;
    await tx`
      UPDATE app.branch_stock
      SET on_hand = ${before.on_hand + delta}, free = ${before.on_hand + delta}, version = ${before.version + 1},
          updated_at = ${LATER}
      WHERE branch_id = ${line.branch_id} AND variant_id = ${variantId} AND condition = ${line.condition}`;
  };
  for (const line of lines) {
    await moved(duplicate, line, -line.on_hand);
    await moved(target, line, line.on_hand);
  }
  for (const registration of registrations) {
    await tx`
      UPDATE app.branch_product SET variant_id = ${target}, version = version + 1, updated_at = ${LATER}
      WHERE id = ${registration.id}`;
  }
  await tx`
    UPDATE app.variant SET status = 'merged', merged_into = ${target}, version = version + 1, updated_at = ${LATER}
    WHERE id = ${duplicate}`;
  await tx`
    UPDATE app.catalog_entry SET archived_at = ${LATER}, version = version + 1, updated_at = ${LATER}
    WHERE id = ${duplicate}`;
  await tx`SET CONSTRAINTS ALL IMMEDIATE`;
}
