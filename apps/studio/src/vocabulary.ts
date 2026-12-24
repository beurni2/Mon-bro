// S02 / Vocabulaire (ai §16.2, §17; ADR-041; T9, T54, T68): the approved local
// terms the request interpreter reads: a word for a category ("frigo": Réfrigérateurs), a word for an
// attribute's value in a category ("full hd": Résolution, Full HD), or a phrase to clarify between two
// to five categories ("portable": Téléphones or Ordinateurs). A term makes no catalog version and
// enters no search index; a product's own alias is its entry's, changed in S02's editor (ADR-041),
// which the page says. What Studio reads (the contract's StudioVocabularyPage and
// StudioVocabularyTermDetail) is picked field by field before it reaches a page: an answer with a field
// Studio wouldn't show as the contract writes it is refused whole, so the page shows its unavailable
// state rather than half a term. Operators are kept by name only (src/operators.ts). The list's
// filters (a kind, the start of a phrase) and its cursor are the page's address; a retirement's body
// is made here, on Studio's server, from what the operator typed. src/vocabulary.test.ts tests this.
import type { VocabularyTermBody, VocabularyTermDetailBody } from "./api.ts";
import { cleanReason, REASON_MAX } from "./command.ts";
import { isInstant } from "./instant.ts";
import { t, type StringKey } from "./strings.ts";

export type VocabularyKind = VocabularyTermBody["kind"];
export type VocabularyStatus = VocabularyTermBody["status"];
export type VocabularyAction = VocabularyTermDetailBody["changes"][number]["action"];

export const KINDS: readonly VocabularyKind[] = ["category", "attribute_value", "clarify"];
const STATUSES: readonly VocabularyStatus[] = ["active", "retired"];
const ACTIONS: readonly VocabularyAction[] = ["created", "changed", "retired"];

/** The contract's bounds: a phrase searched (`q`), a clarification's categories, a reason. */
export const SEARCH_MAX = 60;
const CLARIFY_MIN = 2;
const CLARIFY_MAX = 5;
const CURSOR_MAX = 512;
/** What a page shows of a text the API gives: a phrase, a name, a value, a reason. */
const TEXT_MAX = 500;
/** A page of the API's at most 100 terms (pageQuery), and a term's history: nothing beyond. */
const PAGE_MAX = 100;
const CHANGES_MAX = 1000;

/** An id as the contract's paths and bodies take one. */
export const ID = /^[A-Za-z0-9_-]{1,64}$/u;
/** The contract's attribute keys and choices' values (ATTRIBUTE_KEY). */
export const ATTRIBUTE_KEY = /^[a-z][a-z0-9_]{0,39}$/u;
// The contract's lines refuse these: control characters, and the marks that turn text around. A term,
// a name or a reason carrying one is refused rather than shown.
// eslint-disable-next-line no-control-regex -- the control characters are what this refuses.
export const NOT_IN_A_LINE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
// A reason may run over several lines (the contract's noteText): the same, but tabs and line breaks.
const NOT_IN_A_NOTE =
  // eslint-disable-next-line no-control-regex -- the control characters are what this refuses.
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isLine = (value: unknown, max = TEXT_MAX): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max && !NOT_IN_A_LINE.test(value);
const isNote = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= REASON_MAX && !NOT_IN_A_NOTE.test(value);
const isVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;

/** A category as a term names it: its id, for links, and its name. */
export interface TermCategory {
  readonly id: string;
  readonly name: string;
}

/** A term as a page shows it (T9): never an operator's id. */
export interface PickedTerm {
  readonly id: string;
  readonly version: number;
  readonly kind: VocabularyKind;
  readonly phrase: string;
  readonly status: VocabularyStatus;
  readonly savedAt: string;
  /** The operator's name, or null when the API gives none. */
  readonly savedBy: string | null;
  /** The category a word stands for, or the categories a phrase is clarified between (2 to 5). */
  readonly categories: readonly TermCategory[];
  /** For a value's word, the attribute and its value: as shown ("Résolution", "Full HD"), and as the
   * schema holds them, for the term's form (src/term-form.ts). */
  readonly value: TermValue | null;
}

