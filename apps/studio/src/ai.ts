// S14's AI pages and S01's line (ai §12.1, §15.3, §17; FQ59, FQ63, FQ95, FQ98): what Studio keeps
// of the API's answers, each field checked and picked for the browser, so an answer the contract
// doesn't allow shows the page's unavailable state rather than a guess, and a field the contract adds
// later never reaches a page unread (T9); and the words for them. Costs are the provider's, in US
// dollars, from the API's whole micro-dollars (FQ95): to the cent below, so a running month never
// reads as its limit before it is; "moins de 0,01 $ US" above zero and under a cent; never converted
// to F CFA. Shares, thresholds and times are the API's (T1, T67): Studio adds or divides nothing
// here; that the test adapter answers is read from the providers.
import type { AiModelsBody, AiSpendingBody } from "./api.ts";
import { t, type StringKey } from "./strings.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";

/** The three roles in ai §2.2's order: interpreting words, embedding, transcribing. */
export const AI_ROLES = ["language", "embedding", "speech"] as const;
export type AiRole = AiModelsBody["models"][number]["role"];
export type AiProvider = AiModelsBody["models"][number]["provider"];
export type AiMode = AiModelsBody["prompts"][number]["mode"];
export type AiThreshold = AiSpendingBody["thresholds"][number]["threshold"];

/** The providers (FQ59): the test adapter, then Cloudflare's Workers AI. */
export const AI_PROVIDERS = ["fake", "cloudflare_workers_ai"] as const;

/** The thresholds' shares of the month's limit (FQ63, FQ98). */
const AI_THRESHOLDS = [50, 80, 100] as const;

/** Stage 2A's modes in ai §3's order: Trouve-moi ça's, then Mes produits', then the private offer's. */
export const AI_MODES = ["individual_search", "merchant_product_selection", "merchant_private_offer"] as const;

type Assert<T extends true> = T;
/** Every role and mode the contract names has its words here: one it adds fails typecheck. */
export type EveryRoleNamed = Assert<[AiRole] extends [(typeof AI_ROLES)[number]] ? true : false>;
export type EveryModeNamed = Assert<[AiMode] extends [(typeof AI_MODES)[number]] ? true : false>;
export type EveryProviderNamed = Assert<[AiProvider] extends [(typeof AI_PROVIDERS)[number]] ? true : false>;
export type EveryThresholdKnown = Assert<[AiThreshold] extends [(typeof AI_THRESHOLDS)[number]] ? true : false>;

const MONTH_PATTERN = /^[0-9]{4}-(?:0[1-9]|1[0-2])$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
/** A provider's model name, as "@cf/ibm-granite/granite-4.0-h-micro" or "fake": printable, no space. */
const MODEL_NAME = /^[\x21-\x7E]{1,200}$/u;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isMonth = (value: unknown): value is string => typeof value === "string" && MONTH_PATTERN.test(value);
/** A whole, non-negative number the page can count exactly: micro-dollars, basis points. */
const isWhole = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isVersion = (value: unknown): value is number => isWhole(value) && value >= 1;
const oneOf = <T extends string | number>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional instant: absent is null; present, it must be one, else the answer is refused. */
const optionalInstant = (value: unknown): string | null | undefined =>
  value === undefined ? null : isInstant(value) ? value : undefined;
/** Every row's key once: one active model per role, one prompt per mode, each threshold once. */
const distinct = (keys: readonly (string | number)[]): boolean => new Set(keys).size === keys.length;

/** A whole number of micro-dollars in US dollars, to the cent below, as FQ95 says: "25,00 $ US". */
export function usd(micros: number): string {
  if (!isWhole(micros)) {
    throw new RangeError(`A cost is a whole, non-negative number of micro-dollars: got ${String(micros)}`);
  }
  if (micros > 0 && micros < 10_000) return t("ai.usd.underCent", { amount: usd(10_000) });
  // Whole cents in whole numbers, so no float decides one, and a part of a cent never shows as one:
  // US$24.9999 spent of US$25 reads "24,99 $ US", not the limit itself, while the AI still runs.
  const cents = (micros - (micros % 10_000)) / 10_000;
  const dollars = String(Math.floor(cents / 100)).replace(/\B(?=(?:\d{3})+$)/gu, NNBSP);
  const rest = String(cents % 100).padStart(2, "0");
  return `${dollars},${rest}${NBSP}$${NBSP}US`;
}

