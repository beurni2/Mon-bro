// S13's pages under Marchés (ai §17; cat §3.1, §13.3; T68; FQ94, FQ95): Usage IA, Recherches sans
// résultat and Catalogue et demande. What Studio keeps of the API's answers, each field checked and
// picked for the browser, so an answer the contract doesn't allow shows the page's unavailable state
// rather than a guess, and a field the contract adds later never reaches a page unread (T9); and the
// words for them. Every count is the API's (the web lane's Stage 2A plan, section 3: "Studio adds,
// divides or infers none", after T67): the usage reads row by row, as the API counts it, with no
// total of its own; only units change here (seconds to minutes, milliseconds to seconds,
// micro-dollars to US dollars), each exactly.
import { AI_MODES, AI_PROVIDERS, AI_ROLES, usd, type AiMode, type AiProvider, type AiRole } from "./ai.ts";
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

/** A provider's model name, as "@cf/ibm-granite/granite-4.0-h-micro" or "fake": printable, no space. */
const MODEL_NAME = /^[\x21-\x7E]{1,200}$/u;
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
  return rest === 0 ? `${whole(minutes)}${NBSP}min` : `${whole(minutes)}${NBSP}min ${String(rest)}${NBSP}s`;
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

export interface UsageRow {
  /** null: the catalog's indexing, which serves no buyer's or shop's mode (ADR-048). */
  readonly mode: AiMode | null;
  readonly role: AiRole;
  readonly provider: AiProvider;
  readonly model: string;
  readonly requests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly audioSeconds: number;
  readonly cacheHits: number;
  readonly errors: number;
  readonly policyRejects: number;
  readonly latencyMedianMs: number | null;
  readonly latencyP95Ms: number | null;
  readonly costMicros: number;
}

export interface UsageView {
  readonly period: UsagePeriod;
  readonly from: string;
  readonly to: string;
  /** Workers AI's rows first, by mode in ai §3's order, the indexing after, then by role; the test
   * adapter's after them all. */
  readonly rows: readonly UsageRow[];
  /** Rows there are, and every one is the test adapter's: no provider was called. */
  readonly testOnly: boolean;
  readonly serverTime: string;
}

function pickUsageRow(value: unknown): UsageRow | null {
  if (!isRecord(value)) return null;
  const mode = value["mode"] === undefined ? null : oneOf(AI_MODES, value["mode"]);
  const role = oneOf(AI_ROLES, value["role"]);
  const provider = oneOf(AI_PROVIDERS, value["provider"]);
  const {
    model,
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
  if ((value["mode"] !== undefined && mode === null) || role === null || provider === null) return null;
  if (typeof model !== "string" || !MODEL_NAME.test(model)) return null;
  const counts = [requests, inputTokens, outputTokens, audioSeconds, cacheHits, errors, policyRejects, costMicros];
  if (!counts.every(isWhole) || latencyMedianMs === undefined || latencyP95Ms === undefined) return null;
  // The test adapter calls no provider: the contract lists its use at no cost.
  if (provider === "fake" && costMicros !== 0) return null;
  return {
    mode,
    role,
    provider,
    model,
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

const modeRank = (mode: AiMode | null): number => (mode === null ? AI_MODES.length : AI_MODES.indexOf(mode));
const providerRank = (provider: AiProvider): number => (provider === "fake" ? 1 : 0);

/** The usage over the period asked, for the browser, each field checked (T9); null for an answer the
 * contract doesn't allow, one for another period than the page asked, or one that counts a mode,
 * role, provider and model twice. */
export function pickUsage(value: unknown, asked: UsagePeriod): UsageView | null {
  if (!isRecord(value) || !Array.isArray(value["rows"]) || value["rows"].length > MOST) return null;
  const { period, from, to, server_time: serverTime } = value;
  if (period !== asked || !isInstant(from) || !isInstant(to) || !isInstant(serverTime)) return null;
  const rows = (value["rows"] as readonly unknown[]).map(pickUsageRow);
  if (!rows.every((row) => row !== null)) return null;
  const keys = rows.map((row) => [row.mode ?? "", row.role, row.provider, row.model].join(" "));
  if (new Set(keys).size !== keys.length) return null;
  return {
    period: asked,
    from,
    to,
    rows: rows.toSorted(
      (a, b) =>
        providerRank(a.provider) - providerRank(b.provider) ||
        modeRank(a.mode) - modeRank(b.mode) ||
        AI_ROLES.indexOf(a.role) - AI_ROLES.indexOf(b.role) ||
        (a.model < b.model ? -1 : a.model > b.model ? 1 : 0),
    ),
    testOnly: rows.length > 0 && rows.every((row) => row.provider === "fake"),
    serverTime,
  };
}

/** A usage row's title: its mode's name, or the catalog's indexing, and its role, so two rows of one
 * mode read apart: "Trouve-moi ça · Transcription vocale". */
export const usageTitle = (row: UsageRow): string =>
  t("usage.ai.rowTitle", {
    mode: row.mode === null ? t("usage.ai.indexing") : t(`ai.mode.${row.mode}`),
    role: t(`ai.role.${row.role}`),
  });

/** A usage row's measures, as the card lists them, each with its words. */
export function usageMeasures(row: UsageRow): readonly { readonly label: StringKey; readonly value: string }[] {
  const latency = (ms: number | null) => (ms === null ? t("usage.ai.notMeasured") : latencyWords(ms));
  return [
    { label: "usage.ai.requests", value: whole(row.requests) },
    { label: "usage.ai.inputTokens", value: whole(row.inputTokens) },
    { label: "usage.ai.outputTokens", value: whole(row.outputTokens) },
    { label: "usage.ai.audio", value: durationWords(row.audioSeconds) },
    { label: "usage.ai.cacheHits", value: whole(row.cacheHits) },
    { label: "usage.ai.latencyMedian", value: latency(row.latencyMedianMs) },
    { label: "usage.ai.latencyP95", value: latency(row.latencyP95Ms) },
    { label: "usage.ai.errors", value: whole(row.errors) },
    { label: "usage.ai.policyRejects", value: whole(row.policyRejects) },
    { label: "usage.ai.cost", value: usd(row.costMicros) },
  ];
}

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
  const base = "/marches/recherches-sans-resultat";
  return cursor === null ? base : `${base}?${new URLSearchParams({ curseur: cursor }).toString()}`;
}

/** The API's path, with its cursor. */
export function unmetPath(cursor: string | null): string {
  const base = "/v1/studio/ai/unmet-searches";
  return cursor === null ? base : `${base}?${new URLSearchParams({ cursor }).toString()}`;
}

/** The catalog's editor, opened on a new family in the search's category, where there is one; the
 * founder decides there, and nothing is created from the search (cat §3.1). */
export function editorHref(item: UnmetItem): string {
  const base = "/catalogue/produits/nouvelle-famille";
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
