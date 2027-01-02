// Sample buyers interested in a Plan d'achat, for the tries on `dev` (the script `money`'s acts `interest`, `lose-interest`
// and `demand`; docs/plans/stage-7-sample-members.md; ADR-076; P01, P04; T7, T12, T13, T29): each joins and leaves by the
// API's own routes, costs nothing, and what's printed names nobody.
import { actsOf, MoneyScriptError, playMoney } from "@monbro/api";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, type Person } from "../counter/counter.ts";
import { Places } from "../geography/places.ts";
import { makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Paying } from "../pro/paying.ts";
import { SIMULATED } from "../pro/planning.ts";
import { Buying, planOf } from "./buying.ts";

const partner = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const buying = new Buying(counter);

let ben: Person;
let id: string;
beforeAll(async () => {
  await newBooks(kit.sql);
  await counter.setUp();
  await buying.setUp(true);
});
beforeEach(async () => {
  ben = await buying.person();
  id = idOf(planOf(await buying.started(ben)));
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

/** Plays `text`: what was printed, and the refusal. */
async function play(
  text: string,
  clock = kit.clock,
): Promise<{ readonly said: readonly string[]; readonly refused?: string }> {
  const said: string[] = [];
  const deps = {
    ...{ sql: kit.sql, clock, plays: paying.plays, numberAt: () => "" },
    pause: () => Promise.resolve(),
  };
  const refused = await playMoney(deps, actsOf(text), (line) => said.push(line)).then(
    () => undefined,
    (error: unknown) => {
      if (error instanceof MoneyScriptError) return error.message;
      throw error;
    },
  );
  for (const line of [...said, refused ?? ""]) expect(line).not.toMatch(/Exemple|Ben|usr_|zon_|Zone|\+226/u);
  return refused === undefined ? { said } : { said, refused };
}
/** The sessions the samples still have: the script leaves none. */
const sessions = async (): Promise<number> => {
  const [row] = await kit.sql<{ open: number }[]>`
    SELECT count(*)::int AS open FROM app.session WHERE user_id LIKE 'usr@_sample@_%' ESCAPE '@' AND revoked_at IS NULL`;
  return row?.open ?? -1;
};

describe("sample members of a Plan d'achat (money: interest, lose-interest, demand)", () => {
  it("say they're interested in one of its zones each, in turn, and leave, as anyone does", async () => {
    expect(await play(`demand; plan=${id}`)).toEqual({ said: ["demand: open, 1 interested, 0 offers"] });
    expect(await play(`interest; plan=${id}; people=5`)).toEqual({
      said: ["interest: 5 joined; open, 6 interested, 0 offers"],
    });
    // Ben can go to each of the plan's zones, and every sample to one.
    const zones = (await buying.page(id))["zones"] as unknown[];
    const counted = await buying.counted(id);
    expect(counted.all).toBe(6);
    expect(counted.zones.reduce((all, one) => all + one, 0)).toBe(5 + zones.length);
    expect(Math.max(...counted.zones) - Math.min(...counted.zones)).toBeLessThanOrEqual(1);

    expect(await play(`lose-interest; plan=${id}; people=2 | interest; plan=${id}; people=3`)).toEqual({
      said: ["lose-interest: 2 left; open, 4 interested, 0 offers", "interest: 3 joined; open, 7 interested, 0 offers"],
    });
    const [who] = await kit.sql<{ named: boolean; numbered: number }[]>`
      SELECT bool_and(u.display_name LIKE 'Exemple %') AS named, count(p.user_id)::int AS numbered
      FROM app.buying_plan_member m JOIN app.app_user u ON u.id = m.user_id
      LEFT JOIN app.user_phone p ON p.user_id = u.id
      WHERE m.buying_plan_id = ${id} AND m.left_at IS NULL AND m.user_id <> ${ben.id}`;
    expect(who).toEqual({ named: true, numbered: 0 });
    expect(await sessions()).toBe(0);
    // Nobody ordered or paid anything (T29).
    const [paid] = await kit.sql`SELECT 1 FROM app.paid_order WHERE user_id LIKE 'usr@_sample@_%' ESCAPE '@'`;
    expect(paid).toBeUndefined();
  });

  it("leave by the last to have joined", async () => {
    const inside = async () => {
      const rows = await kit.sql<{ user_id: string }[]>`
        SELECT user_id FROM app.buying_plan_member
        WHERE buying_plan_id = ${id} AND left_at IS NULL AND user_id <> ${ben.id} ORDER BY user_id`;
      return rows.map((row) => row.user_id.slice(-2));
    };
    await play(`interest; plan=${id}; people=3`);
    expect(await inside()).toEqual(["01", "02", "03"]);
    // The first of them leaves, as leaveBuyingPlan writes it, and is back after the others.
    await kit.sql.begin(async (tx) => {
      await tx`DELETE FROM app.buying_plan_member_zone WHERE buying_plan_id = ${id} AND user_id LIKE '%01'`;
      await tx`
        UPDATE app.buying_plan_member SET left_at = ${buying.now()}, changed_at = ${buying.now()}, version = version + 1
        WHERE buying_plan_id = ${id} AND user_id LIKE '%01'`;
    });
    kit.clock.advance(1_000);
    await play(`interest; plan=${id}; people=1`);
    expect(await inside()).toEqual(["01", "02", "03"]);
    await play(`lose-interest; plan=${id}; people=1`);
    expect(await inside()).toEqual(["02", "03"]);
  });

  it("say what was done when Mon Bro removes the plan meanwhile, and join none without an open zone", async () => {
    let gone = false;
    const clock: typeof kit.clock = {
      ...kit.clock,
      sample: async (tx) => {
        if (!gone && (await buying.counted(id)).all === 3) {
          gone = true;
          await buying.removed(id);
        }
        return kit.clock.sample(tx);
      },
    };
    expect(await play(`interest; plan=${id}; people=5`, clock)).toEqual({
      said: ["interest: 2 joined; nobody can read a Plan d'achat of that id"],
      refused: "interest: the next one was refused: NOT_FOUND",
    });
    expect(await sessions()).toBe(0);

    const next = idOf(planOf(await buying.started(await buying.person())));
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ANY(${buying.zones})`;
    try {
      expect(await play(`interest; plan=${next}; people=1`)).toEqual({
        said: [],
        refused: "interest: none of its zones is open",
      });
    } finally {
      await kit.sql`UPDATE app.zone SET active = true WHERE id = ANY(${buying.zones})`;
    }
  });

  it("stop where the plan refuses them, and say so", async () => {
    await play(`interest; plan=${id}; people=2`);
    expect(await play(`lose-interest; plan=${id}; people=3`)).toEqual({
      said: [],
      refused: "lose-interest: only 2 of them are in it",
    });
    expect(await play(`interest; plan=${id}; people=59`)).toEqual({
      said: [],
      refused: "interest: only 58 of the 60 aren't in it",
    });
    await buying.close(id, ben);
    expect(await play(`interest; plan=${id}; people=1`)).toEqual({
      said: ["interest: 0 joined; closed, 3 interested, 0 offers, takes nobody new"],
      refused: "interest: the next one was refused: STATE_CONFLICT",
    });
    for (const act of [
      "interest; plan=pa_unknown; people=1",
      "lose-interest; plan=pa_unknown; people=1",
      "demand; plan=pa_unknown",
    ])
      expect((await play(act)).refused, act).toMatch(/: nobody can read a Plan d'achat of that id$/u);
    expect(await sessions()).toBe(0);
  });

  it("are asked for in whole words, before any of them joins", async () => {
    for (const [act, refused] of [
      [`interest; plan=${id}`, "interest needs people=…"],
      ["interest; people=2", "interest needs plan=…"],
      [`interest; plan=${id}; people=0`, "interest: people is a number from 1 to 60"],
      [`lose-interest; plan=${id}; people=61`, "lose-interest: people is a number from 1 to 60"],
    ] as const)
      expect((await play(act)).refused, act).toBe(refused);
    expect(() => actsOf(`interest; plan=${id}; buyers=2`)).toThrow(
      "act 1, interest, takes plan=…, people=…, and its detail 2 is none of them",
    );
    expect(await buying.counted(id)).toMatchObject({ all: 1 });
  });
});