// The figure from Intl, its groups by a narrow no-break space; the sign after one too, as T48 sets
// a unit, whatever the runtime's own percent pattern puts there.
const FIGURE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** The API's share in hundredths of a percent, in French: 4 700 is "47 %", 12 is "0,12 %". */
export function share(basisPoints: number): string {
  if (!isWhole(basisPoints)) {
    throw new RangeError(`A share is a whole, non-negative number of basis points: got ${String(basisPoints)}`);
  }
  return `${FIGURE.format(basisPoints / 100).replace(/[\s\u00A0]/gu, NNBSP)}${NNBSP}%`;
}

/** A threshold as a percentage: "80 %". */
export const thresholdWords = (threshold: AiThreshold): string => `${String(threshold)}${NNBSP}%`;

const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/** The API's month, "2026-12", as "décembre 2026" (in UTC, as the API counts it). */
export function monthWords(month: string): string {
  if (!MONTH_PATTERN.test(month)) throw new RangeError(`Not a month: ${month}`);
  return MONTH.format(new Date(`${month}-01T00:00:00Z`));
}

export interface ModelRow {
  readonly role: AiRole;
  readonly provider: AiProvider;
  readonly model: string;
  readonly since: string;
}

export interface PromptRow {
  readonly mode: AiMode;
  readonly promptVersion: number;
  readonly responseVersion: number;
  readonly since: string;
}

export interface ModelsView {
  readonly models: readonly ModelRow[];
  readonly prompts: readonly PromptRow[];
  /** Some role answers through the test adapter: no provider is called and nothing is spent. */
  readonly testAdapter: boolean;
  readonly serverTime: string;
}

function pickModel(value: unknown): ModelRow | null {
  if (!isRecord(value)) return null;
  const role = oneOf(AI_ROLES, value["role"]);
  const provider = oneOf(AI_PROVIDERS, value["provider"]);
  const { model, since } = value;
  if (role === null || provider === null || typeof model !== "string" || !MODEL_NAME.test(model)) return null;
  return isInstant(since) ? { role, provider, model, since } : null;
}

function pickPrompt(value: unknown): PromptRow | null {
  if (!isRecord(value)) return null;
  const mode = oneOf(AI_MODES, value["mode"]);
  const { prompt_version: promptVersion, response_version: responseVersion, since } = value;
  if (mode === null || !isVersion(promptVersion) || !isVersion(responseVersion) || !isInstant(since)) return null;
  return { mode, promptVersion, responseVersion, since };
}

/** The models and prompt versions for the browser, each field checked (T9), in ai §2.2's and §3's
 * order; null for an answer the contract doesn't allow, or with a role or a mode twice. */
export function pickModels(value: unknown): ModelsView | null {
  if (!isRecord(value) || !Array.isArray(value["models"]) || !Array.isArray(value["prompts"])) return null;
  if (!isInstant(value["server_time"])) return null;
  const models = (value["models"] as readonly unknown[]).map(pickModel);
  const prompts = (value["prompts"] as readonly unknown[]).map(pickPrompt);
  if (!models.every((row) => row !== null) || !prompts.every((row) => row !== null)) return null;
  if (!distinct(models.map((row) => row.role)) || !distinct(prompts.map((row) => row.mode))) return null;
  return {
    models: models.toSorted((a, b) => AI_ROLES.indexOf(a.role) - AI_ROLES.indexOf(b.role)),
    prompts: prompts.toSorted((a, b) => AI_MODES.indexOf(a.mode) - AI_MODES.indexOf(b.mode)),
    testAdapter: models.some((row) => row.provider === "fake"),
    serverTime: value["server_time"],
  };
}

