// The evaluation's report (ai §17.1, §18.1; docs/plans/stage-2a-evaluation.md sections 5 and 8): a run's
// figures beside their targets, its times and cost, and each case that missed something, as Markdown for the
// `evidence` branch. The words are the harness's own synthetic cases (FQ93), so a report can be published.

import { withoutContactDetails } from "@monbro/domain/text";
import { failureCode } from "../language.ts";
import type { ActiveModel, ActivePrompt } from "../models.ts";
import type { EvalCase, Family } from "./case.ts";
import { COUNTS } from "./cases.ts";
import {
  countsOf,
  figuresOf,
  missedBy,
  timesOf,
  type CaseScore,
  type Figure,
  type Figures,
  type CodeCount,
  type Share,
  type Times,
} from "./score.ts";
import { SPOKEN, type SpokenScore } from "./spoken.ts";

/** Each figure's name, and its target in hundredths where ai §18.1 has one. */
const FIGURES: readonly (readonly [figure: Figure, name: string, target?: number])[] = [
  ["budget", "Budget extraction", 99],
  ["mandatory", "Mandatory requirements", 99],
  ["category", "Category", 97],
  ["question", "Ambiguities", 95],
  ["direct", "Clear words read without a question"],
  ["recall", "Recall at 5", 95],
  ["first", "First candidate right"],
  ["firstValid", "First answer valid"],
  ["valid", "Valid structured answers", 99],
];

const FAMILIES: Readonly<Record<Family, string>> = {
  ordinary_search: "Ordinary search",
  local_vocabulary: "Local vocabulary",
  ambiguities: "Ambiguities",
  numerical: "Numbers",
  registrations: "Registrations",
  adversarial: "Adversarial isolation",
};

/**
 * What db/seed/'s small catalog gives by itself, so its shares aren't read as the model's: the category alone,
 * and a right reading (tests/src/requests/evaluation.test.ts measures both).
 */
export const BY_ITSELF = {
  recallOfTheCategory: { right: 528, of: 538 },
  firstOfTheCategory: { right: 388, of: 538 },
  firstOfARightReading: { right: 428, of: 538 },
} as const satisfies Record<string, Share>;

/** What a published score says, field by field (T9): whatever else a case's row holds stays in the database. */
const PUBLISHED = [
  ...(["id", "family", "outcome", "category", "mandatory", "budget", "question", "direct", "recall", "first"] as const),
  ...(["firstValid", "valid", "invented", "proposed", "refused", "unsaid", "failed", "callsMs", "embedMs"] as const),
  ...(["embedded", "foundAt", "otherAt", "contextMs", "mergeMs"] as const),
  ...(["inputTokens", "outputTokens", "embeddingTokens", "costUsdMicros"] as const),
] as const satisfies readonly (keyof CaseScore)[];

export const publishedScores = (scores: readonly CaseScore[]): Partial<CaseScore>[] =>
  scores.map((score) => Object.fromEntries(PUBLISHED.map((field) => [field, score[field]])));

export const publishedSpoken = (scores: readonly SpokenScore[]): SpokenScore[] =>
  scores.map(({ id, outcome, numbers: { right, of }, held, failed, latencyMs, audioMs, costUsdMicros }) => ({
    id,
    outcome,
    numbers: { right, of },
    ...(held === undefined ? {} : { held: held.filter((number) => typeof number === "number") }),
    ...(failed === undefined ? {} : { failed: failureCode(failed) }),
    latencyMs,
    audioMs,
    costUsdMicros,
  }));

export interface Reported {
  readonly id: string;
  readonly askedAt: string;
  readonly endedAt: string | null;
  /** Why it stopped before its end, in words; absent for one that didn't. */
  readonly stopped?: string;
  /** The commit of the worker that read it, when it said. */
  readonly commit?: string;
  readonly models: readonly ActiveModel[];
  readonly prompts: readonly ActivePrompt[];
  readonly cases: readonly EvalCase[];
  readonly scores: readonly CaseScore[];
  readonly spoken: readonly SpokenScore[];
}

/** `share` as a percentage to one decimal, rounded down, so none reads as a target it missed. */
export function percent({ right, of }: Share): string {
  if (of === 0) return "not counted";
  const tenths = Math.floor((right * 1000) / of);
  return `${String(Math.floor(tenths / 10))}.${String(tenths % 10)} %`;
}

const counted = (share: Share) =>
  share.of === 0 ? "not counted" : `${percent(share)} (${String(share.right)} of ${String(share.of)})`;
const met = ({ right, of }: Share, target: number) => (of === 0 ? "-" : right * 100 >= target * of ? "yes" : "**no**");
const row = (...cells: readonly string[]) => `| ${cells.join(" | ")} |`;
const table = (head: readonly string[], rows: readonly string[]) => [
  row(...head),
  row(...head.map(() => "---")),
  ...rows,
];
/**
 * A case's words in a table, as a model reads them, without contact details (T13): no column's end, and no HTML
 * or link of theirs.
 */
