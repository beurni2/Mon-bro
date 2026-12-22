// M21 · Équipe, in Espace Pro's Boutique tab (ux §26: "Invite, scope, revoke and show effective
// capabilities for each branch."; spec §18; docs/plans/stage-1-app-pro-staff.md), from the frames:
// - F19 of handoff 2 · Seul membre: the owner's card, "Seul membre de cette boutique.", "Inviter";
//   with members, a card for each at the active branch (built from components).
// - F43 of handoff 1 · Inviter: "Numéro", "Boutique accordée", "Rôle" with each role's line, and
//   "Envoyer l’invitation". F43's "Prénom" is left out: an invitation names no one (T21); a member's
//   name comes once they accept. Then "Invitation enregistrée" (built from components).
// - F44 of handoff 1 · Droits par boutique: the grant's branch and role, "Activités autorisées" as
//   the server gives them, "Droits non accordés", and "Retirer cet accès". F44's "Modifier les
//   droits" has no operation (revoke, then invite again) and "1 boutique autorisée" counts across a
//   person's grants, which the contract can't tell: both left out.
// - Retirer l’accès: the question before a revocation (built from components).
// - F45 of handoff 1 · Accès retiré, the time in branch time (T48), where F45 draws "09:05".
// - F20 of handoff 2 · Invitation reçue, for the invited person: the business, the role, the branch,
//   the end of the access, what it would let them do, "Accepter", "Revenir à Moi".
// Handoff 4's part 6 (F51 to F55) names the person's role first and the branch in the dock, draws each
// member as a card with its role on a pill and its way in words, and « Vous » for the owner, who alone
// reads the team.
// Every role has a word that doesn't assume a gender (FQ36; handoff 2's D7).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import { tp } from "../copy/index.ts";
import { INVITABLE, roleLine, type Invitable } from "../pro/words.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Checks, Notice, Rows, StatusCard, WayCard } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** A person as M21 names them, and what a screen reader says for it. */
export type Name = { text: string; spoken: string };

type Sending = {
  busy?: boolean | undefined;
  /** A send that stopped, with "Réessayer". */
  stopped?: Stopped | null | undefined;
  /** A refusal no field holds, said in words. */
  refusal?: string | undefined;
  /** Offline: the action held, the reason beside it (T52). */
  offline?: boolean | undefined;
};

/** Who's acting and where, on every screen of the team: the person's roles, and the branch as the dock
 * names it ("Maison Awa · Gounghin"). */
type Acting = { acting: string; place: string };

export type TeamMember = { id: string; name: Name; role: string; invited: boolean };

export type TeamProps = Acting & {
  header: ReactNode;
  /** Offline, the team as read earlier in this session, with the time of that answer. */
  stale?: ProStale | null | undefined;
  /** The owner's own card, « Vous » (F51): only the owner manages a team (services/api's
   * capabilities), so it's the reader's. */
  owner: boolean;
  members: readonly TeamMember[];
  onMember: (id: string) => void;
  onInvite: () => void;
};

/** F19 · Seul membre, and the team once it has members (F51). */
export function StaffTeam({ header, acting, place, stale, owner, members, onMember, onInvite }: TeamProps) {
  return (
    <Screen
      testID="staff-team"
      tabbed
      header={header}
      dock={
        <Dock place={place}>
          <Button label={tp("staff.invite")} onPress={onInvite} testID="staff-invite" />
        </Dock>
      }
    >
      <RoleLine role={acting} />
      {stale ? <ProStalePanel stale={stale} id="staff" /> : null}
      <Txt variant="title">{tp("staff.title")}</Txt>
      {owner ? (
        <Card testID="staff-owner">
          <Txt variant="section">{tp("staff.you")}</Txt>
          <Badge label={tp("roles.owner")} />
          <Txt variant="sub">{place}</Txt>
          {members.length === 0 ? <Txt variant="sub">{tp("staff.alone")}</Txt> : null}
        </Card>
      ) : null}
      {members.length === 0 ? (
        <Txt testID="staff-alone">{tp("staff.aloneBody")}</Txt>
      ) : (
        members.map((member) => (
          <WayCard
            key={member.id}
            title={member.name.text}
            spoken={member.name.spoken}
            variant="section"
            chevron={!member.invited}
            open={{
              label: member.invited ? tp("staff.seeInvitation") : tp("staff.seeRights", { name: member.name.text }),
              spoken: tp(member.invited ? "staff.seeInvitationSpoken" : "staff.seeRights", {
                name: member.name.spoken,
              }),
              onPress: () => {
                onMember(member.id);
              },
            }}
            testID={`staff-member-${member.id}`}
          >
            <Badge label={member.role} testID={`staff-member-${member.id}-role`} />
            <Txt variant="sub">{member.invited ? tp("staff.invited") : place}</Txt>
          </WayCard>
        ))
      )}
    </Screen>
  );
}

