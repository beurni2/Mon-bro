// Places taken in a Plan d'offre and what the partner then says of their money (docs/plans/stage-6-admit.md,
// stage-6-leave.md), for the tests: a buyer joins (./joining.ts), answers on the partner's page (./paying.ts), and what
// each then reads, and what our books hold, is looked at. A test says whose plan it is with `at`.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, operator } from "../geography/places.ts";
import type { Json } from "../identity/kit.ts";
import { type Joining, place } from "./joining.ts";
import type { Paying } from "./paying.ts";
import { answered, type Ready } from "./planning.ts";

export const SECOND = 1_000;
export const MINUTE = 60 * SECOND;

/** A place just taken, and its payment. */
export interface Taken {
  readonly who: Person;
  readonly planId: string;
  readonly placeId: string;
  readonly paymentId: string;
  /** The payment's, as the partner knows it. */
  readonly reference: string;
}

export class Taking {
  readonly joining: Joining;
  readonly paying: Paying;

  constructor(joining: Joining, paying: Paying) {
    this.joining = joining;
    this.paying = paying;
  }

  private get kit() {
    return this.paying.kit;
  }

  /** `who`'s place in the plan just taken, for `pieces` of them, and its payment. */
  async takes(planId: string, who: Person, pieces?: number): Promise<Taken> {
    const its = place(await this.joining.joins(planId, who, pieces));
    const paymentId = String(its["payment_id"]);
    const { reference } = await this.paying.payment(paymentId, who);
    return { who, planId, placeId: idOf(its), paymentId, reference: String(reference) };
  }
  /**
   * The same, answered on the partner's page, and heard once the money moved, 20 seconds later; or, refused, once the
   * partner's record is past what its message said (spec §15).
   */
  async pays({ who, paymentId }: Taken, how: "paid" | "refused" = "paid"): Promise<void> {
    await this.paying.answers(paymentId, who, how);
    this.kit.clock.advance(20 * SECOND);
    await this.paying.heard();
    if (how === "paid") return;
    this.kit.clock.advance(3 * MINUTE);
    await this.paying.heard();
  }
  async joinsAndPays(planId: string, who: Person, pieces?: number): Promise<Taken> {
    const its = await this.takes(planId, who, pieces);
    await this.pays(its);
    return its;
  }

  /** « Annuler ma participation » (B20). */
  leave(placeId: string, who: Who, key: string | null = randomUUID()): Promise<LightMyRequestResponse> {
    return call(this.kit, "POST", `/v1/participations/${placeId}/cancellation`, who?.access, { headers: keyed(key) });
  }
  async leaves({ placeId, who }: Taken): Promise<Json> {
    return place(made(await this.leave(placeId, who)));
  }

  /**
   * `its` buyer's case, answered by the shop, up to its decision, still to be sent (T43; F14): the one that gives
   * everything back, unless `decision` says the shop was right; with what became of a `product` already handed over.
   * `meanwhile` happens once the case is open, before anyone at Mon Bro has read it.
   */
  async deciding(
    at: Ready,
    its: Taken,
    decision: "given_back" | "supplied_as_agreed" = "given_back",
    product?: "returned" | "never_received",
    meanwhile: () => Promise<unknown> = () => Promise.resolve(),
  ): Promise<() => Promise<LightMyRequestResponse>> {
    const { kit } = this;
    const write = (who: { access: string }, path: string, payload?: Json, version?: number) =>
      call(kit, "POST", path, who.access, {
        ...(payload === undefined ? {} : { payload }),
        headers: { ...keyed(randomUUID()), ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }) },
      });
    const report = { kind: "payment_problem", payment: { payment_id: its.paymentId, problem: "asked_more" } };
    const opened = made(await write(its.who, "/v1/support-cases", { ...report, statement: "On me demande plus." }));
    await meanwhile();
    const admin = await operator(kit, "admin");
    const path = `/v1/studio/support-cases/${idOf(opened)}`;
    const standsAt = async () => answered(await call(kit, "GET", path, admin.access))["version"] as number;
    const question = { text: "Avez-vous demandé plus que prévu ?", question: true };
    made(await write(admin, `${path}/shop-messages`, question, await standsAt()));
    const cases = `/v1/branches/${at.branchId}/support-cases`;
    const sides = answered(await call(kit, "GET", cases, at.owner.access))["items"] as Json[];
    // The newest first: a shop's earlier cases stay in its list.
    const side = idOf(sides[0] ?? {});
    made(await write(at.owner, `${cases}/${side}/messages`, { text: "C’est une erreur de notre part." }));
    const version = await standsAt();
    const preview = answered(await write(admin, `${path}/decision-previews`));
    const said = {
      ...{ preview_id: preview["preview_id"], decision, message: "Nous avons lu ce que la boutique a écrit." },
      ...{ shop_message: "Le dossier est clos.", reason: "La boutique l’a écrit." },
      ...(product === undefined ? {} : { product }),
    };
    return () => write(admin, `${path}/decision`, said, version);
  }

  /** The partner takes back what it took for this place; it says so when it's next heard (F10). */
  async takesBack({ reference }: Taken): Promise<void> {
    const [movement] = await this.kit.sql<{ theirs: string }[]>`
      SELECT provider_reference AS theirs FROM app.simulated_movement WHERE reference = ${reference}`;
    await this.paying.plays.takeBack(movement?.theirs ?? "");
  }

  /** « Annuler le plan » (M14), by its shop. */
  cancels(at: Ready, planId: string, key: string = randomUUID()): Promise<LightMyRequestResponse> {
    const path = `/v1/branches/${at.branchId}/campaigns/${planId}/cancellation`;
    return call(this.kit, "POST", path, at.owner.access, { headers: keyed(key) });
  }

  /** The place as its buyer reads it. */
  async placeOf({ planId, who }: Taken): Promise<Json> {
    return place(await this.joining.mine(planId, who));
  }
  /** Confirmed, being paid, free, and the price as things stand (T28, T37). */
  async numbers(at: Ready, planId: string): Promise<unknown[]> {
    const { confirmed, being_paid: held, free } = answered(await this.joining.planning.page(at, planId));
    const plan = answered(await call(this.kit, "GET", `/v1/campaigns/${planId}`, undefined));
    return [confirmed, held, free, plan["provisional_xof"]];
  }
  /** What our books hold of its order: its state, why it ended, and each refund it owes. */
  async booked({ placeId }: Taken): Promise<unknown[]> {
    const [row] = await this.kit.sql<{ state: string; because: string | null; refunds: string[] }[]>`
      SELECT o.state, o.ended_because AS because,
             ARRAY(SELECT f.amount_xof::text || ' ' || f.reason FROM app.refund f JOIN app.debit d ON d.id = f.debit_id
                   WHERE d.order_id = o.id ORDER BY f.owed_since) AS refunds
      FROM app.participation r JOIN app.paid_order o ON o.id = r.order_id WHERE r.id = ${placeId}`;
    return [row?.state, row?.because, row?.refunds];
  }
  /** What the place told the rest (T46). */
  async events({ placeId }: Taken): Promise<string[]> {
    const rows = await this.kit.sql<{ type: string }[]>`
      SELECT event_type AS type FROM app.outbox_event WHERE aggregate_id = ${placeId} ORDER BY aggregate_version`;
    return rows.map(({ type }) => type);
  }
}
