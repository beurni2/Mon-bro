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
import { Pressable, StyleSheet, View } from "react-native";

import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import { tb } from "../copy/index.ts";
import { Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { BrandMark } from "../ui/Wordmark.tsx";
import type { PlanKind } from "./Plans.tsx";

/** Offline, with the server's time of the last answer (null if none was kept) and the way to read
 * again. */
export type Stale = { refreshedAt: string | null; onRetry: () => void };

export type HomeProps = {
  name?: string | undefined;
  zones?: readonly string[] | undefined;
  stale?: Stale | null | undefined;
  onPlans: (kind: PlanKind) => void;
};

function lastRefresh(at: string): { text: string; spoken: string } {
  const when = new Date(at);
  return {
    text: tb("home.lastRefresh", { when: formatDateTime(when, { now: when }) }),
    spoken: tb("home.lastRefresh", { when: formatFullDateTime(when) }),
  };
}

export function Home({ name, zones, stale, onPlans }: HomeProps) {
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
      {stale ? (
        <FailurePanel
          tone="wait"
          icon="offline"
          title={tb("home.offlineTitle")}
          when={stale.refreshedAt ? lastRefresh(stale.refreshedAt) : undefined}
          retry={{ label: tb("home.retry"), onPress: stale.onRetry, testID: "home-retry" }}
          testID="home-stale"
        >
          {tb("home.offlineBody")}
        </FailurePanel>
      ) : null}
      <Card tone="hero">
        <Txt variant="title" tone="cream">
          {tb("home.heroTitle")}
        </Txt>
        <Txt tone="cream">{tb("home.heroBody")}</Txt>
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
  // F19's `.spread` heading: the section's title, and "Voir tout" at the end of its line. Each gets a
  // share of the line, two to one, so neither is sized by its own words: Android cut a content-sized
  // "Voir tout" to "Voir" at 200 % (bab0c15, d97fbe4). The title keeps one line at 320 points (it
  // wrapped at three to two, b6ef157); with large text, each wraps within its share.
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { flex: 2 },
  seeAll: { flex: 1 },
  pressed: { opacity: 0.7 },
});
