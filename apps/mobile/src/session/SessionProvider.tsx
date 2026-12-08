// The session as the screens see it: still reading, a guest, or signed in (with only the number's
// last two digits, for Moi). Signing out clears the account's tokens and any verification in
// progress (docs/TECH-DESIGN.md section 4).
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { signOut as apiSignOut } from "./api.ts";
import { clearAccount, readSession, saveSession, type StoredSession } from "./storage.ts";

export type SessionState = { status: "loading" } | { status: "guest" } | { status: "signedIn"; phoneSuffix: string };

type Value = {
  session: SessionState;
  signedIn: (session: StoredSession) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Value | null>(null);

export function SessionProvider({ children, initial }: { children: ReactNode; initial?: SessionState }) {
  const [session, setSession] = useState<SessionState>(initial ?? { status: "loading" });

  useEffect(() => {
    if (initial) return;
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

  const signedIn = useCallback(async (stored: StoredSession) => {
    await saveSession(stored);
    setSession({ status: "signedIn", phoneSuffix: stored.phone_suffix });
  }, []);

  const signOut = useCallback(async () => {
    const stored = await readSession();
    await clearAccount();
    setSession({ status: "guest" });
    if (stored) await apiSignOut(stored.access_token);
  }, []);

  const value = useMemo(() => ({ session, signedIn, signOut }), [session, signedIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Value {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession outside SessionProvider");
  return value;
}
