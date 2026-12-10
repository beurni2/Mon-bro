// M21 · Équipe: a merchant's staff grants as its owner reads them (`GET /v1/merchants/{id}/staff-grants`),
// the owner's invitation (`inviteStaff`, under the screen's held key: T54), revoking a grant and
// accepting one's own invitation (docs/plans/stage-1-app-pro-staff.md). The list holds other people's
// names and the last digits of their numbers, so it's kept in memory only: its key,
// `["merchant", id, "staff"]`, isn't one of PERSISTED's shapes (src/api/keys.ts), and the cache drops
// it with the merchant when the access goes (src/api/cache.ts). `ownGrant` keeps exactly the
// contract's `StaffGrant` fields (a whitelist: a field the server adds later never reaches a screen).
// Revoking and accepting take no idempotency key (the contract doesn't mark them idempotent): a
// second acceptance answers the active grant; revoking one already revoked or expired answers it as
// it is, nothing written (the api lane's `revokeStaffGrant`), so the screen shows "Accès retiré"
// only for an answer whose status is `revoked` with its `revoked_at`, and the owner's own grant
// answers STATE_CONFLICT.
import { commandHeaders } from "./commands.ts";
import type { ApiRequest } from "./http.ts";
import { keys } from "./keys.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isStaffGrant, isStaffGrantList, type StaffGrantBody } from "./shapes.ts";

export type OwnGrant = {
  id: string;
  merchant_id: string;
  branch?: { id: string; merchant_id: string; name: string; zone: { id: string; name: string } };
  role: StaffGrantBody["role"];
  capabilities: string[];
  status: StaffGrantBody["status"];
  member: { display_name?: string; phone_suffix: string };
  invited_at: string;
  accepted_at?: string;
  expires_at?: string;
  revoked_at?: string;
};

const optional = <K extends string>(key: K, value: string | undefined) =>
  (value === undefined ? {} : { [key]: value }) as Partial<Record<K, string>>;

/** A grant, field by field. */
export function ownGrant(grant: StaffGrantBody): OwnGrant {
  const branch = grant.branch;
  return {
    id: grant.id,
    merchant_id: grant.merchant_id,
    ...(branch
      ? {
          branch: {
            id: branch.id,
            merchant_id: branch.merchant_id,
            name: branch.name,
            zone: { id: branch.zone.id, name: branch.zone.name },
          },
        }
      : {}),
    role: grant.role,
    capabilities: [...grant.capabilities],
    status: grant.status,
    member: { ...optional("display_name", grant.member.display_name), phone_suffix: grant.member.phone_suffix },
    invited_at: grant.invited_at,
    ...optional("accepted_at", grant.accepted_at),
    ...optional("expires_at", grant.expires_at),
    ...optional("revoked_at", grant.revoked_at),
  };
}

export const staffKey = (merchantId: string) => keys.merchant(merchantId, "staff");

export const staffQuery = (send: Send, merchantId: string) => async (): Promise<Fetched<OwnGrant[]>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/merchants/{merchant_id}/staff-grants", params: { merchant_id: merchantId } },
    isStaffGrantList,
  );
  // Another merchant's grant in the answer is no answer (T9 is the server's; the app doesn't show it).
  if (
    answer.data.items.some(
      (grant) => grant.merchant_id !== merchantId || (grant.branch && grant.branch.merchant_id !== merchantId),
    )
  )
    throw new FailureError({ kind: "unavailable" });
  return { data: answer.data.items.map(ownGrant), at: answer.at };
};

/** What an owner sends to invite someone: the number, the role and the branch (no name: T21). */
export type Invitation = {
  phone: string;
  role: "manager" | "sales_clerk" | "cashier" | "finance";
  branch_id: string;
};

async function grantOf(
  send: Send,
  request: ApiRequest,
  check: (grant: OwnGrant) => boolean,
): Promise<Fetched<OwnGrant>> {
  const answer = await fetched(send, request, isStaffGrant);
  const grant = ownGrant(answer.data);
  if (!check(grant)) throw new FailureError({ kind: "unavailable" });
  return { data: grant, at: answer.at };
}

export const inviteStaff = (send: Send, key: string, merchantId: string, body: Invitation) =>
  grantOf(
    send,
    {
      method: "POST",
      path: "/v1/merchants/{merchant_id}/staff-grants",
      params: { merchant_id: merchantId },
      body,
      headers: commandHeaders(key),
    },
    (grant) =>
      grant.merchant_id === merchantId &&
      grant.branch?.id === body.branch_id &&
      grant.branch.merchant_id === merchantId,
  );

export const revokeGrant = (send: Send, grantId: string) =>
  grantOf(
    send,
    { method: "POST", path: "/v1/staff-grants/{grant_id}/revocation", params: { grant_id: grantId } },
    (grant) => grant.id === grantId,
  );

export const acceptGrant = (send: Send, grantId: string) =>
  grantOf(
    send,
    { method: "POST", path: "/v1/staff-grants/{grant_id}/acceptance", params: { grant_id: grantId } },
    (grant) => grant.id === grantId,
  );
