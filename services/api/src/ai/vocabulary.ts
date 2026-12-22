// Studio's vocabulary as the interpreter reads it (ai §5.2, §17; T67, T68; docs/plans/stage-2a-studio-ai.md
// section 3): which of the active terms the words hold, as pure functions. ../guidance-messages.ts
// `vocabularyIn` reads the terms and what each still means in the catalog; the context gives the model the
// terms the words hold, as Studio's data (./prompts.ts), and the server decides what a clarify term asks
// (./sessions.ts, ./selection.ts). A phrase and the words are compared folded, as `app.fold` folds them: no
// accents, case or punctuation, words one space apart.

import type { ValueInput } from "../catalog-entry-rules.ts";

/** A term the context may name, with what it means now: only offered categories, a value its schema has. */
export type HeldTerm =
  | { readonly kind: "category"; readonly phrase: string; readonly folded: string; readonly category_id: string }
  | {
      readonly kind: "attribute_value";
      readonly phrase: string;
      readonly folded: string;
      readonly category_id: string;
      readonly value: ValueInput;
    }
  | {
      readonly kind: "clarify";
      readonly phrase: string;
      readonly folded: string;
      readonly category_ids: readonly string[];
    };

/** The most terms a context names. */
export const CONTEXT_TERMS = 10;

/** A word, and the same word written with a plural `s` or `x` ("frigo", "frigos"). */
const sameWord = (said: string, word: string, last: boolean): boolean =>
  said === word || (last && (said === `${word}s` || said === `${word}x`));

/** A run of the words a phrase holds: its first word's place, its words, and whether the last took a plural. */
interface Run {
  readonly at: number;
  readonly length: number;
  readonly plural: boolean;
}

/**
 * Every run of the folded `words` that is the folded `phrase`: each word the same, the last also with a
 * plural `s` or `x`; never part of a word.
 */
export function runsOf(words: readonly string[], phrase: string): Run[] {
  const own = phrase.split(" ").filter(Boolean);
  if (own.length === 0) return [];
  const runs: Run[] = [];
  for (let at = 0; at + own.length <= words.length; at += 1) {
    if (own.every((word, k) => sameWord(words[at + k] ?? "", word, k === own.length - 1))) {
      runs.push({ at, length: own.length, plural: words[at + own.length - 1] !== own[own.length - 1] });
    }
  }
  return runs;
}

/** Whether `other` takes `run`'s words: a longer phrase around them, or the same words as they're written. */
const takes = (other: Run, run: Run): boolean =>
  other.length > run.length
    ? other.at <= run.at && run.at + run.length <= other.at + other.length
    : other.length === run.length && other.at === run.at && run.plural && !other.plural;

/** The first words a phrase the `words` hold may start with: each word, and each without a plural `s` or `x`. */
export function firstWords(words: readonly string[]): string[] {
  const firsts = new Set<string>();
  for (const word of words) {
    firsts.add(word);
    if (word.length > 1 && (word.endsWith("s") || word.endsWith("x"))) firsts.add(word.slice(0, -1));
  }
  return [...firsts];
}

/**
 * The terms the folded `words` hold, by their place in the words, a longer phrase first at one place, then
 * in code-point order: at most CONTEXT_TERMS. Among the terms that say which category (a category term, a
 * clarify term), one word means one of them: in "lampe portable", "portable" is the longer phrase's word and
 * asks nothing of its own, and "frigos" is the term "frigos" before it's the plural of "frigo". A value term
 * takes no word from them, nor they from it: "frigo américain" may say both.
 */
export function termsIn<T extends { readonly kind: HeldTerm["kind"]; readonly folded: string }>(
  words: readonly string[],
  terms: readonly T[],
): T[] {
  const found = terms.map((term) => ({ term, runs: runsOf(words, term.folded) }));
  const naming = found.filter((each) => each.term.kind !== "attribute_value").flatMap((each) => each.runs);
  return found
    .flatMap(({ term, runs }) => {
      const own =
        term.kind === "attribute_value" ? runs : runs.filter((run) => !naming.some((other) => takes(other, run)));
      return own[0] === undefined ? [] : [{ term, at: own[0].at }];
    })
    .sort(
      (a, b) =>
        a.at - b.at ||
        b.term.folded.length - a.term.folded.length ||
        (a.term.folded < b.term.folded ? -1 : a.term.folded > b.term.folded ? 1 : 0),
    )
    .slice(0, CONTEXT_TERMS)
    .map((each) => each.term);
}

/**
 * A folded word of five letters or more without a plural's `s` or `x`: "smartphones" starts no word of
 * « Smartphone 128 Go », and "smartphone" does. A word that ends so in the singular ("souris") loses a
 * letter it doesn't need, since a word is looked for by its start.
 */
export const singular = (word: string): string => (word.length >= 5 ? word.replace(/[sx]$/u, "") : word);

/** The `looked` words none of the folded `phrase`'s words is, with or without a plural `s` or `x`. */
export function withoutPhrase(looked: readonly string[], phrase: string): string[] {
  const own = phrase.split(" ").filter(Boolean);
  return looked.filter((word) => !own.some((part) => sameWord(word, part, true) || singular(word) === singular(part)));
}

/** The context's form of a term (./prompts.ts): its phrase, its kind and its ids, never an instruction. */
export function contextTerm(term: HeldTerm): Record<string, unknown> {
  if (term.kind === "category") return { phrase: term.phrase, kind: term.kind, category_id: term.category_id };
  if (term.kind === "attribute_value") {
    return {
      phrase: term.phrase,
      kind: term.kind,
      category_id: term.category_id,
      key: term.value.key,
      value: term.value.value,
    };
  }
  return { phrase: term.phrase, kind: term.kind, category_ids: [...term.category_ids] };
}
