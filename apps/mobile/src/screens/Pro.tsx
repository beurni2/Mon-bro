// Espace Pro before Stage 2 (spec §18; ux §01, §16): its header names the mode, the business and the
// active branch by its zone with its pin, as handoffs 0 to 2 draw it (pressable to M03 / Changer de
// boutique when the person works at more than one branch); during M01's first step it says
// "Première boutique" (F21), with a business and no branch "Aucune boutique" (F18), with neither
// "Aucune entreprise". Each tab says honestly that nothing is there yet, as handoff 2 draws it:
// M04 / Rien à traiter (F12, with D6's line), M05 / Aucune demande (F13), M06 / Aucune offre (F14) and
// M16 / Aucune vente (F17), each naming the branch under its panel. M04's "Répondre aux recherches"
// and M06's "Voir les demandes" open Demandes, M06's "Catalogue partagé" opens M07 (slice 6); F12's
// "Créer un Plan d'offre" and "Confirmer mes Prix du Jour" come with the stages that build them, and
// "Dernière actualisation" once the dashboard reads its queue (Stage 2). "Revenir à mes achats"
// returns to the buyer's Moi, where the mode was entered: the frames draw no way back but Android's
// Back, and iOS has none.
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
import { ActionCard, Badge, FailurePanel, StatusCard, WayCard } from "../ui/Card.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { HANG, Txt } from "../ui/Txt.tsx";

export type ProTab = "home" | "requests" | "offers" | "sales";

/** The active branch: its business and its name, as the header and the panels name it. */
export type ProScope = { business: string; branch: string };

type Key = Parameters<typeof tp>[0];

const EMPTY: Record<ProTab, { icon: IconName; title: Key; body: Key; heading?: Key }> = {
  home: { icon: "check", title: "empty.homeTitle", body: "empty.homeBody" },
  requests: { icon: "search", title: "empty.requestsTitle", body: "empty.requestsBody", heading: "tabs.requests" },
  offers: { icon: "tag", title: "empty.offersTitle", body: "empty.offersBody", heading: "tabs.offers" },
  sales: { icon: "receipt", title: "empty.salesTitle", body: "empty.salesBody", heading: "tabs.sales" },
};

export type ProHeaderProps = {
  /** The business's name; none yet, "Aucune entreprise" (or "Aucune boutique active" while read). */
  business?: string | undefined;
  /** The active branch's zone, or what stands in its place ("Première boutique", "Aucune boutique"). */
  branch?: string | undefined;
  /** Opens M03 / Changer de boutique: only for someone who works at more than one branch. */
  onSwitch?: (() => void) | undefined;
};

export function ProHeader({ business, branch, onSwitch }: ProHeaderProps) {
  const scope = branch ? (
    <>
      <Icon name="pin" color={color.forest} />
      <Txt variant="strong" tone="forest" style={styles.shrink}>
        {branch + HANG}
      </Txt>
    </>
  ) : null;
  return (
    <View style={styles.top}>
      <View style={styles.names}>
        <Txt variant="fine">{tp("header.mode")}</Txt>
        <Txt variant="strong" tone="forest">
          {business ?? tp("header.noBranch")}
        </Txt>
      </View>
      {scope && onSwitch && business && branch ? (
        <Pressable
          onPress={onSwitch}
          accessibilityRole="button"
          accessibilityLabel={tp("header.switch", { business, zone: branch })}
          testID="pro-switch"
          style={({ pressed }) => [styles.scope, pressed && styles.pressed]}
        >
          {scope}
        </Pressable>
      ) : scope ? (
        <View style={styles.scope}>{scope}</View>
      ) : null}
    </View>
  );
}

/** The person's roles at the branch, on a pill under the header, as Espace Pro's frames name them. */
export function RoleLine({ role }: { role?: string | undefined }) {
  if (!role) return null;
  return (
    <View style={styles.badges}>
      <Badge label={tp("branches.role", { role })} testID="pro-role" />
    </View>
  );
}

/** The branch named above an action that commits it (ux §16), small and in forest as handoffs 3 and
 * 4 draw it, then the actions; the actions alone while there's no branch to name. */
