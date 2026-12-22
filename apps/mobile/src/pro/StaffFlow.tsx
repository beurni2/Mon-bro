// M21 · Équipe as a person uses it, in the Boutique tab (spec §18; ux §26;
// docs/plans/stage-1-app-pro-staff.md):
// - `TeamFlow` (F19): the merchant's grants (src/api/staff.ts, memory only), the owner first, then
//   each grant at the active branch that is active or invited, in the server's order. Only for
//   whoever holds `manage_staff` at the active branch, which only the owner does
//   (services/api/src/authz/capabilities.ts); anyone else gets F11's refusal and nothing is read.
// - `InviteFlow` (F43): the number, the branch and the role, sent once under one key for every retry
//   of the same invitation (T54); then where it waits.
// - `MemberFlow` (F44): the grant's rights as the server gives them; revoking asks first, then F45.
//   Revoking isn't idempotent: a STATE_CONFLICT reads the team again, and a grant it shows revoked
//   was revoked by an earlier try whose answer was lost.
// - `InvitationFlow` (F20): an invitation listed in `GET /v1/me/pro` for the signed-in person,
//   accepted once; the branch then becomes the active one. Opened from Boutique's invitation card.
// A refused read (the right or the merchant gone) reads Espace Pro's context again, so the gate says
// where it stands. Offline, the team read earlier in this session shows with the time of its answer,
// and every command is held (T52).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";

import { formatDateTime } from "@monbro/domain/format";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { meQuery } from "../api/profile.ts";
import type { InvitationBody } from "../api/shapes.ts";
import { acceptGrant, inviteStaff, revokeGrant, staffKey, staffQuery, type OwnGrant } from "../api/staff.ts";
import { tp } from "../copy/index.ts";
import { AccessDenied } from "../screens/Branches.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import {
  StaffInvitation,
  StaffInvite,
  StaffInviteSent,
  StaffMember,
  StaffRevokeAsk,
  StaffRevoked,
  StaffTeam,
  type Name,
} from "../screens/Staff.tsx";
import { useAndroidBack } from "../nav/back.ts";
import { toE164 } from "../ui/fields.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { failureOf, stopKind, stopOf, useLost } from "./StorefrontFlow.tsx";
import {
  capabilityWords,
  mayManageStaff,
  memberName,
  notGrantedWords,
  roleWord,
  rolesLine,
  type Invitable,
} from "./words.ts";

/** The waits and the refusal before a team screen: the context read, a branch, the right. */
function useGate(context: ProContextState, testID: string): ReactNode | null {
  const header = useProHeader(context);
  const router = useRouter();
  const active = context.active;
  if (context.pro && !context.reading && !active) return <Redirect href="/pro/boutique" />;
  if (!active)
    return (
      <ProWaiting
        header={header}
        testID={testID}
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
      />
    );
  if (!mayManageStaff(active))
    return (
      <AccessDenied
        header={header}
        what="staff"
        role={rolesLine(active.roles)}
        onBack={() => {
          router.dismissTo("/pro/boutique");
        }}
      />
    );
  return null;
}

/** The merchant's grants, read afresh each time a team screen opens. */
function useTeam(merchantId: string) {
  const send = useApi();
  const team = useQuery({
    queryKey: staffKey(merchantId),
    queryFn: staffQuery(send, merchantId),
    refetchOnMount: "always",
  });
  useLost(team.error);
  return team;
}

const placeOf = (context: ProContextState, active: BranchAccess, grant?: OwnGrant) => ({
  business: context.merchant?.business_name ?? active.branch.name,
  zone: grant?.branch?.zone.name ?? active.branch.zone.name,
});

/** Who shows in the team: the owner's own grant apart, each grant at this branch someone holds or
 * may accept, in the server's order (active and invited first). */
const atBranch = (grants: readonly OwnGrant[], branchId: string) =>
  grants.filter(
    (grant) =>
      grant.role !== "owner" &&
      grant.branch?.id === branchId &&
      (grant.status === "active" || grant.status === "invited"),
  );

export function TeamFlow() {
  const context = useProContext();
  const gate = useGate(context, "staff-waiting");
  if (gate || !context.active) return gate;
  return <Team key={context.active.branch.id} context={context} active={context.active} />;
}

