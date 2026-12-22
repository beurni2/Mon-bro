// What is kept of a search that found nothing published, typed (../catalog-search.ts) or said to the
// guidance (../guidance-messages.ts `nothingFound`) (ai §17's "Unmet catalog demand"; cat §3.1, §13.3;
// FQ94; T8, T13, T68; db/migrations/0044; docs/plans/stage-2a-studio-ai.md section 4). A signed-in account's
// search alone, since FQ94 counts distinct accounts, once a day for a category and a term: never the text, a
// zone or a time of day.
//
// The words a person searched may hold anything, so they aren't written until a third account searched the
// same term in the month: before that the term is a keyed hash, and nothing kept says what it was. The
// account is a keyed hash too, of its id with the month, the category and the term, so that one person's
// searches can't be put together, in a month or across two. Some words never name a product, and their
// term is never written, whoever searched it: words that held a contact detail, a number written in words (a
// budget or a phone said aloud), the name of a zone or a locality, or the start of a locality's (« ouaga »);
// and more than five words, or more than 80 characters, which is a sentence. Such a search is counted under
// no term, and listed nowhere.
//
// What's written is the words without contact details (`withoutContactDetails`) and amounts (`queryText`: a
// budget is never kept, T8), folded as the catalog's search folds them, without any word holding a digit nor
// the empty words at either end.

import { REMOVED, withoutContactDetails } from "@monbro/domain/text";
import type postgres from "postgres";
import { keyedHash } from "../auth/tokens.ts";
import type { Kind } from "../catalog-entries.ts";
import type { Deps } from "../deps.ts";
import { takeRead } from "../read-limits.ts";
import { dayOf } from "../time/instants.ts";
import { queryText } from "./query.ts";

/** The fewest accounts whose searches of a term, in a month, let its words be written and listed (FQ94). */
export const FEWEST_ACCOUNTS = 3;
/** The most words a term holds. */
const MOST_WORDS = 5;
/** The most characters, the contract's. */
const MOST_CHARACTERS = 80;

const wordsOf = (text: string) => new Set(text.split(" "));

// The words of a request around a product's name, folded: taken off both ends, never from the middle
// (« je cherche un ventilateur sur pied, svp » reads « ventilateur sur pied »).
const AROUND = wordsOf(
  "je j ai tu il on nous vous me m moi ca veux veut voudrais voudrait aimerais besoin cherche chercher recherche " +
    "rechercher trouve trouver acheter achete achat faut bonjour bonsoir salut svp stp s te plait merci " +
    "un une des du de d la le les l au aux a en et ou pour avec sans pas mon ma mes " +
    "budget maximum max moins plus environ prix cher chere oui non ok neuf neuve neufs neuves occasion",
);
// The numbers in words, folded, alone or run together (« dixmille »), but « un », « neuf » (new) and « mil »
// (millet) alone, which say too much else: no amount is written with them alone.
const NUMBER =
  "zero|deux|trois|quatre|cinq|six|sept|huit|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|" +
  "cinquante|soixante|septante|huitante|octante|nonante|cents?|milles?|millions?|milliards?";
const NUMBERS = new RegExp(`^(?:un|une|et|neuf|mil)*(?:${NUMBER})(?:un|une|et|neuf|mil|${NUMBER})*$`, "u");
// What says an amount roughly, and an address's "@" said aloud.
const NEVER = wordsOf(
  "dizaine dizaines quinzaine vingtaine trentaine quarantaine cinquantaine soixantaine centaine centaines " +
    "millier milliers arobase",
);

/** The term `words` (folded by `app.fold`) are kept under; null when there's none to keep. */
export function termOf(words: string): string | null {
  const kept = words.split(" ").filter((word) => /^[a-z]+$/u.test(word));
  if (kept.some((word) => NUMBERS.test(word) || NEVER.has(word))) return null;
  let from = 0;
  let to = kept.length;
  while (from < to && AROUND.has(kept[from] ?? "")) from += 1;
  while (to > from && AROUND.has(kept[to - 1] ?? "")) to -= 1;
  const term = kept.slice(from, to);
  const text = term.join(" ");
  return term.length === 0 || term.length > MOST_WORDS || text.length > MOST_CHARACTERS ? null : text;
}

