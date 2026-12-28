// What someone writes in a conversation and hasn't sent, and the message whose answer never came, with its key: kept as
// they leave the page and come back (T52, T54), in memory alone (T14), and emptied with the cache at sign-out. So a message
// that may have arrived is still said so on return, and « Réessayer » sends the same one, never a second (T10).
import { skipToken, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useState } from "react";

import { keepsKey, newCommand } from "../api/commands.ts";

interface Kept {
  readonly text: string;
  /** The last try: what it sent and its key, until the server has judged it. `doubt`: nobody knows whether it arrived. */
  readonly tried: { readonly body: string; readonly key: string; readonly doubt: boolean } | null;
}

/** A try under way: its key, and what its answer, or its failure, does to what's kept. */
export interface Try {
  readonly key: string;
  sent: () => void;
  /** `doubt`: whether it may have arrived. */
  failed: (error: unknown, doubt: boolean) => void;
}

/** The words of the conversation kept under `queryKey`, as the page writes and sends them. */
export function useKeptWords(queryKey: QueryKey) {
  const client = useQueryClient();
  const kept = useQuery<Kept>({ queryKey, queryFn: skipToken }).data;
  /** As typed on this page: the field answers at once, whatever the memory does. */
  const [typed, setTyped] = useState<string | null>(null);
  const [doubt, setDoubt] = useState<boolean | null>(null);
  /** Changed by an answer that may come after leaving: never written anew, so nothing comes back into the memory that
   * signing out emptied (T14). */
  const amend = (change: Partial<Kept>) => {
    client.setQueryData<Kept>(queryKey, (was) => was && { ...was, ...change });
  };
  return {
    text: typed ?? kept?.text ?? "",
    doubt: doubt ?? kept?.tried?.doubt ?? false,
    write: (text: string) => {
      setTyped(text);
      client.setQueryData<Kept>(queryKey, (was) => ({ tried: was?.tried ?? null, text }));
    },
    /** Sends `body`: until its answer comes, it may have arrived, for whoever leaves meanwhile. */
    attempt: (body: string): Try => {
      const last = client.getQueryData<Kept>(queryKey)?.tried;
      const key = last?.body === body ? last.key : newCommand().key;
      setDoubt((was) => was ?? last?.doubt ?? false);
      client.setQueryData<Kept>(queryKey, { text: body, tried: { body, key, doubt: true } });
      return {
        key,
        sent: () => {
          setTyped("");
          setDoubt(false);
          // Emptied rather than removed: the page opened again meanwhile reads it.
          amend({ text: "", tried: null });
        },
        failed: (error, doubted) => {
          setDoubt(doubted);
          amend({ tried: keepsKey(error) ? { body, key, doubt: doubted } : null });
        },
      };
    },
  };
}
