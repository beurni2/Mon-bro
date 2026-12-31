// What a shop tells the buyers about its product, in the words of the page that shows it (src/screens/ShopSays.tsx;
// ADR-092), in Le Prix du Jour and on an offer.
import type { ShopDetails } from "../api/shopDetails.ts";
import { tb } from "../copy/index.ts";
import type { ReportItemView } from "../screens/Report.tsx";
import type { ShopSaysView } from "../screens/ShopSays.tsx";
import type { Sound } from "./sound.ts";

/** `shop`: « Alimentation Wend · Pissy », said with each. `hear` asks where its voice is heard. */
export function shopSays(
  details: ShopDetails | undefined,
  {
    shop,
    sound,
    hear,
    reportOf,
  }: {
    shop: string;
    sound: Pick<Sound, "heard" | "failed" | "press">;
    hear: (id: string) => Promise<string>;
    reportOf: (id: string, shop: string) => ReportItemView;
  },
): ShopSaysView | null {
  if (details === undefined) return null;
  const { id, note, voice, photos } = details;
  return {
    photos:
      photos?.map(({ small, large, shape }) => ({
        small,
        large,
        shape,
        kind: null,
        spoken: tb("shopSays.photoSpoken", { shop }),
      })) ?? null,
    note: note === undefined ? null : { text: note, spoken: tb("shopSays.noteSpoken", { shop, note }) },
    voice: voice
      ? {
          label: tb("shopSays.listen"),
          spoken: tb("shopSays.listenTo", { shop }),
          stopSpoken: tb("shopSays.stop", { shop }),
          seconds: voice.seconds,
          heard: sound.heard?.id === id ? sound.heard : null,
          failed: sound.failed?.id === id ? tb(sound.failed.gone ? "shopSays.gone" : "shopSays.unheard") : null,
          onPress: () => {
            sound.press(id, () => hear(id));
          },
        }
      : null,
    report: reportOf(id, shop),
  };
}
