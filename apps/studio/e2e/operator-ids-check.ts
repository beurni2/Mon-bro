// The smoke tests' global teardown (playwright.config.ts): fails the run if any answer Studio sent
// during it held an operator's account id, as e2e/operator-ids.ts wrote them down (T9;
// src/operators.ts), or if that scan wasn't loaded into Studio's server, so it can't pass by not
// looking.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Where Studio's server writes down what it found (MONBRO_OPERATOR_IDS_LOG). */
export const OPERATOR_IDS_LOG = join(tmpdir(), "monbro-studio-operator-ids.log");

/** Reads the log and its marker, then removes both, so the next run starts from neither. */
export default function checkOperatorIds(): void {
  const loaded = existsSync(`${OPERATOR_IDS_LOG}.loaded`);
  const found = existsSync(OPERATOR_IDS_LOG) ? readFileSync(OPERATOR_IDS_LOG, "utf8").trim() : "";
  rmSync(OPERATOR_IDS_LOG, { force: true });
  rmSync(`${OPERATOR_IDS_LOG}.loaded`, { force: true });
  if (!loaded) {
    throw new Error("e2e/operator-ids.ts wasn't loaded into Studio's server: no answer was read for operator ids");
  }
  if (found !== "") throw new Error(`An operator's account id reached the browser (T9):\n${found}`);
}
