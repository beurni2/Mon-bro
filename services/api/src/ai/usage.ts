// S13's AI overview (the contract's getStudioAiUsage; ai §17; cat §13.3; FQ95; T1, T68;
// docs/plans/stage-2a-studio-ai.md section 2): a period's bounds from the server's clock, and a group of
// migration 0037's usage rows as the contract's figures. Africa/Ouagadougou's time is UTC, so a day and a
// month start at 00:00 UTC.

export type UsagePeriod = "today" | "last_7_days" | "this_month" | "last_month";

/** A period's bounds in epoch microseconds: from `fromUs` included up to `toUs` excluded. */
export interface PeriodBounds {
  readonly fromUs: bigint;
  readonly toUs: bigint;
}

const microsOf = (ms: number): bigint => BigInt(ms) * 1000n;

/**
 * The period at `nowUs`, the server's time: today from its 00:00; the last 7 days from 00:00 six days ago;
 * this month from its first instant; each up to `nowUs`; last month, whole, up to this month's first instant.
 */
export function periodBounds(period: UsagePeriod, nowUs: bigint): PeriodBounds {
  const at = new Date(Number(nowUs / 1000n));
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth();
  const day = at.getUTCDate();
  switch (period) {
    case "today":
      return { fromUs: microsOf(Date.UTC(year, month, day)), toUs: nowUs };
    case "last_7_days":
      return { fromUs: microsOf(Date.UTC(year, month, day - 6)), toUs: nowUs };
    case "this_month":
      return { fromUs: microsOf(Date.UTC(year, month, 1)), toUs: nowUs };
    case "last_month":
      return { fromUs: microsOf(Date.UTC(year, month - 1, 1)), toUs: microsOf(Date.UTC(year, month, 1)) };
  }
}

/** One group of usage rows as the database sums it: each figure as text, since a sum may pass 2³¹. */
export interface UsageSums {
  readonly requests: string;
  readonly input_tokens: string;
  readonly output_tokens: string;
  readonly audio_ms: string;
  readonly cache_hits: string;
  readonly errors: string;
  readonly policy_rejects: string;
  readonly latency_median_ms: string | null;
  readonly latency_p95_ms: string | null;
  readonly cost_usd_micros: string;
  readonly language_calls: string;
  readonly language_hits: string;
}

/** The contract's figures, without the cache's share. */
export interface UsageFigures {
  readonly requests: number;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly audio_seconds: number;
  readonly cache_hits: number;
  readonly errors: number;
  readonly policy_rejects: number;
  readonly latency_median_ms?: number;
  readonly latency_p95_ms?: number;
  readonly cost_usd_micros: number;
}

const whole = (text: string): number => {
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("ai: a usage figure isn't a whole number");
  return n;
};

/**
 * The contract's figures of a group: its sums as whole numbers, the speech summed in milliseconds then
 * rounded down to the second (a failed transcription's recording too, as its cost counts it), each latency
 * only where the group counts a call.
 */
export function figuresOf(sums: UsageSums): UsageFigures {
  const median = sums.latency_median_ms;
  const p95 = sums.latency_p95_ms;
  return {
    requests: whole(sums.requests),
    input_tokens: whole(sums.input_tokens),
    output_tokens: whole(sums.output_tokens),
    audio_seconds: Math.floor(whole(sums.audio_ms) / 1000),
    cache_hits: whole(sums.cache_hits),
    errors: whole(sums.errors),
    policy_rejects: whole(sums.policy_rejects),
    ...(median === null ? {} : { latency_median_ms: whole(median) }),
    ...(p95 === null ? {} : { latency_p95_ms: whole(p95) }),
    cost_usd_micros: whole(sums.cost_usd_micros),
  };
}

/**
 * The validated cache's share of what it could answer, in hundredths of a percent, rounded down: a language
 * model's cache hits over its calls and those hits together; none where the group has neither. An
 * embedding's cache hit (a session's words embedded already) counts in `cache_hits` alone.
 */
export function cacheShareOf(sums: UsageSums): number | undefined {
  const hits = whole(sums.language_hits);
  const could = whole(sums.language_calls) + hits;
  return could === 0 ? undefined : Math.floor((hits * 10_000) / could);
}
