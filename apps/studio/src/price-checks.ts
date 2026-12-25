// S05's checks of the day's prices on Studio's server and in its pages (spec §19, §35; studio §8.5; FQ118 to
// FQ121; T2, T9, T72): the fields the list (S05 / Prix du jour, Contrôles faits) and one price
// (S05 / Contrôle de prix) show, picked from the contract's answers (listStudioPriceChecks,
// getStudioPriceCheck), each checked, so a field the contract adds later never reaches a page unread
// (T9); the choice of list an address carries; the 30 days' figure; and the result's body. Neither
// answer names another shop's price or a buyer. src/price-checks.test.ts tests it.
import { REASON_MAX } from "./command.ts";
import { isInstant } from "./instant.ts";
import { pickPack } from "./intents.ts";
import { t } from "./strings.ts";
import { DAYS, type OpeningHours } from "./verification.ts";

/** What was found at the counter (the contract's PriceCheckOutcome). */
export type Outcome = "honoured" | "different_amount" | "unavailable";
export const OUTCOMES: readonly Outcome[] = ["honoured", "different_amount", "unavailable"];

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;
const LIST_MAX = 100;
const HOURS_MAX = 50;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= LONG_TEXT;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}

/** A check's id as the contract writes them ("chk_wend_riz_25kg"), or null. */
export const checkIdOf = (value: unknown): string | null => (isId(value) ? value : null);
/** An outcome a form chose, or null. */
export const outcomeOf = (value: unknown): Outcome | null => oneOf(OUTCOMES, value);

// ---- What was drawn ----

/** The price drawn, and the shop it was confirmed by. */
export interface Drawn {
  readonly id: string;
  /** The exact product: "Riz parfumé Marque du Marché · sac de 25 kg". */
  readonly title: string;
  /** Its pack, when its title doesn't end on it. */
  readonly pack: string | null;
  readonly shop: string;
  readonly zone: string;
  readonly amountXof: number;
  readonly confirmedAt: string;
  readonly expiresAt: string;
}

/** Words compared whatever their spaces and capitals. */
const plain = (text: string): string => text.replace(/\s+/gu, " ").trim().toLocaleLowerCase("fr");

function pickDrawn(value: unknown): Drawn | null {
  if (!isRecord(value) || !isRecord(value["variant"]) || !isRecord(value["shop"])) return null;
  const { variant, shop } = value;
  const title = variant["title"];
  const pack = pickPack(variant["pack"]);
  const zone = isRecord(shop["zone"]) ? shop["zone"]["name"] : null;
  const { amount_xof: amount, confirmed_at: confirmedAt, expires_at: expiresAt } = value;
  if (
    !isId(value["id"]) ||
    !isText(title) ||
    pack === null ||
    !isText(shop["name"]) ||
    !isText(zone) ||
    !isCount(amount) ||
    amount < 1 ||
    !isInstant(confirmedAt) ||
    !isInstant(expiresAt)
  ) {
    return null;
  }
  return {
    id: value["id"],
    title,
    pack: title.split("·").some((part) => plain(part) === plain(pack)) ? null : pack,
    shop: shop["name"],
    zone,
    amountXof: amount,
    confirmedAt,
    expiresAt,
  };
}

// ---- The list ----

/** A line of the list: a price to check, or checked. */
export interface CheckLine extends Drawn {
  readonly outcome: Outcome | null;
  readonly recordedAt: string | null;
}

/** The checks of the last 30 days, of every zone (spec §35). */
export interface Figure {
  readonly honoured: number;
  readonly differentAmount: number;
  readonly unavailable: number;
}

export interface CheckPage extends Figure {
  readonly items: readonly CheckLine[];
  readonly next: string | null;
  readonly serverTime: string;
}

function pickLine(value: unknown): CheckLine | null {
  const drawn = pickDrawn(value);
  if (drawn === null || !isRecord(value)) return null;
  const outcome = optional(value["outcome"], outcomeOf);
  const recordedAt = optional(value["recorded_at"], (v) => (isInstant(v) ? v : null));
  // A result has its time, and a price still to check neither.
  if (outcome === undefined || recordedAt === undefined || (outcome === null) !== (recordedAt === null)) return null;
  return { ...drawn, outcome, recordedAt };
}

