// The evaluation's report (ai §17.1, §18.1; docs/plans/stage-2a-evaluation.md sections 5 and 8): a run's
// figures beside their targets, its times and cost, and each case that missed something, as Markdown for the
// `evidence` branch. The words are the harness's own synthetic cases (FQ93), so a report can be published.

import { withoutContactDetails } from "@monbro/domain/text";
import { failureCode } from "../language.ts";
import type { ActiveModel, ActivePrompt } from "../models.ts";
import { withoutContacts } from "../contacts.ts";
import { PLAN_FAMILIES, type EvalCase, type Family } from "./case.ts";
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
import type { Spoken, SpokenScore } from "./spoken.ts";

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
  price_variants: "Le Prix du Jour's packs",
  offering_plans: "A plan's terms",
  plans_adversarial: "A plan's terms, adversarial",
  plans_vague: "A plan's terms, said vaguely",
};

/**
 * What db/seed/'s small catalog gives by itself, so its shares aren't read as the model's: the category alone,
 * and a right reading, over Trouve-moi ça's and Mes produits' cases, since Le Prix du Jour's search goes by a name
 * (tests/src/requests/evaluation.test.ts measures them all).
 */
export const BY_ITSELF = {
  recallOfTheCategory: { right: 528, of: 538 },
  firstOfTheCategory: { right: 388, of: 538 },
  firstOfARightReading: { right: 428, of: 538 },
  /** Le Prix du Jour's cases: the product's name alone, or its brand's where the words give no name; and a right reading. */
  recallOfTheName: { right: 50, of: 68 },
  firstOfTheName: { right: 50, of: 68 },
  recallOfARightPrice: { right: 67, of: 68 },
  firstOfARightPrice: { right: 65, of: 68 },
} as const satisfies Record<string, Share>;