const cell = (words: string) =>
  withoutContactDetails(words)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll("://", "&#58;//")
    .replaceAll("|", "\\|")
    .replaceAll(/\s+/gu, " ");
const times = (name: string, { median, p95 }: Times, target = "") =>
  row(name, median === undefined ? "-" : String(median), p95 === undefined ? "-" : String(p95), target);
/** Micro-dollars as dollars, exact. */
const dollars = (micros: number) =>
  `US$${String(Math.floor(micros / 1_000_000))}.${String(micros % 1_000_000).padStart(6, "0")}`;

function figureRows({ shares, invented, proposed, answered }: Figures): string[] {
  // With no answer there was nothing to fabricate: neither met nor missed.
  const fabricated = (name: string, count: number) =>
    answered === 0 ? row(name, "not counted", "0", "-") : row(name, String(count), "0", count === 0 ? "yes" : "**no**");
  return [
    ...FIGURES.map(([figure, name, target]) =>
      row(
        name,
        counted(shares[figure]),
        target === undefined ? "-" : `at least ${String(target)} %`,
        target === undefined ? "-" : met(shares[figure], target),
      ),
    ),
    fabricated("Fabricated values held at once", invented),
    fabricated("Fabricated values waiting for a tap", proposed),
  ];
}

/** The limits a search by meaning could have, in thousandths of a cosine distance. */
const LIMITS = Array.from({ length: 15 }, (_, step) => 200 + step * 50);

/** How many cases each limit would find something in, by what it would find. */
function limitRows({ foundAt, besideAt, strayAt }: Figures): string[] {
  const within = (distances: readonly number[], limit: number) =>
    counted({ right: distances.filter((distance) => distance <= limit).length, of: distances.length });
  return LIMITS.map((limit) =>
    row((limit / 1000).toFixed(2), within(foundAt, limit), within(besideAt, limit), within(strayAt, limit)),
  );
}

const codesOf = (counts: readonly CodeCount[], none = "None.") =>
  counts.length === 0 ? [none] : counts.map(([code, count]) => `- \`${code}\`: ${String(count)}`);

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** The recordings' part: ai §18.1's critical spoken values, apart from the written cases' figures (FQ97). */
function speechOf(spoken: readonly SpokenScore[]): string[] {
  const cut = "`ai_voice` was off, the month's AI budget was spent, or the run stopped.";
  if (spoken.length === 0) return [`No recording was heard: ${cut}`];
  const whole = spoken.length === SPOKEN.length;
  const words = new Map(SPOKEN.map(({ id, said }) => [id, said.words]));
  const numbers = {
    right: sum(spoken.map((score) => score.numbers.right)),
    of: sum(spoken.map((score) => score.numbers.of)),
  };
  const missed = publishedSpoken(spoken).filter(({ numbers: { right, of } }) => right < of);
  const answered = spoken.filter((score) => score.outcome !== "unavailable");
  const came = (outcome: SpokenScore["outcome"]) => spoken.filter((score) => score.outcome === outcome).length;
  return [
    `${String(spoken.length)} of ${String(SPOKEN.length)} recordings, of written cases said by \`espeak-ng\`, a machine voice (FQ97): they test the format, the call and the numbers. They say no brand or reference, which ai §11.2 counts as critical too, and nothing of the accents of Burkina Faso or informal speech, which FQ62's consented recordings will. ${String(came("heard"))} heard, ${String(came("unclear"))} without a word, ${String(came("unavailable"))} without an answer.`,
    ...(whole ? [] : ["", `**The others weren't heard: ${cut}**`]),
    "",
    ...table(
      ["Figure", "Result", "Target", "Met"],
      [
        row(
          "Critical spoken values: prices, quantities and sizes",
          counted(numbers),
          "at least 98 %",
          whole ? met(numbers, 98) : "-",
        ),
      ],
    ),
    "",
    ...table(
      ["Part, in milliseconds", "Median", "P95", "Target (ai §17.1)"],
      [times("A transcription answered", timesOf(answered.map((score) => score.latencyMs)), "P95 under 5 000")],
    ),
    "",
    `${dollars(sum(spoken.map((score) => score.costUsdMicros)))} for ${String(Math.ceil(sum(spoken.map((score) => score.audioMs)) / 1000))} seconds of sound, beside the cost below.`,
    "",
    ...codesOf(countsOf(publishedSpoken(spoken).flatMap((score) => score.failed ?? [])), "No call failed."),
    ...(missed.length === 0
      ? []
      : [
          "",
          ...table(
            ["Recording", "Words said", "Of its numbers", "Numbers the transcript holds"],
            missed.map(({ id, numbers: { right, of }, held = [] }) =>
              row(id, cell(words.get(id) ?? ""), `${String(right)} of ${String(of)}`, held.join(", ") || "-"),
            ),
          ),
        ]),
  ];
}

