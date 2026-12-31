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

/** A capability in words: one line, or for `confirm_pickups` F20's three (handoff 2's D5: the
 * cashier's counter work, "Vérifier les codes de retrait", "Confirmer la remise des produits",
 * "Enregistrer les paiements au comptoir"; a line under FQ34). */
const wordsOf = (capability: Capability): string[] =>
  capability === "confirm_pickups"
    ? [tp("capabilities.pickupCodes"), tp("capabilities.pickupHandover"), tp("capabilities.pickupPayments")]
    : [tp(`capabilities.${capability}`)];

/** The capabilities a branch grants, in F32's order, each in words. */
export const capabilityWords = (capabilities: readonly string[]): string[] =>
  CAPABILITIES.filter((one) => capabilities.includes(one)).flatMap(wordsOf);

/** The contract's capabilities a grant doesn't give, in words (F44's "Droits non accordés"). */
export const notGrantedWords = (capabilities: readonly string[]): string[] =>
  CAPABILITIES.filter((one) => !capabilities.includes(one)).flatMap(wordsOf);

/** The roles an owner can invite someone to (the contract's `InvitableRole`), in F43's order. */
export const INVITABLE = ["manager", "sales_clerk", "cashier", "finance"] as const;
export type Invitable = (typeof INVITABLE)[number];

/** What a role lets its holder do, in one sentence under its choice (F43), from spec §18 and FQ35's
 * default; the grant's own capabilities, as the server resolves them, show once it exists (F44). */
export const roleLine = (role: Invitable) => tp(`staff.roleLine.${role}`);

/** A member as M21 names them: their name once they've accepted and have one, else their number's
 * last two digits ("+226 •• •• •• 27"), and what a screen reader says for it. */
export function memberName(member: { display_name?: string | undefined; phone_suffix: string }) {
  const name = member.display_name?.trim();
  if (name) return { text: name, spoken: name };
  return {
    text: tp("staff.number", { suffix: member.phone_suffix }),
    spoken: tp("staff.numberSpoken", { suffix: member.phone_suffix }),
  };
}

/** Whether a branch's access lets its holder change the branch's fiche and see its public preview
 * (M20): `manage_branches` there, as the api lane's `branch.manage` asks (FQ35). */
export const mayManage = (access: { capabilities: readonly string[] } | null) =>
  access !== null && hasCapability(access.capabilities, "manage_branches");

/** Whether a branch's access lets its holder see and manage the business's team (M21):
 * `manage_staff`, which only the owner holds (services/api/src/authz/capabilities.ts). */
export const mayManageStaff = (access: { capabilities: readonly string[] } | null) =>
  access !== null && hasCapability(access.capabilities, "manage_staff");

/** Whether a branch's access lets its holder confirm its prices (M08): `confirm_prices` there (T20). */
export const mayConfirmPrices = (access: { capabilities: readonly string[] } | null) =>
  access !== null && hasCapability(access.capabilities, "confirm_prices");

export const hasCapability = (capabilities: readonly string[], capability: string) =>
  isCapability(capability) && capabilities.includes(capability);

/** The tasks that name a catalog variant (spec §6, §9, §18; FQ41): whoever holds one at a branch may
 * register its products and propose a missing one, as the server's `catalog.propose` decides (the api
 * lane's `CATALOG_TASKS`, services/api/src/authz/decide.ts; tests/catalog.test.tsx checks the two lists
 * agree). A cashier or finance staff holds none. */
export const CATALOG_TASKS = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"] as const;

export type VerificationStatus = MerchantBody["verification"]["status"];
export type Decided = Exclude<VerificationStatus, "draft">;
export type Eligibility = MerchantBody["campaign_eligibility"];
export type Activity = MerchantBody["verification"]["permitted_activities"][number];

/** Where the file stands before the shop is approved, or after a decision against it: approved, Boutique is its menu and
 * says nothing of it (src/screens/ShopMenu.tsx, ADR-103). */
export type Standing = Exclude<Decided, "approved">;

export const statusWord = (status: Standing) => tp(`verification.status.${status}`);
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

/** The day's last minute, which is how a shop open until midnight is written: a period ends on the day
 * it starts (the contract's OpeningHours, `closes` after `opens`). */
const MIDNIGHT = "23:59";

/** What a person types for an opening: a time as `parseTime` reads it, or "minuit", the day's start. */
export const parseOpening = (text: string) => (/^\s*minuit\s*$/iu.test(text) ? "00:00" : parseTime(text));

/** What a person types for a closing: a time as `parseTime` reads it, or midnight, as "minuit", "0 h" or
 * "24 h". */
export function parseClosing(text: string): string | null {
  if (/^\s*(?:minuit|24\s*(?:(?:h|:|\.)\s*(?:00)?)?)\s*$/iu.test(text)) return MIDNIGHT;
  const time = parseTime(text);
  return time === "00:00" ? MIDNIGHT : time;
}

/** A closing that comes before its opening, in the small hours: the shop closes after midnight, which a
 * period can't say, so it's told to write midnight. */
export const closesAfterMidnight = (closes: string) => closes < "06:00";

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
