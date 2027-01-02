// B04 · Accueil (src/screens/Home.tsx): the buyer's first name and zones (src/prefs/scope.ts), and,
// signed in and offline, the time of the last refresh with the way to read again (F20). The zones
// open where they're changed, over the tabs (app/mes-zones.tsx). A payment being checked comes first (B04 / Paiement
// en attente, src/payments/PaymentsFlow.tsx `useHomePayment`), then the buyer's pickups due today (B04 / Retrait du
// jour, src/requests/MyReservationsFlow.tsx `useHomePickups`); its search opens src/requests/open.ts; the running
// plans they take part in, then others of their zones, are src/plans/PlansFlow.tsx's `useHomePlans`, and a shop's answer to
// their Plan d'achat src/plans/BuyingFlow.tsx's `useHomeAnswer`; Le Prix du Jour's three packs come from
// src/daily/useHomePrices.ts; the shops they follow, or the way to « Les boutiques », from src/shops/MyShopsFlow.tsx.
import { useRouter } from "expo-router";

import { useHomePrices } from "../../src/daily/useHomePrices.ts";
import { useHomePayment } from "../../src/payments/PaymentsFlow.tsx";
import { useHomeAnswer } from "../../src/plans/BuyingFlow.tsx";
import { useHomePlans } from "../../src/plans/PlansFlow.tsx";
import { useBuyerScope } from "../../src/prefs/scope.ts";
import { useHomePickups } from "../../src/requests/MyReservationsFlow.tsx";
import { useOpenFind } from "../../src/requests/open.ts";
import { Home } from "../../src/screens/Home.tsx";
import { useHomeShops } from "../../src/shops/MyShopsFlow.tsx";

export default function Accueil() {
  const router = useRouter();
  const scope = useBuyerScope();
  const openFind = useOpenFind();
  const payment = useHomePayment();
  const pickups = useHomePickups();
  const answer = useHomeAnswer();
  const plans = useHomePlans();
  const prices = useHomePrices();
  const shops = useHomeShops();
  return (
    <Home
      name={scope.name}
      zones={scope.zones}
      onZones={() => {
        router.push("/mes-zones");
      }}
      stale={
        scope.offline
          ? {
              refreshedAt: scope.refreshedAt,
              onRetry: () => {
                scope.refresh();
                prices.onRetry();
              },
            }
          : null
      }
      onFind={openFind}
      payment={payment}
      pickups={pickups}
      answer={answer}
      plans={plans}
      shops={shops}
      prices={scope.offline ? { ...prices, onRetry: null } : prices}
    />
  );
}