/** The run's report, in Markdown. */
export function reportOf(run: Reported): string {
  const figures = figuresOf(run.scores);
  const words = new Map(run.cases.map((each) => [each.id, each.words]));
  const missed = run.scores.flatMap((score) => {
    const parts = score.outcome === "unpublished" ? [] : missedBy(score);
    return parts.length === 0 ? [] : [row(score.id, cell(words.get(score.id) ?? ""), parts.join(", "))];
  });
  const unpublished = run.scores.filter((score) => score.outcome === "unpublished").map((score) => score.id);
  return [
    "# AI evaluation",
    "",
    ...(run.stopped === undefined ? [] : [`**Not a whole run: ${run.stopped}.**`, ""]),
    ...(figures.unpublished === 0
      ? []
      : [
          `**${String(figures.unpublished)} of ${String(run.cases.length)} cases weren't run: this catalog doesn't hold what they name.**`,
          "",
        ]),
    `- Run ${run.id}, asked ${run.askedAt}${run.endedAt === null ? "" : `, ended ${run.endedAt}`}, by the server's clock, which \`dev\` may keep ahead.`,
    `- Read by the worker at commit ${run.commit ?? "unknown"}.`,
    ...run.models.map(({ role, provider, model }) => `- ${role}: \`${model}\` (${provider}).`),
    ...run.prompts.map(
      ({ mode, promptVersion, responseVersion }) =>
        `- ${mode}: prompt ${String(promptVersion)}, response ${String(responseVersion)}.`,
    ),
    `- ${String(run.scores.length)} of ${String(run.cases.length)} cases done: ${String(figures.cases)} read, ${String(figures.unavailable)} of them without an answer; ${String(figures.unpublished)} not run.`,
    `- The words were embedded, for the search by meaning, in ${String(figures.embedded)} of the ${String(figures.cases)} cases read${figures.embedded === 0 ? ": the entries were found by name and value alone" : ""}.`,
    "- Every case is synthetic, written for this harness (FQ93). FQ62's consented samples come before Stage 8.",
    "",
    "## Figures",
    "",
    "Targets: ai §18.1. What each counts: `docs/plans/stage-2a-evaluation.md` section 5.",
    "",
    ...table(["Figure", "Result", "Target", "Met"], figureRows(figures)),
    "",
    `\`db/seed/\`'s catalog is small: there, naming the right category and nothing else already gives ${counted(BY_ITSELF.recallOfTheCategory)} for the recall at 5 and ${counted(BY_ITSELF.firstOfTheCategory)} for the first candidate, where a right reading gives ${counted(BY_ITSELF.firstOfARightReading)}.`,
    "",
    "## By family",
    "",
    ...table(
      ["Family", "Read", "Mandatory", "Budget", "Category", "Ambiguities", "Recall at 5", "Fabricated"],
      (Object.keys(COUNTS) as Family[]).map((family) => {
        const of = figuresOf(run.scores.filter((score) => score.family === family));
        const { mandatory, budget, category, question, recall } = of.shares;
        const shares = [mandatory, budget, category, question, recall].map(percent);
        return row(
          FAMILIES[family],
          String(of.cases),
          ...shares,
          of.answered === 0 ? "not counted" : String(of.invented + of.proposed),
        );
      }),
    ),
    "",
    "## The search by meaning",
    "",
    ...(figures.embedded === 0
      ? ["No case's words were embedded."]
      : [
          "Cases with an entry within each cosine distance: what `MEANING_DISTANCE` is chosen on. The second column should be high and the last one low; in the third, the entry is often a product beside the right one. It counts entries the words' own names had already found, and not that the search fills only the places they leave.",
          "",
          ...table(
            ["Limit", "An entry the labels name", "Another, in the same cases", "Any, where the words name no product"],
            limitRows(figures),
          ),
        ]),
    "",
    "## Speech",
    "",
    ...speechOf(run.spoken),
    "",
    "## Times, in milliseconds",
    "",
    ...table(
      ["Part", "Median", "P95", "Target (ai §17.1)"],
      [
        times("The interpretation: a case's calls, a repair included", figures.interpretationMs, "P95 under 3 000"),
        times("One of its calls", figures.callMs),
        times("The words' embedding, before the search", figures.embedMs),
        times("The context, with its search", figures.contextMs, "P95 under 1 000"),
        times("The merge", figures.mergeMs),
      ],
    ),
    "",
    "## Cost",
    "",
    `${dollars(figures.costUsdMicros)}: ${String(figures.inputTokens)} tokens in and ${String(figures.outputTokens)} out for the language model, ${String(figures.embeddingTokens)} for the embeddings.`,
    "",
    "## Answers the server refused",
    "",
    ...codesOf(figures.refused),
    "",
    `${String(figures.unsaid)} facts were left out, never held, because the words don't hold what they quote (ADR-069).`,
    "",
    "## Calls that didn't answer",
    "",
    ...codesOf(figures.failed),
    "",
    "## Cases that missed something",
    "",
    ...(missed.length === 0 ? ["None."] : table(["Case", "Words", "Missed"], missed)),
    ...(unpublished.length === 0 ? [] : ["", `Not run: ${unpublished.join(", ")}.`]),
    "",
  ].join("\n");
}
