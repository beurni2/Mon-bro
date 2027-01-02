// Someone's part in a Plan d'achat, read again at once after a change that wasn't answered, or was refused (T18, T54).
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { TheirWanted } from "../api/buyingPlans.ts";
import type { Fetched } from "../api/query.ts";

/** The plan as the server says it now; null when it can't be read, or is gone. Never waits for a connection. */
export async function readPart(
  client: QueryClient,
  queryKey: QueryKey,
  queryFn: () => Promise<Fetched<TheirWanted | null>>,
): Promise<TheirWanted | null> {
  // One still out may have been asked before the change.
  await client.cancelQueries({ queryKey, exact: true });
  try {
    return (await client.query({ queryKey, queryFn, staleTime: 0, retry: false, networkMode: "always" })).data;
  } catch {
    return null;
  }
}