export interface SpendingView {
  readonly month: string;
  readonly limitMicros: number;
  readonly spentMicros: number;
  readonly usedBasisPoints: number;
  readonly thresholds: readonly { readonly threshold: AiThreshold; readonly crossedAt: string | null }[];
  readonly stopped: boolean;
  readonly stoppedAt: string | null;
  readonly resumesAt: string;
  readonly serverTime: string;
}

function pickThreshold(value: unknown): SpendingView["thresholds"][number] | null {
  if (!isRecord(value)) return null;
  const threshold = oneOf(AI_THRESHOLDS, value["threshold"]);
  const crossedAt = optionalInstant(value["crossed_at"]);
  return threshold === null || crossedAt === undefined ? null : { threshold, crossedAt };
}

/** The month's spending for the browser, each field checked (T9), its three thresholds from the
 * lowest; null for an answer the contract doesn't allow. */
export function pickSpending(value: unknown): SpendingView | null {
  if (!isRecord(value) || !Array.isArray(value["thresholds"])) return null;
  const {
    month,
    limit_usd_micros: limitMicros,
    spent_usd_micros: spentMicros,
    used_basis_points: usedBasisPoints,
    stopped,
    resumes_at: resumesAt,
    server_time: serverTime,
  } = value;
  const stoppedAt = optionalInstant(value["stopped_at"]);
  const thresholds = (value["thresholds"] as readonly unknown[]).map(pickThreshold);
  if (!isMonth(month) || !isWhole(limitMicros) || !isWhole(spentMicros) || !isWhole(usedBasisPoints)) return null;
  if (typeof stopped !== "boolean" || stoppedAt === undefined || !isInstant(resumesAt) || !isInstant(serverTime)) {
    return null;
  }
  if (thresholds.length !== AI_THRESHOLDS.length || !thresholds.every((row) => row !== null)) return null;
  if (!distinct(thresholds.map((row) => row.threshold))) return null;
  return {
    month,
    limitMicros,
    spentMicros,
    usedBasisPoints,
    thresholds: thresholds.toSorted((a, b) => a.threshold - b.threshold),
    stopped,
    // When it stopped, only once it has.
    stoppedAt: stopped ? stoppedAt : null,
    resumesAt,
    serverTime,
  };
}

/** The highest threshold crossed this month while inference still runs, for S14's warning (FQ98:
 * each crossing with its time); null before the first, and once stopped, which says more. */
export function lastCrossed(
  view: SpendingView,
): { readonly threshold: AiThreshold; readonly crossedAt: string } | null {
  if (view.stopped) return null;
  const crossed = view.thresholds.flatMap(({ threshold, crossedAt }) =>
    crossedAt === null ? [] : [{ threshold, crossedAt }],
  );
  return crossed.at(-1) ?? null;
}

/** S01's line once a threshold is crossed (FQ98): its words, and whether inference stopped; null
 * with no line, and for a line the contract doesn't allow, so the overview shows without it. */
export function spendingLine(value: unknown): {
  readonly title: string;
  readonly body: StringKey;
  readonly stopped: boolean;
} | null {
  if (!isRecord(value) || !isMonth(value["month"]) || typeof value["stopped"] !== "boolean") return null;
  const threshold = oneOf(AI_THRESHOLDS, value["threshold"]);
  if (threshold === null) return null;
  const month = monthWords(value["month"]);
  if (value["stopped"])
    return { title: t("ai.line.stoppedTitle", { month }), body: "ai.line.stoppedBody", stopped: true };
  return {
    title: t("ai.line.crossedTitle", { month, threshold: thresholdWords(threshold) }),
    // At 100 %, the line doesn't say again what happens at 100 %.
    body: threshold === 100 ? "ai.line.reachedBody" : "ai.line.crossedBody",
    stopped: false,
  };
}

export const roleWords = (role: AiRole): string => t(`ai.role.${role}`);
export const providerWords = (provider: AiProvider): string => t(`ai.provider.${provider}`);
export const modeWords = (mode: AiMode): string => t(`ai.mode.${mode}`);
