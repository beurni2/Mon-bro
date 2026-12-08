// The session as the screens see it: still reading, a guest, or signed in (with only the number's
// last two digits, for Moi). Signing out clears the account's tokens, any verification in progress
// and the cache, on the phone and at once (docs/TECH-DESIGN.md section 4), and ends the session on
// the server (`revoke`); if the server can't be reached, the tokens are kept in secure storage and
// the next launch tries again, until the server has ended it. Signing in empties the cache first, so
// an account never reads another's. When a refresh finds the session over (revoked, or recovered on
// another phone: T21), the phone signs out the same way, without calling the server
// (src/api/client.ts). At launch, a verification whose code has expired is deleted, whether or not
// sign-in is opened. The tokens are refreshed for use by src/api/session.ts.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { emptyCache } from "../api/cache.ts";
import { onSessionEnded, queryClient } from "../api/client.ts";
import { API_URL, revoke } from "./api.ts";
import {
  clearAccount,
  clearRevocation,
  installationId,
  readPending,
  readRevocation,
  readSession,
  saveRevocation,
  saveSession,
  type StoredSession,
} from "./storage.ts";

/** Ends a signed-out session on the server, if one is waiting; keeps it for later if not. */
export async function finishSignOut(): Promise<void> {
  const waiting = await readRevocation();
  if (!waiting) return;
  const result = await revoke(waiting, await installationId());
  if (result.done) await clearRevocation();
  else await saveRevocation(result.tokens);
}

export type SessionState = { status: "loading" } | { status: "guest" } | { status: "signedIn"; phoneSuffix: string };

type Value = {
  session: SessionState;
  signedIn: (session: Omit<StoredSession, "api">) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Value | null>(null);

export function SessionProvider({ children, initial }: { children: ReactNode; initial?: SessionState }) {
  const [session, setSession] = useState<SessionState>(initial ?? { status: "loading" });

  useEffect(() => {
    if (initial) return;
    readPending().catch(() => undefined);
    finishSignOut().catch(() => undefined);
    let live = true;
    readSession().then(
      (stored) => {
        if (live) setSession(stored ? { status: "signedIn", phoneSuffix: stored.phone_suffix } : { status: "guest" });
      },
      () => {
        if (live) setSession({ status: "guest" });
      },
    );
    return () => {
      live = false;
    };
  }, [initial]);

  useEffect(
    () =>
      onSessionEnded(async () => {
        await clearAccount().catch(() => undefined);
        await emptyCache(queryClient).catch(() => undefined);
        setSession({ status: "guest" });
      }),
    [],
  );

  const signedIn = useCallback(async (stored: Omit<StoredSession, "api">) => {
    await emptyCache(queryClient).catch(() => undefined);
    await saveSession({ ...stored, api: API_URL ?? "" });
    setSession({ status: "signedIn", phoneSuffix: stored.phone_suffix });
  }, []);

  const signOut = useCallback(async () => {
    const stored = await readSession().catch(() => null);
    if (stored) await saveRevocation(stored).catch(() => undefined);
    await clearAccount().catch(() => undefined);
    await emptyCache(queryClient).catch(() => undefined);
    setSession({ status: "guest" });
    await finishSignOut().catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ session, signedIn, signOut }), [session, signedIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Value {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession outside SessionProvider");
  return value;
}
