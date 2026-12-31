// The heart that keeps a pack or a shop in Favoris (B26; Stage 3, slice 9; docs/plans/stage-3-favourites-savings.md),
// as handoff 6's F03 and F11 draw it, its icon approved by the founder on 24 December 2026: outlined, or
// filled once kept, in a 48-point target. What it does is said, not shown by its look alone (T49).
// - `PageHeart`: at the right of a pack's page (B11) and a shop's (B31).
// - `KeptLine`: what the last press came to, at the top of that page.
// The flow is src/saved/SavedFlow.tsx.
import { type ComponentRef, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Icon } from "../ui/Icon.tsx";
import { useBroughtUp } from "../ui/News.tsx";
import { color, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { NoticeLine } from "./Ask.tsx";

/** Why a press changed nothing; `of`: which one's, by its name (`nameOf`); `gone`: it has left Mon Bro, and so the lists;
 * `wait`: being counted down; `turn`: which press it was, each bringing its words into view. */
export type HeartNotice = { of: string; text: string; gone: boolean; wait: boolean; turn: number };

/** The heart of a page about one pack or one shop. */
export type HeartProps = {
  kept: boolean;
  /** Kept a moment ago: the page says where to find it, for a while. */
  added: boolean;
  /** Brought into view: the heart is in the top bar and the words in the page. */
  notice: HeartNotice | null;
  onPress: () => void;
};

export function Heart({
  kept,
  label,
  onPress,
  testID,
}: {
  kept: boolean;
  /** « Ajouter aux favoris », « Retirer des favoris », with what it's about in a list. */
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
      testID={testID}
    >
      <Icon name="heart" color={color.forest} filled={kept} />
    </Pressable>
  );
}

export const PageHeart = ({ heart }: { heart: HeartProps }) => (
  <Heart
    kept={heart.kept}
    label={tb(heart.kept ? "favourites.remove" : "favourites.add")}
    onPress={heart.onPress}
    testID="heart"
  />
);

export const HeartTrouble = ({ notice }: { notice: HeartNotice | null }) => (
  <NoticeLine notice={notice && { ...notice, onZones: null }} />
);

/** `added`: what a press that kept it says, « Ajouté à tes favoris, dans Moi. » without them. */
export function KeptLine({ heart, added: kept }: { heart: HeartProps | null; added?: string }) {
  const words = useRef<ComponentRef<typeof View>>(null);
  const added = heart?.added && heart.kept;
  useBroughtUp(heart?.notice?.turn ?? null, words);
  return heart?.notice || added ? (
    <View ref={words} collapsable={false}>
      <HeartTrouble notice={heart.notice} />
      {added ? (
        <Txt variant="sub" testID="heart-added">
          {kept ?? tb("favourites.added")}
        </Txt>
      ) : null}
    </View>
  ) : null;
}

const styles = StyleSheet.create({
  hit: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
});
