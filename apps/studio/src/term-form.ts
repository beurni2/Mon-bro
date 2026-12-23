// S02 / Vocabulaire / Nouveau terme and Modifier (handoff 4's F20 and F21; ai §17; ADR-041; T9, T54,
// T68): what the term's form holds, checked on Studio's server before anything is sent, and made into
// the contract's StudioVocabularyTermInput. A term is a local word for a category ("frigo":
// Réfrigérateurs), for one of a category's published values ("full hd": Résolution, Full HD), or a
// phrase to clarify between two to five categories ("portable": Téléphones or Ordinateurs); it is
// data the request interpreter reads, never an instruction (T68), and makes no catalog version
// (ADR-041). The form's categories are picked from listStudioCategories with only what the form
// shows (T9): each category's id, its path and its published schema's attributes. Whether a category
// is active and a value is one of its schema's is the API's to say (INVALID_REQUEST or NOT_FOUND
// naming the field); a phrase another active term holds is too, and Studio then looks for that term
// to name it (`foldPhrase`, `holderIn`). src/term-form.test.ts tests this.
import type { StudioCategoryListBody } from "./api.ts";
import { cleanReason } from "./command.ts";
import { categoryChoices, pickedAttributes } from "./schemas.ts";
import { byPath } from "./shop-types.ts";
import { t, type StringKey } from "./strings.ts";
import {
  ATTRIBUTE_KEY,
  catalogWords,
  ID,
  KINDS,
  NOT_IN_A_LINE,
  type PickedTerm,
  type PickedVocabularyPage,
  type VocabularyKind,
} from "./vocabulary.ts";

/** The contract's bounds: a phrase, a clarification's categories. */
export const PHRASE_MAX = 60;
export const CLARIFY_MIN = 2;
export const CLARIFY_MAX = 5;

/** An attribute as the form names it: its type and key ("choice:resolution"). */
const ATTRIBUTE = /^(choice|number|boolean):([a-z][a-z0-9_]{0,39})$/u;
/** A number as typed, with a comma or a point: "43", "2,5". */
const NUMBER = /^-?[0-9]{1,12}(?:[.,][0-9]{1,6})?$/u;

const isId = (value: string): boolean => ID.test(value);

// ─── The categories the form offers ────────────────────────────────────────────────────────────────

/** An attribute of a category's published schema, as the value's fields offer it. */
export type FormAttribute =
  | {
      readonly type: "choice";
      readonly key: string;
      readonly label: string;
      readonly choices: readonly { readonly value: string; readonly label: string }[];
    }
  | { readonly type: "number"; readonly key: string; readonly label: string; readonly unit: string | null }
  | { readonly type: "boolean"; readonly key: string; readonly label: string };

/** A category the form offers (T9): its id, its path ("Électroménager · Réfrigérateurs") and its
 * published schema's attributes; none when it has no published schema, or one Studio can't read. */
export interface FormCategory {
  readonly id: string;
  readonly path: string;
  readonly attributes: readonly FormAttribute[];
}

/** The categories listStudioCategories gave, by their path, each with what the form needs. */
export function formCategories(items: StudioCategoryListBody["items"]): readonly FormCategory[] {
  const byId = new Map(items.map((category) => [category.id, category]));
  return byPath(categoryChoices(items)).map(({ id, path }) => {
    const schema = byId.get(id)?.schema;
    const picked = schema === undefined ? null : pickedAttributes(schema.attributes);
    const attributes: FormAttribute[] = (picked ?? []).map((attribute) => {
      switch (attribute.type) {
        case "choice":
          return { type: "choice", key: attribute.key, label: attribute.label, choices: attribute.choices };
        case "number":
          return { type: "number", key: attribute.key, label: attribute.label, unit: attribute.unit ?? null };
        case "boolean":
          return { type: "boolean", key: attribute.key, label: attribute.label };
      }
    });
    return { id, path, attributes };
  });
}

/** An attribute's value in the form's words: the choice's value, "oui" or "non", or the number. */
export const attributeOf = (attribute: { readonly type: string; readonly key: string }): string =>
  `${attribute.type}:${attribute.key}`;

// ─── What the form holds ───────────────────────────────────────────────────────────────────────────

