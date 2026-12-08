// SP3's independent check (docs/plans/stage-0-sp3.md): fast-check generates cases, ./independent.py
// computes them again from the specs' text in Python, and every answer must agree with ./money and
// ./time. GitHub's ubuntu-24.04 runner and the session both have python3.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbitraryRefunds, arbitrarySchedule } from "./money/arbitraries.ts";
import {
  afterSuccess,
  closeOutcome,
  maximumPrice,
  nextTier,
  provisionalPrice,
  overRecovered,
  refundable,
  reserveRefund,
  scheduleProblems,
  upfront,
  type PaymentModel,
  type RefundInstruction,
  type Schedule,
} from "./money/index.ts";
import {
  inCutoffRoster,
  isWithin,
  mayCancel,
  quoteIsCurrent,
  requestExpiresAt,
  requestIsActive,
  QUOTE_LIFETIME,
} from "./time/index.ts";

const SCRIPT = fileURLToPath(new URL("./independent.py", import.meta.url));
const SEED = 20261202; // fixed, so a failure reproduces; the property tests elsewhere run unseeded

/**
 * Schedules near the rules' edges: a valid one, then often one field nudged by -1, 0 or +1, or one
 * tier dropped, so each rule of T31 is broken now and then, and kept just as often.
 */
const looseSchedule = fc
  .record({
    base: arbitrarySchedule(),
    field: fc.constantFrom(
      "none",
      "threshold",
      "price",
      "capacity",
      "minimum",
      "allocated",
      "deposit",
      "drop",
      "half",
      "halfThreshold",
      "halfMinimum",
      "halfCapacity",
      "halfAllocated",
      "model",
    ),
    which: fc.nat(),
    nudge: fc.constantFrom(-1, 0, 1),
  })
  .map(({ base, field, which, nudge }) => {
    const tiers = base.schedule.tiers.map((t) => ({ ...t }));
    const schedule = { ...base.schedule, tiers };
    let model: PaymentModel = base.model;
    const i = which % tiers.length;
    const tier = tiers[i];
    if (field === "threshold" && tier !== undefined) {
      tier.threshold = (tiers[i - 1]?.threshold ?? 1) + nudge;
    } else if (field === "price" && tier !== undefined) {
      tier.price = (tiers[i - 1]?.price ?? 1) + nudge;
    } else if (field === "capacity") {
      schedule.capacity = (tiers[tiers.length - 1]?.threshold ?? 1) + nudge;
    } else if (field === "minimum") {
      schedule.minimum = (nudge === 1 ? schedule.capacity : 1) + nudge;
    } else if (field === "allocated") {
      schedule.allocated = schedule.capacity + nudge;
    } else if (field === "deposit") {
      model = { kind: "deposit", deposit: (tiers[tiers.length - 1]?.price ?? 1) + nudge };
    } else if (field === "drop") {
      tiers.splice(i, 1);
    } else if (field === "half" && tier !== undefined) {
      tier.price += 0.5;
    } else if (field === "halfThreshold" && tier !== undefined) {
      tier.threshold += 0.5;
    } else if (field === "halfMinimum") {
      schedule.minimum += 0.5;
    } else if (field === "halfCapacity") {
      schedule.capacity += 0.5;
    } else if (field === "halfAllocated") {
      schedule.allocated += 0.5;
    } else if (field === "model") {
      model = { kind: "instalments" } as unknown as PaymentModel;
    }
    return { ...schedule, model };
  });

const microseconds = fc.bigInt({ min: 0n, max: 4_102_444_800_000_000n });
/** Instants near one another, so the boundaries come up often. */
const windowCase = fc
  .record({
    start: microseconds,
    nowOffset: fc.oneof(
      fc.constantFrom(-1n, 0n, 1n, QUOTE_LIFETIME - 1n, QUOTE_LIFETIME, 7n * QUOTE_LIFETIME - 1n, 7n * QUOTE_LIFETIME),
      fc.bigInt({ min: -8n * QUOTE_LIFETIME, max: 8n * QUOTE_LIFETIME }),
    ),
    length: fc.bigInt({ min: 0n, max: 3n * QUOTE_LIFETIME }),
    // Where `now` falls against the window: a microsecond around each end, or anywhere.
    around: fc.oneof(
      fc.constantFrom("open-1", "open", "open+1", "close-1", "close", "close+1"),
      fc.bigInt({ min: -2n * QUOTE_LIFETIME, max: 2n * QUOTE_LIFETIME }),
    ),
  })
  .map(({ start, nowOffset, length, around }) => {
    const now = start + nowOffset;
    const shifts: Record<string, (length: bigint) => bigint> = {
      "open-1": () => 1n,
      open: () => 0n,
      "open+1": () => -1n,
      "close-1": (l) => 1n - l,
      close: (l) => -l,
      "close+1": (l) => -l - 1n,
    };
    const shift = typeof around === "bigint" ? around : (shifts[around]?.(length) ?? 0n);
    const open = now + shift;
    return { start, now, open, close: open + length };
  });

function sample<T>(arbitrary: fc.Arbitrary<T>, n: number, offset: number): T[] {
  return fc.sample(arbitrary, { numRuns: n, seed: SEED + offset });
}