function Team({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const team = useTeam(active.branch.merchant_id);
  const retry = () => void team.refetch();
  if (!team.data) return <ProWaiting header={header} testID="staff-waiting" stopped={stopOf(team, retry)} />;
  const grants = team.data.data;
  const { business, zone } = placeOf(context, active);
  return (
    <StaffTeam
      header={header}
      acting={rolesLine(active.roles)}
      place={tp("branches.scope", { business, zone })}
      stale={online ? null : { refreshedAt: team.data.at, onRetry: retry }}
      owner={grants.some((grant) => grant.role === "owner" && grant.status === "active")}
      members={atBranch(grants, active.branch.id).map((grant) => ({
        id: grant.id,
        name: memberName(grant.member),
        role: roleWord(grant.role) ?? "",
        invited: grant.status === "invited",
      }))}
      onMember={(id) => {
        router.push({ pathname: "/pro/boutique/membre", params: { grant: id } });
      }}
      onInvite={() => {
        router.push("/pro/boutique/inviter");
      }}
    />
  );
}

export function InviteFlow() {
  const context = useProContext();
  const gate = useGate(context, "staff-waiting");
  if (gate || !context.active) return gate;
  return <Invite key={context.active.branch.id} context={context} active={context.active} />;
}

type Kind = "offline" | "unavailable";

function Invite({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const command = useCommand();
  const merchantId = active.branch.merchant_id;
  const business = context.merchant?.business_name ?? active.branch.name;
  /** The business's branches where this person manages the team, the active one first. */
  const branches = (context.pro?.branches ?? [])
    .filter((one) => one.branch.merchant_id === merchantId && mayManageStaff(one))
    .sort((a, b) => Number(b.branch.id === active.branch.id) - Number(a.branch.id === active.branch.id))
    .map((one) => ({ id: one.branch.id, label: tp("branches.scope", { business, zone: one.branch.zone.name }) }));
  const [phone, setPhone] = useState("");
  const [branchId, setBranchId] = useState(active.branch.id);
  const [role, setRole] = useState<Invitable | null>(null);
  const [errors, setErrors] = useState<{ phone?: string | undefined; role?: string | undefined }>({});
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Kind | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [sent, setSent] = useState<OwnGrant | null>(null);
  const flying = useRef(false);

  if (sent)
    return (
      <StaffInviteSent
        header={header}
        acting={rolesLine(active.roles)}
        number={memberName(sent.member)}
        role={roleWord(sent.role) ?? ""}
        scope={tp("branches.scope", { business, zone: sent.branch?.zone.name ?? active.branch.zone.name })}
        onBack={() => {
          router.dismissTo("/pro/boutique/equipe");
        }}
      />
    );

  /** The branch or the right is gone: Espace Pro is read again, and the gate shows where it stands. */
  function lost(words: string) {
    void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    setRefusal(words);
  }

  async function submit() {
    if (flying.current || !online) return;
    const e164 = toE164(phone);
    setErrors({
      phone: e164 ? undefined : tp("staff.errors.phone"),
      role: role ? undefined : tp("staff.errors.role"),
    });
    if (!e164 || !role) return;
    const body = { phone: e164, role, branch_id: branchId };
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const answer = await inviteStaff(send, command.key(JSON.stringify(body)), merchantId, body);
      command.settle();
      void client.invalidateQueries({ queryKey: staffKey(merchantId), exact: true });
      setSent(answer.data);
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") setStopped(failure.kind);
      else if (failure.kind === "invalid" && failure.param === "phone")
        setErrors((now) => ({ ...now, phone: tp("staff.errors.phoneInvalid") }));
      else if ((failure.kind === "invalid" || failure.kind === "missing") && failure.param === "branch_id")
        lost(tp("staff.errors.branchGone"));
      else if (failure.kind === "forbidden") lost(tp("register.errors.forbidden"));
      else if (failure.kind === "missing") lost(tp("register.errors.gone"));
      else if (failure.kind === "rateLimited") setStopped("unavailable");
      else setRefusal(tp("register.errors.invalid"));
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return (
    <StaffInvite
      header={header}
      acting={rolesLine(active.roles)}
      phone={phone}
      onPhone={(digits) => {
        setPhone(digits);
        setErrors((now) => ({ ...now, phone: undefined }));
      }}
      phoneError={errors.phone}
      branches={branches}
      branchId={branchId}
      onBranch={(chosen) => {
        if (!flying.current) setBranchId(chosen);
      }}
      role={role}
      onRole={(chosen) => {
        if (flying.current) return;
        setRole(chosen);
        setErrors((now) => ({ ...now, role: undefined }));
      }}
      roleError={errors.role}
      onSend={() => void submit()}
      busy={busy}
      stopped={stopped ? { kind: stopped, retry: () => void submit() } : null}
      refusal={refusal}
      offline={!online}
    />
  );
}

export function MemberFlow() {
  const { grant } = useLocalSearchParams<{ grant?: string }>();
  const context = useProContext();
  const gate = useGate(context, "staff-waiting");
  if (gate || !context.active) return gate;
  return (
    <Member
      key={`${context.active.branch.id}:${grant ?? ""}`}
      context={context}
      active={context.active}
      grantId={grant ?? ""}
    />
  );
}

function Member({ context, active, grantId }: { context: ProContextState; active: BranchAccess; grantId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const merchantId = active.branch.merchant_id;
  const team = useTeam(merchantId);
  const [asking, setAsking] = useState(false);
  /** The grant as the server revoked it: its `revoked_at`, the time of the answer that said so, and
   * the name F44 showed (the server sends a member's name only while the grant is active). */
  const [revoked, setRevoked] = useState<{ grant: OwnGrant; at: string; now: string; name: Name } | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Kind | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const flying = useRef(false);
  const acting = rolesLine(active.roles);
  const toTeam = () => {
    router.dismissTo("/pro/boutique/equipe");
  };
  /** The question closed, the access kept. After a try with no answer nobody knows that: the team is
   * read again, and shows it ended if it is. */
  const cancel = () => {
    if (stopped) void client.invalidateQueries({ queryKey: staffKey(merchantId), exact: true });
    setAsking(false);
    setStopped(null);
    setRefusal(undefined);
  };
  // Android's Back closes the question as « Annuler » does (F53), and waits for an answer on its way.
  useAndroidBack(
    asking && !revoked
      ? () => {
          if (!flying.current) cancel();
        }
      : null,
  );

  if (revoked) {
    const { business, zone } = placeOf(context, active, revoked.grant);
    return (
      <StaffRevoked
        header={header}
        acting={acting}
        name={revoked.name}
        business={business}
        zone={zone}
        at={revoked.at}
        now={revoked.now}
        invitation={!revoked.grant.accepted_at}
        onBack={toTeam}
      />
    );
  }
  const retry = () => void team.refetch();
  if (!team.data) return <ProWaiting header={header} testID="staff-waiting" stopped={stopOf(team, retry)} />;
  const grant = team.data.data.find((one) => one.id === grantId);
  // Not this merchant's, or not at the active branch (another branch chosen): the team instead.
  if (!grant || (grant.role !== "owner" && grant.branch?.id !== active.branch.id))
    return <Redirect href="/pro/boutique/equipe" />;
  const shown = grant;
  const holds = shown.status === "active" || shown.status === "invited";
  const revocable = shown.role !== "owner" && holds;
  const name = memberName(shown.member);
  const { business, zone } = placeOf(context, active, shown);

  async function revoke() {
    if (flying.current || !online) return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const answer = await revokeGrant(send, shown.id);
      void client.invalidateQueries({ queryKey: staffKey(merchantId), exact: true });
      // Revoked now, or by an earlier try whose answer was lost: F45. One that expired meanwhile is
      // answered as it is, nothing written: no revocation to claim.
      const at = answer.data.status === "revoked" ? answer.data.revoked_at : undefined;
      if (at) {
        setRevoked({ grant: answer.data, at, now: answer.at ?? at, name });
        return;
      }
      setAsking(false);
      setRefusal(tp("staff.errors.ended"));
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        setStopped(failure.kind);
        return;
      }
      if (failure.kind === "stateConflict") {
        // Only the owner's own grant, which isn't offered: the team is read again, and says where it stands.
        void client.invalidateQueries({ queryKey: staffKey(merchantId), exact: true });
        setAsking(false);
        setRefusal(tp("staff.errors.ended"));
        return;
      }
      if (failure.kind === "missing" || failure.kind === "forbidden") {
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        void client.invalidateQueries({ queryKey: staffKey(merchantId), exact: true });
        setAsking(false);
        setRefusal(tp("staff.errors.gone"));
        return;
      }
      // F44 has no field to correct: a rate limit or an answer the app doesn't expect is a pause.
      setStopped("unavailable");
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  if (asking)
    return (
      <StaffRevokeAsk
        header={header}
        acting={acting}
        name={name}
        business={business}
        zone={zone}
        invitation={shown.status === "invited"}
        onConfirm={() => void revoke()}
        onCancel={cancel}
        busy={busy}
        stopped={stopped ? { kind: stopped, retry: () => void revoke() } : null}
        refusal={refusal}
        offline={!online}
      />
    );
  return (
    <StaffMember
      header={header}
      acting={acting}
      name={name}
      scope={tp("branches.scope", { business, zone })}
      role={roleWord(shown.role) ?? ""}
      invited={shown.status === "invited"}
      ended={
        holds
          ? null
          : {
              kind: shown.status === "expired" ? "expired" : "revoked",
              at: shown.status === "expired" ? shown.expires_at : shown.revoked_at,
              now: team.data.at ?? undefined,
              invitation: !shown.accepted_at,
            }
      }
      granted={holds ? capabilityWords(shown.capabilities) : []}
      notGranted={holds ? notGrantedWords(shown.capabilities) : []}
      onRevoke={
        revocable
          ? () => {
              if (!online) return;
              setRefusal(undefined);
              setAsking(true);
            }
          : undefined
      }
      onBack={toTeam}
      refusal={refusal}
      offline={!online}
    />
  );
}

/** F20 from Boutique's invitation card: the invitation the context lists by its grant. */
export function InvitationFlow() {
  const { grant } = useLocalSearchParams<{ grant?: string }>();
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  if (!context.pro)
    return (
      <ProWaiting
        header={header}
        testID="staff-invitation-waiting"
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
      />
    );
  return (
    <Invitation
      key={grant ?? ""}
      context={context}
      invitation={context.pro.invitations.find((one) => one.grant_id === grant) ?? null}
      onDone={() => {
        router.dismissTo("/pro/boutique");
      }}
    />
  );
}

function Invitation({
  context,
  invitation,
  onDone,
}: {
  context: ProContextState;
  invitation: InvitationBody | null;
  onDone: () => void;
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send) });
  /** The invitation as first shown: still shown, as no longer valid, once the context drops it. */
  const [first] = useState(invitation);
  const [ended, setEnded] = useState(false);
  /** Accepted: Espace Pro, read again, no longer lists it; the screen is leaving, not ended. */
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Kind | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const flying = useRef(false);
  const shown = invitation ?? first;
  if (!shown) return <Redirect href="/pro/boutique" />;
  const gone = !accepted && (ended || invitation === null);
  const now = context.answer?.at ?? shown.invited_at;

  async function accept() {
    if (flying.current || accepted || !shown || gone || !online) return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const answer = await acceptGrant(send, shown.grant_id);
      setAccepted(true);
      // The branch it opens becomes the active one once Espace Pro lists it (T20: choosing grants nothing).
      context.choose(answer.data.branch?.id ?? shown.branch.id);
      await client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      onDone();
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") setStopped(failure.kind);
      else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        setEnded(true);
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      } else setStopped("unavailable");
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return (
    <StaffInvitation
      header={header}
      business={shown.merchant.business_name}
      zone={shown.branch.zone.name}
      role={roleWord(shown.role) ?? ""}
      end={shown.expires_at ? formatDateTime(new Date(shown.expires_at), { now: new Date(now) }) : tp("staff.noEnd")}
      capabilities={capabilityWords(shown.capabilities)}
      number={me.data ? memberName({ phone_suffix: me.data.data.phone_suffix }) : null}
      onAccept={() => void accept()}
      onBack={() => {
        router.dismissTo("/moi");
      }}
      busy={busy || accepted}
      stopped={stopped ? { kind: stopped, retry: () => void accept() } : null}
      refusal={gone ? tp("staff.errors.invitationEnded") : refusal}
      ended={gone}
      offline={!online}
    />
  );
}
