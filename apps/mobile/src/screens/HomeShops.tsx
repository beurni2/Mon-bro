// The shops on Accueil (B04; ADR-100; docs/plans/stage-6-app-mes-boutiques.md), one entry at a time: « Les boutiques » for who
// follows none, never an empty section; then « Mes boutiques », the shops followed by their photo or their first letter,
// « Voir tout » opening what changed there, and « Découvrir » the others.
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { ShopRowView } from "../shops/shopsWords.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { ShopFace } from "../ui/ShopFace.tsx";
import { color, font, ground, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";

export type HomeShopsProps = {
  /** The shops followed, the last first; none: the way to « Les boutiques » alone. */
  followed: readonly ShopRowView[];
  onDiscover: () => void;
  onAll: () => void;
  onOpen: (shop: ShopRowView) => void;
};

const FACE = 60;

export function HomeShops({ followed, onDiscover, onAll, onOpen }: HomeShopsProps) {
  if (followed.length === 0)
    return (
      <Pressable
        onPress={onDiscover}
        accessibilityRole="link"
        accessibilityLabel={`${tb("shops.title")}. ${tb("shops.lead")}`}
        testID="home-shops"
        style={({ pressed }) => [styles.way, pressed && styles.pressed]}
      >
        <View style={styles.tile}>
          <Icon name="shop" color={color.forest} />
        </View>
        <View style={styles.words}>
          <Txt variant="strong">
            {tb("shops.title")}
            <Room />
          </Txt>
          <Txt variant="sub">
            {tb("shops.lead")}
            <Room />
          </Txt>
        </View>
        <Icon name="forward" color={color.forest} />
      </Pressable>
    );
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
            style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}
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
          style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}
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
  bubble: { width: 88, alignItems: "center", gap: 6, paddingHorizontal: 4 },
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
