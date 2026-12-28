// The simulated partner beside a test server and its worker (docs/plans/stage-6-partner-page.md, stage-6-admit.md): the
// page where a buyer pays for their place, what the partner then says of it, and the worker that asks and hears. Its books
// are the file's own (../money/simulated-books.ts).
import { randomBytes } from "node:crypto";
import {
  fakeEmbedding,
  type PartnerAdapter,
  simulatedAdapter,
  type SimulatedPartner,
  simulatedPartner,
  simulatedPlays,
  type SimulatedPlays,
  workOnce,
} from "@monbro/api/testing";
import type { Person } from "../counter/counter.ts";
import { call } from "../geography/places.ts";
import type { Json, Kit } from "../identity/kit.ts";
import { answered } from "./planning.ts";

const HOME = "https://partner.example";
/** What a page's address holds. */
export const tokenOf = (address: unknown): string => String(address).replace(`${HOME}/simulation/paiement/`, "");

export class Paying {
  readonly kit: Kit;
  /** The one its server knows: a test may change what it answers, until the next `reset`. */
  readonly partner: PartnerAdapter;
  readonly theirs: SimulatedPartner;
  /** What it does without us, and how it's told to answer. */
  readonly plays: SimulatedPlays;
  readonly adapter: PartnerAdapter;

  constructor(kit: Kit, partner: PartnerAdapter) {
    const signingKey = randomBytes(32);
    this.kit = kit;
    this.partner = partner;
    this.theirs = simulatedPartner({ sql: kit.sql, clock: kit.clock, signingKey, pages: HOME });
    this.plays = simulatedPlays({ sql: kit.sql, clock: kit.clock });
    this.adapter = simulatedAdapter(this.theirs, signingKey);
    this.reset();
  }
  reset(): void {
    Object.assign(this.partner, this.adapter);
  }

  private async turn(): Promise<Json | null> {
    const { sql, clock, storage } = this.kit;
    const lines: string[] = [];
    const deps = { sql, clock, storage, embedding: fakeEmbedding(), partner: this.partner };
    const did = await workOnce(deps, { log: { write: (line) => void lines.push(line) } });
    const line = JSON.parse(lines[0] ?? "{}") as Json;
    if (lines.join("").includes('"failure"')) throw new Error(`paying: the worker failed: ${lines.join("")}`);
    return did === "idle" ? null : line;
  }
  /** The worker takes this payment's turn before any other job: what it did, as its log line says. */
  worked(paymentId: string): Promise<unknown> {
    return this.works("payment.follow", paymentId);
  }
  /** The worker takes the queued job of `kind` about `subjectId` before any other: what it did, as its log line says. */
  async works(kind: string, subjectId: string): Promise<unknown> {
    const taken = await this.kit.sql`
      UPDATE app.job SET run_at = '2020-01-01T00:00:00Z'
      WHERE kind = ${kind} AND subject_id = ${subjectId} AND state = 'queued'`;
    if (taken.count !== 1) throw new Error(`paying: no ${kind} is queued`);
    const line = await this.turn();
    if (line?.["kind"] !== kind) throw new Error(`paying: the worker did ${JSON.stringify(line)}`);
    return line["outcome"];
  }
  /** The messages the partner has to send now reach our route, and the worker hears them. */
  async heard(): Promise<number> {
    let sent = 0;
    await this.theirs.sendDue(async ({ headers, body }) => {
      const answer = await this.kit.app.inject({
        ...{ method: "POST", url: "/v1/provider-events/simulated", headers: headers as Record<string, string> },
        payload: Buffer.from(body).toString("utf8"),
      });
      sent += 1;
      return answer.statusCode === 204;
    }, 100);
    for (let jobs = 0; jobs < 100; jobs += 1) if ((await this.turn()) === null) return sent;
    throw new Error("paying: the worker never came to rest");
  }

  async payment(paymentId: string, who: Person): Promise<Json> {
    return answered(await call(this.kit, "GET", `/v1/payment-attempts/${paymentId}`, who.access));
  }
  /** `who` answers on the partner's page, which the worker asks for first. */
  async answers(paymentId: string, who: Person, how: "paid" | "refused" = "paid"): Promise<void> {
    await this.worked(paymentId);
    const token = tokenOf((await this.payment(paymentId, who))["pay_url"]);
    const page = await this.theirs.decide(token, how);
    if (page?.state !== how) throw new Error(`paying: the page is ${String(page?.state)}`);
  }
}
