// S13's pages (ai §17; cat §3.1, §13.3; T68; FQ94, FQ95): Usage IA, Recherches sans
// résultat and Catalogue et demande. What Studio keeps of the API's answers, each field checked and
// picked for the browser, so an answer the contract doesn't allow shows the page's unavailable state
// rather than a guess, and a field the contract adds later never reaches a page unread (T9); and the
// words for them. Every count is the API's (the web lane's Stage 2A plan, section 3: "Studio adds,
// divides or infers none", after T67): the usage's total, modes and models are the API's, and
// only units change here (seconds to minutes, milliseconds to seconds, hundredths of a percent to a
// percent, micro-dollars to US dollars), each exactly.
import {
  AI_MODES,
  AI_PROVIDERS,
  AI_ROLES,
  MODEL_NAME,
  share,
  usd,
  type AiMode,
  type AiProvider,
  type AiRole,
} from "./ai.ts";
import { isDay, isInstant } from "./instant.ts";
import { t, type StringKey } from "./strings.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";

/** The API's periods (AiUsagePeriod), in the order the period's choice lists them. */
export const PERIODS = ["today", "last_7_days", "this_month", "last_month"] as const;
export type UsagePeriod = (typeof PERIODS)[number];

/** The period a page opens on: the month so far, as the budget counts it. */
export const DEFAULT_PERIOD: UsagePeriod = "this_month";

/** The period an address asks for (`?periode=last_month`); anything else is the default. */
export function periodOf(value: string | string[] | undefined): UsagePeriod {
  return PERIODS.find((period) => period === value) ?? DEFAULT_PERIOD;
}

export const periodWords = (period: UsagePeriod): string => t(`usage.period.${period}`);

/** The contract's ids (ID_PATTERN): letters, digits, "_" and "-", at most 64. */
const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const CURSOR_MAX = 512;
/** The most rows or items Studio reads from one answer: a longer one is refused, not cut. */
const MOST = 200;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isWhole = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const oneOf = <T extends string>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass, else undefined refuses the answer. */
function optional<T>(value: unknown, pass: (value: unknown) => value is T): T | null | undefined {
  if (value === undefined) return null;
  return pass(value) ? value : undefined;
}

/** A whole number with its thousands apart, as T48 writes amounts: "248 000". */
export function whole(count: number): string {
  if (!isWhole(count)) throw new RangeError(`A count is a whole, non-negative number: got ${String(count)}`);
  return String(count).replace(/\B(?=(?:\d{3})+$)/gu, NNBSP);
}

