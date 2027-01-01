// « Mes boutiques » (ADR-100; docs/plans/stage-6-app-mes-boutiques.md), as the founder's drawing of 31 December 2026 shows
// it, in two views: « Actualités », what changed at the shops followed, the latest first, and « Boutiques », the shops
// themselves. Nobody writes a post: each line is a price put down, a product put back or added, a Plan d'offre opened, with
// the price of now, so none sells what has ended (T2, T28). No like, no comment, no count of who follows.
import { useRef, type ComponentRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { NewsView } from "../shops/newsWords.ts";
import type { ShopRowView } from "../shops/shopsWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { ShopFace } from "../ui/ShopFace.tsx";
import { color, font, ground, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";
import type { HeartNotice } from "./Heart.tsx";
import { Simulated } from "./Payments.tsx";
import { ShopRows, StopFollowing, type StopFollowingProps } from "./ShopRows.tsx";

export type MyShopsView = "news" | "shops";

export type MyShopsPageProps = {
  onBack: () => void;
  view: MyShopsView;
  onView: (view: MyShopsView) => void;
  /** Null until they're read, or when they can't be. */
  shops: readonly ShopRowView[] | null;
  shopsStopped: DayStopped | null;
  shopsStale: DayStale | null;
  /** What changed at them; null until it's read, or when it can't be. */
  news: readonly NewsView[] | null;
  newsStopped: DayStopped | null;
  newsStale: DayStale | null;
  /** « Voir plus », the days before; null when they're all here. `stopped`: why the last press brought nothing, said in
   * its place. */
  more: { busy: boolean; stopped: DayStopped | null; onPress: () => void } | null;
  onNews: (one: NewsView) => void;
  notice: HeartNotice | null;
  onOpen: (shop: ShopRowView) => void;
  onFollow: (shop: ShopRowView) => void;
  onDiscover: () => void;
  stop: StopFollowingProps;
};

/** One change at one shop, the whole card opening what it's about. */
function News({ one, onOpen }: { one: NewsView; onOpen: (one: NewsView) => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(one);
      }}
      accessibilityRole="link"
      accessibilityLabel={[one.spoken, entryPhotoSpoken(one.entry)].filter(Boolean).join(". ")}
      testID={`news-${one.id}`}
      style={({ pressed }) => [styles.news, pressed && styles.pressed]}
    >
      <View style={[styles.head, stacked && styles.wrap]}>
        <ShopFace name={one.shop} photo={one.shopPhoto} size={32} />
        <Txt variant="strong" style={styles.words}>
          {one.shop}
          <Room />
        </Txt>
        {one.when ? (
          <Txt variant="sub" style={stacked ? styles.under : null}>
            {one.when}
            <Room />
          </Txt>
        ) : null}
      </View>
      <View style={[styles.body, stacked && styles.column]}>
        <EntryPhoto entry={one.entry} size="row" quiet />
        <View style={stacked ? null : styles.words}>
          <View style={[styles.pill, one.drop && styles.drop]}>
            <Txt variant="sub" style={[styles.pillWords, one.drop && styles.dropWords]}>
              {one.what}
              <Room />
            </Txt>
          </View>
          <Txt variant="strong">
            {one.title}
            <Room />
          </Txt>
          {one.exact ? <Txt variant="sub">{one.exact}</Txt> : null}
          {one.price ? (
            <View style={styles.price}>
              <Txt variant="section" accessibilityRole="text">
                {one.price}
                <Room />
              </Txt>
              {one.beside ? (
                <Txt variant="sub">
                  {one.beside}
                  <Room />
                </Txt>
              ) : null}
              {one.before ? (
                <Txt variant="sub" style={styles.before}>
                  {one.before}
                </Txt>
              ) : null}
            </View>
          ) : null}
          {one.apart ? <Txt variant="sub">{one.apart}</Txt> : null}
          {one.line ? <Txt variant="sub">{one.line}</Txt> : null}
        </View>
      </View>
      {one.more ? <Txt variant="sub">{one.more}</Txt> : null}
    </Pressable>
  );
}

