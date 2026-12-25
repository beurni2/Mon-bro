// The names Mon Bro verified for a shop, which its payout account must be in (the contract's decideVerification,
// recordVerifiedOwnerName and getStudioVerification; S03; FQ129; T6, T7, T9, T24, T54, T55;
// docs/plans/stage-4-payout-account.md section 2): the business's, as it was when Studio decided, and its owner's, for
// administration alone. ./studio-verification.test.ts has the decisions themselves,
// ../money/payout-account.test.ts what a name's correction does to an account.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import { inTurn } from "../money/payment-world.ts";
import { shop, submit, withPhoto, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let zoneId: string;
let rizId: string;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  zoneId = (await places.zone(city.id, true, `Gounghin ${tag}`)).id;
  rizId = (await places.category(true, undefined, `Riz ${tag}`)).id;
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const OWNER = "Awa Sawadogo";
const CORRECTED = "Awa Sawadogo Ouédraogo";
const WHY = "Le prénom de la pièce est Awa Marie.";
const APPROVE = { decision: "approve", permitted_activities: ["answer_requests"] } as const;

interface Submitted extends Shop {
  readonly id: string;
}
async function submitted(): Promise<Submitted> {
  const boutique = await shop(kit, zoneId, [rizId]);
  await withPhoto(kit, boutique);
  const answer = await submit(kit, boutique.owner.access, boutique.merchantId);
  if (answer.statusCode !== 201) throw new Error(`submitting answered ${answer.body}`);
  return { ...boutique, id: answer.json<Json>()["id"] as string };
}
const read = async (who: { access: string }, { id }: Submitted) =>
  (await kit.get(`/v1/studio/verifications/${id}`, who.access)).json<Json>();
const command = (
  path: "decisions" | "owner-name",
  who: { access: string } | null,
  { id }: Pick<Submitted, "id">,
  payload: Json,
  { version = 2, key = randomUUID() }: { version?: number | null; key?: string | null } = {},
) =>
  call(kit, "POST", `/v1/studio/verifications/${id}/${path}`, who?.access, {
    payload,
    headers: {
      ...(version === null ? {} : { "if-match": `"${String(version)}"` }),
      ...(key === null ? {} : { "idempotency-key": key }),
    },
  });
const decided = async (boutique: Submitted, payload: Json) => {
  const answer = await command("decisions", admin, boutique, payload);
  if (answer.statusCode !== 201) throw new Error(`deciding answered ${answer.body}`);
  return answer.json<Json>();
};
const kept = async ({ merchantId }: Shop) =>
  (
    await kit.sql<{ holder: string; name: string; recorded_by: string }[]>`
      SELECT holder, name, recorded_by FROM app.verified_name WHERE merchant_id = ${merchantId} ORDER BY seq`
  ).map(({ holder, name, recorded_by }) => [holder, name, recorded_by]);
const last = (dossier: Json) => (dossier["history"] as Json[]).at(-1);

const versionOf = async (boutique: Shop) =>
  (await kit.get(`/v1/merchants/${boutique.merchantId}`, boutique.owner.access)).json<{ version: number }>().version;
const renamed = (boutique: Shop, business_name: string, version: number) =>
  call(kit, "PATCH", `/v1/merchants/${boutique.merchantId}`, boutique.owner.access, {
    payload: { business_name },
    headers: { "if-match": `"${String(version)}"` },
  });

describe("the names a decision verifies", () => {
  it("send no code for an account while no partner is there to pay it (T44)", async () => {
    const boutique = await submitted();
    await decided(boutique, APPROVE);
    const before = kit.sms.sent.length;
    const answer = await call(
      kit,
      "POST",
      `/v1/merchants/${boutique.merchantId}/payout-account/codes`,
      boutique.owner.access,
      {
        payload: { installation_id: randomUUID() },
      },
    );
    expect([answer.statusCode, answer.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    expect(kit.sms.sent).toHaveLength(before);
  });

  it("keeps the shop's with its approval, and the owner's when the administrator gives it", async () => {
    const alone = await submitted();
    expect(await read(admin, alone)).not.toHaveProperty("verified_names");
    expect((await decided(alone, APPROVE))["verified_names"]).toEqual({ shop: "Maison Awa" });
    expect(await kept(alone)).toEqual([["shop", "Maison Awa", admin.id]]);

    const both = await submitted();
    const answer = await decided(both, { ...APPROVE, owner_name: OWNER });
    expect(answer["verified_names"]).toEqual({ shop: "Maison Awa", owner: OWNER });
    expect(last(answer)).toEqual({ status: "approved", at: expect.any(String) as string, by: "studio" });
    expect(await kept(both)).toEqual([
      ["shop", "Maison Awa", admin.id],
      ["owner", OWNER, admin.id],
    ]);
  });

  it("keeps the shop's with a restriction, and none with a refusal or a question", async () => {
    const restricted = await submitted();
    const why = { reason: "Justificatif manquant." };
    await decided(restricted, { decision: "restrict", permitted_activities: ["confirm_daily_prices"], ...why });
    expect(await kept(restricted)).toEqual([["shop", "Maison Awa", admin.id]]);
    for (const no of [
      { decision: "reject", ...why },
      { decision: "request_information", requested_items: ["identity_document"], ...why },
    ]) {
      const boutique = await submitted();
      expect(await decided(boutique, no)).not.toHaveProperty("verified_names");
      expect(await kept(boutique)).toEqual([]);
      // An owner's name goes with an approval alone.
      const other = await submitted();
      const refused = await command("decisions", admin, other, { ...no, owner_name: OWNER });
      expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([422, "INVALID_REQUEST"]);
    }
  });

  it("is the name Studio read: another one meanwhile makes its page out of date", async () => {
    const boutique = await submitted();
    const rename = (business_name: string, version: number) => renamed(boutique, business_name, version);
    const version = await versionOf(boutique);
    // The same name again changes nothing Studio read.
    expect((await rename("Maison Awa", version)).statusCode).toBe(200);
    expect((await read(admin, boutique))["version"]).toBe(2);
    expect((await rename("Moov Money", version + 1)).statusCode).toBe(200);
    const stale = await command("decisions", admin, boutique, APPROVE);
    expect([stale.statusCode, stale.json<Json>()]).toMatchObject([
      409,
      { code: "VERSION_CONFLICT", current_version: 3 },
    ]);
    expect((await command("decisions", admin, boutique, APPROVE, { version: 3 })).statusCode).toBe(201);
    expect(await kept(boutique)).toEqual([["shop", "Moov Money", admin.id]]);

    // Once decided, the shop may call itself something else: the verified name stays.
    expect((await rename("Wend Électronique", version + 2)).statusCode).toBe(200);
    expect(await read(admin, boutique)).toMatchObject({
      version: 4,
      merchant: { business_name: "Wend Électronique" },
      verified_names: { shop: "Moov Money" },
    });
  });
});

describe("the shop's row before its verification (T24; ADR-077)", () => {
  it("lets a rename and a decision made at the same moment end, whichever comes first", async () => {
    const orders = [
      ["rename", "decide"],
      ["decide", "rename"],
    ] as const;
    for (const order of orders) {
      const boutique = await submitted();
      const version = await versionOf(boutique);
      const answers: Record<string, unknown> = {};
      const acts = {
        rename: async () => {
          answers["rename"] = (await renamed(boutique, "Moov Money", version)).statusCode;
        },
        decide: async () => {
          answers["decide"] = (await command("decisions", admin, boutique, APPROVE)).statusCode;
        },
      };
      // Each is stopped at the shop's row, and holds nothing the other needs.
      await inTurn(
        kit,
        (tx) => tx`SELECT 1 FROM app.merchant WHERE id = ${boutique.merchantId} FOR UPDATE`,
        order.map((one) => acts[one]),
        async () => {
          await kit.sql`SELECT 1 FROM app.verification WHERE id = ${boutique.id} FOR UPDATE NOWAIT`;
        },
      );
      expect(answers["rename"], order.join()).toBe(200);
      // A decision after the rename read a page out of date; one before it verified the name it read.
      expect([201, 409], order.join()).toContain(answers["decide"]);
      const names = await kept(boutique);
      expect(names, order.join()).toEqual(answers["decide"] === 201 ? [["shop", "Maison Awa", admin.id]] : []);
    }
  });

  it("holds for a name written down too", async () => {
    const boutique = await submitted();
    await decided(boutique, APPROVE);
    let answer = 0;
    await inTurn(
      kit,
      (tx) => tx`SELECT 1 FROM app.merchant WHERE id = ${boutique.merchantId} FOR UPDATE`,
      [
        async () => {
          answer = (await command("owner-name", admin, boutique, { owner_name: OWNER }, { version: 3 })).statusCode;
        },
      ],
      async () => {
        await kit.sql`SELECT 1 FROM app.verification WHERE id = ${boutique.id} FOR UPDATE NOWAIT`;
      },
    );
    expect(answer).toBe(201);
  });
});

describe("recordVerifiedOwnerName", () => {
  it("writes the owner's name down once the shop is decided, then corrects it with a reason", async () => {
    const boutique = await submitted();
    await decided(boutique, APPROVE);
    const first = await command("owner-name", admin, boutique, { owner_name: OWNER }, { version: 3 });
    expect(first.statusCode).toBe(201);
    expect(first.json<Json>()).toMatchObject({
      status: "approved",
      version: 4,
      permitted_activities: ["answer_requests"],
      verified_names: { shop: "Maison Awa", owner: OWNER },
    });
    const step = { status: "approved", at: expect.any(String) as string, by: "studio", recorded: "owner_name" };
    expect(last(first.json<Json>())).toEqual(step);

    const without = await command("owner-name", admin, boutique, { owner_name: CORRECTED }, { version: 4 });
    expect([without.statusCode, without.json<Json>()]).toMatchObject([
      422,
      { code: "INVALID_REQUEST", param: "reason" },
    ]);
    const second = await command("owner-name", admin, boutique, { owner_name: CORRECTED, reason: WHY }, { version: 4 });
    expect(second.json<Json>()).toMatchObject({ version: 5, verified_names: { owner: CORRECTED } });
    expect(last(second.json<Json>())).toEqual({ ...step, reason: WHY });
    expect(await kept(boutique)).toEqual([
      ["shop", "Maison Awa", admin.id],
      ["owner", OWNER, admin.id],
      ["owner", CORRECTED, admin.id],
    ]);
    // The audit keeps who, what and why, in the operator's words: the name isn't in it unless they wrote it there.
    const audits = await kit.sql`
      SELECT actor_id, action, reason FROM app.audit_event
      WHERE target_id = ${boutique.id} AND action = 'verification.record_owner_name' ORDER BY occurred_at, reason NULLS FIRST`;
    expect(audits).toEqual([
      { actor_id: admin.id, action: "verification.record_owner_name", reason: null },
      { actor_id: admin.id, action: "verification.record_owner_name", reason: WHY },
    ]);
    // The shop reads neither the name nor that one was written.
    const shops = await kit.get(`/v1/merchants/${boutique.merchantId}`, boutique.owner.access);
    expect(shops.body).not.toMatch(/Sawadogo|owner_name|verified_name|Marie/u);
  });

  it("shows the owner's name, and why it was corrected, to administration alone (T9)", async () => {
    const boutique = await submitted();
    await decided(boutique, { ...APPROVE, owner_name: OWNER });
    await command("owner-name", admin, boutique, { owner_name: CORRECTED, reason: WHY }, { version: 3 });
    expect(await read(admin, boutique)).toMatchObject({ verified_names: { shop: "Maison Awa", owner: CORRECTED } });
    const answer = await kit.get(`/v1/studio/verifications/${boutique.id}`, support.access);
    expect(answer.json<Json>()["verified_names"]).toEqual({ shop: "Maison Awa" });
    expect(last(answer.json<Json>())).toEqual({
      ...{ status: "approved", at: expect.any(String) as string, by: "studio", recorded: "owner_name" },
    });
    expect(answer.body).not.toMatch(/Sawadogo|Marie/u);
  });

  it("leaves what the shop reads of its decision as it was", async () => {
    const boutique = await submitted();
    await decided(boutique, {
      ...{ decision: "restrict", permitted_activities: ["answer_requests"], reason: "Justificatif manquant." },
    });
    await command("owner-name", admin, boutique, { owner_name: OWNER }, { version: 3 });
    expect(await read(admin, boutique)).toMatchObject({ status: "restricted", requested_items: [], version: 4 });
    const theirs = (await kit.get(`/v1/merchants/${boutique.merchantId}`, boutique.owner.access)).json<{
      verification: Json;
    }>();
    expect(theirs.verification).toMatchObject({ status: "restricted", reason: "Justificatif manquant." });
  });

  it("waits for the decision: STATE_CONFLICT before it, and after a refusal", async () => {
    const boutique = await submitted();
    const says = async (version: number) => {
      const answer = await command("owner-name", admin, boutique, { owner_name: OWNER }, { version });
      return [answer.statusCode, answer.json<Json>()["code"]];
    };
    expect(await says(2)).toEqual([409, "STATE_CONFLICT"]);
    await decided(boutique, { decision: "reject", reason: "Boutique introuvable." });
    expect(await says(3)).toEqual([409, "STATE_CONFLICT"]);
    expect(await kept(boutique)).toEqual([]);
  });

  it("checks the version and the key, and writes once for one key (T54)", async () => {
    const boutique = await submitted();
    await decided(boutique, APPROVE);
    const body = { owner_name: OWNER };
    const refusal = async (version: number | null, key: string | null) => {
      const answer = await command("owner-name", admin, boutique, body, { version, key });
      const { code, param, current_version } = answer.json<Json>();
      return [answer.statusCode, code, param ?? current_version];
    };
    expect(await refusal(3, null)).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    expect(await refusal(null, randomUUID())).toEqual([422, "INVALID_REQUEST", "If-Match"]);
    expect(await refusal(2, randomUUID())).toEqual([409, "VERSION_CONFLICT", 3]);
    const key = randomUUID();
    const first = await command("owner-name", admin, boutique, body, { version: 3, key });
    const again = await command("owner-name", admin, boutique, body, { version: 3, key });
    const bare = (answer: typeof first) => ({ ...answer.json<Json>(), branches: null });
    expect([again.statusCode, bare(again)]).toEqual([201, bare(first)]);
    const other = await command("owner-name", admin, boutique, { owner_name: CORRECTED }, { version: 3, key });
    expect([other.statusCode, other.json<Json>()["code"]]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await kept(boutique)).toHaveLength(2);
  });

  it("is administration's alone, and a guessed id learns nothing (T7)", async () => {
    const boutique = await submitted();
    await decided(boutique, APPROVE);
    const asks = async (who: { access: string } | null, at: Pick<Submitted, "id"> = boutique, key?: null) => {
      const answer = await command(
        "owner-name",
        who,
        at,
        { owner_name: OWNER },
        { version: 3, ...(key === null ? { key } : {}) },
      );
      return [answer.statusCode, answer.json<Json>()["code"]];
    };
    for (const who of [support, finance, boutique.owner]) expect(await asks(who)).toEqual([403, "FORBIDDEN"]);
    expect(await asks(null)).toEqual([401, "UNAUTHENTICATED"]);
    expect(await asks(admin, { id: "ver_absent" })).toEqual([404, "NOT_FOUND"]);
    expect(await asks(admin, { id: "ver_absent" }, null)).toEqual([404, "NOT_FOUND"]);
    expect(await kept(boutique)).toHaveLength(1);
  });
});
