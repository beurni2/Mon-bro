// Mes préférences as a page (B29; src/prefs/MyPreferencesFlow.tsx), in Moi and, from Accueil's « Mes 3
// zones », over the tabs. Until the profile is read, F16's frame says it's loading, or, if it can't be
// read (or the phone is offline with no copy of it), shows the panel and the way to try again.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { meQuery } from "../api/profile.ts";
import { Overview } from "../screens/MyPreferences.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { MyPreferencesFlow } from "./MyPreferencesFlow.tsx";
import { failureOf, stoppedKind } from "./save.ts";
import { refreshMe } from "./scope.ts";

const noop = () => undefined;

/** Mes préférences for a signed-in account. `tabbed`: under the tabs, as in Moi, or over them. */
export function MyPreferencesPage({ tabbed = true }: { tabbed?: boolean }) {
  const { session } = useSession();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: session.status === "signedIn" });
  if (session.status !== "signedIn") return null;
  const profile = me.data?.data;
  if (profile) return <MyPreferencesFlow me={profile} phoneSuffix={session.phoneSuffix} tabbed={tabbed} />;
  return (
    <Overview
      tabbed={tabbed}
      onBack={() => {
        router.back();
      }}
      stopped={
        me.error || me.fetchStatus === "paused"
          ? {
              kind: me.error ? stoppedKind(failureOf(me.error)) : "offline",
              retry: () => void refreshMe(client, send),
              nothingKept: true,
            }
          : null
      }
      name=""
      phoneSuffix={session.phoneSuffix}
      nameField={null}
      onEditName={noop}
      city=""
      zones={[]}
      pending={false}
      archived={null}
      editor={null}
      onEditZones={noop}
      saved={false}
      loading
      busy={false}
      onSave={noop}
    />
  );
}
