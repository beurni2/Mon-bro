// What a shop said of its Plan d'offre in its own words, on M13's pages (Stage 6, slice 12; ai §10.1; T31, T67;
// docs/plans/stage-6-app-guided-terms.md):
// - `fillOf`, the fields its last sentence gives, written as the shop would type them. Every other field keeps what it
//   had: the server never learns what the pages hold. Nothing is judged here: what a plan may be stays the server's
//   check of the terms (src/pro/planForm.ts).
// - What was said without one value, or that a field can't hold, is never dropped in silence: it's `left`, for the shop
//   to write. A minimum of buyers has no field any more (ADR-098): the first page says that the plan has none.
// - `saidOn`, the line that says both, on each page until the shop has gone past it.
import type { CampaignGuidanceBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { grouped } from "./catalogWords.ts";
import { MOST_WARRANTY } from "./offerWords.ts";
import { isDay, NEW_PLAN, type PlanFields, type PlanPage, type PlanRow } from "./planForm.ts";
import { timeWord } from "./words.ts";

type Heard = CampaignGuidanceBody["heard"];
export type SaidField = Exclude<keyof Heard, "minimum">;
/** `minimum`: they asked for one. `seen`: the pages the shop has gone past since. */
export type PlanSaid = {
  filled: readonly SaidField[];
  left: readonly SaidField[];
  minimum: boolean;
  seen: readonly PlanPage[];
};

/** The pages' own order, which the line follows. */
const PAGE_OF: Record<SaidField, PlanPage> = {
  warranty_months: "pieces",
  places: "pieces",
  tiers: "prices",
  upfront: "prices",
  deposit_xof: "prices",
  closes_on: "publish",
  closes_time: "publish",
  pickup_from: "publish",
  pickup_until: "publish",
};
const FIELDS = Object.keys(PAGE_OF) as SaidField[];

/** What the fields take (src/screens/PlanEditor.tsx): five digits of pieces, nine of francs. */
const MOST_COUNT = 99_999;
const MOST_FRANCS = 999_999_999;
/** The most prices a draft keeps (src/pro/planDrafts.ts). */
const MOST_ROWS = 10;

const countOf = (value: number, most = MOST_COUNT) => (value <= most ? String(value) : null);
/** « 15 000 », with the space a keyboard types. */
const francsOf = (value: number) => (value <= MOST_FRANCS ? grouped(value).replace(/\s/gu, " ") : null);

/** The prices said, with those of the page they join: all of them when there are two or more and the first is from one
 * piece, else each in place of the one already there for its number of pieces. The plan's first price is the one said from
 * one piece, « au début »; or from the `minimum` the shop asked for, where it had its first price start; or, while the
 * page has none, the one that holds there. Null when the page can't hold one. */
function rowsOf(tiers: NonNullable<Heard["tiers"]>, rows: readonly PlanRow[], minimum: number): PlanRow[] | null {
  const said = tiers.flatMap(({ from, unit_xof }) => {
    const pieces = from < 1 ? null : countOf(from);
    const price = francsOf(unit_xof);
    return pieces === null || price === null ? [] : [{ from: pieces, price }];
  });
  if (said.length < tiers.length) return null;
  const typed = rows[0]?.price ?? "";
  const highest =
    said.find((one) => one.from === "1") ??
    said.find((one) => Number(one.from) === minimum) ??
    (typed === "" ? said.filter((one) => Number(one.from) < minimum).at(-1) : undefined);
  const lower = said.filter((one) => one !== highest);
  const whole = said.length > 1 && said[0]?.from === "1";
  const kept = whole
    ? []
    : rows
        .slice(1)
        .filter(
          (row) => (row.from !== "" || row.price !== "") && !said.some((one) => Number(one.from) === Number(row.from)),
        );
  // A price whose number of pieces isn't written yet stays last.
  const place = ({ from }: PlanRow) => (from === "" ? Number.MAX_SAFE_INTEGER : Number(from));
  const all = [
    { from: "", price: highest?.price ?? typed },
    ...[...kept, ...lower].sort((one, other) => place(one) - place(other)),
  ];
  while (all.length < NEW_PLAN.rows.length) all.push({ from: "", price: "" });
  return all.length <= MOST_ROWS ? all : null;
}

/** `gone`: the fields these words emptied, which earlier ones may have filled. */
export type PlanFill = { patch: Partial<PlanFields>; said: PlanSaid; gone: readonly SaidField[] };

/** « Prix de départ » names the price nobody pays (ADR-087), and the words never fill it. */
const STARTING = /prix\s+de\s+d[ée]part/iu;

/** The fields to write for what was heard, beside those the pages hold, and what there is to say of it. `words`: what the
 * shop wrote. When they name the starting price, one of the prices heard may be that one: they're left for the shop to
 * write, never taken for what a buyer pays. */
export function fillOf(
  session: Pick<CampaignGuidanceBody, "heard" | "unsure">,
  fields: PlanFields,
  words = "",
): PlanFill {
  const { tiers: prices, ...others } = session.heard;
  const mixed = prices !== undefined && STARTING.test(words.normalize("NFC"));
  const heard: Heard = mixed ? others : session.heard;
  const unsure = mixed ? [...session.unsure, "tiers" as const] : session.unsure;
  const patch: Partial<PlanFields> = {};
  const filled = new Set<SaidField>();
  // Everything is paid now: no deposit stays behind, and its field isn't there to write one in.
  const gone: SaidField[] = heard.upfront === "full" ? ["deposit_xof"] : [];
  /** `value` null: the field can't hold what was said. */
  const write = <V>(field: SaidField, value: V | null, put: (value: V) => void) => {
    if (value === null) return;
    put(value);
    filled.add(field);
  };
  const { places, minimum, warranty_months, tiers, upfront, deposit_xof, closes_on, closes_time } = heard;
  if (places !== undefined) write("places", countOf(places), (typed) => (patch.places = typed));
  if (warranty_months !== undefined)
    write("warranty_months", countOf(warranty_months, MOST_WARRANTY), (typed) => (patch.warranty = typed));
  if (tiers !== undefined) write("tiers", rowsOf(tiers, fields.rows, minimum ?? 1), (rows) => (patch.rows = rows));
  if (upfront !== undefined)
    write("upfront", upfront, (chosen) => {
      patch.upfront = chosen;
      if (chosen === "full") patch.deposit = "";
    });
  // Its field is there only for a deposit.
  if (deposit_xof !== undefined && (upfront ?? fields.upfront) === "deposit")
    write("deposit_xof", francsOf(deposit_xof), (typed) => (patch.deposit = typed));
  // The days to collect already chosen stay as they are: one the new end leaves out of bounds is still shown on its page,
  // and the server's check says so on it.
  if (closes_on !== undefined) write("closes_on", isDay(closes_on) ? closes_on : null, (day) => (patch.endDay = day));
  if (closes_time !== undefined) write("closes_time", timeWord(closes_time), (typed) => (patch.endTime = typed));
  // Asked once the end has its day.
  const ends = (patch.endDay ?? fields.endDay) !== "";
  const dayOf = (day: string) => (ends && isDay(day) ? day : null);
  if (heard.pickup_from !== undefined)
    write("pickup_from", dayOf(heard.pickup_from), (day) => (patch.pickupFrom = day));
  if (heard.pickup_until !== undefined)
    write("pickup_until", dayOf(heard.pickup_until), (day) => (patch.pickupUntil = day));
  const spoken = (field: SaidField) => !gone.includes(field) && (heard[field] !== undefined || unsure.includes(field));
  return {
    patch,
    gone,
    said: {
      filled: FIELDS.filter((field) => filled.has(field)),
      left: FIELDS.filter((field) => spoken(field) && !filled.has(field)),
      minimum: minimum !== undefined || unsure.includes("minimum"),
      seen: [],
    },
  };
}

const listed = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : tp("plans.said.and", { list: names.slice(0, -1).join(", "), last: names.at(-1) ?? "" });

/** The fields by name: a deposit says what's paid now, and both days to collect are one thing. */
function named(fields: readonly SaidField[]): string {
  const days = fields.includes("pickup_from") && fields.includes("pickup_until");
  const names = fields.flatMap((field) => {
    if (field === "upfront" && fields.includes("deposit_xof")) return [];
    if (days && field === "pickup_from") return [];
    return [tp(days && field === "pickup_until" ? "plans.said.pickup" : `plans.said.fields.${field}`)];
  });
  return listed(names);
}

/** What the last words say, with what earlier ones did on the pages the shop hasn't gone past yet: that is still to check,
 * unless the last words speak of it or emptied it. */
export function joinSaid(before: PlanSaid | null, { said: last, gone }: Pick<PlanFill, "said" | "gone">): PlanSaid {
  const spoken = [...last.filled, ...last.left, ...gone];
  const still = (field: SaidField) => !before?.seen.includes(PAGE_OF[field]) && !spoken.includes(field);
  const join = (which: "filled" | "left") =>
    FIELDS.filter((field) => last[which].includes(field) || (before?.[which].includes(field) && still(field)));
  const minimum = last.minimum || (before?.minimum === true && !before.seen.includes("pieces"));
  return { filled: join("filled"), left: join("left"), minimum, seen: [] };
}

/** What a page says of the shop's words, or null: the first of all of them, each other page of its own fields. */
export function saidOn(said: PlanSaid | null, page: PlanPage): string | null {
  if (!said || said.seen.includes(page)) return null;
  const mine = (field: SaidField) => page === "pieces" || PAGE_OF[field] === page;
  const filled = said.filled.filter(mine);
  const left = said.left.filter(mine);
  const lines = [
    ...(filled.length > 0 ? [tp("plans.said.filled", { list: named(filled) })] : []),
    ...(left.length > 0 ? [tp("plans.said.left", { list: named(left) })] : []),
    ...(said.minimum && page === "pieces" ? [tp("plans.said.noMinimum")] : []),
  ];
  return lines.length > 0 ? lines.join(" ") : null;
}
