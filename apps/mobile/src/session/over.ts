// The signed-in session this phone is in, by its cache tag (src/session/SessionProvider.tsx), and those that
// ended since the app started. Once a session is over its pages are closed (src/nav/Pages.tsx) and nothing more
// is kept for it (T13, T14): not a draft, as a page closes with words typed (src/requests/draft.ts,
// src/pro/proposalDrafts.ts), not an answer that comes too late (src/api/client.ts), and not a photo or a
// document picked meanwhile (src/pro/picked.ts).
let live: string | null = null;
const over = new Set<string>();

export const isOver = (tag: string): boolean => over.has(tag);

/** Called before something that takes its time; what it returns says whether the session it began in still
 * lasts. A guest has none to end. */
export function inSession(): () => boolean {
  const tag = live;
  return () => tag === null || !over.has(tag);
}

export function sessionStarted(tag: string): void {
  live = tag;
  over.delete(tag);
}

/** The session is over, before anything waits: signing out, or ended by the server. */
export function sessionOver(): void {
  if (live !== null) over.add(live);
}

/** Its tokens are gone from the phone: what begins from here on is a guest's. */
export function sessionGone(): void {
  live = null;
}
