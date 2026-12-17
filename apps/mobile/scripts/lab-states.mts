// `lab:states` (docs/JOURNAL.md 0.2): prints the Lab's states as JSON for the `app` workflow,
// from src/lab/states.json, after checking each id and reference the way the workflow will.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const app = join(import.meta.dirname, "..");
const root = join(app, "..", "..");
const states = JSON.parse(readFileSync(join(app, "src", "lab", "states.json"), "utf8")) as {
  id: string;
  reference?: string;
}[];
const seen = new Set<string>();
for (const { id, reference } of states) {
  if (!/^[A-Za-z0-9_-]+$/.test(id) || seen.has(id)) throw new Error(`bad or repeated id: ${id}`);
  seen.add(id);
  if (reference && !existsSync(join(root, reference))) throw new Error(`${id}: no file at ${reference}`);
}
// The workflow's own cap (tools/ci/app_steps.py `MAX_STATES`, 360 since PR #176), read from there.
const most = Number(
  /^MAX_STATES = (\d+)$/mu.exec(readFileSync(join(root, "tools", "ci", "app_steps.py"), "utf8"))?.[1],
);
if (!Number.isInteger(most)) throw new Error("no MAX_STATES in tools/ci/app_steps.py");
if (states.length === 0 || states.length > most)
  throw new Error(`${String(states.length)} states: 1 to ${String(most)} allowed`);
process.stdout.write(`${JSON.stringify(states)}\n`);
