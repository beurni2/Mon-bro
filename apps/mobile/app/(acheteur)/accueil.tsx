// B04 · Accueil (src/screens/Home.tsx): the buyer's first name and zones (src/prefs/scope.ts), and,
// signed in and offline, the time of the last refresh with the way to read again (F20). The zones
// open where they're changed, over the tabs (app/mes-zones.tsx). The
// buyer's pickups due today come first (B04 / Retrait du jour, src/requests/MyReservationsFlow.tsx
// `useHomePickups`); « Trouve-moi ça » opens src/requests/open.ts.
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
      onZones={() => {
        router.push("/mes-zones");
      }}
      stale={scope.offline ? { refreshedAt: scope.refreshedAt, onRetry: scope.refresh } : null}
      onFind={openFind}
      pickups={pickups}
    />
  );
}
