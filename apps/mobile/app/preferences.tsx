// B03 · Préférences (src/prefs/PreferencesFlow.tsx): open only to a signed-in account. It opens over
// the tabs when the profile is incomplete, after a first sign-in among others (src/prefs/gate.tsx),
// and takes the guest's choices from the phone as it opens, so they're offered once
// (src/prefs/guest.ts). Leaving, on step 1, from the inactive city or at the end, goes back to the
// tabs it opened over: the destination sign-in landed on (T19). Opened by a link with nothing under
// it, it goes to its `next` instead. iOS's swipe is off: the steps are this screen's, and its
// chevron goes back one step, as Android's Back does.
import { useQuery } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../src/api/ApiContext.tsx";
import { keys } from "../src/api/keys.ts";
import { meQuery } from "../src/api/profile.ts";
import { FailureError } from "../src/api/query.ts";
import { destinationOf } from "../src/nav/destination.ts";
import { useMarkOffered } from "../src/prefs/gate.tsx";
import { takeGuestChoices, type GuestChoices } from "../src/prefs/guest.ts";
import { PreferencesFlow } from "../src/prefs/PreferencesFlow.tsx";
import { NameStep } from "../src/screens/Preferences.tsx";
import { useSession } from "../src/session/SessionProvider.tsx";

const noop = () => undefined;

export default function Preferences() {
  const { session } = useSession();
  const router = useRouter();
  const send = useApi();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const destination = destinationOf(next);
  const signedIn = session.status === "signedIn";
  useMarkOffered();
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: signedIn });

  const taken = useRef<Promise<GuestChoices | null> | null>(null);
  const [guest, setGuest] = useState<GuestChoices | null | undefined>(undefined);
  useEffect(() => {
    if (!signedIn) return;
    taken.current ??= takeGuestChoices().catch(() => null);
    let live = true;
    void taken.current.then((choices) => {
      if (live) setGuest(choices);
    });
    return () => {
      live = false;
    };
  }, [signedIn]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace(destination);
  };

  if (session.status === "loading") return null;
  if (!signedIn) return <Redirect href="/" />;
  const options = <Stack.Screen options={{ gestureEnabled: false }} />;
  const profile = me.data?.data;
  if (profile && guest !== undefined)
    return (
      <>
        {options}
        <PreferencesFlow me={profile} guest={guest} onLeave={leave} />
      </>
    );
  // Until the profile is read, step 1's frame with its way out and "Continuer" held; if it can't be
  // read (or the phone is offline with no copy of it), the same with the panel and the way to try again.
  const paused = me.fetchStatus === "paused";
  const offline = me.error ? me.error instanceof FailureError && me.error.failure.kind === "offline" : paused;
  return (
    <>
      {options}
      <NameStep
        onBack={leave}
        stopped={
          me.error || paused ? { kind: offline ? "offline" : "unavailable", retry: () => void me.refetch() } : null
        }
        name=""
        onName={noop}
        cities={null}
        city={null}
        citiesOpen={false}
        onCities={noop}
        onCity={noop}
        busy={false}
        waiting
        onContinue={noop}
      />
    </>
  );
}
