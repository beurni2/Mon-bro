// The app's one client and one cache. `api` sends any of the contract's requests with the stored
// session's token (src/api/session.ts); `queryClient` is the cache every screen reads through
// (src/api/cache.ts). The tokens live in secure storage beside the rest of the session
// (src/session/storage.ts): a refresh's new tokens replace the stored ones only while a session is
// still stored, so a phone signed out during a refresh stays signed out. When the server ends the
// session, the SessionProvider signs the phone out (`onSessionEnded`).
import { createQueryClient } from "./cache.ts";
import { authorized, type TokenStore } from "./session.ts";
import { installationId, readSession, saveSession } from "../session/storage.ts";

let endedHandler: (() => Promise<void>) | null = null;

/** The SessionProvider's local sign-out, run when the server says the session is over. */
export function onSessionEnded(handler: () => Promise<void>): () => void {
  endedHandler = handler;
  return () => {
    if (endedHandler === handler) endedHandler = null;
  };
}

export const appTokens: TokenStore = {
  read: async () => {
    const stored = await readSession();
    return stored ? { access_token: stored.access_token, refresh_token: stored.refresh_token } : null;
  },
  save: async (session) => {
    const stored = await readSession();
    if (!stored) return;
    await saveSession({
      ...stored,
      access_token: session.access_token,
      access_expires_at: session.access_expires_at,
      refresh_token: session.refresh_token,
      refresh_expires_at: session.refresh_expires_at,
    });
  },
  installation: installationId,
  ended: async () => {
    await endedHandler?.();
  },
};

export const api = authorized(appTokens);
export const queryClient = createQueryClient();