/** The form's fields, as the browser sent them: every one text. */
export interface TermTyped {
  readonly kind: string;
  readonly phrase: string;
  /** The category a word stands for, or the value's category. */
  readonly category: string;
  /** The value's attribute: its type and key ("choice:resolution"). */
  readonly attribute: string;
  /** The value: a choice's value, "oui" or "non", or a number as typed. */
  readonly value: string;
  /** The categories a phrase is clarified between. */
  readonly categories: readonly string[];
  readonly reason: string;
}

/** Why a field is refused: by Studio before anything is sent, or by the API. */
export interface TermInvalid {
  readonly kind?: "missing";
  readonly phrase?: "missing" | "tooLong" | "format" | "taken";
  readonly category?: "missing" | "inactive" | "refused";
  readonly attribute?: "missing";
  readonly value?: "missing" | "format" | "refused";
  readonly categories?: "count" | "inactive" | "refused";
  readonly reason?: "missing";
}

/** The fields in the form's order, for the first to focus and the count F21 says. */
export const FIELDS = ["kind", "phrase", "category", "attribute", "value", "categories", "reason"] as const;
export type TermField = (typeof FIELDS)[number];

export const refusedCount = (invalid: TermInvalid): number => FIELDS.filter((field) => invalid[field]).length;

type ValueInput =
  | { readonly type: "choice"; readonly key: string; readonly value: string }
  | { readonly type: "number"; readonly key: string; readonly value: number }
  | { readonly type: "boolean"; readonly key: string; readonly value: boolean };

/** The contract's StudioVocabularyTermInput. */
export type TermInput =
  | { readonly kind: "category"; readonly phrase: string; readonly category_id: string; readonly reason: string }
  | {
      readonly kind: "attribute_value";
      readonly phrase: string;
      readonly category_id: string;
      readonly value: ValueInput;
      readonly reason: string;
    }
  | {
      readonly kind: "clarify";
      readonly phrase: string;
      readonly category_ids: readonly string[];
      readonly reason: string;
    };

