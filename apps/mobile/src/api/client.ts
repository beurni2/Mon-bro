// The app's one client and one cache. `api` sends any of the contract's requests with the stored
// session's token (src/api/session.ts); `queryClient` is the cache every screen reads through
// (src/api/cache.ts). Screens take both through their providers (`useApi`, `useQueryClient`), so
// the Lab can put its own in their place. The tokens live in secure storage beside the rest of the
// session (src/session/storage.ts), each read with the session's generation: a refresh's new tokens
// replace the stored ones only in the session they renew, so a phone signed out during a refresh
// stays signed out and another account's session is never written over. When the server ends the
// session, it's cleared if it's still the one stored, and the SessionProvider then signs the phone
// out (`onSessionEnded`). What a session asked for is answered to that session alone (`api`).
import { createQueryClient } from "./cache.ts";
import { authorized, type Send, type TokenStore } from "./session.ts";
import { inSession } from "../session/over.ts";
import { endSession, installationId, readHeld, renewSession } from "../session/storage.ts";

let endedHandler: (() => Promise<void>) | null = null;

/** The SessionProvider's local sign-out, run once the server's end of the session is cleared from
 * the phone. */
export function onSessionEnded(handler: () => Promise<void>): () => void {
  endedHandler = handler;
  return () => {
    if (endedHandler === handler) endedHandler = null;
  };
}

export const appTokens: TokenStore = {
  read: async () => {
    const held = await readHeld();
    if (!held) return null;
    const { access_token, refresh_token } = held.session;
    return { tokens: { access_token, refresh_token }, generation: held.generation };
  },
  save: (held, session) =>
    renewSession(held.generation, held.tokens.refresh_token, {
      access_token: session.access_token,
      access_expires_at: session.access_expires_at,
      refresh_token: session.refresh_token,
      refresh_expires_at: session.refresh_expires_at,
    }),
  installation: installationId,
  ended: async (held) => {
    if (await endSession(held.generation, held.tokens.refresh_token)) await endedHandler?.();
  },
};

const bound = authorized(appTokens);

/** Sends a request, and gives its answer to the page that asked only while its session lasts: once it's over,
 * its pages are closed, and an answer, or none, that comes later would open a page or keep the words of the
 * person who left for the phone's next one (T13). Nothing waits on it any more, so it's never given. */
export const api: Send = async (request) => {
  const still = inSession();
  const answer = await bound(request);
  return still() ? answer : new Promise<never>(() => undefined);
};
export const queryClient = createQueryClient();
