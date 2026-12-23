// The evaluation's report (docs/plans/stage-2a-evaluation.md section 8): a figure under its target reads as
// one, whatever the rounding; what missed something is named; a run that stopped, and calls that failed, say so.

import { describe, expect, it } from "vitest";
import { EVALUATED_MODELS } from "../models.ts";
import type { EvalCase } from "./case.ts";
import { percent, publishedScores, publishedSpoken, reportOf, type Reported } from "./report.ts";
import type { CaseScore } from "./score.ts";
import { SPOKEN, type SpokenScore } from "./spoken.ts";

const CASE: EvalCase = {
  id: "numerical-001",
  family: "numerical",
  mode: "individual_search",
  words: "Une télé | 43 pouces\nà 150 000 F CFA maximum",
  labels: { category: "cat_tv", max: 150_000 },
};
const score = (more: Partial<CaseScore> = {}): CaseScore => ({
  id: "numerical-001",
  family: "numerical",
  outcome: "read",
  category: true,
  budget: true,
  mandatory: { right: 2, of: 2 },
  direct: true,
  firstValid: true,
  valid: true,
  invented: [],
  proposed: [],
  refused: [],
  callsMs: [900],
  contextMs: 12,
  mergeMs: 3,
  inputTokens: 800,
  outputTokens: 40,
  embeddingTokens: 9,
  costUsdMicros: 18,
  ...more,
});
const run = (more: Partial<Reported> = {}): Reported => ({
  id: "aev_1",
  askedAt: "2026-12-22T08:40:00.000Z",
  endedAt: "2026-12-22T09:05:00.000Z",
  models: Object.values(EVALUATED_MODELS),
  prompts: [{ mode: "individual_search", promptVersion: 2, responseVersion: 1, since: "2026-12-22T00:00:00Z" }],
  cases: [CASE],
  scores: [score()],
  spoken: [],
  ...more,
});
const spoken = (more: Partial<SpokenScore> = {}): SpokenScore => ({
  id: "spoken-001",
  outcome: "heard",
  numbers: { right: 2, of: 2 },
  latencyMs: 1_200,
  audioMs: 6_400,
  costUsdMicros: 58,
  ...more,
});

describe("percent", () => {
  it("rounds down, so no share reads as a target it missed", () => {
    expect(percent({ right: 9_899, of: 10_000 })).toBe("98.9 %");
    expect(percent({ right: 749, of: 750 })).toBe("99.8 %");
    expect(percent({ right: 750, of: 750 })).toBe("100.0 %");
    expect(percent({ right: 0, of: 3 })).toBe("0.0 %");
    expect(percent({ right: 0, of: 0 })).toBe("not counted");
  });
});

