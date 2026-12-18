// B04 · Accueil in Stage 0, from handoff 1's F19 (B04 / Peu d'offres): the B and the greeting, the three ways
// to shop, then Les Plans d'offre, Les Plans d'achat and Le Prix du Jour, each with its honest empty
// state (ux §04, "Home composition"; T53). "Voir tout" beside each kind of plan and the "Les bons
// plans" card open the Bons plans tab on that kind. The other actions F19 draws (the search field,
// "Trouve-moi ça", "Comparer", "Élargir la recherche", "Créer un Plan d'achat", "Demander le prix")
// arrive with the stages that build them; Stage 0 draws none that would lead nowhere.
//
// Stage 1: the greeting and the zones are the buyer's (src/prefs/scope.ts): a signed-in profile's
// first name and Mes zones, or a guest's zones kept on the phone. Signed in and offline, handoff 1's
// F20 (B04 / Données anciennes) heads it: "Hors connexion", the time of the profile's last answer
// in branch time (T1, T52), and "Réessayer". F20 says the offers below come from the last visit;
// Home shows no offers yet, so its line speaks of the information below.
//
// Stage 2 (part 4c, docs/plans/stage-2-app-requests.md): F19's search field ("Qu’est-ce que tu
// cherches ?") and the hero's "Trouve-moi ça" both start Trouve-moi ça (T66, FQ52): B05, or B06's
// kept draft (src/requests/open.ts). The field is a way in, not a search of its own: Home's
// search starts Trouve-moi ça only, never Le Prix du Jour or Les bons plans.
//
// Slice 7b (B04 / Retrait du jour, handoff 3's part 1 F01): a pickup due today moves ahead of
// discovery (ux §05, "Behavior under change"): « Ton retrait du jour » (« Tes retraits du jour » for
// several, built from components) and each reservation's card (src/screens/MyReservations.tsx
// `ReservationCard`), under the greeting and before the search. F01's read-time line (« Jeudi 3
// décembre · 9 h ») is left out, as B22's review leaves F37's: the card's deadline names the time
// that matters. Offline, the panel above gives the profile's last refresh, not the list's; the
// list's own refresh time shows on Mes réservations.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { BrandMark } from "../ui/Wordmark.tsx";
import type { ReservationCardView } from "../requests/reservationWords.ts";
import { ReservationCard } from "./MyReservations.tsx";
import type { PlanKind } from "./Plans.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

export type HomeProps = {
  name?: string | undefined;
  zones?: readonly string[] | undefined;
  stale?: Stale | null | undefined;
  onPlans: (kind: PlanKind) => void;
  /** The search field and "Trouve-moi ça": Trouve-moi ça (B05), or the draft kept (B06). */
  onFind?: (() => void) | undefined;
  /** Slice 7b: the buyer's pickups due today, each opening its pickup (B23, slice 8a). */
  pickups?:
    | { cards: readonly ReservationCardView[]; onOpen: (reservationId: string, pickup: boolean) => void }
    | null
    | undefined;
};

