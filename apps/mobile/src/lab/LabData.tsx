// The Lab's data: every Lab state renders through the same queries as the screens, from a cache
// seeded with the fixtures (fixtures/lab.ts). A state can never reach the network: the client the
// screens take from `useApi` sends nothing and fails at once (`labSend`), whatever query or command
// a screen builds from it; a query or command with no function of its own fails the same way; and
// nothing is persisted. Production builds leave this file out with the rest of the Lab
// (metro.config.js).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

import { labAnswers, labServerTime } from "../../fixtures/lab.ts";
import { ApiProvider } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import type { Fetched } from "../api/query.ts";
import type { Send } from "../api/session.ts";
import type { MeBody, ProBody } from "../api/shapes.ts";

const never = () => Promise.reject(new Error("the Lab never fetches"));

/** The Lab's client: it sends nothing. */
export const labSend: Send = never;

const at = <T,>(data: T): Fetched<T> => ({ data, at: labServerTime });

export function labClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        queryFn: never,
        staleTime: Infinity,
        gcTime: Infinity,
        retry: false,
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
      },
      mutations: { mutationFn: never, retry: false, gcTime: Infinity },
    },
  });
  client.setQueryData<Fetched<MeBody>>(keys.me(), at<MeBody>(labAnswers.me));
  client.setQueryData<Fetched<ProBody>>(keys.pro(), at<ProBody>(labAnswers.pro));
  return client;
}

export function LabData({ children }: { children: ReactNode }) {
  const [client] = useState(labClient);
  return (
    <ApiProvider send={labSend}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </ApiProvider>
  );
}
