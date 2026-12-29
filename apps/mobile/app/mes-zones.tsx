// Accueil's « Gounghin + 2 zones »: the zones where they're changed, over the tabs, so Back and saving come
// back to Accueil and Moi stays as it was left. A signed-in account's are in Mes préférences
// (src/prefs/MyPreferencesPage.tsx); a guest's are kept on this phone (src/prefs/GuestZonesFlow.tsx).
import { GuestZonesFlow } from "../src/prefs/GuestZonesFlow.tsx";
import { MyPreferencesPage } from "../src/prefs/MyPreferencesPage.tsx";
import { useBuyerScope } from "../src/prefs/scope.ts";
import { useSession } from "../src/session/SessionProvider.tsx";

export default function MyZones() {
  const { session } = useSession();
  const scope = useBuyerScope();
  if (session.status === "loading") return null;
  if (session.status === "signedIn") return <MyPreferencesPage tabbed={false} />;
  // The phone's choices, once read: the screen starts from them.
  if (scope.guest === undefined) return null;
  return <GuestZonesFlow guest={scope.guest} tabbed={false} />;
}
