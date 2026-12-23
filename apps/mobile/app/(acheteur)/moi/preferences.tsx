// B29 · Mes préférences (src/prefs/MyPreferencesPage.tsx), for a signed-in account; a guest who
// reaches it by a link goes to Moi.
import { Redirect } from "expo-router";

import { MyPreferencesPage } from "../../../src/prefs/MyPreferencesPage.tsx";
import { useSession } from "../../../src/session/SessionProvider.tsx";

export default function MyPreferences() {
  const { session } = useSession();
  if (session.status === "loading") return null;
  if (session.status !== "signedIn") return <Redirect href="/moi" />;
  return <MyPreferencesPage />;
}
