// B04 / Prix du Jour (ux §04; T53; docs/plans/stage-3-elsewhere.md), as the founder's mockup of 29 December 2026 draws it
// (ADR-086): Accueil's « Le Prix du Jour », « Comparer », then three packs side by side, each its photo, « Dès 14 000 F »,
// when that price was confirmed (T4) and how many shops have one, the whole card opening its prices. At large text, one line
// each, as handoff 6's F01 has them. No price in the buyer's zones: said once, with « Comparer » still there. What
// couldn't be read says so in its place, and the rest of Accueil stands. src/daily/useHomePrices.ts holds
// the reads and src/daily/dayWords.ts the words.
import { ScrollView, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { HomePackView } from "../daily/dayWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Txt } from "../ui/Txt.tsx";
import { PackLine } from "./Daily.tsx";
import { PackTile } from "./PackTile.tsx";

export type HomePricesProps = {
  said:
    | { kind: "loading" }
    /** Nothing read yet, and it can't be for now. */
    | { kind: "failed" }
    /** A guest who chose no zone: nowhere to compare. */
    | { kind: "noZones" }
    /** No price in the zones, by the server's answer. */
    | { kind: "none" }
    /** `older`: as last read, offline or after a failed read again (T52). */
    | { kind: "packs"; packs: readonly HomePackView[]; older: boolean };
  /** « Réessayer » when the prices couldn't be read; null when Accueil already has one, over it all. */
  onRetry: (() => void) | null;
  onCompare: () => void;
  onOpen: (variantId: string) => void;
  onZones: () => void;
  /** « Mes prix demandés · 1 réponse privée », while a shop's answer to this buyer holds (slice 5): how many,
   * never an amount (T11). */
  asked?: { line: string; onOpen: () => void } | null | undefined;
};

const Retry = ({ onRetry }: Pick<HomePricesProps, "onRetry">) =>
  onRetry ? <Link label={tb("home.retry")} role="button" onPress={onRetry} testID="home-prices-retry" /> : null;

function Packs({ packs, onOpen }: { packs: readonly HomePackView[]; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  if (stacked) return packs.map((pack) => <PackLine key={pack.id} pack={pack} onOpen={onOpen} />);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.across}
      contentContainerStyle={styles.tiles}
      testID="home-prices-packs"
    >
      {packs.map((pack) => (
        <PackTile key={pack.id} pack={pack} onOpen={onOpen} />
      ))}
    </ScrollView>
  );
}

function Said({ said, onRetry, onOpen, onZones }: HomePricesProps) {
  if (said.kind === "loading") return <Txt variant="sub">{tb("daily.loading")}</Txt>;
  if (said.kind === "none") return <Txt>{tb("daily.noneHere")}</Txt>;
  if (said.kind === "failed")
    return (
      <>
        <Txt variant="sub">{tb("daily.failed")}</Txt>
        <Retry onRetry={onRetry} />
      </>
    );
  if (said.kind === "noZones")
    return (
      <>
        <Txt>{tb("daily.noZones")}</Txt>
        <Link label={tb("daily.chooseZones")} onPress={onZones} testID="home-prices-zones" />
      </>
    );
  // « Prix à actualiser » says it already when no amount is left.
  const amounts = said.packs.some((pack) => pack.confirmed !== null);
  return (
    <>
      <Packs packs={said.packs} onOpen={onOpen} />
      {said.older && amounts ? (
        <Txt variant="sub" style={styles.older} testID="home-prices-older">
          {tb("daily.stale")}
        </Txt>
      ) : null}
      {said.older ? <Retry onRetry={onRetry} /> : null}
    </>
  );
}

export function HomePrices(props: HomePricesProps) {
  return (
    <View testID="home-prices">
      <View style={styles.head}>
        <Txt variant="title" accessibilityRole="header" style={styles.title}>
          {tb("daily.title")}
        </Txt>
        {props.said.kind === "noZones" ? null : (
          <Link
            label={tb("daily.compare")}
            chevron
            accessibilityLabel={tb("daily.compareAll")}
            onPress={props.onCompare}
            testID="home-prices-compare"
          />
        )}
      </View>
      {props.asked ? (
        <RowLink title={tb("ask.mine")} line={props.asked.line} onPress={props.asked.onOpen} testID="home-asked" />
      ) : null}
      <Said {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  // « Comparer » goes under the title when large text leaves it no room beside it.
  head: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
  },
  title: { flexShrink: 1 },
  // To both edges of the screen, the page's own margin inside.
  across: { marginHorizontal: -16 },
  tiles: { paddingHorizontal: 16, gap: 12 },
  older: { marginTop: 8 },
});
