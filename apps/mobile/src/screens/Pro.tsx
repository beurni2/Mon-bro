// Espace Pro's header and its states before a shop (spec §18; ux §01, §16; ADR-108). The header says « Maison Awa ·
// Gounghin », the business and the active branch by its zone, once for every page, pressable to M03 / Changer de boutique
// where there's another to choose or to add, with an arrow back on every page over a tab's first; during M01's first step
// it says « Première boutique » (F21), with a business and no branch « Aucune boutique » (F18), with neither « Aucune
// entreprise ». « Revenir à mes achats » returns to the buyer's Moi.
//
// M20 / Aucune boutique is worded by state (handoff 2's D3, F18): no business yet, "Aucune entreprise
// créée" and "Commencer l'inscription"; M01's first step kept on this phone, F18's own card with
// the business it names and "Reprendre l'inscription"; a business with no branch, "Ajouter ma
// première boutique" for its owner. While Espace Pro's context is read, or if it can't be, the tab
// says so (`ProWaiting`).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard, WayCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";

export type ProHeaderProps = {
  /** The business's name; none yet, "Aucune entreprise" (or "Aucune boutique active" while read). */
  business?: string | undefined;
  /** The active branch's zone, or what stands in its place ("Première boutique", "Aucune boutique"). */
  branch?: string | undefined;
  /** Opens M03 / Changer de boutique. */
  onSwitch?: (() => void) | undefined;
  /** Back to the page this one was opened from. */
  onBack?: (() => void) | undefined;
};

/** « Maison Awa · Gounghin », on one line (ADR-108). */
export function ProHeader({ business, branch, onSwitch, onBack }: ProHeaderProps) {
  const name = (
    <Txt variant="strong" tone="forest" style={styles.shrink} testID="pro-branch">
      {business && branch ? tp("scope", { business, branch }) : (business ?? tp("header.noBranch"))}
      <Room />
    </Txt>
  );
  return (
    <View style={styles.top}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={tp("header.back")}
          testID="pro-header-back"
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
        >
          <Icon name="back" color={color.forest} />
        </Pressable>
      ) : null}
      {onSwitch && business && branch ? (
        <Pressable
          onPress={onSwitch}
          accessibilityRole="button"
          accessibilityLabel={tp("header.switch", { business, zone: branch })}
          testID="pro-switch"
          style={({ pressed }) => [styles.scope, pressed && styles.pressed]}
        >
          {name}
          <View style={styles.down}>
            <Icon name="forward" color={color.forest} size={16} />
          </View>
        </Pressable>
      ) : (
        <View style={styles.scope}>{name}</View>
      )}
    </View>
  );
}

/** The branch named above an action that commits it (ux §16), small and in forest as handoffs 3 and
 * 4 draw it, then the actions; the actions alone while there's no branch to name. */
export function Dock({ place, children }: { place?: string | undefined; children: ReactNode }) {
  return (
    <View style={styles.dock}>
      {place ? (
        <Txt variant="fine" tone="forest" style={styles.place} testID="dock-place">
          {place}
        </Txt>
      ) : null}
      {children}
    </View>
  );
}

/** An invitation waiting for the signed-in person (M21 / Invitation reçue, F20), as Boutique lists
 * it: the inviting business and its branch's zone. */
export type InvitationCard = { id: string; business: string; zone: string };

/** A card for each invitation, opening F20 (handoff 4's part 6, F50). */
export function InvitationCards({
  invitations,
  onOpen,
}: {
  invitations?: readonly InvitationCard[] | undefined;
  onOpen?: ((id: string) => void) | undefined;
}) {
  if (!invitations || !onOpen) return null;
  return (
    <>
      {invitations.map((one) => (
        <WayCard
          key={one.id}
          title={tp("staff.invitationTitle")}
          chevron
          open={{
            label: tp("staff.openInvitation"),
            spoken: tp("staff.openInvitationSpoken", { business: one.business, zone: one.zone }),
            onPress: () => {
              onOpen(one.id);
            },
          }}
          testID={`invitation-${one.id}`}
        >
          <Txt>{tp("branches.scope", { business: one.business, zone: one.zone })}</Txt>
        </WayCard>
      ))}
    </>
  );
}

/** M20 / Aucune boutique's states (D3). */
export type NoShop =
  { kind: "none" } | { kind: "kept"; business: string } | { kind: "branch"; business: string; owner: boolean };

