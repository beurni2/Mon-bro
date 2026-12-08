// The founder's wordmark and B, as delivered (design/reference/brand/logos/Mon_Bro_Wordmark_Forest.svg
// and Mon_Bro_Symbol_Forest.svg): the wordmark at least 96 points wide (brand p2), its accessible
// name the brand's name.
import { View } from "react-native";
import { SvgXml } from "react-native-svg";

import { ts } from "../copy/index.ts";
import { symbolForest, wordmarkForest } from "./brand.generated.ts";

export function Wordmark({ width = 144 }: { width?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={ts("brand")}>
      <SvgXml xml={wordmarkForest} width={width} height={(width * 101) / 505} />
    </View>
  );
}

/** The B on its own, as handoff 1's Accueil (F19) heads the greeting with it: 20 points high at
 * least (brand p2). It only brands the screen, so screen readers skip it. */
export function BrandMark({ height = 26 }: { height?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={symbolForest} width={(height * 94) / 100} height={height} />
    </View>
  );
}