/** A value's word's value, told apart by its type as the contract's AttributeValue is. */
export type TermValue = { readonly key: string; readonly label: string; readonly display: string } & (
  | { readonly type: "choice"; readonly value: string }
  | { readonly type: "number"; readonly value: number }
  | { readonly type: "boolean"; readonly value: boolean }
);

/** One change of a term, for its history (ai §16.2): who, when, why. */
export interface PickedChange {
  readonly version: number;
  readonly action: VocabularyAction;
  readonly reason: string;
  readonly by: string | null;
  readonly at: string;
}

export interface PickedTermDetail {
  readonly term: PickedTerm;
  readonly changes: readonly PickedChange[];
}

export interface PickedVocabularyPage {
  readonly items: readonly PickedTerm[];
  readonly next: string | null;
}

/** An operator, by the name call() kept (src/operators.ts); undefined when the field isn't one. */
function operatorName(value: unknown): string | null | undefined {
  if (!isRecord(value)) return undefined;
  const name = value["display_name"];
  if (name === undefined) return null;
  if (!isLine(name)) return name === "" ? null : undefined;
  return name.trim();
}

function pickCategory(value: unknown): TermCategory | null {
  if (!isRecord(value) || !isId(value["id"]) || !isLine(value["name"])) return null;
  return { id: value["id"], name: value["name"] };
}

/** A value's attribute, label, words and value, as the contract's AttributeValue gives them. */
function pickValue(value: unknown): TermValue | null {
  if (!isRecord(value) || !isLine(value["label"]) || !isLine(value["display"])) return null;
  const key = value["key"];
  if (typeof key !== "string" || !ATTRIBUTE_KEY.test(key)) return null;
  const shown = { key, label: value["label"], display: value["display"] };
  const held = value["value"];
  switch (value["type"]) {
    case "choice":
      return typeof held === "string" && ATTRIBUTE_KEY.test(held) ? { ...shown, type: "choice", value: held } : null;
    case "number":
      return typeof held === "number" && Number.isFinite(held) ? { ...shown, type: "number", value: held } : null;
    case "boolean":
      return typeof held === "boolean" ? { ...shown, type: "boolean", value: held } : null;
    default:
      return null;
  }
}

/** A term the contract allows, picked; null for anything else, which shows the page unavailable. */
export function pickTerm(value: unknown): PickedTerm | null {
  if (!isRecord(value)) return null;
  const kind = oneOf(KINDS, value["kind"]);
  const status = oneOf(STATUSES, value["status"]);
  const savedBy = operatorName(value["saved_by"]);
  if (
    kind === null ||
    status === null ||
    savedBy === undefined ||
    !isId(value["id"]) ||
    !isVersion(value["version"]) ||
    !isLine(value["phrase"], SEARCH_MAX * 2) ||
    !isInstant(value["saved_at"])
  ) {
    return null;
  }
  const base = {
    id: value["id"],
    version: value["version"],
    kind,
    phrase: value["phrase"],
    status,
    savedAt: value["saved_at"],
    savedBy,
  };
  if (kind === "clarify") {
    const listed = value["categories"];
    if (!Array.isArray(listed) || listed.length < CLARIFY_MIN || listed.length > CLARIFY_MAX) return null;
    const categories = listed.map(pickCategory);
    if (categories.some((category) => category === null)) return null;
    const picked = categories.filter((category): category is TermCategory => category !== null);
    // A phrase is clarified between distinct categories: the same one twice isn't a choice.
    if (new Set(picked.map((category) => category.id)).size !== picked.length) return null;
    return { ...base, categories: picked, value: null };
  }
  const category = pickCategory(value["category"]);
  if (category === null) return null;
  if (kind === "category") return { ...base, categories: [category], value: null };
  const picked = pickValue(value["value"]);
  return picked === null ? null : { ...base, categories: [category], value: picked };
}

/** A page of terms, in the API's order (by phrase in French order, then id); null when any term, the
 * cursor or the page isn't what the contract allows, or a term is listed twice. */
