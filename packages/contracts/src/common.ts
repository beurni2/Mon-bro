// The small schemas every part of the contract shares: ids, versions, instants, phone numbers,
// cursors and pages (spec §26, §28; docs/TECH-DESIGN.md sections 6 and 7).
//
// Primitives are factories, so each field carries its own description; objects and enums are
// named (registry.ts).
import Type, { type TObject, type TProperties, type TSchema } from "typebox";

import { named, opt } from "./registry.ts";

/** An opaque id: letters, digits, `_` and `-`, at most 64. Ids carry no meaning and are never guessed (T7). */
export const ID_PATTERN = "^[A-Za-z0-9_-]{1,64}$";

/**
 * The most zones one list names: Mes zones, those a search adds, those a read looks in (ADR-113). A buyer chooses as many
 * as their city has; this is the size of a request, above any city's zones, and the same everywhere, so what they save is
 * what every page reads.
 */
export const MOST_ZONES = 200;

export function id(description = "An opaque id.") {
  return Type.String({ pattern: ID_PATTERN, description });
}

/** A record's version, for `If-Match` (T54). */
export function version(description = "The record's version: send it back in `If-Match` to change the record.") {
  return Type.Integer({ minimum: 1, description });
}

/** A UTC instant, to the second or the millisecond, always with `Z`. The server's clock decides (T1). */
export function instant(description: string) {
  return Type.String({
    format: "date-time",
    pattern: "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$",
    description,
  });
}

/** The server's clock when it answered: countdowns run from it, never from the device's clock (T1). */
export function serverTime() {
  return instant(
    "The server's clock when it answered. Countdowns and expiries run from it, never from the device's clock (T1).",
  );
}

/** A Burkina Faso mobile number in E.164: +226 and eight digits. Only requests carry one (T13). */
export function phoneNumber(description = "A Burkina Faso number in E.164 form: +226 and eight digits.") {
  return Type.String({ pattern: "^\\+226[0-9]{8}$", description });
}

/** A phone number's last two digits, the only part an answer ever carries (T13). */
export function phoneSuffix(
  description = "The number's last two digits, the only part of it an answer carries (T13).",
) {
  return Type.String({ pattern: "^[0-9]{2}$", description });
}

/** The characters a one-line text never holds: controls (C0 and C1), line and paragraph separators,
 * and Unicode's bidirectional controls (marks, embeddings, overrides and isolates), which could
 * reorder what's shown around it. */
const NOT_IN_A_LINE = "\\u0000-\\u001f\\u007f-\\u009f\\u061c\\u200e\\u200f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069";
/** Nor at either end: any space, the Unicode ones named (db/migrations/0003's `\\s` follows its locale),
 * and the characters that show nothing (soft hyphen, zero-width ones, word joiner, invisible
 * operators, Hangul fillers, the blank Braille pattern), so a name can't be invisible. */
const NOT_AT_AN_END = `\\s${NOT_IN_A_LINE}\\u00a0\\u00ad\\u115f\\u1160\\u1680\\u180e\\u2000-\\u200d\\u2060-\\u2064\\u202f\\u205f\\u2800\\u3000\\u3164\\ufeff\\uffa0`;

/** A name or a label as typed, on one line: no space at either end and no control character
 * (a tab or a line break would break "<name> · <zone>" and a push's title), as
 * db/migrations/0003_identity_geography.sql's `app.is_display_text` checks again. */
export function displayText(maxLength: number, description: string) {
  return Type.String({
    minLength: 1,
    maxLength,
    pattern: `^[^${NOT_AT_AN_END}](?:[^${NOT_IN_A_LINE}]*[^${NOT_AT_AN_END}])?$`,
    description,
  });
}

/** A note or a reason as typed: line breaks allowed, no space at either end. */
export function noteText(maxLength: number, description: string) {
  return Type.String({ minLength: 1, maxLength, pattern: "^\\S(?:[\\s\\S]*\\S)?$", description });
}

/** An amount in whole F CFA, an integer, never a fraction (T32): at most a billion. */
export function amountXof(description: string, minimum = 0) {
  return Type.Integer({ minimum, maximum: 1_000_000_000, description: `${description} In whole F CFA.` });
}

/** The most money anything adds up to. */
export const MOST_XOF = 1_000_000_000_000;
/** What several orders come to together, which may be more than one may ever be. */
export function totalXof(description: string, minimum = 0) {
  return Type.Integer({ minimum, maximum: MOST_XOF, description: `${description} In whole F CFA.` });
}

/** A count of whole things, never negative. */
export function count(description: string) {
  return Type.Integer({ minimum: 0, description });
}

/** An opaque cursor from a page's `next_cursor`. It carries no time and means nothing to the client. */
export function cursor(description = "Opaque: pass the last page's `next_cursor` to read the next page.") {
  return Type.String({ minLength: 1, maxLength: 512, description });
}

/** The query every cursor-paged list takes (spec §28: a stable tiebreak behind the cursor). */
export const pageQuery = {
  cursor: opt(cursor()),
  limit: opt(Type.Integer({ minimum: 1, maximum: 100, default: 20, description: "Items per page: 20 unless asked." })),
};

/** A request body: it refuses fields it doesn't name. Answers stay open, so they may gain fields. */
export function input<T extends TProperties>(properties: T, options: { minProperties?: number } = {}): TObject<T> {
  return Type.Object(properties, { additionalProperties: false, ...options });
}

/** A page of a list: the items in a stable order, and the cursor of the next page when there is one. */
export function page<T extends TSchema>(name: string, description: string, item: T) {
  return named(
    name,
    description,
    Type.Object({
      items: Type.Array(item),
      next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    }),
  );
}

/** A cursor-paged list of timed items: `server_time` beside them, so every countdown runs from it (T1). */
export function timedPage<T extends TSchema>(name: string, description: string, item: T) {
  return named(
    name,
    description,
    Type.Object({
      items: Type.Array(item),
      next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
      server_time: serverTime(),
    }),
  );
}

export const LocalityRef = named(
  "LocalityRef",
  "A locality (a city or a town), by id and name.",
  Type.Object({ id: id(), name: Type.String({ description: 'As shown: "Ouagadougou".' }) }),
);

export const ZoneRef = named(
  "ZoneRef",
  "A zone of a locality, by id and name. A zone is where someone shops (T17).",
  Type.Object({ id: id(), name: Type.String({ description: 'As shown: "Gounghin".' }) }),
);

export const MerchantRef = named(
  "MerchantRef",
  "A merchant, by id and business name.",
  Type.Object({ id: id(), business_name: Type.String() }),
);

export const BranchRef = named(
  "BranchRef",
  'A physical branch, by id, name and zone: shown as "<name> · <zone>" ("Maison Awa · Gounghin"). Every priced item and every merchant action names one.',
  Type.Object({ id: id(), merchant_id: id(), name: Type.String(), zone: ZoneRef }),
);

export const VariantRef = named(
  "VariantRef",
  'A saleable variant of the shared catalog, by id and its full label: the exact product and pack ("Riz parfumé · Marque du Marché · sac de 25 kg").',
  Type.Object({ id: id(), label: Type.String() }),
);