export type InviteProps = Sending & {
  header: ReactNode;
  acting: string;
  phone: string;
  onPhone: (digits: string) => void;
  phoneError?: string | undefined;
  /** The owner's branches ("Maison Awa · Gounghin"), the active one first. */
  branches: readonly { id: string; label: string }[];
  branchId: string;
  onBranch: (id: string) => void;
  role: Invitable | null;
  onRole: (role: Invitable) => void;
  roleError?: string | undefined;
  onSend: () => void;
};

/** F43 · Inviter. */
export function StaffInvite(props: InviteProps) {
  const held = Boolean(props.busy) || Boolean(props.offline);
  const only = props.branches.length === 1 ? props.branches[0] : undefined;
  /** The branch the invitation is for, not the active one: what the action commits. */
  const place = props.branches.find((branch) => branch.id === props.branchId)?.label;
  return (
    <Screen
      testID="staff-inviter"
      tabbed
      header={props.header}
      dock={
        <Dock place={place}>
          <Offline offline={props.offline} />
          <Button
            label={tp("staff.send")}
            onPress={props.onSend}
            busy={Boolean(props.busy)}
            busyLabel={tp("staff.sending")}
            disabled={held}
            testID="staff-send"
          />
        </Dock>
      }
    >
      <RoleLine role={props.acting} />
      <Txt variant="title">{tp("staff.inviteTitle")}</Txt>
      <PhoneField
        label={tp("staff.phone")}
        country={tp("staff.country")}
        countryLabel={tp("staff.countryLabel")}
        value={props.phone}
        onChange={props.onPhone}
        error={props.phoneError}
        editable={!props.busy}
        testID="staff-phone"
      />
      <View style={styles.group}>
        <Txt variant="strong">{tp("staff.branch")}</Txt>
        {only ? (
          <View
            accessible
            accessibilityLabel={`${tp("staff.branch")}, ${only.label}`}
            style={styles.field}
            testID="staff-branch"
          >
            <Icon name="shop" color={color.forest} />
            <Txt style={styles.grow}>{only.label}</Txt>
          </View>
        ) : (
          <View accessibilityRole="radiogroup" accessibilityLabel={tp("staff.branch")}>
            {props.branches.map((branch) => (
              <RadioRow
                key={branch.id}
                label={branch.label}
                checked={branch.id === props.branchId}
                onPress={() => {
                  props.onBranch(branch.id);
                }}
                disabled={Boolean(props.busy)}
                testID={`staff-branch-${branch.id}`}
              />
            ))}
          </View>
        )}
      </View>
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={tp("staff.role")}>
        <Txt variant="strong">{tp("staff.role")}</Txt>
        {INVITABLE.map((role) => (
          <RadioRow
            key={role}
            label={tp(`roles.${role}`)}
            line={roleLine(role)}
            checked={props.role === role}
            onPress={() => {
              props.onRole(role);
            }}
            disabled={Boolean(props.busy)}
            testID={`staff-role-${role}`}
          />
        ))}
        {props.roleError ? (
          <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="staff-role-error">
            {props.roleError}
          </Txt>
        ) : null}
      </View>
      <Problems stopped={props.stopped} refusal={props.refusal} id="staff-invite" />
    </Screen>
  );
}

export type InviteSentProps = {
  header: ReactNode;
  acting: string;
  /** The invited number's last digits, as the server's answer shows them. */
  number: Name;
  role: string;
  scope: string;
  onBack: () => void;
};

