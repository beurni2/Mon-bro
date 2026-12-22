// A guidance message's query by meaning (Stage 2A slice 3b, part 3; ai §6.2, §6.3, §15.1; T8, T68;
// docs/plans/stage-2a-retrieval.md section 4): what of the buyer's words the embedding model reads, and the
// key its vector is kept under. The words come here already without contact details (`withoutContactDetails`,
// as the language model reads them); the mark left where one was goes too, and every amount, so no budget
// reaches the embedding model, whether the buyer wrote it or not (./amounts.ts `withoutAmounts`). Nothing is
// kept but the text's words.

import { createHash } from "node:crypto";
import { REMOVED } from "@monbro/domain/text";
import { withoutAmounts } from "./amounts.ts";
import type { ActiveModel } from "./models.ts";

/** `words` without an amount or a contact detail's mark, its spaces made one: what the embedding model reads (T8, T68). */
export const queryText = (words: string): string => withoutAmounts(words.normalize("NFKC").replaceAll(REMOVED, " "));

/**
 * The key a query's vector is kept under in `app.ai_cache` (0039): its account, its session, the
 * embedding model and the text, so no other account or session ever reads it (T68), and a language
 * answer's key (./prompts.ts `cacheKey`) never meets it.
 */
export function queryKey(
  owner: { readonly userId: string; readonly sessionId: string },
  model: ActiveModel,
  text: string,
): Buffer {
  const hash = createHash("sha256");
  for (const field of ["embedding", owner.userId, owner.sessionId, model.provider, model.model, text]) {
    const bytes = Buffer.from(field, "utf8");
    hash.update(`${String(bytes.length)}:`);
    hash.update(bytes);
  }
  return hash.digest();
}
