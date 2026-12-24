// Which variant Le Prix du Jour can follow (cat §2.2, §9.1, §9.3; the contract's DailyPackGap; T64;
// FQ108; docs/plans/stage-3-followed-packs.md section 2): one exact enough that two shops' prices for it
// are prices for the same thing. One rule for the entry's page, the list and the command.

import type { Content } from "./catalog-entry-rules.ts";

/** The contract's DailyPackGap. */
export interface PackGap {
  readonly kind: "attribute" | "model_or_size" | "size" | "new_condition" | "unpublished";
  readonly attribute_key?: string;
}

/** What a variant is judged on: its latest published version, and what its category requires now. */
export interface FollowFacts {
  /** Null for a variant never published. */
  readonly published: Content | null;
  /** Archived, or merged into another. */
  readonly archived: boolean;
  /** The required attributes of the category's latest published schema, in its order. */
  readonly required: readonly string[];
}

/**
 * What the variant lacks to be followed, none when it can be. Never published or archived, that alone: a
 * draft may still change, so it isn't judged. Else each attribute its category requires that it doesn't
 * state; then its identity: a branded one needs a model or a net content, a generic one a net content;
 * then that it's sold new, since only new goods are compared.
 */
export function packGaps({ published, archived, required }: FollowFacts): PackGap[] {
  if (published === null || archived) return [{ kind: "unpublished" }];
  const stated = new Set(published.attributes.map((value) => value.key));
  const gaps: PackGap[] = required
    .filter((key) => !stated.has(key))
    .map((key) => ({ kind: "attribute", attribute_key: key }));
  if (published.pack?.size === undefined) {
    if (published.generic === true) gaps.push({ kind: "size" });
    else if (published.model === undefined) gaps.push({ kind: "model_or_size" });
  }
  if (published.conditions?.includes("new") !== true) gaps.push({ kind: "new_condition" });
  return gaps;
}