/** The term a search's words are kept under, or null: none left, or none that may be written. */
async function termFor(tx: postgres.TransactionSql, words: string): Promise<string | null> {
  const cleaned = withoutContactDetails(words);
  if (cleaned.includes(REMOVED) || cleaned.includes("@")) return null;
  const [folded] = await tx<{ text: string }[]>`SELECT app.fold(${queryText(cleaned)}) AS text`;
  const term = termOf(folded?.text ?? "");
  if (term === null) return null;
  // A place is looked for in all the words, a number in its name included (« Ouaga 2000 »).
  const [place] = await tx`
    WITH said AS (SELECT app.fold(${cleaned}) AS words)
    SELECT 1 FROM said, (SELECT name FROM app.zone UNION ALL SELECT name FROM app.locality) p
    WHERE app.fold(p.name) <> ''
      AND pg_catalog.strpos(' ' || said.words || ' ', ' ' || app.fold(p.name) || ' ') > 0
    UNION ALL
    SELECT 1 FROM said, pg_catalog.regexp_split_to_table(said.words, ' ') AS word, app.locality l
    WHERE pg_catalog.char_length(word) >= 4 AND pg_catalog.starts_with(app.fold(l.name), word)
    LIMIT 1`;
  return place === undefined ? term : null;
}

/** A search that found nothing: whose, its words, and the category it was made in, when there was one. */
export interface UnmetSearch {
  readonly userId: string;
  readonly words: string;
  readonly categoryId?: string;
  /**
   * For a guided search, what it looks for in its category: a variant in Mes produits, else null for any
   * entry. It counts only when the category holds none published, since its answer was narrowed by a
   * condition, a brand or a size the words gave, and a filter's nothing isn't the catalog's.
   */
  readonly guided?: { readonly kind: Kind | null };
}

/**
 * Counts a search that found nothing, once a day for its account, category and term, and writes the term's
 * words once enough accounts searched it. One made in a category that isn't offered counts nothing: that
 * nothing isn't the catalog's. Nor does one past the account's turns for the day.
 */
export async function countUnmetSearch(deps: Deps, search: UnmetSearch): Promise<void> {
  // The account's turn alone in its transaction (../read-limits.ts), before the words are read.
  const turn = await deps.sql.begin((tx) => takeRead(deps, tx, search.userId, "unmet_searches"));
  if ("refusal" in turn) return;
  await deps.sql.begin(async (tx) => {
    const day = dayOf((await deps.clock.sample(tx)).epochMicroseconds);
    const month = `${day.slice(0, 7)}-01`;
    const category = search.categoryId ?? null;
    const [counts] = await tx<{ ok: boolean }[]>`
      SELECT ${category}::text IS NULL OR app.category_offered(${category}) AS ok`;
    if (counts?.ok !== true) return;
    if (search.guided !== undefined) {
      const { kind } = search.guided;
      const [published] = await tx`
        SELECT 1 FROM app.catalog_search s
        WHERE (${kind}::text IS NULL OR s.kind = ${kind}) AND app.category_offered(s.category_id)
          AND s.category_id IN (
            SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
            WHERE ${category} IN (c.id, c.parent_id, up.parent_id))
        LIMIT 1`;
      if (published !== undefined) return;
    }
    const term = await termFor(tx, search.words);
    const under = [month, category ?? "", term ?? ""];
    const key = keyedHash(deps.auth.sessionKey, "unmet-term", ...under);
    const account = keyedHash(deps.auth.sessionKey, "unmet-search", ...under, search.userId);
    // The term's row, locked: two accounts searching it at once are counted one after the other.
    const [kept] = await tx<{ term: string | null }[]>`
      INSERT INTO app.unmet_term (key, month, category_id) VALUES (${key}, ${month}::date, ${category})
      ON CONFLICT (key) DO UPDATE SET month = EXCLUDED.month
      RETURNING term`;
    await tx`
      INSERT INTO app.unmet_search (term_key, account, day) VALUES (${key}, ${account}, ${day}::date)
      ON CONFLICT DO NOTHING`;
    if (term === null || kept?.term != null) return;
    await tx`
      UPDATE app.unmet_term SET term = ${term}
      WHERE key = ${key}
        AND (SELECT count(DISTINCT account) FROM app.unmet_search WHERE term_key = ${key}) >= ${FEWEST_ACCOUNTS}`;
  });
}
