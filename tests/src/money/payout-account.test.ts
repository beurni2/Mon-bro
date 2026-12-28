// The account a shop is paid on, over the API's routes, the worker and the simulated partner (spec §16, §18, §32; M18;
// T1, T7, T13, T20, T21, T24, T42, T44, T54; FQ129; docs/plans/stage-4-payout-account.md). Each answer is checked against
// the contract. ../db/payout-account.test.ts has what the tables refuse, ../pro/verified-names.test.ts the names.
import { randomInt, randomUUID } from "node:crypto";
import { PartnerUnreachable, payoutKeys, sealNumber, type AccountAnswer } from "@monbro/api/testing";
import type { Sql, TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import { dossier, operator, send, shopOf, staff, type Shop } from "../support/money-cases.ts";
import { ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { OPENED, removeOrders } from "./orders.ts";
import { DAY, HOUR, inTurn, MINUTE, paid, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});
const trial = trialOn(sql);

/** A mobile number nobody else has here; its last two digits decide what the simulated partner says of the account. */
const numberEnding = (suffix: string) => `+226${String(randomInt(100_000, 999_999))}${suffix}`;
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();

/** Someone's sign-in number, where their codes go. */
async function phoned(world: PaymentWorld, who: string): Promise<string> {
  const phone = numberEnding("41");
  await world.sql`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${who}, ${phone}, ${OPENED})`;
  return phone;
}
/** Writes down the name verified for a shop's holder, or corrects it. */
const nameThem = (on: Sql | TransactionSql, { merchant }: Shop, holder: string, name: string) => on`
  INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
  VALUES (${randomId("vnm")}, ${merchant}, ${holder}, ${name}, ${OPENED})`;
interface Owned {
  readonly shop: Shop;
  readonly owner: string;
  readonly phone: string;
  readonly installation: string;
}
/** The shop of an order, with its owner, or `of`'s, and their app; Mon Bro verified it under `names`, or never did. */
async function owned(
  world: PaymentWorld,
  order: string,
  names: Readonly<Partial<Record<"owner" | "shop", string>>> | null = { shop: "Boutique Wend-Kuni" },
  of?: Owned,
): Promise<Owned> {
  const shop = await shopOf(world, order);
  if (names !== null) await dossier(world, shop, "approved");
  for (const [holder, name] of Object.entries(names ?? {})) await nameThem(world.sql, shop, holder, name);
  if (of !== undefined) {
    await world.sql`
      INSERT INTO app.staff_grant (id, merchant_id, user_id, role, starts_at, created_at, updated_at)
      VALUES (${randomId("grt")}, ${shop.merchant}, ${of.owner}, 'owner', ${OPENED}, ${OPENED}, ${OPENED})`;
    return { ...of, shop };
  }
  const owner = await staff(world, shop, "owner");
  return { shop, owner, phone: await phoned(world, owner), installation: randomUUID() };
}
const verified = async (world: PaymentWorld, names?: Readonly<Partial<Record<"owner" | "shop", string>>>) =>
  owned(world, await world.order(), names);
const accountPath = ({ merchant }: Shop) => `/v1/merchants/${merchant}/payout-account`;
const view = async (world: PaymentWorld, { shop, owner }: Pick<Owned, "shop" | "owner">) =>
  readAs("getPayoutAccount", await ask(world, owner, "GET", accountPath(shop)));

const askCode = (world: PaymentWorld, { shop, owner, installation }: Owned) =>
  ask(world, owner, "POST", `${accountPath(shop)}/codes`, { installation_id: installation });
/** A code asked for by its owner, and what a change says with it. */
async function codeOf(world: PaymentWorld, by: Owned): Promise<{ challenge_id: string; code: string }> {
  const sent = readAs("requestPayoutAccountCode", await askCode(world, by));
  return { challenge_id: sent["challenge_id"] as string, code: world.sms.lastCode(by.phone) ?? "" };
}
const wrongOf = (code: string) => (code === "000000" ? "000001" : "000000");
const changing = (by: Owned, code: Json, over: Json = {}): Json => ({
  installation_id: by.installation,
  network_id: "reseau_a",
  holder: "shop",
  phone: numberEnding("12"),
  ...code,
  ...over,
});
const change = (world: PaymentWorld, by: Owned, body: Json, key?: string) =>
  send(world, by.owner, `${accountPath(by.shop)}/changes`, body, key === undefined ? {} : { key });
/** The account given with a new code, a minute after the last one so that it can be asked for. */
async function given(world: PaymentWorld, by: Owned, over: Json = {}): Promise<Json> {
  world.clock.advance(MINUTE);
  return readAs("changePayoutAccount", await change(world, by, changing(by, await codeOf(world, by), over)));
}
const accountOf = (answer: Json) => answer["account"] as Json;
const facts = async (answer: ReturnType<typeof ask>) => {
  const { statusCode, body } = await answer;
  const { code, param, attempts_left } = JSON.parse(body) as Json;
  return [statusCode, code, param ?? attempts_left];
};

interface Row {
  readonly id: string;
  readonly state: string;
  readonly sealed: boolean;
  readonly replaced: boolean;
  readonly suffix: string;
  readonly theirs: string | null;
  readonly code: string | null;
  readonly name: string;
}
const rows = async (world: PaymentWorld, { merchant }: Shop): Promise<Row[]> => [
  ...(await world.sql<Row[]>`
    SELECT a.id, a.state, a.number_sealed IS NOT NULL AS sealed, a.replaced_at IS NOT NULL AS replaced,
           a.number_suffix AS suffix, a.provider_reference AS theirs, a.provider_code AS code, n.name
    FROM app.payout_account a JOIN app.verified_name n ON n.id = a.verified_name_id
    WHERE a.merchant_id = ${merchant} ORDER BY a.given_at, a.replaced_at NULLS LAST`),
];
/** Another account in the place of the one that stands, that `from` found in the verified name. */
async function verifiedBy(
  world: PaymentWorld,
  { merchant }: Shop,
  from: { readonly provider: string; readonly environment: string },
): Promise<void> {
  const [next, now] = [randomId("pac"), at(world)];
  await world.sql.begin(async (tx) => {
    await tx`
      UPDATE app.payout_account SET replaced_at = ${now}, number_sealed = NULL, version = version + 1
      WHERE merchant_id = ${merchant} AND replaced_at IS NULL`;
    await tx`
      INSERT INTO app.payout_account (id, merchant_id, provider, environment, simulated, network_id, network,
                                      number_suffix, number_sealed, holder, verified_name_id, state, given_at, given_by,
                                      version)
      SELECT ${next}, merchant_id, ${from.provider}, ${from.environment}, true, network_id, network, number_suffix,
             'sealed'::bytea, holder, verified_name_id, 'checking', ${now}, given_by, 1
      FROM app.payout_account WHERE merchant_id = ${merchant} ORDER BY given_at DESC, replaced_at DESC LIMIT 1`;
    await tx`
      UPDATE app.payout_account
      SET state = 'verified', asked_at = ${now}, settled_at = ${now}, number_sealed = NULL, version = 2
      WHERE id = ${next}`;
  });
}
const waiting = async (world: PaymentWorld, account: string) => {
  const [job] = await world.sql<{ state: string }[]>`
    SELECT state FROM app.job WHERE kind = 'payout_account.check' AND subject_id = ${account}`;
  return job?.state;
};

describe("« Changer de numéro » (M18; FQ129)", () => {
  it(
    "gives the account with a code sent to the owner, and the partner says whose it is under the name we verified",
    trial(async (world) => {
      const by = await verified(world);
      expect(await view(world, by)).toEqual({
        simulated: true,
        networks: [{ id: "reseau_a", name: "Réseau A" }],
        holders: ["shop"],
        server_time: at(world),
      });

      const sent = readAs("requestPayoutAccountCode", await askCode(world, by));
      expect(sent).toEqual({
        challenge_id: sent["challenge_id"],
        phone_suffix: "41",
        expires_at: at(world, 10 * MINUTE),
        resend_available_at: at(world, MINUTE),
        server_time: at(world),
      });
      expect(world.sms.sent).toEqual([
        { phone: by.phone, code: world.sms.lastCode(by.phone), purpose: "payout_account" },
      ]);

      const phone = numberEnding("12");
      const code = { challenge_id: sent["challenge_id"], code: world.sms.lastCode(by.phone) };
      // An installation's id is the same in capitals.
      const body = changing(by, code, { phone, installation_id: by.installation.toUpperCase() });
      const answer = readAs("changePayoutAccount", await change(world, by, body));
      const account = {
        network: "Réseau A",
        number_suffix: "12",
        holder: "shop",
        state: "checking",
        changed_at: at(world),
        payouts_wait_until: at(world, 72 * HOUR),
      };
      expect(accountOf(answer)).toEqual(account);
      expect(accountOf(await view(world, by))).toEqual(account);
      expect(world.askedAccounts).toEqual([]);

      await world.work();
      const [row] = await rows(world, by.shop);
      expect(world.askedAccounts).toEqual([
        {
          reference: row?.id,
          merchant: by.shop.merchant,
          network: "reseau_a",
          phone,
          holderName: "Boutique Wend-Kuni",
        },
      ]);
      expect(row).toMatchObject({ state: "verified", sealed: false, replaced: false, code: "DONE" });
      expect(row?.theirs).toMatch(/^SIM-CPT-/u);
      expect(accountOf(await view(world, by))).toEqual({ ...account, state: "verified", verified_at: at(world) });

      const events = await world.sql`
        SELECT event_type, aggregate_id, payload FROM app.outbox_event
        WHERE aggregate_type = 'payout_account' AND aggregate_id = ${row?.id ?? ""} ORDER BY aggregate_version`;
      expect(events).toMatchObject([
        { event_type: "payout_account.changed", payload: { merchant_id: by.shop.merchant } },
        { event_type: "payout_account.checked", payload: { merchant_id: by.shop.merchant, state: "verified" } },
      ]);
      const audits = await world.sql`
        SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${row?.id ?? ""}`;
      expect(audits).toMatchObject([
        { actor_id: by.owner, action: "payout_account.change", target_type: "payout_account", reason: null },
      ]);
    }),
  );
  it(
    "replaces the account that stood, keeps it without its number, and starts the 72 hours again",
    trial(async (world) => {
      const by = await verified(world, { shop: "Boutique Wend-Kuni", owner: "Awa Sawadogo" });
      expect((await view(world, by))["holders"]).toEqual(["owner", "shop"]);
      await given(world, by, { phone: numberEnding("12") });
      await world.work();
      await world.pass(DAY);
      const answer = await given(world, by, { phone: numberEnding("34"), holder: "owner" });
      expect(accountOf(answer)).toEqual({
        network: "Réseau A",
        number_suffix: "34",
        holder: "owner",
        state: "checking",
        changed_at: at(world),
        payouts_wait_until: at(world, 72 * HOUR),
      });
      expect(await rows(world, by.shop)).toMatchObject([
        { state: "verified", sealed: false, replaced: true, suffix: "12", name: "Boutique Wend-Kuni" },
        { state: "checking", sealed: true, replaced: false, suffix: "34", name: "Awa Sawadogo" },
      ]);
      await world.work();
      expect(world.askedAccounts.map(({ holderName }) => holderName)).toEqual(["Boutique Wend-Kuni", "Awa Sawadogo"]);
      expect(accountOf(await view(world, by))).toMatchObject({ state: "verified", holder: "owner" });
    }),
  );
  it(
    "keeps the number and the code nowhere: no table, event, answer or log (T13, T57)",
    trial(async (world) => {
      const by = await verified(world);
      const answers: string[] = [];
      // One replaced while it's checked, one refused, one verified: each way a number ends.
      const numbers = [numberEnding("98"), numberEnding("99"), numberEnding("12")];
      const codes: string[] = [];
      for (const phone of numbers) {
        world.clock.advance(MINUTE);
        const code = await codeOf(world, by);
        codes.push(code.code);
        const wrong = await change(world, by, changing(by, { ...code, code: wrongOf(code.code) }, { phone }));
        const right = await change(world, by, changing(by, code, { phone }));
        answers.push(wrong.body, right.body);
        await world.work();
        answers.push((await ask(world, by.owner, "GET", accountPath(by.shop))).body);
      }
      expect((await rows(world, by.shop)).map(({ state, sealed }) => [state, sealed])).toEqual([
        ["checking", false],
        ["refused", false],
        ["verified", false],
      ]);
      const everything = [...answers, ...world.logs];
      const tables = await world.sql<{ name: string }[]>`
        SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'app' AND table_type = 'BASE TABLE'`;
      expect(tables.length).toBeGreaterThan(100);
      for (const { name } of tables)
        for (const { row } of await world.sql<{ row: string }[]>`SELECT t::text AS row FROM app.${world.sql(name)} t`)
          everything.push(`${name}: ${row}`);
      const digits = numbers.map((phone) => phone.slice(4));
      const said = [...digits, ...digits.map((each) => Buffer.from(each).toString("hex"))];
      expect(everything.filter((text) => said.some((secret) => text.includes(secret)))).toEqual([]);
      const alone = new RegExp(`(?<![0-9a-f.])(?:${codes.join("|")})(?![0-9a-f])`, "u");
      expect(everything.filter((text) => alone.test(text))).toEqual([]);
    }),
  );
  it(
    "answers a retry once its code is used, and refuses the key with another number or code (T54)",
    trial(async (world) => {
      const by = await verified(world);
      const key = randomUUID();
      const body = changing(by, await codeOf(world, by));
      const first = await change(world, by, body, key);
      expect(first.statusCode).toBe(201);
      world.clock.advance(HOUR);
      const again = await change(world, by, body, key);
      expect([again.statusCode, again.json<Json>()]).toEqual([201, first.json<Json>()]);
      expect(await rows(world, by.shop)).toHaveLength(1);
      for (const over of [
        { phone: numberEnding("13") },
        { code: wrongOf(body["code"] as string) },
        { holder: "owner" },
      ])
        expect(await refusal(change(world, by, { ...body, ...over }, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      const bare = await ask(world, by.owner, "POST", `${accountPath(by.shop)}/changes`, body);
      expect(await facts(Promise.resolve(bare))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    }),
  );
  it(
    "uses a code once, though the owner's two phones send it at the same moment (T24)",
    trial(async (world) => {
      const by = await verified(world);
      const code = await codeOf(world, by);
      const answers: unknown[] = [];
      const does = (suffix: string) => async () => {
        answers.push(await facts(change(world, by, changing(by, code, { phone: numberEnding(suffix) }))));
      };
      const held = `payout_phone:${by.phone}`;
      await inTurn(world, (tx) => tx`SELECT 1 FROM app.sign_in_limit WHERE limit_key = ${held} FOR UPDATE`, [
        does("12"),
        does("34"),
      ]);
      expect(answers.sort()).toEqual([
        [201, undefined, undefined],
        [422, "CODE_EXPIRED", undefined],
      ]);
      expect(await rows(world, by.shop)).toHaveLength(1);
      await world.work();
      expect(world.askedAccounts).toHaveLength(1);
    }),
  );
  it(
    "gives a retry sent before its first answer that same answer, at the clock read after the locks (T1, T54)",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by, { phone: numberEnding("34") });
      world.clock.advance(MINUTE);
      const body = changing(by, await codeOf(world, by));
      const key = randomUUID();
      const answers: Awaited<ReturnType<typeof change>>[] = [];
      const does = async () => {
        answers.push(await change(world, by, body, key));
      };
      // The first is stopped at the account it replaces, its code not used up yet; the second waits its turn.
      await inTurn(
        world,
        (tx) => tx`SELECT 1 FROM app.payout_account WHERE merchant_id = ${by.shop.merchant} FOR UPDATE`,
        [does, does],
        () => {
          world.clock.advance(MINUTE);
        },
      );
      expect(answers.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
      expect(answers[0]?.json<Json>()).toEqual(answers[1]?.json<Json>());
      expect(accountOf(answers[0]?.json<Json>() ?? {})).toMatchObject({ number_suffix: "12", changed_at: at(world) });
      expect((await rows(world, by.shop)).map(({ suffix, replaced }) => [suffix, replaced])).toEqual([
        ["34", true],
        ["12", false],
      ]);
    }),
  );
  it(
    "is under the name corrected while it waited, and takes the shop's row before its verification (T24)",
    trial(async (world) => {
      const by = await verified(world, { owner: "Awa Sawadogo" });
      const merchant = by.shop.merchant;
      const answers: number[] = [];
      /** A change whose code is already there: nothing but the change waits. */
      const does = async () => {
        world.clock.advance(MINUTE);
        const body = changing(by, await codeOf(world, by), { holder: "owner" });
        return async () => {
          answers.push((await change(world, by, body)).statusCode);
        };
      };
      await inTurn(
        world,
        async (tx) => {
          await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${merchant} FOR UPDATE`;
          await nameThem(tx, by.shop, "owner", "Awa Sawadogo Ouédraogo");
        },
        [await does()],
      );
      expect(await rows(world, by.shop)).toMatchObject([{ state: "checking", name: "Awa Sawadogo Ouédraogo" }]);
      // While a command of the shop's holds its row, a change holds nothing that command may still need.
      await inTurn(
        world,
        (tx) => tx`SELECT 1 FROM app.merchant WHERE id = ${merchant} FOR UPDATE`,
        [await does()],
        async () => {
          await world.sql`SELECT 1 FROM app.verification WHERE merchant_id = ${merchant} FOR UPDATE NOWAIT`;
        },
      );
      expect(answers).toEqual([201, 201]);
    }),
  );
});

describe("who reads it, and who changes it (T6, T7)", () => {
  it(
    "is read by the owners and whoever reads the payouts, and changed by an owner alone",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by);
      const elsewhere = await verified(world);
      const nobody = await someone(world);
      const seen = async (who: string) => (await ask(world, who, "GET", accountPath(by.shop))).statusCode;
      const asks = (who: string) =>
        refusal(ask(world, who, "POST", `${accountPath(by.shop)}/codes`, { installation_id: by.installation }));
      const changes = (who: string) =>
        change(world, { ...by, owner: who }, changing(by, { challenge_id: "x", code: "123456" }));

      const reads = { finance: 200, manager: 403, sales_clerk: 403, cashier: 403 } as const;
      for (const [role, status] of Object.entries(reads)) {
        const who = await staff(world, by.shop, role as keyof typeof reads);
        expect([role, await seen(who)]).toEqual([role, status]);
        expect(await asks(who)).toEqual([403, "FORBIDDEN"]);
        expect(await refusal(changes(who))).toEqual([403, "FORBIDDEN"]);
      }
      for (const who of [elsewhere.owner, nobody, await operator(world, "admin")]) {
        expect(await seen(who)).toBe(404);
        expect(await asks(who)).toEqual([404, "NOT_FOUND"]);
        expect(await refusal(changes(who))).toEqual([404, "NOT_FOUND"]);
      }
      // A shop that isn't there answers the same, word for word.
      const missing = await ask(world, by.owner, "GET", "/v1/merchants/mer_absent/payout-account");
      const other = await ask(world, by.owner, "GET", accountPath(elsewhere.shop));
      const words = ({ body }: { body: string }) => ({ ...(JSON.parse(body) as Json), request_id: null });
      expect([missing.statusCode, words(missing)]).toEqual([other.statusCode, words(other)]);
      expect(world.sms.sent).toHaveLength(1);
      // Without the header, someone who can't see the shop learns nothing more (T7).
      const bare = await ask(
        world,
        nobody,
        "POST",
        `${accountPath(by.shop)}/changes`,
        changing(by, { challenge_id: "x", code: "123456" }),
      );
      expect(bare.statusCode).toBe(404);
    }),
  );
  it(
    "waits for Studio's word on the shop, and goes on while it's restricted",
    trial(async (world) => {
      const by = await verified(world);
      const none = await owned(world, await world.order(), null);
      const statusOf = (status: string) =>
        world.sql`UPDATE app.verification SET status = ${status} WHERE merchant_id = ${by.shop.merchant}`;
      const both = async (who: Owned) => [
        await refusal(askCode(world, who)),
        await refusal(change(world, who, changing(who, { challenge_id: "x", code: "123456" }))),
      ];
      const conflict = [409, "STATE_CONFLICT"];
      expect(await both(none)).toEqual([conflict, conflict]);
      expect((await view(world, none))["holders"]).toEqual([]);
      expect(world.sms.sent).toEqual([]);

      // Once restricted it may ask Studio to look again: its names wait with it.
      await statusOf("submitted");
      expect(await both(by)).toEqual([conflict, conflict]);
      expect((await view(world, by))["holders"]).toEqual([]);
      expect(world.sms.sent).toEqual([]);

      await statusOf("restricted");
      expect(accountOf(await given(world, by))).toMatchObject({ state: "checking" });
      expect((await view(world, by))["holders"]).toEqual(["shop"]);
    }),
  );
});

describe("its code (T21; spec §32)", () => {
  it(
    "counts each wrong one though the change is refused, ends at the fifth, and stops the next for an hour",
    trial(async (world) => {
      const by = await verified(world);
      const code = await codeOf(world, by);
      const wrong = () => facts(change(world, by, changing(by, { ...code, code: wrongOf(code.code) })));
      // What's wrong elsewhere is said first, and uses up no try.
      const said = async (over: Json) =>
        facts(change(world, by, changing(by, { ...code, code: wrongOf(code.code) }, over)));
      expect(await said({ network_id: "reseau_b" })).toEqual([422, "INVALID_REQUEST", "network_id"]);
      expect(await said({ holder: "owner" })).toEqual([422, "INVALID_REQUEST", "holder"]);
      for (const left of [4, 3, 2, 1, 0]) expect(await wrong()).toEqual([422, "CODE_INVALID", left]);
      expect(await facts(change(world, by, changing(by, code)))).toEqual([422, "CODE_EXPIRED", undefined]);
      expect(await rows(world, by.shop)).toEqual([]);

      world.clock.advance(MINUTE);
      const limited = await askCode(world, by);
      expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, String(HOUR / SECOND - 60)]);
      world.clock.advance(HOUR - MINUTE);
      expect(accountOf(await given(world, by))).toMatchObject({ state: "checking" });
    }),
  );
  it(
    "works for the owner who asked, for this shop, from their app, within ten minutes, once, until the next",
    trial(async (world) => {
      const by = await verified(world);
      const second = await verified(world);
      // Another shop of the same owner's.
      const elsewhere = await owned(world, await world.order(), undefined, by);
      const code = await codeOf(world, by);

      // Another shop's owner tries it at their own: wrong, at their own expense, and it still works.
      for (const left of [4, 3, 2, 1, 0])
        expect(await facts(change(world, second, changing(second, code)))).toEqual([422, "CODE_INVALID", left]);
      expect(await facts(change(world, second, changing(second, code)))).toEqual([422, "CODE_EXPIRED", undefined]);
      expect(await facts(change(world, elsewhere, changing(by, code)))).toEqual([422, "CODE_INVALID", 4]);
      const elsewhereApp = changing(by, code, { installation_id: randomUUID() });
      expect(await facts(change(world, by, elsewhereApp))).toEqual([422, "CODE_INVALID", 3]);
      const missing = changing(by, { ...code, challenge_id: "pcc_absent" });
      expect(await facts(change(world, by, missing))).toEqual([422, "CODE_EXPIRED", undefined]);

      const expired = [422, "CODE_EXPIRED", undefined];
      // A new one ends it.
      world.clock.advance(MINUTE);
      const next = await codeOf(world, by);
      expect(await facts(change(world, by, changing(by, code)))).toEqual(expired);
      // Its ten minutes, to the millisecond.
      world.clock.advance(10 * MINUTE);
      expect(await facts(change(world, by, changing(by, next)))).toEqual(expired);
      const last = await codeOf(world, by);
      world.clock.advance(10 * MINUTE - 1);
      expect((await change(world, by, changing(by, last))).statusCode).toBe(201);
      // Used once.
      expect(await facts(change(world, by, changing(by, last)))).toEqual(expired);
      expect(await rows(world, by.shop)).toHaveLength(1);
    }),
  );
  it(
    "counts apart from a sign-in's, and neither's code does for the other",
    trial(async (world) => {
      const by = await verified(world);
      const signIn = async (path: string, payload: Json) =>
        world.app.inject({ method: "POST", url: `/v1/auth/${path}`, payload });
      const asked = await signIn("code", { phone: by.phone, installation_id: by.installation });
      expect(asked.statusCode).toBe(202);
      const signInCode = { challenge_id: asked.json<Json>()["challenge_id"], code: world.sms.lastCode(by.phone) };
      // The same minute, though a sign-in code left just now.
      const code = await codeOf(world, by);
      expect(await facts(change(world, by, changing(by, signInCode)))).toEqual([422, "CODE_EXPIRED", undefined]);
      const verify = (one: Json) => signIn("verify", { ...one, installation_id: by.installation, client: "app" });
      expect(await facts(verify(code))).toEqual([422, "CODE_EXPIRED", undefined]);
      for (const left of [4, 3, 2, 1, 0])
        expect(await facts(change(world, by, changing(by, { ...code, code: wrongOf(code.code) })))).toEqual([
          422,
          "CODE_INVALID",
          left,
        ]);
      // Its owner still signs in, with all their tries.
      const wrong = { ...signInCode, code: wrongOf(signInCode.code ?? "") };
      expect(await facts(verify(wrong))).toEqual([422, "CODE_INVALID", 4]);
      expect((await verify(signInCode)).statusCode).toBe(200);
    }),
  );
});

describe("the partner's check", () => {
  const states = async (world: PaymentWorld, by: Owned) => (await rows(world, by.shop)).map(({ state }) => state);

  it(
    "says no, and the owner gives another",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by, { phone: numberEnding("99") });
      await world.work();
      const refused = accountOf(await view(world, by));
      expect(refused).toMatchObject({ state: "refused", number_suffix: "99" });
      expect(refused).not.toHaveProperty("verified_at");
      expect(await rows(world, by.shop)).toMatchObject([{ sealed: false, code: "REFUSED" }]);
      await given(world, by);
      await world.work();
      expect(await states(world, by)).toEqual(["refused", "verified"]);
    }),
  );
  it(
    "is asked again, by the same reference, while it says nothing, not yet or a word nobody mapped",
    trial(async (world) => {
      const by = await verified(world);
      for (const [suffix, code] of [
        ["97", null],
        ["98", "IN_PROGRESS"],
        ["96", "X-417"],
      ] as const) {
        const before = world.askedAccounts.length;
        await given(world, by, { phone: numberEnding(suffix) });
        await world.work();
        await world.pass(HOUR);
        const [row] = (await rows(world, by.shop)).filter(({ replaced }) => !replaced);
        expect(row).toMatchObject({ state: "checking", sealed: true, code });
        const asked = world.askedAccounts.slice(before);
        expect(asked.length).toBeGreaterThan(3);
        expect(new Set(asked.map(({ reference }) => reference))).toEqual(new Set([row?.id]));
        // Days without an answer: it still waits, and nothing gave up on it.
        await world.pass(3 * DAY);
        expect(await waiting(world, row?.id ?? "")).toBe("queued");
      }
      world.script.account = () => Promise.resolve({ status: "verified", providerReference: null, code: "DONE" });
      await world.pass(DAY);
      expect(await states(world, by)).toEqual(["checking", "checking", "verified"]);
    }),
  );
  it(
    "changes nothing when it comes after another account took its place",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by, { phone: numberEnding("12") });
      const answers: AccountAnswer[] = [{ status: "verified", providerReference: "late", code: "DONE" }];
      world.script.account = async () => {
        world.script.account = null;
        // While the partner looks at the first, the owner gives another.
        await given(world, by, { phone: numberEnding("99") });
        return answers[0] as AccountAnswer;
      };
      await world.work();
      expect(await rows(world, by.shop)).toMatchObject([
        { state: "checking", sealed: false, replaced: true, theirs: null, code: null },
        { state: "refused", sealed: false, replaced: false },
      ]);
      expect(world.askedAccounts).toHaveLength(2);
    }),
  );
  it(
    "waits, whole, for a worker that knows its partner (T44)",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by);
      await world.work({});
      const [row] = await rows(world, by.shop);
      expect(row).toMatchObject({ state: "checking", sealed: true });
      for (const other of [{ provider: "autre" }, { environment: "autre" }]) {
        world.clock.advance(10 * MINUTE);
        await world.work({ partner: { ...world.partner, ...other } });
        expect(world.askedAccounts).toEqual([]);
      }
      world.clock.advance(10 * MINUTE);
      await world.work();
      expect(await states(world, by)).toEqual(["verified"]);
    }),
  );
  it(
    "keeps the number as it was sealed: another one can't be put in its place",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by);
      const [row] = await rows(world, by.shop);
      const sealed = sealNumber(payoutKeys(world.auth.pickupKey), randomId("pac"), "+22670000012");
      await expect(
        world.sql`UPDATE app.payout_account SET number_sealed = ${sealed}, version = version + 1 WHERE id = ${row?.id ?? ""}`,
      ).rejects.toThrow(/keeps what it is/u);
    }),
  );
  it(
    "is refused once the name it was given under is corrected: before it's asked, while it is, or after a yes",
    trial(async (world) => {
      const by = await verified(world, { shop: "Boutique Wend-Kuni", owner: "Awa Sawadogo" });
      const names = ["Awa Marie Sawadogo", "Awa M. Sawadogo", "Marie Sawadogo"];
      const corrected = () => nameThem(world.sql, by.shop, "owner", names.shift() ?? "");
      const shown = async () => accountOf(await view(world, by));
      const events = async () =>
        (
          await world.sql<{ payload: Json }[]>`
            SELECT payload FROM app.outbox_event WHERE event_type = 'payout_account.checked'
              AND payload->>'merchant_id' = ${by.shop.merchant} ORDER BY occurred_at`
        ).map(({ payload }) => payload["state"]);

      await given(world, by, { holder: "owner" });
      await corrected();
      expect(await shown()).toMatchObject({ state: "refused", holder: "owner" });
      await world.work();
      // Nobody asked the partner about a name that isn't theirs, and the number is gone.
      expect(world.askedAccounts).toEqual([]);
      expect(await rows(world, by.shop)).toMatchObject([{ state: "refused", sealed: false, code: null }]);

      await given(world, by, { holder: "owner" });
      world.script.account = async () => {
        await corrected();
        return { status: "verified", providerReference: "late", code: "DONE" };
      };
      await world.work();
      world.script.account = null;
      expect((await rows(world, by.shop))[1]).toMatchObject({ state: "refused", sealed: false, code: "DONE" });
      expect(await events()).toEqual(["refused", "refused"]);

      await given(world, by, { holder: "owner" });
      await world.work();
      expect(await shown()).toMatchObject({ state: "verified" });
      await corrected();
      const refused = await shown();
      expect(refused).toMatchObject({ state: "refused" });
      expect(refused).not.toHaveProperty("verified_at");
      // The partner's word is kept as it was given, about the name it was asked under.
      expect((await rows(world, by.shop))[2]).toMatchObject({ state: "verified", name: "Awa M. Sawadogo" });

      // The owner's name has nothing to do with an account in the shop's.
      await given(world, by, { holder: "shop" });
      await world.work();
      await nameThem(world.sql, by.shop, "owner", "Awa Sawadogo");
      expect(await shown()).toMatchObject({ state: "verified", holder: "shop" });
    }),
  );
  it(
    "is settled by the worker that holds its job, not by one whose turn is over (T54)",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by);
      const [row] = await rows(world, by.shop);
      let late = true;
      world.script.account = async () => {
        if (!late) return { status: "refused", providerReference: null, code: "REFUSED" };
        late = false;
        // Its lease runs out while the partner looks: another worker takes the job, and says what it was told.
        world.clock.advance(HOUR);
        await world.work();
        return { status: "verified", providerReference: "late", code: "DONE" };
      };
      await world.work();
      expect(world.askedAccounts.map(({ reference }) => reference)).toEqual([row?.id, row?.id]);
      expect(await rows(world, by.shop)).toMatchObject([{ state: "refused", code: "REFUSED", theirs: null }]);
    }),
  );
  it(
    "keeps its job when the first worker comes back and nobody has settled it (T54)",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by);
      let late = true;
      world.script.account = async () => {
        if (!late) return { status: "pending", providerReference: null, code: "IN_PROGRESS" };
        late = false;
        world.clock.advance(HOUR);
        await world.work();
        return { status: "verified", providerReference: "late", code: "DONE" };
      };
      await world.work();
      expect(await rows(world, by.shop)).toMatchObject([{ state: "checking", sealed: true, code: "IN_PROGRESS" }]);
    }),
  );
  it(
    "leaves the job for a later try when the partner's server can't be reached",
    trial(async (world) => {
      const by = await verified(world);
      await given(world, by);
      world.script.account = () => Promise.reject(new PartnerUnreachable("a test's silence"));
      await world.work();
      expect(await states(world, by)).toEqual(["checking"]);
      expect(await world.late()).toEqual([]);
      await world.pass(HOUR);
      expect(await world.late()).toEqual(["payouts 1"]);
      world.script.account = null;
      await world.pass(HOUR);
      expect(await states(world, by)).toEqual(["verified"]);
      expect(await world.late()).toEqual([]);
    }),
  );
});

describe("what waits for it (T42, T44; FQ125, FQ129)", () => {
  it(
    "holds a sale until the account is verified and its 72 hours are over, to the millisecond",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { payment, order, ...acts } = await paid(world);
      const by = await owned(world, order);
      const share = async () => {
        const page = readAs("getStudioPayment", await ask(world, finance, "GET", `/v1/studio/payments/${payment.id}`));
        const { state, reasons } = (page["order"] as Json)["share"] as Json;
        return [state, reasons];
      };
      await acts.price(15_000);
      await acts.handOver();
      await world.pass(48 * HOUR);
      expect(await share()).toEqual(["held", ["account_not_verified"]]);

      await given(world, by);
      const began = world.now().epochMicroseconds;
      await world.pass(HOUR);
      expect(accountOf(await view(world, by))).toMatchObject({ state: "verified" });
      expect(await share()).toEqual(["held", ["account_not_verified"]]);
      const left = Number((began - world.now().epochMicroseconds) / 1000n) + 72 * HOUR;
      world.clock.advance(left - 1);
      expect(await share()).toEqual(["held", ["account_not_verified"]]);
      expect(accountOf(await view(world, by))).toHaveProperty("payouts_wait_until");
      world.clock.advance(1);
      expect(await share()).toEqual(["payable", []]);
      expect(accountOf(await view(world, by))).not.toHaveProperty("payouts_wait_until");

      // Another account holds everything again, whatever the partner says of it.
      await given(world, by);
      expect(await share()).toEqual(["held", ["account_not_verified"]]);
      await world.work();
      expect(await share()).toEqual(["held", ["account_not_verified"]]);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${by.shop.merchant}`;
      await world.pass(72 * HOUR);
      expect(await share()).toEqual(["held", ["shop_restricted"]]);
    }),
  );
  it(
    "counts for the partner that holds the money alone, and only in the name verified now (T44)",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { payment, order, ...acts } = await paid(world);
      const by = await owned(world, order, { shop: "Boutique Wend-Kuni", owner: "Awa Sawadogo" });
      await acts.price(15_000);
      await acts.handOver();
      const share = async () => {
        const page = readAs("getStudioPayment", await ask(world, finance, "GET", `/v1/studio/payments/${payment.id}`));
        return ((page["order"] as Json)["share"] as Json)["state"];
      };
      const { provider, environment } = world.partner;
      for (const [from, state] of [
        [{ provider, environment }, "payable"],
        [{ provider: "autre", environment }, "held"],
        [{ provider, environment: "autre" }, "held"],
      ] as const) {
        await given(world, by, { holder: "owner" });
        await world.sql`UPDATE app.job SET state = 'done' WHERE kind = 'payout_account.check' AND state = 'queued'`;
        await verifiedBy(world, by.shop, from);
        world.clock.advance(72 * HOUR);
        expect([from, await share()]).toEqual([from, state]);
      }
      await given(world, by, { holder: "owner" });
      await world.pass(72 * HOUR);
      expect(await share()).toBe("payable");
      await nameThem(world.sql, by.shop, "owner", "Awa Marie Sawadogo");
      expect(await share()).toBe("held");
    }),
  );
  it(
    "holds it still when 72 hours pass and the partner never said yes",
    trial(async (world) => {
      const finance = await operator(world, "finance");
      const { payment, order, ...acts } = await paid(world);
      const by = await owned(world, order);
      await acts.price(15_000);
      await acts.handOver();
      for (const suffix of ["98", "99"]) {
        await given(world, by, { phone: numberEnding(suffix) });
        await world.pass(4 * DAY);
        const page = readAs("getStudioPayment", await ask(world, finance, "GET", `/v1/studio/payments/${payment.id}`));
        expect((page["order"] as Json)["share"]).toMatchObject({ state: "held", reasons: ["account_not_verified"] });
      }
    }),
  );
});
