// The session as the screens see it: still reading, a guest, or signed in (with only the number's
// last two digits, for Moi). Signing out clears the account's tokens, any verification in progress,
// Espace Pro's notes and drafts (src/pro/kept.ts, src/pro/drafts.ts), the copies the photo and
// document pickers left in the app's cache (src/pro/picked.ts; T14: also at each launch) and the
// cache, on the phone and at once (docs/TECH-DESIGN.md section 4), and ends the session on
// the server (`revoke`); if the server can't be reached, the tokens are kept in secure storage and
// asked with again (`finishSignOut`), until the server has ended it. Signing in empties the cache first, so
// an account never reads another's. When a refresh finds the session over (revoked, or recovered on
// another phone: T21), the phone signs out the same way, without calling the server
// (src/api/client.ts). Either way every open page closes with the session (src/nav/Pages.tsx), and nothing
// more is kept for it (src/session/over.ts). At launch, a verification whose code has expired is deleted,
// whether or not sign-in is opened. The tokens are refreshed for use by src/api/session.ts.
//
// `cacheTag` names whose cache the phone may restore (src/api/DataProvider.tsx): the signed-in
// session's own random tag, made at sign-in, or "guest"; null while the session is still being read.
import { randomUUID } from "expo-crypto";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { emptyCache } from "../api/cache.ts";
import { onSessionEnded, queryClient } from "../api/client.ts";
import { useInFront } from "../api/focus.ts";
import { useOnline } from "../api/online.ts";
import { closePartnerPage } from "../payments/partnerPage.ts";
import { forgetDrafts } from "../pro/drafts.ts";
import { forgetOffers } from "../pro/offerDrafts.ts";
import { forgetPlans } from "../pro/planDrafts.ts";
import { purgePicked } from "../pro/picked.ts";
import { purgeRecordings } from "../requests/recorder.ts";
import { API_URL, revoke } from "./api.ts";
import { sessionGone, sessionOver, sessionStarted } from "./over.ts";
import {
  clearAccount,
  installationId,
  readPending,
  readRevocation,
  readSession,
  saveRevocation,
  saveSession,
  settleRevocation,
  tagSession,
  type StoredSession,
} from "./storage.ts";

async function endWaiting(): Promise<void> {
  const waiting = await readRevocation();
  if (!waiting) return;
  const result = await revoke(waiting, await installationId());
  await settleRevocation(waiting, result.done ? null : result.tokens);
}

let ending: Promise<void> = Promise.resolve();

/** Ends a signed-out session on the server, if one is waiting; keeps it for later if it couldn't. One at a time: a
 * second call finds what the first has left. */
export function finishSignOut(): Promise<void> {
  ending = ending.then(endWaiting, endWaiting);
  return ending;
}

export type SessionState = { status: "loading" } | { status: "guest" } | { status: "signedIn"; phoneSuffix: string };

type Value = {
  session: SessionState;
  cacheTag: string | null;
  /** How many signed-in sessions ended since the app started: the pages close at each (src/nav/Pages.tsx). */
  ended: number;
  /** The last of them is still being cleared from the phone: the pages stay closed until it is. */
  closing: boolean;
  signedIn: (session: Omit<StoredSession, "api" | "cache_tag">) => Promise<void>;
  signOut: () => Promise<void>;
};

export const GUEST_TAG = "guest";

const Ctx = createContext<Value | null>(null);

export function SessionProvider({ children, initial }: { children: ReactNode; initial?: SessionState }) {
  const [session, setSession] = useState<SessionState>(initial ?? { status: "loading" });
  // A session given from outside (the Lab, tests) has no stored tag of its own.
  const [cacheTag, setCacheTag] = useState<string | null>(() =>
    !initial || initial.status === "loading" ? null : initial.status === "guest" ? GUEST_TAG : "given",
  );

  const [ended, setEnded] = useState(0);
  const [closing, setClosing] = useState(false);

  const start = useCallback((phoneSuffix: string, tag: string) => {
    sessionStarted(tag);
    setSession({ status: "signedIn", phoneSuffix });
    setCacheTag(tag);
  }, []);

  const toGuest = useCallback(() => {
    setSession({ status: "guest" });
    setCacheTag(GUEST_TAG);
  }, []);

  /** The session is over, before anything waits: nothing more is kept or sent for it, and its pages close at
   * once, so nothing is typed or pressed there while the phone's copy is deleted. */
  const close = useCallback(() => {
    sessionOver();
    closePartnerPage();
    forgetOffers();
    forgetPlans();
    forgetDrafts();
    setClosing(true);
    setEnded((count) => count + 1);
  }, []);
  /** Nothing of it is left on the phone: the app opens again, as a guest's. */
  const closed = useCallback(() => {
    toGuest();
    setClosing(false);
  }, [toGuest]);

  useEffect(() => {
    if (initial) return;
    purgePicked();
    purgeRecordings();
    readPending().catch(() => undefined);
    let live = true;
    tagSession(randomUUID).then(
      (stored) => {
        if (!live) return;
        if (!stored) {
          toGuest();
          return;
        }
        start(stored.phone_suffix, stored.cache_tag ?? GUEST_TAG);
      },
      () => {
        if (live) toGuest();
      },
    );
    return () => {
      live = false;
    };
  }, [initial, start, toGuest]);

  // A session signed out while the server couldn't be told is ended there as soon as it can be: at launch, once the
  // phone is online again, when the app comes back in front, and at the next sign-in, before another sign-out could
  // take its place.
  const online = useOnline();
  const inFront = useInFront();
  useEffect(() => {
    if (!initial && online && inFront) finishSignOut().catch(() => undefined);
  }, [initial, online, inFront]);

  useEffect(
    () =>
      onSessionEnded({
        close,
        clear: async () => {
          sessionGone();
          purgePicked();
          purgeRecordings();
          await emptyCache(queryClient).catch(() => undefined);
          closed();
        },
      }),
    [close, closed],
  );

  const signedIn = useCallback(
    async (stored: Omit<StoredSession, "api" | "cache_tag">) => {
      await emptyCache(queryClient).catch(() => undefined);
      const tag = randomUUID();
      await saveSession({ ...stored, api: API_URL ?? "", cache_tag: tag });
      start(stored.phone_suffix, tag);
      finishSignOut().catch(() => undefined);
    },
    [start],
  );

  const signOut = useCallback(async () => {
    close();
    const stored = await readSession().catch(() => null);
    if (stored) await saveRevocation(stored).catch(() => undefined);
    purgePicked();
    purgeRecordings();
    await clearAccount().catch(() => undefined);
    sessionGone();
    await emptyCache(queryClient).catch(() => undefined);
    closed();
    await finishSignOut().catch(() => undefined);
  }, [close, closed]);

  const value = useMemo(
    () => ({ session, cacheTag, ended, closing, signedIn, signOut }),
    [session, cacheTag, ended, closing, signedIn, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Value {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession outside SessionProvider");
  return value;
}
