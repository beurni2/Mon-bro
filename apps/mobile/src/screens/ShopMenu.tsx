// Boutique, once the shop is verified (ADR-103, ADR-108): what's rarely touched, the shop itself, its money and its team, a
// line each, and the way back to the buyer's side. The same page for the owner and for whoever works there, each with the lines their role opens.
// What Mon Bro decided is said only where something is missing: a branch still to be verified or refused, an activity the
// shop wasn't given, Plans d'offre not open to it yet. While the business itself waits, M02
// (src/screens/Verification.tsx) stands here instead.
import type { ReactNode } from "react";

import { tp } from "../copy/index.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { StatusCard } from "../ui/Card.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Way, WaysCard } from "../ui/Way.tsx";
import type { Unchecked } from "./Branches.tsx";
import { InvitationCards, ProStalePanel, type InvitationCard, type ProStale } from "./Pro.tsx";

/** Where Boutique leads, each only with the right to it. */
export type Ways = {
  /** M20 · Fiche de la boutique, with `manage_branches` at the active branch (slice 7a). */
  onFiche?: (() => void) | undefined;
  /** The fiche was left before its last save was known to be done: said under the line that leads to it. */
  unsure?: boolean | undefined;
  /** M18 · Argent de la boutique, with `view_settlements` at the active branch (ADR-108). */
  onMoney?: (() => void) | undefined;
  /** M24 · Mon audience, with `manage_branches` at the active branch, once buyers see the shop (ADR-100). */
  onAudience?: (() => void) | undefined;
  /** M21 · Équipe de la boutique, with `manage_staff` at the active branch (slice 7b). */
  onTeam?: (() => void) | undefined;
  /** M19 · Assistance, once the shop has a case this person may read (Stage 4, slice 6a). */
  onCases?: (() => void) | undefined;
  /** « Ajouter une boutique », where an address was refused (M20). */
  onAddBranch?: (() => void) | undefined;
  /** « Revenir à mes achats »: the buyer's side of the app, from Boutique alone (ADR-108), whatever Boutique says. */
  onLeave?: (() => void) | undefined;
};

/** The ways on from Boutique, a line each; nothing where there's none. */
export function WaysOn(ways: Ways) {
  const lines: { key: string; icon: IconName; label: string; onPress: (() => void) | undefined }[] = [
    { key: "fiche", icon: "shop", label: tp("storefront.link"), onPress: ways.onFiche },
    { key: "money", icon: "receipt", label: tp("money.title"), onPress: ways.onMoney },
    { key: "audience", icon: "heart", label: tp("audience.title"), onPress: ways.onAudience },
    { key: "team", icon: "person", label: tp("staff.entry"), onPress: ways.onTeam },
    { key: "cases", icon: "message", label: tp("cases.title"), onPress: ways.onCases },
    { key: "add", icon: "plus", label: tp("storefront.addBranch"), onPress: ways.onAddBranch },
  ];
  const open = lines.flatMap(({ onPress, ...line }) => (onPress ? [{ ...line, onPress }] : []));
  const unsure = Boolean(ways.unsure && ways.onFiche);
  useAnnounce(unsure ? "unsure" : null, tp("storefront.unsure"));
  if (open.length === 0) return null;
  return (
    <>
      <WaysCard testID="shop-ways">
        {open.map((line, index) => (
          <Way
            key={line.key}
            first={index === 0}
            icon={line.icon}
            label={line.label}
            onPress={line.onPress}
            testID={`shop-way-${line.key}`}
          />
        ))}
      </WaysCard>
      {unsure ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="shop-unsure">
          {tp("storefront.unsure")}
        </Txt>
      ) : null}
    </>
  );
}

/** « Revenir à mes achats », last on each of Boutique's pages. */
export const Leave = ({ onLeave }: Pick<Ways, "onLeave">) =>
  onLeave ? (
    <WaysCard testID="shop-leave">
      <Way first icon="back" label={tp("back")} onPress={onLeave} testID="pro-back" />
    </WaysCard>
  ) : null;

/** Something the shop can't do, for its owner: what, and what's missing for it, a line each. */
export type Lacking = {
  id: "activities" | "plans";
  icon: IconName;
  title: string;
  body?: string | undefined;
  items: readonly string[];
};

export type ShopMenuProps = {
  header: ReactNode;
  /** What the shop can't do yet; nothing when it can do everything, or for whoever isn't told. */
  lacking: readonly Lacking[];
  /** The branch was added after the business's file was sent, and Studio hasn't approved it, or refused it. */
  unchecked?: Unchecked | undefined;
  /** Invitations waiting for this person at another business (M21, F20). */
  invitations?: readonly InvitationCard[] | undefined;
  onInvitation?: ((id: string) => void) | undefined;
  /** What's shown couldn't be read again: the time of its last answer and "Réessayer" (T52). */
  stale?: ProStale | null | undefined;
} & Ways;

export function ShopMenu({ header, lacking, unchecked, invitations, onInvitation, stale, ...ways }: ShopMenuProps) {
  return (
    <Screen testID="shop-menu" tabbed header={header}>
      {stale ? <ProStalePanel stale={stale} id="shop-menu" /> : null}
      <Txt variant="title">{tp("shopMenu.title")}</Txt>
      {unchecked ? (
        <StatusCard
          icon={unchecked === "refused" ? "warning" : "clock"}
          title={tp(unchecked === "refused" ? "addressCheck.title.rejected" : "addressCheck.role.title")}
          testID="shop-unchecked"
        >
          <Txt>{tp(unchecked === "refused" ? "addressCheck.role.refused" : "addressCheck.role.line")}</Txt>
        </StatusCard>
      ) : null}
      <WaysOn {...ways} />
      {lacking.map((one) => (
        <StatusCard key={one.id} icon={one.icon} title={one.title} testID={`shop-menu-${one.id}`}>
          {one.body ? <Txt>{one.body}</Txt> : null}
          {one.items.map((item) => (
            <Txt key={item} variant="strong">
              {item}
            </Txt>
          ))}
        </StatusCard>
      ))}
      <InvitationCards invitations={invitations} onOpen={onInvitation} />
      <Leave onLeave={ways.onLeave} />
    </Screen>
  );
}
