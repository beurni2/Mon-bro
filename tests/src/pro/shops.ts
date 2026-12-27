// Espace Pro's tests' own shops (docs/plans/stage-1-merchants.md, "Tests first"): a merchant
// registered through the API by a buyer who becomes its owner, and staff whose grants are planted
// directly, as invitations arrive with slice 7. Everything goes with the kit's accounts and the
// places' localities (../accounts.ts `removeMerchants`).
import { randomInt, randomUUID } from "node:crypto";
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

export type UploadPurpose = "branch_photo" | "verification_document" | "catalog_photo" | "offer_photo";

export interface PlantedUpload {
  readonly status?: "pending" | "processing" | "ready" | "rejected";
  readonly contentType?: "image/jpeg" | "image/png" | "application/pdf";
  readonly width?: number;
  readonly height?: number;
}

/**
 * An upload planted directly, as the worker leaves it (slice 5u): by default ready, with its checked
 * copy in the fake Storage, so a read URL can be signed for it.
 */
export async function plantUpload(
  kit: Kit,
  merchantId: string,
  uploaderId: string,
  purpose: UploadPurpose,
  planted: PlantedUpload = {},
): Promise<string> {
  const id = uid("upl");
  const status = planted.status ?? "ready";
  const contentType = planted.contentType ?? (purpose === "verification_document" ? "application/pdf" : "image/jpeg");
  const ready = status === "ready";
  const image = ready && contentType !== "application/pdf";
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, rejection,
                            ready_byte_size, width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, ${merchantId}, ${uploaderId}, ${purpose}, ${contentType}, 120000, ${status},
            ${status === "rejected" ? "type" : null}, ${ready ? 98000 : null},
            ${image ? (planted.width ?? 1200) : null}, ${image ? (planted.height ?? 900) : null},
            '2026-12-02T10:38:00Z', '2026-12-02T08:40:00Z', ${ready ? "2026-12-02T08:41:00Z" : null},
            '2026-12-02T08:41:00Z')`;
  if (ready) {
    kit.storage.objects.set(`monbro-private/checked/${id}`, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType,
      cacheControl: "no-store",
    });
  }
  return id;
}

/** PATCH /v1/branches/{id} with `payload`, at the branch's current version unless `version` is given. */
export async function patchBranch(
  kit: Kit,
  token: string,
  branchId: string,
  payload: Json,
  version?: number,
): Promise<LightMyRequestResponse> {
  const current = version ?? ((await kit.get(`/v1/branches/${branchId}`, token)).json<Json>()["version"] as number);
  return call(kit, "PATCH", `/v1/branches/${branchId}`, token, {
    payload,
    headers: { "if-match": `"${String(current)}"` },
  });
}

/** Gives the shop's first branch a ready photo of its owner's, through the API: then it can be submitted. */
export async function withPhoto(kit: Kit, at: Shop): Promise<string> {
  const photo = await plantUpload(kit, at.merchantId, at.owner.id, "branch_photo");
  const answer = await patchBranch(kit, at.owner.access, at.branchId, { photo_upload_ids: [photo] });
  if (answer.statusCode !== 200) throw new Error(`shops: attaching a photo answered ${String(answer.statusCode)}`);
  return photo;
}

/** POST /v1/merchants/{id}/verification-submissions with a fresh Idempotency-Key, unless one is given. */
export function submit(
  kit: Kit,
  token: string | undefined,
  merchantId: string,
  payload: Json = { documents: [] },
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/merchants/${merchantId}/verification-submissions`, token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

/** An answer as T7 compares two: its status, its headers but the date, length and request id, its body but the request id. */
export function comparable(answer: LightMyRequestResponse): Json {
  const varying = new Set(["date", "content-length", "x-request-id"]);
  const headers = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !varying.has(name)));
  const body = Object.fromEntries(Object.entries(answer.json<Json>()).filter(([name]) => name !== "request_id"));
  return { status: answer.statusCode, headers, body };
}

/**
 * Lists `phone` among `dev`'s test numbers in this kit's API (`auth.testCodes`), as DEV_TEST_CODES
 * lists the founder's on `dev`: `inviteStaff` invites no other number there (T60). Its code stays
 * the recording SMS's own, so the kit signs in with it as with any other.
 */
export function listed(kit: Kit, phone: string): string {
  (kit.auth.testCodes as Map<string, string>).set(phone, String(randomInt(100000, 1000000)));
  return phone;
}

const HOURS: readonly Json[] = [{ day: "monday", opens: "08:00", closes: "18:00" }];

/** Adds an address a moment after the shop's file was sent: it has a check of its own (FQ146), not sent yet. */
export async function addLater(kit: Kit, at: Shop, zoneId: string, name: string): Promise<string> {
  kit.clock.advance(1000);
  return addBranch(kit, at, zoneId, name);
}

/** Gives an address what its check asks for, through the API: its hours and a photo. The photo's id. */
export async function readyAddress(kit: Kit, at: Shop, branchId: string): Promise<string> {
  const photo = await plantUpload(kit, at.merchantId, at.owner.id, "branch_photo");
  const answer = await patchBranch(kit, at.owner.access, branchId, { hours: [...HOURS], photo_upload_ids: [photo] });
  if (answer.statusCode !== 200) throw new Error(`shops: readying an address answered ${answer.body}`);
  return photo;
}

/** POST /v1/branches/{id}/check-submissions with a fresh Idempotency-Key, unless one is given. */
export function sendCheck(
  kit: Kit,
  token: string | undefined,
  branchId: string,
  payload: Json = { document_upload_ids: [] },
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${branchId}/check-submissions`, token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

/** Approves an address's own check directly, as Studio's decision does (./studio-branch-checks.test.ts). */
export async function checkApproved(kit: Kit, branchId: string): Promise<void> {
  await kit.sql`
    INSERT INTO app.branch_check (branch_id, merchant_id, state, requested_items, submitted_at, decided_at, version,
                                  created_at, updated_at)
    SELECT id, merchant_id, 'approved', '[]'::jsonb, created_at, created_at, 2, created_at, created_at
    FROM app.branch WHERE id = ${branchId}`;
}
