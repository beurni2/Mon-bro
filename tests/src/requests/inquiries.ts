// Prices asked for, for the tests (docs/plans/stage-3-inquiries.md): what a buyer sends and reads, and what a
// shop answers, through the API, on ../pro/daily-prices.ts's packs and shops.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { keyed, made, type Counter, type Who } from "../counter/counter.ts";
import { call } from "../geography/places.ts";
import type { Json } from "../identity/kit.ts";
import type { Shop } from "../pro/shops.ts";

const read = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 200) throw new Error(`inquiries: the read answered ${answer.body}`);
  return answer.json<Json>();
};

export class Inquiries {
  readonly counter: Counter;

  constructor(counter: Counter) {
    this.counter = counter;
  }

  // ---- The buyer.

  count(who: Who, pack: string, ...zones: readonly string[]): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "POST", "/v1/price-inquiry-counts", who?.access, {
      payload: { variant_id: pack, zone_ids: zones },
    });
  }

  ask(
    who: Who,
    pack: string,
    zones: readonly string[],
    key: string | null = randomUUID(),
  ): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "POST", "/v1/price-inquiries", who?.access, {
      payload: { variant_id: pack, zone_ids: zones },
      headers: keyed(key),
    });
  }

  /** `who` asks for the pack's price in these zones; the question. */
  async asked(who: Who, pack: string, ...zones: readonly string[]): Promise<Json> {
    return made(await this.ask(who, pack, zones));
  }

  get(who: Who, inquiryId: unknown): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "GET", `/v1/price-inquiries/${String(inquiryId)}`, who?.access);
  }

  async read(who: Who, inquiryId: unknown): Promise<Json> {
    return read(await this.get(who, inquiryId));
  }

  /** The prices `who` asked for (B08 / Prix demandés). */
  mine(who: Who, query = ""): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "GET", `/v1/me/price-inquiries${query}`, who?.access);
  }

  async list(who: Who, query = ""): Promise<Json> {
    return read(await this.mine(who, query));
  }

  // ---- The shop.

  toBranch(who: Who, branchId: string, query = ""): Promise<LightMyRequestResponse> {
    return call(this.counter.kit, "GET", `/v1/branches/${branchId}/price-inquiries${query}`, who?.access);
  }

  /** The packs whose price is asked of the shop, as its owner reads them (M09). */
  async rows(at: Shop, query = ""): Promise<Json> {
    return read(await this.toBranch(at.owner, at.branchId, query));
  }

  answer(
    who: Who,
    branchId: string,
    inquiryId: unknown,
    amount: number,
    version = 0,
    key: string | null = randomUUID(),
  ): Promise<LightMyRequestResponse> {
    return call(
      this.counter.kit,
      "POST",
      `/v1/branches/${branchId}/price-inquiries/${String(inquiryId)}/answers`,
      who?.access,
      { payload: { amount_xof: amount, expected_version: version }, headers: keyed(key) },
    );
  }

  /** The shop's owner answers the question; the answer. */
  async answered(at: Shop, inquiryId: unknown, amount: number, version = 0): Promise<Json> {
    return made(await this.answer(at.owner, at.branchId, inquiryId, amount, version))["answer"] as Json;
  }

  withdraw(
    who: Who,
    branchId: string,
    answerId: unknown,
    version: number | null,
    key: string | null = randomUUID(),
  ): Promise<LightMyRequestResponse> {
    return call(
      this.counter.kit,
      "POST",
      `/v1/branches/${branchId}/price-answers/${String(answerId)}/withdrawal`,
      who?.access,
      { headers: { ...keyed(key), ...(version === null ? {} : { "if-match": `"${String(version)}"` }) } },
    );
  }

  /** The shop's owner takes the answer back; the answer. */
  async withdrawn(at: Shop, answer: Json): Promise<Json> {
    return made(await this.withdraw(at.owner, at.branchId, answer["id"], answer["version"] as number))[
      "answer"
    ] as Json;
  }
}
