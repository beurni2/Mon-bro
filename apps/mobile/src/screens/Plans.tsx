// B15 · Bons plans / Aucun plan dans tes zones: the segment between Plans d'offre and Plans
// d'achat as handoff 0's sheet 11 draws it (selection marked by fill, check and label, T49), and
// each type's empty state in the words and icons of F19 (ux §01, §10).
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type PlanKind = "offers" | "buying";

export function Plans({ kind, onKind }: { kind: PlanKind; onKind: (kind: PlanKind) => void }) {
  return (
    <Screen testID="plans" tabbed>
      <Txt variant="title">{tb("plans.title")}</Txt>
      <View style={styles.seg} accessibilityRole="tablist">
        {(["offers", "buying"] as const).map((k) => {
          const on = k === kind;
          const label = tb(k === "offers" ? "plans.offers" : "plans.buying");
          return (
            <Pressable
              key={k}
              onPress={() => {
                onKind(k);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label}
              style={[styles.option, on && styles.on]}
              testID={`plans-${k}`}
            >
              {on ? <Icon name="check" size={16} color={color.cream} /> : null}
              <Txt variant="strong" style={[styles.label, { color: on ? color.cream : color.forest }]}>
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      {kind === "offers" ? (
        <StatusCard icon="shop" title={tb("home.noOffers")}>
          <Txt>{tb("home.noOffersBody")}</Txt>
        </StatusCard>
      ) : (
        <StatusCard icon="bag" title={tb("home.noBuying")}>
          <Txt>{tb("home.noBuyingBody")}</Txt>
        </StatusCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  seg: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
    borderRadius: radius.control,
    padding: 3,
    gap: 4,
  },
  option: {
    flex: 1,
    minHeight: touch,
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 6,
  },
  on: { backgroundColor: color.forest },
  label: { fontFamily: "SourceSans3_600SemiBold", textAlign: "center", flexShrink: 1 },
});
