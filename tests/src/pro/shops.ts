// Espace Pro's tests' own shops (docs/plans/stage-1-merchants.md, "Tests first"): a merchant
// registered through the API by a buyer who becomes its owner, and staff whose grants are planted
// directly, as invitations arrive with slice 7. Everything goes with the kit's accounts and the
// places' localities (../accounts.ts `removeMerchants`).
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { Json, Kit } from "../identity/kit.ts";
import { buyer, call, uid } from "../geography/places.ts";

export type Person = Awaited<ReturnType<typeof buyer>>;

/** A registration's body, in `zoneId`, selling `categoryIds`. */
export function registration(zoneId: string, categoryIds: readonly string[], overrides: Json = {}): Json {
  return {
    business_name: "Maison Awa",
    business_phone: "+22670123456",
    category_ids: [...categoryIds],
    first_branch: {
      name: "Maison Awa",
      address: "Avenue Kwame Nkrumah, porte 12",
      landmark: "Face à la pharmacie",
      hours: [
        { day: "saturday", opens: "09:00", closes: "13:00" },
        { day: "monday", opens: "08:00", closes: "19:00" },
      ],
      zone_id: zoneId,
    },
    ...overrides,
  };
}

/** POST /v1/merchants with a fresh Idempotency-Key, unless one is given. */
export function register(
  kit: Kit,
  token: string | undefined,
  payload: Json,
  key: string = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/merchants", token, { payload, headers: { "idempotency-key": key } });
}

export interface Shop {
  readonly owner: Person;
  readonly merchantId: string;
  readonly branchId: string;
  readonly merchant: Json;
}

/** A merchant registered through the API by a new buyer, its owner. */
export async function shop(
  kit: Kit,
  zoneId: string,
  categoryIds: readonly string[],
  overrides: Json = {},
): Promise<Shop> {
  const owner = await buyer(kit);
  const answer = await register(kit, owner.access, registration(zoneId, categoryIds, overrides));
  if (answer.statusCode !== 201)
    throw new Error(`shops: registering answered ${String(answer.statusCode)} ${answer.body}`);
  const merchant = answer.json<Json>();
  const branches = merchant["branches"] as Json[];
  return { owner, merchantId: merchant["id"] as string, branchId: branches[0]?.["id"] as string, merchant };
}

/** A branch added through the API by the merchant's owner. */
export async function addBranch(kit: Kit, at: Shop, zoneId: string, name: string): Promise<string> {
  const answer = await call(kit, "POST", `/v1/merchants/${at.merchantId}/branches`, at.owner.access, {
    payload: { name, address: "Rue 4", hours: [], zone_id: zoneId },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`shops: adding a branch answered ${String(answer.statusCode)}`);
  return answer.json<Json>()["id"] as string;
}

export interface Terms {
  readonly startsAt?: string;
  readonly endsAt?: string;
  readonly revokedAt?: string;
}

/** A new buyer given `role` at `branchId` of `merchantId` by a grant planted directly. */
export async function staff(
  kit: Kit,
  merchantId: string,
  branchId: string,
  role: "manager" | "sales_clerk" | "cashier" | "finance",
  terms: Terms = {},
): Promise<Person> {
  const person = await buyer(kit);
  const starts = terms.startsAt ?? "2026-12-01T08:00:00Z";
  await kit.sql`
    INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, ends_at, revoked_at,
                                 created_at, updated_at)
    VALUES (${uid("grt")}, ${merchantId}, ${branchId}, ${person.id}, ${role}, ${starts}, ${terms.endsAt ?? null},
            ${terms.revokedAt ?? null}, ${starts}, ${starts})`;
  return person;
}

/** Sets the merchant's verification's state directly, as Studio's decisions will (slice 5). */
export async function verify(
  kit: Kit,
  merchantId: string,
  status: string,
  activities: readonly string[] = [],
): Promise<void> {
  await kit.sql`
    UPDATE app.verification SET status = ${status}, permitted_activities = ${activities as string[]}
    WHERE merchant_id = ${merchantId}`;
}