/** A number as typed ("2,5"), or null. */
export function numberOf(typed: string): number | null {
  const trimmed = typed.trim();
  if (!NUMBER.test(trimmed)) return null;
  const number = Number(trimmed.replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

/** The value as the form sends it again: "2,5", "oui". */
export function typedValueOf(value: PickedTerm["value"]): string {
  if (value === null) return "";
  if (value.type === "boolean") return value.value ? "oui" : "non";
  if (value.type === "number") return String(value.value).replace(".", ",");
  return value.value;
}

function phraseOf(
  typed: string,
): { readonly phrase: string } | { readonly invalid: NonNullable<TermInvalid["phrase"]> } {
  const phrase = typed.trim();
  if (phrase === "") return { invalid: "missing" };
  // The contract's maxLength counts code points, as JSON Schema does, not UTF-16 units.
  if (Array.from(phrase).length > PHRASE_MAX) return { invalid: "tooLong" };
  if (NOT_IN_A_LINE.test(phrase)) return { invalid: "format" };
  return { phrase };
}

function valueOf(attribute: string, typed: string): ValueInput | { readonly invalid: TermInvalid } {
  const match = ATTRIBUTE.exec(attribute);
  if (match === null) return { invalid: { attribute: "missing" } };
  const [, type, key = ""] = match;
  const value = typed.trim();
  if (value === "") return { invalid: { value: "missing" } };
  switch (type) {
    case "choice":
      return ATTRIBUTE_KEY.test(value) ? { type: "choice", key, value } : { invalid: { value: "missing" } };
    case "boolean":
      return value === "oui" || value === "non"
        ? { type: "boolean", key, value: value === "oui" }
        : { invalid: { value: "missing" } };
    default: {
      const number = numberOf(value);
      return number === null ? { invalid: { value: "format" } } : { type: "number", key, value: number };
    }
  }
}

/**
 * The contract's body from what was typed, or each field it lacks. A change's `kind` is checked again
 * against the term as read (the contract keeps a term's kind; ../app/(studio)/catalogue/vocabulaire/
 * term-steps.ts saveTerm). Its fields are made in one order, so the same form makes the same body and
 * the same key (T54).
 */
export function checkedTerm(typed: TermTyped): { readonly body: TermInput } | { readonly invalid: TermInvalid } {
  const kind = KINDS.find((choice) => choice === typed.kind);
  const phrase = phraseOf(typed.phrase);
  const reason = cleanReason(typed.reason);
  let invalid: TermInvalid = {
    ...(kind === undefined ? { kind: "missing" as const } : {}),
    ...("invalid" in phrase ? { phrase: phrase.invalid } : {}),
    ...(reason === null ? { reason: "missing" as const } : {}),
  };
  const category = typed.category.trim();
  const categoryValid = isId(category);
  if ((kind === "category" || kind === "attribute_value") && !categoryValid) {
    invalid = { ...invalid, category: "missing" };
  }
  let value: ValueInput | null = null;
  if (kind === "attribute_value" && categoryValid) {
    const checked = valueOf(typed.attribute, typed.value);
    if ("invalid" in checked) invalid = { ...invalid, ...checked.invalid };
    else value = checked;
  }
  const ids = [...new Set(typed.categories.map((id) => id.trim()))];
  if (kind === "clarify" && (ids.some((id) => !isId(id)) || ids.length < CLARIFY_MIN || ids.length > CLARIFY_MAX)) {
    invalid = { ...invalid, categories: "count" };
  }
  if (kind === undefined || "invalid" in phrase || reason === null || refusedCount(invalid) > 0) return { invalid };
  switch (kind) {
    case "category":
      return { body: { kind, phrase: phrase.phrase, category_id: category, reason } };
    case "attribute_value":
      if (value === null) return { invalid: { ...invalid, value: "missing" } };
      return { body: { kind, phrase: phrase.phrase, category_id: category, value, reason } };
    case "clarify":
      return { body: { kind, phrase: phrase.phrase, category_ids: ids, reason } };
  }
}

/** Whether the term says what the body says, the reason apart: a change in doubt that went through,
 * or a form that changes nothing. */
export function sameAsBody(term: PickedTerm, body: TermInput): boolean {
  if (term.kind !== body.kind || term.phrase !== body.phrase) return false;
  const ids = term.categories.map((category) => category.id);
  switch (body.kind) {
    case "category":
      return ids.length === 1 && ids[0] === body.category_id;
    case "attribute_value":
      return (
        ids.length === 1 &&
        ids[0] === body.category_id &&
        term.value !== null &&
        term.value.type === body.value.type &&
        term.value.key === body.value.key &&
        term.value.value === body.value.value
      );
    case "clarify":
      return ids.length === body.category_ids.length && body.category_ids.every((id) => ids.includes(id));
  }
}

/** The form's fields for a term as read: what the change form starts from. */
export function typedOf(term: PickedTerm): TermTyped {
  const first = term.categories[0]?.id ?? "";
  return {
    kind: term.kind,
    phrase: term.phrase,
    category: term.kind === "clarify" ? "" : first,
    attribute: term.value === null ? "" : attributeOf(term.value),
    value: typedValueOf(term.value),
    categories: term.kind === "clarify" ? term.categories.map((category) => category.id) : [],
    reason: "",
  };
}

/** What a change starts from, only what the form shows (T9): the term as its page read it, or as read
 * again after a change made meanwhile. */
export interface TermStart {
  readonly version: number;
  readonly phrase: string;
  /** The form's fields as the term says them. */
  readonly typed: TermTyped;
  /** The term's categories by name, for one the form's list doesn't hold (inactive, or gone). */
  readonly categories: readonly { readonly id: string; readonly name: string }[];
  /** A value's attribute and value as shown, for one the published schema doesn't hold any more. */
  readonly value: { readonly label: string; readonly display: string } | null;
}

export function startOf(term: PickedTerm): TermStart {
  return {
    version: term.version,
    phrase: term.phrase,
    typed: typedOf(term),
    categories: term.categories.map(({ id, name }) => ({ id, name })),
    value: term.value === null ? null : { label: term.value.label, display: term.value.display },
  };
}

/** The fields a change form started from, as it sends them back (`base-*`): what the operator didn't
 * touch is what still says this. */
export type TermBase = Pick<TermTyped, "phrase" | "category" | "attribute" | "value" | "categories">;

/** A base a form sent back, or null for none: it only says which fields the operator left alone, so a
 * tampered one changes nothing but their own form. */
export function baseOf(fields: TermBase): TermBase | null {
  return fields.phrase.trim() === "" ? null : fields;
}

const sameText = (a: string, b: string) => a.trim() === b.trim();
const sameIds = (a: readonly string[], b: readonly string[]) => {
  const left = new Set(a.map((id) => id.trim()));
  const right = new Set(b.map((id) => id.trim()));
  return left.size === right.size && [...left].every((id) => right.has(id));
};

/**
 * The form laid over the term as read now, after a change made meanwhile: the phrase, and what the term
 * stands for (a category; a category, attribute and value; the categories), each taken from the term
 * now where the operator left it as it started, and kept as they typed it where they changed it. So the
 * next press never undoes, unseen, a field someone else changed (src/term-form.test.ts). The kind and
 * the reason stay the operator's. With no base, every field stays.
 */
export function rebasedTerm(typed: TermTyped, base: TermBase | null, now: PickedTerm): TermTyped {
  if (base === null) return typed;
  const fresh = typedOf(now);
  const phraseLeft = sameText(typed.phrase, base.phrase);
  const standsLeft =
    sameText(typed.category, base.category) &&
    sameText(typed.attribute, base.attribute) &&
    sameText(typed.value, base.value) &&
    sameIds(typed.categories, base.categories);
  return {
    ...typed,
    phrase: phraseLeft ? fresh.phrase : typed.phrase,
    ...(standsLeft
      ? { category: fresh.category, attribute: fresh.attribute, value: fresh.value, categories: fresh.categories }
      : {}),
  };
}

// ─── A phrase another term holds ───────────────────────────────────────────────────────────────────

/** A phrase as the contract compares them, as near as Studio can: without accents, case or
 * punctuation ("Ventilo !" and "ventilo"), the spaces left between words. */
export function foldPhrase(phrase: string): string {
  return phrase
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("fr")
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replace(/\p{P}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/** The active term that holds a phrase, as a page shows it: its id, its phrase, its kind and what it
 * stands for. */
export interface Holder {
  readonly id: string;
  readonly phrase: string;
  readonly kind: VocabularyKind;
  readonly catalog: string;
}

/** The active term on a page of the API's whose phrase folds as `phrase` does, other than `self`
 * (the term being changed); null when none does. */
export function holderIn(page: PickedVocabularyPage, phrase: string, self: string | null): Holder | null {
  const folded = foldPhrase(phrase);
  if (folded === "") return null;
  const found = page.items.find(
    (term) => term.status === "active" && term.id !== self && foldPhrase(term.phrase) === folded,
  );
  return found === undefined
    ? null
    : { id: found.id, phrase: found.phrase, kind: found.kind, catalog: catalogWords(found) };
}

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────

const COUNT_KEYS: Readonly<Record<number, StringKey>> = {
  2: "vocabulary.form.count.two",
  3: "vocabulary.form.count.three",
  4: "vocabulary.form.count.four",
  5: "vocabulary.form.count.five",
  6: "vocabulary.form.count.six",
  7: "vocabulary.form.count.seven",
};

/** F21's line under the title, for the fields refused: "La validation a refusé deux champs." */
export function refusedWords(count: number): string {
  if (count <= 1) return t("vocabulary.form.refusedOne");
  const key = COUNT_KEYS[count];
  return t("vocabulary.form.refusedMany", { count: key === undefined ? String(count) : t(key) });
}

/** F21's words at a phrase another term holds: by the holder's kind, with what it stands for. */
export function takenWords(holder: Holder | null): string {
  if (holder === null) return t("vocabulary.form.invalid.phraseTaken");
  switch (holder.kind) {
    case "category":
      return t("vocabulary.form.invalid.takenCategory", { catalog: holder.catalog });
    case "attribute_value":
      return t("vocabulary.form.invalid.takenValue", { catalog: holder.catalog });
    case "clarify":
      return t("vocabulary.form.invalid.takenClarify", { catalog: holder.catalog });
  }
}
