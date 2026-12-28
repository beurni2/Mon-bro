// Sample buyers of a Plan d'offre, for the tries on `dev` (the script `money`'s acts `join`, `leave` and `plan`;
// docs/plans/stage-6-sample-buyers.md; ADR-076; T1, T13, T34, T37, T44): each joins, pays and leaves by the API's own
// routes, the worker and the simulated partner beside it, and what's printed names nobody.
import { actsOf, MoneyScriptError, playMoney } from "@monbro/api";
import type { PartnerAdapter } from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter } from "../counter/counter.ts";
import { Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, Taking } from "./taking.ts";

/** Four places, and a price that falls at the second buyer and at the fourth. */
const FOUR: Json = {
  places: 4,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
    { from: 4, unit_xof: 10_000 },
  ],
};
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(200);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  at = { ...at, owner: await counter.again(at.owner) };
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

/** Beside a worker that does what's due during each second waited. */
const worked = async (): Promise<void> => {
  await paying.heard();
  kit.clock.advance(10 * SECOND);
};
/** Plays `text`: what was printed, and the refusal. */
async function play(
  text: string,
  pause: () => Promise<void> = worked,
): Promise<{ readonly said: readonly string[]; readonly refused?: string }> {
  const said: string[] = [];
  const deps = { ...{ sql: kit.sql, clock: kit.clock, plays: paying.plays, numberAt: () => "" }, pause };
  const refused = await playMoney(deps, actsOf(text), (line) => said.push(line)).then(
    () => undefined,
    (error: unknown) => {
      if (error instanceof MoneyScriptError) return error.message;
      throw error;
    },
  );
  for (const line of [...said, refused ?? ""]) expect(line).not.toMatch(/Exemple|usr_|par_|pay_|\+226/u);
  return refused === undefined ? { said } : { said, refused };
}
const numbers = (planId: string) => taking.numbers(at, planId);
/** The sessions the samples still have: the script leaves none. */
const sessions = async (): Promise<number> => {
  const [row] = await kit.sql<{ open: number }[]>`
    SELECT count(*)::int AS open FROM app.session WHERE user_id LIKE 'usr@_sample@_%' ESCAPE '@' AND revoked_at IS NULL`;
  return row?.open ?? -1;
};

