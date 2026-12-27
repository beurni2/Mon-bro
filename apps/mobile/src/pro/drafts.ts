// Drafts kept per branch, which switching branch asks about first (M03 / Garder le brouillon, F31;
// spec §18: "each branch keeps its own drafts"). A screen that holds a draft not sent for its branch
// registers it here (slice 6: a product proposal, src/pro/proposalDrafts.ts; Stage 2's slice 6a: an
// offer's draft, src/pro/offerDrafts.ts, one per lead; Stage 6's slice 7: a Plan d'offre's, src/pro/planDrafts.ts, one
// per product; all kept beyond the launch, T52), with what
// it is in words and the way to delete it. A stock count isn't a draft: another branch chosen closes
// it (src/pro/StockFlow.tsx). Switching never sends anything for the old branch (T20): keeping the
// drafts leaves them registered, for that branch alone; deleting them calls each one's own
// `discard`. A branch may hold several (a proposal and offers): M03 names the one, or counts them. This list is in
// memory; a draft's content is kept by its own screen's module.
export type DraftKind = "answer" | "proposal" | "plan";
export type BranchDraft = { kind: DraftKind; discard: () => void };

const drafts = new Map<string, BranchDraft[]>();

/** Registers a branch's draft; answers the way to remove it once it's sent or emptied. */
export function registerDraft(branchId: string, draft: BranchDraft): () => void {
  drafts.set(branchId, [...(drafts.get(branchId) ?? []).filter((one) => one !== draft), draft]);
  return () => {
    const left = (drafts.get(branchId) ?? []).filter((one) => one !== draft);
    if (left.length > 0) drafts.set(branchId, left);
    else drafts.delete(branchId);
  };
}

/** The kind of each draft the branch holds, the latest last, or null for none: M03 asks about all of them at once,
 * naming the only one or counting them by kind (handoff 4's part 6, F05). */
export function draftKindsFor(branchId: string): readonly [DraftKind, ...DraftKind[]] | null {
  const [first, ...others] = drafts.get(branchId) ?? [];
  return first ? [first.kind, ...others.map((one) => one.kind)] : null;
}

function discardAll(list: readonly BranchDraft[]) {
  for (const draft of list) {
    try {
      draft.discard();
    } catch {
      // One draft that can't delete itself doesn't keep the others.
    }
  }
}

/** Deletes a branch's drafts, each by its own screen's way. */
export function discardDraft(branchId: string): void {
  const list = drafts.get(branchId) ?? [];
  drafts.delete(branchId);
  discardAll(list);
}

/** Deletes every draft by its own screen's way, at sign-out (and between tests): a draft a screen
 * keeps beyond the launch (T52) never outlives the account that wrote it. */
export function forgetDrafts(): void {
  const all = [...drafts.values()].flat();
  drafts.clear();
  discardAll(all);
}
