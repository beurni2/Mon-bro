// What a shop tells the buyers about its product (ADR-092; docs/plans/stage-6-app-product-details.md): its words as it
// wrote them, then its voice, played at a press, and the way to report them. Under its price in Le Prix du Jour (B11) and
// on its offer (B09), the same for every shop (T73). A shop that says nothing shows nothing.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Txt } from "../ui/Txt.tsx";
import { VoiceNote, type VoiceNoteView } from "../ui/VoiceNote.tsx";
import { useReportParts, type ReportItemView } from "./Report.tsx";

export type ShopSaysView = {
  /** `spoken`: whose words they are, said with them. */
  note: { text: string; spoken: string } | null;
  voice: VoiceNoteView | null;
  report: ReportItemView;
};

/** `alone`: on a page of its own the block has a title; in its shop's card, a line over the words says they're the
 * shop's, never Mon Bro's. */
export function ShopSays({ says, alone, testID }: { says: ShopSaysView; alone?: boolean; testID: string }) {
  const { action, after } = useReportParts(says.report, { name: `${testID}-report`, pro: false });
  return (
    <View style={styles.block} testID={testID}>
      {alone ? (
        <Txt variant="section">{tb("shopSays.title")}</Txt>
      ) : says.note ? (
        <Txt variant="sub">{tb("shopSays.title")}</Txt>
      ) : null}
      {says.note ? (
        <Txt accessibilityLabel={says.note.spoken} testID={`${testID}-note`}>
          {says.note.text}
        </Txt>
      ) : null}
      {says.voice ? <VoiceNote {...says.voice} testID={`${testID}-voice`} /> : null}
      <View style={styles.report}>{action}</View>
      {after}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  // Its word under the others': the button's own margin is out of the way.
  report: { alignSelf: "flex-start", marginLeft: -14 },
});
