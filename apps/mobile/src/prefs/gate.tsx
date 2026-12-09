// When B03 shows (docs/plans/stage-1-app-preferences.md): `GET /v1/me`'s `profile_complete`
// decides. The buyer's tabs and Espace Pro's open it over themselves, once the profile answers
// incomplete and they're the screen in front: after a first sign-in, which lands at the
// destination (T19) with the profile already read, so B03 opens over it at once; at a launch after
// B03 was left halfway; after Studio closed the last of the buyer's zones (the contract's
// `archived_zones`). Only the screen in front acts, so tabs left under sign-in wait for it to
// finish. Once per session and launch: a buyer who leaves B03 isn't sent back at once; the next
// launch offers it again. B03 opened by a link marks itself offered too.
//
// A complete profile deletes a guest's choices left on the phone: the account's own zones win, and
// choices left by a sign-in whose profile read failed are never offered to the next account.
import { useQuery } from "@tanstack/react-query";
import { useIsFocused, usePathname, useRouter } from "expo-router";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { meQuery } from "../api/profile.ts";
import { destinationOf } from "../nav/destination.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { clearGuestChoices } from "./guest.ts";

/** The session (its cache tag) B03 was last offered to, since the app started. */
type Offered = { was: (tag: string) => boolean; mark: (tag: string) => void };

const OfferedCtx = createContext<Offered | null>(null);

export function PreferencesGateProvider({ children }: { children: ReactNode }) {
  const lastRef = useRef<string | null>(null);
  const offered = useMemo<Offered>(
    () => ({
      was: (tag) => lastRef.current === tag,
      mark: (tag) => {
        lastRef.current = tag;
      },
    }),
    [],
  );
  return <OfferedCtx.Provider value={offered}>{children}</OfferedCtx.Provider>;
}

function useOffered(): Offered {
  const offered = useContext(OfferedCtx);
  if (!offered) throw new Error("the preferences gate outside its provider");
  return offered;
}

/** B03 marks itself offered for this session as it opens. */
export function useMarkOffered(): void {
  const offered = useOffered();
  const { cacheTag } = useSession();
  useEffect(() => {
    if (cacheTag !== null) offered.mark(cacheTag);
  }, [offered, cacheTag]);
}

/** A set of tabs: B03 over them, once, when the profile answers incomplete and they're in front. */
export function usePreferencesGate(): void {
  const offered = useOffered();
  const { session, cacheTag } = useSession();
  const send = useApi();
  const router = useRouter();
  const focused = useIsFocused();
  const here = destinationOf(usePathname());
  const signedIn = session.status === "signedIn";
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: signedIn });
  const incomplete = signedIn && me.data?.data.profile_complete === false;
  const complete = signedIn && me.data?.data.profile_complete === true;
  useEffect(() => {
    if (complete) void clearGuestChoices();
  }, [complete]);
  useEffect(() => {
    if (!incomplete || !focused || cacheTag === null || offered.was(cacheTag)) return;
    offered.mark(cacheTag);
    router.push({ pathname: "/preferences", params: { next: here } });
  }, [incomplete, focused, cacheTag, offered, router, here]);
}