/** After an invitation: where it waits (F52). No message is sent to the number
 * (the contract's `inviteStaff`), so the words never say one was. */
export function StaffInviteSent({ header, acting, number, role, scope, onBack }: InviteSentProps) {
  return (
    <Screen
      testID="staff-sent"
      tabbed
      header={header}
      dock={
        <Dock place={scope}>
          <Button label={tp("staff.backToTeam")} onPress={onBack} testID="staff-back" />
        </Dock>
      }
    >
      <RoleLine role={acting} />
      <Txt variant="title">{tp("staff.inviteTitle")}</Txt>
      <StatusCard icon="check" title={tp("staff.sentTitle")} edge="confirmed" testID="staff-sent-card">
        <Txt accessibilityLabel={tp("staff.sentBody", { number: number.spoken })}>
          {tp("staff.sentBody", { number: number.text })}
        </Txt>
      </StatusCard>
      <Rows
        rows={[
          { label: tp("staff.roleRow"), value: role },
          { label: tp("staff.branchRow"), value: scope, long: "value" },
        ]}
      />
    </Screen>
  );
}

export type MemberProps = Sending & {
  header: ReactNode;
  acting: string;
  name: Name;
  /** The grant's branch, "Maison Awa · Gounghin". */
  scope: string;
  role: string;
  /** Not accepted yet: the rights take effect once it is. */
  invited: boolean;
  /** Revoked or expired: what ended and when, in place of the rights. */
  ended?: Ended | null | undefined;
  granted: readonly string[];
  notGranted: readonly string[];
  /** Absent for the owner's own grant, which the server never revokes. */
  onRevoke?: (() => void) | undefined;
  /** « Revenir à l’équipe », once the access or the invitation has ended (F54). */
  onBack: () => void;
};

/** A grant that ended: its kind, its time (`revoked_at` or `expires_at`), the time of the answer that
 * said so (for the date's year), and whether it was an invitation never accepted. */
export type Ended = {
  kind: "revoked" | "expired";
  at?: string | undefined;
  now?: string | undefined;
  invitation: boolean;
};

/** F44 for a grant that ended: "Accès retiré" (F54), "Invitation retirée" or "Accès expiré", with its
 * time. */
function EndedCard({ ended }: { ended: Ended }) {
  const title =
    ended.kind === "expired"
      ? tp("staff.expiredTitle")
      : ended.invitation
        ? tp("staff.revokedTitleInvited")
        : tp("staff.revokedTitle");
  const line = ended.kind === "expired" ? ("staff.expiredAt" as const) : ("staff.revokedAt" as const);
  const when = ended.at ? new Date(ended.at) : null;
  return (
    <StatusCard icon="lock" title={title} testID="staff-ended">
      {when ? (
        <Txt variant="sub" accessibilityLabel={tp(line, { when: formatFullDateTime(when) })} testID="staff-ended-at">
          {tp(line, { when: formatDateTime(when, { now: ended.now ? new Date(ended.now) : when }) })}
        </Txt>
      ) : null}
    </StatusCard>
  );
}

