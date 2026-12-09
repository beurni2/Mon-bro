// B04 · Accueil (src/screens/Home.tsx): the buyer's first name and zones (src/prefs/scope.ts), and,
// signed in and offline, the time of the last refresh with the way to read again (F20).
import { useRouter } from "expo-router";

import { useBuyerScope } from "../../src/prefs/scope.ts";
import { Home } from "../../src/screens/Home.tsx";

export default function Accueil() {
  const router = useRouter();
  const scope = useBuyerScope();
  return (
    <Home
      name={scope.name}
      zones={scope.zones}
      stale={scope.offline ? { refreshedAt: scope.refreshedAt, onRetry: scope.refresh } : null}
      onPlans={(kind) => {
        router.navigate({ pathname: "/bons-plans", params: { kind } });
      }}
    />
  );
}
