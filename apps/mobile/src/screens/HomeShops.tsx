// The shops on Accueil (B04; ADR-100; docs/plans/stage-6-app-mes-boutiques.md), one entry at a time: « Les boutiques » for who
// follows none, never an empty section; then « Mes boutiques », the shops followed by their photo or their first letter,
// « Voir tout » opening what changed there, and « Découvrir » the others.
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { ShopRowView } from "../shops/shopsWords.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { ShopFace } from "../ui/ShopFace.tsx";
import { color, font, ground, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";

export type HomeShopsProps = {
  /** The shops followed, the last first; none: the way to « Les boutiques » alone; null: they couldn't be read, and « Mes
   * boutiques » says why. */
  followed: readonly ShopRowView[] | null;
  onDiscover: () => void;
  onAll: () => void;
  onOpen: (shop: ShopRowView) => void;
};

const FACE = 60;
/** A shop's column at the ordinary size of the letters. */
const COLUMN = 88;

/** One line that leads there. */
const Way = ({
  title,
  lead,
  onPress,
  testID,
}: {
  title: string;
  lead?: string;
  onPress: () => void;
  testID: string;
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="link"
    accessibilityLabel={lead ? `${title}. ${lead}` : title}
    testID={testID}
    style={({ pressed }) => [styles.way, pressed && styles.pressed]}
  >
    <View style={styles.tile}>
      <Icon name="shop" color={color.forest} />
    </View>
    <View style={styles.words}>
      <Txt variant="strong">
        {title}
        <Room />
      </Txt>
      {lead ? (
        <Txt variant="sub">
          {lead}
          <Room />
        </Txt>
      ) : null}
    </View>
    <Icon name="forward" color={color.forest} />
  </Pressable>
);

export function HomeShops({ followed, onDiscover, onAll, onOpen }: HomeShopsProps) {
  // As wide as the letters: a long name breaks between its words, not inside one (T51).
  const { fontScale } = useWindowDimensions();
  const bubble = [styles.bubble, { width: Math.round(COLUMN * Math.max(1, fontScale)) }];
  if (followed === null) return <Way title={tb("myShops.title")} onPress={onAll} testID="home-my-shops-way" />;
  if (followed.length === 0)
    return <Way title={tb("shops.title")} lead={tb("shops.lead")} onPress={onDiscover} testID="home-shops" />;
  return (
    <View style={styles.group} testID="home-my-shops">
      <View style={styles.spread}>
        <Txt variant="title" accessibilityRole="header">
          {tb("myShops.title")}
          <Room />
        </Txt>
        <Link
          label={tb("home.allPlans")}
          accessibilityLabel={tb("myShops.allSpoken")}
          chevron
          onPress={onAll}
          testID="home-my-shops-all"
        />
      </View>
      {/* To the edges of the phone, so that a shop cut there says there are more to the side. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.side}
        contentContainerStyle={styles.sideIn}
      >
        {followed.map((shop) => (
          <Pressable
            key={shop.id}
            onPress={() => {
              onOpen(shop);
            }}
            accessibilityRole="link"
            accessibilityLabel={shop.name}
            testID={`home-shop-${shop.id}`}
            style={({ pressed }) => [bubble, pressed && styles.pressed]}
          >
            <ShopFace name={shop.name} photo={shop.photo} size={FACE} />
            <Txt variant="sub" style={styles.name}>
              {shop.name}
            </Txt>
          </Pressable>
        ))}
        <Pressable
          onPress={onDiscover}
          accessibilityRole="link"
          accessibilityLabel={tb("myShops.discover")}
          testID="home-shops-discover"
          style={({ pressed }) => [bubble, pressed && styles.pressed]}
        >
          <View style={styles.more}>
            <Icon name="plus" color={color.forest} />
          </View>
          <Txt variant="sub" style={[styles.name, styles.discover]}>
            {tb("myShops.more")}
          </Txt>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  way: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
  tile: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: ground.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  words: { flex: 1 },
  group: { gap: 8 },
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  side: { marginHorizontal: -16, flexGrow: 0 },
  sideIn: { gap: 4, paddingHorizontal: 12, alignItems: "flex-start" },
  bubble: { alignItems: "center", gap: 6, paddingHorizontal: 4 },
  name: { textAlign: "center", color: color.ink },
  discover: { color: color.forest, fontFamily: font.semibold },
  more: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: color.control,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.7 },
});
