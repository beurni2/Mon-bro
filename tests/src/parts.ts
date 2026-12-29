// How the database's test files are shared out when a run asks for a part of them (`--shard=2/4`, as each of ci's
// `database` jobs does; ADR-074). Vitest shares them out by number, in an order that means nothing, so that one part
// could hold several of the longest and take three times as long as another. Here each file goes, the longest first, to
// the part that has the least to do so far. ci's last job checks that the parts ran each file once between them,
// whoever shares them out (tools/ci/ci_steps.py `parts_problems`).

import { relative } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * The files that take 20 seconds or more on ci's machines, and how long, as run 52289789169's log says it on 28 December
 * 2026. A new long one goes here; one that's missing, or a time that has changed, only makes the parts less even. One that
 * goes away, or changes its name, leaves here too (./db/parts.test.ts).
 */
export const SECONDS: Readonly<Record<string, number>> = {
  "src/money/never-had-statements.test.ts": 208,
  "src/money/off-statement.test.ts": 157,
  "src/money/payout-random.test.ts": 150,
  "src/requests/evaluation-run.test.ts": 88,
  "src/money/refund-random.test.ts": 87,
  "src/money/never-had.test.ts": 87,
  "src/money/corrections-random.test.ts": 59,
  "src/money/never-had-days.test.ts": 55,
  "src/money/statements.test.ts": 52,
  "src/requests/evaluation.test.ts": 46,
  "src/money/statement-random.test.ts": 42,
  "src/support/waiting-decisions.test.ts": 38,
  "src/money/payouts.test.ts": 34,
  "src/counter/price-reservations.test.ts": 32,
  "src/money/corrections-after.test.ts": 29,
  "src/money/corrections-again.test.ts": 24,
  "src/money/shop-debts.test.ts": 23,
  "src/support/case-corrections.test.ts": 23,
  "src/money/payment-random.test.ts": 23,
  "src/money/payments.test.ts": 22,
  "src/db/upgrade.test.ts": 21,
  "src/money/give-back.test.ts": 21,
  "src/catalog/shop-details.test.ts": 20,
  "src/pro/campaign-admit.test.ts": 20,
};
/** The others take four on average. */
const OTHERS = 4;

/** `files` dealt out to `parts` parts: each once, the same way on every machine, whatever order they come in. */
export function dealt(files: readonly string[], parts: number): string[][] {
  const seconds = (file: string) => SECONDS[file] ?? OTHERS;
  const hands = Array.from({ length: parts }, () => ({ files: [] as string[], seconds: 0 }));
  for (const file of [...files].sort((a, b) => seconds(b) - seconds(a) || (a < b ? -1 : 1))) {
    const lightest = hands.reduce((least, hand) => (hand.seconds < least.seconds ? hand : least));
    lightest.files.push(file);
    lightest.seconds += seconds(file);
  }
  return hands.map((hand) => hand.files);
}

export class DealtOut extends BaseSequencer {
  override shard(specifications: TestSpecification[]): Promise<TestSpecification[]> {
    const { config } = this.ctx;
    if (config.shard === undefined) return Promise.resolve(specifications);
    const { index, count } = config.shard;
    const name = ({ moduleId }: TestSpecification) => relative(config.root, moduleId).replaceAll("\\", "/");
    const mine = new Set(dealt(specifications.map(name), count)[index - 1]);
    return Promise.resolve(specifications.filter((specification) => mine.has(name(specification))));
  }
}
