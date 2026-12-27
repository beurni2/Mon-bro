// Reading a Plan d'offre while it's in front, for its buyer and its shop (Stage 6; T1, T52): others pay meanwhile, so it's
// read again every half-minute, and what it becomes is said by ear, each change once.
import { useState } from "react";

import { staleOf, type Read } from "../daily/read.ts";
import { refreshedOf } from "../requests/pickupWords.ts";
import type { DayStale } from "../screens/Daily.tsx";
import { useAnnounce } from "../ui/a11y.ts";

/** Others pay meanwhile: how often what's in front is read again. */
export const FOLLOW_MS = 30_000;
/** From what age it says when it was read: two of those reads didn't come (T52). */
const AGED_MS = 2 * FOLLOW_MS;

/** A read that old isn't what the plan is now. */
export const isAged = (readAt: string, now: number) => now - Date.parse(readAt) >= AGED_MS;

/** What's shown is an older read: offline, after a failed read until one comes, or an old copy being read again. */
export function agedOf(
  query: Read<unknown>,
  readAt: string,
  now: number,
  online: boolean,
  retry: () => void,
): DayStale | null {
  const stale = staleOf(query, readAt, online, retry);
  if (stale || (query.error === null && !isAged(readAt, now))) return stale;
  return {
    reason: query.error === null ? "reading" : "failed",
    refreshedAt: refreshedOf(query.data?.at ?? readAt),
    onRetry: retry,
  };
}

/** What changes while the page is open, each change once. `key`: null while there's nothing to compare; `known`: they
 * know it already, whatever `key` was. */
export function useNews(
  key: string | null,
  text: string | undefined,
  focused: boolean,
  known?: (was: string) => boolean,
) {
  const [said, setSaid] = useState({ key, changes: 0 });
  if (key !== null && key !== said.key)
    setSaid({ key, changes: said.key === null || known?.(said.key) ? said.changes : said.changes + 1 });
  useAnnounce(said.changes === 0 ? null : String(said.changes), text, focused);
}
