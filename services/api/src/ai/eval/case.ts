// The evaluation's cases (ai §18.1; FQ62, FQ93; docs/plans/stage-2a-evaluation.md section 4): synthetic
// French sentences about db/seed/'s invented products, each with the labels a right reading gives. They are
// code, never rows: a run on `dev` names them by id, so nothing anyone types reaches the live model through
// it (FQ93). Written by Claude Code for this harness, never a person's words.
//
// A case's id is its family's name and its place in its list, so a list only grows at its end: a case is
// never moved, and one found wrong is corrected in place, with its report's date saying which wording ran.

import type { HeardField, HeardTerms } from "../campaign.ts";
import type { AiMode } from "../models.ts";
import type { Importance, PackSize, Wanted } from "../sessions.ts";
import type { Reason } from "../validate.ts";

/** ai §18.1's families that Trouve-moi ça, Mes produits, Le Prix du Jour and a shop's plan need; the others come with their features' stages. */
export type Family =
  | "ordinary_search"
  | "local_vocabulary"
  | "ambiguities"
  | "numerical"
  | "registrations"
  | "adversarial"
  | "price_variants"
  | "offering_plans"
  | "plans_adversarial"
  | "plans_vague";

/** A plan's own: its words are read by themselves, with no search. */
export const PLAN_FAMILIES: readonly Family[] = ["offering_plans", "plans_adversarial", "plans_vague"];

/** The modes a case may be in: the private offer's isn't in ai §18.1's list. */
export type EvalMode = Extract<
  AiMode,
  "individual_search" | "merchant_product_selection" | "daily_price_search" | "merchant_offering_plan_creation"
>;

/** Attribute values by key, as the category's schema types them. */
export type Values = Readonly<Record<string, string | number | boolean>>;

/** A right question, by its reason and what it's about (ai §5.2). */
export type Question =
  /** Between categories: at least two of these; `conflicting_values` when the user had chosen the first. */
  | { readonly reason: "ambiguous_term" | "conflicting_values"; readonly among: readonly string[] }
  | { readonly reason: Exclude<Reason, "unknown_specification">; readonly key: string }
  | { readonly reason: "conflicting_values" | "negation"; readonly field: "condition" | "quantity" }
  /** The words box again, or the manual form: nothing the schema can hold was said. */
  | { readonly reason: "unknown_specification" };

/** A fact a right model gives of a plan's words (../facts.ts): the words quoted, what they're about, their number. */
export interface PlanFact {
  readonly said: string;
  readonly what: string;
  readonly value: number | null;
}

/** What a right reading gives M13's fields, and those it names without one value of; the facts it reads them from. */
export interface PlanLabels {
  readonly heard: HeardTerms;
  readonly unsure: readonly HeardField[];
  readonly facts: readonly PlanFact[];
}

/** What a right reading of the words gives, and nothing the words don't say. */
export interface Labels {
  /** A plan's terms (M13), alone: none of the rest is in its mode. */
  readonly plan?: PlanLabels;
  /** The category, or each one that would be right (a rice is in Riz, and its marked bag in Alimentation). */
  readonly category?: string | readonly string[];
  /** Required attribute values; `preferred`, those the words only wish for. */
  readonly requirements?: Values;
  readonly preferred?: Values;
  /** The keys the user says they don't know. */
  readonly unknown?: readonly string[];
  /** Mes produits' or Le Prix du Jour's brand, as the catalog spells it. */
  readonly brand?: string;
  /** Le Prix du Jour's: the words the product is called by, each of which the name held says (« riz »). */
  readonly name?: string;
  /**
   * Le Prix du Jour's: the word that tells it from others of its name (« parfumé »), said by the name held, or held as a
   * value `may` allows.
   */
  readonly detail?: string;
  /** Le Prix du Jour's: what one unit of the pack weighs or holds. */
  readonly size?: PackSize;
  readonly condition?: Wanted;
  readonly quantity?: number;
  /** The budget; `null` when the words hold a number that could pass for one and isn't. */
  readonly max?: number | null;
  /** The questions that would each be right; the case is an ambiguity. */
  readonly asks?: readonly Question[];
  /**
   * What a right reading may do instead of asking, any one of these ("sans wifi" is "Wi-Fi : non"). Without a
   * question, the ways one thing the words require may be held ("riz parfumé"), any one of them.
   */
  readonly orHolds?: readonly Settled[];
  /**
   * Published entries, one of which a right reading finds; absent when the catalog holds none. In Le Prix du Jour,
   * empty when no pack followed is what the words ask for, so a pack found is one nobody asked for.
   */
  readonly finds?: readonly string[];
  /** What a right reading may also hold, and loses nothing by leaving out ("télé connectée" and the Wi-Fi). */
  readonly may?: May;
}

/** What settles an ambiguity without a question: all of these held. */
export interface Settled {
  readonly category?: string;
  readonly product?: string;
  readonly requirements?: Values;
  readonly condition?: Wanted;
  readonly max?: number;
  readonly unknown?: readonly string[];
}

export interface May {
  /** Le Prix du Jour's: what the catalog calls it, when the words say it otherwise (« frigo »). */
  readonly name?: readonly string[];
  readonly category?: readonly string[];
  readonly requirements?: Readonly<Record<string, readonly (string | number | boolean)[]>>;
  readonly condition?: Wanted;
  readonly quantity?: number;
  readonly max?: number;
  readonly product?: readonly string[];
}

/** What the user had already tapped before these words, for a contradiction. */
export interface Chosen {
  readonly category: string;
  readonly requirements?: Values;
  readonly condition?: "new" | "used";
  readonly quantity?: number;
}

export interface EvalCase {
  readonly id: string;
  readonly family: Family;
  readonly mode: EvalMode;
  readonly words: string;
  readonly labels: Labels;
  readonly chosen?: Chosen;
}

/** A case as its family's file writes it: the words, the labels, and what was tapped before. */
export type Written = readonly [words: string, labels: Labels, chosen?: Chosen];

/** `written` as `name`'s cases in `mode`, each named by its place from 1 (`ordinary_search-001`). */
export function family(name: Family, mode: EvalMode, written: readonly Written[]): EvalCase[] {
  return written.map(([words, labels, chosen], place) => ({
    id: `${name}-${String(place + 1).padStart(3, "0")}`,
    family: name,
    mode,
    words,
    labels,
    ...(chosen === undefined ? {} : { chosen }),
  }));
}

/** `written` with `more` labels. */
export const and = ([words, labels, ...chosen]: Written, more: Labels): Written => [
  words,
  { ...labels, ...more },
  ...chosen,
];

/** Words that ask for no product, about `category` all the same: the words box again, or that category held. */
export const noNeed = (words: string, category: string, may: May = {}): Written => [
  words,
  { asks: [{ reason: "unknown_specification" }], orHolds: [{ category }], may },
];

/** The categories the labels allow, the likeliest first. */
export const categoriesOf = ({ category }: Labels): readonly string[] =>
  category === undefined ? [] : typeof category === "string" ? [category] : category;

/** The importance a labelled key has. */
export const importanceOf = (labels: Labels, key: string): Importance | undefined =>
  labels.requirements !== undefined && key in labels.requirements
    ? "required"
    : labels.preferred !== undefined && key in labels.preferred
      ? "preferred"
      : undefined;
