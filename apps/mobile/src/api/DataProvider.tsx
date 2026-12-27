// The cache and the client for the app's screens. Once the session is known, the cache saved for it
// is restored before any query runs, and saved as it changes (src/api/cache.ts); a session that
// changes (a sign-in, a sign-out) restores its own, so nothing saved for one session is ever shown in
// another. The network's comings and goings reach the cache (src/api/online.ts), and so does the app
// coming back in front (src/api/focus.ts). A signed-in session's pages have a client of their own, which sends
// nothing once it's over (src/api/client.ts `apiFor`). Screens take the client with `useApi` and the cache with
// `useQueryClient`, never by import, so the Lab can put its own in their place (src/lab/LabData.tsx).
import { IsRestoringProvider, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { ApiProvider } from "./ApiContext.tsx";
import { restoreCache, saveCache } from "./cache.ts";
import { api, apiFor, queryClient } from "./client.ts";
import { watchFocus } from "./focus.ts";
import { watchNetwork } from "./online.ts";
import { GUEST_TAG, useSession } from "../session/SessionProvider.tsx";

export function DataProvider({ children }: { children: ReactNode }) {
  const { cacheTag } = useSession();
  const [restored, setRestored] = useState<string | null>(null);

  const send = useMemo(() => (cacheTag === null || cacheTag === GUEST_TAG ? api : apiFor(cacheTag)), [cacheTag]);

  useEffect(() => watchNetwork(), []);
  useEffect(() => watchFocus(), []);

  useEffect(() => {
    if (cacheTag === null) return;
    let live = true;
    let stop: (() => void) | null = null;
    void restoreCache(queryClient, cacheTag).then(() => {
      if (!live) return;
      stop = saveCache(queryClient, cacheTag);
      setRestored(cacheTag);
    });
    return () => {
      live = false;
      stop?.();
    };
  }, [cacheTag]);

  return (
    <ApiProvider send={send}>
      <QueryClientProvider client={queryClient}>
        <IsRestoringProvider value={cacheTag === null || restored !== cacheTag}>{children}</IsRestoringProvider>
      </QueryClientProvider>
    </ApiProvider>
  );
}
