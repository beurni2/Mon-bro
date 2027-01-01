// M03 · Mode et boutique, from handoff 1's F30 and F31 and handoff 2's F11 (spec §18: "a context
// switch on the phone grants no new rights"; T20), in Espace Pro's Boutique tab:
// - F30 · Changer de boutique: the branches the person works at, grouped by business, each with its
//   zone, a radio, "Boutique active" on the current one and its role (FQ36's words); the notice;
//   "Ouvrir {business} · {zone}".
// - F31 · Garder le brouillon: switching asks first when the active branch holds a draft not sent
//   (src/pro/drafts.ts); a sheet under "Destination · …", over the list kept beneath it, read alone
//   by assistive tech. Several drafts are counted by kind (handoff 4's part 6, F05). Nothing is ever sent for the old branch.
// - The branch opened, its Boutique is the menu (src/screens/ShopMenu.tsx): F32 · Rôle actif is retired (ADR-103).
// - F11 · Accès refusé: what the active role doesn't allow, who may, how to get the right on a panel
//   like the refusal's (handoff 4's part 6, F06 to F08), "Revenir à Boutique", for the stock, the
//   requests, the fiche, the team and the sales.
// The role and the branch are in the header (src/screens/Pro.tsx, ADR-067).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { DraftKind } from "../pro/drafts.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Dock } from "./Pro.tsx";

/** Where a branch's own check stands, for whoever works there: never what was asked, or why (T9). */
export type Unchecked = "waiting" | "refused";
export type BranchChoice = {
  id: string;
  zone: string;
  roles: string;
  active: boolean;
  /** Not verified yet, or refused: two shops of one zone are told apart. */
  unchecked?: Unchecked | undefined;
};
const ROLE_LINE = { waiting: "branches.roleWaiting", refused: "branches.roleRefused" } as const;
export type BusinessBranches = { business: string; branches: readonly BranchChoice[] };

export type KeepQuestion = {
  /** The kind of each draft the active branch holds: one is named, several counted by kind. */
  drafts: readonly [DraftKind, ...DraftKind[]];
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
  /** A further branch of theirs (M20), for the business's owner (ADR-108). */
  onAdd?: (() => void) | null | undefined;
  /** F31, over the list. */
  question?: KeepQuestion | null | undefined;
};

/** How many drafts of each kind, in the order M03 names them (F05). */
const DRAFT_ORDER = ["answer", "proposal", "plan"] as const satisfies readonly DraftKind[];
const draftRows = (drafts: readonly DraftKind[]) =>
  DRAFT_ORDER.map((kind) => ({ kind, count: drafts.filter((one) => one === kind).length }))
    .filter(({ count }) => count > 0)
    .map(({ kind, count }) => ({
      label: tp(`branches.draftKinds.${kind}`),
      value: tp(count > 1 ? "branches.draftCountMany" : "branches.draftCountOne", { count }),
      testID: `switch-drafts-${kind}`,
    }));

/** F30 · Changer de boutique, and F31 over it. */
export function SwitchBranch({ header, businesses, picked, onPick, target, onOpen, onAdd, question }: SwitchProps) {
  const several = question && question.drafts.length > 1 ? question.drafts : null;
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
                {tp(several ? "branches.keepTitleMany" : "branches.keepTitle", { zone: question.zone })}
              </Txt>
              <Txt>
                {several
                  ? tp("branches.keepBodyMany", {
                      count: several.length,
                      business: question.business,
                      zone: question.zone,
                    })
                  : tp("branches.keepBody", {
                      draft: tp(`branches.drafts.${question.drafts[0]}`),
                      business: question.business,
                      zone: question.zone,
                    })}
              </Txt>
              {several ? <Rows rows={draftRows(several)} testID="switch-drafts" /> : null}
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
                      line={tp(branch.unchecked ? ROLE_LINE[branch.unchecked] : "branches.role", {
                        role: branch.roles,
                      })}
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
          {onAdd ? <Link label={tp("storefront.addBranch")} onPress={onAdd} chevron testID="switch-add" /> : null}
          <Notice>{tp("branches.notice")}</Notice>
        </>
      )}
    </Screen>
  );
}

export type DeniedProps = {
  header: ReactNode;
  /** What's refused: the stock (F11), the branch's Plans d'offre (M13), its fiche (M20), its
   * audience (M24), its team (M21), its sales (M12, M16), its price list (M08), its money (M18) or its cases (M19). */
  what: "stock" | "offers" | "storefront" | "audience" | "staff" | "sales" | "prices" | "money" | "cases";
  onBack: () => void;
};

/** F11 · Accès refusé. */
export function AccessDenied({ header, what, onBack }: DeniedProps) {
  return (
    <Screen
      testID={`denied-${what}`}
      tabbed
      header={header}
      dock={
        <Dock>
          <Button label={tp("branches.denied.back")} onPress={onBack} testID="denied-back" />
        </Dock>
      }
    >
      <Txt variant="title">{tp(`branches.denied.${what}Title`)}</Txt>
      <StatusCard icon="lock" title={tp("branches.denied.heading")}>
        <Txt>{tp(`branches.denied.${what}Body`)}</Txt>
      </StatusCard>
      {/* No role but the owner's manages the team (FQ35), so no role change would give it. */}
      {what === "staff" ? null : (
        <StatusCard icon="info" title={tp("branches.denied.howTitle")}>
          <Txt>{tp("branches.denied.howBody")}</Txt>
        </StatusCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  branch: { gap: 4, paddingTop: 4 },
  // A sheet's look, set in the page: the control's edge, its foot square (F31, F05).
  sheet: {
    borderColor: color.control,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingTop: 12,
  },
  question: { gap: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: color.control },
});
