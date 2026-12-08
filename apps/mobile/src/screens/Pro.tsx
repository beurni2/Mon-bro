// Espace Pro in Stage 0 (spec §18; ux §01, §16): its header names the mode and the active branch,
// as handoff 0's sheet 11 draws it ("Espace Pro" over the business, the branch with its pin), and
// each of its five tabs says honestly that nothing is there yet. A shop's business and branches
// arrive with Stage 1's registration (M01) and branch switch (M03); until then the header says no
// branch is active. "Revenir à mes achats" returns to the buyer's Moi, where the mode was entered.
// Built from the components; for the next handoff to draw (M04 / Rien à traiter included).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type ProTab = "home" | "requests" | "offers" | "sales" | "shop";

const EMPTY: Record<ProTab, { icon: IconName; title: Parameters<typeof tp>[0]; body: Parameters<typeof tp>[0] }> = {
  home: { icon: "home", title: "empty.homeTitle", body: "empty.homeBody" },
  requests: { icon: "list", title: "empty.requestsTitle", body: "empty.requestsBody" },
  offers: { icon: "tag", title: "empty.offersTitle", body: "empty.offersBody" },
  sales: { icon: "bag", title: "empty.salesTitle", body: "empty.salesBody" },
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

export function ProEmpty({ tab, onBack, header }: { tab: ProTab; onBack?: () => void; header?: ReactNode }) {
  const empty = EMPTY[tab];
  return (
    <Screen testID={`pro-${tab}`} tabbed header={header ?? <ProHeader />}>
      <StatusCard icon={empty.icon} title={tp(empty.title)}>
        <Txt>{tp(empty.body)}</Txt>
      </StatusCard>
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
