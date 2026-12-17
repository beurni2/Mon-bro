// M03 · Mode et boutique, from handoff 1's F30 to F32 and handoff 2's F11 (spec §18: "a context
// switch on the phone grants no new rights"; T20), in Espace Pro's Boutique tab:
// - F30 · Changer de boutique: the branches the person works at, grouped by business, each with its
//   zone, a radio, "Boutique active" on the current one and its role (FQ36's words); the notice;
//   "Ouvrir {business} · {zone}".
// - F31 · Garder le brouillon: switching asks first when the active branch holds a draft not sent
//   (src/pro/drafts.ts); a sheet under "Destination · …", over the list kept beneath it, read alone
//   by assistive tech. Nothing is ever sent for the old branch.
// - F32 · Rôle actif: the business and branch, the role's badge, its scope, the capabilities in
//   words (FQ36), "Règlements · Accès non accordé" without `view_settlements`, "Continuer dans cette
//   boutique". F32's "Voir mes droits par boutique" is M21's (slice 7): left out.
// - F11 · Accès refusé: what the active role doesn't allow, who may, the role, how to get the right,
//   "Revenir à Boutique": for the stock (slice 6 opens it; a Lab state now) and for Demandes when the
//   role can't answer requests (new copy).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { DraftKind } from "../pro/drafts.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Checks, Notice, StatusCard } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { InvitationCards, ProStalePanel, type InvitationCard, type ProStale } from "./Pro.tsx";

export type BranchChoice = { id: string; zone: string; roles: string; active: boolean };
export type BusinessBranches = { business: string; branches: readonly BranchChoice[] };

export type KeepQuestion = {
  draft: DraftKind;
  /** How many drafts the active branch holds (one when left out): several are counted, not named. */
  count?: number | undefined;
  /** The active branch's business and zone, where the draft belongs. */
  business: string;
  zone: string;
  onKeep: () => void;
  onDrop: () => void;
  onStay: () => void;
};

export type SwitchProps = {
  header: ReactNode;
  businesses: readonly BusinessBranches[];
  /** The branch picked on the screen, not yet opened. */
  picked: string;
  onPick: (branchId: string) => void;
  /** "Ouvrir Maison Awa · Gounghin": the branch picked. */
  target: { business: string; zone: string };
  onOpen: () => void;
  /** F31, over the list. */
  question?: KeepQuestion | null | undefined;
};

/** F30 · Changer de boutique, and F31 over it. */
export function SwitchBranch({ header, businesses, picked, onPick, target, onOpen, question }: SwitchProps) {
  return (
    <Screen
      testID={question ? "switch-keep" : "switch"}
      tabbed
      header={header}
      dock={question ? undefined : <Button label={tp("branches.open", target)} onPress={onOpen} testID="switch-open" />}
    >
      <Txt variant="title">{tp("branches.switchTitle")}</Txt>
      {question ? (
        <>
          <Txt variant="sub">{tp("branches.keepDestination", target)}</Txt>
          <Card testID="switch-question" style={styles.sheet}>
            <View accessibilityViewIsModal style={styles.question}>
              <View style={styles.grip} />
              <Txt variant="section" accessibilityRole="header">
                {tp((question.count ?? 1) > 1 ? "branches.keepTitleMany" : "branches.keepTitle", {
                  zone: question.zone,
                })}
              </Txt>
              <Txt>
                {(question.count ?? 1) > 1
                  ? tp("branches.keepBodyMany", {
                      count: question.count ?? 2,
                      business: question.business,
                      zone: question.zone,
                    })
                  : tp("branches.keepBody", {
                      draft: tp(`branches.drafts.${question.draft}`),
                      business: question.business,
                      zone: question.zone,
                    })}
              </Txt>
              <Button label={tp("branches.keep")} onPress={question.onKeep} testID="switch-keep-draft" />
              <Button
                kind="secondary"
                label={tp("branches.drop")}
                onPress={question.onDrop}
                testID="switch-drop-draft"
              />
              <Button
                kind="text"
                label={tp("branches.stay", { zone: question.zone })}
                onPress={question.onStay}
                testID="switch-stay"
              />
            </View>
          </Card>
        </>
      ) : (
        <>
          {businesses.map((group) => (
            <Card key={group.business} testID={`switch-business-${group.business}`}>
              <Txt variant="fine">{tp("branches.business", { business: group.business })}</Txt>
              <View accessibilityRole="radiogroup">
                {group.branches.map((branch) => (
                  <View key={branch.id} style={styles.branch}>
                    {branch.active ? (
                      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <Badge label={tp("branches.active")} testID="switch-active" />
                      </View>
                    ) : null}
                    <RadioRow
                      label={branch.zone}
                      line={tp("branches.role", { role: branch.roles })}
                      spoken={branch.active ? tp("branches.active") : undefined}
                      checked={picked === branch.id}
                      onPress={() => {
                        onPick(branch.id);
                      }}
                      testID={`switch-branch-${branch.id}`}
                    />
                  </View>
                ))}
              </View>
            </Card>
          ))}
          <Notice>{tp("branches.notice")}</Notice>
        </>
      )}
    </Screen>
  );
}

