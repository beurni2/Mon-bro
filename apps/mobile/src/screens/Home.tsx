// B04 · Accueil (ux §04, "Home composition"; T53), as the founder's mockup of 29 December 2026 draws it (ADR-086;
// docs/plans/stage-6-app-redesign.md) and simple as they asked on 23 December: each way to shop once, a section only
// when it has something in it, and nothing that looks tappable before it works (ADR-067; docs/plans/simple-home.md).
// - The wordmark and the zones (src/prefs/scope.ts), then the greeting: a signed-in profile's first name and Mes zones,
//   or a guest's zones kept on the phone. « Gounghin + 2 zones » opens them.
// - Signed in and offline, handoff 1's F20 (B04 / Données anciennes): "Hors connexion", the time of the
//   profile's last answer in branch time (T1, T52), and "Réessayer".
// - A payment being checked, first of all (B04 / Paiement en attente, handoff 7's F01; T53): its amount, « Ne paie pas
//   une deuxième fois. » and the way to follow it (src/screens/Payments.tsx).
// - A pickup due today, ahead of discovery (B04 / Retrait du jour, handoff 3's part 1 F01; ux §05,
//   "Behavior under change"): « Ton retrait du jour » (« Tes retraits du jour » for several) and each
//   reservation's card (src/screens/MyReservations.tsx), without the badge its heading says already.
//   F01's read-time line is left out, as B22's review leaves F37's: the card's deadline names the time
//   that matters.
// - « Qu'est-ce que tu cherches ? », Home's one search (T66, FQ52), starts Trouve-moi ça: B05, whose field is ready to
//   type in, or B06's kept draft (src/requests/open.ts).
// - Le Prix du Jour (Stage 3, slice 4b; handoff 6's F01): three packs with their prices in Mes zones, and
//   « Comparer » (src/screens/HomePrices.tsx).
// - Les bons plans: the running plans the buyer takes part in, then others of their zones, two in all, and « Voir
//   tout » (Stage 6, slices 5 and 11; src/screens/MyPlans.tsx). Nothing when there's none.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { allSimulated } from "../payments/paymentWords.ts";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, font, hairline, radius, touch } from "../ui/theme.ts";
import { HANG, Room, Txt } from "../ui/Txt.tsx";
import { Wordmark } from "../ui/Wordmark.tsx";
import { zonesText } from "../daily/dayWords.ts";
import type { ReservationCardView } from "../requests/reservationWords.ts";
import { HomePrices, type HomePricesProps } from "./HomePrices.tsx";
import { HomePlans, type HomePlansProps } from "./MyPlans.tsx";
import { ReservationCard } from "./MyReservations.tsx";
import { PaymentCard, Simulated, type PaymentCardProps } from "./Payments.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

export type HomeProps = {
  name?: string | undefined;
  zones?: readonly string[] | undefined;
  /** « Gounghin + 2 zones »: where the buyer changes them. */
  onZones: () => void;
  stale?: Stale | null | undefined;
  /** « Qu'est-ce que tu cherches ? », Trouve-moi ça: B05, or the draft kept (B06). */
  onFind: () => void;
  /** The payment being checked. */
  payment?: PaymentCardProps | null | undefined;
  /** The buyer's pickups due today, each opening « Ma réservation ». */
  pickups?: { cards: readonly ReservationCardView[]; onOpen: (reservationId: string) => void } | null | undefined;
  plans?: HomePlansProps | null | undefined;
  prices: HomePricesProps;
};

/** « Gounghin », « Gounghin + 1 zone », « Gounghin + 2 zones »: the first by its name, the others by their number. */
const scopeWords = (zones: readonly string[]) => {
  const zone = zones[0] ?? "";
  if (zones.length < 2) return zone;
  return zones.length === 2 ? tb("home.zonesTwo", { zone }) : tb("home.zones", { zone, count: zones.length - 1 });
};

export function Home({ name, zones, onZones, stale, onFind, payment, pickups, plans, prices }: HomeProps) {
  // « Simulation » is said once, by the first that has it: the payment, the pickups, then the plans (T44).
  const paying = payment?.card.simulated ?? false;
  const collecting = pickups?.cards.some((card) => card.simulated) ?? false;
  const simulated = allSimulated(pickups?.cards ?? []);
  return (
    <Screen testID="home" tabbed>
      <View style={styles.spread}>
        <Wordmark width={WORDMARK} />
        {zones && zones.length > 0 ? (
          <Pressable
            onPress={onZones}
            accessibilityRole="link"
            accessibilityLabel={tb("home.zonesSpoken", { zones: zonesText(zones) })}
            testID="home-zones"
            style={({ pressed }) => [styles.scope, pressed && styles.pressed]}
          >
            <Icon name="pin" color={color.forest} size={20} />
            <Txt style={styles.scopeWords}>
              {scopeWords(zones)}
              <Room />
              {HANG}
            </Txt>
            <View style={styles.down}>
              <Icon name="forward" color={color.forest} size={16} />
            </View>
          </Pressable>
        ) : null}
      </View>
      <Txt variant="title" accessibilityRole="header">
        {name ? tb("home.greeting", { name }) : tb("home.greetingGuest")}
        <Room />
      </Txt>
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
      <Pressable
        onPress={onFind}
        accessibilityRole="button"
        accessibilityLabel={tb("home.findSpoken")}
        testID="home-find"
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}
      >
        <Icon name="search" color={color.ink} />
        <Txt style={styles.searchWords}>{tb("home.find")}</Txt>
      </Pressable>
      {plans ? <HomePlans {...plans} simulated={plans.simulated && !paying && !collecting} /> : null}
      <HomePrices {...prices} />
    </Screen>
  );
}

/** The brand's wordmark at the top: 96 points at least (brand p2). */
const WORDMARK = 104;

const styles = StyleSheet.create({
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  scope: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: touch,
    maxWidth: "100%",
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: 999,
    backgroundColor: color.surface,
  },
  scopeWords: { fontFamily: font.semibold, flexShrink: 1 },
  down: { transform: [{ rotate: "90deg" }] },
  // A field to look at, a button to press: the words are typed on the page it opens.
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
  },
  searchWords: { flex: 1, color: color.secondary },
  pressed: { opacity: 0.7 },
  pickups: { gap: 12 },
});
