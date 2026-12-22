// `ops ai-eval`: a run of the AI evaluation on `dev` (ai §18.1; ADR-047; FQ62, FQ93; docs/plans/
// stage-2a-evaluation.md section 8). It asks for the run as the API's database role, waits while `dev`'s
// worker reads the cases, and writes the report. The model is called by the worker alone, with the keys Fly
// holds (ADR-047): nothing here reads them. The cases are synthetic, so the report can be published.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ACTIVE_PROMPTS,
  askEvaluation,
  CASES,
  EVALUATED_MODELS,
  evaluationAt,
  fingerprintOf,
  prepareClock,
  publishedScores,
  publishedSpoken,
  reportOf,
  SPOKEN,
  type Evaluation,
  type StoppedFor,
} from "@monbro/api";
import type postgres from "postgres";
import { OpsError } from "./ops-error.ts";

/** The wait between two looks at the run, and the most looks: an hour. */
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
  /** A run asked before, to wait for and report; a new one without it. */
  readonly run?: string | undefined;
  readonly sleep: (ms: number) => Promise<void>;
  readonly say: (line: string) => void;
}

/** The models and prompts a run reads now. */
const models = Object.values(EVALUATED_MODELS);
const prompts = ACTIVE_PROMPTS.filter(({ mode }) => CASES.some((each) => each.mode === mode));

/**
 * Asks for a run, or joins the one running, or takes up one asked before; waits for its end, and writes
 * `report.md` and `scores.json` in `out`.
 */
export async function aiEval({ sql, out, run: asked, sleep, say }: EvalContext): Promise<void> {
  const clock = await prepareClock("dev", sql);
  const mine = fingerprintOf(models);
  const id = asked ?? (await askEvaluation({ sql, clock }, mine));
  say(`run ${id}, ${String(CASES.length)} cases, then ${String(SPOKEN.length)} recordings while cloud voice is on`);
  let run: Evaluation | undefined;
  for (let look = 0; look < MOST_LOOKS; look += 1) {
    run = await evaluationAt(sql, id);
    if (run === undefined) throw new OpsError(`ai-eval: there's no run ${id}`);
    // Its cases would be named by another version's words.
    if (run.fingerprint !== mine.toString("hex")) {
      throw new OpsError(`ai-eval: the run ${id} is of other cases, prompts or models than this commit's`);
    }
    if (run.state !== "running") break;
    if (look % SAY_EVERY === 0) {
      say(
        `${String(run.scores.length)} of ${String(CASES.length)} cases read, ${String(run.spoken.length)} recordings done`,
      );
    }
    await sleep(LOOK_EVERY_MS);
  }
  if (run === undefined || run.state === "running") {
    throw new OpsError(
      `ai-eval: the run hasn't ended after ${String((LOOK_EVERY_MS * MOST_LOOKS) / 60_000)} minutes (${String(run?.scores.length ?? 0)} cases read); ai-eval --run ${id} writes its report later, and ai-eval alone joins it, its job made again if it died`,
    );
  }
  const stopped = run.stoppedFor === null ? undefined : STOPPED[run.stoppedFor];
  await mkdir(out, { recursive: true });
  const report = reportOf({
    id,
    askedAt: run.askedAt,
    endedAt: run.endedAt,
    ...(stopped === undefined ? {} : { stopped }),
    ...(run.commit === null ? {} : { commit: run.commit }),
    models,
    prompts,
    cases: CASES,
    scores: run.scores,
    spoken: run.spoken,
  });
  await writeFile(join(out, "report.md"), report);
  // Both files are published: each field is named (T9).
  const { fingerprint, commit, state, stoppedFor, askedAt, endedAt } = run;
  const scores = publishedScores(run.scores);
  const spoken = publishedSpoken(run.spoken);
  const file = { id, fingerprint, commit, state, stoppedFor, askedAt, endedAt, scores, spoken };
  await writeFile(join(out, "scores.json"), `${JSON.stringify(file, null, 1)}\n`);
  if (stopped !== undefined) {
    throw new OpsError(
      `ai-eval: the run stopped after ${String(run.scores.length)} cases and ${String(run.spoken.length)} recordings: ${stopped}`,
    );
  }
  const unread = run.scores.filter((score) => score.outcome === "unpublished").length;
  say(
    `${String(run.scores.length - unread)} cases read, ${String(unread)} not in dev's catalog; ${String(run.spoken.length)} recordings done; the report is in ${out}`,
  );
}