export function ProNoShop({
  state,
  header,
  onStart,
  onBack,
  invitations,
  onInvitation,
}: {
  state: NoShop;
  header: ReactNode;
  /** Opens M01 at the step the state needs. */
  onStart: () => void;
  onBack?: () => void;
  /** Invitations waiting for this person (M21, F20), each a card above the registration. */
  invitations?: readonly InvitationCard[] | undefined;
  onInvitation?: ((id: string) => void) | undefined;
}) {
  const title =
    state.kind === "none" ? "noShop.noneTitle" : state.kind === "kept" ? "noShop.keptTitle" : "noShop.branchTitle";
  const body =
    state.kind === "none"
      ? "noShop.noneBody"
      : state.kind === "kept"
        ? "noShop.keptBody"
        : state.owner
          ? "noShop.branchBody"
          : "noShop.staffBody";
  const action =
    state.kind === "none"
      ? tp("noShop.start")
      : state.kind === "kept"
        ? tp("noShop.resume")
        : state.owner
          ? tp("noShop.add")
          : null;
  return (
    <Screen
      testID={`pro-no-shop-${state.kind}`}
      tabbed
      header={header}
      dock={action ? <Button label={action} onPress={onStart} testID="pro-no-shop-start" /> : undefined}
    >
      <Txt variant="title">{tp("noShop.title")}</Txt>
      <InvitationCards invitations={invitations} onOpen={onInvitation} />
      <StatusCard icon="shop" title={tp(title)}>
        <Txt>{tp(body)}</Txt>
        {state.kind !== "none" ? <Txt variant="sub">{tp("noShop.business", { business: state.business })}</Txt> : null}
      </StatusCard>
      {onBack ? <Button kind="text" label={tp("back")} onPress={onBack} testID="pro-back" /> : null}
    </Screen>
  );
}

/** Offline, or without an answer from the server, with what was read before (handoff 1's F20 in Espace Pro's
 * words): the server's time of the last answer in branch time (T1, T52; a screen reader hears the full date,
 * T4) and "Réessayer". */
export type ProStale = {
  refreshedAt: string | null;
  onRetry: () => void;
  /** The connection is there and the server didn't answer. */
  failed?: boolean;
};

/** « Dernière actualisation · 2 décembre à 08:40 », by the server's time (T1, T4). */
export function lastRefresh(at: string): { text: string; spoken: string } {
  const when = new Date(at);
  return {
    text: tp("stopped.lastRefresh", { when: formatDateTime(when, { now: when }) }),
    spoken: tp("stopped.lastRefresh", { when: formatFullDateTime(when) }),
  };
}

/** While what's on screen is read again: when it was last read (T52). */
export function Refreshing({ since, id }: { since: string | null | undefined; id: string }) {
  if (!since) return null;
  const when = lastRefresh(since);
  return (
    <Txt variant="sub" accessibilityLabel={when.spoken} testID={`${id}-refreshing`}>
      {when.text}
    </Txt>
  );
}

export function ProStalePanel({ stale, id }: { stale: ProStale; id: string }) {
  return (
    <FailurePanel
      tone="wait"
      look="outlined"
      icon={stale.failed ? "warning" : "offline"}
      title={tp(stale.failed ? "stopped.unavailableTitle" : "stopped.staleTitle")}
      when={stale.refreshedAt ? lastRefresh(stale.refreshedAt) : undefined}
      retry={{ label: tp("stopped.retry"), onPress: stale.onRetry, testID: `${id}-retry` }}
      testID={`${id}-stale`}
    >
      {stale.failed ? undefined : tp("stopped.staleBody")}
    </FailurePanel>
  );
}

/** A tab while Espace Pro's context is read, or when it couldn't be and none was kept. */
export function ProWaiting({
  header,
  stopped,
  onBack,
  testID,
  tabbed = true,
}: {
  header: ReactNode;
  stopped?: { kind: "offline" | "unavailable"; retry: () => void } | null | undefined;
  onBack?: () => void;
  testID: string;
  /** Under the tab bar; M01's steps have none. */
  tabbed?: boolean;
}) {
  return (
    <Screen testID={testID} tabbed={tabbed} header={header}>
      {stopped ? (
        <FailurePanel
          tone="stopped"
          look="outlined"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={tp(stopped.kind === "offline" ? "stopped.offlineTitle" : "stopped.unavailableTitle")}
          retry={{ label: tp("stopped.retry"), onPress: stopped.retry, testID: "pro-retry" }}
          testID="pro-stopped"
        >
          {tp(stopped.kind === "offline" ? "stopped.offlineBody" : "stopped.unavailableBody")}
        </FailurePanel>
      ) : (
        <Txt variant="sub">{tp("loading")}</Txt>
      )}
      {onBack ? <Button kind="text" label={tp("back")} onPress={onBack} testID="pro-back" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 4,
    backgroundColor: color.surface,
    borderBottomWidth: 1,
    borderBottomColor: hairline.bar,
    flexDirection: "row",
    alignItems: "center",
  },
  scope: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: touch, flex: 1 },
  /** Its icon stands where the page's text starts, its press a full target. */
  arrow: { width: touch, height: touch, marginLeft: -12, alignItems: "center", justifyContent: "center" },
  down: { transform: [{ rotate: "90deg" }] },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  dock: { gap: 4 },
  place: { textAlign: "center" },
});
