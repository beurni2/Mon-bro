// Sample buyers of a Plan d'offre, on `dev` alone (docs/plans/stage-6-sample-buyers.md; ADR-076; T13, T34, T44): thirty
// people don't try the app together, and a price only steps down as they join. They're accounts named as samples, with no
// number, so nobody signs in as one. Each joins, pays and leaves as the app does, by the API's own routes, served here for
// them alone: whatever refuses a buyer refuses them. Nothing here says what became of a payment: `dev`'s worker asks the
// simulated partner, its page is answered as a buyer would, and the partner's word gives the place.

import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import { fakeEmbedding } from "../ai/embedding.ts";
import { fakeLanguage } from "../ai/language.ts";
import { fakeSpeech } from "../ai/speech.ts";
import { buildApp } from "../app.ts";
import type { AuthConfig } from "../auth/config.ts";
import { openSession, signOut } from "../auth/sessions.ts";
import type { Deps } from "../deps.ts";
import { simulatedAdapter } from "../money/simulated-adapter.ts";
import { PAGE_PATH, simulatedPartner } from "../money/simulated-partner.ts";
import type { StorageAdapter } from "../storage/supabase.ts";
import type { Clock } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";

type Tx = postgres.TransactionSql;
type Json = Readonly<Record<string, unknown>>;

/** What a buyer does on the partner's page; `nothing` leaves the place to its five minutes. */
export const ANSWERS = ["paid", "refused", "nothing"] as const;
export type Answered = (typeof ANSWERS)[number];

/** How many there are at most: more than any plan of the tries has places. */
export const MOST_SAMPLES = 60;
/** How many join before their pages are answered: well inside the five minutes a place is held. */
const TOGETHER = 10;
/**
 * How many looks at what the worker did before giving up, a second apart: a payment refused is asked about again for three
 * minutes before it counts as failed (spec §15).
 */
const LOOKS = 300;

/** Why one of them can't, in words the script may print. */
export class SampleRefused extends Error {}

export interface SampleDeps {
  readonly sql: Deps["sql"];
  readonly clock: Clock;
  /** Waits a second for `dev`'s worker. */
  readonly pause: () => Promise<void>;
}

/** Nothing they do reads or writes a file, or sends a code; a plan's page has its photo's address, which isn't used. */
const none = (): never => {
  throw new Error("sample buyers: neither files nor codes here");
};
const noStorage: StorageAdapter = {
  signUpload: none,
  signReads: none,
  read: none,
  put: none,
  remove: none,
  publicUrl: () => "https://photos.invalid",
};

/** Their accounts' ids. */
const samples = Array.from({ length: MOST_SAMPLES }, (_, at) => `usr_sample_buyer_${String(at + 1).padStart(2, "0")}`);

export class SampleBuyers {
  private readonly deps: SampleDeps;
  private readonly served: Deps;
  private readonly app: FastifyInstance;
  private readonly partner: ReturnType<typeof simulatedPartner>;
  /** This run's own, as a phone's is: its sessions are found by it. */
  private readonly installation = randomUUID();

  /** Only with `dev`'s simulated partner there, which the caller has looked at (T44). */
  constructor(deps: SampleDeps & { readonly sql: postgres.Sql }) {
    const { sql, clock } = deps;
    // Keys of this run alone: the sessions it opens mean nothing to `dev`'s own server, nor theirs to it.
    const key = () => randomBytes(32);
    const auth: AuthConfig = { sessionKey: key(), totpKey: key(), pickupKey: key(), testCodes: new Map() };
    const signingKey = key();
    this.deps = deps;
    this.partner = simulatedPartner({ sql, clock, signingKey });
    this.served = {
      ...{ sql, healthSql: sql, clock, auth, environment: "dev", storage: noStorage },
      sms: { codeFor: none, send: none },
      ...{ language: fakeLanguage(), embedding: fakeEmbedding(), speech: fakeSpeech() },
      partner: simulatedAdapter(this.partner, signingKey),
    };
    this.app = buildApp(this.served, { logLevel: "silent" });
  }
  close(): Promise<void> {
    return this.app.close();
  }