/** F44 · Droits par boutique. */
export function StaffMember(props: MemberProps) {
  return (
    <Screen
      testID="staff-member"
      tabbed
      header={props.header}
      dock={
        props.onRevoke ? (
          <Dock place={props.scope}>
            <Offline offline={props.offline} />
            <Button
              kind="secondary"
              label={props.invited ? tp("staff.revokeInvitation") : tp("staff.revoke")}
              onPress={props.onRevoke}
              disabled={Boolean(props.offline)}
              testID="staff-revoke"
            />
          </Dock>
        ) : props.ended ? (
          <Dock place={props.scope}>
            <Button label={tp("staff.backToTeam")} onPress={props.onBack} testID="staff-back" />
          </Dock>
        ) : undefined
      }
    >
      <RoleLine role={props.acting} />
      <Txt variant="title" accessibilityLabel={tp("staff.rightsTitle", { name: props.name.spoken })}>
        {tp("staff.rightsTitle", { name: props.name.text })}
      </Txt>
      <Card testID="staff-scope">
        <Txt variant="section">{props.scope}</Txt>
        <Badge label={props.role} testID="staff-role-badge" />
      </Card>
      {props.invited ? (
        <StatusCard icon="clock" title={tp("staff.invited")} testID="staff-invited">
          <Txt>{tp("staff.invitedBody")}</Txt>
        </StatusCard>
      ) : null}
      {props.ended ? (
        <EndedCard ended={props.ended} />
      ) : props.granted.length > 0 ? (
        <Checks title={tp("staff.granted")} items={props.granted} testID="staff-granted" />
      ) : (
        <Card testID="staff-granted">
          <Txt variant="section">{tp("staff.granted")}</Txt>
          <Txt>{tp("branches.noCapability")}</Txt>
        </Card>
      )}
      {props.notGranted.length > 0 ? (
        <Card testID="staff-not-granted">
          <Txt variant="section">{tp("staff.notGranted")}</Txt>
          <Txt>{props.notGranted.join(" · ")}</Txt>
        </Card>
      ) : null}
      {/* An access that ended leaves what the person did (F54); an invitation never accepted, nothing. */}
      {!props.ended ? (
        <Notice icon="lock">{tp("staff.checked")}</Notice>
      ) : props.ended.invitation ? null : (
        <Notice testID="staff-history">{tp("staff.history")}</Notice>
      )}
      <Problems stopped={props.stopped} refusal={props.refusal} id="staff-member" />
    </Screen>
  );
}