export type RoleProps = {
  header: ReactNode;
  business: string;
  zone: string;
  /** The role's words ("Responsable"). */
  role: string;
  /** The owner's grant covers every branch; another's is scoped to its branch. */
  owner: boolean;
  /** The capabilities in words, F32's order. */
  capabilities: readonly string[];
  /** Without `view_settlements`, F32's card says so. */
  settlements: boolean;
  onContinue: () => void;
  /** M07 · Mes produits (slice 3a), before the stock. */
  onProducts?: (() => void) | undefined;
  /** M11 · Stock de la boutique, for the active branch (slice 6). */
  onStock?: (() => void) | undefined;
  /** M20 · Fiche de la boutique, with `manage_branches` at the active branch (slice 7a). */
  onFiche?: (() => void) | undefined;
  /** M20's further branch, for the business's owner (slice 7a). */
  onAddBranch?: (() => void) | undefined;
  /** M21 · Équipe de la boutique, with `manage_staff` at the active branch (slice 7b). */
  onTeam?: (() => void) | undefined;
  /** Invitations waiting for this person at another business (M21, F20). */
  invitations?: readonly InvitationCard[] | undefined;
  onInvitation?: ((id: string) => void) | undefined;
  /** Offline, the role as last read, with the time of that answer (T52). */
  stale?: ProStale | null | undefined;
};

/** F32 · Rôle actif. */
export function ActiveRole({
  header,
  business,
  zone,
  role,
  owner,
  capabilities,
  settlements,
  onContinue,
  onProducts,
  onStock,
  onFiche,
  onAddBranch,
  onTeam,
  invitations,
  onInvitation,
  stale,
}: RoleProps) {
  return (
    <Screen
      testID="role"
      tabbed
      header={header}
      dock={<Button label={tp("branches.continue")} onPress={onContinue} testID="role-continue" />}
    >
      {stale ? <ProStalePanel stale={stale} id="role" /> : null}
      <Txt variant="title">{tp("branches.roleTitle")}</Txt>
      <Card testID="role-scope">
        <Txt variant="section">{tp("branches.scope", { business, zone })}</Txt>
        <Badge label={role} testID="role-badge" />
        <Txt variant="sub">{tp(owner ? "branches.everyBranch" : "branches.branchOnly")}</Txt>
      </Card>
      {capabilities.length > 0 ? (
        <Checks title={tp("branches.capabilities")} items={capabilities} testID="role-capabilities" />
      ) : (
        <Card testID="role-capabilities">
          <Txt variant="section">{tp("branches.capabilities")}</Txt>
          <Txt>{tp("branches.noCapability")}</Txt>
        </Card>
      )}
      {settlements ? null : (
        <StatusCard icon="lock" title={tp("branches.settlementsDenied")} testID="role-settlements">
          <Txt>{tp("branches.settlementsDeniedBody")}</Txt>
        </StatusCard>
      )}
      {onFiche ? <Link label={tp("storefront.link")} onPress={onFiche} chevron testID="role-fiche" /> : null}
      {onTeam ? <Link label={tp("staff.entry")} onPress={onTeam} chevron testID="role-team" /> : null}
      {onAddBranch ? (
        <Link label={tp("storefront.addBranch")} onPress={onAddBranch} chevron testID="role-add-branch" />
      ) : null}
      {onProducts ? <Link label={tp("products.entry")} onPress={onProducts} chevron testID="role-products" /> : null}
      {onStock ? <Link label={tp("stock.entry")} onPress={onStock} chevron testID="role-stock" /> : null}
      <InvitationCards invitations={invitations} onOpen={onInvitation} />
    </Screen>
  );
}

export type DeniedProps = {
  header: ReactNode;
  /** What's refused: the stock (F11), the requests, the branch's fiche (M20), its team (M21) or its
   * sales (M12, M16). */
  what: "stock" | "requests" | "storefront" | "staff" | "sales";
  role: string;
  onBack: () => void;
};

/** F11 · Accès refusé. */
export function AccessDenied({ header, what, role, onBack }: DeniedProps) {
  return (
    <Screen
      testID={`denied-${what}`}
      tabbed
      header={header}
      dock={<Button label={tp("branches.denied.back")} onPress={onBack} testID="denied-back" />}
    >
      <Txt variant="title">{tp(`branches.denied.${what}Title`)}</Txt>
      <StatusCard icon="lock" title={tp("branches.denied.heading")}>
        <Txt>{tp(`branches.denied.${what}Body`)}</Txt>
        <Txt variant="sub">{tp("branches.denied.activeRole", { role })}</Txt>
      </StatusCard>
      {/* No role but the owner's manages the team (FQ35), so no role change would give it. */}
      {what === "staff" ? null : (
        <Card>
          <Txt variant="section">{tp("branches.denied.howTitle")}</Txt>
          <Txt>{tp("branches.denied.howBody")}</Txt>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  branch: { gap: 4, paddingTop: 4 },
  sheet: { borderRadius: 16 },
  question: { gap: 12 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: color.control },
});
