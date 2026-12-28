// B04 · Accueil (ux §04, "Home composition"; T53), as the founder asked for it on 23 December 2026:
// each way to shop once, a section only when it has something in it, and nothing that looks
// tappable before it works (ADR-067; docs/plans/simple-home.md).
// - The B, the greeting and the zones (src/prefs/scope.ts): a signed-in profile's first name and Mes
//   zones, or a guest's zones kept on the phone. « Mes 3 zones » opens them.
// - Signed in and offline, handoff 1's F20 (B04 / Données anciennes): "Hors connexion", the time of the
//   profile's last answer in branch time (T1, T52), and "Réessayer".
// - A payment being checked, first of all (B04 / Paiement en attente, handoff 7's F01; T53): its amount, « Ne paie pas
//   une deuxième fois. » and the way to follow it (src/screens/Payments.tsx).
// - A pickup due today, ahead of discovery (B04 / Retrait du jour, handoff 3's part 1 F01; ux §05,
//   "Behavior under change"): « Ton retrait du jour » (« Tes retraits du jour » for several) and each
//   reservation's card (src/screens/MyReservations.tsx), without the badge its heading says already.
//   F01's read-time line is left out, as B22's review leaves F37's: the card's deadline names the time
//   that matters.
// - Trouve-moi ça, Home's one search (T66, FQ52): B05, or B06's kept draft (src/requests/open.ts).
//   F19's search field opened the same page, and nothing could be typed in it.
// - Le Prix du Jour (Stage 3, slice 4b; handoff 6's F01): two packs with their prices in Mes zones, and
//   « Comparer » (src/screens/HomePrices.tsx).
// - Les bons plans: the running plans the buyer takes part in, then others of their zones, two in all, and « Voir
//   tout » (Stage 6, slices 5 and 11; src/screens/MyPlans.tsx). Nothing when there's none.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { allSimulated } from "../payments/paymentWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { BrandMark } from "../ui/Wordmark.tsx";
import type { ReservationCardView } from "../requests/reservationWords.ts";
import { HomePrices, type HomePricesProps } from "./HomePrices.tsx";
import { HomePlans, type HomePlansProps } from "./MyPlans.tsx";
import { ReservationCard } from "./MyReservations.tsx";
import { PaymentCard, Simulated, type PaymentCardProps } from "./Payments.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

export type HomeProps = {
  name?: string | undefined;
  zones?: readonly string[] | undefined;
  /** « Mes 3 zones »: where the buyer changes them. */
  onZones: () => void;
  stale?: Stale | null | undefined;
  /** "Trouve-moi ça": B05, or the draft kept (B06). */
  onFind: () => void;
  /** The payment being checked. */
  payment?: PaymentCardProps | null | undefined;
  /** The buyer's pickups due today, each opening « Ma réservation ». */
  pickups?: { cards: readonly ReservationCardView[]; onOpen: (reservationId: string) => void } | null | undefined;
  plans?: HomePlansProps | null | undefined;
  prices: HomePricesProps;
};

export function Home({ name, zones, onZones, stale, onFind, payment, pickups, plans, prices }: HomeProps) {
  // « Simulation » is said once, by the first that has it: the payment, the pickups, then the plans (T44).
  const paying = payment?.card.simulated ?? false;
  const collecting = pickups?.cards.some((card) => card.simulated) ?? false;
  const simulated = allSimulated(pickups?.cards ?? []);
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
      {payment ? <PaymentCard {...payment} /> : null}
      {pickups && pickups.cards.length > 0 ? (
        <View style={styles.pickups} testID="home-pickups">
          <Txt variant="section" accessibilityRole="header">
            {pickups.cards.length === 1 ? tb("home.pickupTitle") : tb("home.pickupsTitle")}
          </Txt>
          {simulated && !paying ? <Simulated /> : null}
          {pickups.cards.map((card) => (
            <ReservationCard key={card.id} card={card} onOpen={pickups.onOpen} stateSaid simulationSaid={simulated} />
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
      {plans ? <HomePlans {...plans} simulated={plans.simulated && !paying && !collecting} /> : null}
      <HomePrices {...prices} />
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
});