export function pickVocabularyPage(value: unknown): PickedVocabularyPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > PAGE_MAX) return null;
  const items = value["items"].map(pickTerm);
  if (items.some((item) => item === null)) return null;
  const terms = items.filter((item): item is PickedTerm => item !== null);
  if (new Set(terms.map((term) => term.id)).size !== terms.length) return null;
  const next = value["next_cursor"];
  if (next !== undefined && cursorOf(next) === null) return null;
  return { items: terms, next: next === undefined ? null : (next as string) };
}

function pickChange(value: unknown): PickedChange | null {
  if (!isRecord(value)) return null;
  const action = oneOf(ACTIONS, value["action"]);
  const by = operatorName(value["by"]);
  if (
    action === null ||
    by === undefined ||
    !isVersion(value["version"]) ||
    !isNote(value["reason"]) ||
    !isInstant(value["at"])
  ) {
    return null;
  }
  return { version: value["version"], action, reason: value["reason"], by, at: value["at"] };
}

/** A term with its history, newest first, as the contract gives it; null for anything else: a change
 * after the term's own version, or two changes to one version, isn't a history Studio shows. */
export function pickTermDetail(value: unknown): PickedTermDetail | null {
  if (!isRecord(value) || !Array.isArray(value["changes"]) || value["changes"].length > CHANGES_MAX) return null;
  const term = pickTerm(value["term"]);
  if (term === null) return null;
  const changes = value["changes"].map(pickChange);
  if (changes.some((change) => change === null)) return null;
  const picked = changes.filter((change): change is PickedChange => change !== null);
  if (picked.some((change) => change.version > term.version)) return null;
  if (new Set(picked.map((change) => change.version)).size !== picked.length) return null;
  return { term, changes: picked };
}

// ─── The page's address ────────────────────────────────────────────────────────────────────────────

/** The kinds as the page's address names them (`?type=`), in French. */
const KIND_WORDS: Readonly<Record<VocabularyKind, string>> = {
  category: "categorie",
  attribute_value: "valeur",
  clarify: "clarifier",
};

export interface VocabularyFilters {
  readonly kind: VocabularyKind | null;
  /** The start of a phrase searched, as typed, trimmed. */
  readonly q: string | null;
}

/** The filters the address carries; anything Studio wouldn't send is no filter. */
export function filtersOf(params: Readonly<Record<string, string | string[] | undefined>>): VocabularyFilters {
  const type = params["type"];
  const kind = KINDS.find((choice) => KIND_WORDS[choice] === type) ?? null;
  const typed = params["recherche"];
  const q = typeof typed === "string" ? typed.trim() : "";
  return { kind, q: q === "" || q.length > SEARCH_MAX || NOT_IN_A_LINE.test(q) ? null : q };
}

/** The API's cursor as the address carries it (`?curseur=`), opaque to Studio, or null. */
export function cursorOf(value: unknown): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= CURSOR_MAX ? value : null;
}

/** Where a term was opened from: the list's filters and page, which its own address carries for the
 * way back (src/areas.ts `keeps`). */
export interface VocabularyPlace {
  readonly filters: VocabularyFilters;
  readonly cursor: string | null;
}

export const vocabularyPlaceOf = (
  params: Readonly<Record<string, string | string[] | undefined>>,
): VocabularyPlace => ({ filters: filtersOf(params), cursor: cursorOf(params["curseur"]) });

/** What an address says of the place. */
export const vocabularyPlaceQuery = ({ filters, cursor }: VocabularyPlace): readonly (readonly [string, string])[] => [
  ...(filters.q === null ? [] : [["recherche", filters.q] as const]),
  ...(filters.kind === null ? [] : [["type", KIND_WORDS[filters.kind]] as const]),
  ...(cursor === null ? [] : [["curseur", cursor] as const]),
];

const addressOf = (path: string, query: readonly (readonly [string, string])[]): string =>
  query.length === 0 ? path : `${path}?${new URLSearchParams(query.map(([name, value]) => [name, value])).toString()}`;