describe("sample buyers (money: join, leave, plan)", () => {
  it("join, pay and leave as any buyer, and the price follows (F06, F08; T34, T37)", async () => {
    const planId = await joining.plan(at, FOUR);
    expect(await play(`plan; plan=${planId}`)).toEqual({ said: ["plan: open, 0 of 4 paid, 15000 F CFA for now"] });
    expect(await play(`join; plan=${planId}; buyers=3`)).toEqual({
      said: ["join: 3 joined, 3 paid; open, 3 of 4 paid, 12000 F CFA for now"],
    });
    expect(await numbers(planId)).toEqual([3, 0, 1, 12_000]);
    expect(await play(`join; plan=${planId}; buyers=1 | leave; plan=${planId}; buyers=2`)).toEqual({
      said: [
        "join: 1 joined, 1 paid; open, 4 of 4 paid, full for now, 10000 F CFA for now",
        "leave: 2 left; open, 2 of 4 paid, 12000 F CFA for now",
      ],
    });
    expect(await numbers(planId)).toEqual([2, 0, 2, 12_000]);
    // Whoever left may come back, and nobody is there twice.
    const back = await play(`join; plan=${planId}; buyers=2`);
    expect(back.said).toEqual(["join: 2 joined, 2 paid; open, 4 of 4 paid, full for now, 10000 F CFA for now"]);
    const [who] = await kit.sql<{ people: number; named: boolean; numbered: number }[]>`
      SELECT count(DISTINCT r.user_id)::int AS people, bool_and(u.display_name LIKE 'Exemple %') AS named,
             count(p.user_id)::int AS numbered
      FROM app.participation r JOIN app.app_user u ON u.id = r.user_id LEFT JOIN app.user_phone p ON p.user_id = u.id
      WHERE r.campaign_id = ${planId} AND r.ended_at IS NULL`;
    expect(who).toEqual({ people: 4, named: true, numbered: 0 });
    expect(await sessions()).toBe(0);
  });

  it("join ten, pay, then the next ten, so no place runs out meanwhile", async () => {
    const planId = await joining.plan(at, { ...FOUR, places: 14 });
    let most = 0;
    const { said } = await play(`join; plan=${planId}; buyers=12`, async () => {
      const [, paying = 0] = await numbers(planId);
      most = Math.max(most, Number(paying));
      await worked();
    });
    expect(said).toEqual(["join: 12 joined, 12 paid; open, 12 of 14 paid, 10000 F CFA for now"]);
    expect(most).toBe(10);
  });

  it("refuse to pay, or leave the page open until their place runs out (F03, F05; T35)", async () => {
    const planId = await joining.plan(at, FOUR);
    const { said } = await play(`join; plan=${planId}; buyers=1; answer=refused`);
    expect(said).toEqual(["join: 1 joined, 1 didn't pay; open, 0 of 4 paid, 15000 F CFA for now"]);
    // How many are paying is the shop's and Mon Bro's alone (T9), and this is printed for everyone.
    expect((await play(`join; plan=${planId}; buyers=1; answer=nothing`)).said).toEqual([
      "join: 1 joined, the partner's page left open; open, 0 of 4 paid, 15000 F CFA for now",
    ]);
    expect(await numbers(planId)).toEqual([0, 1, 3, 15_000]);
    kit.clock.advance(6 * MINUTE);
    expect(await numbers(planId)).toEqual([0, 0, 4, 15_000]);
  });

  it("have paid only on the partner's word, whatever they answered on its page (T34)", async () => {
    const planId = await joining.plan(at, FOUR);
    let told = false;
    const { said } = await play(`join; plan=${planId}; buyers=2`, async () => {
      if (!told) {
        const [first] = await kit.sql<{ reference: string }[]>`
          SELECT p.reference FROM app.payment p JOIN app.participation r ON r.order_id = p.order_id
          WHERE r.campaign_id = ${planId} ORDER BY r.taken_at, r.id LIMIT 1`;
        await paying.plays.play("collection", first?.reference ?? "", "refused");
      }
      told = true;
      await worked();
    });
    expect(said).toEqual(["join: 2 joined, 1 paid, 1 didn't pay; open, 1 of 4 paid, 15000 F CFA for now"]);
  });

  it("stop waiting for a worker that does nothing, and say who has no answer", async () => {
    const planId = await joining.plan(at, FOUR);
    expect(await play(`join; plan=${planId}; buyers=2`, () => Promise.resolve())).toEqual({
      said: ["join: 2 joined, 2 without the partner's word yet; open, 0 of 4 paid, 15000 F CFA for now"],
      refused: "join: gave up waiting for the partner's word: look again with plan",
    });
    kit.clock.advance(6 * MINUTE);
    await paying.heard();
  });

  it("stop at the first the plan refuses, and those before keep their place (F02)", async () => {
    const planId = await joining.plan(at, FOUR);
    await play(`join; plan=${planId}; buyers=3`);
    expect(await play(`join; plan=${planId}; buyers=2`)).toEqual({
      said: ["join: 1 joined, 1 paid; open, 4 of 4 paid, full for now, 10000 F CFA for now"],
      refused: "join: the next one was refused: CAMPAIGN_FULL",
    });
    expect(await play(`leave; plan=${planId}; buyers=5`)).toEqual({
      said: [],
      refused: "leave: only 4 of them have a place in it",
    });
    expect(await numbers(planId)).toEqual([4, 0, 0, 10_000]);
  });

  it("have those before pay when the server fails, and leave no session open (T54)", async () => {
    const planId = await joining.plan(at, FOUR);
    await kit.sql.unsafe(`
      CREATE FUNCTION app.refuse_sample() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'broken for this test'; END $$;
      CREATE TRIGGER refuse_sample BEFORE INSERT ON app.participation
        FOR EACH ROW WHEN (NEW.user_id = 'usr_sample_buyer_02') EXECUTE FUNCTION app.refuse_sample();`);
    try {
      expect(await play(`join; plan=${planId}; buyers=3`)).toEqual({
        said: ["join: 1 joined, 1 paid; open, 1 of 4 paid, 15000 F CFA for now"],
        refused: "join: the next one was refused: HTTP 500",
      });
    } finally {
      await kit.sql.unsafe("DROP TRIGGER refuse_sample ON app.participation; DROP FUNCTION app.refuse_sample();");
    }
    expect(await sessions()).toBe(0);
  });

  it("join no plan that takes nobody, and none that isn't there; why is never printed (T7, T44, A14)", async () => {
    const planId = await joining.plan(at, FOUR);
    await counter.switched("paid_joins", "locality", counter.cityId(), false);
    try {
      expect(await play(`join; plan=${planId}; buyers=1`)).toEqual({
        said: ["join: 0 joined; open, 0 of 4 paid, takes nobody new, 15000 F CFA for now"],
        refused: "join: the next one was refused: STATE_CONFLICT",
      });
    } finally {
      await counter.switched("paid_joins", "locality", counter.cityId(), true);
    }
    for (const act of ["plan; plan=pln_unknown", "join; plan=pln_unknown; buyers=1"])
      expect((await play(act)).refused, act).toBe(`${act.slice(0, 4)}: nobody can read a plan of that id`);
    expect(await numbers(planId)).toEqual([0, 0, 4, 15_000]);
    expect(await sessions()).toBe(0);
  });

  it("are asked for in whole words, before any of them joins", async () => {
    const planId = await joining.plan(at, FOUR);
    for (const [act, refused] of [
      [`join; plan=${planId}`, "join needs buyers=…"],
      ["join; buyers=2", "join needs plan=…"],
      [`join; plan=${planId}; buyers=0`, "join: buyers is a number from 1 to 60"],
      [`join; plan=${planId}; buyers=61`, "join: buyers is a number from 1 to 60"],
      [`leave; plan=${planId}; buyers=all`, "leave: buyers is a number from 1 to 60"],
      [`join; plan=${planId}; buyers=1; answer=later`, "join: answer is one of paid, refused, nothing"],
    ] as const)
      expect((await play(act)).refused, act).toBe(refused);
    expect(await numbers(planId)).toEqual([0, 0, 4, 15_000]);
  });
});
