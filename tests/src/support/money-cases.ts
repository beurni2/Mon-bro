// Who writes in a case about money, and what the server answers them (docs/plans/stage-4-disputes.md section 6): its
// buyer, the people of its shop and Studio's operators, over a payment's world (../money/payment-world.ts).
import { randomInt, randomUUID } from "node:crypto";
import { lockSwitches } from "@monbro/api/testing";
import { expect } from "vitest";
import { removeSwitches } from "../accounts.ts";
import { ask, people, readAs, someone, type Json, type StudioRole } from "../money/asks.ts";
import { OPENED } from "../money/orders.ts";
import type { PaymentWorld } from "../money/payment-world.ts";
import { randomId } from "../random.ts";

export const SHOP_PROBLEMS = ["not_supplied", "asked_more", "defective", "different"] as const;
export const PROBLEMS = ["not_confirmed", "refund_missing", ...SHOP_PROBLEMS, "other"] as const;
export type Problem = (typeof PROBLEMS)[number];
export type StaffRole = "owner" | "manager" | "sales_clerk" | "cashier" | "finance";

/** What a buyer writes, and never a shop's to read (T9). */
export const BUYERS_WORDS = "Le ventilateur ne marche pas. Appelez-moi au numéro que vous avez.";
/** What a shop writes, and never a buyer's to read (T9). */
export const SHOPS_WORDS = "Le modèle est encore en rayon, le client peut venir l'échanger.";

export interface Shop {
  readonly merchant: string;
  readonly branch: string;
}
/** The shop of an order. */
export async function shopOf(world: PaymentWorld, orderId: string): Promise<Shop> {
  const [row] = await world.sql<[Shop]>`
    SELECT b.merchant_id AS merchant, b.id AS branch
    FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${orderId}`;
  return row;
}
/** Someone who works for the shop: at every branch for its owner, else at the one named. */
export async function staff(world: PaymentWorld, shop: Shop, role: StaffRole): Promise<string> {
  const id = await someone(world);
  await world.sql`
    INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
    VALUES (${randomId("grt")}, ${shop.merchant}, ${role === "owner" ? null : shop.branch}, ${id}, ${role}, ${OPENED},
            ${OPENED}, ${OPENED})`;
  return id;
}
/** The shop's dossier, in a state. */
export async function dossier(world: PaymentWorld, shop: Shop, status: "approved" | "restricted"): Promise<void> {
  await world.sql`
    INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, version, created_at, updated_at)
    VALUES (${randomId("ver")}, ${shop.merchant}, 'approved', '{}', '[]'::jsonb, 1, ${OPENED}, ${OPENED})`;
  if (status === "restricted")
    await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
}

/** Studio's five switches, which off together at a branch suspend it (0013). */
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
type Feature = (typeof FEATURES)[number];
/** Features switched off, or on again, at the branch or its whole shop now, under the lock the server takes (S14). */
export const switched = (
  world: PaymentWorld,
  shop: Shop,
  admin: string,
  enabled: boolean,
  keys: readonly Feature[] = FEATURES,
  scope: "merchant" | "branch" = "branch",
) =>
  world.sql.begin(async (tx) => {
    const now = new Date(Number(world.now().epochMicroseconds / 1000n));
    const at = shop[scope];
    const column = tx(`${scope}_id`);
    await lockSwitches(tx, "whole");
    for (const key of keys) {
      const [was] = await tx<{ id: string; version: number }[]>`
        SELECT id, version FROM app.feature_switch WHERE ${column} = ${at} AND key = ${key}`;
      const [preview, one, version] = [randomId("fsp"), was?.id ?? randomId("fsw"), (was?.version ?? 0) + 1];
      await tx`
        INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                                impact_branches, impact_buyers, impact_open_requests, created_at, expires_at)
        VALUES (${preview}, ${admin}, ${key}, ${scope}, ${at}, ${enabled}, ${version - 1}, 1, 0, 0, ${OPENED}, '2099-01-01T00:00:00Z')`;
      await tx`
        INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name,
                                               scope_zone_id, scope_zone_name, enabled, reason, operator_id,
                                               impact_branches, impact_buyers, impact_open_requests, version,
                                               effective_at)
        SELECT ${randomId("fsc")}, ${preview}, ${one}, ${key}, ${scope}, ${at},
               ${scope === "branch" ? tx`b.name, z.id, z.name` : tx`m.business_name, NULL, NULL`}, ${enabled},
               'Essai du matin', ${admin}, 1, 0, 0, ${version}, ${now}
        FROM app.branch b JOIN app.zone z ON z.id = b.zone_id JOIN app.merchant m ON m.id = b.merchant_id
        WHERE b.id = ${shop.branch}`;
      await (was === undefined
        ? tx`
            INSERT INTO app.feature_switch (id, key, scope, scope_id, ${column}, enabled, version, created_at, changed_at)
            VALUES (${one}, ${key}, ${scope}, ${at}, ${at}, ${enabled}, 1, ${now}, ${now})`
        : tx`
            UPDATE app.feature_switch SET enabled = ${enabled}, version = ${version}, changed_at = ${now}
            WHERE id = ${one}`);
    }
  });
