// A missing product proposed from a branch, and its review (M07; cat §6.1, §6.2; FQ54; T20, T54,
// T64, T65, T71; docs/plans/stage-2-app-mes-produits.md, slice 3b), on the api lane's submissions v2
// (slice 2d part 1, PR #133):
// - a branch's proposals that Mes produits lists (`isListed`), from every page, kept for reading
//   offline; one proposal, read again for its screen;
// - three commands, each under one key held for every retry of the same action (T54), each naming
//   the branch the proposal came from in its body (T20): the proposal, with the shop's consent to
//   its registration on approval only when given (`register_if_approved`); the answer to Studio's
//   request, and the withdrawal, each with the version read in a quoted `If-Match`.
// Every answer is kept field by field as the app reads it (a whitelist, as src/api/products.ts
// `ownProduct`): a field the server adds later stays out of the cache, and so off the phone. A
// reference photo is private evidence for Studio (T71), and its address in an answer is signed and
// short-lived, so the app keeps its id alone and shows the labelled placeholder.
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCatalogProposal,
  isCatalogProposalPage,
  type ProposalAnswerBody,
  type ProposalBody,
  type ProposalCreateBody,
  type ProposalPageBody,
  type ProposalWithdrawalBody,
} from "./shapes.ts";

export type ProposalStatus = "submitted" | "needs_information" | "accepted" | "matched" | "rejected" | "withdrawn";

/** Waiting for Studio, or for the shop's answer: it grants nothing yet (T65), and may be withdrawn. */
export const isPending = (proposal: { status: ProposalStatus }) =>
  proposal.status === "submitted" || proposal.status === "needs_information";

/** How long Mes produits still lists a proposal answered without joining the shop's products. */
const ANSWER_LISTED_MS = 30 * 24 * 60 * 60 * 1000;

/** The proposals Mes produits lists (cat §5.1, §6.1, §15): those waiting, and for 30 days after Studio's
 * answer (by `now`, the server's time in the answer that lists them, T1), those that put nothing in the
 * shop: refused, or approved and not added. One added is among the shop's products; one withdrawn, the
 * shop knows of. */
function isListed(proposal: Pick<OwnProposal, "status" | "decided_at" | "registration">, now: string | null): boolean {
  if (isPending(proposal)) return true;
  if (proposal.status === "withdrawn" || proposal.registration?.outcome === "registered") return false;
  if (now === null || proposal.decided_at === undefined) return true;
  return Date.parse(now) - Date.parse(proposal.decided_at) < ANSWER_LISTED_MS;
}

export type SizeUnit = "g" | "kg" | "ml" | "l";

/** An attribute the shop stated, as the server wrote it back ("Taille", "L"). */
export type OwnStated = {
  type: "choice" | "number" | "boolean";
  key: string;
  label: string;
  display: string;
  value: string | number | boolean;
};

/** A product as the shop described it. */
export type OwnProposed = {
  category_id: string;
  product_name: string;
  brand?: string | undefined;
  grade?: string | undefined;
  model?: string | undefined;
  gtin?: string | undefined;
  pack: { count: number; container?: string; size?: { value: number; unit: SizeUnit } };
  specs: { key: string; label: string; value: string }[];
  attributes?: OwnStated[] | undefined;
};

/** Studio's request for information, or the shop's answer: its words and its time. */
export type OwnExchange = { kind: "request" | "answer"; message: string; at: string };

export type NotRegisteredReason = "no_consent" | "not_as_described" | "condition_not_allowed" | "not_authorized";

/** What an approval or a match did at the branch, as the server found it after its locks. */
export type OwnRegistration =
  { outcome: "registered"; branch_product_id: string } | { outcome: "not_registered"; reason: NotRegisteredReason };

/** A proposal as the app keeps it. */
export type OwnProposal = {
  id: string;
  branch: { id: string; merchant_id: string; name: string; zone: { id: string; name: string } };
  proposed: OwnProposed;
  /** The reference photos by id alone. */
  photos: { id: string }[];
  status: ProposalStatus;
  variant?: { id: string; label: string } | undefined;
  /** Studio's reason, with a refusal only. */
  reason?: string | undefined;
  created_at: string;
  decided_at?: string | undefined;
  /** Sent back in `If-Match` to answer or withdraw; always there since slice 2d. */
  version?: number | undefined;
  condition?: "new" | "used" | undefined;
  /** When the shop consented to its registration on approval; absent without consent. */
  consented_at?: string | undefined;
  /** Studio's requests and the shop's answers, oldest first. */
  exchanges: OwnExchange[];
  /** The product as the shop's latest answer corrected it. */
  current?: OwnProposed | undefined;
  registration?: OwnRegistration | undefined;
};