export function Home({ name, zones, stale, onPlans, onFind, pickups }: HomeProps) {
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
          <View style={styles.scope}>
            <Icon name="pin" color={color.forest} size={20} />
            <Txt variant="strong" tone="forest" style={styles.semibold}>
              {zones.length === 1 ? tb("home.zonesOne") : tb("home.zones", { count: zones.length })}
            </Txt>
          </View>
        ) : null}
      </View>
      {stale ? <StalePanel stale={stale} id="home" /> : null}
      {pickups && pickups.cards.length > 0 ? (
        <View style={styles.pickups} testID="home-pickups">
          <Txt variant="section" accessibilityRole="header">
            {pickups.cards.length === 1 ? tb("home.pickupTitle") : tb("home.pickupsTitle")}
          </Txt>
          {pickups.cards.map((card) => (
            <ReservationCard key={card.id} card={card} onOpen={pickups.onOpen} />
          ))}
        </View>
      ) : null}
      {onFind ? (
        <Pressable
          onPress={onFind}
          accessibilityRole="button"
          accessibilityLabel={tb("home.searchSpoken")}
          testID="home-search"
          style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}
        >
          <Icon name="search" color={color.ink} />
          <Txt style={styles.shrink}>{tb("home.search")}</Txt>
        </Pressable>
      ) : null}
      <Card tone="hero">
        <Txt variant="title" tone="cream">
          {tb("home.heroTitle")}
        </Txt>
        <Txt tone="cream">{tb("home.heroBody")}</Txt>
        {onFind ? (
          <View style={styles.start}>
            <Button kind="secondary" label={tb("home.find")} onPress={onFind} testID="home-find" />
          </View>
        ) : null}
      </Card>
      <Card>
        <Txt variant="strong">{tb("welcome.priceTitle")}</Txt>
        <Txt variant="sub">{tb("welcome.priceLead")}</Txt>
      </Card>
      <Pressable
        onPress={() => {
          onPlans("offers");
        }}
        accessibilityRole="link"
        testID="home-plans"
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Card>
          <Txt variant="strong">{tb("welcome.plansTitle")}</Txt>
          <Txt variant="sub">{tb("welcome.plansLead")}</Txt>
        </Card>
      </Pressable>
      <View style={styles.section}>
        <Txt variant="section" style={styles.sectionTitle}>
          {tb("home.offersTitle")}
        </Txt>
        <Link
          label={tb("home.seeAll")}
          accessibilityLabel={tb("home.offersAllLabel")}
          onPress={() => {
            onPlans("offers");
          }}
          testID="home-offers-all"
          align="end"
          style={styles.seeAll}
        />
      </View>
      <StatusCard icon="shop" title={tb("home.noOffers")}>
        <Txt>{tb("home.noOffersBody")}</Txt>
        {zones && zones.length > 0 ? <Txt variant="sub">{zones.join(" · ")}</Txt> : null}
      </StatusCard>
      <View style={styles.section}>
        <Txt variant="section" style={styles.sectionTitle}>
          {tb("home.buyingTitle")}
        </Txt>
        <Link
          label={tb("home.seeAll")}
          accessibilityLabel={tb("home.buyingAllLabel")}
          onPress={() => {
            onPlans("buying");
          }}
          testID="home-buying-all"
          align="end"
          style={styles.seeAll}
        />
      </View>
      <StatusCard icon="bag" title={tb("home.noBuying")}>
        <Txt>{tb("home.noBuyingBody")}</Txt>
      </StatusCard>
      <Txt variant="section">{tb("home.pricesTitle")}</Txt>
      <StatusCard icon="search" title={tb("home.noPrices")}>
        <Txt>{tb("home.noPricesBody")}</Txt>
      </StatusCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  spread: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  shrink: { flexShrink: 1 },
  hello: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  scope: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
  semibold: { fontFamily: "SourceSans3_600SemiBold" },
  // F19's field: SearchField's box (src/ui/TextField.tsx), which opens Trouve-moi ça when pressed.
  field: {
    minHeight: touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  fieldPressed: { borderColor: color.forest, borderWidth: 2, paddingHorizontal: 15, paddingVertical: 11 },
  start: { alignSelf: "flex-start", marginTop: 4 },
  // F19's `.spread` heading: the section's title, and "Voir tout" at the end of its line. Each gets a
  // share of the line, two to one, so neither is sized by its own words: Android cut a content-sized
  // "Voir tout" to "Voir" at 200 % (bab0c15, d97fbe4). The title keeps one line at 320 points (it
  // wrapped at three to two, b6ef157); with large text, each wraps within its share.
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { flex: 2 },
  seeAll: { flex: 1 },
  pressed: { opacity: 0.7 },
  pickups: { gap: 12 },
});
