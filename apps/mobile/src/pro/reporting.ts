// A shop's report to Mon Bro as Espace Pro sends it (spec §19; T52, T54): one of the buyer's messages
// (M06, src/pro/ThreadFlow.tsx) or a request it received (M05, src/pro/LeadsFlow.tsx). What stopped it
// shows in Espace Pro's own panel and words (handoff 4's part 6, F21).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { keys } from "../api/keys.ts";
import { tp } from "../copy/index.ts";
import type { Stopped } from "../screens/Register.tsx";
import { failureOf, tooManyPro } from "./ProductsFlow.tsx";

/** Sends the report `submit` holds, and says what stopped it. `onLost` when the access, or what's
 * reported, is no longer the shop's; `onRefused` after every refusal that judged the report. */
export function useReportSend(
  submit: () => Promise<unknown>,
  online: boolean,
  { onLost, onRefused }: { onLost: () => void; onRefused?: () => void },
) {
  const client = useQueryClient();
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);

  async function send() {
    // Never queued offline (T52): « Réessayer » waits for the connection as the send does.
    if (!online) return;
    const doubt = stopped;
    setStopped(null);
    setRefusal(undefined);
    const error = await submit();
    if (error === null) return;
    const failure = failureOf(error);
    if (failure.kind === "offline" || failure.kind === "unavailable") {
      // Nobody knows whether it arrived: « Réessayer » sends the same key (T54).
      setStopped(failure.kind);
      return;
    }
    if (failure.kind === "rateLimited") {
      setRefusal(tooManyPro(failure.waitSeconds));
      // Too many tries judged nothing: a report nobody knows the end of stays so, with its « Réessayer »,
      // the panel's only way on (part 6's F21).
      setStopped(doubt);
      return;
    }
    if (failure.kind === "forbidden" || failure.kind === "missing") {
      // Read again, and the screen follows (useLost).
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      onLost();
    }
    setRefusal(tp("thread.report.refused"));
    onRefused?.();
  }

  return {
    send: () => void send(),
    clear: () => {
      setStopped(null);
      setRefusal(undefined);
    },
    failures: {
      proStopped: stopped ? { kind: stopped, retry: () => void send() } : null,
      refusal,
    },
  };
}
