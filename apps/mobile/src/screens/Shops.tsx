// « Les boutiques » (ADR-100; docs/plans/stage-6-app-mes-boutiques.md), as the founder's drawing of 31 December 2026 shows
// it: the zones of this visit, a search by name, what they sell, then the shops, each opening its page and followed from
// its line. One thing to do at a time: nothing about their prices here.
import { useRef, type ComponentRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { zonesText } from "../daily/dayWords.ts";
import type { ShopRowView } from "../shops/shopsWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import type { HeartNotice } from "./Heart.tsx";
import { ShopRows, StopFollowing, type StopFollowingProps } from "./ShopRows.tsx";
import { ZonesPill } from "./ZonesPill.tsx";

export type ShopsPageProps = {
  onBack: () => void;
  zones: readonly string[];
  onZones: () => void;
  words: string;
  onWords: (words: string) => void;
  /** What the shops of these zones sell; the chosen one's id, or null for « Toutes ». */
  categories: readonly { id: string; name: string }[];
  category: string | null;
  onCategory: (id: string | null) => void;
  /** Null until they're read, or when they can't be. */
  shops: readonly ShopRowView[] | null;
  /** « Voir plus de boutiques »; null when they're all here. */
  more: (() => void) | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  notice: HeartNotice | null;
  onOpen: (shop: ShopRowView) => void;
  onFollow: (shop: ShopRowView) => void;
  stop: StopFollowingProps;
};

/** Nothing to list: none in these zones, where adding one is the way on; or none by that name or that kind. */
const None = ({ searched, onZones }: { searched: boolean; onZones: () => void }) => (
  <StatusCard icon="shop" title={tb(searched ? "shops.noMatch" : "shops.none")} testID="shops-none">
    <Txt>{tb(searched ? "shops.noMatchBody" : "shops.noneBody")}</Txt>
    <Link label={tb("shops.addZones")} onPress={onZones} testID="shops-add-zones" />
  </StatusCard>
);

export function ShopsPage(props: ShopsPageProps) {
  const { zones, words, categories, category, shops, more, stopped, stale } = props;
  const searched = words.trim() !== "" || category !== null;
  /** No shop at all in these zones: nothing to search. */
  const empty = shops?.length === 0 && !searched;
  const openerRef = useRef<ComponentRef<typeof View>>(null);
  return (
    <>
      <Screen
        title={tb("shops.title")}
        onBack={props.onBack}
        backLabel={tb("daily.back")}
        testID={shops ? "shops" : "shops-waiting"}
      >
        {zones.length > 0 ? (
          <>
            <View style={styles.zones}>
              <ZonesPill
                zones={zones}
                spoken={tb("shops.zonesSpoken", { zones: zonesText(zones) })}
                onPress={props.onZones}
                testID="shops-zones"
              />
            </View>
            {empty ? null : (
              <SearchField
                label={tb("shops.search")}
                value={words}
                onChange={props.onWords}
                maxLength={60}
                testID="shops-search"
              />
            )}
          </>
        ) : null}
        {categories.length > 1 ? (
          // To the edges of the phone, so that a chip cut there says there's more to the side.
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.chips}
            contentContainerStyle={styles.chipsIn}
            accessibilityRole="radiogroup"
            accessibilityLabel={tb("shops.categories")}
          >
            {[{ id: null, name: tb("shops.all") }, ...categories].map(({ id, name }) => (
              <Chip
                key={id ?? "all"}
                role="radio"
                label={name}
                checked={id === category}
                onPress={() => {
                  props.onCategory(id);
                }}
                testID={`shops-category-${id ?? "all"}`}
              />
            ))}
          </ScrollView>
        ) : null}
        {stale ? <Stale stale={stale} failed={tb("shops.failed")} body={null} /> : null}
        {stopped ? (
          <Stopped
            stopped={stopped}
            loading={tb("shops.loading")}
            failed={tb("shops.failed")}
            noZones={tb("shops.noZones")}
          />
        ) : null}
        {shops?.length === 0 ? <None searched={searched} onZones={props.onZones} /> : null}
        {shops && shops.length > 0 ? (
          <ShopRows
            shops={shops}
            notice={props.notice}
            onOpen={props.onOpen}
            onFollow={props.onFollow}
            openerRef={openerRef}
          />
        ) : null}
        {more ? <Button kind="secondary" label={tb("shops.more")} onPress={more} testID="shops-more" /> : null}
      </Screen>
      <StopFollowing {...props.stop} openerRef={openerRef} />
    </>
  );
}

const styles = StyleSheet.create({
  zones: { alignSelf: "flex-start", maxWidth: "100%" },
  chips: { marginHorizontal: -16, flexGrow: 0 },
  chipsIn: { gap: 8, paddingHorizontal: 16 },
});
