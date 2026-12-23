// B04 · Accueil (ux §04, "Home composition"; T53), as the founder asked for it on 23 December 2026:
// each way to shop once, a section only when it has something in it, and nothing that looks
// tappable before it works (ADR-067; docs/plans/simple-home.md).
// - The B, the greeting and the zones (src/prefs/scope.ts): a signed-in profile's first name and Mes
//   zones, or a guest's zones kept on the phone. « Mes 3 zones » opens them.
// - Signed in and offline, handoff 1's F20 (B04 / Données anciennes): "Hors connexion", the time of the
//   profile's last answer in branch time (T1, T52), and "Réessayer".
// - A pickup due today, ahead of discovery (B04 / Retrait du jour, handoff 3's part 1 F01; ux §05,
//   "Behavior under change"): « Ton retrait du jour » (« Tes retraits du jour » for several) and each
//   reservation's card (src/screens/MyReservations.tsx), without the badge its heading says already.
//   F01's read-time line is left out, as B22's review leaves F37's: the card's deadline names the time
//   that matters.
// - Trouve-moi ça, Home's one search (T66, FQ52): B05, or B06's kept draft (src/requests/open.ts).
//   F19's search field opened the same page, and nothing could be typed in it.
// - Le Prix du Jour and Les bons plans, until they're built (Stage 3, then 6 and 7), are words alone
//   under « Bientôt »: nothing there answers a touch, since it would open an empty page. Each becomes
//   a card with its stage; Les Plans d'offre, Les Plans d'achat and Le Prix du Jour then come back
//   under the three ways, in that order (T53), with what they'll show.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { BrandMark } from "../ui/Wordmark.tsx";
import type { ReservationCardView } from "../requests/reservationWords.ts";
import { ReservationCard } from "./MyReservations.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

export type HomeProps = {
  name?: string | undefined;
  zones?: readonly string[] | undefined;
  /** « Mes 3 zones »: where the buyer changes them. */
  onZones: () => void;
  stale?: Stale | null | undefined;
  /** "Trouve-moi ça": B05, or the draft kept (B06). */
  onFind: () => void;
  /** The buyer's pickups due today, each opening « Ma réservation ». */
  pickups?: { cards: readonly ReservationCardView[]; onOpen: (reservationId: string) => void } | null | undefined;
};

export function Home({ name, zones, onZones, stale, onFind, pickups }: HomeProps) {
  return (
    <Screen testID="home" tabbed>
      <View style={styles.spread}>
        <View style={styles.hello}>
          <BrandMark />
          <Txt variant="section" style={styles.shrink}>
            {name ? tb("home.greeting", { name }) : tb("home.greetingGuest")}
          </Txt>
        </View>
        {zones && zones.length > 0 ? (
          <Pressable
            onPress={onZones}
            accessibilityRole="link"
            testID="home-zones"
            style={({ pressed }) => [styles.scope, pressed && styles.pressed]}
          >
            <Icon name="pin" color={color.forest} size={20} />
            <Txt variant="strong" tone="forest" style={styles.semibold}>
              {zones.length === 1 ? tb("home.zonesOne") : tb("home.zones", { count: zones.length })}
            </Txt>
          </Pressable>
        ) : null}
      </View>
      {stale ? <StalePanel stale={stale} id="home" body={tb("pickup.offlineBody")} /> : null}
      {pickups && pickups.cards.length > 0 ? (
        <View style={styles.pickups} testID="home-pickups">
          <Txt variant="section" accessibilityRole="header">
            {pickups.cards.length === 1 ? tb("home.pickupTitle") : tb("home.pickupsTitle")}
          </Txt>
          {pickups.cards.map((card) => (
            <ReservationCard key={card.id} card={card} onOpen={pickups.onOpen} stateSaid />
          ))}
        </View>
      ) : null}
      <Card tone="hero">
        <Txt variant="title" tone="cream">
          {tb("home.heroTitle")}
        </Txt>
        <Txt tone="cream">{tb("home.heroBody")}</Txt>
        <View style={styles.start}>
          <Button kind="secondary" label={tb("home.find")} onPress={onFind} testID="home-find" />
        </View>
      </Card>
      <View style={styles.soon} testID="home-soon">
        <Txt variant="section" accessibilityRole="header">
          {tb("home.soon")}
        </Txt>
        {(["price", "plans"] as const).map((way) => (
          <View key={way} style={styles.way} accessible testID={`home-soon-${way}`}>
            <Txt variant="strong">{tb(`welcome.${way}Title`)}</Txt>
            <Txt variant="sub">{tb(`welcome.${way}Lead`)}</Txt>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  shrink: { flexShrink: 1 },
  hello: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  scope: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
  semibold: { fontFamily: "SourceSans3_600SemiBold" },
  start: { alignSelf: "flex-start", marginTop: 4 },
  pressed: { opacity: 0.7 },
  pickups: { gap: 12 },
  // Not cards: nothing here answers a touch yet. The words stand where a card's would.
  soon: { gap: 12, paddingHorizontal: 16 },
  way: { gap: 2 },
});
