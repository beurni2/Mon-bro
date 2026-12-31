// A shop's own photo in a small disc, or the first letter of its name without one (ADR-100; docs/plans/
// stage-6-app-mes-boutiques.md): what tells one shop from another in a list, on Accueil and at the top of its page. The
// photo is the first of those its page shows, so a shop that puts its sign or its logo first is known by it. Never drawn
// or generated (T50), and never said: the shop's name stands beside it.
import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { color, font, ground } from "./theme.ts";
import { Txt } from "./Txt.tsx";

/** « D » for « Debby Shop », « É » for « Élégance Faso »; its first letter or figure, whatever comes before it. */
const initial = (name: string) => (/[\p{L}\p{N}]\p{M}*/u.exec(name)?.[0] ?? "").toLocaleUpperCase("fr");

export function ShopFace({ name, photo, size }: { name: string; photo: string | null; size: number }) {
  /** The address that couldn't be drawn: another one is tried. */
  const [broken, setBroken] = useState<string | null>(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View
      style={[styles.disc, round]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="shop-face"
    >
      {photo !== null && photo !== broken ? (
        <Image
          source={{ uri: photo }}
          style={round}
          resizeMode="cover"
          onError={() => {
            setBroken(photo);
          }}
        />
      ) : (
        // The disc keeps its size whatever the text's, and its letter with it.
        <Txt allowFontScaling={false} style={[styles.letter, { fontSize: size * 0.42, lineHeight: size * 0.54 }]}>
          {initial(name)}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { backgroundColor: ground.panel, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  letter: { fontFamily: font.bold, color: color.forest },
});
