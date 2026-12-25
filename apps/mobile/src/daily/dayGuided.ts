// What B10 draws of a search in the buyer's own words, apart from its page so it's tested alone (Stage 3;
// ai §8.1, §12.2; T47, T67, T70; docs/plans/stage-3-app-price-guidance.md).
// - `dayFoundOf`: what the page lists and asks, from what's typed and what became of it.
// - `dayStepOf`: at most one thing asked, in the app's own words with the catalog's names and labels: the
//   values that wait for a tap, together, or one question that tells the packs found apart. A question the app
//   has no words for, or the catalog doesn't back, isn't asked: the packs found are listed, each brand and
//   size its own line, and never a word the session made up.
// - `guidedPacks`: the packs it found, as B10's own list has them or as the session does, whichever the server
//   read last, so no older amount hides a newer one; their prices end as every other line's (T1, T2).
import { dayPack, type DayPack } from "../api/daily.ts";
import type { DailyPriceAnswerBody, DailyPriceGuidanceBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { grouped } from "../pro/catalogWords.ts";
import { catalogQuestionOf, type Known } from "../pro/guided.ts";
import { findPacks } from "./dayWords.ts";
import type { DayGuideView } from "./useDayGuide.ts";

type Session = DailyPriceGuidanceBody;
type Size = NonNullable<Session["step"]["sizes"]>[number];

/** A choice of the question, or a value to remove: what's shown, and the tap it sends. */
export type DayTap = { id: string; label: string; answer: DailyPriceAnswerBody };
export type DayQuestion = {
  title: string;
  choices: DayTap[];
  /** A number to type, in place of choices. */
  number: { key: string; label: string; unit?: string | undefined } | null;
  /** « Je ne sais pas »: nothing is filtered by it, and it isn't asked again. */
  skip: DailyPriceAnswerBody | null;
};

export type DayStep =
  /** What was understood and waits for a tap, confirmed in one; each can be removed. */
  | { kind: "confirm"; values: DayTap[] }
  | { kind: "question"; question: DayQuestion }
  /** What its question is drawn from is being read. */
  | { kind: "reading" }
  | { kind: "packs" }
  /** Le Prix du Jour follows nothing like it. */
  | { kind: "none" }
  /** Nothing usable was understood. */
  | { kind: "lost" };

const NBSP = "\u00A0";

/** « 25 kg », « 0,75 L », « 1 000 g », as the catalog's titles write them. */
export function sizeWords({ value, unit }: Size): string {
  const [whole = "", part] = String(value).split(".");
  return `${grouped(Number(whole))}${part ? `,${part}` : ""}${NBSP}${unit === "l" ? "L" : unit}`;
}

const capital = (text: string) => `${text.charAt(0).toLocaleUpperCase("fr")}${text.slice(1)}`;

const waits = (one: { confirmation_required: boolean; source: string } | undefined) =>
  one !== undefined && (one.confirmation_required || one.source === "inferred");

/** Every value that waits for a tap, in the order a pack's title gives them. */
function waitingOf({ filters }: Session): DayTap[] {
  const { name, category, brand, grade, size } = filters;
  const clear = (field: "name" | "category" | "brand" | "grade" | "size"): DailyPriceAnswerBody => ({
    kind: "clear",
    field,
  });
  return [
    ...(category && waits(category)
      ? [{ id: "category", label: category.category.name, answer: clear("category") }]
      : []),
    ...(name && waits(name) ? [{ id: "name", label: capital(name.value), answer: clear("name") }] : []),
    ...(grade && waits(grade) ? [{ id: "grade", label: capital(grade.value), answer: clear("grade") }] : []),
    ...(brand && waits(brand) ? [{ id: "brand", label: brand.value, answer: clear("brand") }] : []),
    ...(size && waits(size) ? [{ id: "size", label: sizeWords(size.value), answer: clear("size") }] : []),
    ...filters.attributes.filter(waits).map(({ value }) => ({
      id: `attribute-${value.key}`,
      label: tb("daily.valueOf", { label: value.label, value: value.display }),
      answer: { kind: "clear" as const, field: "attribute" as const, key: value.key },
    })),
  ];
}

/** What the step's question is drawn from, read first: the catalog's categories, or the published schema of
 * the category understood. */
export const dayNeedsOf = ({
  step,
  filters,
}: Session): { kind: "categories" } | { kind: "schema"; of: string } | null =>
  step.question === "choose_category"
    ? { kind: "categories" }
    : (step.question === "choose_attribute" || step.question === "enter_attribute") && filters.category
      ? { kind: "schema", of: filters.category.category.id }
      : null;

/** The components a question is drawn with (ai §12.1's allowlist). */
const ASKS = ["choose_category", "choose_value", "enter_value"];

/** A category's question or an attribute's, in the catalog's own words, each choice with the tap it sends. */
function catalogAsks(step: Session["step"], known: Known): DayQuestion | null | undefined {
  const asked = catalogQuestionOf(step, known);
  if (!asked) return asked;
  if (asked.kind === "category")
    return {
      title: tb("guide.category"),
      choices: asked.options.map(({ id, name }) => ({
        id,
        label: name,
        answer: { kind: "category", category_id: id },
      })),
      number: null,
      skip: step.skippable ? { kind: "clear", field: "category" } : null,
    };
  const { key, label } = asked;
  return {
    title: tb("guide.attribute", { label }),
    choices:
      asked.kind === "number"
        ? []
        : asked.options === null
          ? [true, false].map((value) => ({
              id: String(value),
              label: tb(value ? "compose.yes" : "compose.no"),
              answer: { kind: "attribute", value: { type: "boolean", key, value } },
            }))
          : asked.options.map(({ value, label: shown }) => ({
              id: value,
              label: shown,
              answer: { kind: "attribute", value: { type: "choice", key, value } },
            })),
    number: asked.kind === "number" ? { key, label, unit: asked.unit } : null,
    skip: asked.skippable ? { kind: "unknown", key } : null,
  };
}

/** The question asked: null when the step asks none the app can draw, undefined while what it's drawn from
 * isn't read yet. */
function questionOf(session: Session, known: Known): DayQuestion | null | undefined {
  const { step } = session;
  if (!ASKS.includes(step.component)) return null;
  const asked = (
    field: "brand" | "grade" | "size",
    choices: DayTap[] | undefined,
  ): Omit<DayQuestion, "title"> | null =>
    choices && choices.length > 1
      ? { choices, number: null, skip: step.skippable ? { kind: "clear", field } : null }
      : null;
  switch (step.question) {
    case "choose_category":
    case "choose_attribute":
    case "enter_attribute":
      return catalogAsks(step, known);
    case "choose_brand": {
      const all = asked(
        "brand",
        step.names?.map((brand) => ({ id: brand, label: brand, answer: { kind: "brand", brand } })),
      );
      return all && { title: tb("daily.whichBrand"), ...all };
    }
    case "choose_grade": {
      const all = asked(
        "grade",
        step.names?.map((grade) => ({ id: grade, label: capital(grade), answer: { kind: "grade", grade } })),
      );
      return all && { title: tb("daily.whichGrade"), ...all };
    }
    case "choose_size": {
      const all = asked(
        "size",
        step.sizes?.map((size) => ({ id: sizeWords(size), label: sizeWords(size), answer: { kind: "size", size } })),
      );
      return all && { title: tb("daily.whichSize"), ...all };
    }
    default:
      return null;
  }
}

function dayStepOf(session: Session, known: Known): DayStep {
  const { component } = session.step;
  if (component === "no_match") return { kind: "none" };
  if (component === "confirm_values") {
    const values = waitingOf(session);
    if (values.length > 0) return { kind: "confirm", values };
  }
  const question = questionOf(session, known);
  if (question === undefined) return { kind: "reading" };
  if (question) return { kind: "question", question };
  return session.candidates.length > 0 && component !== "manual" ? { kind: "packs" } : { kind: "lost" };
}

/** What the phone's own list holds, and when the server read it. */
export type DayListed = { items: readonly DayPack[]; readAt: string };

/** A pack the session found, as the list has it; null when the list hasn't it, or was read before the session. */
const inList = ({ items, readAt }: DayListed, session: Session, id: string) =>
  Date.parse(session.server_time) > Date.parse(readAt) ? null : (items.find(({ entry }) => entry.id === id) ?? null);

/** The packs found, in the session's order. */
function guidedPacks(session: Session, list: DayListed): DayPack[] {
  const { candidates, step } = session;
  const named = step.component === "choose_product" ? (step.entry_ids ?? []) : [];
  const ordered = named.length
    ? named.flatMap((id) => candidates.filter((one) => one.variant.id === id))
    : [...candidates];
  return ordered.map((one) => inList(list, session, one.variant.id) ?? dayPack(one));
}

/** What B10 lists for what's typed and what became of it, and what it asks. */
export type DayFound = {
  packs: DayPack[];
  /** None in the size asked: these are the product's others. */
  otherFormats: boolean;
  /** Nothing to list: the product isn't followed, or not in the size asked, or the words couldn't be read. */
  missing: "notFollowed" | "notInSize" | "unclear" | null;
  /** Nothing on the phone has these words, and the server can read them, again if need be: « Rechercher ». */
  ask: boolean;
  step: DayStep | null;
};

/** `canAsk`: a signed-in buyer, connected, and words served. `unread`: these words went, and couldn't be
 * answered. The phone's own list first: a model reads the words only once nothing there has them, and only
 * when the buyer asks. */
export function dayFoundOf(
  list: DayListed,
  words: string,
  view: DayGuideView,
  { canAsk, unread, known }: { canAsk: boolean; unread: boolean; known: Known },
): DayFound {
  const found: DayFound = { packs: [], otherFormats: false, missing: null, ask: false, step: null };
  if (view.kind === "answered") {
    const step = dayStepOf(view.session, known);
    if (step.kind === "lost") return { ...found, step, missing: "unclear", ask: canAsk };
    if (step.kind !== "none") return { ...found, step, packs: guidedPacks(view.session, list) };
    const packs = otherSizes(view.session, list.items);
    if (packs.length > 0) return { ...found, step, packs, otherFormats: true };
    // Its other sizes may be followed under a title without these words: only the size asked is known not to be.
    return { ...found, step, missing: view.session.filters.size ? "notInSize" : "notFollowed" };
  }
  // A choice that didn't go leaves what was found.
  if (view.kind === "stopped") return view.session ? { ...found, packs: guidedPacks(view.session, list) } : found;
  if (view.kind === "waiting") return found;
  const { packs, otherFormats } = findPacks(list.items, words);
  if (packs.length > 0) return { ...found, packs, otherFormats };
  return { ...found, missing: unread ? "unclear" : canAsk ? null : "notFollowed", ask: canAsk };
}

const wordsOf = ({ name, grade, brand }: Session["filters"]) =>
  [name, grade, brand].flatMap((one) => (one ? [one.value] : [])).join(" ");

/** Nothing in the size asked: the product's other sizes, if it's followed in any (B10 / Format non suivi).
 * With a characteristic asked too, the size may not be what's missing: nothing is said of it. */
function otherSizes({ filters }: Session, items: readonly DayPack[]): DayPack[] {
  if (!filters.name || !filters.size || filters.attributes.length > 0) return [];
  return findPacks(items, wordsOf(filters)).packs;
}

/** The product as understood, for « Proposer ce produit »: its name, quality, brand and size, without the
 * rest of the sentence; what was typed otherwise. */
export const namedOr = ({ filters }: Session, words: string) =>
  filters.name ? [wordsOf(filters), ...(filters.size ? [sizeWords(filters.size.value)] : [])].join(" ") : words;

const sessionOf = (view: DayGuideView) => (view.kind === "answered" || view.kind === "stopped" ? view.session : null);

/** The packs found that are drawn as the session has them: their prices end too (T2). */
export function beyond(list: DayListed, view: DayGuideView): DayPack[] {
  const session = sessionOf(view);
  return (session?.candidates ?? []).flatMap((one) =>
    session && !inList(list, session, one.variant.id) ? [dayPack(one)] : [],
  );
}

/** When the session was read, if the list hasn't what it found, or not as it is now: the list is read again,
 * so its lines say the same once the search is left. 0 otherwise. */
export function changedAt(list: DayListed, view: DayGuideView): number {
  const same = (one: DayPack) => list.items.some((item) => JSON.stringify(item) === JSON.stringify(one));
  const session = sessionOf(view);
  return session && beyond(list, view).some((one) => !same(one)) ? Date.parse(session.server_time) : 0;
}