/** The branch suspended now, or its switches taken away again. */
export const suspended = (world: PaymentWorld, shop: Shop, admin: string, on = true) =>
  on ? switched(world, shop, admin, false) : world.sql.begin((tx) => removeSwitches(tx, [], [shop.merchant]));

/** A photo `owner` sent as a case's evidence: their own as a buyer, or for `merchant`; its checked copy is there. */
export async function evidence(
  world: PaymentWorld,
  owner: string,
  merchant: string | null = null,
  { status = "ready", purpose = "case_evidence" } = {},
): Promise<string> {
  const id = randomId("upl");
  const ready = status === "ready";
  await world.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, ${merchant}, ${owner}, ${purpose}, 'image/jpeg', 120000, ${status}, ${ready ? 98000 : null},
            ${ready ? 1200 : null}, ${ready ? 900 : null}, ${"2027-01-04T09:00:00Z"}, ${OPENED}, ${ready ? OPENED : null}, ${OPENED})`;
  if (ready)
    world.storage.objects.set(`monbro-private/checked/${id}`, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
  return id;
}

/** One write: its key, a new one unless a test repeats it, and the version read of what it changes. */
interface Written {
  readonly key?: string;
  readonly version?: number;
}
const written = ({ key = randomUUID(), version }: Written): Record<string, string> => ({
  "idempotency-key": key,
  ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }),
});
export const send = (world: PaymentWorld, who: string, path: string, body: Json, one: Written = {}) =>
  ask(world, who, "POST", path, body, written(one));

/** A buyer reports a problem with a payment. */
export const reportPath = "/v1/support-cases";
export const reporting = (paymentId: string, problem: string, more: Json = {}): Json => ({
  kind: "payment_problem",
  payment: { payment_id: paymentId, problem },
  statement: BUYERS_WORDS,
  ...more,
});
export async function report(world: PaymentWorld, buyer: string, paymentId: string, problem: Problem, more: Json = {}) {
  // Every account has a phone, whose last digits Studio reads.
  await world.sql`
    INSERT INTO app.user_phone (user_id, phone_e164, verified_at)
    VALUES (${buyer}, ${`+226${String(randomInt(10_000_000, 99_999_999))}`}, ${OPENED}) ON CONFLICT (user_id) DO NOTHING`;
  return readAs("createSupportCase", await send(world, buyer, reportPath, reporting(paymentId, problem, more)));
}
export const myCase = async (world: PaymentWorld, buyer: string, caseId: string) =>
  readAs("getSupportCase", await ask(world, buyer, "GET", `/v1/support-cases/${caseId}`));

/** The shop's cases at its branch. */
export const casesPath = ({ branch }: Shop) => `/v1/branches/${branch}/support-cases`;
export const shopsCases = async (world: PaymentWorld, who: string, shop: Shop, query = "") =>
  readAs("listBranchCases", await ask(world, who, "GET", `${casesPath(shop)}${query}`));
export const shopsCase = async (world: PaymentWorld, who: string, shop: Shop, id: string) =>
  readAs("getBranchCase", await ask(world, who, "GET", `${casesPath(shop)}/${id}`));
/** The one case the shop has. */
export async function onlyCase(world: PaymentWorld, who: string, shop: Shop): Promise<Json> {
  const [first, ...others] = (await shopsCases(world, who, shop))["items"] as Json[];
  if (first === undefined || others.length > 0) throw new Error("not one case");
  return first;
}
export const answerShop = async (world: PaymentWorld, who: string, shop: Shop, id: string, body: Json) =>
  readAs("addBranchCaseMessage", await send(world, who, `${casesPath(shop)}/${id}/messages`, body));

/** An operator, and the case as they read it. */
export const operator = (world: PaymentWorld, role: StudioRole) => someone(world, role);
export const studioPath = "/v1/studio/support-cases";
export const studioCase = async (world: PaymentWorld, who: string, caseId: string) =>
  readAs("getStudioSupportCase", await ask(world, who, "GET", `${studioPath}/${caseId}`));
const STUDIO = {
  actions: "updateStudioSupportCase",
  resolution: "resolveStudioSupportCase",
  "shop-messages": "writeToStudioCaseShop",
  "next-news": "promiseStudioCaseNews",
  decision: "decideStudioCase",
  "shop-appeal-answers": "answerStudioShopAppeal",
  proofs: "addStudioCaseProofs",
} as const;
/** An operator's step on a case, as it reads now. */
export async function studioStep(
  world: PaymentWorld,
  who: string,
  caseId: string,
  step: keyof typeof STUDIO,
  body: Json,
) {
  const { version } = await studioCase(world, who, caseId);
  const answer = await send(world, who, `${studioPath}/${caseId}/${step}`, body, { version: version as number });
  return answer.statusCode === 201 ? readAs(STUDIO[step], answer) : answer.json<Json>();
}
export const resolution = (message = "Le partenaire confirme votre paiement."): Json => ({
  ...{ action: "resolve", outcome: "closed", message, reason: "Vérifié avec le partenaire." },
});

/** What each decision open now would move, as an administrator previews it. */
export const previewed = async (world: PaymentWorld, admin: string, caseId: string) =>
  readAs("previewStudioCaseDecision", await ask(world, admin, "POST", `${studioPath}/${caseId}/decision-previews`));
/** What Studio writes to the buyer and to the shop when it decides, and why, for itself. */
export const TO_BUYER = "La boutique vous a bien fourni le ventilateur demandé.";
export const TO_SHOP = "Le dossier est clos : le ventilateur est conforme.";
export const DECISIONS_REASON = "Photos vérifiées, et l'accord lu.";
export const deciding = (preview: Json, decision: "supplied_as_agreed" | "given_back", more: Json = {}): Json => ({
  ...{ preview_id: preview["preview_id"], decision, message: TO_BUYER, shop_message: TO_SHOP },
  ...{ reason: DECISIONS_REASON, ...more },
});

/**
 * What a test may not find in an answer: words, ids, and fields' names, which it writes with their first quote (`"url`): an
 * id drawn at random can hold three letters by themselves.
 */
export function silentAbout(answer: unknown, ...what: readonly string[]): void {
  const text = JSON.stringify(answer);
  for (const one of what) expect(text).not.toContain(one);
}
/** An answer without its time, and without the times its photos' links work until. */
export function timeless(answer: Json): unknown {
  return JSON.parse(
    JSON.stringify(answer, (key, value: unknown) =>
      ["server_time", "url", "small_url", "url_expires_at"].includes(key) ? undefined : value,
    ),
  );
}
export { people };