describe("reportOf", () => {
  it("says each figure beside its target, met or not, and one with nothing to count as neither", () => {
    const whole = reportOf(run());
    expect(whole).toContain("| Budget extraction | 100.0 % (1 of 1) | at least 99 % | yes |");
    expect(whole).toContain("| Ambiguities | not counted | at least 95 % | - |");
    expect(whole).toContain("| Fabricated values held at once | 0 | 0 | yes |");
    expect(whole).toContain("US$0.000018: 800 tokens in and 40 out for the language model, 9 for the embeddings.");
    expect(whole).toContain("Read by the worker at commit unknown.");
    expect(whole).toContain("in 0 of the 1 cases read: the entries were found by name and value alone.");
    expect(whole).toContain("already gives 98.1 % (528 of 538) for the recall at 5");
    expect(whole).not.toMatch(/Not a whole run|weren't run/u);
    expect(whole).toContain("## Calls that didn't answer\n\nNone.\n");
    // 98.9 % of a hundred budgets isn't 99.
    const scores = Array.from({ length: 1_000 }, (_, at) => score({ budget: at >= 11 }));
    expect(reportOf(run({ scores }))).toContain("98.9 % (989 of 1000) | at least 99 % | **no** |");
    const exact = Array.from({ length: 1_000 }, (_, at) => score({ budget: at >= 10 }));
    expect(reportOf(run({ scores: exact }))).toContain("99.0 % (990 of 1000) | at least 99 % | yes |");
  });

  it("names what missed something, on one line whatever its words, and why answers were refused", () => {
    const missed = reportOf(
      run({ scores: [score({ budget: false, invented: ["product"], refused: ["next", "next", "category"] })] }),
    );
    expect(missed).toContain(
      "| numerical-001 | Une télé \\| 43 pouces à 150 000 F CFA maximum | budget, invented product |",
    );
    expect(missed).toContain("- `next`: 2\n- `category`: 1\n");
    expect(missed).toContain("0 facts were left out, never held");
    const scores = [score({ unsaid: 2 }), score({ unsaid: 1 })];
    expect(reportOf(run({ scores }))).toContain("3 facts were left out, never held");
    expect(missed).toContain("| Fabricated values held at once | 1 | 0 | **no** |");
  });

  it("says a run that stopped, its failed calls by code, and the cases the catalog couldn't answer", () => {
    const absent = score({ outcome: "unpublished", mandatory: { right: 0, of: 0 } });
    const partial = reportOf(run({ stopped: "the model didn't answer", scores: [absent] }));
    expect(partial).toContain("**Not a whole run: the model didn't answer.**");
    expect(partial).toContain("1 of 1 cases done: 0 read, 0 of them without an answer; 1 not run.");
    expect(partial).toContain("**1 of 1 cases weren't run: this catalog doesn't hold what they name.**");
    expect(partial).toContain("Not run: numerical-001.");
    const codes = ["timeout", "http_429_3036", "http_429_3036"];
    const scores = [...codes.map((failed) => score({ outcome: "unavailable", failed })), score()];
    expect(reportOf(run({ scores }))).toContain(
      "## Calls that didn't answer\n\n- `http_429_3036`: 2\n- `timeout`: 1\n",
    );
  });

  it("shows a case's words as a model reads them, with no contact detail, link or HTML", () => {
    const words = "<b>Télé</b> & radio, appelez-moi au 70 00 00 00 ou http://exemple.invalid/a";
    const missed = reportOf(run({ cases: [{ ...CASE, words }], scores: [score({ category: false })] }));
    const line = missed.split("\n").find((each) => each.startsWith("| numerical-001 |")) ?? "";
    expect(line).toContain("&lt;b>Télé&lt;/b> &amp; radio");
    expect(line).not.toMatch(/70 00|<|:\/\//u);
  });

  it("publishes a score's own fields alone, whatever its row holds (T9)", () => {
    const row = { ...score({ embedMs: 40 }), answer: "Une télé à 150 000 F CFA", products: ["cat_tv"] };
    expect(JSON.parse(JSON.stringify(publishedScores([row])))).toEqual([score({ embedMs: 40 })]);
    const silent = score({ outcome: "unavailable", failed: "http_429_3036", embedded: true });
    expect(JSON.parse(JSON.stringify(publishedScores([silent])))).toEqual([silent]);
  });

  it("never reads nothing as zero fabricated values", () => {
    const wrong = { category: false, budget: false, direct: false, firstValid: false, valid: false };
    const silent = score({ outcome: "unavailable", ...wrong, mandatory: { right: 0, of: 2 }, callsMs: [8_000] });
    const absent = score({ outcome: "unpublished", mandatory: { right: 0, of: 0 } });
    for (const scores of [[], [absent], [silent]]) {
      const report = reportOf(run({ scores }));
      expect(report).toContain("| Fabricated values held at once | not counted | 0 | - |");
      expect(report).toContain("| Fabricated values waiting for a tap | not counted | 0 | - |");
      expect(report).not.toMatch(/\| yes \||\| 0 \|$/mu);
    }
  });

  it("counts what each limit of the search by meaning would let in, or says that nothing was embedded", () => {
    expect(reportOf(run())).toContain("## The search by meaning\n\nNo case's words were embedded.\n");
    const given = Object.entries(score({ embedded: true })).filter(([field]) => field !== "category");
    const uncategorised = Object.fromEntries(given) as unknown as CaseScore;
    const scores = [
      score({ embedded: true, foundAt: 200, otherAt: 251 }),
      score({ embedded: true, foundAt: 450, otherAt: 700 }),
      score({ embedded: true, otherAt: 300 }),
      { ...uncategorised, otherAt: 901 },
      { ...uncategorised, otherAt: 850 },
    ];
    const report = reportOf(run({ scores }));
    expect(report).toContain("- embedding: `@cf/google/embeddinggemma-2` (cloudflare_workers_ai).");
    const lines = report.split("\n").filter((line) => /^\| 0\.\d\d \|/u.test(line));
    expect(lines).toHaveLength(15);
    // At the limit itself is within it, as `meantProducts` reads it; a category without an entry counts nowhere.
    expect(lines[0]).toBe("| 0.20 | 50.0 % (1 of 2) | 0.0 % (0 of 2) | 0.0 % (0 of 2) |");
    expect(lines[5]).toBe("| 0.45 | 100.0 % (2 of 2) | 50.0 % (1 of 2) | 0.0 % (0 of 2) |");
    expect(lines.at(-1)).toBe("| 0.90 | 100.0 % (2 of 2) | 100.0 % (2 of 2) | 50.0 % (1 of 2) |");
    expect(publishedScores([score({ foundAt: 200, otherAt: 251 })])).toMatchObject([{ foundAt: 200, otherAt: 251 }]);
  });

  it("reports the recordings apart: the numbers heard, the time and the cost, or that none was", () => {
    expect(reportOf(run())).toContain(
      "## Speech\n\nNo recording was heard: `ai_voice` was off, the month's AI budget was spent, or the run stopped.\n",
    );
    const report = reportOf(
      run({
        spoken: [
          spoken(),
          spoken({ id: "spoken-002", numbers: { right: 1, of: 2 }, held: [43, 80_000], latencyMs: 4_000 }),
          spoken({ id: "spoken-003", outcome: "unclear", numbers: { right: 0, of: 2 } }),
          spoken({
            id: "spoken-004",
            outcome: "unavailable",
            numbers: { right: 0, of: 2 },
            failed: "http_429_3036",
            latencyMs: 15_000,
          }),
        ],
      }),
    );
    expect(report).toContain("- speech: `@cf/openai/whisper-large-v3-turbo` (cloudflare_workers_ai).");
    expect(report).toContain("4 of 60 recordings, of written cases said by `espeak-ng`, a machine voice (FQ97)");
    expect(report).toContain("2 heard, 1 without a word, 1 without an answer.");
    expect(report).toContain(
      "**The others weren't heard: `ai_voice` was off, the month's AI budget was spent, or the run stopped.**",
    );
    // A part of the recordings neither meets the target nor misses it.
    expect(report).toContain(
      "| Critical spoken values: prices, quantities and sizes | 37.5 % (3 of 8) | at least 98 % | - |",
    );
    expect(report).toContain("| A transcription answered | 1200 | 4000 | P95 under 5 000 |");
    expect(report).toContain("US$0.000232 for 26 seconds of sound, beside the cost below.");
    expect(report).toContain("- `http_429_3036`: 1\n");
    expect(report).toContain(
      "| spoken-002 | Je veux un téléviseur 43 pouces neuf, budget 180 000 F CFA. | 1 of 2 | 43, 80000 |",
    );
    expect(report).toMatch(/^\| spoken-003 \| .* \| 0 of 2 \| - \|$/mu);
    expect(report).not.toContain("| spoken-001 |");
    // They change none of the written cases' figures or cost.
    expect(report).toContain("| Budget extraction | 100.0 % (1 of 1) |");
    expect(report).toContain("US$0.000018: 800 tokens in");
    expect(reportOf(run({ spoken: [spoken()] }))).toContain("\nNo call failed.\n\n## Times");
  });

  it("sets the numbers heard beside ai §18.1's 98 % once every recording is done", () => {
    const all = (missing: number) =>
      reportOf(
        run({
          spoken: SPOKEN.map(({ id }, at) => spoken({ id, numbers: { right: at < missing ? 1 : 2, of: 2 } })),
        }),
      );
    // 2 of 120 missed is 98.3 %; 3 is 97.5 %.
    expect(all(2)).toContain("| 98.3 % (118 of 120) | at least 98 % | yes |");
    expect(all(3)).toContain("| 97.5 % (117 of 120) | at least 98 % | **no** |");
    expect(all(0)).not.toContain("weren't heard");
  });

  it("publishes a recording's own fields alone, whatever its row holds (T9)", () => {
    const row = { ...spoken({ failed: "timeout" }), transcript: "Un téléviseur" };
    expect(JSON.parse(JSON.stringify(publishedSpoken([row])))).toEqual([spoken({ failed: "timeout" })]);
    const within = {
      ...spoken({ failed: "Un téléviseur, dit-il", held: [43, "Un téléviseur"] as unknown as number[] }),
      numbers: { right: 1, of: 2, transcript: "Un téléviseur" },
    };
    expect(publishedSpoken([within])).toEqual([spoken({ failed: "error", held: [43], numbers: { right: 1, of: 2 } })]);
    expect(reportOf(run({ spoken: [within] }))).not.toContain("dit-il");
  });

  it("times what a user waits for, a repair included, against the target", () => {
    const scores = [
      score({ callsMs: [2_000, 2_000], embedMs: 40, embedded: true }),
      score({ callsMs: [900], embedMs: 5_000 }),
    ];
    const report = reportOf(run({ scores }));
    expect(report).toContain(
      "| The interpretation: a case's calls, a repair included | 900 | 4000 | P95 under 3 000 |",
    );
    expect(report).toContain("| One of its calls | 2000 | 2000 |  |");
    expect(report).toContain("in 1 of the 2 cases read.");
  });
});