export type AskProps = Sending & {
  header: ReactNode;
  acting: string;
  name: Name;
  business: string;
  zone: string;
  /** An invitation not accepted yet: the person never had access, so its own words. */
  invitation?: boolean | undefined;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Retirer l’accès: what a revocation does, asked before it's sent (F53). */
export function StaffRevokeAsk(props: AskProps) {
  const held = Boolean(props.busy) || Boolean(props.offline);
  const words = props.invitation
    ? ({
        title: "staff.askTitleInvited",
        body: "staff.askBodyInvited",
        confirm: "staff.confirmRevokeInvitation",
        busy: "staff.revokingInvitation",
      } as const)
    : ({
        title: "staff.askTitle",
        body: "staff.askBody",
        confirm: "staff.confirmRevoke",
        busy: "staff.revoking",
      } as const);
  return (
    <Screen
      testID="staff-ask"
      tabbed
      header={props.header}
      dock={
        <Dock place={tp("branches.scope", { business: props.business, zone: props.zone })}>
          <Offline offline={props.offline} />
          <Button
            label={tp(words.confirm)}
            onPress={props.onConfirm}
            busy={Boolean(props.busy)}
            busyLabel={tp(words.busy)}
            disabled={held}
            testID="staff-confirm"
          />
          <Button
            kind="secondary"
            label={tp("staff.cancel")}
            onPress={props.onCancel}
            disabled={Boolean(props.busy)}
            testID="staff-cancel"
          />
        </Dock>
      }
    >
      <RoleLine role={props.acting} />
      <Txt variant="title" accessibilityLabel={tp(words.title, { name: props.name.spoken })}>
        {tp(words.title, { name: props.name.text })}
      </Txt>
      <StatusCard icon="warning" title={tp(words.confirm)} edge="warn">
        <Txt
          accessibilityLabel={tp(words.body, {
            name: props.name.spoken,
            business: props.business,
            zone: props.zone,
          })}
        >
          {tp(words.body, { name: props.name.text, business: props.business, zone: props.zone })}
        </Txt>
      </StatusCard>
      {props.invitation ? null : <Notice testID="staff-history">{tp("staff.history")}</Notice>}
      <Problems stopped={props.stopped} refusal={props.refusal} id="staff-ask" />
    </Screen>
  );
}

export type RevokedProps = {
  header: ReactNode;
  acting: string;
  name: Name;
  business: string;
  zone: string;
  /** The server's time of the revocation, and of its answer, for the date's year (FQ29). */
  at: string;
  now: string;
  /** An invitation never accepted: "Invitation retirée", since the person never had access. */
  invitation?: boolean | undefined;
  onBack: () => void;
};

/** F45 · Accès retiré. */
export function StaffRevoked({ header, acting, name, business, zone, at, now, invitation, onBack }: RevokedProps) {
  const when = new Date(at);
  const scope = tp("branches.scope", { business, zone });
  const words = invitation
    ? ({
        title: "staff.revokedTitleInvited",
        heading: "staff.revokedHeadingInvited",
        body: "staff.revokedBodyInvited",
      } as const)
    : ({ title: "staff.revokedTitle", heading: "staff.revokedHeading", body: "staff.revokedBody" } as const);
  return (
    <Screen
      testID="staff-revoked"
      tabbed
      header={header}
      dock={
        <Dock place={scope}>
          <Button label={tp("staff.backToTeam")} onPress={onBack} testID="staff-back" />
        </Dock>
      }
    >
      <RoleLine role={acting} />
      <Txt variant="title">{tp(words.title)}</Txt>
      <StatusCard
        icon="check"
        title={tp(words.heading, { name: name.text })}
        spoken={tp(words.heading, { name: name.spoken })}
        edge="confirmed"
        testID="staff-revoked-card"
      >
        <Txt accessibilityLabel={tp(words.body, { name: name.spoken, business, zone })}>
          {tp(words.body, { name: name.text, business, zone })}
        </Txt>
        <Txt
          variant="sub"
          accessibilityLabel={tp("staff.revokedAt", { when: formatFullDateTime(when) })}
          testID="staff-revoked-at"
        >
          {tp("staff.revokedAt", { when: formatDateTime(when, { now: new Date(now) }) })}
        </Txt>
      </StatusCard>
      <Card>
        <Txt variant="section">{tp("staff.scopeTitle")}</Txt>
        <Txt>{scope}</Txt>
      </Card>
      {invitation ? null : <Notice>{tp("staff.history")}</Notice>}
    </Screen>
  );
}

export type InvitationProps = Sending & {
  header: ReactNode;
  business: string;
  zone: string;
  role: string;
  /** "Sans date de fin", or the end in branch time. */
  end: string;
  /** What the grant would let them do, as the server resolves it; none until the contract has it. */
  capabilities: readonly string[];
  /** The signed-in account's number, last digits only; null while it's read. */
  number: Name | null;
  onAccept: () => void;
  onBack: () => void;
  /** Revoked, expired or gone: nothing left to accept. */
  ended?: boolean | undefined;
};

/** F20 · Invitation reçue. */
export function StaffInvitation(props: InvitationProps) {
  const held = Boolean(props.busy) || Boolean(props.offline) || Boolean(props.ended);
  return (
    <Screen
      testID="staff-invitation"
      tabbed
      header={props.header}
      dock={
        <>
          <Button
            label={tp("staff.accept")}
            onPress={props.onAccept}
            busy={Boolean(props.busy)}
            busyLabel={tp("staff.accepting")}
            disabled={held}
            testID="staff-accept"
          />
          <Button kind="text" label={tp("staff.backToMoi")} onPress={props.onBack} testID="staff-to-moi" />
        </>
      }
    >
      <Txt variant="title">{tp("staff.invitationTitle")}</Txt>
      <Card testID="staff-invitation-business">
        <Txt variant="section">{props.business}</Txt>
        <Txt variant="sub">{props.zone}</Txt>
        <Badge label={tp("staff.toAccept")} />
      </Card>
      <Rows
        title={tp("staff.offered")}
        rows={[
          { label: tp("staff.roleRow"), value: props.role },
          { label: tp("staff.branchRow"), value: props.zone },
          { label: tp("staff.endRow"), value: props.end, testID: "staff-invitation-end" },
        ]}
      />
      {props.capabilities.length > 0 ? (
        <Checks title={tp("branches.capabilities")} items={props.capabilities} testID="staff-invitation-capabilities" />
      ) : null}
      {props.number ? (
        <Txt variant="sub" accessibilityLabel={tp("staff.verifiedSpoken", { number: props.number.spoken })}>
          {tp("staff.verified", { number: props.number.text })}
        </Txt>
      ) : null}
      <Notice>{tp("staff.takesEffect")}</Notice>
      <Problems stopped={props.stopped} refusal={props.refusal} id="staff-invitation" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  group: { gap: 4 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: touch,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
  },
});
