// Espace Pro before Stage 2 (spec §18; ux §01, §16): its header names the mode and the active
// branch, as handoff 0's sheet 11 draws it ("Espace Pro" over the business, the branch with its pin),
// and each tab says honestly that nothing is there yet, as handoff 2 draws it: M04 / Rien à traiter
// (F12, with D6's line), M05 / Aucune demande (F13), M06 / Aucune offre (F14) and M16 / Aucune vente
// (F17), each naming the branch under its panel. A shop's business and branches arrive with
// Stage 1's registration (M01) and branch switch (M03); until then the header says no branch is
// active, and the Lab shows Maison Awa · Gounghin. M04's "Répondre aux recherches" and M06's "Voir
// les demandes" open Demandes; F12's "Créer un Plan d'offre" and "Confirmer mes Prix du Jour" come
// with the stages that build them, and "Dernière actualisation" once the dashboard reads its queue
// (Stage 2). "Revenir à mes achats" returns to the buyer's Moi, where the mode was entered: the
// frames draw no way back but Android's Back, and iOS has none. M20 / Aucune boutique keeps its
// Stage 0 build until slice 5 words it by state (handoff 2's D3).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, StatusCard } from "../ui/Card.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type ProTab = "home" | "requests" | "offers" | "sales" | "shop";

/** The active branch: its business and its name, as the header and the panels name it. */
export type ProScope = { business: string; branch: string };

type Key = Parameters<typeof tp>[0];

const EMPTY: Record<ProTab, { icon: IconName; title: Key; body: Key; heading?: Key }> = {
  home: { icon: "check", title: "empty.homeTitle", body: "empty.homeBody" },
  requests: { icon: "search", title: "empty.requestsTitle", body: "empty.requestsBody", heading: "tabs.requests" },
  offers: { icon: "tag", title: "empty.offersTitle", body: "empty.offersBody", heading: "tabs.offers" },
  sales: { icon: "receipt", title: "empty.salesTitle", body: "empty.salesBody", heading: "tabs.sales" },
  shop: { icon: "shop", title: "empty.shopTitle", body: "empty.shopBody" },
};

export function ProHeader({ business, branch }: { business?: string | undefined; branch?: string | undefined }) {
  return (
    <View style={styles.top}>
      <View style={styles.names}>
        <Txt variant="fine">{tp("header.mode")}</Txt>
        <Txt variant="strong">{business ?? tp("header.noBranch")}</Txt>
      </View>
      {branch ? (
        <View style={styles.scope}>
          <Icon name="pin" color={color.forest} />
          <Txt variant="strong" tone="forest">
            {branch}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

export function ProEmpty({
  tab,
  scope,
  onBack,
  onRequests,
  header,
}: {
  tab: ProTab;
  scope?: ProScope | undefined;
  onBack?: () => void;
  /** Opens Demandes (M04's "Répondre aux recherches", M06's "Voir les demandes"). */
  onRequests?: () => void;
  header?: ReactNode;
}) {
  const empty = EMPTY[tab];
  const panel = (
    <StatusCard icon={empty.icon} title={tp(empty.title)}>
      <Txt>{tp(empty.body)}</Txt>
      {scope && tab !== "home" && tab !== "shop" ? <Txt variant="sub">{tp("scope", scope)}</Txt> : null}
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
          {empty.heading ? <Txt variant="title">{tp(empty.heading)}</Txt> : null}
          {panel}
          {tab === "offers" && onRequests ? (
            <Link label={tp("seeRequests")} onPress={onRequests} chevron testID="pro-see-requests" />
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
    flexWrap: "wrap",
  },
  names: { gap: 4, flexShrink: 1 },
  scope: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
});
