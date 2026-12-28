// A proposal's words, as M07's proposal screens and F02's pending card say them (slice 3b): the
// product's line ("Marque · Référence · Taille L · Coton"), its rows, its status, the branch it came
// from ("Maison Awa · Gounghin"), and Studio's exchanges with their times.
import type { Condition } from "../api/products.ts";
import { isPending, type OwnProposal, type OwnProposed } from "../api/proposals.ts";
import { tp } from "../copy/index.ts";
import type { PendingView, PhotoView } from "../screens/Products.tsx";
import type { ExchangeView, ProposalCardView, ProposalViewProps } from "../screens/Proposals.tsx";
import { conditionWord } from "./productWords.ts";
import { whenOf } from "../screens/Proposals.tsx";
import { capitalized, packWord } from "./catalogWords.ts";
import type { ProContextState } from "./context.tsx";
import { shopPlace } from "./place.ts";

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

/** Where a proposal Mes produits lists stands: waiting, refused, or approved and not added (one added
 * is among the products, one withdrawn isn't listed). */
const listedWord = (proposal: OwnProposal): string =>
  proposal.status === "accepted" || proposal.status === "matched"
    ? tp("proposals.approved.notRegistered")
    : tp(`proposals.status.${proposal.status}`);

/** A proposal in Mes produits' list, as its card shows it. */
export function pendingOf(proposal: OwnProposal): PendingView {
  const described = describedOf(proposal);
  return {
    id: proposal.id,
    title: described.product_name,
    line: proposedLine(described),
    status: listedWord(proposal),
    answered: !isPending(proposal),
  };
}

/** The branch a proposal came from, as the frames name a branch ("Maison Awa · Gounghin"). */
export function proposalPlace(context: ProContextState, proposal: OwnProposal): string {
  const business =
    context.pro?.merchants.find((one) => one.id === proposal.branch.merchant_id)?.business_name ?? proposal.branch.name;
  return tp("scope", { business, branch: shopPlace(proposal.branch, context.pro) });
}

/** The product as described, as F13's and F24's cards show it: its line under its name, then each
 * attribute stated, the condition proposed and the pack; no photo, as the catalog hasn't it yet. */
export function proposalCard(proposal: OwnProposal, category?: string): ProposalCardView {
  const described = describedOf(proposal);
  return {
    title: described.product_name,
    line: proposedLine(described),
    photo: null,
    rows: [
      ...(category ? [{ label: tp("proposals.category"), value: category }] : []),
      ...(described.attributes ?? []).map((one) => ({ label: one.label, value: one.display })),
      {
        label: tp("proposals.rows.condition"),
        value: tp(`products.condition.${proposal.condition ?? "new"}`),
        testID: "proposal-condition",
      },
      { label: tp("catalog.pack"), value: capitalized(packWord(described.pack)) },
    ],
  };
}

/** Studio's requests and the shop's answers, oldest first, with their times in branch time. */
export const exchangesOf = (proposal: OwnProposal, now: string): ExchangeView[] =>
  proposal.exchanges.map((one) => ({ kind: one.kind, message: one.message, at: whenOf(one.at, now) }));

/** The catalog's variant a proposal became: its card's words and its catalog photo (null: the
 * labelled missing-photo state). */
export type VariantShown = { title: string; line: string; photo: PhotoView };

/** The registration an approval made, as Mes produits holds it: its variant, its condition, and
 * whether the shop still has to say it's available (not once said, paused or removed). */
export type RegistrationShown = VariantShown & { condition: Condition; toSay: boolean };

/** What the person may do from the proposal's screen; each left out where they may not (T20). */
export type ProposalActions = {
  onProducts: () => void;
  onWithdraw?: (() => void) | undefined;
  onAgain?: (() => void) | undefined;
  onChoose?: (() => void) | undefined;
};

export type ProposalViewPart = Pick<
  ProposalViewProps,
  "testID" | "title" | "status" | "product" | "reason" | "foot" | "action" | "onWithdraw"
>;

/** F15 and the proposal's other states after F13 (handoff 4's part 6, F24 to F27), by status, as
 * `ProposalFlow` and the Lab show them: submitted with its withdrawal; refused with Studio's reason;
 * withdrawn; approved or matched and registered (`shown`: the registration as Mes produits holds it,
 * once read), or not (`became`: the catalog's variant, once read; its label until then) with the
 * first reason and the way to add it unless the role couldn't. Not for `needs_information` (F14). */
export function proposalViewOf(
  proposal: OwnProposal,
  shown: RegistrationShown | undefined,
  actions: ProposalActions,
  category?: string,
  became?: VariantShown,
): ProposalViewPart {
  const consent = proposal.consented_at !== undefined;
  const waiting = proposalCard(proposal, category);
  const again = actions.onAgain
    ? { label: tp("proposals.rejected.again"), onPress: actions.onAgain, testID: "proposal-again" }
    : undefined;
  if (proposal.status === "submitted" || proposal.status === "needs_information")
    return {
      testID: "proposal-view",
      title: tp("proposals.view.title"),
      status: { icon: "clock", title: tp("proposals.sent.status"), lines: [tp("proposals.sent.body")] },
      product: waiting,
      foot: tp(consent ? "proposals.consentGiven" : "proposals.consentNone"),
      onWithdraw: actions.onWithdraw,
    };
  if (proposal.status === "rejected")
    return {
      testID: "proposal-rejected",
      title: tp("proposals.rejected.title"),
      reason: proposal.reason,
      product: waiting,
      action: again,
    };
  if (proposal.status === "withdrawn")
    return {
      testID: "proposal-withdrawn",
      title: tp("proposals.withdrawn.title"),
      product: waiting,
      action: again,
    };
  const title = tp(proposal.status === "matched" ? "proposals.approved.matchedTitle" : "proposals.approved.title");
  const variant = proposal.variant;
  const registration = proposal.registration;
  if (registration?.outcome === "registered")
    return {
      testID: "proposal-registered",
      title,
      status: {
        icon: "check",
        title: tp("proposals.approved.registered"),
        lines: shown?.toSay ? [tp("proposals.approved.registeredBody")] : [],
      },
      product: {
        title: shown?.title ?? variant?.label ?? describedOf(proposal).product_name,
        line: [shown?.line, conditionWord(shown?.condition ?? proposal.condition ?? "new")].filter(Boolean).join(" · "),
        photo: shown?.photo,
        rows: [],
      },
      action: { label: tp("proposals.approved.see"), onPress: actions.onProducts, testID: "proposal-products" },
    };
  const reason = registration?.outcome === "not_registered" ? registration.reason : "no_consent";
  const condition = proposal.condition ?? "new";
  return {
    testID: "proposal-unregistered",
    title,
    status: {
      icon: "info",
      title: tp("proposals.approved.notRegistered"),
      // The condition proposed is refused, so the catalog takes the other alone.
      lines: [
        reason === "condition_not_allowed"
          ? tp(condition === "used" ? "proposals.approved.newOnly" : "proposals.approved.usedOnly")
          : tp(`proposals.approved.reasons.${reason}`),
      ],
    },
    product: {
      title: became?.title ?? variant?.label ?? describedOf(proposal).product_name,
      line: became?.line ?? (variant ? "" : proposedLine(describedOf(proposal))),
      photo: became?.photo,
      rows: [{ label: tp("proposals.rows.condition"), value: conditionWord(condition) }],
    },
    action:
      actions.onChoose && variant && reason !== "not_authorized"
        ? { label: tp("proposals.approved.choose"), onPress: actions.onChoose, testID: "proposal-choose" }
        : undefined,
  };
}