type ProposedBody = ProposalBody["proposed"];

function ownProposed(proposed: ProposedBody): OwnProposed {
  const pack = proposed.pack;
  return {
    category_id: proposed.category_id,
    product_name: proposed.product_name,
    ...(proposed.brand === undefined ? {} : { brand: proposed.brand }),
    ...(proposed.grade === undefined ? {} : { grade: proposed.grade }),
    ...(proposed.model === undefined ? {} : { model: proposed.model }),
    ...(proposed.gtin === undefined ? {} : { gtin: proposed.gtin }),
    pack: {
      count: pack.count,
      ...(pack.container === undefined ? {} : { container: pack.container }),
      ...(pack.size === undefined ? {} : { size: { value: pack.size.value, unit: pack.size.unit } }),
    },
    specs: proposed.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })),
    ...(proposed.attributes === undefined
      ? {}
      : {
          attributes: proposed.attributes.map((one) => ({
            type: one.type,
            key: one.key,
            label: one.label,
            display: one.display,
            value: one.value,
          })),
        }),
  };
}

/** The answer's proposal, field by field as the app reads it. An exchange's corrected product
 * isn't kept: the app sends none (slice 3b) and shows `current`. */
function ownProposal(proposal: ProposalBody): OwnProposal {
  const { branch, registration } = proposal;
  return {
    id: proposal.id,
    branch: {
      id: branch.id,
      merchant_id: branch.merchant_id,
      name: branch.name,
      zone: { id: branch.zone.id, name: branch.zone.name },
    },
    proposed: ownProposed(proposal.proposed),
    photos: proposal.photos.map((photo) => ({ id: photo.id })),
    status: proposal.status,
    ...(proposal.variant === undefined ? {} : { variant: { id: proposal.variant.id, label: proposal.variant.label } }),
    ...(proposal.reason === undefined ? {} : { reason: proposal.reason }),
    created_at: proposal.created_at,
    ...(proposal.decided_at === undefined ? {} : { decided_at: proposal.decided_at }),
    ...(proposal.version === undefined ? {} : { version: proposal.version }),
    ...(proposal.condition === undefined ? {} : { condition: proposal.condition }),
    ...(proposal.consented_at === undefined ? {} : { consented_at: proposal.consented_at }),
    exchanges: (proposal.exchanges ?? []).map((one) => ({ kind: one.kind, message: one.message, at: one.at })),
    ...(proposal.current === undefined ? {} : { current: ownProposed(proposal.current) }),
    ...(registration === undefined
      ? {}
      : {
          registration:
            registration.outcome === "registered"
              ? { outcome: "registered" as const, branch_product_id: registration.branch_product_id }
              : { outcome: "not_registered" as const, reason: registration.reason },
        }),
  };
}

/** The most pages read of one list: 250 proposals, beyond what a pilot shop makes. */
const MOST_PAGES = 5;

/** The proposals Mes produits lists, as its list keeps them: all the phone keeps of them (T14). One
 * answered stands without Studio's reason and the exchanges, which its own read gives. */
export const listedOf = (proposals: readonly OwnProposal[], now: string | null): OwnProposal[] =>
  proposals
    .filter((one) => isListed(one, now))
    .map((one) => (isPending(one) ? one : { ...one, reason: undefined, exchanges: [] }));

/** `GET /v1/merchants/{id}/catalog-proposals` for one branch, newest first, keeping those Mes produits
 * lists (`listedOf`). */