/** The list's address, with its filters and a page's cursor. */
export const vocabularyHref = (filters: VocabularyFilters, cursor: string | null = null): string =>
  addressOf("/catalogue/vocabulaire", vocabularyPlaceQuery({ filters, cursor }));

/** The API's path for the list, with the same filters. */
export function vocabularyPath(filters: VocabularyFilters, cursor: string | null = null): string {
  const params = new URLSearchParams();
  if (filters.kind !== null) params.set("kind", filters.kind);
  if (filters.q !== null) params.set("q", filters.q);
  if (cursor !== null) params.set("cursor", cursor);
  const query = params.toString();
  return query === "" ? "/v1/studio/ai/vocabulary" : `/v1/studio/ai/vocabulary?${query}`;
}

/** A term's id as an address names it, or null. */
export function termIdOf(value: unknown): string | null {
  return isId(value) ? value : null;
}

/** A term's page from where it was opened, saying what was just done to it; or its form. */
export const termHref = (
  id: string,
  place: VocabularyPlace | null = null,
  { below, done }: { readonly below?: "modifier"; readonly done?: "cree" | "enregistre" } = {},
): string =>
  addressOf(`/catalogue/vocabulaire/${encodeURIComponent(id)}${below === undefined ? "" : `/${below}`}`, [
    ...(place === null ? [] : vocabularyPlaceQuery(place)),
    ...(done === undefined ? [] : [[done, "1"] as const]),
  ]);
export const termPath = (id: string): string => `/v1/studio/ai/vocabulary/${encodeURIComponent(id)}`;

/** The kind's address word, for the kind filter's choices. */
export const kindParam = (kind: VocabularyKind): string => KIND_WORDS[kind];

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────

const KIND_KEYS: Readonly<Record<VocabularyKind, StringKey>> = {
  category: "vocabulary.kind.category",
  attribute_value: "vocabulary.kind.attribute_value",
  clarify: "vocabulary.kind.clarify",
};
const STATUS_KEYS: Readonly<Record<VocabularyStatus, StringKey>> = {
  active: "vocabulary.status.active",
  retired: "vocabulary.status.retired",
};
const ACTION_KEYS: Readonly<Record<VocabularyAction, StringKey>> = {
  created: "vocabulary.action.created",
  changed: "vocabulary.action.changed",
  retired: "vocabulary.action.retired",
};

export const kindWords = (kind: VocabularyKind): string => t(KIND_KEYS[kind]);
export const statusWords = (status: VocabularyStatus): string => t(STATUS_KEYS[status]);
export const actionWords = (action: VocabularyAction): string => t(ACTION_KEYS[action]);

const CHOICE = new Intl.ListFormat("fr", { type: "disjunction" });

/** What a term stands for, in the catalog's words: "Réfrigérateurs"; "Téléviseurs · Résolution : Full
 * HD"; "Téléphones ou Ordinateurs" for the choices a phrase is clarified between. */
export function catalogWords(term: PickedTerm): string {
  if (term.value !== null) {
    const category = term.categories[0]?.name ?? "";
    return t("vocabulary.valueWords", { category, label: term.value.label, display: term.value.display });
  }
  return CHOICE.format(term.categories.map((category) => category.name));
}

// ─── Retiring a term ───────────────────────────────────────────────────────────────────────────────

/** What the retirement's form holds. */
export interface RetireTyped {
  readonly reason: string;
}

/** The form's fields, as the browser sent them: anything that isn't text is empty. */
export function retireTypedOf(form: Readonly<Record<string, unknown>>): RetireTyped {
  const reason = form["reason"];
  return { reason: typeof reason === "string" ? reason : "" };
}

/** The contract's StudioVocabularyRetirement from what was typed, or null when it lacks a reason
 * (src/command.ts cleanReason: trimmed, 1 to 500 characters). */
export function retireBody(typed: RetireTyped): { readonly reason: string } | null {
  const reason = cleanReason(typed.reason);
  return reason === null ? null : { reason };
}