/** The list's page (StudioPriceCheckPage), or null when something in it isn't what Studio reads. A
 * price of the other list never stands in this one. */
export function pickCheckPage(value: unknown, list: List): CheckPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > LIST_MAX) return null;
  const items = value["items"].map(pickLine);
  const { honoured, different_amount: differentAmount, unavailable, server_time: serverTime } = value;
  const next = optional(value["next_cursor"], (v) =>
    typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
  );
  if (
    !items.every((item) => item !== null) ||
    !items.every((item) => (item.outcome === null) === (list === "to_check")) ||
    !isCount(honoured) ||
    !isCount(differentAmount) ||
    !isCount(unavailable) ||
    next === undefined ||
    !isInstant(serverTime)
  ) {
    return null;
  }
  return { items, honoured, differentAmount, unavailable, next, serverTime };
}

/** The 30 days' figure in words: the prices honoured of those there to compare, then the products
 * that weren't there, counted apart (spec §35); none of a kind nobody checked. */
export function figureLines({ honoured, differentAmount, unavailable }: Figure): readonly string[] {
  const compared = honoured + differentAmount;
  return [
    compared === 0
      ? null
      : compared === 1
        ? t("priceChecks.list.honouredOfOne", { honoured })
        : t("priceChecks.list.honoured", { honoured, compared }),
    unavailable === 0 ? null : t("priceChecks.list.unavailable", { count: unavailable }),
  ].filter((line) => line !== null);
}

/** The prices to check today, or those checked (the contract's `state`). */
export type List = "to_check" | "checked";

/** The list an address names (`?etat=faits`); anything else is the day's. */
export const listOf = (params: Readonly<Record<string, string | string[] | undefined>>): List =>
  params["etat"] === "faits" ? "checked" : "to_check";

/** The list as the address says it; "" for the day's, which it leaves out. */
export const listValue = (list: List): "" | "faits" => (list === "checked" ? "faits" : "");

export const CHECKS = "/assistance/marche/prix-du-jour";

function withQuery(path: string, list: List, cursor: string | null): string {
  const query = new URLSearchParams();
  if (list === "checked") query.set("etat", "faits");
  if (cursor !== null) query.set("curseur", cursor);
  return query.size === 0 ? path : `${path}?${query.toString()}`;
}

/** The list's address, and one of its pages. */
export const checksHref = (list: List, cursor: string | null = null): string => withQuery(CHECKS, list, cursor);

/** A price's address, carrying the list it was opened from, so its way back finds it as it was. */
export const checkHref = (id: string, list: List, cursor: string | null): string =>
  withQuery(`${CHECKS}/${encodeURIComponent(id)}`, list, cursor);

/** The contract's query for a list and a page. */
export function checksQuery(list: List, cursor: string | null): URLSearchParams {
  const query = new URLSearchParams({ state: list });
  if (cursor !== null) query.set("cursor", cursor);
  return query;
}

// ---- One price ----

/** The result recorded (StudioPriceCheckResult). */
export interface CheckResult {
  readonly outcome: Outcome;
  readonly note: string | null;
  /** Recording it took the price down. */
  readonly withdrawn: boolean;
  /** Who recorded it, when the account has a name. */
  readonly by: string | null;
  readonly recordedAt: string;
}

export interface PriceCheck extends Drawn {
  readonly address: string;
  readonly landmark: string | null;
  readonly hours: readonly OpeningHours[];
  /** The amount drawn is still the shop's last word on this price, within its 24 hours, whether buyers read it
   * just now or not. */
  readonly current: boolean;
  readonly result: CheckResult | null;
  readonly serverTime: string;
}

