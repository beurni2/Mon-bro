import { dehydrate } from "@tanstack/react-query";

import { asAnswered, busterFor, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";

// React Query's own clock readings, in milliseconds since 1970. They are left out of the text a
// leak check reads, because a time can hold a budget's digits by chance: at 20:19:10 UTC on
// 13 December 2026 a query fetched at 1797193150000 held "150000" (`ci` run 49156563882, attempt 2).
// They carry nothing but the time React Query read, so no data of the app is left out.
const CLOCK_READINGS = new Set(["dataUpdatedAt", "errorUpdatedAt", "dehydratedAt", "timestamp"]);

/** What the cache would keep on the phone (T52), as text, for a leak check (T8, T9). */
export const persisted = (): string =>
  JSON.stringify(dehydrate(queryClient, persistOptions.dehydrateOptions), (key, value: unknown) =>
    CLOCK_READINGS.has(key) ? undefined : value,
  );

/** The phone's whole copy, as src/api/cache.ts saves it for the session tagged `tag`: written at once, where
 * the app's own save waits its turn. For a test that opens the app again on it. */
export const phoneCopy = (tag: string): string =>
  JSON.stringify(
    asAnswered({
      timestamp: Date.now(),
      buster: busterFor(tag),
      clientState: dehydrate(queryClient, persistOptions.dehydrateOptions),
    }),
  );

/** The same copy as text for a leak check, without the clock's readings: on 1 January 2027, from 00:32 to 00:49 UTC, they
 * all began 1798765, which holds a planted price, 8765 (`ci` run 53062332209). */
export const phoneText = (tag: string): string =>
  JSON.stringify(JSON.parse(phoneCopy(tag)), (key, value: unknown) => (CLOCK_READINGS.has(key) ? undefined : value));
