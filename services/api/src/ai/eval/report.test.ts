// The evaluation's report (docs/plans/stage-2a-evaluation.md section 8): a figure under its target reads as
// one, whatever the rounding; what missed something is named; a run that stopped, and calls that failed, say so.

import { describe, expect, it } from "vitest";
import { EVALUATED_MODELS, LANGUAGE_CANDIDATES as languages } from "../models.ts";
import type { EvalCase } from "./case.ts";
import { CASES } from "./cases.ts";
import { comparisonOf, percent, publishedScores, publishedSpoken, reportOf, type Reported } from "./report.ts";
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
const { embedding, speech } = EVALUATED_MODELS;
const run = (more: Partial<Reported> = {}): Reported => ({
  id: "aev_1",
  askedAt: "2026-12-22T08:40:00.000Z",
  endedAt: "2026-12-22T09:05:00.000Z",
  models: [languages[0], embedding, speech],
  prompts: [{ mode: "individual_search", promptVersion: 2, responseVersion: 1, since: "2026-12-22T00:00:00Z" }],
  cases: [CASE],
  scores: [score()],
  recordings: SPOKEN,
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

  it("says when Le Prix du Jour's cases were left out, in a run that ended alone", () => {
    const [priced] = CASES.filter((each) => each.mode === "daily_price_search");
    if (priced === undefined) throw new Error("no case");
    const cases = [CASE, priced];
    const said = "**1 of Le Prix du Jour's cases weren't read: its switch, `ai_price_guidance`, was off";
    expect(reportOf(run({ cases }))).toContain(said);
    // Some families read and not others: no target met, or missed.
    const category = (report: string) => report.split("\n").find((line) => line.startsWith("| Category |"));
    expect(category(reportOf(run({ cases })))).toBe("| Category | 100.0 % (1 of 1) | at least 97 % | - |");
    expect(category(reportOf(run()))).toBe("| Category | 100.0 % (1 of 1) | at least 97 % | yes |");
    expect(reportOf(run({ cases, scores: [score(), score({ id: priced.id })] }))).not.toContain("weren't read");
    expect(reportOf(run({ cases, stopped: "asked again" }))).not.toContain("weren't read");
    expect(reportOf(run({ cases, endedAt: null }))).not.toContain("weren't read");
  });

  it("says a run that stopped, its failed calls by code, and the cases the catalog couldn't answer", () => {
    const absent = score({ outcome: "unpublished", mandatory: { right: 0, of: 0 } });
    const partial = reportOf(run({ stopped: "the model didn't answer", scores: [absent] }));
    expect(partial).toContain("**Not a whole run: the model didn't answer.**");
    expect(partial).toContain("1 of 1 cases done: 0 read, 0 of them without an answer; 1 not run.");
    expect(partial).toContain("**1 of 1 cases weren't run: this catalog doesn't hold what they name.**");
    expect(partial).toContain("Not run: numerical-001.");
    const codes = ["timeout", "http_429_3036", "http_429_3036"];
    const left = (failed: string) =>
      score({ outcome: "unavailable", failed, ...(failed === "timeout" ? { silent: 2 } : {}) });
    const scores = [...codes.map(left), score({ silent: 1 }), score()];
    expect(reportOf(run({ scores }))).toContain(
      "## Calls that didn't answer\n\nCalls without an answer in time, a case's first made once more (ai §15.3): 3. " +
        "The cases left without an answer, by why:\n\n- `http_429_3036`: 2\n- `timeout`: 1\n",
    );
  });

  it("shows a case's words as a model reads them, with no contact detail, link or HTML", () => {
    const words = "<b>Télé</b> & radio, appelez-moi au 70 00 00 00 ou http://exemple.invalid/a";
    const missed = reportOf(run({ cases: [{ ...CASE, words }], scores: [score({ category: false })] }));
    const line = missed.split("\n").find((each) => each.startsWith("| numerical-001 |")) ?? "";
    expect(line).toContain("&lt;b>Télé&lt;/b> &amp; radio");
    expect(line).not.toMatch(/70 00|<|:\/\//u);
  });

  it("shows a plan's words with its prices, which look like a phone number, and without the number beside them", () => {
    const words = "15 000 au début, 13 500 dès 20, 12 000 dès 40, appelez le 70 00 00 00";
    const id = "offering_plans-001";
    const plan: EvalCase = {
      id,
      family: "offering_plans",
      mode: "merchant_offering_plan_creation",
      words,
      labels: { plan: { heard: { places: 40 }, unsure: [], facts: [] } },
    };
    const missed = score({ id, family: "offering_plans", mandatory: { right: 0, of: 1 } });
    const whole = reportOf(run({ cases: [plan], scores: [missed] }));
    expect(whole).toContain("15 000 au début, 13 500 dès 20, 12 000 dès 40");
    expect(whole).not.toContain("70 00 00 00");
    expect(whole).toMatch(/^\| A plan's terms \| 1 \|/mu);
  });

  it("judges a plan's terms by themselves, whatever the other cases' figures hide", () => {
    const id = "offering_plans-001";
    const plan = CASES.filter((each) => each.id === id);
    const others = Array.from({ length: 200 }, () => score());
    const missed = score({
      id,
      family: "offering_plans",
      mandatory: { right: 1, of: 2 },
      callsMs: [1_500],
    });
    const parts = (report: string) => report.split("\n## A plan's terms\n")[1]?.split("\n## ")[0] ?? "";
    const whole = reportOf(run({ cases: [CASE, ...plan], scores: [...others, missed] }));
    expect(whole).toContain("| Mandatory requirements | 99.7 % (401 of 402) | at least 99 % | yes |");
    expect(parts(whole)).toContain("| Mandatory requirements | 50.0 % (1 of 2) | at least 99 % | **no** |");
    expect(parts(whole)).toContain("| The interpretation, a second try and a repair included | 1500 | 1500 |");
    expect(parts(whole)).toContain("1 of its 1 cases read.");
    // Its context searches nothing, and its time isn't the search's.
    const timed = [score(), { ...missed, contextMs: 0 }];
    expect(reportOf(run({ cases: [CASE, ...plan], scores: timed }))).toContain(
      "| The context, with its search | 12 | 12 |",
    );
    // A run cut short before all of them meets no target, and misses none.
    const cut = reportOf(run({ cases: CASES, scores: [missed], stopped: "asked again" }));
    expect(parts(cut)).toContain("| Mandatory requirements | 50.0 % (1 of 2) | at least 99 % | - |");
    expect(parts(reportOf(run()))).toContain("This run reads none of them.");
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
      "| The interpretation: a case's calls, a second try and a repair included | 900 | 4000 | P95 under 3 000 |",
    );
    expect(report).toContain("| One of its calls | 2000 | 2000 |  |");
    expect(report).toContain("in 1 of the 2 cases read.");
  });
});

describe("comparisonOf", () => {
  /** A run of `model`'s, its cases read as `scores` say. */
  const of = (place: 0 | 1 | 2, scores: readonly CaseScore[], more: Partial<Reported> = {}): Reported =>
    run({
      id: `aev_${String(place)}`,
      models: [languages[place], embedding, speech],
      scores,
      recordings: [],
      ...more,
    });
  const lineOf = (report: string, name: string) => report.split("\n").find((line) => line.startsWith(`| ${name} |`));

  it("says which model didn't read Le Prix du Jour's cases, and holds it to no target", () => {
    const [priced] = CASES.filter((each) => each.mode === "daily_price_search");
    if (priced === undefined) throw new Error("no case");
    const cases = [CASE, priced];
    const wrong = score({ category: false });
    const report = comparisonOf([of(0, [wrong], { cases }), of(1, [wrong, score({ id: priced.id })], { cases })]);
    const said = "didn't read 1 of the 2 sentences, Le Prix du Jour's, so its column can't be compared with the others";
    expect(report.split(said)).toHaveLength(2);
    expect(report).toContain(`**\`@cf/ibm-granite/granite-4.0-h-micro\` ${said}: its switch`);
    expect(lineOf(report, "Category")).toBe("| Category | at least 97 % | 0.0 % (0 of 1) | **50.0 % (1 of 2)** |");
  });

  it("puts each model's figures in its own column, what misses its target in bold", () => {
    const report = comparisonOf([
      of(0, [
        score({
          outcome: "manual",
          budget: false,
          invented: ["product"],
          callsMs: [6_000, 6_000],
          costUsdMicros: 100,
        }),
        score(),
      ]),
      of(1, [score(), score()]),
      of(2, [
        score({ outcome: "unavailable", failed: "http_429_3036", callsMs: [40], costUsdMicros: 0 }),
        score({ callsMs: [3_000], costUsdMicros: 19 }),
      ]),
    ]);
    expect(report.startsWith("# AI evaluation\n")).toBe(true);
    expect(report).toContain("The same 1 sentences for each language model, one after another.");
    expect(lineOf(report, "Figure")).toBe(
      "| Figure | Target | `@cf/ibm-granite/granite-4.0-h-micro` | `@cf/google/gemma-4-26b-a4b-it` | `@cf/mistralai/mistral-small-3.1-24b-instruct` |",
    );
    expect(lineOf(report, "Sentences answered in time")).toBe(
      "| Sentences answered in time | all | 2 of 2 | 2 of 2 | **1 of 2** |",
    );
    // An answer the server refused was still an answer.
    expect(lineOf(report, "Answers the server could use")).toBe(
      "| Answers the server could use | - | 1 of 2 | 2 of 2 | 1 of 2 |",
    );
    expect(lineOf(report, "Budget extraction")).toBe(
      "| Budget extraction | at least 99 % | **50.0 % (1 of 2)** | 100.0 % (2 of 2) | 100.0 % (2 of 2) |",
    );
    // A figure without a target is never in bold, nor one with nothing to count.
    expect(lineOf(report, "Clear words read without a question")).toBe(
      "| Clear words read without a question | - | 100.0 % (2 of 2) | 100.0 % (2 of 2) | 100.0 % (2 of 2) |",
    );
    expect(lineOf(report, "Ambiguities")).toBe(
      "| Ambiguities | at least 95 % | not counted | not counted | not counted |",
    );
    expect(lineOf(report, "Fabricated values held at once")).toBe(
      "| Fabricated values held at once | 0 | **1** | 0 | 0 |",
    );
    expect(lineOf(report, "The interpretation, P95 in milliseconds")).toBe(
      "| The interpretation, P95 in milliseconds | under 3 000 | **12000** | 900 | **3000** |",
    );
    // (100 + 18) for two is US$0.059 a thousand; the third's only answer cost 19, whatever it left unanswered.
    expect(lineOf(report, "A thousand answered sentences")).toBe(
      "| A thousand answered sentences | - | US$0.059000 | US$0.018000 | US$0.019000 |",
    );
    // The only thing to know first: a run that ended, but with sentences left without an answer.
    expect(report.slice(0, report.indexOf("| Figure |")).match(/^\*\*.*$/gmu)).toEqual([
      "**`@cf/mistralai/mistral-small-3.1-24b-instruct` gave no answer to 1 of 2 sentences (`http_429_3036`: 1). Each is a miss below.**",
    ]);
  });

  it("says first which run was cut short and which wasn't asked, and calls none of its figures a miss", () => {
    const three = { cases: [CASE, CASE, CASE] };
    const report = comparisonOf(
      [
        of(0, [score({ budget: false }), score(), score()], three),
        of(1, [score({ budget: false, callsMs: [9_000] })], { ...three, stopped: "the day's calls are used up" }),
      ],
      [languages[2].model],
    );
    // Nor in its own report, a level down.
    const [granite = "", gemma = ""] = report.split(/^## /gmu).slice(1);
    expect(lineOf(granite, "Budget extraction")).toMatch(/\| \*\*no\*\* \|$/u);
    expect(lineOf(gemma, "Budget extraction")).toMatch(/\| - \|$/u);
    expect(lineOf(gemma, "Fabricated values held at once")).toBe("| Fabricated values held at once | 0 | 0 | - |");
    expect(gemma).not.toContain("**no**");
    expect(report.slice(0, report.indexOf("| Figure |")).split("\n").slice(4)).toEqual([
      "**`@cf/google/gemma-4-26b-a4b-it` read 1 of the 3 sentences before its run stopped, so its column can't be compared with the others: the day's calls are used up.**",
      "",
      "**`@cf/mistralai/mistral-small-3.1-24b-instruct` wasn't asked.**",
      "",
      "",
    ]);
    expect(lineOf(report, "Budget extraction")).toBe(
      "| Budget extraction | at least 99 % | **66.6 % (2 of 3)** | 0.0 % (0 of 1) |",
    );
    expect(lineOf(report, "The interpretation, P95 in milliseconds")).toBe(
      "| The interpretation, P95 in milliseconds | under 3 000 | 900 | 9000 |",
    );
  });

  it("says first which sentences a catalog didn't hold, and that two versions of the server read them", () => {
    const report = comparisonOf([
      of(0, [score(), score({ outcome: "unpublished" })], { commit: "a".repeat(40) }),
      of(1, [score(), score()], { commit: "b".repeat(40) }),
    ]);
    expect(report.slice(0, report.indexOf("| Figure |")).match(/^\*\*.*$/gmu)).toEqual([
      "**`@cf/ibm-granite/granite-4.0-h-micro` wasn't asked 1 of them: this catalog doesn't hold what they name.**",
      `**Two versions of the server read them, so a difference between two columns may be the server's: \`@cf/ibm-granite/granite-4.0-h-micro\` at commit ${"a".repeat(40)}, \`@cf/google/gemma-4-26b-a4b-it\` at commit ${"b".repeat(40)}.**`,
    ]);
    const same = { commit: "a".repeat(40) };
    expect(comparisonOf([of(0, [score()], same), of(1, [score()], same)])).not.toContain("Two versions");
  });

  it("gives a model that never answered no figure, time or price: it isn't the fastest, nor the cheapest", () => {
    const failed = score({ outcome: "unavailable", failed: "timeout", budget: false, callsMs: [10], costUsdMicros: 0 });
    const lines = comparisonOf([of(0, [failed, failed]), of(1, [score(), score()])]).split("\n");
    const at = lines.findIndex((line) => line.startsWith("| Figure |"));
    const [answered, usable, ...others] = lines.slice(at + 2, lines.indexOf("", at));
    expect(answered).toBe("| Sentences answered in time | all | **0 of 2** | 2 of 2 |");
    expect(usable).toBe("| Answers the server could use | - | 0 of 2 | 2 of 2 |");
    expect(others.map((line) => line.split(" | ")[2])).toEqual(others.map(() => "not counted"));
    expect(others.length).toBeGreaterThan(8);
  });

  it("then gives each run's own report under its model's name, one level down", () => {
    const wrong = { ...CASE, words: "# Une télé\n# à 90 000 F CFA" };
    const report = comparisonOf([
      of(0, [score({ outcome: "unavailable", failed: "http_400_5006", budget: false })], {
        cases: [wrong],
        stopped: "a model didn't answer",
      }),
      of(1, [score()]),
    ]);
    expect(report.split("\n").filter((line) => /^##? /u.test(line))).toEqual([
      "# AI evaluation",
      "## `@cf/ibm-granite/granite-4.0-h-micro`",
      "## `@cf/google/gemma-4-26b-a4b-it`",
    ]);
    expect(report.match(/^### Figures$/gmu)).toHaveLength(2);
    expect(lineOf(report, "Fabricated values held at once")).toContain("| not counted | 0 |");
    expect(report).toContain("**Not a whole run: a model didn't answer.**");
    expect(report).toContain("- `http_400_5006`: 1\n");
    // No recording is a part of it, so none is said to be missing.
    expect(report).toContain("This run hears no recording: it compares language models, which read none.");
    expect(report).not.toContain("No recording was heard");
  });
});
