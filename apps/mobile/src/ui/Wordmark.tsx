// The founder's wordmark, as delivered (design/reference/brand/logos/Mon_Bro_Wordmark_Forest.svg),
// at least 96 points wide (brand p2). Its accessible name is the brand's name.
import { View } from "react-native";
import { SvgXml } from "react-native-svg";

import { ts } from "../copy/index.ts";
import { wordmarkForest } from "./brand.generated.ts";

export function Wordmark({ width = 144 }: { width?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={ts("brand")}>
      <SvgXml xml={wordmarkForest} width={width} height={(width * 101) / 505} />
    </View>
  );
}
