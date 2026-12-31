// A shop on its line, and following it (ADR-100; docs/plans/stage-6-app-mes-boutiques.md): its photo or its first letter,
// its name, what it sells and its zone, then « Suivre », outlined, or « Suivie », filled in the light green and checked, so
// that one can be told from the other without its colour (T49). « Les boutiques » and « Mes boutiques » draw it alike, every
// shop the same, so the look recommends nobody (T73). Following is free, holds nothing and asks the shop nothing; the shop reads
// how many follow it, never who (T14). What a press does is src/saved/SavedFlow.tsx's.
import { useRef, type ComponentRef, type RefObject } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { ShopRowView } from "../shops/shopsWords.ts";
import { Button } from "../ui/Button.tsx";
import { useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useBroughtUp } from "../ui/News.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { ShopFace } from "../ui/ShopFace.tsx";
import { color, ground, hairline, radius, touch } from "../ui/theme.ts";
import { HANG, Room, Txt } from "../ui/Txt.tsx";
import { HeartTrouble, type HeartNotice } from "./Heart.tsx";

/** What opened « Ne plus suivre … ? », for a screen reader's focus to come back to it (src/ui/Sheet.tsx). */
type OpenerRef = RefObject<ComponentRef<typeof View> | null>;

/** « Suivre » or « Suivie », beside a shop's line. Null while nobody knows which, its place kept; none on a shop that takes
 * no buyer for now, which only who follows it can leave. */
function Follow({ shop, onPress, openerRef }: { shop: ShopRowView; onPress: () => void; openerRef: OpenerRef }) {
  const { followed, name, closed } = shop;
  const own = useRef<ComponentRef<typeof View>>(null);
  if (closed && !followed) return null;
  if (followed === null) return <View style={styles.follow} />;
  return (
    <Pressable
      ref={own}
      onPress={() => {
        openerRef.current = own.current;
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={tb(followed ? "follow.oneFollowed" : "follow.one", { name })}
      testID={`follow-${shop.id}`}
      style={({ pressed }) => [styles.follow, styles.edge, followed && styles.followed, pressed && styles.pressed]}
    >
      {followed ? <Icon name="check" color={color.forest} size={18} /> : null}
      <Txt variant="strong" tone="forest">
        {tb(followed ? "follow.followed" : "follow.follow")}
        {HANG}
      </Txt>
    </Pressable>
  );
}

export type ShopRowsProps = {
  shops: readonly ShopRowView[];
  /** Why the last press changed nothing: under its line, or over the list for a shop that has just left it. */
  notice: HeartNotice | null;
  onOpen: (shop: ShopRowView) => void;
  onFollow: (shop: ShopRowView) => void;
  openerRef: OpenerRef;
};

function ShopRow({
  shop,
  notice,
  last,
  onOpen,
  onFollow,
  openerRef,
}: { shop: ShopRowView; last: boolean } & Omit<ShopRowsProps, "shops">) {
  const stacked = useStacked();
  const block = useRef<ComponentRef<typeof View>>(null);
  const said = notice?.of === `shop-${shop.id}` ? notice : null;
  useBroughtUp(said?.turn ?? null, block);
  return (
    <View ref={block} collapsable={false} style={last ? null : styles.rule}>
      <View style={[styles.row, stacked && styles.stacked]}>
        <Pressable
          onPress={() => {
            onOpen(shop);
          }}
          accessibilityRole="link"
          accessibilityLabel={[shop.name, shop.line].filter(Boolean).join(". ")}
          testID={`shop-${shop.id}`}
          style={({ pressed }) => [styles.open, stacked ? null : styles.words, pressed && styles.pressed]}
        >
          <ShopFace name={shop.name} photo={shop.photo} size={52} />
          <View style={styles.words}>
            <Txt variant="strong">
              {shop.name}
              <Room />
            </Txt>
            {shop.line ? (
              <Txt variant="sub">
                {shop.line}
                <Room />
              </Txt>
            ) : null}
          </View>
        </Pressable>
        <Follow
          shop={shop}
          openerRef={openerRef}
          onPress={() => {
            onFollow(shop);
          }}
        />
      </View>
      {said ? (
        <View style={styles.trouble}>
          <HeartTrouble notice={said} />
        </View>
      ) : null}
    </View>
  );
}

export function ShopRows({ shops, ...rest }: ShopRowsProps) {
  const { notice } = rest;
  const left = notice?.gone && !shops.some(({ id }) => notice.of === `shop-${id}`) ? notice : null;
  const words = useRef<ComponentRef<typeof View>>(null);
  useBroughtUp(left?.turn ?? null, words);
  return (
    <>
      {left ? (
        <View ref={words} collapsable={false}>
          <HeartTrouble notice={left} />
        </View>
      ) : null}
      <View style={styles.list}>
        {shops.map((shop, index) => (
          <ShopRow key={shop.id} shop={shop} last={index === shops.length - 1} {...rest} />
        ))}
      </View>
    </>
  );
}

export type StopFollowingProps = {
  /** The shop's name; null: nothing asked. */
  name: string | null;
  onStop: () => void;
  onKeep: () => void;
};

/** « Ne plus suivre Debby Shop ? »: a press on « Suivie » never stops by itself. */
export const StopFollowing = ({ name, onStop, onKeep, openerRef }: StopFollowingProps & { openerRef: OpenerRef }) => (
  <Sheet
    open={name !== null}
    title={tb("follow.stopTitle", { name: name ?? "" })}
    onClose={onKeep}
    returnTo={openerRef}
    testID="follow-stop"
  >
    <Txt>{tb("follow.stopBody")}</Txt>
    <Button label={tb("follow.stop")} onPress={onStop} testID="follow-stop-yes" />
    <Button kind="text" label={tb("follow.keep")} onPress={onKeep} testID="follow-stop-no" />
  </Sheet>
);

const styles = StyleSheet.create({
  list: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    paddingHorizontal: 14,
  },
  rule: { borderBottomWidth: 1, borderBottomColor: hairline.row },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  // At large text the button goes under the shop's words, as wide as its own.
  stacked: { flexDirection: "column", alignItems: "flex-start", gap: 0, paddingBottom: 12 },
  open: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: touch, paddingVertical: 12 },
  words: { flex: 1 },
  follow: {
    minHeight: touch,
    minWidth: 92,
    paddingHorizontal: 14,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  edge: {
    borderWidth: 1,
    borderColor: color.forest,
    borderRadius: radius.control,
    backgroundColor: color.surface,
  },
  followed: { backgroundColor: ground.panel, borderColor: "transparent" },
  trouble: { paddingBottom: 12 },
  pressed: { opacity: 0.7 },
});
