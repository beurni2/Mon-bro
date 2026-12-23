// `ops ai-eval`: the AI evaluation on `dev` (ai §18.1; ADR-047; FQ62, FQ93; docs/plans/
// stage-2a-evaluation.md section 8, stage-2a-models.md section 4). It asks for a run as the API's database
// role, waits while `dev`'s worker reads the cases, then for the next language candidate's, and writes the
// report: one run's, or the candidates' side by side. The model is called by the worker alone, with the keys Fly
// holds (ADR-047): nothing here reads them. The cases are synthetic, so the report can be published.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ACTIVE_PROMPTS,
  askedSince,
  askEvaluation,
  comparisonOf,
  EVALUATED_MODELS,
  evaluationAt,
  fingerprintOf,
  prepareClock,
  publishedScores,
  publishedSpoken,
  reportOf,
  runsOf,
  type EvaluatedModels,
  type Evaluation,
  type EvaluationRun,
  type StoppedFor,
} from "@monbro/api";
import type postgres from "postgres";
import { OpsError } from "./ops-error.ts";

/** The wait between two looks at a run, and the most looks, whatever the runs: an hour. */
const LOOK_EVERY_MS = 15_000;
const MOST_LOOKS = 240;
/** Every how many looks a line says how far the run is. */
const SAY_EVERY = 4;

/** Why a run stopped, as the report and the script's error say it. */
export const STOPPED: Readonly<Record<StoppedFor, string>> = {
  other_version:
    "a deploy replaced the worker during the run, so ask again; or dev's worker holds other cases, prompts or models than this commit's, so run ai-eval from the commit deployed",
  ai_off: "ai_request_guidance or ai_merchant_guidance is off in Studio, or the month's AI budget is spent",
  no_answer: "a model didn't answer ten calls in a row (the report's codes say why)",
  failed: "the worker failed several times in a row (its log says how)",
  no_key: "dev's worker has no Cloudflare account id and token: run ai-keys, then deploy",
};

export interface EvalContext {
  readonly sql: postgres.Sql;
  readonly out: string;
  /** A run asked before, to take up again (`aiEval`); new ones without it. */
  readonly run?: string | undefined;
  /** The models read: the evaluation's own, but under test. */
  readonly models?: EvaluatedModels;
  readonly sleep: (ms: number) => Promise<void>;
  readonly say: (line: string) => void;
}

const hexOf = (reads: EvaluationRun) => fingerprintOf(reads).toString("hex");
const stoppedBy = ({ stoppedFor }: Evaluation) => (stoppedFor === null ? undefined : STOPPED[stoppedFor]);

/** What the report says of `run`, which read what `reads` names. */
const reportedOf = ({ language, embedding, speech, cases, spoken }: EvaluationRun, run: Evaluation) => {
  const stopped = stoppedBy(run);
  return {
    id: run.id,
    askedAt: run.askedAt,
    endedAt: run.endedAt,
    ...(stopped === undefined ? {} : { stopped }),
    ...(run.commit === null ? {} : { commit: run.commit }),
    models: [language, embedding, speech],
    prompts: ACTIVE_PROMPTS.filter(({ mode }) => cases.some((each) => each.mode === mode)),
    cases,
    scores: run.scores,
    recordings: spoken,
    spoken: run.spoken,
  };
};

/** What `scores.json` publishes of a run: each field is named (T9). */
const publishedOf = ({ language }: EvaluationRun, run: Evaluation) => {
  const { id, fingerprint, commit, state, stoppedFor, askedAt, endedAt } = run;
  const scores = publishedScores(run.scores);
  const spoken = publishedSpoken(run.spoken);
  return { id, language: language.model, fingerprint, commit, state, stoppedFor, askedAt, endedAt, scores, spoken };
};

/**
 * Asks for each language candidate's run in turn, waits for its end, and writes `report.md` and `scores.json` in
 * `out`: with several, side by side, and the first run's scores with the others `beside` it. A candidate that
 * never answers doesn't keep the next from its turn; any other stop would stop them too, so no other is asked.
 * `asked`, the first candidate's run, takes its comparison up again: that run is read back, and so is each other
 * candidate's last one since if it was read whole; one still running is waited for, and one that stopped, or was
 * never asked, is asked. Another candidate's run is reported alone.
 */