export const branchProposalsQuery =
  (send: Send, merchantId: string, branchId: string) => async (): Promise<Fetched<{ items: OwnProposal[] }>> => {
    const items: OwnProposal[] = [];
    let cursor: string | undefined;
    let at: string | null = null;
    for (let page = 0; page < MOST_PAGES; page += 1) {
      const answer: Fetched<ProposalPageBody> = await fetched(
        send,
        {
          method: "GET",
          path: "/v1/merchants/{merchant_id}/catalog-proposals",
          params: { merchant_id: merchantId },
          query: { limit: 50, branch_id: branchId, ...(cursor ? { cursor } : {}) },
        },
        isCatalogProposalPage,
      );
      // Another merchant's proposal, or another branch's, is taken as no answer (T20).
      const elsewhere = answer.data.items.some(
        (one) => one.branch.merchant_id !== merchantId || one.branch.id !== branchId,
      );
      if (elsewhere) throw new FailureError({ kind: "unavailable" });
      at ??= answer.at;
      items.push(...answer.data.items.map(ownProposal));
      cursor = answer.data.next_cursor;
      if (!cursor) break;
    }
    return { data: { items: listedOf(items, at) }, at };
  };

/** `GET /v1/catalog/proposals/{id}`: one proposal, read again for its screen. */
export const proposalQuery = (send: Send, proposalId: string) => async (): Promise<Fetched<OwnProposal>> => {
  const answer: Fetched<ProposalBody> = await fetched(
    send,
    { method: "GET", path: "/v1/catalog/proposals/{proposal_id}", params: { proposal_id: proposalId } },
    isCatalogProposal,
  );
  if (answer.data.id !== proposalId) throw new FailureError({ kind: "unavailable" });
  return { data: ownProposal(answer.data), at: answer.at };
};

/** An attribute as the shop states it, keyed by the category's latest published schema. */
export type StatedInput =
  | { type: "choice"; key: string; value: string }
  | { type: "number"; key: string; value: number }
  | { type: "boolean"; key: string; value: boolean };

export type ProposedInput = {
  category_id: string;
  product_name: string;
  brand?: string;
  model?: string;
  pack: { count: number; container?: string; size?: { value: number; unit: SizeUnit } };
  specs: { key: string; label: string; value: string }[];
  attributes?: StatedInput[];
};

/** What a shop proposes, from one of its branches (M07 / Produit proposé). */
export type ProposalCreate = {
  branch_id: string;
  proposed: ProposedInput;
  condition: "new" | "used";
  /** The shop's consent, sent only when given (cat §6.2; FQ54). */
  register_if_approved?: true;
  photo_upload_ids?: string[];
};

/** `POST /v1/catalog/proposals`, idempotent. */
export async function proposeProduct(send: Send, key: string, body: ProposalCreate): Promise<Fetched<OwnProposal>> {
  const sent: ProposalCreateBody = body;
  const answer: Fetched<ProposalBody> = await fetched(
    send,
    { method: "POST", path: "/v1/catalog/proposals", body: sent, headers: commandHeaders(key) },
    isCatalogProposal,
  );
  return { data: ownProposal(answer.data), at: answer.at };
}

/** The shop's answer to Studio's request: its words, and one more reference photo if chosen. */
export type ProposalAnswer = { branch_id: string; message: string; photo_upload_ids?: string[] };

/** An answer about another proposal than the one sent for is taken as no answer. */
async function proposalCommand(
  send: Send,
  proposalId: string,
  path: string,
  key: string,
  version: number,
  body: unknown,
): Promise<Fetched<OwnProposal>> {
  const answer: Fetched<ProposalBody> = await fetched(
    send,
    { method: "POST", path, params: { proposal_id: proposalId }, body, headers: commandHeaders(key, version) },
    isCatalogProposal,
  );
  if (answer.data.id !== proposalId) throw new FailureError({ kind: "unavailable" });
  return { data: ownProposal(answer.data), at: answer.at };
}

/** `POST /v1/catalog/proposals/{id}/answers`, idempotent and versioned. */
export function answerProposal(send: Send, key: string, proposalId: string, version: number, body: ProposalAnswer) {
  const sent: ProposalAnswerBody = body;
  return proposalCommand(send, proposalId, "/v1/catalog/proposals/{proposal_id}/answers", key, version, sent);
}

/** `POST /v1/catalog/proposals/{id}/withdrawal`, idempotent and versioned. */
export function withdrawProposal(send: Send, key: string, proposalId: string, version: number, branchId: string) {
  const sent: ProposalWithdrawalBody = { branch_id: branchId };
  return proposalCommand(send, proposalId, "/v1/catalog/proposals/{proposal_id}/withdrawal", key, version, sent);
}
