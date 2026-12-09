// B15 · Les bons plans, from handoff 2's F07 (Aucun plan dans tes zones) and F08 (Aucun plan
// d'achat): the title and its line, the segment between Plans d'offre and Plans d'achat as handoff
// 0's sheet 11 draws it (selection marked by fill, check and label, T49), and each kind's empty
// state with the buyer's zones under it once B03 gives them (the Lab shows Ben's) (ux §01, §10).
// F07's "Mes plans", its line "Élargis tes zones pour voir les Plans d'offre disponibles." with
// "Élargir la recherche", and F08's "Créer un Plan d'achat" with the line that offers it ("Tu peux
// aussi réunir les personnes qui cherchent le même produit."), come with what they need (Mes zones
// in slice 4, Plans d'offre from Stage 6, creating a Plan d'achat in Stage 7), rather than promise
// what isn't there: until then the line says what will appear (new copy, as on Accueil).
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type PlanKind = "offers" | "buying";

export function Plans({
  kind,
  zones,
  onKind,
}: {
  kind: PlanKind;
  zones?: readonly string[] | undefined;
  onKind: (kind: PlanKind) => void;
}) {
  const where = zones && zones.length > 0 ? <Txt variant="sub">{zones.join(" · ")}</Txt> : null;
  return (
    <Screen testID="plans" tabbed>
      <View style={styles.major}>
        <Txt variant="title">{tb("plans.title")}</Txt>
        <Txt variant="sub">{tb("plans.lead")}</Txt>
      </View>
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
        <StatusCard icon="tag" title={tb("plans.noOffers")}>
          <Txt>{tb("plans.noOffersBody")}</Txt>
          {where}
        </StatusCard>
      ) : (
        <StatusCard icon="bag" title={tb("plans.noBuying")}>
          <Txt>{tb("plans.noBuyingBody")}</Txt>
          {where}
        </StatusCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  major: { gap: 6 },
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