function python(cases: unknown): {
  validity: boolean[];
  campaigns: { upfront: number; maximum: number; rows: unknown[] }[];
  windows: Record<string, boolean>[];
  refunds: {
    steps: { accepted: boolean; free: number }[];
    late: { refundable: number; overRecovered: number };
  }[];
} {
  const input = JSON.stringify(cases, (_, value: unknown) => (typeof value === "bigint" ? value.toString() : value));
  const result = spawnSync("python3", ["-I", SCRIPT], { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`independent.py failed: ${result.stderr}`);
  return JSON.parse(result.stdout) as ReturnType<typeof python>;
}

/** What ./money answers for one schedule, in independent.py's shape. */
function typescriptCampaign(schedule: Schedule, model: PaymentModel) {
  const rows = [];
  for (let n = 0; n <= schedule.capacity; n += 1) {
    const next = nextTier(schedule, n);
    const close = closeOutcome(schedule, n);
    rows.push({
      provisional: provisionalPrice(schedule, n),
      next: next === null ? null : { threshold: next.tier.threshold, price: next.tier.price, more: next.more },
      close:
        close.outcome === "failed"
          ? { outcome: "failed", returned: refundable({ captured: upfront(schedule, model), reversed: 0 }, []) }
          : { outcome: "successful", finalPrice: close.finalPrice, ...afterSuccess(schedule, model, close) },
    });
  }
  return { upfront: upfront(schedule, model), maximum: maximumPrice(schedule), rows };
}

describe("the independent check in Python", () => {
  const valid = sample(arbitrarySchedule(), 400, 1);
  const loose = sample(looseSchedule, 3000, 2);
  const windows = sample(windowCase, 5000, 3);
  const refundCases = sample(arbitraryRefunds(), 1000, 4);
  // The spec's fan and both its payment models, so F07's and F09's figures are among the cases.
  const fanTiers = [
    { threshold: 1, price: 15_000 },
    { threshold: 10, price: 13_500 },
    { threshold: 20, price: 12_000 },
    { threshold: 30, price: 10_000 },
  ];
  const fan: Schedule = { tiers: fanTiers, capacity: 30, minimum: 10, allocated: 30 };
  const campaigns = [
    { schedule: fan, model: { kind: "deposit", deposit: 3_000 } as PaymentModel },
    { schedule: fan, model: { kind: "prepaid" } as PaymentModel },
    ...valid,
  ];
  const answers = python({
    validity: loose,
    campaigns: campaigns.map(({ schedule, model }) => ({ ...schedule, model })),
    windows,
    refunds: refundCases,
  });

  it("agrees on which terms are valid (T31), over 3 000 loose schedules", () => {
    const ours = loose.map(({ model, ...schedule }) => scheduleProblems(schedule, model).length === 0);
    // Both outcomes come up often, so the comparison means something.
    expect(ours).toEqual(answers.validity);
    expect(ours.filter(Boolean).length).toBeGreaterThan(500);
    expect(ours.filter((v) => !v).length).toBeGreaterThan(500);
  });

  it("agrees on every count of 402 valid schedules: provisional, next tier, close, pickup and returns", () => {
    const ours = campaigns.map(({ schedule, model }) => typescriptCampaign(schedule, model));
    expect(ours).toEqual(answers.campaigns);
    const fanDeposit = answers.campaigns[0];
    expect(fanDeposit?.rows[30]).toEqual({
      provisional: 10_000,
      next: null,
      close: { outcome: "successful", finalPrice: 10_000, dueAtPickup: 7_000, returned: 0 },
    });
  });

  it("agrees on 5 000 instants around the windows' boundaries", () => {
    const ours = windows.map(({ start, now, open, close }) => ({
      quoteCurrent: quoteIsCurrent(start, { epochMicroseconds: now }),
      requestActive: requestIsActive(requestExpiresAt(start), { epochMicroseconds: now }),
      within: isWithin({ open, close }, { epochMicroseconds: now }),
      mayCancel: mayCancel(close, { epochMicroseconds: now }),
      inRoster: inCutoffRoster(now, close),
    }));
    expect(ours).toEqual(answers.windows);
    expect(ours.some((w) => w.quoteCurrent) && ours.some((w) => !w.quoteCurrent)).toBe(true);
    // `now` at each end of the window, and a microsecond either side, come up often.
    for (const at of [
      (w: (typeof windows)[number]) => w.now === w.close,
      (w: (typeof windows)[number]) => w.now === w.open,
    ]) {
      expect(windows.filter(at).length).toBeGreaterThan(300);
    }
  });

  it("agrees on 1 000 sequences of refund requests, then a late reversal: what's accepted, left and over (F12)", () => {
    const ours = refundCases.map(({ principal, requests, late }) => {
      const held: RefundInstruction[] = [];
      const steps = requests.map(({ amount, state }) => {
        const before = refundable(principal, held);
        let accepted = true;
        try {
          held.push({ ...reserveRefund(principal, held, amount), state });
        } catch {
          accepted = false;
        }
        return { accepted, free: refundable(principal, held), exact: amount === before, over: amount === before + 1 };
      });
      const after = { captured: principal.captured, reversed: principal.reversed + late };
      return { steps, late: { refundable: refundable(after, held), overRecovered: overRecovered(after, held) } };
    });
    expect(
      ours.map(({ steps, late }) => ({ steps: steps.map(({ accepted, free }) => ({ accepted, free })), late })),
    ).toEqual(answers.refunds);
    // A request of exactly what's left, and of a franc more, both come up often; so does over-recovery.
    const steps = ours.flatMap((sequence) => sequence.steps);
    expect(steps.filter((step) => step.exact).length).toBeGreaterThan(100);
    expect(steps.filter((step) => step.over).length).toBeGreaterThan(100);
    expect(ours.filter(({ late }) => late.overRecovered > 0).length).toBeGreaterThan(100);
  });
});
