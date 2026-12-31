// What a buyer keeps and what they saved, in Moi (Stage 3, slice 9; ux §15; docs/plans/stage-3-favourites-savings.md),
// as handoff 6's F11 and F12 draw them, their differences in docs/design/handoff-6/check.md:
// - B26 / Enregistré: one line each, a pack with its prices now, the line opening its page (D8) and
//   its heart beside it (D6). The shops followed are in « Mes boutiques » (ADR-100).
// - B27 / Achat terminé: the total proved, then each purchase: what was paid, where and when, the lowest price
//   in another shop when they reserved with its shop, its zone and its hour (D11), and what it saved; or that no price is
//   there to compare with.
// Nothing kept, nothing bought, offline: built from components. The flow is src/saved/SavedFlow.tsx.
import { useRef, type ComponentRef } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { allSimulated } from "../payments/paymentWords.ts";
import type { Said } from "../requests/matchWords.ts";
import type { FavouriteView, SavingView } from "../saved/savedWords.ts";
import { useBroughtUp } from "../ui/News.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { Heart, HeartTrouble, type HeartNotice } from "./Heart.tsx";
import { Simulated } from "./Payments.tsx";

export type FavouritesPageProps = {
  onBack: () => void;
  /** Null until they're read, or when they can't be. */
  items: readonly FavouriteView[] | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  /** Why the last heart pressed changed nothing: under its line. */
  notice: HeartNotice | null;
  onOpen: (one: FavouriteView) => void;
  onHeart: (one: FavouriteView) => void;
};

/** One line, and under it why its heart changed nothing: brought into view together. */
function Kept({
  one,
  notice,
  onOpen,
  onHeart,
}: { one: FavouriteView } & Pick<FavouritesPageProps, "notice" | "onOpen" | "onHeart">) {
  const block = useRef<ComponentRef<typeof View>>(null);
  const said = notice?.of === one.key ? notice : null;
  useBroughtUp(said?.turn ?? null, block);
  // What tells two of the same title apart is in the heart's name too.
  const name = [one.title, one.detail].filter(Boolean).join(", ");
  return (
    <View ref={block} collapsable={false}>
      <RowLink
        title={one.title}
        detail={one.detail}
        line={one.line}
        spoken={one.spoken}
        onPress={() => {
          onOpen(one);
        }}
        action={
          <Heart
            kept={one.kept}
            label={tb(one.kept ? "favourites.removeOne" : "favourites.addOne", { name })}
            onPress={() => {
              onHeart(one);
            }}
            testID={`favourite-heart-${one.key}`}
          />
        }
        testID={`favourite-${one.key}`}
      />
      {said ? (
        <View style={styles.trouble}>
          <HeartTrouble notice={said} />
        </View>
      ) : null}
    </View>
  );
}

/** B26 · Favoris. */
export function FavouritesPage({ onBack, items, stopped, stale, notice, onOpen, onHeart }: FavouritesPageProps) {
  return (
    <Screen
      title={tb("favourites.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      testID={items ? "favourites" : "favourites-waiting"}
    >
      {stale ? <Stale stale={stale} failed={tb("favourites.unread")} /> : null}
      {stopped ? (
        <Stopped stopped={stopped} loading={tb("favourites.loading")} failed={tb("favourites.unread")} />
      ) : null}
      {items?.length === 0 ? <Txt testID="favourites-empty">{tb("favourites.empty")}</Txt> : null}
      {items && items.length > 0 ? (
        <View>
          {items.map((one) => (
            <Kept key={one.key} one={one} notice={notice} onOpen={onOpen} onHeart={onHeart} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const Line = ({ said, sub = false }: { said: Said; sub?: boolean }) => (
  <Txt {...(sub ? { variant: "sub" as const } : {})}>{said.text}</Txt>
);

/** One purchase: read as one by a screen reader, « Simulation » first unless it's over them all (T44). */
function Purchase({ one, simulationSaid }: { one: SavingView; simulationSaid: boolean }) {
  const simulated = one.simulated && !simulationSaid;
  const spoken = [
    simulated ? tb("payments.simulated") : null,
    one.title,
    one.detail,
    one.paid.spoken,
    one.day.spoken,
    ...(one.reference
      ? [tb("savings.reference"), one.reference.shop.spoken, one.reference.when.spoken]
      : // Its full stop comes with the join, as every line's.
        [tb("savings.none").replace(/\.$/u, "")]),
    one.saved?.spoken,
    one.givenBack?.spoken,
  ];
  return (
    <View
      style={styles.purchase}
      accessible
      accessibilityLabel={spoken.filter(Boolean).join(". ")}
      testID={`saving-${one.id}`}
    >
      {simulated ? <Simulated /> : null}
      <Txt variant="strong">{one.title}</Txt>
      {one.detail === "" ? null : <Txt variant="sub">{one.detail}</Txt>}
      <Line said={one.paid} />
      <Line said={one.day} sub />
      {one.reference ? (
        <View style={styles.reference}>
          <Txt variant="sub">{tb("savings.reference")}</Txt>
          <Line said={one.reference.shop} />
          <Line said={one.reference.when} sub />
        </View>
      ) : (
        <Txt variant="sub">{tb("savings.none")}</Txt>
      )}
      {one.saved ? (
        <Txt variant="strong" tone="forest">
          {one.saved.text}
        </Txt>
      ) : null}
      {one.givenBack ? <Line said={one.givenBack} sub /> : null}
    </View>
  );
}

export type SavingsPageProps = {
  onBack: () => void;
  /** Null when nothing is proved: the purchases say why, each. */
  total: Said | null;
  items: readonly SavingView[] | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
};

/** B27 · Mes économies. */
export function SavingsPage({ onBack, total, items, stopped, stale }: SavingsPageProps) {
  // Said once over them all, else on each purchase it's true of (T44).
  const simulated = allSimulated(items ?? []);
  return (
    <Screen
      title={tb("savings.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      testID={items ? "savings" : "savings-waiting"}
    >
      {stale ? <Stale stale={stale} failed={tb("savings.failed")} body={null} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("savings.loading")} failed={tb("savings.failed")} /> : null}
      {items?.length === 0 ? <Txt testID="savings-empty">{tb("savings.empty")}</Txt> : null}
      {items && items.length > 0 ? (
        <View>
          {simulated ? <Simulated /> : null}
          {total ? (
            <View style={styles.total}>
              <Txt variant="amount" accessibilityLabel={total.spoken} testID="savings-total">
                {total.text}
              </Txt>
            </View>
          ) : null}
          {items.map((one) => (
            <Purchase key={one.id} one={one} simulationSaid={simulated} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  trouble: { paddingVertical: 12 },
  // Handoff 6's lines: no card, a rule after each.
  total: { paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: hairline.row },
  purchase: { paddingVertical: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: hairline.row },
  reference: { gap: 4, paddingTop: 4 },
});
