// B29 · Mes préférences (src/prefs/MyPreferencesFlow.tsx), for a signed-in account; a guest who
// reaches it by a link goes to Moi. Until the profile is read, F16's frame says it's loading, or,
// if it can't be read (or the phone is offline with no copy of it), shows the panel and the way to
// try again.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";

import { useApi } from "../../../src/api/ApiContext.tsx";
import { keys } from "../../../src/api/keys.ts";
import { meQuery } from "../../../src/api/profile.ts";
import { MyPreferencesFlow } from "../../../src/prefs/MyPreferencesFlow.tsx";
import { failureOf, stoppedKind } from "../../../src/prefs/save.ts";
import { refreshMe } from "../../../src/prefs/scope.ts";
import { Overview } from "../../../src/screens/MyPreferences.tsx";
import { useSession } from "../../../src/session/SessionProvider.tsx";

const noop = () => undefined;

export default function MyPreferences() {
  const { session } = useSession();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const signedIn = session.status === "signedIn";
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: signedIn });
  if (session.status === "loading") return null;
  if (!signedIn) return <Redirect href="/moi" />;
  const profile = me.data?.data;
  if (profile) return <MyPreferencesFlow me={profile} phoneSuffix={session.phoneSuffix} />;
  return (
    <Overview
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
