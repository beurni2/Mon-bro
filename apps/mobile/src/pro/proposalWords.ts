// A proposal's words, as M07's proposal screens and F02's pending card say them (slice 3b): the
// product's line ("Marque · Référence · Taille L · Coton"), its rows, its status, the branch it came
// from ("Maison Awa · Gounghin"), and Studio's exchanges with their times.
import type { Availability, Condition, RegistrationState } from "../api/products.ts";
import type { OwnProposal, OwnProposed } from "../api/proposals.ts";
import { tp } from "../copy/index.ts";
import type { PendingView, PhotoView } from "../screens/Products.tsx";
import type { ExchangeView, ProposalCardView, ProposalViewProps } from "../screens/Proposals.tsx";
import { availabilityWord, conditionWord, stateWord } from "./productWords.ts";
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
    photo: proposal.photos.length > 0,
  };
}

/** The branch a proposal came from, as the frames name a branch ("Maison Awa · Gounghin"). */
export function proposalPlace(context: ProContextState, proposal: OwnProposal): string {
  const business =
    context.pro?.merchants.find((one) => one.id === proposal.branch.merchant_id)?.business_name ?? proposal.branch.name;
  return tp("scope", { business, branch: proposal.branch.zone.name });
}

/** The product as described, as F13's and F24's cards show it: its line under its name, then each
 * attribute stated, the condition proposed, the pack, and the registration's row (`registration`:
 * "Non enregistrée" while it waits); no photo, as the catalog hasn't it yet. */
export function proposalCard(proposal: OwnProposal, registration: string | null, category?: string): ProposalCardView {
  const described = describedOf(proposal);
  return {
    title: described.product_name,
    line: proposedLine(described),
    photo: null,
    photoKind: null,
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

/** The catalog's variant a proposal became: its card's words and its catalog photo (null: the
 * labelled missing-photo state). */
export type VariantShown = { title: string; line: string; photo: PhotoView };

/** The registration an approval made, as Mes produits holds it: its variant and its state. */
export type RegistrationShown = VariantShown & {
  condition: Condition;
  state: RegistrationState;
  availability: Availability;
};

/** What the person may do from the proposal's screen; each left out where they may not (T20). */
export type ProposalActions = {
  onProducts: () => void;
  onWithdraw?: (() => void) | undefined;
  onAgain?: (() => void) | undefined;
  onChoose?: (() => void) | undefined;
};

export type ProposalViewPart = Pick<
  ProposalViewProps,
  "testID" | "title" | "status" | "undecided" | "product" | "reason" | "foot" | "action" | "onWithdraw"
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
  const waiting = proposalCard(proposal, tp("proposals.rows.notRegistered"), category);
  const again = actions.onAgain
    ? { label: tp("proposals.rejected.again"), onPress: actions.onAgain, testID: "proposal-again" }
    : undefined;
  if (proposal.status === "submitted" || proposal.status === "needs_information")
    return {
      testID: "proposal-view",
      title: tp("proposals.view.title"),
      status: { icon: "clock", title: tp("proposals.sent.status"), lines: [tp("proposals.sent.body")] },
      undecided: true,
      product: waiting,
      foot: tp(consent ? "proposals.consentGiven" : "proposals.consentNone"),
      onWithdraw: actions.onWithdraw,
    };
  if (proposal.status === "rejected")
    return {
      testID: "proposal-rejected",
      title: tp("proposals.rejected.title"),
      status: { icon: "info", title: tp("proposals.rejected.status"), lines: [tp("proposals.rejected.none")] },
      reason: proposal.reason,
      product: waiting,
      foot: consent ? tp("proposals.consentGiven") : undefined,
      action: again,
    };
  if (proposal.status === "withdrawn")
    return {
      testID: "proposal-withdrawn",
      title: tp("proposals.withdrawn.title"),
      status: { icon: "info", title: tp("proposals.withdrawn.status"), lines: [tp("proposals.withdrawn.body")] },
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
        lines: [tp("proposals.approved.registeredBody")],
      },
      product: {
        title: shown?.title ?? variant?.label ?? describedOf(proposal).product_name,
        line: shown?.line ?? "",
        photo: shown?.photo,
        photoKind: "exact",
        rows: [
          {
            label: tp("proposals.rows.sold"),
            value: conditionWord(shown?.condition ?? proposal.condition ?? "new"),
            testID: "proposal-condition",
          },
          ...(shown
            ? [
                { label: tp("proposals.rows.state"), value: stateWord(shown.state), testID: "proposal-state" },
                {
                  label: tp("proposals.rows.availability"),
                  value: availabilityWord(shown.availability),
                  testID: "proposal-availability",
                },
              ]
            : []),
        ],
      },
      foot: tp("proposals.approved.manage"),
      action: { label: tp("proposals.approved.see"), onPress: actions.onProducts, testID: "proposal-products" },
    };
  const reason = registration?.outcome === "not_registered" ? registration.reason : "no_consent";
  return {
    testID: "proposal-unregistered",
    title,
    status: {
      icon: "info",
      title: tp("proposals.approved.notRegistered"),
      lines: [tp(`proposals.approved.reasons.${reason}`)],
    },
    product: {
      title: became?.title ?? variant?.label ?? describedOf(proposal).product_name,
      line: became?.line ?? (variant ? "" : proposedLine(describedOf(proposal))),
      photo: became?.photo,
      photoKind: "exact",
      rows: [{ label: tp("proposals.rows.condition"), value: conditionWord(proposal.condition ?? "new") }],
    },
    action:
      actions.onChoose && variant && reason !== "not_authorized"
        ? { label: tp("proposals.approved.choose"), onPress: actions.onChoose, testID: "proposal-choose" }
        : undefined,
  };
}