function pickHours(value: unknown): readonly OpeningHours[] | null {
  if (!Array.isArray(value) || value.length > HOURS_MAX) return null;
  const hours = value.map((period: unknown): OpeningHours | null => {
    if (!isRecord(period)) return null;
    const day = oneOf(DAYS, period["day"]);
    const { opens, closes } = period;
    return day !== null && typeof opens === "string" && typeof closes === "string" && TIME.test(opens)
      ? TIME.test(closes)
        ? { day, opens, closes }
        : null
      : null;
  });
  return hours.every((period) => period !== null) ? hours : null;
}

function pickResult(value: unknown): CheckResult | null {
  if (!isRecord(value) || !isRecord(value["by"])) return null;
  const outcome = outcomeOf(value["outcome"]);
  const note = optional(value["note"], (v) => (isText(v) ? v : null));
  const by = value["by"]["display_name"];
  const { price_withdrawn: withdrawn, recorded_at: recordedAt } = value;
  if (outcome === null || note === undefined || typeof withdrawn !== "boolean" || !isInstant(recordedAt)) return null;
  // A price honoured stays.
  if (withdrawn && outcome === "honoured") return null;
  return { outcome, note, withdrawn, by: isText(by) ? by : null, recordedAt };
}

/** One price (StudioPriceCheck), or null when a field isn't one Studio reads. */
export function pickCheck(value: unknown): PriceCheck | null {
  const drawn = pickDrawn(value);
  if (drawn === null || !isRecord(value) || !isRecord(value["place"])) return null;
  const { place, current, server_time: serverTime } = value;
  const landmark = optional(place["landmark"], (v) => (isText(v) ? v : null));
  const hours = pickHours(place["hours"]);
  const result = optional(value["result"], pickResult);
  if (
    !isText(place["address"]) ||
    landmark === undefined ||
    hours === null ||
    typeof current !== "boolean" ||
    result === undefined ||
    !isInstant(serverTime)
  ) {
    return null;
  }
  return { ...drawn, address: place["address"], landmark, hours, current, result, serverTime };
}

/** Whether the 24 hours of a price drawn have ended, by the server's clock (T1, T2). A check still on the
 * day's list then is of a price the shop has confirmed again since, at the same amount. */
export const isPast = (expiresAt: string, serverTime: string): boolean =>
  Date.parse(serverTime) >= Date.parse(expiresAt);

/**
 * Where a price with no result yet stands, by the server's clock (T1, T2). It's still the shop's, whether
 * buyers read it just now or not, so a result may take it down: `open` until the end of the 24 hours it was
 * drawn with, then `again`, since the shop confirmed the same amount since. It isn't any more: `expired` once
 * its 24 hours ended, `moved` when it was changed or taken down before. The result of a visit already made is
 * recorded in each.
 */
export type Standing = "open" | "again" | "expired" | "moved";

export function standingOf({ current, expiresAt, serverTime }: PriceCheck): Standing {
  const past = isPast(expiresAt, serverTime);
  return current ? (past ? "again" : "open") : past ? "expired" : "moved";
}

/** Whether the price drawn is still the shop's: a result other than honoured then takes it down. */
export const stillTheShops = (standing: Standing): boolean => standing === "open" || standing === "again";

/** "Prix respecté", "Prix différent" or "Produit indisponible". */
export const outcomeWords = (outcome: Outcome): string => t(`priceChecks.outcomes.${outcome}`);

// ---- The result's form ----

/** What the form holds. */
export interface Typed {
  readonly outcome: Outcome | null;
  readonly note: string;
}

/** A field the form still needs, or one too long. */
export type Missing = "outcome" | "note";

/** The result's body (the contract's PriceCheckRecord), its note trimmed and left out when empty, or
 * what the form lacks. */
export function resultBody({
  outcome,
  note,
}: Typed): { readonly body: { outcome: Outcome; note?: string } } | { readonly missing: readonly Missing[] } {
  const words = note.trim();
  const missing: Missing[] = [];
  if (outcome === null) missing.push("outcome");
  if (words.length > REASON_MAX) missing.push("note");
  if (outcome === null || missing.length > 0) return { missing };
  return { body: { outcome, ...(words === "" ? {} : { note: words }) } };
}
