// The cache for the app's screens: restored from the phone before queries run, saved as it changes
// (src/api/cache.ts), and told when the network comes and goes (src/api/online.ts).
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { type ReactNode, useEffect } from "react";

import { persistOptions } from "./cache.ts";
import { queryClient } from "./client.ts";
import { watchNetwork } from "./online.ts";

export function DataProvider({ children }: { children: ReactNode }) {
  useEffect(() => watchNetwork(), []);
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      {children}
    </PersistQueryClientProvider>
  );
}
