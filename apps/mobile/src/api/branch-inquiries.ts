// Stage 3, slice 6 (M09, a shop answers « Demander le prix »; spec §6; T10, T11, A07;
// docs/plans/stage-3-answer-price.md): the prices asked of the active branch, one row a pack however many
// buyers ask; the answer to one of them, for them alone; and that answer taken back. It publishes nothing:
// a price for everyone is M08's confirmation (src/api/prices.ts), a second command.
// A buyer here is an id to answer and the times they gave, never a name or a number (T8). Every field is kept by
// name (T9), and none of it is ever kept on the phone (src/api/keys.ts).
import { commandHeaders } from "./commands.ts";
import { ownPrice, type OwnPrice } from "./prices.ts";
import { ownCard, type OwnCard } from "./products.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isBranchPriceInquiryPage,
  isPriceAnswerResult,
  type BranchPriceInquiryPageBody,
  type PriceAnswerCreateBody,
  type PriceAnswerResultBody,
} from "./shapes.ts";

/** The branch's answer to one buyer. */
export type GivenAnswer = {
  id: string;
  version: number;
  /** False once taken back. */
  held: boolean;
  amount: number;
  /** Its last instant: from then on the buyer no longer reads it (T2). */
  expiresAt: string;
};

/** A buyer who asks: what the answer names, when they asked, and until when they may be answered. */
export type Asker = { id: string; askedAt: string; expiresAt: string; answer?: GivenAnswer };

/** A pack whose price is asked for. */
export type AskedPack = {
  variant: OwnCard;
  askers: Asker[];
  /** How many ask, those past the row's first fifty included; and how many of these others wait. */
  count: number;
  moreWaiting: number;
  /** The branch's own line for the pack, as M08 lists it: what publishing would confirm. */
  price: OwnPrice;
};

/** `serverTime`: the server's time of the answer (T1). */
export type AskedPacks = { items: AskedPack[]; serverTime: string };

type AnswerBody = PriceAnswerResultBody["answer"];
const givenAnswer = (body: AnswerBody): GivenAnswer => ({
  id: body.id,
  version: body.version,
  held: body.state === "held",
  amount: body.amount_xof,
  expiresAt: body.expires_at,
});

const askedPack = (row: BranchPriceInquiryPageBody["items"][number]): AskedPack => ({
  variant: ownCard(row.variant),
  askers: row.askers.map((one) => ({
    id: one.inquiry_id,
    askedAt: one.asked_at,
    expiresAt: one.expires_at,
    ...(one.answer === undefined ? {} : { answer: givenAnswer(one.answer) }),
  })),
  count: row.asker_count,
  moreWaiting: Math.max(0, row.waiting - row.askers.filter((one) => one.answer?.state !== "held").length),
  price: ownPrice(row.price),
});

async function page(send: Send, branchId: string, query: Record<string, string | number>) {
  const answer: Fetched<BranchPriceInquiryPageBody> = await fetched(
    send,
    {
      method: "GET",
      path: "/v1/branches/{branch_id}/price-inquiries",
      params: { branch_id: branchId },
      query,
    },
    isBranchPriceInquiryPage,
  );
  // Another branch's list is never shown as this one's (T20).
  if (answer.data.branch.id !== branchId) throw new FailureError({ kind: "unavailable" });
  return answer;
}

/** The most pages read in one go: a row a pack, of the few dozen followed. */
const MOST_PAGES = 5;

/** `GET /v1/branches/{branch_id}/price-inquiries`: every pack asked for, in the server's order (those with
 * a buyer waiting first). */
export const askedPacksQuery = (send: Send, branchId: string) => async (): Promise<Fetched<AskedPacks>> => {
  const items: AskedPack[] = [];
  let first: Fetched<BranchPriceInquiryPageBody> | null = null;
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    const answer = await page(send, branchId, { limit: 100, ...(cursor ? { cursor } : {}) });
    first ??= answer;
    items.push(...answer.data.items.map(askedPack));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  if (first === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items, serverTime: first.data.server_time }, at: first.at };
};

/** The same for one pack, behind its row; `pack` null once nobody asks this branch for it. */
export const askedPackQuery =
  (send: Send, branchId: string, variantId: string) =>
  async (): Promise<Fetched<{ pack: AskedPack | null; serverTime: string }>> => {
    const { data, at } = await page(send, branchId, { variant_id: variantId, limit: 1 });
    const one = data.items.find((row) => row.variant.id === variantId);
    return { data: { pack: one ? askedPack(one) : null, serverTime: data.server_time }, at };
  };

/** `POST …/price-inquiries/{inquiry_id}/answers`, idempotent: the price for one buyer alone, for 24 hours
 * from the server's time (T1, T11; FQ110). `version`: the branch's answer as read, 0 when it gave none. */
export async function answerAsker(
  send: Send,
  key: string,
  branchId: string,
  inquiryId: string,
  amount: number,
  version: number,
): Promise<GivenAnswer> {
  const { data }: Fetched<PriceAnswerResultBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/price-inquiries/{inquiry_id}/answers",
      params: { branch_id: branchId, inquiry_id: inquiryId },
      body: { amount_xof: amount, expected_version: version } satisfies PriceAnswerCreateBody,
      headers: commandHeaders(key),
    },
    isPriceAnswerResult,
  );
  return givenAnswer(data.answer);
}

/** `POST …/price-answers/{answer_id}/withdrawal`, idempotent, at the version read: the buyer no longer
 * reads it. */
export async function takeBackAnswer(
  send: Send,
  key: string,
  branchId: string,
  answer: Pick<GivenAnswer, "id" | "version">,
): Promise<GivenAnswer> {
  const { data }: Fetched<PriceAnswerResultBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/price-answers/{answer_id}/withdrawal",
      params: { branch_id: branchId, answer_id: answer.id },
      headers: commandHeaders(key, answer.version),
    },
    isPriceAnswerResult,
  );
  return givenAnswer(data.answer);
}
