// M24 · Mon audience and M25 · Mon QR code, in Espace Pro's Boutique tab (ADR-100; docs/plans/stage-6-app-mes-boutiques.md),
// from the drawing the founder approved on 31 December 2026: how many people follow the shop, how many opened its page and
// its products this month, then the two ways to make it known. Counts only: nobody who follows or visits is ever named,
// listed or described (T9). Vous (T47).
import type { ReactNode } from "react";
import { useState } from "react";
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { tp } from "../copy/index.ts";
import { countWords, type AudienceView } from "../pro/audienceWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, font, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Wordmark } from "../ui/Wordmark.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";

export type AudienceProps = {
  header: ReactNode;
  /** Null while the server doesn't count them: the ways to make the shop known alone. */
  view: AudienceView | null;
  stale?: ProStale | null | undefined;
  /** The ways to make it known, once buyers can open its page; null before that. */
  known: { code: string | null; onQr: () => void; onShare: () => void } | null;
};

/** One count over its words, read as one: « 1240 visites ce mois-ci ». */
function Count({ count, words, wide, testID }: { count: number; words: string; wide: boolean; testID: string }) {
  return (
    <View
      style={wide ? styles.wide : styles.half}
      accessible
      accessibilityLabel={`${String(count)} ${words}`}
      testID={testID}
    >
      <Card style={styles.fill}>
        <Txt variant="title" accessibilityRole="text">
          {countWords(count)}
        </Txt>
        <Txt variant="sub">
          {words}
          <Room />
        </Txt>
      </Card>
    </View>
  );
}

/** The code itself, small, before its way in; the document's pictogram while there's none. */
function SmallCode({ code }: { code: string | null }) {
  const [lost, setLost] = useState(false);
  if (code === null || lost) return <Icon name="document" color={color.forest} />;
  return (
    <Image
      source={{ uri: code }}
      style={styles.small}
      onError={() => {
        setLost(true);
      }}
    />
  );
}

/** How many follow the shop, then this month's visits and products looked at. */
function Counts({ view }: { view: AudienceView }) {
  const stacked = useStacked();
  return (
    <>
      {view.followers === 0 ? (
        <Card testID="audience-followers">
          <Txt variant="strong">{tp("audience.nobody")}</Txt>
        </Card>
      ) : (
        <View
          accessible
          accessibilityLabel={[
            `${String(view.followers)} ${view.followersWords}`,
            ...(view.newFollowers > 0 ? [tp("audience.newSpoken", { count: view.newFollowers })] : []),
          ].join(", ")}
          testID="audience-followers"
        >
          <Card>
            <Txt variant="amount" accessibilityRole="text">
              {countWords(view.followers)}
            </Txt>
            <Txt>
              {view.followersWords}
              <Room />
            </Txt>
            {view.newFollowers > 0 ? (
              <Txt variant="sub" tone="forest" style={styles.strong}>
                {tp("audience.new", { count: countWords(view.newFollowers) })}
              </Txt>
            ) : null}
          </Card>
        </View>
      )}
      <View style={stacked ? styles.stack : styles.pair}>
        <Count count={view.visits} words={view.visitsWords} wide={stacked} testID="audience-visits" />
        <Count count={view.products} words={view.productsWords} wide={stacked} testID="audience-products" />
      </View>
    </>
  );
}

/** M24 · Mon audience. */
export function Audience({ header, view, stale, known }: AudienceProps) {
  return (
    <Screen testID="audience" tabbed header={header}>
      {stale ? <ProStalePanel stale={stale} id="audience" /> : null}
      <Txt variant="title">{tp("audience.title")}</Txt>
      {view ? <Counts view={view} /> : null}
      {known ? (
        <>
          <Txt variant="section">{tp("audience.known")}</Txt>
          <Pressable
            onPress={known.onQr}
            accessibilityRole="button"
            accessibilityLabel={`${tp("audience.qr")}. ${tp("audience.qrLine")}`}
            style={({ pressed }) => [styles.way, pressed && styles.pressed]}
            testID="audience-qr"
          >
            <SmallCode code={known.code} />
            <View style={styles.words}>
              <Txt variant="strong" accessibilityRole="text">
                {tp("audience.qr")}
              </Txt>
              <Txt variant="sub">
                {tp("audience.qrLine")}
                <Room />
              </Txt>
            </View>
            <Icon name="forward" color={color.forest} />
          </Pressable>
          <Button label={tp("audience.share")} icon="share" onPress={known.onShare} testID="audience-share" />
        </>
      ) : (
        <StatusCard icon="info" title={tp("storefront.unpublished.title")} testID="audience-unpublished">
          <Txt>{tp("storefront.unpublished.line")}</Txt>
        </StatusCard>
      )}
    </Screen>
  );
}

export type QrProps = {
  header: ReactNode;
  stale?: ProStale | null | undefined;
  shop: string;
  zone: string;
  /** The picture the public site draws of the page's own address, and nothing else. */
  code: string;
  onPrint: () => void;
  onShare: () => void;
  /** The Lab's state of a picture that didn't come. */
  lost?: boolean | undefined;
};

/** M25 · Mon QR code. */
export function QrCode({ header, stale, shop, zone, code, onPrint, onShare, lost: startsLost = false }: QrProps) {
  const { width } = useWindowDimensions();
  const [lost, setLost] = useState(startsLost);
  const [turn, setTurn] = useState(0);
  /** As large as the card lets it be, up to what a phone reads at arm's length. */
  const side = Math.min(width - 2 * 16 - 2 * 24, 264);
  return (
    <Screen testID="qr" tabbed header={header}>
      {stale ? <ProStalePanel stale={stale} id="qr" /> : null}
      <Txt variant="title">{tp("audience.qr")}</Txt>
      <Txt>
        {tp("audience.qrText")}
        <Room />
      </Txt>
      <View style={styles.poster}>
        <Wordmark width={104} />
        {lost ? (
          // As wide as the card: in a centred box, a panel only as wide as its words cuts them.
          <View style={styles.wide}>
            <FailurePanel
              look="notice"
              tone="stopped"
              icon="warning"
              title={tp("audience.qrFailed")}
              retry={{
                label: tp("stopped.retry"),
                onPress: () => {
                  setLost(false);
                  setTurn(turn + 1);
                },
                testID: "qr-retry",
              }}
              testID="qr-failed"
            />
          </View>
        ) : (
          <Image
            key={turn}
            source={{ uri: code }}
            style={{ width: side, height: side }}
            accessible
            accessibilityRole="image"
            accessibilityLabel={tp("audience.qrOf", { name: shop })}
            onError={() => {
              setLost(true);
            }}
            testID="qr-code"
          />
        )}
        <Txt variant="strong" style={styles.centred} testID="qr-shop">
          {tp("audience.qrShop", { name: shop, zone })}
        </Txt>
      </View>
      <Button label={tp("audience.print")} icon="document" onPress={onPrint} testID="qr-print" />
      <Button kind="secondary" label={tp("audience.share")} icon="share" onPress={onShare} testID="qr-share" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: 12 },
  stack: { gap: 12 },
  half: { flex: 1 },
  wide: { alignSelf: "stretch" },
  fill: { flexGrow: 1 },
  strong: { fontFamily: font.semibold },
  small: { width: 44, height: 44 },
  words: { flex: 1 },
  centred: { textAlign: "center" },
  pressed: { opacity: 0.7 },
  way: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
  poster: {
    alignItems: "center",
    gap: 16,
    padding: 24,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
});