export function Dock({ place, children }: { place?: string | undefined; children: ReactNode }) {
  return (
    <View style={styles.dock}>
      {place ? (
        <Txt variant="fine" tone="forest" style={styles.place}>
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

/** Offline, with what was read before (handoff 1's F20 in Espace Pro's words): the server's time of
 * the last answer in branch time (T1, T52; a screen reader hears the full date, T4) and "Réessayer". */
export type ProStale = { refreshedAt: string | null; onRetry: () => void };

export function ProStalePanel({ stale, id }: { stale: ProStale; id: string }) {
  const at = stale.refreshedAt ? new Date(stale.refreshedAt) : null;
  return (
    <FailurePanel
      tone="wait"
      look="outlined"
      icon="offline"
      title={tp("stopped.staleTitle")}
      when={
        at
          ? {
              text: tp("stopped.lastRefresh", { when: formatDateTime(at, { now: at }) }),
              spoken: tp("stopped.lastRefresh", { when: formatFullDateTime(at) }),
            }
          : undefined
      }
      retry={{ label: tp("stopped.retry"), onPress: stale.onRetry, testID: `${id}-retry` }}
      testID={`${id}-stale`}
    >
      {tp("stopped.staleBody")}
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

export function ProEmpty({
  tab,
  scope,
  onBack,
  onRequests,
  onCatalog,
  onProducts,
  header,
  head,
}: {
  tab: ProTab;
  scope?: ProScope | undefined;
  onBack?: () => void;
  /** Opens Demandes (M04's "Répondre aux recherches", M06's "Voir les demandes"). */
  onRequests?: () => void;
  /** Opens M07 · Catalogue partagé (M06, slice 6). */
  onCatalog?: () => void;
  /** Opens Mes produits from M05 / Aucune demande (Stage 2 slice 5): only registered products
   * bring requests (T65). For a role that may register. */
  onProducts?: (() => void) | undefined;
  header?: ReactNode;
  /** What stands over the panel in place of the tab's title, naming the branch, so the panel doesn't
   * (M05's, src/screens/Leads.tsx `LeadsHead`). */
  head?: ReactNode;
}) {
  const empty = EMPTY[tab];
  const panel = (
    <StatusCard icon={empty.icon} title={tp(empty.title)}>
      <Txt>{tp(empty.body)}</Txt>
      {scope && tab !== "home" && !head ? <Txt variant="sub">{tp("scope", scope)}</Txt> : null}
    </StatusCard>
  );
  return (
    <Screen
      testID={`pro-${tab}`}
      tabbed
      header={header ?? <ProHeader business={scope?.business} branch={scope?.branch} />}
    >
      {tab === "home" ? (
        <>
          <Txt variant="title">{tp("home.title")}</Txt>
          <Txt variant="section">{tp("home.todo")}</Txt>
          {panel}
          {onRequests ? (
            <>
              <Txt variant="section">{tp("home.actions")}</Txt>
              <ActionCard
                title={tp("home.answer")}
                line={tp("home.answerLine")}
                onPress={onRequests}
                testID="pro-answer"
              />
            </>
          ) : null}
        </>
      ) : (
        <>
          {head ?? (empty.heading ? <Txt variant="title">{tp(empty.heading)}</Txt> : null)}
          {panel}
          {tab === "offers" && onRequests ? (
            <Link label={tp("seeRequests")} onPress={onRequests} chevron testID="pro-see-requests" />
          ) : null}
          {tab === "offers" && onCatalog ? (
            <Link label={tp("catalogEntry")} onPress={onCatalog} chevron testID="pro-catalog" />
          ) : null}
          {tab === "requests" && onProducts ? (
            <Button kind="text" label={tp("leads.toProducts")} onPress={onProducts} testID="leads-to-products" />
          ) : null}
        </>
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
    justifyContent: "space-between",
    gap: 8,
  },
  // The names take what the scope leaves; neither wraps onto a line of its own. At 200 % each part
  // grows onto more lines in its own share.
  names: { gap: 4, flex: 1 },
  scope: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch, maxWidth: "60%" },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dock: { gap: 4 },
  place: { textAlign: "center" },
});