/** What a published score says, field by field (T9): whatever else a case's row holds stays in the database. */
const PUBLISHED = [
  ...(["id", "family", "outcome", "category", "mandatory", "budget", "question", "direct", "recall", "first"] as const),
  ...(["firstValid", "valid", "invented", "proposed", "refused", "unsaid", "failed", "silent", "callsMs"] as const),
  ...(["embedMs", "embedded", "foundAt", "otherAt", "contextMs", "mergeMs"] as const),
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
  /** The recordings the run hears, none when it compares language models; and what came of those heard. */
  readonly recordings: readonly Spoken[];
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
const misses = ({ right, of }: Share, target: number) => right * 100 < target * of;
const met = (share: Share, target: number) => (share.of === 0 ? "-" : misses(share, target) ? "**no**" : "yes");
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
const cell = (words: string, mode?: EvalCase["mode"]) =>
  // A plan's prices, said one after another, have a phone number's figures (../contacts.ts).
  (mode === "merchant_offering_plan_creation" ? withoutContacts : withoutContactDetails)(words)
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

/**
 * The figures beside their targets, met or not in a `whole` run only: one cut short, or without Le Prix du Jour's
 * cases, read some families and not others.
 */
function figureRows(
  { shares, invented, proposed, answered }: Figures,
  whole: boolean,
  among: readonly Figure[] = FIGURES.map(([figure]) => figure),
): string[] {
  // With no answer there was nothing to fabricate: neither met nor missed.
  const fabricated = (name: string, count: number) =>
    answered === 0
      ? row(name, "not counted", "0", "-")
      : row(name, String(count), "0", !whole ? "-" : count === 0 ? "yes" : "**no**");
  return [
    ...FIGURES.filter(([figure]) => among.includes(figure)).map(([figure, name, target]) =>
      row(
        name,
        counted(shares[figure]),
        target === undefined ? "-" : `at least ${String(target)} %`,
        target === undefined || !whole ? "-" : met(shares[figure], target),
      ),
    ),
    fabricated("Fabricated values held at once", invented),
    fabricated("Fabricated values waiting for a tap", proposed),
  ];
}

/** A plan's figures, among those of every mode: its cases are a tenth of them, so theirs could hide its own. */
const PLAN_FIGURES: readonly Figure[] = ["mandatory", "question", "direct", "firstValid", "valid"];

/**
 * A plan's terms alone, each figure beside its target: what says whether a model may read them (T69; ai §18.1), once
 * all of its cases are read.
 */
function planLines({ cases, scores }: Reported): string[] {
  const its = cases.filter(({ family }) => PLAN_FAMILIES.includes(family));
  const read = scores.filter(({ family }) => PLAN_FAMILIES.includes(family));
  if (its.length === 0) return ["This run reads none of them."];
  const figures = figuresOf(read);
  const rows = figureRows(figures, figures.cases === its.length, PLAN_FIGURES);
  return [
    `${String(figures.cases)} of its ${String(its.length)} cases read. Every figure above counts them among the others.`,
    "",
    ...table(["Figure", "Result", "Target", "Met"], rows),
    "",
    ...table(
      ["Part, in milliseconds", "Median", "P95", "Target (ai §17.1)"],
      [times("The interpretation, a second try and a repair included", figures.interpretationMs, "P95 under 3 000")],
    ),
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
function speechOf({ recordings, spoken }: Pick<Reported, "recordings" | "spoken">): string[] {
  if (recordings.length === 0) return ["This run hears no recording: it compares language models, which read none."];
  const cut = "`ai_voice` was off, the month's AI budget was spent, or the run stopped.";
  if (spoken.length === 0) return [`No recording was heard: ${cut}`];
  const whole = spoken.length === recordings.length;
  const words = new Map(recordings.map(({ id, said }) => [id, said.words]));
  const numbers = {
    right: sum(spoken.map((score) => score.numbers.right)),
    of: sum(spoken.map((score) => score.numbers.of)),
  };
  const missed = publishedSpoken(spoken).filter(({ numbers: { right, of } }) => right < of);
  const answered = spoken.filter((score) => score.outcome !== "unavailable");
  const came = (outcome: SpokenScore["outcome"]) => spoken.filter((score) => score.outcome === outcome).length;
  return [
    `${String(spoken.length)} of ${String(recordings.length)} recordings, of written cases said by \`espeak-ng\`, a machine voice (FQ97): they test the format, the call and the numbers. They say no brand or reference, which ai §11.2 counts as critical too, and nothing of the accents of Burkina Faso or informal speech, which FQ62's consented recordings will. ${String(came("heard"))} heard, ${String(came("unclear"))} without a word, ${String(came("unavailable"))} without an answer.`,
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

/** A report of these lines, under the one title the publishing job looks for (`tools/ci/ai_eval_steps.py` `TITLE`). */
const titled = (lines: readonly string[]): string => ["# AI evaluation", "", ...lines].join("\n");

/** The run's report, in Markdown. */
export const reportOf = (run: Reported): string => titled(linesOf(run));

/** How many of Le Prix du Jour's cases a run that ended left out: it leaves out no other (../../ai-evaluation.ts). */
function leftOut({ endedAt, stopped, cases, scores }: Reported): number {
  if (endedAt === null || stopped !== undefined) return 0;
  const read = new Set(scores.map(({ id }) => id));
  return cases.filter(({ id, mode }) => mode === "daily_price_search" && !read.has(id)).length;
}
const NOT_READ = "its switch, `ai_price_guidance`, was off, or the month's AI budget was spent";

/** What a run's report says under its title. */
function linesOf(run: Reported): string[] {
  const figures = figuresOf(run.scores);
  const cases = new Map(run.cases.map((each) => [each.id, each]));
  const missed = run.scores.flatMap((score) => {
    const parts = score.outcome === "unpublished" ? [] : missedBy(score);
    return parts.length === 0
      ? []
      : [row(score.id, cell(cases.get(score.id)?.words ?? "", cases.get(score.id)?.mode), parts.join(", "))];
  });
  const unpublished = run.scores.filter((score) => score.outcome === "unpublished").map((score) => score.id);
  const left = leftOut(run);
  return [
    ...(run.stopped === undefined ? [] : [`**Not a whole run: ${run.stopped}.**`, ""]),
    ...(left === 0 ? [] : [`**${String(left)} of Le Prix du Jour's cases weren't read: ${NOT_READ}.**`, ""]),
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
    ...table(["Figure", "Result", "Target", "Met"], figureRows(figures, run.stopped === undefined && left === 0)),
    "",
    `\`db/seed/\`'s catalog is small: there, over the cases of the two searches by category, naming the right one and nothing else already gives ${counted(BY_ITSELF.recallOfTheCategory)} for the recall at 5 and ${counted(BY_ITSELF.firstOfTheCategory)} for the first candidate, where a right reading gives ${counted(BY_ITSELF.firstOfARightReading)}. Over Le Prix du Jour's, the product's name or brand alone gives ${counted(BY_ITSELF.recallOfTheName)} and ${counted(BY_ITSELF.firstOfTheName)}, since a word left out makes the search ask, where a right reading gives ${counted(BY_ITSELF.recallOfARightPrice)} and ${counted(BY_ITSELF.firstOfARightPrice)}.`,
    "",
    "A run of 750 cases, before 25 December 2026, read none of Le Prix du Jour's, one of 825 none of a plan's terms, and one of 920 none of those said vaguely: compare with them family by family.",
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
    "## A plan's terms",
    "",
    ...planLines(run),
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
    ...speechOf(run),
    "",
    "## Times, in milliseconds",
    "",
    ...table(
      ["Part", "Median", "P95", "Target (ai §17.1)"],
      [
        times(
          "The interpretation: a case's calls, a second try and a repair included",
          figures.interpretationMs,
          "P95 under 3 000",
        ),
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
    ...(figures.silent === 0
      ? []
      : [
          `Calls without an answer in time, a case's first made once more (ai §15.3): ${String(figures.silent)}. The cases left without an answer, by why:`,
          "",
        ]),
    ...codesOf(figures.failed),
    "",
    "## Cases that missed something",
    "",
    ...(missed.length === 0 ? ["None."] : table(["Case", "Words", "Missed"], missed)),
    ...(unpublished.length === 0 ? [] : ["", `Not run: ${unpublished.join(", ")}.`]),
    "",
  ];
}

/**
 * Each run's figures in its own column. In bold, one that misses its target, in a whole run only: a run cut short,
 * or without Le Prix du Jour's cases, read some families and not others. A run that answered nothing has no figure, time or price.
 */
function besideRows(runs: readonly Reported[]): string[] {
  const all = runs.map((run) => ({ ...run, figures: figuresOf(run.scores) }));
  type Column = (typeof all)[number];
  const line = (name: string, target: string, of: (column: Column) => readonly [text: string, misses: boolean]) =>
    row(
      name,
      target,
      ...all.map((column) => {
        const [text, misses] = of(column);
        return misses && column.stopped === undefined && leftOut(column) === 0 ? `**${text}**` : text;
      }),
    );
  const nothing = ["not counted", false] as const;
  const none = (count: (figures: Figures) => number) => (column: Column) =>
    column.figures.answered === 0 ? nothing : ([String(count(column.figures)), count(column.figures) > 0] as const);
  const among = (count: number, { figures }: Column) =>
    [`${String(count)} of ${String(figures.cases)}`, count < figures.cases] as const;
  return [
    line("Sentences answered in time", "all", (column) => among(column.figures.answered, column)),
    line("Answers the server could use", "-", (column) => [
      among(column.scores.filter(({ outcome }) => outcome === "read").length, column)[0],
      false,
    ]),
    ...FIGURES.map(([figure, name, target]) =>
      line(name, target === undefined ? "-" : `at least ${String(target)} %`, ({ figures: { answered, shares } }) =>
        answered === 0 ? nothing : [counted(shares[figure]), target !== undefined && misses(shares[figure], target)],
      ),
    ),
    line(
      "Fabricated values held at once",
      "0",
      none(({ invented }) => invented),
    ),
    line(
      "Fabricated values waiting for a tap",
      "0",
      none(({ proposed }) => proposed),
    ),
    line("The interpretation, P95 in milliseconds", "under 3 000", ({ figures: { answered, interpretationMs } }) =>
      answered === 0 || interpretationMs.p95 === undefined
        ? nothing
        : [String(interpretationMs.p95), interpretationMs.p95 >= 3_000],
    ),
    // A call that didn't answer has no count of its tokens, so it's left out of both.
    line("A thousand answered sentences", "-", ({ figures: { answered, costUsdMicros } }) =>
      answered === 0 ? nothing : [dollars(Math.ceil((costUsdMicros * 1_000) / answered)), false],
    ),
  ];
}

const languageOf = ({ models }: Pick<Reported, "models">) =>
  models.find(({ role }) => role === "language")?.model ?? "unknown";

/** What must be known of `run` before its column is read beside the others, of the same `cases`. */
function caveatsOf(run: Reported, cases: number): string[] {
  const { cases: ran, unavailable, unpublished, failed } = figuresOf(run.scores);
  const model = `\`${languageOf(run)}\``;
  const codes = failed.map(([code, count]) => `\`${code}\`: ${String(count)}`).join(", ");
  return [
    ...(run.stopped === undefined
      ? []
      : [
          `${model} read ${String(run.scores.length)} of the ${String(cases)} sentences before its run stopped, so its column can't be compared with the others: ${run.stopped}.`,
        ]),
    ...(leftOut(run) === 0
      ? []
      : [
          `${model} didn't read ${String(leftOut(run))} of the ${String(cases)} sentences, Le Prix du Jour's, so its column can't be compared with the others: ${NOT_READ}.`,
        ]),
    ...(unavailable === 0
      ? []
      : [
          `${model} gave no answer to ${String(unavailable)} of ${String(ran)} sentences (${codes}). Each is a miss below.`,
        ]),
    ...(unpublished === 0
      ? []
      : [`${model} wasn't asked ${String(unpublished)} of them: this catalog doesn't hold what they name.`]),
  ];
}

/**
 * The report of a comparison: the figures of each language model's run side by side, then each run's own report.
 * What would make a column misleading is said first: a run cut short, sentences without an answer or not run, runs
 * of two versions of the server, and the models `unasked` once one stopped for what would stop them all.
 */
export function comparisonOf(runs: readonly Reported[], unasked: readonly string[] = []): string {
  const cases = Math.max(0, ...runs.map((run) => run.cases.length));
  const commits = new Set(runs.map(({ commit = "unknown" }) => commit));
  const caveats = [
    ...runs.flatMap((run) => caveatsOf(run, cases)),
    ...unasked.map((model) => `\`${model}\` wasn't asked.`),
    ...(commits.size < 2
      ? []
      : [
          `Two versions of the server read them, so a difference between two columns may be the server's: ${runs.map((run) => `\`${languageOf(run)}\` at commit ${run.commit ?? "unknown"}`).join(", ")}.`,
        ]),
  ];
  return titled([
    `The same ${String(cases)} sentences for each language model, one after another. In bold, a figure that misses its target. A sample this small tells a model that works from one that doesn't, not two close ones apart: the model chosen then reads every case.`,
    "",
    ...caveats.flatMap((caveat) => [`**${caveat}**`, ""]),
    ...table(["Figure", "Target", ...runs.map((run) => `\`${languageOf(run)}\``)], besideRows(runs)),
    "",
    // Each run's own report, a level down, under its model's name.
    ...runs.flatMap((run) => [
      `## \`${languageOf(run)}\``,
      "",
      ...linesOf(run).map((line) => line.replace(/^#/u, "##")),
    ]),
  ]);
}
