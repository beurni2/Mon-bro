// What someone writes in a conversation and hasn't sent, and the message whose answer never came, with its key: kept as
// they leave the page and come back (T52, T54), in memory alone (T14), and emptied with the cache at sign-out. So a message
// that may have arrived is still said so on return, and « Réessayer » sends the same one, never a second (T10). The memory
// is the one truth: two pages of a conversation, or the answer of a page left, change it only for the message they sent.
import { hashKey, skipToken, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useState } from "react";

import { keepsKey, newCommand } from "../api/commands.ts";
import { retryable } from "../api/query.ts";

interface Tried {
  readonly body: string;
  readonly key: string;
  /** Nobody knows whether it arrived. */
  readonly doubt: boolean;
  /** Its sends still on their way: until they end, it may have arrived, for whoever comes back meanwhile. */
  readonly going: number;
}
interface Kept {
  readonly text: string;
  /** The last message tried, until the server has judged it. */
  readonly tried: Tried | null;
  /** Counts the changes: the later of what's typed here and what's kept is shown. */
  readonly turn: number;
}

/** One send of a message. */
export interface Try {
  readonly key: string;
  sent: () => void;
  /** Whether the message may have arrived, and none of its sends was answered. */
  failed: (error: unknown) => boolean;
  /** Its conversation wasn't opened, so this send never left: whether another of its sends may have arrived. */
  unsent: () => boolean;
}

/** The words of the conversation kept under `queryKey`, as the page writes and sends them. */
export function useKeptWords(queryKey: QueryKey) {
  const client = useQueryClient();
  const kept = useQuery<Kept>({ queryKey, queryFn: skipToken }).data;
  const conversation = hashKey(queryKey);
  /** As typed on this page: the field answers at once, before the memory tells the page. */
  const [typed, setTyped] = useState<{ conversation: string; text: string; turn: number } | null>(null);
  /** The key of the send under way from this page, which says « Envoi… » and no doubt. */
  const [mine, setMine] = useState<string | null>(null);
  const now = () => client.getQueryData<Kept>(queryKey);
  /** What an answer changes, for its own message alone. It may come after leaving, and never writes anew: nothing comes
   * back into the memory that signing out emptied (T14). */
  const settle = (key: string, change: (was: Kept, tried: Tried) => Pick<Kept, "text" | "tried">) => {
    client.setQueryData<Kept>(queryKey, (was) =>
      was?.tried?.key === key ? { ...change(was, was.tried), turn: was.turn + 1 } : was,
    );
  };
  const tried = kept?.tried ?? null;
  return {
    text: typed?.conversation === conversation && typed.turn > (kept?.turn ?? 0) ? typed.text : (kept?.text ?? ""),
    doubt: tried !== null && (tried.doubt || (tried.going > 0 && tried.key !== mine)),
    /** Whether `key`'s message is still the one held. */
    holds: (key: string) => tried?.key === key,
    write: (text: string) => {
      const was = now();
      const turn = (was?.turn ?? 0) + 1;
      setTyped({ conversation, text, turn });
      client.setQueryData<Kept>(queryKey, { text, tried: was?.tried ?? null, turn });
    },
    /** Sends `body`, under the key it went with if it's the message held. */
    attempt: (body: string): Try => {
      const was = now();
      const last = was?.tried?.body === body ? was.tried : null;
      const key = last?.key ?? newCommand().key;
      setMine(key);
      client.setQueryData<Kept>(queryKey, {
        text: was?.text ?? body,
        tried: {
          body,
          key,
          doubt: last !== null && (last.doubt || last.going > 0),
          going: (last?.going ?? 0) + 1,
        },
        turn: (was?.turn ?? 0) + 1,
      });
      const end = (left: (one: Tried) => Tried | null) => {
        setMine(null);
        settle(key, (held, one) => ({ text: held.text, tried: left(one) }));
        const still = now()?.tried;
        return still?.key === key && (still.doubt || still.going > 0);
      };
      return {
        key,
        sent: () => {
          setMine(null);
          settle(key, (held) => ({ text: held.text.trim() === body ? "" : held.text, tried: null }));
        },
        // No answer leaves it in doubt; a refusal that judged nothing, as it was; one on its merits ends it.
        failed: (error) =>
          end((one) =>
            keepsKey(error) ? { ...one, doubt: one.doubt || retryable(error), going: one.going - 1 } : null,
          ),
        unsent: () => end((one) => ({ ...one, going: one.going - 1 })),
      };
    },
  };
}