  /** Where the plan stands, as anyone reads it: this is printed on a public page (T9, A14). */
  async standing(planId: string): Promise<string> {
    const answer = await this.app.inject({ method: "GET", url: `/v1/campaigns/${encodeURIComponent(planId)}` });
    if (answer.statusCode !== 200)
      throw new SampleRefused(
        answer.statusCode === 404 ? "nobody can read a plan of that id" : `HTTP ${String(answer.statusCode)}`,
      );
    const plan = answer.json<PublicPlan>();
    return [
      plan.state,
      `${String(plan.confirmed)} of ${String(plan.places)} paid`,
      ...(plan.full_for_now ? ["full for now"] : []),
      ...(plan.suspended ? ["takes nobody new"] : []),
      ...(plan.provisional_xof === undefined ? [] : [`${String(plan.provisional_xof)} F CFA for now`]),
      ...(plan.final_xof === undefined ? [] : [`${String(plan.final_xof)} F CFA, final`]),
    ].join(", ");
  }

  /** Does `what` signed in as `userId`, for as long as it takes. */
  private async as<T>(userId: string, what: (post: Post) => Promise<T>): Promise<T> {
    const { sql, clock } = this.deps;
    const token = await sql.begin(async (tx) => {
      const its = await openSession(tx, this.served, userId, "app", this.installation, await clock.sample(tx));
      return its.accessToken;
    });
    try {
      return await what(async (path, payload) => {
        const answer = await this.app.inject({
          method: "POST",
          url: path,
          headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID() },
          ...(payload === undefined ? {} : { payload }),
        });
        // A failure of the server's own says nothing more than its status.
        if (answer.statusCode >= 500) return { refused: `HTTP ${String(answer.statusCode)}` };
        const body = answer.json<Json>();
        return answer.statusCode < 300 ? { ok: body } : { refused: String(body["code"]) };
      });
    } finally {
      const [session] = await sql.begin(
        (tx) => tx<{ id: string }[]>`
          SELECT id FROM app.session
          WHERE user_id = ${userId} AND installation_id = ${this.installation} AND revoked_at IS NULL`,
      );
      if (session !== undefined) await signOut(this.served, session.id);
    }
  }

  /**
   * The next `count` that have no place in the plan nor a payment for it that isn't settled join it, ten at a time, and
   * answer the partner's page. The first that's refused stops the rest: those before it keep their place.
   */
  async join(planId: string, count: number, answered: Answered, say: (line: string) => void): Promise<void> {
    const { sql, clock } = this.deps;
    const ready = await sql.begin(async (tx) => {
      const taken = await tx<{ user_id: string }[]>`
        SELECT r.user_id FROM app.participation r JOIN app.payment p ON p.order_id = r.order_id
        WHERE r.campaign_id = ${planId} AND r.user_id = ANY(${samples})
          AND (r.ended_at IS NULL OR p.state IN ('pending', 'to_verify'))`;
      const busy = new Set(taken.map(({ user_id: id }) => id));
      const free = samples.filter((id) => !busy.has(id)).slice(0, count);
      const at = pgInstant((await clock.sample(tx)).epochMicroseconds);
      for (const id of free)
        await tx`
          INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
          VALUES (${id}, ${`Exemple ${id.slice(-2)}`}, 1, ${at}, ${at}) ON CONFLICT (id) DO NOTHING`;
      return free;
    });
    if (ready.length < count)
      throw new SampleRefused(`only ${String(ready.length)} of the ${String(MOST_SAMPLES)} have no place in it`);
    const so = { joined: 0, confirmed: 0, failed: 0, waiting: 0 };
    let refused: string | undefined;
    for (let from = 0; from < ready.length && refused === undefined && so.waiting === 0; from += TOGETHER) {
      const payments: string[] = [];
      for (const id of ready.slice(from, from + TOGETHER)) {
        const its = await this.as(id, (post) => taking(post, planId));
        if ("refused" in its) {
          refused = its.refused;
          break;
        }
        payments.push(its.paymentId);
      }
      so.joined += payments.length;
      if (answered === "nothing") continue;
      const came = await this.answers(payments, answered);
      so.confirmed += came.confirmed;
      so.failed += came.failed;
      so.waiting += payments.length - came.confirmed - came.failed;
    }
    const did = [
      `${String(so.joined)} joined`,
      ...(so.confirmed === 0 ? [] : [`${String(so.confirmed)} paid`]),
      ...(so.failed === 0 ? [] : [`${String(so.failed)} didn't pay`]),
      ...(so.waiting === 0 ? [] : [`${String(so.waiting)} without the partner's word yet`]),
      ...(answered === "nothing" && so.joined > 0 ? ["the partner's page left open"] : []),
    ].join(", ");
    say(`${did}; ${await this.standing(planId)}`);
    if (refused !== undefined) throw new SampleRefused(`the next one was refused: ${refused}`);
    if (so.waiting > 0) throw new SampleRefused("gave up waiting for the partner's word: look again with plan");
  }

  /**
   * Answers the partner's page of each once `dev`'s worker has asked for it, then waits for the partner's word: how many
   * payments it confirmed, and how many it says failed (T34). One it left to be checked is neither.
   */
  private async answers(
    payments: readonly string[],
    answered: "paid" | "refused",
  ): Promise<{ readonly confirmed: number; readonly failed: number }> {
    const asked = new Set<string>();
    for (let look = 0; ; look += 1) {
      const rows = await this.deps.sql.begin(
        (tx: Tx) => tx<{ id: string; state: string; pay_url: string | null }[]>`
          SELECT id, state, pay_url FROM app.payment WHERE id = ANY(${[...payments]})`,
      );
      const its = (state: string) => rows.filter((row) => row.state === state);
      if (its("pending").length === 0 || look === LOOKS)
        return { confirmed: its("confirmed").length, failed: its("failed").length };
      for (const { id, pay_url: url } of its("pending")) {
        if (url === null || asked.has(id)) continue;
        await this.partner.decide(url.slice(url.indexOf(PAGE_PATH) + PAGE_PATH.length + 1), answered);
        asked.add(id);
      }
      await this.deps.pause();
    }
  }

  /** The last `count` that joined leave the plan, whatever became of their payment. */
  async leave(planId: string, count: number, say: (line: string) => void): Promise<void> {
    const places = await this.deps.sql.begin(
      (tx: Tx) => tx<{ id: string; user_id: string }[]>`
        SELECT id, user_id FROM app.participation
        WHERE campaign_id = ${planId} AND user_id = ANY(${samples}) AND ended_at IS NULL
        ORDER BY taken_at DESC, id DESC LIMIT ${count}`,
    );
    if (places.length < count) throw new SampleRefused(`only ${String(places.length)} of them have a place in it`);
    let left = 0;
    let refused: string | undefined;
    for (const { id, user_id: userId } of places) {
      const its = await this.as(userId, (post) => post(`/v1/participations/${id}/cancellation`));
      if ("refused" in its) {
        refused = its.refused;
        break;
      }
      left += 1;
    }
    say(`${String(left)} left; ${await this.standing(planId)}`);
    if (refused !== undefined) throw new SampleRefused(`the next one was refused: ${refused}`);
  }
}

