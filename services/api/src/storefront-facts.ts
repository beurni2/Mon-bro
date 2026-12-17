// What decides a branch's storefront's standing and publication, and whether its photos are public
// (spec §18, §21, §32; FQ42, FQ88, FQ89; T6), read in one statement wherever it's asked: the storefront
// and the links it lists (./storefront.ts), and a photo's public copy (./branch-photo-jobs.ts, ADR-056).
// The authorization module decides from these facts (`storefrontPublished`, `storefrontPhotosShown`), so
// the rules live there alone.

import type postgres from "postgres";
import { storefrontPhotosShown, type StorefrontFacts, type StorefrontPhotoFacts } from "./authz/decide.ts";
import { fromMicros } from "./time/instants.ts";

/** What guests read of a branch, in a merchant's light: its standing (the contract's `standing`). */
export type Standing = "verified" | "restricted" | "closed";

/**
 * A branch's standing: closed when it takes no buyers (`open` false); restricted when its merchant's
 * verification is; otherwise verified, as it reads once approved.
 */
export const standingOf = (open: boolean, status: string): Standing =>
  !open ? "closed" : status === "restricted" ? "restricted" : "verified";

/**
 * A merchant's branches with what decides their standing and publication, one statement for the
 * storefront and the links it lists, so the two can't disagree: whether each is suspended (it or its
 * merchant: every feature switched off at either from S14, db/migrations/0013 `app.branch_suspended`),
 * whether it takes buyers (its zone and locality active, and not suspended), its merchant's verification
 * and when Studio decided it (for one approved with no decision recorded, dev's seed, when it was made),
 * and when it was added.
 */
export interface BranchLine {
  readonly id: string;
  readonly public_id: string;
  readonly name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly suspended: boolean;
  readonly open: boolean;
  readonly status: string;
  readonly verified_us: string;
  readonly created_us: string;
}

/** The branches `where` selects (a fragment after `WHERE`, on the branch `b`, with any order), as lines. */
export function branchLines(tx: postgres.TransactionSql, where: postgres.PendingQuery<postgres.Row[]>) {
  return tx<BranchLine[]>`
    SELECT b.id, b.public_id, b.name, z.id AS zone_id, z.name AS zone_name, s.suspended,
           (z.active AND l.active AND NOT s.suspended) AS open, v.status,
           (EXTRACT(EPOCH FROM COALESCE(v.decided_at, v.created_at)) * 1000000)::int8::text AS verified_us,
           (EXTRACT(EPOCH FROM b.created_at) * 1000000)::int8::text AS created_us
    FROM app.branch b
    JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = b.locality_id
    JOIN app.verification v ON v.merchant_id = b.merchant_id
    CROSS JOIN LATERAL (SELECT app.branch_suspended(b.id) AS suspended) s
    WHERE ${where}
  `;
}

/** The facts the authorization module decides a branch's publication from (`storefrontPublished`). */
export const factsOf = (line: BranchLine): StorefrontFacts => ({
  verification: line.status,
  verifiedAt: fromMicros(line.verified_us) ?? 0n,
  branchCreatedAt: fromMicros(line.created_us) ?? 0n,
});

/** The facts the authorization module decides whether a branch's photos are public from (`storefrontPhotosShown`). */
export const photoFactsOf = (line: BranchLine): StorefrontPhotoFacts => ({
  ...factsOf(line),
  suspended: line.suspended,
});

/** Which of `branchIds` show their attached photos, as the authorization module decides it from their lines. */
export async function photosShownOn(tx: postgres.TransactionSql, branchIds: readonly string[]): Promise<Set<string>> {
  if (branchIds.length === 0) return new Set();
  const lines = await branchLines(tx, tx`b.id = ANY(${branchIds as string[]})`);
  return new Set(lines.filter((line) => storefrontPhotosShown(photoFactsOf(line))).map((line) => line.id));
}
