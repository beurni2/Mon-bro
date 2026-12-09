// A guest's zones on this phone (src/prefs/GuestZonesFlow.tsx), opened from Moi, invité. A signed-in
// account changes Mes zones in Mes préférences instead, so it goes there.
import { Redirect } from "expo-router";

import { GuestZonesFlow } from "../../../src/prefs/GuestZonesFlow.tsx";
import { useBuyerScope } from "../../../src/prefs/scope.ts";
import { useSession } from "../../../src/session/SessionProvider.tsx";

export default function GuestZonesRoute() {
  const { session } = useSession();
  const scope = useBuyerScope();
  if (session.status === "loading") return null;
  if (session.status === "signedIn") return <Redirect href="/moi/preferences" />;
  // The phone's choices, once read: the screen starts from them.
  if (scope.guest === undefined) return null;
  return <GuestZonesFlow guest={scope.guest} />;
}
