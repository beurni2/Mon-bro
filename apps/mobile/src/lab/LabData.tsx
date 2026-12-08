// The Lab's data: every Lab state renders through the same queries as the screens, from a cache
// seeded with the fixtures (fixtures/lab.ts). Its query functions never run: a query the Lab didn't
// seed fails at once, so a state can never reach the network, and nothing is persisted. Production
// builds leave this file out with the rest of the Lab (metro.config.js).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

import { labAnswers, labServerTime } from "../../fixtures/lab.ts";
import { keys } from "../api/keys.ts";
import type { Fetched } from "../api/query.ts";
import type { MeBody, ProBody } from "../api/shapes.ts";

const at = <T,>(data: T): Fetched<T> => ({ data, at: labServerTime });

export function labClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        queryFn: () => Promise.reject(new Error("the Lab never fetches")),
        staleTime: Infinity,
        gcTime: Infinity,
        retry: false,
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
  client.setQueryData<Fetched<MeBody>>(keys.me(), at<MeBody>(labAnswers.me));
  client.setQueryData<Fetched<ProBody>>(keys.pro(), at<ProBody>(labAnswers.pro));
  return client;
}

export function LabData({ children }: { children: ReactNode }) {
  const [client] = useState(labClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
