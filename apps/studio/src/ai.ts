// S14's AI pages and S01's line (ai §12.1, §15.3, §17; FQ59, FQ63, FQ95, FQ98): what Studio keeps
// of the API's answers, picked field by field for the browser (T9), and the words for them.
// Costs are the provider's, in US dollars, from the API's whole micro-dollars (FQ95): rounded to
// the cent, "moins de 0,01 $ US" above zero and under a cent, never converted to F CFA. Shares,
// thresholds and times are the API's (T1, T67): Studio adds, divides or infers nothing here.
import type { AiModelsBody, AiSpendingBody, OverviewBody } from "./api.ts";
import { t, type StringKey } from "./strings.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";

/** The three roles in ai §2.2's order: interpreting words, embedding, transcribing. */
export const AI_ROLES = ["language", "embedding", "speech"] as const;
export type AiRole = AiModelsBody["models"][number]["role"];
export type AiProvider = AiModelsBody["models"][number]["provider"];
export type AiMode = AiModelsBody["prompts"][number]["mode"];
export type AiThreshold = AiSpendingBody["thresholds"][number]["threshold"];

/** Stage 2A's modes in ai §3's order: Trouve-moi ça's, then Mes produits', then the private offer's. */
export const AI_MODES = ["individual_search", "merchant_product_selection", "merchant_private_offer"] as const;

type Assert<T extends true> = T;
/** Every role and mode the contract names has its words here: one it adds fails typecheck. */
export type EveryRoleNamed = Assert<[AiRole] extends [(typeof AI_ROLES)[number]] ? true : false>;
export type EveryModeNamed = Assert<[AiMode] extends [(typeof AI_MODES)[number]] ? true : false>;

/** A whole number of micro-dollars in US dollars to the cent, as FQ95 says: "25,00 $ US". */
export function usd(micros: number): string {
  if (!Number.isSafeInteger(micros) || micros < 0) {
    throw new RangeError(`A cost is a whole, non-negative number of micro-dollars: got ${String(micros)}`);
  }
  if (micros > 0 && micros < 10_000) return t("ai.usd.underCent", { amount: usd(10_000) });
  // Half a cent and above rounds up, in whole numbers, so no float decides a cent.
  const cents = Math.floor((micros + 5_000) / 10_000);
  const dollars = String(Math.floor(cents / 100)).replace(/\B(?=(?:\d{3})+$)/gu, NNBSP);
  const rest = String(cents % 100).padStart(2, "0");
  return `${dollars},${rest}${NBSP}$${NBSP}US`;
}

// The figure from Intl, its groups by a narrow no-break space; the sign after one too, as T48 sets
// a unit, whatever the runtime's own percent pattern puts there.
const FIGURE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** The API's share in hundredths of a percent, in French: 4 700 is "47 %", 12 is "0,12 %". */
export function share(basisPoints: number): string {
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0) {
    throw new RangeError(`A share is a whole, non-negative number of basis points: got ${String(basisPoints)}`);
  }
  return `${FIGURE.format(basisPoints / 100).replace(/[\s\u00A0]/gu, NNBSP)}${NNBSP}%`;
}

/** A threshold as a percentage: "80 %". */
export const thresholdWords = (threshold: AiThreshold): string => `${String(threshold)}${NNBSP}%`;

const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/** The API's month, "2026-12", as "décembre 2026" (in UTC, as the API counts it). */
export function monthWords(month: string): string {
  if (!/^[0-9]{4}-(?:0[1-9]|1[0-2])$/u.test(month)) throw new RangeError(`Not a month: ${month}`);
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

/** The models and prompt versions for the browser, field by field (T9), in ai §2.2's and §3's order. */
export function pickModels(body: AiModelsBody): ModelsView {
  const models = body.models
    .map(({ role, provider, model, since }) => ({ role, provider, model, since }))
    .sort((a, b) => AI_ROLES.indexOf(a.role) - AI_ROLES.indexOf(b.role));
  const prompts = body.prompts
    .map(({ mode, prompt_version, response_version, since }) => ({
      mode,
      promptVersion: prompt_version,
      responseVersion: response_version,
      since,
    }))
    .sort((a, b) => AI_MODES.indexOf(a.mode) - AI_MODES.indexOf(b.mode));
  return {
    models,
    prompts,
    testAdapter: models.some((row) => row.provider === "fake"),
    serverTime: body.server_time,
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

/** The month's spending for the browser, field by field (T9), its thresholds from the lowest. */
export function pickSpending(body: AiSpendingBody): SpendingView {
  return {
    month: body.month,
    limitMicros: body.limit_usd_micros,
    spentMicros: body.spent_usd_micros,
    usedBasisPoints: body.used_basis_points,
    thresholds: body.thresholds
      .map(({ threshold, crossed_at }) => ({ threshold, crossedAt: crossed_at ?? null }))
      .sort((a, b) => a.threshold - b.threshold),
    stopped: body.stopped,
    stoppedAt: body.stopped_at ?? null,
    resumesAt: body.resumes_at,
    serverTime: body.server_time,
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

export type SpendingLine = NonNullable<OverviewBody["ai_spending"]>;

/** S01's line once a threshold is crossed (FQ98): its words and pictogram; null with no line. */
export function spendingLine(line: SpendingLine | undefined): {
  readonly title: string;
  readonly body: StringKey;
  readonly icon: "warning" | "lock";
} | null {
  if (line === undefined) return null;
  const month = monthWords(line.month);
  return line.stopped
    ? { title: t("ai.line.stoppedTitle", { month }), body: "ai.line.stoppedBody", icon: "lock" }
    : {
        title: t("ai.line.crossedTitle", { month, threshold: thresholdWords(line.threshold) }),
        body: "ai.line.crossedBody",
        icon: "warning",
      };
}

export const roleWords = (role: AiRole): string => t(`ai.role.${role}`);
export const providerWords = (provider: AiProvider): string => t(`ai.provider.${provider}`);
export const modeWords = (mode: AiMode): string => t(`ai.mode.${mode}`);
