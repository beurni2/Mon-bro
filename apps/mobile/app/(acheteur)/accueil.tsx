// B04 · Accueil (src/screens/Home.tsx): the buyer's first name and zones (src/prefs/scope.ts), and,
// signed in and offline, the time of the last refresh with the way to read again (F20). Its search
// field and "Trouve-moi ça" open Trouve-moi ça (src/requests/open.ts). Slice 7b: the buyer's pickups
// due today first (B04 / Retrait du jour, src/requests/MyReservationsFlow.tsx `useHomePickups`).
import { useRouter } from "expo-router";

import { useBuyerScope } from "../../src/prefs/scope.ts";
import { useHomePickups } from "../../src/requests/MyReservationsFlow.tsx";
import { useOpenFind } from "../../src/requests/open.ts";
import { Home } from "../../src/screens/Home.tsx";

export default function Accueil() {
  const router = useRouter();
  const scope = useBuyerScope();
  const openFind = useOpenFind();
  const pickups = useHomePickups();
  return (
    <Home
      name={scope.name}
      zones={scope.zones}
      stale={scope.offline ? { refreshedAt: scope.refreshedAt, onRetry: scope.refresh } : null}
      onPlans={(kind) => {
        router.navigate({ pathname: "/bons-plans", params: { kind } });
      }}
      onFind={openFind}
      pickups={pickups}
    />
  );
}