function Activity(props: MyShopsPageProps) {
  const { news, newsStopped, newsStale, more } = props;
  return (
    <>
      {newsStale ? <Stale stale={newsStale} failed={tb("myShops.newsFailed")} /> : null}
      {newsStopped ? (
        <Stopped stopped={newsStopped} loading={tb("myShops.newsLoading")} failed={tb("myShops.newsFailed")} />
      ) : null}
      {news?.length === 0 && !more ? (
        <StatusCard icon="shop" title={tb("myShops.noNews")} testID="my-shops-no-news">
          <Txt>{tb("myShops.noNewsBody")}</Txt>
        </StatusCard>
      ) : null}
      {news?.some((one) => one.simulated) ? <Simulated /> : null}
      {news?.map((one) => (
        <News key={one.id} one={one} onOpen={props.onNews} />
      ))}
      {more?.stopped ? (
        <Stopped stopped={more.stopped} loading={tb("myShops.newsLoading")} failed={tb("myShops.newsFailed")} />
      ) : more ? (
        <Button
          kind="secondary"
          label={tb("myShops.moreNews")}
          busyLabel={tb("myShops.newsLoading")}
          busy={more.busy}
          onPress={more.onPress}
          testID="my-shops-more"
        />
      ) : null}
    </>
  );
}

export function MyShopsPage(props: MyShopsPageProps) {
  const { view, shops, shopsStopped, shopsStale } = props;
  const openerRef = useRef<ComponentRef<typeof View>>(null);
  const none = shops?.length === 0;
  return (
    <>
      <Screen
        title={tb("myShops.title")}
        onBack={props.onBack}
        backLabel={tb("daily.back")}
        testID={shops ? "my-shops" : "my-shops-waiting"}
      >
        {shopsStopped ? (
          <Stopped stopped={shopsStopped} loading={tb("shops.loading")} failed={tb("shops.failed")} />
        ) : null}
        {none ? (
          // Following nobody, there's one thing to do.
          <>
            <StatusCard icon="shop" title={tb("myShops.none")} testID="my-shops-none">
              <Txt>{tb("myShops.noneBody")}</Txt>
            </StatusCard>
            <Button label={tb("myShops.discoverFirst")} onPress={props.onDiscover} testID="my-shops-discover" />
          </>
        ) : null}
        {shops && !none ? (
          <>
            <Segment
              options={[
                { of: "news", label: tb("myShops.news") },
                { of: "shops", label: tb("myShops.shops") },
              ]}
              chosen={view}
              onChoose={props.onView}
              testID="my-shops"
            />
            {view === "news" ? (
              <Activity {...props} />
            ) : (
              <>
                {shopsStale ? <Stale stale={shopsStale} failed={tb("shops.failed")} body={null} /> : null}
                <ShopRows
                  shops={shops}
                  notice={props.notice}
                  onOpen={props.onOpen}
                  onFollow={props.onFollow}
                  openerRef={openerRef}
                />
                <Link label={tb("myShops.discover")} chevron onPress={props.onDiscover} testID="my-shops-discover" />
              </>
            )}
          </>
        ) : null}
      </Screen>
      <StopFollowing {...props.stop} openerRef={openerRef} />
    </>
  );
}

const styles = StyleSheet.create({
  news: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 14,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  wrap: { flexWrap: "wrap" },
  // At large text the hour has a line of its own: beside it, the shop's name would break inside its words (T51).
  under: { flexBasis: "100%" },
  body: { flexDirection: "row", alignItems: "center", gap: 14 },
  column: { flexDirection: "column", alignItems: "flex-start" },
  words: { flex: 1, gap: 2 },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: ground.panel,
  },
  // Sunshine is for a real chance to pay less (the founder's design rules, 29 December 2026).
  drop: { backgroundColor: color.sunshine },
  pillWords: { fontFamily: font.bold, color: color.forest },
  dropWords: { color: color.ink },
  price: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 10 },
  before: { textDecorationLine: "line-through" },
  pressed: { opacity: 0.7 },
});
