// B29 / Transcription vocale (Stage 2A slice 4; ai §11.1; FQ96; docs/plans/stage-2a-app-voice.md):
// the account's consent to cloud transcription, for both modes, read from the server each time Mes
// préférences opens (memory only, never the persisted cache), and withdrawn here. A withdrawal is a
// command (T54): its key stays for a retry after a lost answer, and the answer replaces the consent
// read. It recalls nothing already sent; the next recording asks again (B05 / Consentement).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { FailureError } from "../api/query.ts";
import { voiceConsentQuery, withdrawVoiceConsent } from "../api/voice.ts";
import type { ConsentCard } from "../screens/Voice.tsx";

export function useConsentCard(): { card: ConsentCard; withdraw: () => void; retry: () => void } {
  const send = useApi();
  const online = useOnline();
  const client = useQueryClient();
  const command = useCommand();
  const read = useQuery({ queryKey: keys.voiceConsent(), queryFn: voiceConsentQuery(send), staleTime: 0 });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const consent = read.data?.data;

  const withdraw = () => {
    if (busy || !online) return;
    setBusy(true);
    setFailed(false);
    withdrawVoiceConsent(send, command.key())
      .then((answer) => {
        command.settle();
        client.setQueryData(keys.voiceConsent(), answer);
      })
      .catch((error: unknown) => {
        command.settle(error);
        setFailed(true);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  let card: ConsentCard;
  if (consent) {
    card =
      consent.state === "given" && consent.current
        ? { kind: "given", at: consent.given_at ?? null, busy, offline: !online, failed }
        : { kind: "none" };
  } else if (read.error || read.fetchStatus === "paused") {
    const offline =
      read.fetchStatus === "paused" || (read.error instanceof FailureError && read.error.failure.kind === "offline");
    card = { kind: "stopped", offline };
  } else card = { kind: "loading" };
  return {
    card,
    withdraw,
    retry: () => {
      void read.refetch();
    },
  };
}
