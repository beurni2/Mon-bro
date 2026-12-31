// Boutique, once the shop is verified (ADR-103, from the founder's words of 31 December 2026: « This screen is confusing
// and too much »): what there is to do for the shop, a line each, and « Ajouter un produit », which opens the catalogue's
// search at once. The same page for the owner and for whoever works there, each with the lines their role opens.
// What Mon Bro decided is said only where something is missing: a branch still to be verified or refused, an activity the
// shop wasn't given, Plans d'offre not open to it yet. While the business itself waits, M02
// (src/screens/Verification.tsx) stands here instead.
import type { ReactNode } from "react";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Way, WaysCard } from "../ui/Way.tsx";
import type { Unchecked } from "./Branches.tsx";
import { Dock, InvitationCards, ProStalePanel, type InvitationCard, type ProStale } from "./Pro.tsx";

/** Where Boutique leads, each only with the right to it. */
export type Ways = {
  /** M07 · Mes produits (slice 3a), where the shop's stock is counted too (ADR-096). */
  onProducts?: (() => void) | undefined;
  /** M08 · Confirmer mes prix, with `confirm_prices` at the active branch (Stage 3). */
  onPrices?: (() => void) | undefined;
  /** M20 · Fiche de la boutique, with `manage_branches` at the active branch (slice 7a). */
  onFiche?: (() => void) | undefined;
  /** M18 · Argent de la boutique, with `view_settlements` at the active branch (ADR-108). */
  onMoney?: (() => void) | undefined;
  /** M24 · Mon audience, with `manage_branches` at the active branch, once buyers see the shop (ADR-100). */
  onAudience?: (() => void) | undefined;
  /** M21 · Équipe de la boutique, with `manage_staff` at the active branch (slice 7b). */
  onTeam?: (() => void) | undefined;
  /** M19 · Assistance, once the shop has a case this person may read (Stage 4, slice 6a). */
  onCases?: (() => void) | undefined;
  /** M20's further branch, for the business's owner (slice 7a). */
  onAddBranch?: (() => void) | undefined;
};

/** The ways on from Boutique, a line each; nothing where there's none. */
export function WaysOn(ways: Ways) {
  const lines: { key: string; icon: IconName; label: string; onPress: (() => void) | undefined }[] = [
    { key: "products", icon: "bag", label: tp("products.entry"), onPress: ways.onProducts },
    { key: "prices", icon: "tag", label: tp("prices.entry"), onPress: ways.onPrices },
    { key: "fiche", icon: "shop", label: tp("storefront.link"), onPress: ways.onFiche },
    { key: "money", icon: "receipt", label: tp("money.title"), onPress: ways.onMoney },
    { key: "audience", icon: "heart", label: tp("audience.title"), onPress: ways.onAudience },
    { key: "team", icon: "person", label: tp("staff.entry"), onPress: ways.onTeam },
    { key: "cases", icon: "message", label: tp("cases.title"), onPress: ways.onCases },
    { key: "add-branch", icon: "plus", label: tp("storefront.addBranch"), onPress: ways.onAddBranch },
  ];
  const open = lines.flatMap(({ onPress, ...line }) => (onPress ? [{ ...line, onPress }] : []));
  if (open.length === 0) return null;
  return (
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
  );
}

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
  /** Null for whoever may not add one. */
  onAdd: (() => void) | null;
  offline: boolean;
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

export function ShopMenu({
  header,
  onAdd,
  offline,
  lacking,
  unchecked,
  invitations,
  onInvitation,
  stale,
  ...ways
}: ShopMenuProps) {
  return (
    <Screen
      testID="shop-menu"
      tabbed
      header={header}
      dock={
        onAdd ? (
          <Dock>
            <Button
              icon="plus"
              label={tp("products.add")}
              onPress={onAdd}
              disabled={offline}
              testID="shop-add-product"
            />
          </Dock>
        ) : undefined
      }
    >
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
    </Screen>
  );
}
