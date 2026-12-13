// S02's catalog (spec §6, §19, §24, §26; ux §19, §27; T54, T59), the parts that are rules rather
// than layout: the statuses Studio filters the proposals by, whether a proposal waits for Studio's
// decision, how a proposed pack reads, the decision bodies the contract takes and what a form still
// lacks, and the checks a merge asks for before it's sent. The pages and the server steps use
// these; src/catalog.test.ts tests them.
import type { ProposalBody, VariantBody } from "./api.ts";
import { cleanReason } from "./command.ts";
import { t } from "./strings.ts";

export type ProposalStatus = ProposalBody["status"];
export type Pack = ProposalBody["proposed"]["pack"];

/**
 * Every status Studio words: the contract's four, and the two the api lane's submissions v2 adds to
 * CatalogProposalStatus (`needs_information`, `withdrawn`; docs/plans/stage-2-api.md section 3), so
 * Studio says each before that contract reaches `main`. Stage 1's decision takes neither; the queue
 * filters by them with slice 4.
 */
export type ShownStatus = ProposalStatus | "needs_information" | "withdrawn";

/** The queue's filters, in the order a reviewer works: waiting for Studio first, then decided. */
export const STATUSES: readonly ProposalStatus[] = ["submitted", "accepted", "matched", "rejected"];

/** The status a link names (`?statut=submitted`), or null for none or anything else. */
export function statusOf(value: unknown): ProposalStatus | null {
  return STATUSES.find((status) => status === value) ?? null;
}

/** True when the proposal waits for Studio's decision: the contract's decideCatalogProposal answers
 * STATE_CONFLICT to a decided one. */
export function decidable(status: ProposalStatus): boolean {
  return status === "submitted";
}

/** An id as the contract writes them ("cpr_riz_5kg"), or null. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(value) ? value : null;
}

const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
/** The units as French writes them: the litre's symbol is a capital (SI), as the catalog's labels
 * write it ("Huile végétale · 5 L"). */
export const UNITS: Readonly<Record<NonNullable<Pack["size"]>["unit"], string>> = {
  g: "g",
  kg: "kg",
  ml: "mL",
  l: "L",
};

/**
 * A pack as one line, from the contract's fields (spec §26: the pack count and the amount in each):
 * "sac de 25 kg", "carton de 12 × 1,5 L", "25 kg", "12 × 1 L", "sac", "12 unités", or "À l’unité"
 * for a single item with nothing more said. Amounts use French decimals; the spaces inside an
 * amount don't break.
 */
export function packText(pack: Pack): string {
  const size = pack.size === undefined ? null : `${NUMBER.format(pack.size.value)}\u00A0${UNITS[pack.size.unit]}`;
  const inner =
    pack.count > 1
      ? size === null
        ? t("catalog.pack.units", { count: pack.count })
        : `${String(pack.count)}\u00A0×\u00A0${size}`
      : size;
  const container = pack.container?.trim() ?? "";
  if (container === "") return inner ?? t("catalog.pack.single");
  return inner === null ? container : t("catalog.pack.inContainer", { container, inner });
}

/** The first letter as a capital, for a value that starts a row ("Sac de 25 kg", F33). */
export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What sets the proposed product apart, as F33's line under its name: its brand or grade, then
 * its pack ("Marque du Marché · sac de 5 kg"). */
export function proposedLine(proposed: ProposalBody["proposed"]): string {
  const maker = proposed.brand ?? proposed.grade;
  return [...(maker === undefined ? [] : [maker]), packText(proposed.pack)].join("\u00A0· ");
}

/** A variant's line under its label, for a choice: its pack, then its specs. */
export function variantLine(variant: VariantBody): string {
  return [packText(variant.pack), ...variant.specs.map((spec) => `${spec.label}\u00A0: ${spec.value}`)].join(
    "\u00A0· ",
  );
}

/** The decision a form makes (the contract's CatalogDecision): accept as a new variant, match to an
 * existing one, or reject. */
export type Outcome = "accept" | "match" | "reject";

/** What a decision form holds, as the operator filled it in. */
export interface Draft {
  readonly outcome: Outcome;
  /** The existing variant chosen, for a match; "" when none. */
  readonly variant: string;
  /** The reason as typed. */
  readonly reason: string;
}

/** A field a decision still needs: the variant to match, or the reason. */
export type Missing = "variant" | "reason";

export type DecisionBody =
  | { outcome: "accept"; reason: string }
  | { outcome: "match"; variant_id: string; reason: string }
  | { outcome: "reject"; reason: string };

/**
 * The body the contract takes for a draft, or what it still lacks (docs/plans/stage-1-web.md, slice
 * 3): a match names the existing variant; every decision has a reason, which the contract asks only
 * for a rejection but Studio asks for every change (ux §19's review lists the reason). A
 * rejection's reason is what the shop reads (FQ33: what's missing, so it can propose again); an
 * acceptance's or a match's is an audit note the shop never sees. A reason is trimmed, and one over
 * 500 characters is lacking, as the contract's.
 */
export function decisionBody(draft: Draft): { readonly body: DecisionBody } | { readonly missing: readonly Missing[] } {
  const reason = cleanReason(draft.reason);
  const variant = idOf(draft.variant);
  const missing: Missing[] = [];
  if (draft.outcome === "match" && variant === null) missing.push("variant");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || reason === null) return { missing };
  switch (draft.outcome) {
    case "accept":
      return { body: { outcome: "accept", reason } };
    case "match":
      return { body: { outcome: "match", variant_id: variant ?? "", reason } };
    case "reject":
      return { body: { outcome: "reject", reason } };
  }
}

/** F51's checks before a merge: the operator confirms the two references are the same product. They
 * aren't sent to the API, which takes the preview and the reason; Studio sends nothing until all
 * three are ticked. */
export const MERGE_CHECKS = ["brand", "variant", "pack"] as const;
export type MergeCheck = (typeof MERGE_CHECKS)[number];

/** A field a merge still needs: a check, or the reason. */
export type MergeMissing = "checks" | "reason";

/** The merge's body (the contract's PreviewApplication), or what it still lacks. */
export function mergeBody(
  previewId: string,
  checks: readonly string[],
  typed: string,
): { readonly body: { preview_id: string; reason: string } } | { readonly missing: readonly MergeMissing[] } {
  const reason = cleanReason(typed);
  const missing: MergeMissing[] = [];
  if (!MERGE_CHECKS.every((check) => checks.includes(check))) missing.push("checks");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || reason === null) return { missing };
  return { body: { preview_id: previewId, reason } };
}

/** True for an https URL: the only links from the API Studio opens (a proposal's public photos). */
export { isHttps } from "./verification.ts";
