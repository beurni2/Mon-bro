// Espace Pro's words for what the contract names by code (strings/pro.json, vous): the roles and
// what they permit (FQ36: a word for each role that doesn't assume a gender, T47; handoff 2's D7),
// the verification's statuses and the Plans d'offre eligibility, kept apart (spec §18; FQ34), the
// items a verification asks for, and the opening hours as one line ("Lundi–samedi · 8 h–18 h",
// FQ29's hours; handoff 1's D3). A code the app doesn't know has no word: the guards refuse it with
// its answer (src/api/shapes.ts), so it never shows as another.
import type { MerchantBody } from "../api/shapes.ts";
import type { Day, Period } from "../api/pro.ts";
import { tp } from "../copy/index.ts";

export type Role = "owner" | "manager" | "sales_clerk" | "cashier" | "finance";
export type Capability =
  | "answer_requests"
  | "confirm_prices"
  | "publish_offers"
  | "adjust_stock"
  | "confirm_pickups"
  | "view_settlements"
  | "manage_branches"
  | "manage_staff";

const ROLES: readonly Role[] = ["owner", "manager", "sales_clerk", "cashier", "finance"];
export const CAPABILITIES: readonly Capability[] = [
  "answer_requests",
  "confirm_prices",
  "adjust_stock",
  "publish_offers",
  "confirm_pickups",
  "view_settlements",
  "manage_branches",
  "manage_staff",
];

const isRole = (value: string): value is Role => (ROLES as readonly string[]).includes(value);
const isCapability = (value: string): value is Capability => (CAPABILITIES as readonly string[]).includes(value);

/** A role's word; one the app doesn't know yet (a role added later) isn't named. */
export const roleWord = (role: string): string | null => (isRole(role) ? tp(`roles.${role}`) : null);

/** A branch's roles, "Responsable, Caisse", in the contract's order. */
export const rolesLine = (roles: readonly string[]): string =>
  ROLES.filter((role) => roles.includes(role))
    .map((role) => tp(`roles.${role}`))
    .join(", ");

/** The capabilities a branch grants, in F32's order, each in words. */
export const capabilityWords = (capabilities: readonly string[]): string[] =>
  CAPABILITIES.filter((one) => capabilities.includes(one)).map((one) => tp(`capabilities.${one}`));

/** Whether a branch's access lets its holder change the branch's fiche and see its public preview
 * (M20): `manage_branches` there, as the api lane's `branch.manage` asks (FQ35). */
export const mayManage = (access: { capabilities: readonly string[] } | null) =>
  access !== null && hasCapability(access.capabilities, "manage_branches");

export const hasCapability = (capabilities: readonly string[], capability: string) =>
  isCapability(capability) && capabilities.includes(capability);

export type VerificationStatus = MerchantBody["verification"]["status"];
export type Decided = Exclude<VerificationStatus, "draft">;
export type Eligibility = MerchantBody["campaign_eligibility"];
export type Item = MerchantBody["verification"]["requested_items"][number];
export type Activity = MerchantBody["verification"]["permitted_activities"][number];

export const statusWord = (status: Decided) => tp(`verification.status.${status}`);
export const itemWord = (item: Item) => tp(`verification.item.${item}`);
export const activityWord = (activity: Activity) => tp(`verification.activity.${activity}`);

/** The Plans d'offre's own state, never the verification's (spec §18): "Non éligibles" once the
 * verification is refused, whatever the eligibility says, since nothing can follow a refusal. */
export function plansState(status: VerificationStatus, eligibility: Eligibility) {
  if (status === "rejected") return "ineligible" as const;
  return eligibility.status;
}

/** What the Plans d'offre card says under its status: before the verification is decided, that it
 * comes first (F25), else the eligibility's own line. */
export function plansBody(status: VerificationStatus, eligibility: Eligibility): string {
  const state = plansState(status, eligibility);
  if (state === "not_started" && (status === "draft" || status === "needs_information"))
    return tp("verification.plansBody.waiting");
  return tp(`verification.plansBody.${state}`);
}

const DAYS: readonly Day[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
export const WEEK = DAYS;

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const dayWord = (day: Day) => capitalized(tp(`days.${day}`));

/** A time of the contract ("08:00") as FQ29 writes it: "8 h" on the hour, else "08:30". */
export function timeWord(time: string): string {
  const [hours = "", minutes = ""] = time.split(":");
  return minutes === "00" ? `${String(Number(hours))}\u00A0h` : `${hours}:${minutes}`;
}

/** What a person types for a time, read as the contract's "HH:MM": "8", "8 h", "8h30", "8 h 30",
 * "08:30", "8.30". Anything else is null. */
export function parseTime(text: string): string | null {
  const match = /^\s*(\d{1,2})\s*(?:(?:h|:|\.)\s*(\d{2})?)?\s*$/iu.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

const periodsOf = (hours: readonly Period[], day: Day) =>
  hours
    .filter((one) => one.day === day)
    .sort((a, b) => a.opens.localeCompare(b.opens))
    .map((one) => tp("hours.period", { opens: timeWord(one.opens), closes: timeWord(one.closes) }))
    .join(", ");

/** The week's hours in one line: the days with the same periods in a row, "Lundi–samedi · 8 h–18 h",
 * each run after the other ("Lundi–vendredi · 8 h–18 h ; samedi · 9 h–13 h"). No period: null. */
export function hoursLine(hours: readonly Period[]): string | null {
  const runs: { from: Day; to: Day; periods: string }[] = [];
  for (const day of DAYS) {
    const periods = periodsOf(hours, day);
    if (periods === "") continue;
    const last = runs.at(-1);
    if (last && last.periods === periods && DAYS.indexOf(last.to) === DAYS.indexOf(day) - 1) last.to = day;
    else runs.push({ from: day, to: day, periods });
  }
  if (runs.length === 0) return null;
  const line = runs
    .map(({ from, to, periods }) => {
      const days =
        from === to ? tp(`days.${from}`) : tp("hours.range", { from: tp(`days.${from}`), to: tp(`days.${to}`) });
      return tp("hours.run", { days, periods });
    })
    .join("\u00A0; ");
  return capitalized(line);
}

/** One period for each day chosen, as the editor gives them (M01's first form has one period a day). */
export const periodsFor = (days: readonly Day[], opens: string, closes: string): Period[] =>
  DAYS.filter((day) => days.includes(day)).map((day) => ({ day, opens, closes }));

/** What a one-line public text can't hold (the contract's `displayText`, `packages/contracts/src/common.ts`):
 * controls, line and paragraph separators and bidirectional controls inside it become a space, and
 * spaces and characters that show nothing at either end go (a soft hyphen or a zero-width space a
 * pasted text brings). So the only refusal left for a name or an address is the server's own rule,
 * a phone number in it. */
// The controls are what this removes (the contract's own list).
// eslint-disable-next-line no-control-regex
const NOT_IN_A_LINE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
const AT_AN_END =
  /^[\s\u00a0\u00ad\u115f\u1160\u1680\u180e\u2000-\u200d\u2060-\u2064\u202f\u205f\u2800\u3000\u3164\ufeff\uffa0]+|[\s\u00a0\u00ad\u115f\u1160\u1680\u180e\u2000-\u200d\u2060-\u2064\u202f\u205f\u2800\u3000\u3164\ufeff\uffa0]+$/g;
export const oneLine = (text: string): string => text.replace(NOT_IN_A_LINE, " ").replace(AT_AN_END, "");
