// Drafts kept per branch, which switching branch asks about first (M03 / Garder le brouillon, F31;
// spec §18: "each branch keeps its own drafts"). A screen that holds a draft not sent for its branch
// registers it here (slice 6: a product proposal, src/pro/proposalDrafts.ts, which keeps it beyond
// the launch, T52), with what it is in words and the way to delete it. A stock count isn't a draft:
// another branch chosen closes it (src/pro/StockFlow.tsx). Switching never sends anything for the
// old branch (T20): keeping the draft leaves it registered, for that branch alone; deleting it calls
// its own `discard`. This list is in memory; a draft's content is kept by its own screen's module.
export type DraftKind = "answer" | "proposal" | "count";
export type BranchDraft = { kind: DraftKind; discard: () => void };

const drafts = new Map<string, BranchDraft>();

/** Registers a branch's draft; answers the way to remove it once it's sent or emptied. */
export function registerDraft(branchId: string, draft: BranchDraft): () => void {
  drafts.set(branchId, draft);
  return () => {
    if (drafts.get(branchId) === draft) drafts.delete(branchId);
  };
}

export const draftFor = (branchId: string): BranchDraft | null => drafts.get(branchId) ?? null;

/** Deletes a branch's draft, by its own screen's way. */
export function discardDraft(branchId: string): void {
  const draft = drafts.get(branchId);
  drafts.delete(branchId);
  draft?.discard();
}

/** Deletes every draft by its own screen's way, at sign-out (and between tests): a draft a screen
 * keeps beyond the launch (slice 6's, T52) never outlives the account that wrote it. */
export function forgetDrafts(): void {
  const all = [...drafts.values()];
  drafts.clear();
  for (const draft of all) {
    try {
      draft.discard();
    } catch {
      // One draft that can't delete itself doesn't keep the others.
    }
  }
}
