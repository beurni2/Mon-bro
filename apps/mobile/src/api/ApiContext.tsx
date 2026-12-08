// How the screens send their requests: `useApi()` gives the app's client (src/api/client.ts), with
// the session's token, unless a provider gives another. Every screen builds its query and command
// functions from it, never from the module, so the Lab's states, which give a client that never
// sends (src/lab/LabData.tsx), can't reach the network.
import { createContext, type ReactNode, useContext } from "react";

import { api } from "./client.ts";
import type { Send } from "./session.ts";

const ApiCtx = createContext<Send>(api);

export function ApiProvider({ send, children }: { send: Send; children: ReactNode }) {
  return <ApiCtx.Provider value={send}>{children}</ApiCtx.Provider>;
}

export const useApi = (): Send => useContext(ApiCtx);
