// What a shop tells the buyers of its own: its photos of the product (ADR-104), its words as it wrote them, then its voice, played at a press, and the way to
// report them: about its product (ADR-092; docs/plans/stage-6-app-product-details.md), under its price in Le Prix du Jour
// (B11) and on its offer (B09), and about itself (docs/plans/stage-6-app-shop-presentation.md), on its page (B31). The same
// for every shop (T73). A shop that says nothing shows nothing.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { ProductPhotos, type ShownPhoto } from "../ui/CatalogPhotos.tsx";
import { Txt } from "../ui/Txt.tsx";
import { VoiceNote, type VoiceNoteView } from "../ui/VoiceNote.tsx";
import { photosWords } from "./Find.tsx";
import { useReportParts, type ReportItemView } from "./Report.tsx";

export type ShopSaysView = {
  /** The shop's own of the product, never among the catalog's (T71; ADR-104); null for none. */
  photos: readonly ShownPhoto[] | null;
  /** `spoken`: whose words they are, said with them. */
  note: { text: string; spoken: string } | null;
  voice: VoiceNoteView | null;
  report: ReportItemView;
};

/** The words and the voice, without the way to report them: a shop's own page previewed (M20). */
export function Said({
  note,
  voice,
  quoted,
  testID,
}: Omit<ShopSaysView, "report" | "photos"> & { quoted: boolean; testID: string }) {
  return (
    <>
      {note ? (
        <Txt accessibilityLabel={note.spoken} testID={`${testID}-note`}>
          {quoted ? tb("shopSays.quoted", { note: note.text }) : note.text}
        </Txt>
      ) : null}
      {voice ? <VoiceNote {...voice} testID={`${testID}-voice`} /> : null}
    </>
  );
}

/** `alone`: on a page of its own the block has a title; in its shop's card, a line over the words says they're the
 * shop's, never Mon Bro's. `itself`: on its own page, where it speaks of itself, they stand in quotation marks instead,
 * as on its public page. */
export function ShopSays({
  says,
  alone,
  itself,
  testID,
}: {
  says: ShopSaysView;
  alone?: boolean;
  itself?: boolean;
  testID: string;
}) {
  const { action, after } = useReportParts(says.report, { name: `${testID}-report`, pro: false });
  return (
    <View style={styles.block} testID={testID}>
      {says.photos && says.photos.length > 0 ? (
        <>
          <Txt variant="sub">{tb("shopSays.photos")}</Txt>
          <ProductPhotos
            photos={says.photos}
            size="own"
            words={{ ...photosWords(), one: tb("shopSays.photoOne"), all: () => "" }}
            testID={`${testID}-photo`}
          />
        </>
      ) : null}
      {alone ? (
        <Txt variant="section">{tb("shopSays.title")}</Txt>
      ) : says.note && !itself ? (
        <Txt variant="sub">{tb("shopSays.title")}</Txt>
      ) : null}
      <Said note={says.note} quoted={Boolean(itself)} voice={says.voice} testID={testID} />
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
