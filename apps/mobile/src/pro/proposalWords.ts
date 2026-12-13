// A proposal's words, as M07's proposal screens and F02's pending card say them (slice 3b): the
// product's line ("Marque · Référence · Taille L · Coton"), its rows, its status, the branch it came
// from ("Maison Awa · Gounghin"), and Studio's exchanges with their times.
import type { OwnProposal, OwnProposed } from "../api/proposals.ts";
import { tp } from "../copy/index.ts";
import type { PendingView } from "../screens/Products.tsx";
import type { ExchangeView, ProposalCardView } from "../screens/Proposals.tsx";
import { whenOf } from "../screens/Proposals.tsx";
import { capitalized, packWord } from "./catalogWords.ts";
import type { ProContextState } from "./context.tsx";

/** What the shop says the product is now: its latest correction, else as submitted. */
export const describedOf = (proposal: OwnProposal): OwnProposed => proposal.current ?? proposal.proposed;

/** The line under the product's name: its brand, its exact reference and its attributes as shown. */
export function proposedLine(proposed: OwnProposed): string {
  return [proposed.brand ?? proposed.grade, proposed.model, ...(proposed.attributes ?? []).map((one) => one.display)]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(" · ");
}

/** The product's name with its line, as one text ("Polo en coton · Taille L"). */
export const proposedName = (proposed: OwnProposed): string =>
  [proposed.product_name, proposedLine(proposed)].filter(Boolean).join(" · ");

export const statusWord = (proposal: OwnProposal): string => tp(`catalog.status.${proposal.status}`);

/** A proposal waiting, as F02's pending card shows it. */
export function pendingOf(proposal: OwnProposal): PendingView {
  const described = describedOf(proposal);
  return {
    id: proposal.id,
    title: described.product_name,
    line: proposedLine(described),
    status: statusWord(proposal),
  };
}

/** The branch a proposal came from, as the frames name a branch ("Maison Awa · Gounghin"). */
export function proposalPlace(context: ProContextState, proposal: OwnProposal): string {
  const business =
    context.pro?.merchants.find((one) => one.id === proposal.branch.merchant_id)?.business_name ?? proposal.branch.name;
  return tp("scope", { business, branch: proposal.branch.zone.name });
}

/** The product as F13's card shows it: each attribute stated, the condition proposed, the pack, and
 * the registration's row (`registration`: "Non enregistrée" while it waits). */
export function proposalCard(proposal: OwnProposal, registration: string | null, category?: string): ProposalCardView {
  const described = describedOf(proposal);
  return {
    title: described.product_name,
    line: [described.brand ?? described.grade, described.model].filter(Boolean).join(" · "),
    rows: [
      ...(category ? [{ label: tp("proposals.category"), value: category }] : []),
      ...(described.attributes ?? []).map((one) => ({ label: one.label, value: one.display })),
      {
        label: tp("proposals.rows.condition"),
        value: tp(`products.condition.${proposal.condition ?? "new"}`),
        testID: "proposal-condition",
      },
      { label: tp("catalog.pack"), value: capitalized(packWord(described.pack)) },
      ...(registration === null
        ? []
        : [{ label: tp("proposals.rows.registration"), value: registration, testID: "proposal-registration" }]),
    ],
  };
}

/** Studio's requests and the shop's answers, oldest first, with their times in branch time. */
export const exchangesOf = (proposal: OwnProposal, now: string): ExchangeView[] =>
  proposal.exchanges.map((one) => ({ kind: one.kind, message: one.message, at: whenOf(one.at, now) }));