/** Speech transcribed, from the API's whole seconds, exactly: "41 min", "1 min 15 s", "45 s". */
export function durationWords(seconds: number): string {
  if (!isWhole(seconds)) throw new RangeError(`A duration is a whole number of seconds: got ${String(seconds)}`);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${String(rest)}${NBSP}s`;
  // One figure: "1 min 15 s" never breaks between its parts.
  return rest === 0 ? `${whole(minutes)}${NBSP}min` : `${whole(minutes)}${NBSP}min${NBSP}${String(rest)}${NBSP}s`;
}

/** A latency, from the API's whole milliseconds, exactly, in whole numbers only: "120 ms" under a
 * second, "2,4 s" and "1 200,05 s" from one. */
export function latencyWords(ms: number): string {
  if (!isWhole(ms)) throw new RangeError(`A latency is a whole number of milliseconds: got ${String(ms)}`);
  if (ms < 1000) return `${String(ms)}${NBSP}ms`;
  const fraction = String(ms % 1000)
    .padStart(3, "0")
    .replace(/0+$/u, "");
  return `${whole(Math.floor(ms / 1000))}${fraction === "" ? "" : `,${fraction}`}${NBSP}s`;
}

const MONTH_NAME = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" });

/** A day the API gives as "2026-12-16", in branch time, which is UTC: "16 décembre 2026", "1er
 * décembre 2026", as the domain's dates write the first of a month (T4). */
export function dayWords(day: string): string {
  if (!isDay(day)) throw new RangeError("Not a day, as the API gives one: 2026-12-16");
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const name = MONTH_NAME.format(new Date(Date.UTC(year, month - 1, 1)));
  return `${date === 1 ? "1er" : String(date)}${NBSP}${name}${NBSP}${String(year)}`;
}

// ─── Usage IA (StudioAiUsage) ────────────────────────────────────────────────────────────────────

/** One set of figures, as the API counts them for the whole period, a mode, a model or the test
 * adapter: Studio shows each as given and works none out (T67). */
export interface UsageFigures {
  readonly requests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly audioSeconds: number;
  readonly cacheHits: number;
  readonly errors: number;
  readonly policyRejects: number;
  /** null: no call counted. */
  readonly latencyMedianMs: number | null;
  readonly latencyP95Ms: number | null;
  readonly costMicros: number;
}

/** The cache's share in hundredths of a percent, as the API gives it; null where it doesn't apply
 * (no language model's call nor cache answer to count). */
type Shared = { readonly cacheShare: number | null };

export interface ModeUsage extends UsageFigures, Shared {
  /** null: the catalog's indexing, which serves no buyer's or shop's mode (ADR-048). */
  readonly mode: AiMode | null;
}

export interface ModelUsage extends UsageFigures, Shared {
  readonly role: AiRole;
  readonly provider: AiProvider;
  readonly model: string;
}

export interface UsageView {
  readonly period: UsagePeriod;
  readonly from: string;
  readonly to: string;
  /** The live providers' use, the test adapter's apart. */
  readonly total: UsageFigures & Shared;
  /** In the API's order: AiMode's, then the catalog's indexing. */
  readonly byMode: readonly ModeUsage[];
  /** In the API's order: by role, then provider and model. */
  readonly byModel: readonly ModelUsage[];
  /** The test adapter's use, at no cost; null when it wasn't used. */
  readonly testAdapter: UsageFigures | null;
  readonly serverTime: string;
}

function pickFigures(value: unknown): UsageFigures | null {
  if (!isRecord(value)) return null;
  const {
    requests,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    audio_seconds: audioSeconds,
    cache_hits: cacheHits,
    errors,
    policy_rejects: policyRejects,
    cost_usd_micros: costMicros,
  } = value;
  const latencyMedianMs = optional(value["latency_median_ms"], isWhole);
  const latencyP95Ms = optional(value["latency_p95_ms"], isWhole);
  const counts = [requests, inputTokens, outputTokens, audioSeconds, cacheHits, errors, policyRejects, costMicros];
  if (!counts.every(isWhole) || latencyMedianMs === undefined || latencyP95Ms === undefined) return null;
  return {
    requests: requests as number,
    inputTokens: inputTokens as number,
    outputTokens: outputTokens as number,
    audioSeconds: audioSeconds as number,
    cacheHits: cacheHits as number,
    errors: errors as number,
    policyRejects: policyRejects as number,
    latencyMedianMs,
    latencyP95Ms,
    costMicros: costMicros as number,
  };
}

const isShare = (value: unknown): value is number => isWhole(value) && value <= 10_000;

/** Figures with their cache share (null where the API gives none); null for an answer the contract
 * doesn't allow, a share out of range among them. */
function pickShared(value: unknown): (UsageFigures & Shared) | null {
  const figures = pickFigures(value);
  if (figures === null || !isRecord(value)) return null;
  const cacheShare = optional(value["cache_share_basis_points"], isShare);
  return cacheShare === undefined ? null : { ...figures, cacheShare };
}

function pickModeUsage(value: unknown): ModeUsage | null {
  const shared = pickShared(value);
  if (shared === null || !isRecord(value)) return null;
  const mode = value["mode"] === undefined ? null : oneOf(AI_MODES, value["mode"]);
  if (value["mode"] !== undefined && mode === null) return null;
  return { mode, ...shared };
}

function pickModelUsage(value: unknown): ModelUsage | null {
  const shared = pickShared(value);
  if (shared === null || !isRecord(value)) return null;
  const role = oneOf(AI_ROLES, value["role"]);
  const provider = oneOf(AI_PROVIDERS, value["provider"]);
  const model = value["model"];
  // A live model: the test adapter's use is `test_adapter`'s alone.
  if (role === null || provider === null || provider === "fake") return null;
  if (typeof model !== "string" || !MODEL_NAME.test(model)) return null;
  return { role, provider, model, ...shared };
}

/** The usage over the period asked, for the browser, each field checked (T9); null for an answer the
 * contract doesn't allow, one for another period than the page asked, one that names a mode or a
 * model twice, one with calls counted but no mode or model to show them by, or one where the test
 * adapter costs something. Modes and models in the contract's order, whatever order they came in.
 * The rows, which the tables by mode and by model already count, stay on Studio's server. */
export function pickUsage(value: unknown, asked: UsagePeriod): UsageView | null {
  if (!isRecord(value) || !Array.isArray(value["by_mode"]) || !Array.isArray(value["by_model"])) return null;
  const { period, from, to, server_time: serverTime } = value;
  if (period !== asked || !isInstant(from) || !isInstant(to) || !isInstant(serverTime)) return null;
  // As instants, not strings: "…T00:00:00Z" sorts after "…T00:00:00.250Z".
  if (Date.parse(from) > Date.parse(to)) return null;
  const total = pickShared(value["total"]);
  const byModeIn = value["by_mode"] as readonly unknown[];
  const byModelIn = value["by_model"] as readonly unknown[];
  if (total === null || byModeIn.length > AI_MODES.length + 1 || byModelIn.length > MOST) return null;
  const byMode = byModeIn.map(pickModeUsage);
  const byModel = byModelIn.map(pickModelUsage);
  if (!byMode.every((item) => item !== null) || !byModel.every((item) => item !== null)) return null;
  if (new Set(byMode.map((item) => item.mode)).size !== byMode.length) return null;
  const models = byModel.map((item) => [item.role, item.provider, item.model].join(" "));
  if (new Set(models).size !== models.length) return null;
  // Calls counted with no mode or model to show them by: the answer doesn't hold together.
  if (total.requests > 0 && (byMode.length === 0 || byModel.length === 0)) return null;
  const testAdapter = value["test_adapter"] === undefined ? null : pickFigures(value["test_adapter"]);
  // The test adapter calls no provider: the contract lists its use at no cost.
  if (value["test_adapter"] !== undefined && (testAdapter === null || testAdapter.costMicros !== 0)) return null;
  return {
    period: asked,
    from,
    to,
    total,
    byMode: [...byMode].sort((a, b) => modeRank(a.mode) - modeRank(b.mode)),
    byModel: [...byModel].sort(byRoleProviderModel),
    testAdapter,
    serverTime,
  };
}

/** AiMode's order, then the catalog's indexing (the contract's `by_mode`). */
const modeRank = (mode: AiMode | null): number => (mode === null ? AI_MODES.length : AI_MODES.indexOf(mode));

/** By role, then provider, then model (the contract's `by_model`). */
function byRoleProviderModel(a: ModelUsage, b: ModelUsage): number {
  return (
    AI_ROLES.indexOf(a.role) - AI_ROLES.indexOf(b.role) ||
    AI_PROVIDERS.indexOf(a.provider) - AI_PROVIDERS.indexOf(b.provider) ||
    (a.model < b.model ? -1 : a.model > b.model ? 1 : 0)
  );
}

/** Whether the period counts anything at all, from the API's own figures: a call or a cache answer
 * on a live provider, or the test adapter's use. */
export const usedAny = (view: UsageView): boolean =>
  view.total.requests > 0 || view.total.cacheHits > 0 || view.testAdapter !== null;

/** The period's days ("Du 1er au 30 novembre 2026"; F11 writes "1–30 novembre 2026"), from its
 * start included to its end excluded, in branch time, which is UTC: the last day is the one before
 * `to`'s instant. A single day is that day alone. */
export function periodDays(from: string, to: string): string {
  const last = new Date(Math.max(Date.parse(from), Date.parse(to) - 1)).toISOString().slice(0, 10);
  const first = from.slice(0, 10);
  if (first === last) return dayWords(first);
  const [fy, fm, fd] = first.split("-") as [string, string, string];
  const [ly, lm] = last.split("-") as [string, string, string];
  const start =
    fy !== ly
      ? dayWords(first)
      : fm !== lm
        ? dayWords(first).replace(new RegExp(`${NBSP}${fy}$`, "u"), "")
        : Number(fd) === 1
          ? "1er"
          : String(Number(fd));
  return t("usage.ai.days", { first: start, last: dayWords(last) });
}

/** A cache share, from the API's hundredths of a percent, exactly: "31,05 %", "48 %"; "Sans objet"
 * where it doesn't apply. */
export function shareWords(basisPoints: number | null): string {
  if (basisPoints === null) return t("usage.ai.notApplicable");
  if (!isShare(basisPoints))
    throw new RangeError(`A share is 0 to 10 000 hundredths of a percent: got ${String(basisPoints)}`);
  return share(basisPoints);
}

/** A mode's name, or the catalog's indexing. */
export const usageModeWords = (mode: AiMode | null): string =>
  mode === null ? t("usage.ai.indexing") : t(`ai.mode.${mode}`);

export type MeasureKey =
  | "requests"
  | "inputTokens"
  | "outputTokens"
  | "audio"
  | "cache"
  | "latencyMedian"
  | "latencyP95"
  | "errors"
  | "policyRejects"
  | "cost";

/** F11's measures, in its order. */
export const MEASURES: readonly MeasureKey[] = [
  "requests",
  "inputTokens",
  "outputTokens",
  "audio",
  "cache",
  "latencyMedian",
  "latencyP95",
  "errors",
  "policyRejects",
  "cost",
];

/** One measure of a set of figures, in words; the cache's share where the API gives one (the test
 * adapter's figures have none: its answers from the cache are counted instead). */
export function measureWords(key: MeasureKey, figures: UsageFigures & Partial<Shared>): string {
  const latency = (ms: number | null) => (ms === null ? t("usage.ai.notMeasured") : latencyWords(ms));
  switch (key) {
    case "requests":
      return whole(figures.requests);
    case "inputTokens":
      return whole(figures.inputTokens);
    case "outputTokens":
      return whole(figures.outputTokens);
    case "audio":
      return durationWords(figures.audioSeconds);
    case "cache":
      return figures.cacheShare === undefined
        ? counted("cacheHits", figures.cacheHits)
        : shareWords(figures.cacheShare);
    case "latencyMedian":
      return latency(figures.latencyMedianMs);
    case "latencyP95":
      return latency(figures.latencyP95Ms);
    case "errors":
      return whole(figures.errors);
    case "policyRejects":
      return whole(figures.policyRejects);
    case "cost":
      return usd(figures.costMicros);
  }
}

type Counted = "requests" | "inputTokens" | "outputTokens" | "errors" | "rejects" | "cacheHits";

/** A count with its noun, singular for 0 and 1 as French writes them: "1 requête", "1 240 requêtes". */
export const counted = (noun: Counted, count: number): string =>
  t(`usage.ai.count.${noun}.${count <= 1 ? "one" : "other"}`, { count: whole(count) });

/** F11's summary of the whole period, the test adapter's apart, in three lines. */
export function summaryWords(total: UsageFigures & Shared): {
  readonly head: string;
  readonly line: string;
  readonly counts: string;
} {
  return {
    head: t("usage.ai.summaryHead", { requests: counted("requests", total.requests), cost: usd(total.costMicros) }),
    // Within a sentence, "sans objet" and "non mesurée" in lower case.
    line: t("usage.ai.summaryLine", {
      cache: total.cacheShare === null ? t("usage.ai.notApplicableInline") : shareWords(total.cacheShare),
      median: total.latencyMedianMs === null ? t("usage.ai.notMeasuredInline") : latencyWords(total.latencyMedianMs),
      p95: total.latencyP95Ms === null ? t("usage.ai.notMeasuredInline") : latencyWords(total.latencyP95Ms),
    }),
    counts: t("usage.ai.summaryCounts", {
      input: counted("inputTokens", total.inputTokens),
      output: counted("outputTokens", total.outputTokens),
      audio: durationWords(total.audioSeconds),
      errors: counted("errors", total.errors),
      rejects: counted("rejects", total.policyRejects),
    }),
  };
}

export const measureLabel = (key: MeasureKey): StringKey => `usage.ai.measure.${key}`;

// ─── Recherches sans résultat (StudioUnmetSearchPage) ────────────────────────────────────────────

export interface UnmetItem {
  readonly category: { readonly id: string; readonly name: string } | null;
  readonly term: string;
  readonly searches: number;
  readonly lastSearchedOn: string;
}

export interface UnmetPage {
  readonly items: readonly UnmetItem[];
  readonly next: string | null;
  readonly serverTime: string;
}

function pickCategory(value: unknown): { readonly id: string; readonly name: string } | null {
  if (!isRecord(value)) return null;
  const { id, name } = value;
  if (typeof id !== "string" || !ID.test(id) || typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed.length === 0 || trimmed.length > 200 ? null : { id, name: trimmed };
}

/** FQ94: the API takes digits, and anything like a phone number, an email address or another contact
 * detail, out of a term. Studio checks it again (T13, T68): a term with a digit, an "@", a link or a
 * character that hides or reorders text (a control, a bidirectional mark) refuses the answer. */
const NOT_IN_A_TERM = /[\p{Nd}@\p{Cc}\p{Cf}]|https?:|www\./iu;

function pickUnmet(value: unknown): UnmetItem | null {
  if (!isRecord(value)) return null;
  const { term, searches, last_searched_on: lastSearchedOn } = value;
  const category = value["category"] === undefined ? null : pickCategory(value["category"]);
  if (value["category"] !== undefined && category === null) return null;
  if (typeof term !== "string" || term.trim().length === 0 || term.length > 80) return null;
  if (NOT_IN_A_TERM.test(term)) return null;
  if (!isWhole(searches) || !isDay(lastSearchedOn)) return null;
  return { category, term: term.trim(), searches, lastSearchedOn };
}

const isCursor = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= CURSOR_MAX;

/** A page of unmet searches, in the API's order (by count, then the latest, then the term), each
 * field checked (T9); null for an answer the contract doesn't allow, or with a term twice in one
 * category. */
export function pickUnmetPage(value: unknown): UnmetPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"]) || value["items"].length > MOST) return null;
  const items = (value["items"] as readonly unknown[]).map(pickUnmet);
  const next = optional(value["next_cursor"], isCursor);
  const serverTime = value["server_time"];
  if (!items.every((item) => item !== null) || next === undefined || !isInstant(serverTime)) return null;
  const keys = items.map((item) => `${item.category?.id ?? ""} ${item.term}`);
  if (new Set(keys).size !== keys.length) return null;
  return { items, next, serverTime };
}

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
export const cursorOf = (value: string | string[] | undefined): string | null => (isCursor(value) ? value : null);

/** The page's address, with its cursor. */
export function unmetHref(cursor: string | null = null): string {
  const base = "/catalogue/recherches-sans-resultat";
  return cursor === null ? base : `${base}?${new URLSearchParams({ curseur: cursor }).toString()}`;
}

/** The API's path, with its cursor. */
export function unmetPath(cursor: string | null): string {
  const base = "/v1/studio/ai/unmet-searches";
  return cursor === null ? base : `${base}?${new URLSearchParams({ cursor }).toString()}`;
}

/** Where a product is added, opened on the search's category when it has one: a variant of a family
 * already there, or a new family. The founder decides there, and nothing is created from the search
 * (cat §3.1). */
export function editorHref(item: UnmetItem): string {
  const base = "/catalogue/produits/nouveau";
  return item.category === null ? base : `${base}?${new URLSearchParams({ categorie: item.category.id }).toString()}`;
}

// ─── Catalogue et demande (StudioCatalogMeasures) ────────────────────────────────────────────────

export interface MeasuresView {
  readonly period: UsagePeriod;
  readonly publishedEntries: number;
  readonly registeredEntries: number;
  readonly selectionSessions: number;
  readonly selectionCompleted: number;
  readonly unmetSearches: number;
  readonly submissionsOpen: number;
  readonly oldestSubmissionAt: string | null;
  readonly duplicatesMerged: number;
  readonly irrelevantReports: number;
  readonly eligibilityDenials: number;
  readonly serverTime: string;
}

/** cat §13.3's measures over the period asked, each field checked (T9); null for an answer the
 * contract doesn't allow, one for another period than the page asked, or one with more sessions
 * completed than started. */
export function pickMeasures(value: unknown, asked: UsagePeriod): MeasuresView | null {
  if (!isRecord(value) || value["period"] !== asked || !isInstant(value["server_time"])) return null;
  const oldest = optional(value["oldest_submission_at"], isInstant);
  const fields = {
    publishedEntries: value["published_entries"],
    registeredEntries: value["registered_entries"],
    selectionSessions: value["selection_sessions"],
    selectionCompleted: value["selection_completed"],
    unmetSearches: value["unmet_searches"],
    submissionsOpen: value["submissions_open"],
    duplicatesMerged: value["duplicates_merged"],
    irrelevantReports: value["irrelevant_reports"],
    eligibilityDenials: value["eligibility_denials"],
  };
  if (!Object.values(fields).every(isWhole) || oldest === undefined) return null;
  if ((fields.selectionCompleted as number) > (fields.selectionSessions as number)) return null;
  return {
    period: asked,
    ...(fields as { readonly [K in keyof typeof fields]: number }),
    // The oldest waiting submission, only while one waits.
    oldestSubmissionAt: fields.submissionsOpen === 0 ? null : oldest,
    serverTime: value["server_time"],
  };
}