export async function aiEval({
  sql,
  out,
  run: asked,
  models = EVALUATED_MODELS,
  sleep,
  say,
}: EvalContext): Promise<void> {
  const clock = await prepareClock("dev", sql);
  const all = runsOf(models);
  const given = asked === undefined ? undefined : await evaluationAt(sql, asked);
  if (asked !== undefined && given === undefined) throw new OpsError(`ai-eval: there's no run ${asked}`);
  const at = given === undefined ? 0 : all.findIndex((reads) => hexOf(reads) === given.fingerprint);
  // Its cases would be named by another version's words.
  if (at < 0) {
    throw new OpsError(`ai-eval: the run ${String(asked)} is of other cases, prompts or models than this commit's`);
  }
  const runs = at === 0 ? all : all.slice(at, at + 1);
  /** The id of `reads`' run, which comes after the run `first` of the comparison: read back, or asked for. */
  const idOf = async (reads: EvaluationRun, first: string | undefined): Promise<string> => {
    const fingerprint = fingerprintOf(reads);
    if (given !== undefined) {
      if (first === undefined && given.state !== "running") return given.id;
      const last = first === undefined ? undefined : await askedSince(sql, first, fingerprint);
      if (last !== undefined && (await evaluationAt(sql, last))?.state === "done") return last;
    }
    return askEvaluation({ sql, clock }, fingerprint);
  };
  let looks = 0;
  const done: [EvaluationRun, Evaluation][] = [];
  for (const reads of runs) {
    const { language, cases, spoken } = reads;
    const first = done[0]?.[1].id;
    const id = await idOf(reads, first);
    say(
      `run ${id}, ${language.model}: ${String(cases.length)} cases${spoken.length === 0 ? "" : `, then ${String(spoken.length)} recordings while cloud voice is on`}`,
    );
    let run = await evaluationAt(sql, id);
    for (; run?.state === "running" && looks < MOST_LOOKS; looks += 1) {
      if (looks % SAY_EVERY === 0) {
        say(
          `${String(run.scores.length)} of ${String(cases.length)} cases read, ${String(run.spoken.length)} recordings done`,
        );
      }
      await sleep(LOOK_EVERY_MS);
      run = await evaluationAt(sql, id);
    }
    if (run === undefined) throw new OpsError(`ai-eval: there's no run ${id}`);
    if (run.state === "running") {
      const minutes = String((LOOK_EVERY_MS * MOST_LOOKS) / 60_000);
      throw new OpsError(
        `ai-eval: ${minutes} minutes are over and ${language.model}'s run hasn't ended (${String(run.scores.length)} of its ${String(cases.length)} cases read); ai-eval --run ${first ?? id} goes on from there, a run's job made again if it died, and writes the report${first === undefined ? "" : "; without --run, it would stop that run and read them all again"}`,
      );
    }
    done.push([reads, run]);
    if (run.stoppedFor !== null && run.stoppedFor !== "no_answer") break;
  }
  const reported = done.map(([reads, run]) => reportedOf(reads, run));
  const [first, ...others] = done.map(([reads, run]) => publishedOf(reads, run));
  const [alone] = reported;
  if (alone === undefined) throw new OpsError("ai-eval: there's no model to evaluate");
  const unasked = runs.slice(done.length).map(({ language }) => language.model);
  await mkdir(out, { recursive: true });
  await writeFile(join(out, "report.md"), runs.length === 1 ? reportOf(alone) : comparisonOf(reported, unasked));
  const file = { ...first, ...(others.length === 0 ? {} : { beside: others }) };
  await writeFile(join(out, "scores.json"), `${JSON.stringify(file, null, 1)}\n`);
  const stops = done.flatMap(([{ language }, run]) => {
    const why = stoppedBy(run);
    return why === undefined
      ? []
      : [
          `${language.model} stopped after ${String(run.scores.length)} cases and ${String(run.spoken.length)} recordings: ${why}`,
        ];
  });
  // The first run is read back whatever its end, so a comparison goes on only from one that let it.
  const begun = done[0]?.[1];
  const goesOn = runs.length > 1 && (begun?.stoppedFor === null || begun?.stoppedFor === "no_answer");
  if (stops.length > 0) {
    throw new OpsError(
      `ai-eval: ${stops.join("; ")}${goesOn ? `; ai-eval --run ${begun.id} keeps the runs read whole and asks the others again` : ""}`,
    );
  }
  for (const [{ language }, run] of done) {
    const unread = run.scores.filter((score) => score.outcome === "unpublished").length;
    say(
      `${language.model}: ${String(run.scores.length - unread)} cases read, ${String(unread)} not in dev's catalog; ${String(run.spoken.length)} recordings done; the report is in ${out}`,
    );
  }
}
