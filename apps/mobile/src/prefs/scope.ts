// The buyer's name and zones, as Accueil, Recherches, Bons plans and Moi show them (spec §2: Mes
// zones are the default for browsing; guests browse with temporary zones). Signed in: the profile
// (`GET /v1/me`, cached and kept on the phone), with the server's time of its last answer, which an
// offline Accueil shows as its last refresh (T1, T52). A guest: the choices kept on this phone
// (src/prefs/guest.ts), read through the query `["guest"]` so a screen that saves them can tell the
// others at once (`keepGuest`); the network isn't asked.
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { meQuery } from "../api/profile.ts";
import type { MeBody } from "../api/shapes.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { readGuestChoices, saveGuestChoices, type GuestChoices } from "./guest.ts";
import { failureOf } from "./save.ts";

export type Scope = {
  signedIn: boolean;
  /** The first name, once given (B03). */
  name?: string | undefined;
  city?: string | undefined;
  /** The zones' names; none chosen, or not read yet, none. */
  zones: readonly string[];
  /** The profile as read, signed in; undefined until its first answer. */
  me?: MeBody | undefined;
  /** A guest's choices on the phone; null for none. */
  guest?: GuestChoices | null | undefined;
  /** Signed in and offline, or the profile's last read failed offline (B04 / Données anciennes). */
  offline: boolean;
  /** The server's time of the profile's last answer (T1). */
  refreshedAt: string | null;
  /** Reads the profile again (Accueil's "Réessayer"). */
  refresh: () => void;
};

export const guestQuery = () => readGuestChoices();

/** Keeps a guest's choices on the phone and in the cache, so every screen shows them at once. */
export async function keepGuest(client: QueryClient, choices: GuestChoices): Promise<void> {
  await saveGuestChoices(choices);
  client.setQueryData(keys.guest(), choices);
}

export function useBuyerScope(): Scope {
  const { session } = useSession();
  const send = useApi();
  const online = useOnline();
  const signedIn = session.status === "signedIn";
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: signedIn });
  const guest = useQuery({ queryKey: keys.guest(), queryFn: guestQuery, enabled: session.status === "guest" });
  if (signedIn) {
    const profile = me.data?.data;
    return {
      signedIn,
      name: profile?.display_name,
      city: profile?.locality?.name,
      zones: profile?.zones.map((zone) => zone.name) ?? [],
      me: profile,
      offline: !online || (me.error !== null && failureOf(me.error).kind === "offline"),
      refreshedAt: me.data?.at ?? null,
      refresh: () => void me.refetch(),
    };
  }
  const choices = guest.data ?? null;
  return {
    signedIn,
    city: choices?.locality.name,
    zones: choices?.zones.map((zone) => zone.name) ?? [],
    guest: guest.isPending ? undefined : choices,
    offline: false,
    refreshedAt: null,
    refresh: () => undefined,
  };
}