/** What's said of a plan here, of what everyone reads of it (the contract's Campaign). */
interface PublicPlan {
  readonly state: string;
  readonly confirmed: number;
  readonly places: number;
  readonly full_for_now: boolean;
  readonly suspended: boolean;
  readonly provisional_xof?: number;
  readonly final_xof?: number;
}

type Said = { readonly ok: Json } | { readonly refused: string };
type Post = (path: string, payload?: Json) => Promise<Said>;

/** The price they're quoted, all of it accepted, then « Payer » (B17). */
async function taking(post: Post, planId: string): Promise<{ paymentId: string } | { refused: string }> {
  const quoted = await post(`/v1/campaigns/${planId}/quotes`);
  if ("refused" in quoted) return quoted;
  const quote = quoted.ok;
  const [network] = quote["networks"] as { id: string }[];
  const joined = await post(`/v1/campaigns/${planId}/participations`, {
    quote_id: quote["id"],
    terms_hash: quote["terms_hash"],
    network_id: network?.id,
    accepts_maximum_xof: quote["maximum_xof"],
    accepts_terms: true,
    ...(quote["outside_my_zones"] === true ? { accepts_pickup_outside_my_zones: true } : {}),
  });
  if ("refused" in joined) return joined;
  return { paymentId: String((joined.ok["participation"] as Json)["payment_id"]) };
}
